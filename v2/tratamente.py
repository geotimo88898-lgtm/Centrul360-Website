#!/usr/bin/env python3
"""The treatments' own pages, sold like the best shop pages (the owner, 24-25.11: „ca la cele mai bune ecom stores”, light,
explained like to a 5-year-old, black only for the Black Friday moments).
  python3 v2/tratamente.py      writes v2/src/tratament-<id>.html for every treatment, then run python3 v2/build.py
Words only from v2/products-content.json (the site's own pages, the price list, the creative machine's knowledge); nothing
invented. The order: the picture, the name, the promise, the price and the button; what it does in three tiles; the real
results (only the approved set, only this treatment); how it works (an explainer drawn here, step by step, plus the site's
video when there is one); the zones (tap one, it is chosen in the buy box); who it is for; the session; what goes well with
it; the questions; the reviews and the last call. v2/pp.css draws it, v2/pp.js drives it (the price and the zone from
/api/shop, the cart through window.C360Shop of v2/shop.js). The pictures come from v2/art.json when they exist."""
import json, os, re, html, math, random, unicodedata
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(HERE, 'src')
C = json.load(open(os.path.join(HERE, 'products-content.json'), encoding='utf-8'))
ITEMS = C if isinstance(C, list) else C.get('products', [])
BY = {x['id']: x for x in ITEMS}
try: ART = json.load(open(os.path.join(HERE, 'art.json'), encoding='utf-8'))
except (OSError, ValueError): ART = {}
PRICES = json.load(open(os.path.join(ROOT, 'api', '_lib', 'price-list.gen.json'), encoding='utf-8'))['items']
e = lambda s: html.escape(str(s if s is not None else ''), quote=True)
lei = lambda n: '{:,}'.format(int(round(n))).replace(',', '.') + ' lei'
PCT = 50
# a price of its own while Black Friday is on (the owner, 2.12: BioLifting 119, hidratare 250, Restart 190, Sebum Off 350,
# antirid 270, EMS 170: no longer -50%), the same file the server reads (api/_lib/shop.js ownPrice)
_SP = json.load(open(os.path.join(ROOT, 'api', '_lib', 'shop-prices.json'), encoding='utf-8'))
OWN = _SP.get('bf') or {}
# a zone's own price, during Black Friday and after it (the owner, 2.12: HIFU Gușă and Contur 190 from 290, Gât 249 from 350,
# Decolteu 249 from 400), and the zones an all-zones option holds (HIFU Full Face: gușa, conturul, pomeții, fruntea, ochii și gura; Gât and
# Decolteu apart), the same file as the server's (api/_lib/shop.js zonePrices, COVERS)
ZONEP = _SP.get('zones') or {}
# a zone's price while the discount lasts (the owner, 3.12, Liposonix and HIFU corporal: a price per zone, Full Body 2.100), crossed
# the treatment's list price, the same file as the server's (api/_lib/shop.js BFZ)
BFZ = _SP.get('bfzones') or {}
COVERS = _SP.get('covers') or {}
# the list price of each page: the price list's row of one session (api/_lib/shop.js P), never a copy that can go stale
_SHOP = open(os.path.join(ROOT, 'api', '_lib', 'shop.js'), encoding='utf-8').read()
ROW = {pid: row for row, pid in re.findall(r"'([a-z0-9-]+-1-sedinta)': \{ id: '([a-z0-9-]+)'", _SHOP)}
for _x in ITEMS:
    _t = [t for t in PRICES if t['id'] == ROW.get(_x['id'])]
    if _t and _t[0].get('price'): _x['full'] = _t[0]['price']
# the owner, 25.11: „nu vreau lucruri de genul copilărești, aș vrea să păstrăm doar lucrurile profesionale”: no generated 3D
# loops and no drawn zone maps on the pages (the site's scientific explainers, the real photos and results stay)
NO_3D = True
NO_MAP = True
# the owner, 25.11: „fă product page-urile mai bune, fără informații useless, doar ce trebuie”: no tiles that repeat the hero's
# bullets, no long video, no problem list; the order: proof, how it works, the session, who it is for, combinations, 4 questions
LEAN = True
ARROW = '{{arrow}}'
def ro_min(m):
    """Romanian minutes: 15 minute, 10-15 minute, 30 de minute"""
    m = str(m).replace(' min', '')
    last = int(re.findall(r'\d+', m)[-1]) % 100
    return m + (' de minute' if last == 0 or last >= 20 else ' minute')

# ---------------------------------------------------------------- the picture of each treatment (v2/art.json, else a cut-out)
# until v2/art.json has the treatment's own picture: the site's own studio photos (brand_asset/concern-*.webp), the calmest one
# for each treatment, with the crop that shows the treated area (never a before/after)
PHOTO = {
 'liposonix': ('concern-grasime', '50% 62%'), 'cavitatie': ('concern-belly-3', '50% 45%'), 'ems': ('concern-tonifiere', '50% 55%'),
 'radiofrecventa': ('concern-celulita', '50% 40%'), 'hifu-corp': ('concern-belly-2', '40% 55%'), 'impachetare': ('concern-detox', '50% 55%'),
 'hifu': ('concern-gusa', '50% 58%'), 'rf-sculpt-gusa': ('concern-chin-1', '45% 60%'), 'biolifting': ('concern-chin-3', '50% 55%'),
 'hifu-full-face': ('concern-face-2', '50% 30%'), 'biolifting-full-face': ('concern-riduri', '50% 35%'), 'rf-sculpt-full-face': ('concern-chin-2', '50% 50%'),
 'restart': ('concern-stralucire', '50% 35%'), 'masaj-facial': ('faciale-closeup', '50% 40%'), 'hidratare': ('concern-pete', '50% 35%'),
 'antirid': ('concern-face-2', '50% 25%'), 'redness': ('concern-ten-problematic', '50% 40%'), 'sebum-off': ('concern-ten-problematic', '50% 55%'),
 'microneedling': ('concern-pete', '50% 45%'), 'periocular': ('concern-riduri', '50% 28%'), 'epilare': ('epilare-legs', '50% 70%'),
}
def pic(x):
    a = art(x)
    if a.get('img'): return a['img'], True
    f = PHOTO.get(x['id'], ('concern-stralucire', '50% 40%'))[0]
    return '/brand_asset/%s.webp' % f, False
def small(x, src, w):
    """the smaller copy of the treatment's picture (v2/tools/pic-sizes.py, art.json "w"), where it is shown small (speed, 25.11)"""
    a = art(x)
    return re.sub(r'\.webp(\?|$)', '-%d.webp\\1' % w, src, count=1) if src == a.get('img') and w in (a.get('w') or []) else src
def pic_pos(x): return PHOTO.get(x['id'], ('', '50% 40%'))[1]
def full_pos(x):
    """a full photo's focal point (v2/art.json 'pos'), else a little above the middle"""
    return re.sub(r'[^0-9% .a-z]', '', str(art(x).get('pos') or '50% 40%'))
def cut_edges(src):
    """which edges of a cut-out are a hard crop (opaque pixels on the border): 'ct' top, 'cr' right, 'cl' left; the stage melts those"""
    try:
        from PIL import Image
        im = Image.open(os.path.join(ROOT, src.split('?')[0].lstrip('/'))).convert('RGBA')
        a = im.getchannel('A'); w, h = im.size
        mean = lambda box: sum(i * c for i, c in enumerate(a.crop(box).histogram())) / max(1, (box[2] - box[0]) * (box[3] - box[1]))
        return ' '.join(k for k, box in (('ct', (0, 0, w, 3)), ('cr', (w - 3, 0, w, h)), ('cl', (0, 0, 3, h))) if mean(box) > 40)
    except Exception:
        return 'ct'
def art(x):
    """the treatment's entry in v2/art.json (by its page id, else its product id): img, full (a whole photo on black, not a
    cut-out: the owner, 25.11, the warm light of the old pictures), pos (its focal point)"""
    for k in (x['id'], x.get('pp')):
        a = ART.get(k) if k else None
        if a: return a
    return {}

# ---------------------------------------------------------------- the laser zones (the price list rows, the server's ids)
def fold(s):
    s = unicodedata.normalize('NFD', str(s)); s = ''.join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r'^-|-$', '', re.sub(r'[^a-z0-9]+', '-', s))
def epi_list():
    out = []
    for t in PRICES:
        if t.get('group') != 'epilare' or t.get('sessions') != 1: continue
        parts = t['title'].split(' · ')
        men = 'bărbați' in parts
        zone = [p for p in parts if p not in ('Epilare laser', 'Elysion Pro U', 'femei', 'bărbați', '1 ședință')][0]
        z = re.sub(r' \(.*\)', '', zone)
        out.append({'id': fold('epilare ' + z + (' barbati' if men else '')), 'key': fold(z), 'label': z, 'g': 'm' if men else 'f', 'full': t['price'], 'minutes': t['minutes'],
                    'both': fold(z) == 'full-body'})
    return out
EPI = epi_list()
# the laser sells only its packages (the owner, 2.12: „nu vreau să mai vindem ședințe singulare pe site… doar pachete. Pachete la
# full body și la înghinar plus axilă”): read from api/_lib/shop.js (LADDER, area epilare; the price of inghinal and axile is its
# EPI_IA), the crossed price their sessions at the price list (the women's rows, Full Body for both). Full Body first (the
# recommended one, the page opens on it). id, label (its row), word (in the name: „Epilare Full Body”), n (its visits), full, price
def epi_packs():
    ia = re.search(r'const EPI_IA = (\d+);', _SHOP)
    out = []
    for pid, tier, price, parts in re.findall(r"\{ id: '(scara-epilare[a-z-]*)', area: 'epilare', tier: (\d), price: (EPI_IA|\d+), .*?parts: \[(.*?)\], zones", _SHOP):
        ps = [(i, int(n)) for i, n in re.findall(r"\['([a-z-]+)', (\d+)\]", parts)]
        row = lambda i: ([z for z in EPI if z['id'] == i and z['g'] == 'f'] or [z for z in EPI if z['id'] == i])[0]
        lab = 'Full Body' if [i for i, n in ps] == ['epilare-full-body'] else ' și '.join(row(i)['label'] for i, n in ps).capitalize()
        out.append({'id': pid, 'tier': int(tier), 'label': lab, 'word': lab if lab == 'Full Body' else lab[0].lower() + lab[1:],
                    'n': max(n for i, n in ps), 'full': sum(row(i)['full'] * n for i, n in ps), 'price': int(ia.group(1)) if price == 'EPI_IA' else int(price)})
    return sorted(out, key=lambda k: -k['tier'])
EPI_PK = epi_packs()
# the buy box's three choices (the owner, 3.12), all Full Body: 1 session 490 lei crossed 920, 6 sessions 2.890 crossed 5.520, the
# package of 8 (3.120, the recommended one, chosen first); inghinal and axile only among the packages lower on the page. The prices
# the server's own (api/_lib/shop-prices.json fixed, api/_lib/shop.js EPI_ONE)
_FX = _SP.get('fixed') or {}
_FB1 = ([z for z in EPI if z['id'] == 'epilare-full-body' and z['g'] == 'f'] or [z for z in EPI if z['id'] == 'epilare-full-body'])[0]
EPI_PICK = [{'id': 'epilare-full-body', 'label': '1 ședință', 'word': 'Full Body, o ședință', 'n': 1, 'full': _FB1['full'], 'price': int(_FX['epilare-full-body'])},
            {'id': 'epilare-full-body-x6', 'label': '6 ședințe', 'word': 'Full Body, 6 ședințe', 'n': 6, 'full': _FB1['full'] * 6, 'price': int(_FX['epilare-full-body-x6'])},
            dict([k for k in EPI_PK if k['id'] == 'scara-epilare'][0], label='8 ședințe', rec=True)]
# its visits and what one costs, „8 ședințe · 390 lei ședința” (a count with its word, a sum with its words, when the line wraps)
def epi_per(k, price, row=False):
    per = '%s\u00a0/\u00a0ședință' % lei(price / k['n']).replace(' ', '\u00a0')
    if k['n'] == 1: return 'în loc de ' + lei(k['full']).replace(' ', '\u00a0') if row else 'o ședință'
    return per if row else '%d\u00a0ședințe · %s' % (k['n'], per)
EPI_ALL = EPI_PICK + [k for k in EPI_PK if k['id'] != 'scara-epilare']
def epi_keys():
    """[(key, label, genders)], Full Body first, then the price list's order"""
    seen = {}
    for z in EPI:
        k = z['key']
        if k not in seen: seen[k] = [z['label'], set()]
        seen[k][1].update('fm' if z['both'] else z['g'])
    keys = sorted(seen, key=lambda k: k != 'full-body')
    return [(k, seen[k][0], ''.join(sorted(seen[k][1]))) for k in keys]

# ---------------------------------------------------------------- small line icons (24px, stroke)
IC = {
 'target': '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>',
 'cells': '<circle cx="8" cy="9" r="4"/><circle cx="16.5" cy="10" r="3.2"/><circle cx="11.5" cy="16.5" r="3.4"/>',
 'flow': '<path d="M3 9c3-3 6 3 9 0s6-3 9 0"/><path d="M3 15c3-3 6 3 9 0s4-2.6 6-1.4"/><path d="M17 11.5l2.6 2.3-2.4 2.5"/>',
 'wave': '<path d="M12 4a8 8 0 0 1 0 16"/><path d="M12 8a4 4 0 0 1 0 8"/><path d="M3 12h5"/>',
 'magnet': '<path d="M6 3v8a6 6 0 0 0 12 0V3"/><path d="M6 7h3M15 7h3"/>',
 'bolt': '<path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z"/>',
 'muscle': '<path d="M6.5 8v8M3.5 10v4M17.5 8v8M20.5 10v4M6.5 12h11"/>',
 'heat': '<path d="M12 3c.8 3.4 5 5 5 10a5 5 0 0 1-10 0c0-2.6 1.6-3.8 2-5.6 1 .9 1.7 2 1.8 3.1C12.4 8.7 12.6 6 12 3z"/>',
 'fibers': '<path d="M3 7c3-2 5 2 9 0s6 2 9 0"/><path d="M3 12c3-2 5 2 9 0s6 2 9 0"/><path d="M3 17c3-2 5 2 9 0s6 2 9 0"/>',
 'smooth': '<path d="M3 16c4-1.5 14-1.5 18 0"/><path d="M12 4.5l1.2 3.3 3.3 1.2-3.3 1.2L12 13.5l-1.2-3.3L7.5 9l3.3-1.2z"/>',
 'lift': '<path d="M4 19c4-3 12-3 16 0"/><path d="M12 15V4M8 8l4-4 4 4"/>',
 'spark': '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 16v4M17 18h4"/>',
 'hand': '<path d="M8 11.5V6a1.5 1.5 0 0 1 3 0v5M11 10.5V4.5a1.5 1.5 0 0 1 3 0v6M14 10.5V6a1.5 1.5 0 0 1 3 0v6.5M17 9.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-1.2a6 6 0 0 1-5.1-2.9l-2.4-4a1.5 1.5 0 0 1 2.6-1.5L8 14"/>',
 'face': '<path d="M12 3c-4 0-7 3.2-7 7.6 0 4.8 3.3 9.4 7 9.4s7-4.6 7-9.4C19 6.2 16 3 12 3z"/><path d="M9.5 10.5h.01M14.5 10.5h.01"/><path d="M9.8 14.6c1.3 1 3.1 1 4.4 0"/>',
 'layers': '<path d="M12 3 3 8l9 5 9-5z"/><path d="M3 12.5l9 5 9-5"/><path d="M3 17l9 5 9-5"/>',
 'drop': '<path d="M12 3c3.2 4.2 6 7.2 6 11a6 6 0 0 1-12 0c0-3.8 2.8-6.8 6-11z"/><path d="M9 15a3 3 0 0 0 3 3"/>',
 'shield': '<path d="M12 3 5 6v5.5c0 4.4 3 7.6 7 9.5 4-1.9 7-5.1 7-9.5V6z"/><path d="M9 12l2 2 4-4"/>',
 'lines': '<path d="M3 8c3-1.6 6 1.6 9 0s6-1.6 9 0"/><path d="M3 13c3-1.6 6 1.6 9 0s6-1.6 9 0"/><path d="M6 18c2-1 4 1 6 0"/>',
 'clock': '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
 'calm': '<path d="M5 19C5 10.5 11 5 19.5 4.5 19 13 13.5 19 5 19z"/><path d="M5 19l7.5-7.5"/>',
 'balance': '<path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7l-2.5 6a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0z"/>',
 'pore': '<path d="M3 9c3 0 5 0 6.5 3.5S11 17 12 17s1-1 2.5-4.5S18 9 21 9"/><circle cx="12" cy="7" r="2"/>',
 'dots': '<g fill="currentColor" stroke="none"><circle cx="6" cy="6" r="1.4"/><circle cx="12" cy="6" r="1.4"/><circle cx="18" cy="6" r="1.4"/><circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/><circle cx="6" cy="18" r="1.4"/><circle cx="12" cy="18" r="1.4"/><circle cx="18" cy="18" r="1.4"/></g>',
 'eye': '<path d="M2.5 12S6 6.5 12 6.5 21.5 12 21.5 12 18 17.5 12 17.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
 'laser': '<path d="M12 3v6"/><path d="M8 5.5l2 3.5M16 5.5l-2 3.5"/><path d="M12 12v9M9 21h6"/><circle cx="12" cy="12" r="2"/>',
 'feel': '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
 'refresh': '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v4.5h-4.5"/>',
 'repeat': '<path d="M4 12a7 7 0 0 1 12-5l2 2"/><path d="M18 5v4h-4"/><path d="M20 12a7 7 0 0 1-12 5l-2-2"/><path d="M6 19v-4h4"/>',
 'calendar': '<rect x="3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
 'pin': '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
 'lock': '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
 'check': '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
 'x': '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
 'plus': '<path d="M12 5v14M5 12h14"/>',
 'play': '<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" fill="currentColor" stroke="none"/>',
 'sun': '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"/>',
}
# a stepper's minus and plus, as the cart's (v2/shop.js I.minus, I.plus)
MINUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12h12"/></svg>'
PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>'
def icon(k, cls='ic'):
    return '<svg class="%s" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">%s</svg>' % (cls, IC.get(k, IC['spark']))
STAR = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z"/></svg>'
GLOGO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z"/><path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z"/><path fill="#FBBC05" d="M5.8 14.2a6.6 6.6 0 0 1 0-4.3V7.1H2.1a11 11 0 0 0 0 9.9z"/><path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z"/></svg>'
RATES = [('Timișoara', '4,9', 210), ('Arad', '5,0', 153)]  # each clinic's Google rating (3.12, api/_lib/gads-plan.js)
REVIEWS = [  # the site's three Google reviews, word for word (v2/README.md)
    ('Maria Muntean', 'Timișoara', 'O experiență foarte plăcută, atmosfera relaxantă, iar rezultatul a fost exact pe măsura așteptărilor.'),
    ('Alina Galuțiu', 'Arad', 'O experiență minunată, d-na Andrea m-a abordat cu căldură și profesionalism.'),
    ('Simona-Mihaela J.', 'Timișoara', 'Locație frumoasă, curată, liniștită. Domnișoara este minunată, rezultatul este vizibil.'),
]

# ======================================================================================= the explainers (SVG, step by step)
# Each scene is drawn in a 520 x 420 box. v2/pp.css moves it: .k1/.k2/.k3 appear from that step on, .o1/.o2/.o3 show only
# during that step, .h2/.h3 leave at that step, .lp loops while the scene plays; the rest is each scene's own (.a-<id>).
W = 520
SKIN, DERM, FAT, CELL, CELLS, MUS, MUSL = '#f5e2d8', '#fbeee6', '#fdf6ea', '#fffaf1', '#ead8b3', '#f3d8d2', '#e9c3bb'
TEAL, TEAL2, INK, WARM = '#14a596', '#5fd4c6', '#16181c', '#e9a58f'
FRAME = '<rect x=".5" y="118.5" width="519" height="301" rx="26" fill="none" stroke="rgba(11,11,13,.07)"/>'
FACE_D = 'M300 64 C356 64 392 104 392 160 C392 198 390 232 384 262 C370 292 344 334 300 342 C256 334 230 292 216 262 C208 232 208 198 208 160 C208 104 244 64 300 64Z'

def defs(sid, extra=''):
    return ('<defs><clipPath id="%s-c"><rect x="0" y="118" width="520" height="302" rx="26"/></clipPath>'
            '<radialGradient id="%s-g"><stop offset="0" stop-color="#14a596" stop-opacity=".55"/><stop offset=".5" stop-color="#5fd4c6" stop-opacity=".22"/><stop offset="1" stop-color="#5fd4c6" stop-opacity="0"/></radialGradient>'
            '<radialGradient id="%s-w"><stop offset="0" stop-color="#f2a184" stop-opacity=".75"/><stop offset=".55" stop-color="#f6c2ad" stop-opacity=".3"/><stop offset="1" stop-color="#f6c2ad" stop-opacity="0"/></radialGradient>'
            '<linearGradient id="%s-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5fd4c6" stop-opacity=".05"/><stop offset="1" stop-color="#14a596" stop-opacity=".38"/></linearGradient>'
            '<clipPath id="%s-f"><path d="%s"/></clipPath>'
            '<radialGradient id="%s-s"><stop offset="0" stop-color="#fff" stop-opacity=".95"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>'
            '<linearGradient id="%s-cool" x1="0" x2="1"><stop offset="0" stop-color="#bfece6" stop-opacity="0"/><stop offset=".5" stop-color="#bfece6" stop-opacity=".9"/><stop offset="1" stop-color="#bfece6" stop-opacity="0"/></linearGradient>'
            '%s</defs>') % (sid, sid, sid, sid, sid, FACE_D, sid, sid, extra)

def cells(rows, x0=20, dx=40, r=17, hit=None, cls=''):
    out = []
    for i, y in enumerate(rows):
        x = x0 + (0 if i % 2 == 0 else dx / 2)
        while x < W + r:
            c = cls
            if hit and math.hypot(x - hit[0], y - hit[1]) < hit[2]: c += ' hit'
            out.append('<circle class="cl%s" cx="%.0f" cy="%.0f" r="%d" fill="%s" stroke="%s" stroke-width="1.4"/>' % (c, x, y, r, CELL, CELLS))
            x += dx
    return ''.join(out)

def tissue(sid, skin=(118, 154), mus=(326, 420), rows=(182, 220, 258, 296), hit=None, extra=''):
    s = ['<g clip-path="url(#%s-c)">' % sid, '<rect x="0" y="118" width="520" height="302" fill="%s"/>' % FAT,
         '<rect x="0" y="%d" width="520" height="%d" fill="%s"/>' % (skin[0], skin[1] - skin[0], SKIN),
         '<rect x="0" y="%d" width="520" height="%d" fill="%s"/>' % (mus[0], mus[1] - mus[0], MUS),
         ''.join('<path d="M0 %d H520" stroke="%s" stroke-width="2"/>' % (y, MUSL) for y in range(mus[0] + 18, mus[1], 20)),
         '<path d="M0 %d.5H520M0 %d.5H520" stroke="rgba(150,110,90,.18)"/>' % (skin[1], mus[0])]
    if rows: s.append('<g class="cells">%s</g>' % cells(rows, hit=hit))
    s.append(extra + '</g>' + FRAME)
    return ''.join(s)

def device(x, y, w=104, h=46, cls='dev'):
    return ('<g class="%s"><path d="M%d %d C%d %d %d %d %d %d" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round"/><rect x="%d" y="%d" width="%d" height="%d" rx="16" fill="%s"/><rect x="%d" y="%d" width="%d" height="4" rx="2" fill="%s"/></g>'
            % (cls, x, y, x, y - 20, x + 30, y - 34, x + 80, y - 40, INK, x - w // 2, y, w, h, INK, x - w // 4, y + h - 9, w // 2, TEAL2))

LEG_C = {'piele': SKIN, 'derma': DERM, 'grasime': '#f3e6c6', 'muschi': MUS, 'energie': TEAL, 'caldura': WARM, 'folicul': '#5b4636', 'sebum': '#e8c86a', 'pigment': '#b98a6a', 'apa': '#7cc8e8', 'rosu': '#e07a7a'}
LEG_L = {'piele': 'Piele', 'derma': 'Dermă', 'grasime': 'Grăsime', 'muschi': 'Mușchi', 'energie': 'Energie', 'caldura': 'Căldură', 'folicul': 'Folicul', 'sebum': 'Sebum', 'pigment': 'Pigment', 'apa': 'Apă', 'rosu': 'Roșeață'}
def legend(*items): return '<ul class="tp-leg">%s</ul>' % ''.join('<li><i style="background:%s"></i>%s</li>' % (LEG_C[k], LEG_L[k]) for k in items)
def chip(x, y, w, text, cls):
    return '<g class="%s"><rect x="%d" y="%d" width="%d" height="40" rx="20" fill="#fff" stroke="rgba(11,11,13,.08)"/><text x="%d" y="%d" text-anchor="middle" font-size="17" font-weight="600" fill="%s">%s</text></g>' % (cls, x, y, w, x + w // 2, y + 26, INK, e(text))

def sc_liposonix(sid):
    cx, cy = 260, 238
    bits = ''.join('<circle class="bit k2" cx="%d" cy="%d" r="3.4" fill="%s" style="--dx:%dpx;--dy:%dpx;transition-delay:%dms"/>' % (cx + dx, cy + dy, TEAL2, 250 - dx, 70 - dy, 60 * i)
                   for i, (dx, dy) in enumerate([(-20, -12), (14, -18), (22, 8), (-8, 20), (-26, 10), (6, -2), (30, -6), (-12, -24)]))
    vessel = '<path class="k3" d="M0 312 C120 300 220 324 330 306 S470 296 520 304" fill="none" stroke="#e7b9ac" stroke-width="9" stroke-linecap="round" opacity=".7"/>'
    body = tissue(sid, hit=(cx, cy, 52), extra=vessel +
                  '<polygon class="k1 h3 beam" points="210,126 310,126 263,%d 257,%d" fill="url(#%s-b)"/>' % (cy, cy, sid) +
                  '<circle class="o2 focus lp" cx="%d" cy="%d" r="58" fill="url(#%s-g)"/>' % (cx, cy, sid) + bits)
    waves = ''.join('<path class="k1 h3 wv lp w%d" d="M230 116 Q260 128 290 116" fill="none" stroke="%s" stroke-width="2.4" stroke-linecap="round"/>' % (i, TEAL) for i in range(3))
    return body + waves + device(260, 64, cls='dev h3') + chip(330, 40, 168, '6-8 săptămâni', 'k3 wk'), legend('piele', 'grasime', 'muschi', 'energie')

def sc_cavitatie(sid):
    rings = ''.join('<circle class="k1 h3 ring lp r%d" cx="260" cy="122" r="40" fill="none" stroke="%s" stroke-width="2"/>' % (i, TEAL) for i in range(4))
    rnd = random.Random(7); bub = ''
    for i in range(26):
        x = rnd.randint(30, 500); y = rnd.randint(176, 310); r = rnd.choice([3, 4, 5, 6])
        bub += '<circle class="k2 h3 bub lp" cx="%d" cy="%d" r="%d" fill="rgba(255,255,255,.75)" stroke="%s" stroke-width="1.3" style="animation-delay:%dms;transition-delay:%dms"/>' % (x, y, r, TEAL2, rnd.randint(0, 1600), i * 40)
    flow = '<path class="k3" d="M0 318 C120 306 220 330 330 312 S470 302 520 310" fill="none" stroke="#e7b9ac" stroke-width="9" stroke-linecap="round" opacity=".7"/>' + ''.join('<circle class="k3 fl lp" cx="0" cy="314" r="4.5" fill="%s" style="animation-delay:%dms"/>' % (TEAL, i * 700) for i in range(4))
    body = tissue(sid, extra=rings + bub + flow)
    head = '<g class="dev h3"><path d="M260 70 C260 44 300 30 350 26" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round"/><circle cx="260" cy="88" r="32" fill="%s"/><circle cx="260" cy="88" r="18" fill="none" stroke="%s" stroke-width="2.5"/></g>' % (INK, INK, TEAL2)
    return body + head, legend('piele', 'grasime', 'muschi', 'energie')

def sc_ems(sid):
    fib = ''.join('<rect x="%d" y="%d" width="%d" height="22" rx="11" fill="#f0cdc6" stroke="#e2aea4" stroke-width="1.5"/>' % (x, y, w)
                  for (x, y, w) in [(14, 234, 150), (176, 234, 160), (348, 234, 160), (40, 264, 180), (232, 264, 150), (394, 264, 120), (14, 294, 130), (156, 294, 180), (348, 294, 160),
                                    (60, 324, 170), (242, 324, 170), (424, 324, 90), (14, 354, 150), (176, 354, 160), (348, 354, 160), (50, 384, 180), (242, 384, 160)])
    field = ''.join('<path class="k1 h3 fld lp" d="M%d 106 C%d %d %d %d %d 106" fill="none" stroke="%s" stroke-width="2" stroke-dasharray="6 9"/>' % (260 - w, 260 - w, 106 + d, 260 + w, 106 + d, 260 + w, TEAL) for (w, d) in [(60, 180), (110, 240), (160, 290)])
    body = tissue(sid, skin=(118, 148), mus=(214, 420), rows=(172, 200), extra='<g class="musc">' + fib + '</g>' + '<path class="k3 tone" d="M0 215 H520" stroke="#d98f80" stroke-width="3"/>')
    pad = '<g class="dev"><path d="M380 70 C400 40 430 30 470 28" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round"/><rect x="140" y="62" width="240" height="44" rx="20" fill="%s"/><ellipse cx="260" cy="84" rx="44" ry="10" fill="none" stroke="%s" stroke-width="2"/><ellipse cx="260" cy="84" rx="24" ry="5" fill="none" stroke="%s" stroke-width="2"/></g>' % (INK, INK, TEAL2, TEAL2)
    return body + field + pad + chip(12, 12, 236, 'până la 20.000 / ședință', 'k2 cnt'), legend('piele', 'grasime', 'muschi', 'energie')

def sc_radiofrecventa(sid):
    bumpy = 'M0 150 C20 140 40 140 60 150 S100 160 120 148 S160 136 180 150 S220 162 240 148 S280 136 300 150 S340 162 360 148 S400 136 420 150 S460 162 480 148 S510 140 520 148 V118 H0Z'
    flat = 'M0 146 C120 144 220 146 300 145 S440 144 520 146 V118 H0Z'
    sept = ''.join('<path d="M%d 152 L%d 318" stroke="#e5c9b8" stroke-width="3"/>' % (x, x + 4) for x in (60, 120, 180, 240, 300, 360, 420, 480))
    lob = ''.join('<ellipse class="lb" cx="%d" cy="226" rx="24" ry="54" fill="%s" stroke="%s" stroke-width="1.4"/>' % (x, CELL, CELLS) for x in (30, 90, 150, 210, 270, 330, 390, 450, 510))
    heat = ''.join('<circle class="k2 h3 ht lp" cx="%d" cy="166" r="76" fill="url(#%s-w)" style="animation-delay:%dms"/>' % (x, sid, i * 500) for i, x in enumerate((110, 260, 410)))
    coll_w = ''.join('<path class="h3" d="M%d 166 q10 -8 20 0 t20 0 t20 0" fill="none" stroke="#d9a38f" stroke-width="2"/>' % x for x in range(20, 500, 70))
    coll_t = ''.join('<path class="k3" d="M%d 166 h60" fill="none" stroke="#c9826c" stroke-width="2.4" stroke-linecap="round"/>' % x for x in range(20, 500, 70))
    arrows = ''.join('<path class="o1 pull" d="M%d 250 v26 m-6 -8 l6 8 l6 -8" fill="none" stroke="#c98b73" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>' % x for x in (122, 242, 362))
    s = ['<g clip-path="url(#%s-c)">' % sid, '<rect x="0" y="118" width="520" height="302" fill="%s"/>' % FAT, lob, sept, arrows,
         '<rect x="0" y="318" width="520" height="102" fill="%s"/>' % MUS, ''.join('<path d="M0 %d H520" stroke="%s" stroke-width="2"/>' % (y, MUSL) for y in range(336, 420, 20)),
         '<rect x="0" y="146" width="520" height="40" fill="%s"/>' % DERM, heat, coll_w, coll_t,
         '<rect x="0" y="118" width="520" height="34" fill="%s"/>' % SKIN, '</g>',
         '<path class="h3" d="%s" fill="#fff"/>' % bumpy, '<path class="k3" d="%s" fill="#fff"/>' % flat, FRAME]
    hp = '<g class="k2 h3 roll lp"><rect x="200" y="74" width="120" height="44" rx="18" fill="%s"/><rect x="214" y="110" width="34" height="8" rx="4" fill="#f2a184"/><rect x="272" y="110" width="34" height="8" rx="4" fill="#f2a184"/><path d="M260 74 C260 52 300 40 350 36" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round"/></g>' % (INK, INK)
    return ''.join(s) + hp, legend('piele', 'grasime', 'muschi', 'caldura')

def sc_hifu_corp(sid):
    pts = ''.join('<g class="k1 pt" style="transition-delay:%dms"><circle cx="%d" cy="236" r="16" fill="url(#%s-g)"/><circle cx="%d" cy="236" r="3.6" fill="%s"/></g>' % (i * 180, x, sid, x, TEAL) for i, x in enumerate(range(70, 470, 50)))
    sag = 'M0 118 H520 V160 C400 168 320 176 260 176 S120 168 0 160Z'
    taut = 'M0 118 H520 V152 H0Z'
    small = '<g class="cells2">%s</g>' % cells((236,), x0=70, dx=50, r=13, cls=' hit')
    body = tissue(sid, skin=(118, 152), mus=(300, 420), rows=(186, 286), extra=small + pts + '<path d="M0 270 H520" stroke="#e6cdb0" stroke-width="3" stroke-dasharray="2 6" stroke-linecap="round"/>')
    skin = '<g clip-path="url(#%s-c)"><path class="h3" d="%s" fill="%s"/><path class="k3" d="%s" fill="%s"/></g>' % (sid, sag, SKIN, taut, SKIN)
    up = ''.join('<path class="k3 upa" d="M%d 108 v-30 m-8 10 l8 -10 l8 10" fill="none" stroke="%s" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' % (x, TEAL) for x in (130, 260, 390))
    cart = '<g class="k1 h3 slide lp"><rect x="30" y="62" width="90" height="44" rx="14" fill="%s"/><rect x="52" y="98" width="46" height="4" rx="2" fill="%s"/></g>' % (INK, TEAL2)
    return body + skin + up + cart, legend('piele', 'grasime', 'muschi', 'energie')

def sc_impachetare(sid):
    body = body_parts(False)[0]
    T = 'translate(260 6) scale(1.06) translate(-150 -222)'
    puffy = '<g class="h3"><path d="%s" transform="translate(260 0) scale(1.07 1) translate(-260 0) %s" fill="#f4d9ce" stroke="#e5bcae" stroke-width="2"/></g>' % (body, T)
    slim = '<g class="k3"><path d="%s" transform="%s" fill="%s" stroke="#e5c3b6" stroke-width="2"/></g>' % (body, T, SKIN)
    base = '<path d="%s" transform="%s" fill="%s" stroke="#e5c3b6" stroke-width="2"/>' % (body, T, SKIN)
    clip = '<clipPath id="%s-l"><path d="%s" transform="%s"/></clipPath><clipPath id="%s-r"><rect x="205" y="0" width="110" height="420"/></clipPath>' % (sid, body, T, sid)
    bands = '<g clip-path="url(#%s-l)"><g clip-path="url(#%s-r)">%s</g></g>' % (sid, sid, ''.join(
        '<rect class="k1 h3 bd" x="190" y="%d" width="140" height="34" rx="12" fill="#efb39d" style="transition-delay:%dms"/>' % (y, i * 240) for i, y in enumerate((70, 132, 194, 256, 318))))
    heat = ''.join('<path class="k1 h3 sh lp" d="M%d %d c-8 -10 8 -18 0 -28 s8 -18 0 -28" fill="none" stroke="#f2a184" stroke-width="2.4" stroke-linecap="round" style="animation-delay:%dms"/>' % (x, y, i * 400)
                   for i, (x, y) in enumerate(((168, 200), (190, 120), (352, 200), (330, 120))))
    flow = ''.join('<path class="k2 h3 up lp" d="M%d 400 C%d 320 %d 200 %d 70" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round" stroke-dasharray="4 14"/>' % (x, x - 2, x + 2, x, TEAL) for x in (238, 282))
    spark = '<g class="k3"><path d="M410 110l5 13 13 5-13 5-5 13-5-13-13-5 13-5z" fill="%s"/><path d="M110 230l3.5 9 9 3.5-9 3.5-3.5 9-3.5-9-9-3.5 9-3.5z" fill="%s" opacity=".7"/></g>' % (TEAL2, TEAL2)
    fade = '<defs><linearGradient id="%s-t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fcfcfd"/><stop offset="1" stop-color="#fcfcfd" stop-opacity="0"/></linearGradient></defs><rect x="40" y="-2" width="440" height="70" fill="url(#%s-t)"/>' % (sid, sid)
    return '<defs>%s</defs>' % clip + base + puffy + slim + bands + heat + flow + spark + fade, legend('piele', 'caldura', 'energie')

def profile(fuller):
    """a face in profile, looking right; fuller = a softer chin and jaw line"""
    chin = ('C384 252 392 270 384 290 C376 312 348 326 318 330 C300 334 290 346 286 360' if fuller else
            'C384 252 396 270 392 286 C386 300 360 304 330 306 C312 308 298 330 290 360')
    return ('M300 20 C340 20 370 44 378 82 C382 102 380 118 390 134 L410 168 C414 176 408 180 400 182 L396 186 C402 194 398 200 394 204 '
            'C400 210 398 220 390 224 C386 234 388 244 384 252 ' + chin + ' L280 420 L120 420 C124 380 120 340 112 300 '
            'C96 250 90 190 104 130 C120 60 200 20 300 20Z')
PROF_FEAT = ('<path d="M352 112 q12 -6 24 0" fill="none" stroke="#b99a8c" stroke-width="2.4" stroke-linecap="round"/><path d="M360 128 q8 4 14 0" fill="none" stroke="#b99a8c" stroke-width="2" stroke-linecap="round"/>'
             '<path d="M380 214 q6 2 10 -1" fill="none" stroke="#c98f80" stroke-width="2.4" stroke-linecap="round"/><path d="M196 120 C210 98 240 86 262 92" fill="none" stroke="rgba(150,110,90,.22)" stroke-width="2"/>'
             '<path d="M334 22 C272 8 190 22 140 70 C104 104 94 162 102 216 C108 258 122 288 142 306 C150 264 152 226 162 194 C178 142 212 98 262 76 C300 60 344 56 376 64 C370 42 356 28 334 22Z" fill="#e7d8ce"/>')
def prof_face():
    return '<path class="h3" d="%s" fill="%s" stroke="#e3c3b4" stroke-width="2"/><path class="k3" d="%s" fill="%s" stroke="#e3c3b4" stroke-width="2"/>' % (profile(True), SKIN, profile(False), SKIN) + PROF_FEAT

def sc_hifu(sid):
    pts = ''.join('<g class="k1 pt" style="transition-delay:%dms"><circle cx="%d" cy="%d" r="15" fill="url(#%s-g)"/><circle cx="%d" cy="%d" r="3.6" fill="%s"/></g>' % (i * 170, x, y, sid, x, y, TEAL)
                  for i, (x, y) in enumerate([(356, 292), (336, 300), (316, 306), (296, 312), (348, 270), (328, 280), (308, 288)]))
    jaw = '<path class="k3 jw" d="M232 236 C268 286 330 300 384 288" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round" pathLength="100"/>' % TEAL
    arr = ''.join('<path class="k2 h3 upa" d="M%d %d l-10 -26 m-6 10 l6 -10 l10 6" fill="none" stroke="%s" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' % (x, y, TEAL) for (x, y) in [(330, 276), (296, 262)])
    tr = '<g class="o1 dev"><g transform="rotate(-24 420 340)"><rect x="370" y="318" width="110" height="40" rx="14" fill="%s"/><rect x="392" y="318" width="64" height="4" rx="2" fill="%s"/></g></g>' % (INK, TEAL2)
    return prof_face() + pts + arr + jaw + tr, legend('piele', 'energie')

def sc_rf_sculpt_gusa(sid):
    glow = '<ellipse class="k1 h3 gl lp" cx="318" cy="292" rx="70" ry="44" fill="url(#%s-w)"/>' % sid
    roller = '<g class="k1 h3 rol lp"><path d="M0 0 C10 20 30 40 60 60" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round" transform="translate(6 6)"/><circle cx="0" cy="0" r="16" fill="%s"/><circle cx="0" cy="0" r="7" fill="#f2a184"/></g>' % (INK, INK)
    strokes = ''.join('<path class="k2 h3 ms lp" d="M%d %d q24 -16 48 0" fill="none" stroke="#e9a58f" stroke-width="2.8" stroke-linecap="round" style="animation-delay:%dms"/>' % (x, y, i * 400) for i, (x, y) in enumerate([(262, 300), (302, 314), (342, 318)]))
    jaw = '<path class="k3 jw" d="M240 250 C280 296 340 306 384 292" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round" pathLength="100"/>' % TEAL
    return prof_face() + glow + strokes + roller + jaw, legend('piele', 'caldura')

def face_front(sag=False):
    jaw = ('C380 300 352 344 300 352 C248 344 220 300 216 262' if sag else 'C370 292 344 334 300 342 C256 334 230 292 216 262')
    return '<path d="M300 64 C356 64 392 104 392 160 C392 198 390 232 384 262 %s C208 232 208 198 208 160 C208 104 244 64 300 64Z" fill="%s" stroke="#e3c3b4" stroke-width="2"/>' % (jaw, SKIN)
FACE_FEAT = ('<path d="M244 160 q20 -12 40 0 M316 160 q20 -12 40 0" fill="none" stroke="#b99a8c" stroke-width="2.4" stroke-linecap="round"/>'
             '<path d="M248 186 q16 8 32 0 M320 186 q16 8 32 0" fill="none" stroke="#a88a7c" stroke-width="2.2" stroke-linecap="round"/>'
             '<path d="M300 196 C296 220 292 236 300 244" fill="none" stroke="#c9a597" stroke-width="2" stroke-linecap="round"/>'
             '<path d="M276 282 q24 14 48 0" fill="none" stroke="#c98f80" stroke-width="2.6" stroke-linecap="round"/>')
NECK = '<path d="M262 330 C264 360 260 392 252 420 H348 C340 392 336 360 338 330" fill="%s" stroke="#e3c3b4" stroke-width="2"/>' % SKIN
HAIR = '<path d="M300 40 C380 40 424 96 420 170 C418 214 420 250 430 300 C410 250 400 200 396 150 C384 100 340 82 300 84 C260 82 216 100 204 150 C200 200 190 250 170 300 C180 250 182 214 180 170 C176 96 220 40 300 40Z" fill="#e9dbd2"/>'

def sc_hifu_full_face(sid):
    P = [(260, 102), (300, 96), (340, 102), (236, 214), (256, 240), (364, 214), (344, 240), (240, 282), (270, 310), (330, 310), (360, 282), (284, 370), (316, 370)]
    pts = ''.join('<g class="k1 pt" style="transition-delay:%dms"><circle cx="%d" cy="%d" r="13" fill="url(#%s-g)"/><circle cx="%d" cy="%d" r="3.2" fill="%s"/></g>' % (i * 110, x, y, sid, x, y, TEAL) for i, (x, y) in enumerate(P))
    arr = ''.join('<path class="k2 h3 upa" d="M%d %d l%d -22 m%d 2 l%d -2 l2 9" fill="none" stroke="%s" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' % (x, y, d * 12, -d * 10, d * 10, TEAL)
                  for (x, y, d) in [(232, 262, -1), (368, 262, 1), (226, 200, -1), (374, 200, 1)])
    jaw = '<path class="k3 jw" d="M216 262 C230 292 256 334 300 342 C344 334 370 292 384 262" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round" pathLength="100"/>' % TEAL
    face = HAIR + NECK + '<g class="h3">%s</g><g class="k3">%s</g>' % (face_front(True), face_front(False)) + FACE_FEAT
    return face + pts + arr + jaw, legend('piele', 'energie')

def sc_biolifting_full_face(sid):
    mesh = ''.join('<path d="M210 %d C260 %d 340 %d 390 %d" fill="none" stroke="%s" stroke-width="1.4"/>' % (y, y - 8, y + 8, y, TEAL2) for y in range(110, 340, 28))
    mesh += ''.join('<path d="M%d 90 C%d 180 %d 260 %d 346" fill="none" stroke="%s" stroke-width="1.4"/>' % (x, x - 6, x + 6, x, TEAL2) for x in range(228, 380, 28))
    lines = '<g class="h3">' + ''.join('<path d="%s" fill="none" stroke="#c79c8c" stroke-width="1.8" stroke-linecap="round"/>' % d for d in ('M270 112 q30 -6 60 0', 'M276 124 q24 -5 48 0', 'M226 194 l-12 -6 M226 202 l-14 0', 'M374 194 l12 -6 M374 202 l14 0', 'M262 262 q-8 14 -4 26', 'M338 262 q8 14 4 26')) + '</g>'
    sweep = '<g clip-path="url(#%s-f)"><circle class="k1 sw lp" cx="300" cy="120" r="92" fill="url(#%s-w)"/><g class="k2 mesh">%s</g><rect class="k3 glow" x="200" y="60" width="200" height="290" fill="#fff"/></g>' % (sid, sid, mesh)
    return HAIR + NECK + face_front(False) + FACE_FEAT + lines + sweep, legend('piele', 'caldura', 'energie')

def sc_rf_sculpt_full_face(sid):
    strokes = ''.join('<path class="k2 ms" d="%s" fill="none" stroke="#e48e73" stroke-width="3" stroke-linecap="round" pathLength="100" style="transition-delay:%dms"/>' % (d, i * 220)
                      for i, d in enumerate(['M282 112 C260 104 240 108 226 120', 'M318 112 C340 104 360 108 374 120', 'M270 230 C246 214 230 200 222 176', 'M330 230 C354 214 370 200 378 176', 'M290 304 C258 300 236 284 224 262', 'M310 304 C342 300 364 284 376 262']))
    drain = ''.join('<path class="k2 dr lp" d="%s" fill="none" stroke="%s" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="3 12"/>' % (d, TEAL) for d in ('M226 262 C232 310 252 340 264 400', 'M374 262 C368 310 348 340 336 400'))
    warm = '<g clip-path="url(#%s-f)"><rect class="k1 h3 wm" x="200" y="60" width="200" height="290" fill="#f2a184"/><circle class="k3 tone" cx="300" cy="170" r="150" fill="url(#%s-s)"/></g>' % (sid, sid)
    return HAIR + NECK + '<g class="h3">%s</g><g class="k3">%s</g>' % (face_front(True), face_front(False)) + FACE_FEAT + warm + strokes + drain, legend('piele', 'caldura', 'energie')

def sc_biolifting(sid):
    deep = 'M0 118 H520 V150 L246 150 L260 198 L274 150 L520 150 V118Z'
    soft = 'M0 118 H520 V150 L274 150 Q260 162 246 150 L0 150Z'
    wavy = ''.join('<path class="h2" d="M%d %d q15 -12 30 0 t30 0 t30 0 t30 0" fill="none" stroke="#dba996" stroke-width="2.4"/>' % (x, y) for x in (20, 190, 360) for y in (206, 242, 278))
    tight = ''.join('<path class="k2" d="M%d %d h120" fill="none" stroke="#cf8f78" stroke-width="2.6" stroke-linecap="round"/>' % (x, y) for x in (20, 190, 360) for y in (206, 242, 278))
    new = ''.join('<path class="k3 nc" d="M%d %d h96" fill="none" stroke="%s" stroke-width="2.6" stroke-linecap="round" pathLength="100" style="transition-delay:%dms"/>' % (x, y, TEAL, i * 90) for i, (x, y) in enumerate([(40, 224), (210, 260), (370, 224), (80, 296), (250, 296), (400, 260)]))
    s = ['<g clip-path="url(#%s-c)">' % sid, '<rect x="0" y="118" width="520" height="302" fill="%s"/>' % DERM,
         '<rect x="0" y="322" width="520" height="98" fill="%s"/>' % FAT, cells((358, 400), r=18),
         '<circle class="k1 h3 ht lp" cx="260" cy="236" r="160" fill="url(#%s-w)"/>' % sid, wavy, tight, new,
         '<rect x="0" y="118" width="520" height="32" fill="%s"/>' % SKIN, '<g class="h3"><path d="M238 117 L260 188 L282 117Z" fill="#f9fafa" stroke="#dfbfb0" stroke-width="1.6" stroke-linejoin="round"/></g>', '<g class="k3"><path d="M238 117 Q260 132 282 117Z" fill="#f9fafa" stroke="#e6cdc0" stroke-width="1.4"/></g>', '</g>', FRAME]
    tip = '<g class="o1"><path d="M330 70 C330 48 370 36 420 32" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round"/><rect x="300" y="64" width="60" height="44" rx="16" fill="%s"/><rect x="314" y="104" width="32" height="6" rx="3" fill="#f2a184"/></g>' % (INK, INK)
    return ''.join(s) + tip, legend('piele', 'derma', 'caldura', 'energie')

def sc_restart(sid):
    flakes = ''.join('<rect class="h2 fk" x="%d" y="%d" width="%d" height="9" rx="4" fill="#efe2d6" stroke="#dcc8b8" transform="rotate(%d %d %d)" style="--fy:%dpx;transition-delay:%dms"/>' % (x, y, w, r, x, y, -40 - (i % 3) * 14, i * 60)
                     for i, (x, y, w, r) in enumerate([(30, 146, 40, -8), (90, 150, 34, 10), (150, 144, 44, -4), (214, 150, 30, 12), (270, 146, 42, -10), (336, 150, 36, 6), (396, 145, 40, -6), (456, 150, 34, 9)]))
    scat = ''.join('<path class="o1" d="M%d 146 l%d %d" stroke="#f2c14e" stroke-width="2.6" stroke-linecap="round"/>' % (x, dx, dy) for (x, dx, dy) in [(100, -34, -30), (190, 20, -40), (280, -10, -46), (370, 36, -26), (460, -30, -38)])
    inc = ''.join('<path d="M%d 40 L%d 146" stroke="#f2c14e" stroke-width="2.6" stroke-linecap="round" opacity=".55"/>' % (x, x + 60) for x in (40, 130, 220, 310, 400))
    refl = ''.join('<path class="k3" d="M%d 146 L%d 40" stroke="#f2c14e" stroke-width="2.6" stroke-linecap="round"/>' % (x + 60, x + 120) for x in (40, 130, 220, 310))
    drops = ''.join('<path class="k2 h3 dp lp" d="M%d 168 c0 0 -7 9 -7 14 a7 7 0 0 0 14 0 c0 -5 -7 -14 -7 -14z" fill="#8fd3ef" style="animation-delay:%dms"/>' % (x, i * 350) for i, x in enumerate((80, 200, 320, 440)))
    cellrow = ''.join('<rect class="sc" x="%d" y="%d" width="50" height="30" rx="12" fill="#fbefe7" stroke="#ecd2c4" stroke-width="1.4"/>' % (x + (28 if k % 2 else 0), y, ) for k, y in enumerate((170, 206, 242)) for x in range(-10, 520, 56))
    s = ['<g clip-path="url(#%s-c)">' % sid, '<rect x="0" y="118" width="520" height="302" fill="%s"/>' % DERM, '<g class="plump">%s</g>' % cellrow,
         '<rect x="0" y="282" width="520" height="138" fill="%s"/>' % FAT, cells((318, 360, 402), r=18), drops,
         '<rect x="0" y="118" width="520" height="32" fill="%s"/>' % SKIN, '<rect class="k3 sheen" x="0" y="118" width="520" height="32" fill="#fffaf5"/>', '</g>', FRAME]
    return inc + ''.join(s) + flakes + scat + refl, legend('piele', 'derma', 'apa')

def sc_hidratare(sid):
    bricks = ''.join('<rect x="%d" y="%d" width="70" height="26" rx="10" fill="#f8e7dc" stroke="#e6cbbb" stroke-width="1.4"/>' % (x + 5, y)
                     for r, y in enumerate((150, 184, 218)) for x in range(-20 + (r % 2) * 40, 520, 80))
    mortar = ''.join('<path class="k3" d="M0 %d H520" stroke="%s" stroke-width="4" stroke-linecap="round" opacity=".6"/>' % (y, TEAL2) for y in (180, 214, 248))
    out = ''.join('<path class="o1 es lp" d="M%d 146 v-26 m-6 8 l6 -8 l6 8" fill="none" stroke="#7cc8e8" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="animation-delay:%dms"/>' % (x, i * 300) for i, x in enumerate((90, 210, 330, 450)))
    inn = ''.join('<path class="k2 h3 dp lp" d="M%d 60 c0 0 -8 10 -8 16 a8 8 0 0 0 16 0 c0 -6 -8 -16 -8 -16z" fill="#8fd3ef" style="animation-delay:%dms"/>' % (x, i * 280) for i, x in enumerate((70, 170, 270, 370, 470)))
    s = ['<g clip-path="url(#%s-c)">' % sid, '<rect x="0" y="118" width="520" height="302" fill="%s"/>' % DERM, '<rect class="k2 wet" x="0" y="118" width="520" height="160" fill="#d9f0fa"/>', '<g class="plump">%s</g>' % bricks, mortar,
         '<rect x="0" y="290" width="520" height="130" fill="%s"/>' % FAT, cells((330, 372, 414), r=18), '</g>', FRAME]
    shield = '<path class="k3" d="M0 146 H520" stroke="%s" stroke-width="5" stroke-linecap="round"/>' % TEAL
    return ''.join(s) + shield + out + inn, legend('piele', 'derma', 'apa')

def sc_antirid(sid):
    deep = 'M0 118 H520 V152 L424 152 L404 196 L384 152 L282 152 L256 212 L230 152 L126 152 L104 200 L82 152 L0 152Z'
    soft = 'M0 118 H520 V152 L424 152 Q404 162 384 152 L282 152 Q256 168 230 152 L126 152 Q104 164 82 152 L0 152Z'
    rise = ''.join('<circle class="k2 h3 rs lp" cx="%d" cy="306" r="9" fill="#fbefe7" stroke="%s" stroke-width="1.6" style="animation-delay:%dms"/>' % (x, TEAL2, i * 380) for i, x in enumerate((70, 150, 230, 310, 390, 470)))
    old = ''.join('<rect class="h3" x="%d" y="%d" width="46" height="18" rx="7" fill="#f3e2d6" stroke="#e3c9b8"/>' % (x, y) for k, y in enumerate((166, 194)) for x in range(4 + k * 26, 520, 52))
    new = ''.join('<rect class="k3" x="%d" y="%d" width="46" height="22" rx="9" fill="#fff4ec" stroke="#ebcdbc"/>' % (x, y) for k, y in enumerate((164, 192)) for x in range(4 + k * 26, 520, 52))
    spark = ''.join('<path class="k2 sp" d="M%d %d l4 10 10 4 -10 4 -4 10 -4 -10 -10 -4 10 -4z" fill="%s" style="transition-delay:%dms"/>' % (x, y, TEAL2, i * 200) for i, (x, y) in enumerate([(130, 236), (300, 252), (440, 230)]))
    s = ['<g clip-path="url(#%s-c)">' % sid, '<rect x="0" y="118" width="520" height="302" fill="%s"/>' % DERM, old, new,
         '<path d="M0 320 H520" stroke="#e6c7b6" stroke-width="3" stroke-dasharray="1 9" stroke-linecap="round"/>', rise, spark,
         '<rect x="0" y="118" width="520" height="34" fill="%s"/>' % SKIN, '<g class="h3"><path d="M84 117 L104 164 L124 117Z" fill="#f9fafa" stroke="#dfbfb0" stroke-width="1.6" stroke-linejoin="round"/><path d="M230 117 L256 178 L282 117Z" fill="#f9fafa" stroke="#dfbfb0" stroke-width="1.6" stroke-linejoin="round"/><path d="M384 117 L404 162 L424 117Z" fill="#f9fafa" stroke="#dfbfb0" stroke-width="1.6" stroke-linejoin="round"/></g>', '<g class="k3"><path d="M84 117 Q104 132 124 117Z" fill="#f9fafa" stroke="#e6cdc0" stroke-width="1.4"/><path d="M230 117 Q256 132 282 117Z" fill="#f9fafa" stroke="#e6cdc0" stroke-width="1.4"/><path d="M384 117 Q404 132 424 117Z" fill="#f9fafa" stroke="#e6cdc0" stroke-width="1.4"/></g>',
         '<rect x="0" y="340" width="520" height="80" fill="%s"/>' % FAT, cells((376, 414), r=18), '</g>', FRAME]
    return ''.join(s), legend('piele', 'derma', 'energie')

def sc_redness(sid):
    caps = ''.join('<path d="M%d %d c20 -14 30 14 50 0 s30 14 50 0 s30 -14 50 0" fill="none" stroke="#e07a7a" stroke-width="3" stroke-linecap="round"/>' % (x, y) for (x, y) in [(20, 200), (200, 230), (340, 196), (70, 266), (300, 274)])
    s = ['<g clip-path="url(#%s-c)">' % sid, '<rect x="0" y="118" width="520" height="302" fill="%s"/>' % DERM, '<g class="caps">%s</g>' % caps,
         '<rect x="0" y="310" width="520" height="110" fill="%s"/>' % FAT, cells((346, 390), r=18),
         '<rect x="0" y="118" width="520" height="38" fill="%s"/>' % SKIN, '<rect class="red" x="0" y="118" width="520" height="150" fill="#ef9a94"/>',
         '<rect class="k2 h3 cool lp" x="-200" y="118" width="200" height="200" fill="url(#%s-cool)"/>' % sid, '</g>', FRAME]
    bar = '<path class="k3" d="M0 156 H520" stroke="%s" stroke-width="5" stroke-linecap="round"/>' % TEAL
    leaf = '<g class="k2"><circle cx="452" cy="64" r="30" fill="#e8f7f4"/><path d="M440 76c0-14 10-24 24-24 0 14-10 24-24 24zM440 76l12-12" fill="none" stroke="%s" stroke-width="2.4" stroke-linecap="round"/></g>' % TEAL
    return ''.join(s) + bar + leaf, legend('piele', 'rosu', 'energie')

def sc_sebum_off(sid):
    pore = 'M0 118 H520 V150 H320 C292 150 284 170 278 210 C274 236 268 250 260 250 C252 250 246 236 242 210 C236 170 228 150 200 150 H0Z'
    plug = '<g class="h2 plug"><path d="M236 150 C244 160 246 190 250 214 C254 236 266 236 270 214 C274 190 276 160 284 150Z" fill="#e8c86a"/><circle cx="260" cy="146" r="10" fill="#d9b04a"/></g>'
    infl = '<circle class="o1 inf lp" cx="260" cy="214" r="84" fill="#ef9a94"/>'
    gland = '<ellipse cx="222" cy="282" rx="26" ry="18" fill="#f3e3b5" stroke="#e2c98a" stroke-width="1.6"/><ellipse cx="298" cy="282" rx="26" ry="18" fill="#f3e3b5" stroke="#e2c98a" stroke-width="1.6"/>'
    drop = '<circle class="k3 sd lp" cx="260" cy="250" r="5" fill="#e8c86a"/>'
    bub = ''.join('<circle class="o2 bb lp" cx="%d" cy="%d" r="%d" fill="#fff" stroke="%s" stroke-width="1.4" style="animation-delay:%dms"/>' % (x, y, r, TEAL2, i * 260) for i, (x, y, r) in enumerate([(248, 226, 6), (272, 204, 5), (256, 184, 7), (266, 238, 4), (252, 164, 5)]))
    s = ['<g clip-path="url(#%s-c)">' % sid, '<rect x="0" y="118" width="520" height="302" fill="%s"/>' % DERM, infl, gland,
         '<rect x="0" y="330" width="520" height="90" fill="%s"/>' % FAT, cells((366, 408), r=18),
         '<path d="%s" fill="%s"/>' % (pore, SKIN), plug, drop, bub, '</g>', FRAME]
    ok = '<g class="k3"><circle cx="452" cy="64" r="30" fill="#e8f7f4"/><path d="M438 64l9 9 18-18" fill="none" stroke="%s" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></g>' % TEAL
    return ''.join(s) + ok, legend('piele', 'sebum', 'rosu')

def sc_microneedling(sid):
    spots = ''.join('<ellipse cx="%d" cy="%d" rx="%d" ry="7" fill="#b98a6a"/>' % (x, y, rx) for (x, y, rx) in [(80, 138, 26), (210, 140, 20), (330, 137, 30), (450, 139, 22)])
    ch = ''.join('<path class="k1 ch" d="M%d 156 v40" stroke="#c98f80" stroke-width="2" stroke-linecap="round" style="transition-delay:%dms"/>' % (x, (i % 8) * 80) for i, x in enumerate(range(40, 500, 32)))
    parts = ''.join('<circle class="k2 h3 pr lp" cx="%d" cy="150" r="4.5" fill="%s" style="animation-delay:%dms"/>' % (x, TEAL, (i % 5) * 260) for i, x in enumerate(range(56, 500, 64)))
    s = ['<g clip-path="url(#%s-c)">' % sid, '<rect x="0" y="118" width="520" height="302" fill="%s"/>' % DERM,
         '<rect x="0" y="300" width="520" height="120" fill="%s"/>' % FAT, cells((338, 382), r=18),
         '<rect x="0" y="118" width="520" height="40" fill="%s"/>' % SKIN, '<g class="spots">%s</g>' % spots, ch, parts,
         '<rect class="k3 sheen" x="0" y="118" width="520" height="40" fill="#fff6f0"/>', '</g>', FRAME]
    pen = '<g class="o1 pen lp"><rect x="200" y="40" width="120" height="50" rx="16" fill="%s"/>%s</g>' % (INK, ''.join('<path d="M%d 90 v10" stroke="#8a8f98" stroke-width="2"/>' % x for x in range(214, 310, 12)))
    sun = '<g class="k3"><circle cx="452" cy="64" r="30" fill="#fff3d6"/><g transform="translate(440 52)" color="#d99a1e">%s</g></g>' % icon('sun').replace('class="ic"', 'width="24" height="24"')
    return ''.join(s) + pen + sun, legend('piele', 'pigment', 'energie')

def sc_periocular(sid):
    eye = ('<path d="M90 180 C150 120 300 110 400 170" fill="none" stroke="#b99a8c" stroke-width="3" stroke-linecap="round"/>'
           '<path d="M120 196 C200 232 320 230 390 186" fill="none" stroke="#a88a7c" stroke-width="3.4" stroke-linecap="round"/>'
           + ''.join('<path d="M%d %d l%d 16" stroke="#7d665a" stroke-width="2.4" stroke-linecap="round"/>' % (x, y, d) for (x, y, d) in [(150, 212, -4), (180, 222, -3), (210, 228, -1), (240, 230, 0), (270, 229, 1), (300, 225, 2), (330, 216, 3), (356, 204, 4)]))
    dark = '<path class="dk" d="M120 214 C200 268 320 266 392 206 C380 262 320 300 250 300 C180 300 132 262 120 214Z" fill="#a98a9c"/>'
    lines = '<g class="h3">' + ''.join('<path d="%s" fill="none" stroke="#c79c8c" stroke-width="2" stroke-linecap="round"/>' % d for d in ('M410 170 l38 -12', 'M412 186 l40 2', 'M408 200 l36 14')) + '</g>'
    pts = [(x, 250 + int(18 * math.sin(x / 40))) for x in range(150, 380, 20)] + [(x, 276 + int(10 * math.sin(x / 50))) for x in range(180, 350, 24)]
    dots = ''.join('<circle class="k1 h3 nd" cx="%d" cy="%d" r="3" fill="#c98f80" style="transition-delay:%dms"/>' % (x, y, i * 50) for i, (x, y) in enumerate(pts))
    drops = ''.join('<circle class="k2 h3 hy lp" cx="%d" cy="%d" r="5" fill="#8fd3ef" style="animation-delay:%dms"/>' % (x, y, i * 300) for i, (x, y) in enumerate([(190, 244), (250, 262), (310, 256), (360, 236)]))
    bg = '<rect x="0" y="20" width="520" height="380" rx="26" fill="%s"/><path d="M60 110 C160 70 320 60 450 100" fill="none" stroke="#d8bfb2" stroke-width="10" stroke-linecap="round"/>' % SKIN
    glow = '<ellipse class="k3 gw" cx="256" cy="260" rx="160" ry="56" fill="url(#xperiocular-s)"/>'
    return bg + dark + glow + eye + lines + dots + drops, legend('piele', 'apa', 'energie')

def sc_masaj_facial(sid):
    bust = '<path d="M120 420 C130 372 190 352 252 344 C262 330 264 300 262 240 H338 C336 300 338 330 348 344 C410 352 470 372 480 420Z" fill="%s" stroke="#e3c3b4" stroke-width="2"/>' % SKIN
    head = '<path d="M300 40 C350 40 388 76 388 132 C388 172 384 206 374 232 C360 268 334 292 300 298 C266 292 240 268 226 232 C216 206 212 172 212 132 C212 76 250 40 300 40Z" fill="%s" stroke="#e3c3b4" stroke-width="2"/>' % SKIN
    hr = '<path d="M300 22 C372 22 410 70 404 140 C392 100 360 70 300 70 C240 70 208 100 196 140 C190 70 228 22 300 22Z" fill="#e9dbd2"/>'
    feat = '<path d="M252 138 q16 8 32 0 M316 138 q16 8 32 0" fill="none" stroke="#a88a7c" stroke-width="2.4" stroke-linecap="round"/><path d="M280 228 q20 10 40 0" fill="none" stroke="#c98f80" stroke-width="2.6" stroke-linecap="round"/>'
    def orb(cx, cy, r, d): return '<g class="o1 orb lp" style="transform-origin:%dpx %dpx;animation-delay:%dms"><circle cx="%d" cy="%d" r="18" fill="#e48e73" opacity=".2"/><circle cx="%d" cy="%d" r="8" fill="#e48e73"/></g>' % (cx, cy, d, cx + r, cy, cx + r, cy)
    s1 = orb(300, 64, 40, 0) + orb(258, 180, 24, 300) + orb(342, 180, 24, 600)
    st = ''.join('<path class="k2 ms" d="%s" fill="none" stroke="#e48e73" stroke-width="3" stroke-linecap="round" pathLength="100" style="transition-delay:%dms"/>' % (d, i * 260) for i, d in enumerate(['M300 300 V344', 'M276 304 C270 322 262 334 250 346', 'M324 304 C330 322 338 334 350 346', 'M230 372 C260 360 340 360 370 372', 'M210 396 C260 384 340 384 390 396']))
    calm = ''.join('<circle class="k3 br lp" cx="300" cy="170" r="150" fill="none" stroke="%s" stroke-width="2" style="animation-delay:%dms"/>' % (TEAL2, i * 1200) for i in range(3))
    return calm + bust + hr + head + feat + s1 + st, legend('piele', 'caldura', 'energie')

def sc_epilare(sid):
    fol, hair = '', ''
    for i, x in enumerate((130, 260, 390)):
        fol += ('<g class="fo">' +
                '<path d="M%d 300 C%d 260 %d 200 %d 148" stroke="#e2c6b6" stroke-width="18" stroke-linecap="round" fill="none"/>' % (x, x - 2, x + 2, x) +
                '<path class="shaft" d="M%d 300 C%d 260 %d 200 %d 118" stroke="#3a2c24" stroke-width="5" stroke-linecap="round" fill="none"/>' % (x, x - 2, x + 2, x) +
                '<ellipse class="bulb" cx="%d" cy="306" rx="16" ry="20" fill="#5b4636"/>' % x +
                '<ellipse class="k2 h3 bglow" cx="%d" cy="306" rx="38" ry="42" fill="url(#%s-w)"/>' % (x, sid) +
                '<circle class="o2 hd lp" cx="%d" cy="150" r="7" fill="#f28a5c" style="animation-delay:%dms"/>' % (x, i * 260) + '</g>')
        hair += '<path class="h3 hr" d="M%d 122 C%d 100 %d 84 %d 66" stroke="#3a2c24" stroke-width="5" stroke-linecap="round" fill="none"/>' % (x, x + 4, x + 10, x + 20)
    s = ['<g clip-path="url(#%s-c)">' % sid, '<rect x="0" y="118" width="520" height="302" fill="%s"/>' % DERM,
         '<rect x="0" y="350" width="520" height="70" fill="%s"/>' % FAT, '<rect x="0" y="118" width="520" height="30" fill="%s"/>' % SKIN,
         fol, '<rect class="k3 sheen" x="0" y="118" width="520" height="30" fill="#fff6f0"/>', '</g>', FRAME]
    beam = '<polygon class="o1 lz lp" points="150,62 370,62 470,148 50,148" fill="#f28a5c"/>'
    hp = '<g class="h3"><rect x="170" y="20" width="180" height="42" rx="16" fill="%s"/><rect x="200" y="56" width="120" height="6" rx="3" fill="#8fd3ef"/></g>' % INK
    cool = '<g class="o1"><rect x="380" y="18" width="128" height="34" rx="17" fill="#eef8fd"/><text x="444" y="41" text-anchor="middle" font-size="15.5" font-weight="600" fill="#2b7fa3">răcire activă</text></g>'
    return ''.join(s) + hair + beam + hp + cool, legend('piele', 'folicul', 'caldura')

SCENES = {'liposonix': sc_liposonix, 'cavitatie': sc_cavitatie, 'ems': sc_ems, 'radiofrecventa': sc_radiofrecventa, 'hifu-corp': sc_hifu_corp,
          'impachetare': sc_impachetare, 'hifu': sc_hifu, 'rf-sculpt-gusa': sc_rf_sculpt_gusa, 'biolifting': sc_biolifting,
          'hifu-full-face': sc_hifu_full_face, 'biolifting-full-face': sc_biolifting_full_face, 'rf-sculpt-full-face': sc_rf_sculpt_full_face,
          'restart': sc_restart, 'masaj-facial': sc_masaj_facial, 'hidratare': sc_hidratare, 'antirid': sc_antirid, 'redness': sc_redness,
          'sebum-off': sc_sebum_off, 'microneedling': sc_microneedling, 'periocular': sc_periocular, 'epilare': sc_epilare}
VIEW = {'hifu-full-face': '120 30 360 390', 'biolifting-full-face': '120 30 360 390', 'rf-sculpt-full-face': '120 30 360 390', 'masaj-facial': '100 0 400 420',
        'hifu': '90 10 420 410', 'rf-sculpt-gusa': '90 10 420 410', 'impachetare': '40 0 440 420', 'periocular': '0 10 520 400'}

def scene(x):
    a = x['how'].get('anim') or x['id']
    sid = 'x' + re.sub(r'[^a-z0-9]', '', a)
    body, leg = SCENES[a](sid)
    label = 'Cum funcționează %s: %s.' % (x['name'], '; '.join(s['b'] + ' ' + s['t'] for s in x['how']['steps']))
    return a, '<svg class="tp-sv" viewBox="%s" role="img" aria-label="%s">%s%s</svg>' % (VIEW.get(a, '0 0 520 420'), e(label), defs(sid), body), leg

# ======================================================================================= the maps (body, face)
def spline(pts, closed=True):
    """a smooth path through the points (Catmull-Rom as cubic Béziers)"""
    n = len(pts); d = 'M%.1f %.1f' % pts[0]
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        p0 = pts[(i - 1) % n] if (closed or i > 0) else pts[i]; p1 = pts[i]; p2 = pts[(i + 1) % n]
        p3 = pts[(i + 2) % n] if (closed or i + 2 < n) else p2
        c1 = (p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6); c2 = (p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)
        d += ' C%.1f %.1f %.1f %.1f %.1f %.1f' % (c1[0], c1[1], c2[0], c2[1], p2[0], p2[1])
    return d + ('Z' if closed else '')
def body_parts(m=False):
    """a calm front silhouette in a 300 x 610 box, one outline (neck, arms, legs); m = broader shoulders, straighter waist"""
    k = 1 if not m else 0
    R = [(161, 84), (162, 102), (180 + 8 * (1 - k), 110), (198 + 10 * (1 - k), 118), (209 + 10 * (1 - k), 134), (213 + 10 * (1 - k), 172), (218 + 8 * (1 - k), 236),
         (225 + 6 * (1 - k), 296), (229 + 6 * (1 - k), 334), (233 + 6 * (1 - k), 358), (227 + 6 * (1 - k), 376), (219 + 6 * (1 - k), 362), (217 + 6 * (1 - k), 334),
         (208 + 6 * (1 - k), 294), (203 + 6 * (1 - k), 238), (196 + 8 * (1 - k), 172), (190 + 8 * (1 - k), 168), (188 + 8 * (1 - k), 200), (178 + 12 * (1 - k), 246),
         (196 - 2 * (1 - k), 300), (197 - 2 * (1 - k), 352), (186, 420), (183, 456), (188, 512), (178, 572), (176, 588), (182, 600), (157, 600), (158, 584),
         (159, 514), (160, 456), (159, 404), (155, 350), (150, 340)]
    L = [(300 - x, y) for x, y in reversed(R[:-1])]
    head = 'M150 20 C168 20 180 35 180 56 C180 78 167 94 150 94 C133 94 120 78 120 56 C120 35 132 20 150 20Z'
    return [spline(R + L), head]

BODY_Z = {  # zone → (side, shape, geometry) in the 300 x 610 box of one figure
 'Abdomen': ('f', 'ellipse', (150, 262, 30, 30)), 'Flancuri': ('f', 'pair', (150, 262, 30, 9, 24)), 'Coapse': ('f', 'pair', (150, 396, 25, 21, 40)),
 'Abdomen superior': ('f', 'ellipse', (150, 246, 28, 14)), 'Abdomen inferior': ('f', 'ellipse', (150, 280, 28, 15)),
 'Coapse interior': ('f', 'pair', (150, 400, 14, 10, 36)), 'Coapse exterior': ('f', 'pair', (150, 392, 36, 10, 38)),
 'Brațe': ('f', 'pair', (150, 204, 58, 11, 36)), 'Gambe': ('f', 'pair', (150, 512, 23, 13, 34)), 'Zona lombară': ('b', 'ellipse', (150, 264, 32, 20)),
 'Fese': ('b', 'pair', (150, 320, 22, 22, 24)), 'Zona sutien': ('b', 'ellipse', (150, 190, 40, 14)),
}
EPI_Z = {
 'full-body': ('f', 'all', None), 'axile': ('f', 'pair', (150, 168, 43, 8, 11)), 'antebrate': ('f', 'pair', (150, 294, 66, 10, 30)), 'brate-total': ('f', 'pair', (150, 250, 61, 13, 100)),
 'maini-laba-piciorului': ('f', 'pair', (150, 358, 76, 10, 17)), 'areole-mamare': ('f', 'pair', (150, 184, 17, 7, 7)), 'piept': ('f', 'ellipse', (150, 184, 34, 20)),
 'umeri': ('f', 'pair', (150, 122, 46, 15, 11)), 'abdomen': ('f', 'ellipse', (150, 262, 30, 30)), 'linie-bikini': ('f', 'ellipse', (150, 322, 26, 9)),
 'linia-alba': ('f', 'ellipse', (150, 286, 4, 26)), 'inghinal-total': ('f', 'ellipse', (150, 330, 22, 14)), 'fese': ('b', 'pair', (150, 320, 22, 22, 24)),
 'labii-interfesieri': ('b', 'ellipse', (150, 338, 7, 16)), 'zona-lombara': ('b', 'ellipse', (150, 264, 32, 20)), 'spate-integral': ('b', 'ellipse', (150, 196, 44, 72)),
 'picior-scurt': ('f', 'pair', (150, 516, 23, 15, 46)), 'picior-lung': ('f', 'pair', (150, 466, 23, 22, 124)), 'fata-complet': ('f', 'ellipse', (150, 56, 28, 34)),
 'contur-barba-gat': ('f', 'ellipse', (150, 92, 18, 12)),
}
EPI_DOTS = ('fata-complet', 'axile', 'brate-total', 'piept', 'abdomen', 'inghinal-total', 'picior-lung', 'spate-integral', 'zona-lombara', 'fese', 'umeri', 'contur-barba-gat')

def region(shape, g, key):
    if shape == 'ellipse':
        return '<ellipse class="rg" data-tp-region="%s" cx="%d" cy="%d" rx="%d" ry="%d"/>' % (e(key), g[0], g[1], g[2], g[3])
    if shape == 'pair':
        return ''.join('<ellipse class="rg" data-tp-region="%s" cx="%d" cy="%d" rx="%d" ry="%d"/>' % (e(key), g[0] + s * g[2], g[1], g[3], g[4]) for s in (-1, 1))
    return ''
def dot(x, y, key, label, gattr=''):
    return ('<g class="hs" data-tp-zone="%s"%s aria-label="%s"><circle class="hit" cx="%d" cy="%d" r="22"/><circle class="halo" cx="%d" cy="%d" r="13"/><circle class="ring" cx="%d" cy="%d" r="8.5"/><circle class="pt" cx="%d" cy="%d" r="3.6"/></g>'
            % (e(key), gattr, e(label), x, y, x, y, x, y, x, y))
def dot_at(shape, g):
    return (g[0], g[1]) if shape == 'ellipse' else (g[0] + g[2], g[1])

def body_map(keys, sid, epi=False, labels=None, genders=None):
    Z = EPI_Z if epi else BODY_Z
    sides = ['f', 'b'] if any(Z.get(k, ('',))[0] == 'b' for k in keys) else ['f']
    figs = []
    for n, side in enumerate(sides):
        sil = ''
        for g in (('w', 'm') if epi else ('w',)):
            parts = body_parts(g == 'm')
            mark = ('<path class="ln" d="M150 112 V318"/><path class="ln" d="M126 150 q24 12 48 0"/>' if side == 'b'
                    else '<path class="ln" d="M147 270 q3 3 6 0"/><path class="ln" d="M128 186 q22 10 44 0"/><path class="ln" d="M150 300 V336"/>')
            sil += '<g class="fig%s">%s%s</g>' % (' g-' + g if epi else '', ''.join('<path d="%s"/>' % d for d in parts), mark)
        clip = '<clipPath id="%s-%s">%s</clipPath>' % (sid, side, ''.join('<path d="%s"/>' % d for d in body_parts(False)))
        regs = ''.join(region(Z[k][1], Z[k][2], k) for k in keys if k in Z and Z[k][0] == side)
        if epi and 'full-body' in keys: regs += '<rect class="rg" data-tp-region="full-body" x="0" y="100" width="300" height="510"/>'
        dots = ''
        for k in keys:
            if k not in Z or Z[k][0] != side or Z[k][1] not in ('ellipse', 'pair'): continue
            if epi and k not in EPI_DOTS: continue
            x, y = dot_at(Z[k][1], Z[k][2])
            dots += dot(x, y, k, (labels or {}).get(k, k), (' data-gx="%s"' % genders[k]) if epi else '')
        figs.append('<g transform="translate(%d 0)"><defs>%s</defs><g clip-path="url(#%s-%s)"><g class="rgs" filter="url(#%s-glow)">%s</g></g>%s%s<text class="cap" x="150" y="640" text-anchor="middle">%s</text></g>'
                    % (n * 300, clip, sid, side, sid, regs, sil, dots, 'Față' if side == 'f' else 'Spate'))
    glow = '<defs><filter id="%s-glow" x="-60%%" y="-60%%" width="220%%" height="220%%"><feGaussianBlur stdDeviation="7"/></filter></defs>' % sid
    return '<svg class="tp-body" viewBox="-6 6 %d 650" role="img" aria-label="Zonele tratabile" style="--glow:url(#%s-glow)">%s%s</svg>' % (300 * len(sides) + 12, sid, glow, ''.join(figs))

FACE_Z = {  # zone → (shape, geometry, dot position) in the bust drawing
 'Scalp': ('path', 'M204 120 C206 70 248 40 300 40 C352 40 394 70 396 120 C380 92 344 82 300 84 C256 82 220 92 204 120Z', (300, 58)),
 'Frunte': ('ellipse', (300, 118, 66, 26), (300, 114)), 'Periocular': ('pair', (300, 170, 44, 30, 16), (344, 172)),
 'Pomeți': ('pair', (300, 218, 60, 26, 20), (360, 216)), 'Față': ('path', FACE_D, (300, 236)),
 'Contur mandibular': ('path', 'M214 262 C230 300 256 334 300 342 C344 334 370 300 386 262 L374 256 C362 290 340 322 300 328 C260 322 238 290 226 256Z', (362, 300)),
 'Gușă': ('ellipse', (300, 350, 44, 16), (300, 352)), 'Gât': ('ellipse', (300, 390, 38, 22), (300, 394)),
 'Decolteu': ('ellipse', (300, 448, 110, 26), (300, 446)), 'Perioral': ('ellipse', (300, 282, 40, 20), (300, 282)),
}
def face_map(show, tappable, sid='mf'):
    hd = ('<path class="hair" d="M300 40 C380 40 424 96 420 170 C418 214 420 250 430 300 C410 250 400 200 396 150 C384 100 340 82 300 84 C260 82 216 100 204 150 C200 200 190 250 170 300 C180 250 182 214 180 170 C176 96 220 40 300 40Z"/>'
          '<path class="sk" d="M130 480 C136 440 200 424 252 414 C262 398 264 372 262 330 H338 C336 372 338 398 348 414 C400 424 464 440 470 480Z"/>'
          '<path class="sk" d="%s"/>' % FACE_D +
          '<path class="ft" d="M244 160 q20 -12 40 0 M316 160 q20 -12 40 0"/><path class="ft" d="M248 186 q16 8 32 0 M320 186 q16 8 32 0"/>'
          '<path class="ft" d="M300 196 C296 220 292 236 300 244"/><path class="ft lip" d="M276 282 q24 14 48 0"/>')
    regs, dots = '', ''
    for z in show:
        if z not in FACE_Z: continue
        kind, g, (lx, ly) = FACE_Z[z]
        if kind == 'path': regs += '<path class="rg" data-tp-region="%s" d="%s"/>' % (e(z), g)
        elif kind == 'ellipse': regs += '<ellipse class="rg" data-tp-region="%s" cx="%d" cy="%d" rx="%d" ry="%d"/>' % (e(z), g[0], g[1], g[2], g[3])
        else: regs += ''.join('<ellipse class="rg" data-tp-region="%s" cx="%d" cy="%d" rx="%d" ry="%d"/>' % (e(z), g[0] + s * g[2], g[1], g[3], g[4]) for s in (-1, 1))
        if tappable: dots += dot(lx, ly, z, z)
    glow = '<defs><filter id="%s-glow" x="-60%%" y="-60%%" width="220%%" height="220%%"><feGaussianBlur stdDeviation="7"/></filter></defs>' % sid
    return '<svg class="tp-face" viewBox="130 24 340 466" role="img" aria-label="Zonele tratate">%s<g class="rgs" filter="url(#%s-glow)">%s</g>%s%s</svg>' % (glow, sid, regs, hd, dots)

# ======================================================================================= the page
import os
R_HERO = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'brand_asset', 'tratamente', 'hero') + os.sep
def eyebrow(t, cls=''): return '<p class="tp-eye%s">%s</p>' % (cls, e(t))
def head(eye, h2, lead='', cls=''):
    return '<header class="tp-head%s">%s<h2>%s</h2>%s</header>' % (cls, eyebrow(eye), h2, '<p class="tp-lead">%s</p>' % e(lead) if lead else '')
def sale(pid, full):
    """the online price of one session (one zone): its own price (shop-prices.json) or the list price -PCT%"""
    o = OWN.get(pid)
    return o if o and 0 < o < full else full * (100 - PCT) / 100
def pct_of(pid, full):
    """the discount it really is, never rounded up (the server's pctOf)"""
    p = sale(pid, full)
    return int((full - p) * 100 // full) if full and p < full else 0
def bf(full, pid=None): return lei(sale(pid, full))
def zone_px(pid, zone, full):
    """(the crossed price, what she pays) of one session on a zone: the zone's own price (shop-prices.json zones), else the
    product's online price"""
    o = (ZONEP.get(pid) or {}).get(zone)
    if o and 0 < o.get('price', 0) <= o.get('full', 0): return o['full'], o['price']
    b = (BFZ.get(pid) or {}).get(zone)
    if b and 0 < b < full: return full, b
    return full, sale(pid, full)
def first_px(pid, zones, full):
    """the price the page shows first: its first zone's (the one ticked when it opens), else the treatment's"""
    return zone_px(pid, zones[0], full) if zones else (full, sale(pid, full))
def pct2(f, p): return int((f - p) * 100 // f) if f and p < f else 0
FFOF = {'hifu': 'hifu-full-face', 'biolifting': 'biolifting-full-face'}
def cover(pid):
    """(the zones its Full Face holds, in her words) or None (it holds every zone)"""
    c = COVERS.get(FFOF.get(pid, ''))
    return (c['zones'], c.get('text', '')) if c and c.get('zones') else None
def saved(full, pid=None): return lei(full - sale(pid, full))

TM_CELLS = ''.join('<i><b data-u="%d">00</b><small data-uu="%d">%s</small></i>' % (k, k, u) for k, u in enumerate(('zile', 'ore', 'min', 'sec')))
# what one zone is (the owner, 27.11: „la 320 nu e tot abdomenul”; only Liposonix and HIFU corporal)
ZONE_NOTE = {
 'liposonix': 'O zonă: abdomenul inferior sau superior, coapsele interior sau exterior, flancurile, brațele sau zona lombară. Tot abdomenul înseamnă 2 zone.',
 'hifu-corp': 'O zonă: abdomenul inferior sau superior, coapsele interior sau exterior, brațele, gambele sau zona lombară. Tot abdomenul înseamnă 2 zone.',
}
def buybox(x, zones, sess, full, epi):
    out = ['<div class="tp-buy" data-tp-buy id="cumpara">',
           '<div class="tp-buy-h"><span class="tp-bf"><i></i>Reduceri de Crăciun · -%d%%</span><span class="tp-cd-l">Oferta se încheie în</span></div>' % PCT,
           '<div class="tp-cells sm" data-tp-tm role="timer" aria-label="Timpul rămas">%s</div>' % TM_CELLS]
    if epi:
        out.append('<div class="tp-opt"><p class="tp-l">Pentru</p><div class="tp-seg" role="group" aria-label="Pentru"><button type="button" data-tp-g="f" aria-pressed="true">Femei</button><button type="button" data-tp-g="m" aria-pressed="false">Bărbați</button></div></div>')
        out.append('<div class="tp-opt"><p class="tp-l">Zona</p><div class="tp-chips sc" role="group" aria-label="Zona">%s</div></div>' % ''.join(
            '<button type="button" data-tp-zone="%s" data-gx="%s" aria-pressed="%s"%s>%s</button>' % (k, g, 'true' if k == 'full-body' else 'false', '' if 'f' in g else ' hidden', e(lab)) for k, lab, g in epi_keys()))
    elif zones:
        out.append('<div class="tp-opt"><p class="tp-l">Zona</p><div class="tp-chips" role="group" aria-label="Zona">%s</div></div>' % (''.join(
            '<button type="button" data-tp-zone="%s" aria-pressed="%s">%s</button>' % (e(z), 'true' if i == 0 else 'false', e(z)) for i, z in enumerate(zones))
            # „Toate zonele” (the owner, 25.11): the server's twin product <id>-toate (api/_lib/shop.js ALLZ)
            + ('<button type="button" data-tp-zone="Full Body" aria-pressed="false" class="all">Full Body</button>' if x['id'] in ('liposonix', 'cavitatie', 'radiofrecventa', 'hifu-corp', 'ems') and len(zones) > 1 else '')
            # „Full Face” on the face's zones (the owner, 25.11): HIFU Full Face, BioLifting Full Face (v2/pp.js FULLF)
            + ('<button type="button" data-tp-zone="Full Face" aria-pressed="false" class="all">Full Face</button>' if x['id'] in ('hifu', 'biolifting') else '')))
    if zones and not epi and x['id'] in ZONE_NOTE: out.append('<p class="tp-zdef">%s</p>' % e(ZONE_NOTE[x['id']]))
    out.append('<div class="tp-opt"><p class="tp-l">Câte ședințe</p><div class="tp-seg" role="group" aria-label="Câte ședințe">%s</div></div>' % ''.join(
        '<button type="button" data-tp-n="%d" aria-pressed="%s">%d×</button>' % (n, 'true' if n == 1 else 'false', n) for n in sess))
    pid = x.get('pp') or x['id']
    out.append('<div class="tp-pr"><b data-tp-price>%s</b><s data-tp-full>%s</s><span class="tp-pct">-%d%%</span></div>' % (bf(full, pid), lei(full), pct_of(pid, full)))
    out.append('<p class="tp-save"><span data-tp-save>Economisești %s</span><span class="tp-per" data-tp-per>o ședință</span></p>' % saved(full, pid))
    out.append('<button type="button" class="btn book gold tp-cta" data-tp-add>Programează online%s</button>' % ARROW)
    out.append('<p class="tp-fine">%s Alegi ziua și ora, apoi plătești online, cu cardul.</p></div>' % icon('lock'))
    return ''.join(out)

H1NAME = {'epilare': 'Epilare laser'}
# the laser's device, said plainly wherever the laser is (the owner, 3.12: „Oriunde avem epilare laser să fie scris epilare laser și
# mai jos certificat medical”; „Aparat certificat medical”, his words since 25.11)
CERT_LINE = 'Elysion Pro U · aparat certificat medical'
CERT = 'Epilare laser cu Elysion Pro U, aparat certificat medical'
# the laser's written guarantee, word for word as the site stated it until 1.12 (the Elysion Pro U page, Politica de garanție)
GUARANTEE = 'Dacă, după protocolul complet recomandat de noi, părul crește la loc ca înainte, continuăm gratuit până nu mai e nevoie.'
# (George, 3.12: the guarantee holds for both 8-session packages)
GUARANTEE_PK = 'Garanția se aplică pachetelor Full Body și inghinal + axile, de 8 ședințe.'
GUARANTEE_PTS = ('Stabilim la prima ședință dacă ești un caz potrivit', 'Ședințele respectate la intervalele recomandate',
                 'Fără epilat cu ceara sau penseta între ședințe', 'Valabil pe zona tratată în cadrul cursului')

# ---------------------------------------------------------------- the laser, as an AI answer quotes it (search, 3.12: Google's AI
# Mode sent „3-4 zone sau Full Body”, „fără plată în avans” and „piele sensibilă” to other clinics). Our own facts, in the shape
# it lifts: a question, one plain sentence, then the detail. Nothing typed that the code does not hold: the zones' list prices
# (api/_lib/price-list.gen.json, the women's rows), the packages (api/_lib/shop.js LADDER), the device's words (the Elysion Pro
# U page, v2/src/_proc/epilare-laser.html), the first-session test (the clinic's protocol, api/_lib/defaults.js), the
# rescheduling line (v2/shop.js). Nothing on paying in advance, deposits, weekends or a free consultation (the owner, 3.12)
EPI_CMP = ('epilare-axile', 'epilare-inghinal-total', 'epilare-picior-lung', 'epilare-brate-total')
def epi_row(i): return [z for z in EPI if z['id'] == i and z['g'] == 'f'][0]
def epi_cmp():
    """the zones bought one by one at the price list (one visit) next to a Full Body session in its package"""
    rows = [epi_row(i) for i in EPI_CMP]
    fb = [k for k in EPI_PK if k['label'] == 'Full Body'][0]
    ia = [k for k in EPI_PK if k['id'] == 'scara-epilare-ia'][0]
    return {'rows': rows, 'three': sum(r['full'] for r in rows[:3]), 'four': sum(r['full'] for r in rows), 'fb': fb, 'ia': ia,
            'fbs': fb['price'] / fb['n'], 'ias': ia['price'] / ia['n']}
try: RESCHED = re.search(r"<p>Nu mai poți ajunge\? ([^<]+)</p>", open(os.path.join(HERE, 'shop.js'), encoding='utf-8').read()).group(1)
except (OSError, AttributeError): RESCHED = ''
EPI_SKIN = ('Echipament medical certificat', 'Răcire activă: senzație mult mai blândă',
            'Parametrii setați pe pielea și firul tău', 'Îți spunem sincer dacă ești un caz potrivit')
def epi_zw(r): return '%s (%s)' % (r['label'].lower(), nlei(r['full']))
def epi_qa():
    """the laser's plain questions (the page's FAQ and FAQPage, /llms.txt)"""
    c = epi_cmp(); fb, ia, rs = c['fb'], c['ia'], c['rows']
    out = [
        ('Cât costă epilarea laser Full Body în Timișoara?',
         'Pachetul Full Body costă %s pentru %d ședințe, adică %s ședința, la Centrul360 Timișoara. Cuprinde tot corpul, fără față, '
         'cu Elysion Pro U (aparat certificat medical) și garanție scrisă; la prețul de listă, cele %d ședințe ar costa %s.'
         % (nlei(fb['price']), fb['n'], nlei(c['fbs']), fb['n'], nlei(fb['full']))),
        ('Merită Full Body față de 3-4 zone luate separat?',
         'Da, de la 3 zone în sus Full Body costă mai puțin pe vizită. La prețul de listă, %s, %s și %s fac %s o vizită, iar cu %s, %s; '
         'în pachetul Full Body plătești %s ședința, pentru tot corpul, fără față. Dacă vrei doar %s, pachetul lor de %d ședințe costă %s ședința, ambele zone în aceeași vizită.'
         % (epi_zw(rs[0]), epi_zw(rs[1]), epi_zw(rs[2]), nlei(c['three']), epi_zw(rs[3]), nlei(c['four']), nlei(c['fbs']), ia['word'], ia['n'], nlei(c['ias']))),
        ('E potrivită epilarea laser pentru piele sensibilă?',
         'Da: Elysion Pro U e echipament medical certificat, pentru orice fototip de piele, iar răcirea activă face senzația mult mai blândă. '
         'La prima ședință verificăm pielea și firul, setăm parametrii pe pielea ta și facem un test pe o porțiune mică; îți spunem sincer dacă ești un caz potrivit.'),
        ('Ce garanție aveți la epilarea laser?',
         'Garanție scrisă: %s %s Condiția e protocolul complet, cu ședințele la intervalele recomandate; garanția înseamnă ședințe gratuite în plus, nu bani înapoi.'
         % (GUARANTEE[0].lower() + GUARANTEE[1:], GUARANTEE_PK)),
    ]
    out.append(('Cum mă programez la epilare laser?',
                'Online, pe site: alegi pachetul, apoi ziua și ora primei ședințe. Planul ședințelor următoare îl stabilim la prima ședință.'))
    if RESCHED:
        out.append(('Ce se întâmplă dacă nu pot ajunge la o ședință?',
                    '%s Garanția cere ședințele la intervalele recomandate, fără pauze nereprogramate, de aceea contează să ne anunți.' % RESCHED))
    return [{'q': q, 'a': a} for q, a in out]
def epi_block():
    """„Full Body sau mai multe zone?” and „Piele sensibilă?”, right under the buy box: the numbers and the device, plainly"""
    c = epi_cmp(); fb, ia, rs = c['fb'], c['ia'], c['rows']
    tr = lambda a, b, cls='': '<tr%s><th scope="row">%s</th><td>%s</td></tr>' % (' class="%s"' % cls if cls else '', a, b)
    table = ('<table class="tp-epc-t"><caption>Prețul de listă al unei vizite, pe zone</caption><tbody>%s</tbody></table>' % ''.join([
        tr(e(rs[0]['label']), nlei(rs[0]['full'])), tr(e(rs[1]['label']), nlei(rs[1]['full'])), tr(e(rs[2]['label']), nlei(rs[2]['full'])),
        tr('3 zone, o vizită', nlei(c['three']), 'sum'), tr('+ ' + e(rs[3]['label']), nlei(rs[3]['full'])), tr('4 zone, o vizită', nlei(c['four']), 'sum'),
        tr('Full Body, în pachetul de %d' % fb['n'], nlei(c['fbs']) + '\u00a0/\u00a0ședință', 'fb')]))
    tick = '<i aria-hidden="true">%s</i>' % icon('check')
    return ('<section class="tp-s tp-epc" id="full-body-sau-zone"><div class="wrap"><div class="tp-epc-g">'
            '<article class="tp-epc-c rv"><h2>Full Body sau <em>mai multe zone?</em></h2>'
            '<p class="tp-epc-a">De la 3 zone în sus, Full Body costă mai puțin pe vizită: %s ședința, tot corpul, fără față.</p>%s'
            '<p class="tp-epc-n">Full Body: %d ședințe, %s. Doar %s: %d ședințe, %s (%s ședința).</p></article>'
            '<article class="tp-epc-c rv"><h2>Piele <em>sensibilă?</em></h2>'
            '<p class="tp-epc-a">Da. Elysion Pro U e pentru orice fototip de piele, iar la prima ședință facem un test pe o porțiune mică.</p>'
            '<ul class="tp-gar-l">%s</ul></article>'
            '</div></div></section>') % (
        nlei(c['fbs']), table, fb['n'], nlei(fb['price']), ia['word'], ia['n'], nlei(ia['price']), nlei(c['ias']),
        ''.join('<li>%s<span>%s</span></li>' % (tick, e(t)) for t in EPI_SKIN))
EPI_CSS = ('.tp-epc .tp-epc-g{display:grid;gap:16px}.tp-epc-c{display:grid;gap:14px;align-content:start;min-width:0;padding:clamp(22px,4.4vw,40px);border-radius:28px;'
           'background:var(--tint)}.tp-epc-c h2{margin:0;font-size:clamp(1.7rem,4.4vw,2.4rem);font-weight:700;letter-spacing:-.035em;line-height:1.06;color:var(--ink)}'
           '.tp-epc-a{margin:0;font-size:clamp(1.04rem,2vw,1.18rem);font-weight:500;letter-spacing:-.014em;line-height:1.42;color:var(--ink)}'
           '.tp-epc-n{margin:0;font-size:14.5px;line-height:1.5;color:var(--mu)}.tp-epc .tp-gar-l{margin:0}'
           '.tp-epc-t{width:100%;border-collapse:collapse;font-size:15.5px;font-variant-numeric:tabular-nums}.tp-epc-t caption{caption-side:top;text-align:left;'
           'padding:0 0 6px;font-size:13.5px;font-weight:600;color:var(--mu)}.tp-epc-t th,.tp-epc-t td{padding:9px 0;border-bottom:1px solid var(--ln2);'
           'font-weight:500;color:var(--ink2)}.tp-epc-t th{text-align:left}.tp-epc-t td{text-align:right;white-space:nowrap;padding-left:12px}'
           '.tp-epc-t .sum th,.tp-epc-t .sum td{font-weight:650;color:var(--ink)}.tp-epc-t .fb th,.tp-epc-t .fb td{border-bottom:0;padding-top:12px;'
           'font-weight:700;color:var(--teal2)}@media (min-width:860px){.tp-epc .tp-epc-g{grid-template-columns:1fr 1fr;gap:20px}}')
def hero(x, zones, sess, full, epi, img, own, ppid, z0, hasz):
    i = x['id']
    hx = R_HERO + i + '.webp'
    src = '/brand_asset/tratamente/hero/%s.webp' % i if os.path.exists(hx) else img
    pos = '50% 45%' if src != img else (full_pos(x) if art(x).get('full') else pic_pos(x) if not own else 'center bottom')
    # (search, 3.12: the first heading says the treatment and the city, as she searches it: „Epilare laser Full Body în Timișoara”)
    name_h = e(H1NAME.get(i, x['name'])) + (' <em class="tp-zn" data-tp-zn>%s</em>' % e(z0) if hasz else '') + \
        ' <small class="tp-h1c">în %s</small>' % e(in_cities(x))
    rate = '<a class="tp-rate" href="#recenzii"><span class="st" aria-hidden="true">%s</span><b>4,9</b><span>· 360+ recenzii Google</span></a>' % (STAR * 5)
    opts = buybox_opts(x, zones, sess, epi, full)
    f0, p0 = (EPI_PK[0]['full'], EPI_PK[0]['price']) if epi else first_px(ppid, zones, full)
    city = 'Doar în Timișoara' if x['cities'] == ['Timișoara'] else 'Timișoara și Arad'
    return ''.join([
        '<section class="tp-hero tp-h2"><div class="wrap"><div class="tp-card" data-tp-buy id="cumpara">',
        '<div class="tp-ph"><img src="%s" alt="%s" decoding="async" fetchpriority="high" data-tp-img style="view-transition-name:pic-%s;object-position:%s"></div>'
        % (e(src), e(x['name']), re.sub(r'[^a-z0-9-]', '', ppid), pos),
        '<div class="tp-in">',
        # Black Friday and the time left, big (the owner, 2.12: „timerul e bun, poți să-l faci mai mare, să se vadă”)
        '<div class="tp-top"><span class="tp-bf"><i></i>Reduceri de Crăciun · și la clinică</span></div>',
        '<div class="tp-cells md" data-tp-tm role="timer" aria-label="Oferta se încheie în">%s</div>' % TM_CELLS,
        # the name, the price, the rating, three short reasons; no kicker, no promise, no second price line (2.12)
        '<h1>%s</h1>' % name_h,
        ('<p class="tp-cert">%s<span>%s</span></p>' % (icon('shield'), e(CERT_LINE))) if i == 'epilare' else '',
        '<div class="tp-pr"><b data-tp-price>%s</b><s data-tp-full>%s</s><span class="tp-pct">-%d%%</span></div>' % (lei(p0), lei(f0), pct2(f0, p0)),
        rate,
        '<ul class="tp-bul" data-tp-bul>%s</ul>' % ''.join('<li>%s<span>%s</span></li>' % (icon('check'), e(t)) for t in x['bullets']),
        # the words of the zone she chose (25.11, the ads per zone: HIFU Gât lands on a page that speaks of the neck), v2/pp.js
        ('<script type="application/json" data-tp-zc>%s</script>' % json.dumps(dict(x['zoneCopy'], _={'kind': x['kind'], 'promise': x['promise'], 'bullets': x['bullets']}), ensure_ascii=False).replace('</', '<\\/')) if x.get('zoneCopy') else '',
        opts,
        # the total right above the button (the owner, 2.12: everything „mură în gură”): what she ticked, added up
        '<div class="tp-tot"><span>Total<small class="tp-per" data-tp-per>%s</small></span><span class="tp-tot-p"><b data-tp-price>%s</b> <s data-tp-full>%s</s></span></div>' % (
            epi_per(EPI_PK[0], p0) if epi else 'o ședință', lei(p0), lei(f0)),
        '<button type="button" class="btn book gold tp-cta" data-tp-add>Programează online%s</button>' % ARROW,
        # one line of trust, true to the flow (the cart: the day and the hour, then the payment)
        '<p class="tp-trust1">%s<span>Alegi ziua și ora, apoi plătești online, în siguranță.%s</span></p>'
        % (icon('lock'), ' <b>Doar în Timișoara.</b>' if x['cities'] == ['Timișoara'] else ''),
        '</div></div></div></section>'])

def buybox_opts(x, zones, sess, epi, full=0):
    out = []
    if epi:
        # (the laser, 2.12: only its packages, one row each, as the zones' rows: its name, its visits and what one costs, its price;
        # one of them chosen, v2/pp.js)
        out.append('<div class="tp-opt"><p class="tp-l">Full Body, câte ședințe? <small data-tp-left></small></p><div class="tp-chips tp-ck tp-one" role="group" aria-label="Pachetul">%s</div></div>' % ''.join(
            '<div class="tp-zr%s"><button type="button"%s data-tp-zone="%s" aria-pressed="%s"><i class="tp-box" aria-hidden="true"></i><span class="tp-zl">%s<small data-tp-zs>%s</small></span><span class="tp-zp" data-tp-zp>%s</span></button></div>' % (
                ' on' if k_.get('rec') else '', ' class="rec"' if k_.get('rec') else '', k_['id'], 'true' if k_.get('rec') else 'false',
                # (3.12: 1, 6 and 8 Full Body sessions, the 8 „Recomandat”; v2/pp.js epiRows)
                e(k_['label']), epi_per(k_, k_['price'], True), lei(k_['price'])) for k, k_ in enumerate(EPI_PICK)))
        return '<div class="tp-opts">%s</div>' % ''.join(out)
    elif zones:
        # the zones as a checklist (the owner, 2.12: „vreau check box, în care să poți alege mai multe, iar dacă apasă cineva pe
        # Full Face să se bifeze toate”; a client could not find the Full Face price): a big row for each zone, its box, its name,
        # its price; Full Face / Full Body first, right under „Alege zonele”, with what it covers (2.12: „nu am văzut full face”,
        # last it was under the fold on a phone). Each ticked zone has its own sessions under its name, a stepper with 44 px
        # buttons, from 1 (the owner, 2.12: „poate vreau 2 ședințe de lipo abdomen și doar una de șolduri”); ticked, Full Face /
        # Full Body has them and its zones say „inclus”. v2/pp.js adds up the zones picked, each at its sessions.
        box = '<i class="tp-box" aria-hidden="true"></i>'
        step = lambda z, on: ('<div class="tp-zs%s"><div><div class="tp-zs-in"><span class="tp-zs-l">Ședințe</span><div class="tp-step" role="group" aria-label="Ședințe, %s">'
            '<button type="button" data-tp-q="-1" data-tp-qz="%s" aria-label="O ședință mai puțin, %s" disabled>%s</button><output aria-live="polite">1</output>'
            '<button type="button" data-tp-q="1" data-tp-qz="%s" aria-label="Încă o ședință, %s">%s</button></div></div></div></div>') % (
            '' if on else ' off', e(z), e(z), e(z), MINUS, e(z), e(z), PLUS)
        row = lambda z, on, all_, sub, price: '<div class="tp-zr%s%s"><button type="button" data-tp-zone="%s" aria-pressed="%s"%s>%s<span class="tp-zl">%s<small>%s</small></span><span class="tp-zp" data-tp-zp>%s</span></button>%s</div>' % (
            ' all' if all_ else '', ' on' if on else '', e(z), 'true' if on else 'false', ' class="all"' if all_ else '', box, e(z), e(sub), price, step(z, on))
        cv = cover(x['id'])
        allz = ('Full Body', 'toate cele %d zone' % len(zones)) if x['id'] in ('liposonix', 'cavitatie', 'radiofrecventa', 'hifu-corp', 'ems') and len(zones) > 1 else ('Full Face', 'toată fața: ' + cv[1] if cv else 'toată fața, toate cele %d zone' % len(zones)) if x['id'] in ('hifu', 'biolifting') else None
        order = [z for z in zones if z in cv[0]] + [z for z in zones if z not in cv[0]] if cv else zones
        out.append('<div class="tp-opt"><p class="tp-l">Alege zonele <small>bifează una sau mai multe, fiecare cu ședințele ei</small></p><div class="tp-chips tp-ck" role="group" aria-label="Zonele">%s</div></div>' % (
            (row(allz[0], False, True, allz[1], '') if allz else '') + ''.join(row(z, False, False, '', lei(zone_px(x['id'], z, full)[1])) for z in order)))
    if zones and not epi and x['id'] in ZONE_NOTE: out.append('<p class="tp-zdef">%s</p>' % e(ZONE_NOTE[x['id']]))
    # (the sessions for the whole choice: a treatment without zones, the laser; with zones each zone has its own, above)
    if epi or not zones:
        out.append('<div class="tp-opt"><p class="tp-l">Câte ședințe</p><div class="tp-seg" role="group" aria-label="Câte ședințe">%s</div></div>' % ''.join(
            '<button type="button" data-tp-n="%d" aria-pressed="%s">%d %s</button>' % (n, 'true' if n == 1 else 'false', n, 'ședință' if n == 1 else 'ședințe') for n in sess))
    return '<div class="tp-opts">%s</div>' % ''.join(out)


def trust(x):
    city = 'Doar în Timișoara' if x['cities'] == ['Timișoara'] else 'Timișoara și Arad'
    return ('<ul class="tp-trust"><li><a href="#recenzii">%s<span><b>4,9</b> Google · 360+ recenzii</span></a></li><li>%s<span>Plată securizată</span></li><li>%s<span>%s</span></li></ul>'
            % (GLOGO, icon('lock'), icon('pin'), city))

# ---------------------------------------------------------------- how it works: the site's own explainers (the owner, 25.11)
# „ai paginile științifice făcute, iei animațiile și le pui pe product page cele care se potrivesc, unde nu merge faci unele
# noi”: the animated explainers of the content pages (v2/src/<page>.html, figure.card.proc + its CSS, driven by kit.js), reused
# where the mechanism is the same (the words fitted to the treatment), and new ones in the same hand in v2/src/_proc/<id>.html.
PROC = {
    'liposonix': ('grasime-localizata', {}),
    'hifu-corp': ('grasime-localizata', {
        'text': [('APLICATORUL LIPOSONIX', 'APLICATORUL HIFU')],
        'aria': 'Aplicatorul HIFU trimite ultrasunete focalizate prin piele, fără să o afecteze; în punctele țintite celulele de grăsime sunt distruse și țesutul se strânge, iar corpul elimină celulele în săptămânile următoare.',
        'steps': [('1 · Ultrasunetele focalizate', 'trec prin piele fără să o afecteze'), ('2 · Punct cu punct', 'grăsimea e distrusă, țesutul se strânge'), ('3 · Corpul', 'elimină natural celulele, în săptămânile următoare')]}),
    'cavitatie': ('grasime-localizata', {
        'text': [('APLICATORUL LIPOSONIX', '40K SLIM')],
        'aria': '40K Slim trimite unde de ultrasunete de joasă frecvență prin piele, până în stratul de grăsime; depozitele din zona tratată sunt lucrate, iar corpul elimină treptat grăsimea în săptămânile următoare.',
        'steps': [('1 · Undele de joasă frecvență', 'ajung în stratul de grăsime'), ('2 · Depozitele de grăsime', 'din zona tratată sunt lucrate'), ('3 · Corpul', 'elimină treptat grăsimea, în săptămânile următoare')]}),
    'ems': ('tonifiere-musculara', {}),
    # (the laser, 3.12: the Elysion Pro U page's own explainer, kept in v2/src/_proc/epilare.html since that page went on 1.12)
    'epilare': ('_proc/epilare', {}),
    'radiofrecventa': ('celulita', {}),
    'hifu': ('gusa-barbie-dubla', {}),
    'rf-sculpt-gusa': ('gusa-barbie-dubla', {
        'text': [('PUNCTE DE ENERGIE', 'RADIOFRECVENȚĂ'), ('SE RIDICĂ', 'SE STRÂNGE')],
        'aria': 'Aplicatorul de radiofrecvență încălzește controlat țesutul de sub bărbie; pielea se strânge, iar masajul modelator și colagenul nou redefinesc linia mandibulei în săptămânile următoare.',
        'steps': [('1 · Radiofrecvența', 'tonifiază pielea și stimulează colagenul'), ('2 · Masajul modelator', 'remodelează zona, pentru rezultate accelerate'), ('3 · Colagen nou', 'linia mandibulei se redefinește')]}),
    'biolifting': ('gusa-barbie-dubla', {
        'text': [('PUNCTE DE ENERGIE', 'CĂLDURĂ ÎN DERMĂ'), ('SE RIDICĂ', 'SE STRÂNGE')],
        'aria': 'BioLifting duce energie termică controlată în dermă; fibrele de colagen se contractă și pielea se strânge, iar colagenul nou face pielea mai fermă în săptămânile următoare.',
        'steps': [('1 · Energia', 'ajunge în dermă, controlat'), ('2 · Fibrele de colagen', 'se contractă, pielea se strânge'), ('3 · Colagen nou', 'pielea devine mai fermă')]}),
    'hifu-full-face': ('riduri-linii-fine', {
        'text': [('HIFU · BIOLIFTING', 'HIFU')],
        'aria': 'Aplicatorul HIFU trimite energie prin piele până în straturile profunde; fibrele de colagen se contractă și pielea se strânge, apoi colagenul nou estompează treptat ridurile.',
        'steps': [('1 · Energia', 'ajunge în profunzime (HIFU)'), ('2 · Fibrele de colagen', 'se contractă, pielea se strânge'), ('3 · Colagen nou', 'ridurile se estompează treptat')]}),
    'biolifting-full-face': ('riduri-linii-fine', {
        'text': [('HIFU · BIOLIFTING', 'BIOLIFTING')],
        'aria': 'BioLifting trimite energie termică prin piele până în dermă; fibrele de colagen se contractă și pielea se strânge, apoi colagenul nou estompează treptat ridurile.',
        'steps': [('1 · Energia', 'ajunge în dermă (BioLifting)'), ('2 · Fibrele de colagen', 'se contractă, pielea se strânge'), ('3 · Colagen nou', 'ridul se estompează treptat')]}),
    'rf-sculpt-full-face': ('riduri-linii-fine', {
        'text': [('HIFU · BIOLIFTING', 'RADIOFRECVENȚĂ')],
        'aria': 'Radiofrecvența încălzește controlat dermul; fibrele de colagen se contractă și pielea se strânge, iar masajul modelator și colagenul nou tonifiază toată fața.',
        'steps': [('1 · Radiofrecvența', 'ajunge în dermă, cu masaj modelator'), ('2 · Fibrele de colagen', 'se contractă, pielea se strânge'), ('3 · Colagen nou', 'fața e tonifiată și remodelată')]}),
    'restart': ('ten-lipsit-de-stralucire', {}),
    'hidratare': ('ten-lipsit-de-stralucire', {
        'steps': [('1 · Pielea deshidratată', 'are bariera slăbită și împrăștie lumina'), ('2 · Exfoliem blând', 'și rehidratăm în profunzime'), ('3 · Bariera e întărită', 'pielea strălucește')]}),
    'microneedling': ('pete-pigmentare', {}),
    'periocular': ('pete-pigmentare', {
        'text': [('>PETE<', '>CEARCĂNE<'), ('>TON UNIFORM<', '>ZONĂ ODIHNITĂ<'), ('>EXOZOMI + PDRN<', '>HIDRATARE<'), ('>SPF ZILNIC<', '>LINII FINE<')],
        'aria': 'Microneedlingul deschide micro-canale fine în pielea din jurul ochilor; pielea primește hidratare și se reînnoiește, iar cearcănele și liniile fine sunt lucrate țintit.',
        'steps': [('1 · Micro-canale fine', 'pornesc reînnoirea pielii din jurul ochilor'), ('2 · Pielea', 'primește hidratare și se reînnoiește'), ('3 · Cearcănele și liniile fine', 'sunt lucrate țintit')]}),
    'sebum-off': ('ten-problematic', {}),
    'impachetare': ('_proc/impachetare', {}),
    'masaj-facial': ('_proc/masaj-facial', {}),
    'redness': ('_proc/redness', {}),
    'antirid': ('_proc/antirid', {}),
}
# a video of the site that tells the same story (x['video'] wins)
VSL = {
    'rf-sculpt-gusa': {'src': '/brand_asset/vsl/gusa-barbie-dubla-169.mp4', 'poster': '/brand_asset/vsl/gusa-barbie-dubla-169.webp', 'ratio': '16/9',
                       'title': 'De unde vine gușa și cum o tratăm.', 'sub': 'Video · 87 de secunde, cu Nuki'},
}


def proc_fig(x):
    """the explainer of a content page (or of v2/src/_proc/<id>.html), with the words of this treatment: (css, figure) or None"""
    src, ov = PROC.get(x['id'], (None, None))
    if not src: return None
    f = os.path.join(SRC, src + '.html')
    if not os.path.exists(f): return None
    s = open(f, encoding='utf-8').read()
    m = re.search(r'<figure class="card proc[^"]*"[^>]*>.*?</figure>', s, re.S)
    if not m: return None
    fig = m.group(0)
    toks = set()
    for c in re.findall(r'class="([^"]*)"', fig): toks.update(t for t in c.split() if re.match(r'^[a-z]{1,4}-[a-z0-9-]+$', t))
    lines = [l for st in re.findall(r'<style>(.*?)</style>', s, re.S) for l in st.split('\n')
             if l.strip() and any(re.search(r'\.' + re.escape(t) + r'(?![\w-])', l) for t in toks)]
    names = set(re.findall(r'animation-name:\s*([\w-]+)', '\n'.join(lines)))
    have = set(re.findall(r'@keyframes\s+([\w-]+)', '\n'.join(lines)))
    for st in re.findall(r'<style>(.*?)</style>', s, re.S):
        for l in st.split('\n'):
            k = re.findall(r'@keyframes\s+([\w-]+)', l)
            if k and any(n in names and n not in have for n in k) and l not in lines: lines.append(l)
    css = '\n'.join(lines)
    # the shop's pages use tp- for their own parts: an explainer drawn with tp- gets another prefix here
    if any(t.startswith('tp-') for t in toks):
        fig = re.sub(r'(?<=[\s"])tp-', 'tpq-', fig); css = re.sub(r'\.tp-', '.tpq-', css)
    for a, b in (ov.get('text') or []): fig = fig.replace(a, b)
    if ov.get('aria'): fig = re.sub(r'(<svg[^>]*aria-label=")[^"]*(")', lambda mm: mm.group(1) + e(ov['aria']) + mm.group(2), fig, count=1)
    if ov.get('steps'):
        li = ''.join('\n      <li><b>%s</b>%s</li>' % (e(b), e(t)) for b, t in ov['steps'])
        fig = re.sub(r'<ol class="psteps">.*?</ol>', '<ol class="psteps">%s\n    </ol>' % li, fig, count=1, flags=re.S)
    return css, fig


def px_of(x, zones):
    """{product id: [list price, online price]} of the page's product and of its twins (Full Body, Full Face)"""
    i = x.get('pp') or x['id']; full = x['full']
    out = {i: [full, sale(i, full)]}
    if x['id'] in ('liposonix', 'cavitatie', 'radiofrecventa', 'hifu-corp', 'ems') and len(zones) > 1:
        # (its zones' sum, or its own price while the discount lasts, never dearer: api/_lib/shop.js allPrice)
        zsum = sum(zone_px(i, z, full)[1] for z in zones); own = (BFZ.get(i) or {}).get('Full Body')
        out[i + '-toate'] = [full * len(zones), min(own, zsum) if own and own < full * len(zones) else zsum]
    ff = {'hifu': 'hifu-full-face', 'biolifting': 'biolifting-full-face'}.get(x['id'])
    if ff and BY.get(ff): out[ff] = [BY[ff]['full'], sale(ff, BY[ff]['full'])]
    return {k: [int(round(a)), int(round(b))] for k, (a, b) in out.items()}

# the approved cases (the owner, 8.11: 02, 05, 08, 11, 16, 23, 24, 35, 37, 39; 3.12, George: also his HIFU gușă cases 03 (its
# first pair), 18, 27, 29, 33, 36, 42, from his PDF catalog), as the products carry them, and the order the other
# cases come in after a page's own: the body's for the body, the skin's for the skin treatments, the lifting's for the lifting ones
CASES = {}
for _x in ITEMS:
    for _r in _x.get('results') or []:
        CASES.setdefault(_r['case'], _r)
BODY_IDS = ('liposonix', 'cavitatie', 'ems', 'radiofrecventa', 'hifu-corp', 'impachetare')
SKIN_IDS = ('restart', 'hidratare', 'antirid', 'redness', 'sebum-off', 'masaj-facial')
# (3.12, George: his HIFU gușă cases on the face's pages too, „pune-le peste tot”, each with its own treatment under the photo)
GUSA = ['18', '36', '29', '03', '33', '27', '42']
# (3.12, George: 35, 37 and 40 are Red Sculpt on the gușă, as his PDF catalog says, not BioLifting: the Red Sculpt page's own cases)
FILL = {'body': ['05', '08', '39'], 'skin': ['11', '35', '40', '37', '23', '02', '16', '24'] + GUSA, 'lift': ['02', '16', '24', '23', '35', '40', '37', '11'] + GUSA}
def slides(x):
    if x['id'] == 'epilare': return []
    own = list(x.get('results') or [])
    kind = 'body' if x['id'] in BODY_IDS else 'skin' if x['id'] in SKIN_IDS else 'lift'
    have = {r['case'] for r in own}
    return own + [CASES[c] for c in FILL[kind] if c in CASES and c not in have]

# search (the owner, 2.12): what Google reads besides the words: the procedure, where it is done, the way to it from the home
try: SEO = json.load(open(os.path.join(HERE, 'seo.json'), encoding='utf-8'))
except (OSError, ValueError): SEO = {}
CLINIC = {'Timișoara': ('Str. Bucegi 7', '+40750452002'), 'Arad': ('Str. Ioan Alexandru 16-18', '+40750277394')}

# ---------------------------------------------------------------- what Google's AI answer quotes (the owner, 3.12: „asta recomandă
# AI google, trebuie să apărem și noi aici indiferent de proceduri”): its answer for „epilare definitivă timișoara” lists each
# clinic with its address, its device, its hours and its phone, then the usual number of sessions and the prices, quoted from
# the clinics' own pages in plain words. So every treatment's page says the same, in its static text (not only drawn by
# v2/pp.js): where (each clinic's address, hours and phone, as v2/src/timisoara.html and arad.html state them), the device when
# the site names it, how long, how many sessions, the list price and the online price (from the price list and the shop, never
# typed here), a few plain questions with their FAQPage, and the clinics in the structured data. The same facts make the clinic
# pages' list of treatments and prices (between <!--seo:...--> marks in v2/src/<city>.html) and /llms.txt (v2/swap.py).
SITE = 'https://www.centrul360.com/'
SOCIAL = ['https://facebook.com/centrul360', 'https://instagram.com/centrul360', 'https://tiktok.com/@centrul360.com']
CLINICS = {
    'Timișoara': {'slug': 'timisoara', 'street': 'Str. Bucegi 7', 'region': 'Timiș', 'tel': '+40750452002', 'tel_h': '0750 452 002',
                  'open': '09:00', 'close': '20:00', 'lat': 45.744386, 'lng': 21.244059, 'q': 'Centrul360%20Strada%20Bucegi%207%20Timisoara'},
    'Arad': {'slug': 'arad', 'street': 'Str. Ioan Alexandru 16-18', 'region': 'Arad', 'tel': '+40750277394', 'tel_h': '0750 277 394',
             'open': '11:00', 'close': '19:00', 'lat': 46.182332, 'lng': 21.330247, 'q': 'Centrul360%20Strada%20Ioan%20Alexandru%2016-18%20Arad'},
}
# the hours as the clinic's own page states them („Luni - vineri · 09:00 - 20:00”), so the two never disagree
for _c, _k in CLINICS.items():
    try:
        _m = re.search(r'<small>Program</small><b>Luni - vineri · (\d\d:\d\d) - (\d\d:\d\d)</b>', open(os.path.join(SRC, _k['slug'] + '.html'), encoding='utf-8').read())
        if _m: _k['open'], _k['close'] = _m.group(1), _m.group(2)
    except OSError: pass
# Black Friday's end (api/_lib/shop.js BF) and the usual online price after it (api/_lib/pay.js BONUS_PCT): a page built after
# the end says the price that is true then
import datetime
_BF = re.search(r"start: '([\dT:.Z-]+)',.*?end: '([\dT:.Z-]+)'", _SHOP, re.S)
_iso = lambda t: datetime.datetime.strptime(t[:19], '%Y-%m-%dT%H:%M:%S').replace(tzinfo=datetime.timezone.utc)
BF_START, BF_END = (_iso(_BF.group(1)), _iso(_BF.group(2))) if _BF else (None, None)
try: BONUS = int(re.search(r'const BONUS_PCT = (\d+);', open(os.path.join(ROOT, 'api', '_lib', 'pay.js'), encoding='utf-8').read()).group(1))
except (OSError, AttributeError): BONUS = 10
def bf_now():
    now = datetime.datetime.now(datetime.timezone.utc)
    return bool(BF_END) and BF_START <= now <= BF_END
MONTHS = ('ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie')
def bf_day():
    """„6 decembrie”: the last day of Black Friday, in Romania (UTC+2 in winter)"""
    d = BF_END + datetime.timedelta(hours=2)
    # the end at noon (George 5.12, until Tuesday 8.12 12:00): „marți 8 decembrie, ora 12:00”; at midnight just the day
    if d.hour < 23:
        return '%s %d %s, ora %d:00' % (('luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă', 'duminică')[d.weekday()], d.day, MONTHS[d.month - 1], d.hour + 1)
    return '%d %s' % (d.day, MONTHS[d.month - 1])
def online_px(x):
    """one session's online price now (api/_lib/shop.js ownPrice): Black Friday's, else the list price minus the online bonus;
    an all-zones Full Face never dearer than the zones it holds"""
    i = x.get('pp') or x['id']; full = x['full']
    p = sale(i, full) if bf_now() else math.floor(full * (100 - BONUS) / 100)
    c = COVERS.get(i)
    if c and c.get('zones') and BY.get('hifu'):
        h = BY['hifu']; hp = (lambda f: sale('hifu', f) if bf_now() else math.floor(f * (100 - BONUS) / 100))(h['full'])
        p = min(p, sum((ZONEP.get('hifu') or {}).get(z, {}).get('price') or hp for z in c['zones']))
    return int(round(p))
def nlei(n): return lei(n).replace(' ', '\u00a0')
def row_of(x): return ([t for t in PRICES if t['id'] == ROW.get(x['id'])] or [None])[0]
def packs_of(x):
    """the price list's packages of this treatment: [(sessions, list price)]"""
    r = ROW.get(x['id'])
    if not r: return []
    return [(t['sessions'], t['price']) for t in PRICES if (t.get('sessions') or 0) > 1 and not re.match(r'^(rfsculpt-|ems-2-zone)', t['id'])
            and re.sub(r'-\d+-sedinte$', '-1-sedinta', t['id']) == r]
def unit_of(x):
    """what one session's list price is for, from its price list row: „pe o zonă”, „pe o zonă mică a feței”, or nothing"""
    t = row_of(x)
    mid = t['title'].split(' · ')[1] if t and t['title'].count(' · ') >= 2 else ''
    return {'O zonă corporală': 'pe o zonă', 'O zonă': 'pe o zonă', 'O zonă mică facială': 'pe o zonă mică a feței'}.get(mid, '')
# the treatment in a sentence („Cât costă epilarea laser…”), when its name alone does not read well there
QNAME = {'epilare': 'epilarea laser', 'hifu-corp': 'HIFU corporal', 'impachetare': 'împachetarea la cald', 'restart': 'tratamentul Restart',
         'masaj-facial': 'masajul facial', 'hidratare': 'hidratarea profundă', 'antirid': 'tratamentul antirid'}
# its name in a list of the clinic's treatments (two treatments are called HIFU)
LNAME = {'hifu': 'HIFU pe gușă și față', 'hifu-corp': 'HIFU corporal', 'epilare': 'Epilare laser'}
def qname(x): return QNAME.get(x['id'], x['name'])
def cap(s): return s[:1].upper() + s[1:]
def cities_of(x): return [c for c in x['cities'] if c in CLINICS]
def in_cities(x):
    cs = cities_of(x)
    return 'Timișoara și Arad' if len(cs) > 1 else cs[0]
def zone_words(zs): return ' sau '.join(z.lower() for z in zs)
def price_list_txt(x):
    """the list price, in a sentence: „Prețul de listă: 640 lei ședința, pe o zonă; pachetul de 2 ședințe, 980 lei.”"""
    if x['id'] == 'epilare':
        return ''
    u = unit_of(x)
    out = 'Prețul de listă: %s ședința%s' % (nlei(x['full']), ' ' + u if u else '')
    # a zone with a list price of its own (HIFU: gât 350, decolteu 400)
    own = {}
    for z, o in (ZONEP.get(x.get('pp') or x['id']) or {}).items():
        if o.get('full') and o['full'] != x['full']: own.setdefault(o['full'], []).append(z)
    if own: out += ', ' + ', '.join('%s pe %s' % (nlei(f), zone_words(zs)) for f, zs in sorted(own.items()))
    ps = packs_of(x)
    if ps: out += '; ' + ', '.join('%s de %d ședințe, %s' % ('pachetul' if k == 0 else 'cel', n, nlei(p)) for k, (n, p) in enumerate(ps))
    return out + '.'
def online_fixed_txt(x):
    """the online prices that do not end with Black Friday (a zone's own price, the laser's packages), in a sentence, or ''"""
    if x['id'] == 'epilare':
        return ('Epilarea laser (Elysion Pro U, aparat certificat medical) se vinde online pe site în pachete de %d ședințe sau o ședință Full Body: %s.' % (EPI_PK[0]['n'], '; '.join(
            ('%s, %s în loc de %s' % (k['word'], nlei(k['price']), nlei(k['full']))) if k['n'] == 1 else
            '%s, %s în loc de %s (%s ședința)' % (k['word'], nlei(k['price']), nlei(k['full']), nlei(k['price'] / k['n'])) for k in EPI_ALL)))
    zp = ZONEP.get(x.get('pp') or x['id']) or {}
    if not zp: return ''
    by = {}
    for z in x.get('zones') or []:
        if z in zp: by.setdefault(zp[z]['price'], []).append(z)
    return 'La plata online pe site: %s.' % ', '.join('%s ședința pe %s' % (nlei(p), zone_words(zs)) if k == 0 else '%s pe %s' % (nlei(p), zone_words(zs))
                                                     for k, (p, zs) in enumerate(sorted(by.items())))
def online_live_html(x):
    """today's online price of one session, kept true by the small script below (the shop's answer): only for a treatment whose
    online price changes when Black Friday ends"""
    if x['id'] == 'epilare' or ZONEP.get(x.get('pp') or x['id']): return ''
    u = unit_of(x)
    return ('<span data-seo-px="%s">La plata online pe site<span data-seo-w>%s</span>: <b>%s</b> ședința%s.</span>'
            % (e(x.get('pp') or x['id']), (', până ' if ' ora ' in bf_day() else ', până pe ') + bf_day() if bf_now() else '', nlei(online_px(x)), ' ' + u if u else ''))
# (the facts' online price, from the shop's answer the page's head already asked for, v2/build.py C360Pre)
SEO_JS = ("<script>/* the online price in the facts, as the shop says it now (v2/tratamente.py) */(function(){var P=window.C360Pre;"
          "if(!P||!P.shop)return;P.shop.then(function(d){var all=[].concat(d.products||[],d.packs||[],d.held||[]);"
          "[].forEach.call(document.querySelectorAll('[data-seo-px]'),function(el){var p=all.filter(function(x){return x.id===el.getAttribute('data-seo-px')})[0],"
          "b=el.querySelector('b'),w=el.querySelector('[data-seo-w]');if(!p||!(p.price>0)||!b)return;"
          "b.textContent=String(Math.round(p.price)).replace(/\\B(?=(\\d{3})+(?!\\d))/g,'.')+'\\u00a0lei';if(w&&!(d.terms&&d.terms.bf))w.textContent='';})}).catch(function(){})})();</script>")
def cost_answer(x):
    """„Cât costă …?”: only what stays true (the list prices, the online prices that do not end, the laser's packages)"""
    parts = [online_fixed_txt(x), price_list_txt(x)]
    if x['id'] == 'hifu' and BY.get('hifu-full-face'):
        parts.append('HIFU Full Face (%s): %s la prețul de listă.' % (COVERS.get('hifu-full-face', {}).get('text') or 'toată fața', nlei(BY['hifu-full-face']['full'])))
    if x['id'] != 'epilare' and not ZONEP.get(x.get('pp') or x['id']):
        parts.append('La plata online, pe site, plătești mai puțin decât prețul de listă; prețul de azi apare sus, la ofertă.')
    return ' '.join(p for p in parts if p)
def clinic_clause(c):
    k = CLINICS[c]
    return 'Centrul360 %s, %s, de luni până vineri, %s-%s, telefon %s' % (c, k['street'], k['open'], k['close'], k['tel_h'])
def where_answer(x):
    cs = cities_of(x)
    if len(cs) > 1:
        return 'În ambele clinici: %s.' % '; '.join(clinic_clause(c) for c in cs)
    return 'Doar la %s. În Arad nu facem %s.%s' % (clinic_clause(cs[0]), qname(x), (' ' + CERT + '.') if x['id'] == 'epilare' else '')
def faq_of(x):
    """3-5 plain questions: what it costs and where (from the facts), then the page's own on the sessions, the pain, the time"""
    own = [f for f in x.get('faq') or [] if not re.search(r'Arad|[Uu]nde se face|costă|[Pp]reț', f['q'])]
    rank = lambda f: 0 if 'ședințe' in f['q'] else 1 if re.search(r'Doare|durere', f['q']) else 2 if re.search(r'[Cc]ând|durează', f['q']) else 3
    own = sorted(own, key=rank)[:5 if x.get('guarantee') else 3]
    # (the laser, 3.12: Full Body against several zones, sensitive skin, the guarantee, booking, a missed session, right after the price)
    if x['id'] == 'epilare':
        return [{'q': 'Cât costă %s în %s?' % (qname(x), in_cities(x)), 'a': cost_answer(x)}] + epi_qa() + own + \
               [{'q': 'Unde se face %s în %s?' % (qname(x), in_cities(x)), 'a': where_answer(x)}]
    if x.get('guarantee'):
        own.append({'q': 'Aveți garanție la %s?' % qname(x), 'a': 'Da, garanție scrisă. %s %s Garanția înseamnă ședințe gratuite în plus, nu bani înapoi.' % (GUARANTEE, GUARANTEE_PK)})
    return [{'q': 'Cât costă %s în %s?' % (qname(x), in_cities(x)), 'a': cost_answer(x)}] + own + \
           [{'q': 'Unde se face %s în %s?' % (qname(x), in_cities(x)), 'a': where_answer(x)}]
def clinic_ld(c, catalog=None):
    """a clinic, as Google reads a local business: the address, the map's pin, the hours, the phone, the pages"""
    k = CLINICS[c]
    out = {'@type': ['MedicalBusiness', 'BeautySalon'], '@id': SITE + k['slug'] + '#clinica', 'name': 'Centrul360 ' + c, 'url': SITE + k['slug'],
           'image': SITE + 'brand_asset/og/' + k['slug'] + '.jpg', 'telephone': k['tel'],
           'address': {'@type': 'PostalAddress', 'streetAddress': k['street'], 'addressLocality': c, 'addressRegion': k['region'], 'addressCountry': 'RO'},
           'geo': {'@type': 'GeoCoordinates', 'latitude': k['lat'], 'longitude': k['lng']},
           'hasMap': 'https://www.google.com/maps/search/?api=1&query=' + k['q'],
           'openingHoursSpecification': [{'@type': 'OpeningHoursSpecification', 'dayOfWeek': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], 'opens': k['open'], 'closes': k['close']}],
           'sameAs': SOCIAL, 'parentOrganization': {'@type': 'Organization', '@id': SITE + '#org', 'name': 'Centrul360', 'url': SITE}}
    if catalog: out['hasOfferCatalog'] = catalog
    return out
def offers_of(x, c=None):
    """schema.org Offers: the list prices (one session, the price list's packages) and the online prices that do not end"""
    url = SITE + 'tratament-' + x['id']
    area = [{'@type': 'City', 'name': y} for y in ([c] if c else cities_of(x))]
    o = lambda name, price: {'@type': 'Offer', 'name': name, 'price': '%d' % round(price), 'priceCurrency': 'RON', 'url': url,
                             'availability': 'https://schema.org/InStock', 'areaServed': area}
    if x['id'] == 'epilare':
        return [o('Epilare laser %s, plata online (Elysion Pro U, aparat certificat medical)' % (k['word'] if k['n'] == 1 else '%s, %d ședințe' % (k['label'] if k['label'] == 'Full Body' else k['word'], k['n'])), k['price']) for k in EPI_ALL]
    u = unit_of(x)
    out = [o('%s, o ședință%s (preț de listă)' % (x['name'], ', ' + u if u else ''), x['full'])]
    out += [o('%s, %d ședințe (preț de listă)' % (x['name'], n), p) for n, p in packs_of(x)]
    for z, v in (ZONEP.get(x.get('pp') or x['id']) or {}).items():
        out.append(o('%s %s, o ședință, plata online' % (x['name'], z), v['price']))
    return out
def ld_of(x, zones, faq=None):
    url = SITE + 'tratament-' + x['id']
    s = SEO.get('tratament-' + x['id']) or {}
    cs = cities_of(x)
    proc = {'@type': 'MedicalProcedure', 'name': x['name'], 'url': url, 'description': re.sub(r' (Alegi [^.]*online|Programare online)\.$', '', s.get('description') or '') or x.get('promise', ''),
            'procedureType': 'https://schema.org/NoninvasiveProcedure', 'image': SITE + 'brand_asset/og/tratament-' + x['id'] + '.jpg',
            'provider': [{'@id': SITE + CLINICS[c]['slug'] + '#clinica'} for c in cs]}
    if zones: proc['bodyLocation'] = ', '.join(zones)
    svc = {'@type': 'Service', '@id': url + '#serviciu', 'name': '%s în %s' % (LNAME.get(x['id'], x['name']), in_cities(x)), 'serviceType': x['name'],
           'url': url, 'provider': [{'@id': SITE + CLINICS[c]['slug'] + '#clinica'} for c in cs],
           'areaServed': [{'@type': 'City', 'name': c} for c in cs], 'offers': offers_of(x)}
    if x['id'] == 'epilare': svc['description'] = CERT + '.'
    crumbs = {'@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': k + 1, 'name': n, 'item': u} for k, (n, u) in
              enumerate([('Acasă', SITE), ('Oferte', SITE + 'oferte'), (x['name'], url)])]}
    graph = [proc, svc] + [clinic_ld(c) for c in cs] + [crumbs]
    if faq: graph.append({'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': f['q'], 'acceptedAnswer': {'@type': 'Answer', 'text': f['a']}} for f in faq]})
    return '<script type="application/ld+json">%s</script>' % json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')

# the clinic pages' list of treatments and prices (v2/src/<city>.html, between <!--seo:list--> and <!--/seo:list-->), their
# structured data (<!--seo:ld--> ... <!--/seo:ld-->) and /llms.txt, from the same facts
GROUPS = [('Corp', ('liposonix', 'cavitatie', 'radiofrecventa', 'hifu-corp', 'ems', 'impachetare')),
          ('Gușă și față', ('hifu', 'hifu-full-face', 'biolifting', 'biolifting-full-face')),
          ('Ten', ('restart', 'hidratare', 'antirid', 'redness', 'sebum-off', 'masaj-facial')),
          ('Epilare laser', ('epilare',))]
def short_price(x):
    """„640 lei ședința, pe o zonă (preț de listă)”, the laser „pachet Full Body, 8 ședințe: 3.120 lei online”"""
    if x['id'] == 'epilare':
        return CERT_LINE + ' · ' + ' · '.join(('%s: %s' % (k['word'], nlei(k['price']))) if k['n'] == 1 else '%s, %d ședințe: %s' % (k['word'], k['n'], nlei(k['price'])) for k in EPI_ALL) + ', online'
    u = unit_of(x)
    return '%s ședința%s%s' % (nlei(x['full']), ' ' + u if u else '', ' · ' + ro_min(x.get('minutesLabel') or x['minutes']) if x.get('minutes') else '')
def city_list(c):
    ok = lambda i: BY.get(i) and c in BY[i]['cities']
    arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
    cols = []
    for g, ids in GROUPS:
        rows = ''.join('\n        <a href="{{base}}tratament-%s"><div><b>%s</b><span>%s</span></div>%s</a>' % (i, e(LNAME.get(i, BY[i]['name'])), e(short_price(BY[i])), arrow) for i in ids if ok(i))
        if rows: cols.append('      <div class="cty-grp rv"><span class="eye">%s</span>%s\n      </div>' % (e(g), rows))
    half = (len(cols) + 1) // 2
    k = CLINICS[c]
    return ('<section class="s" id="preturi" style="padding-top:0"><div class="wrap">\n'
            '  <div class="head rv"><span class="eye">Prețuri la %s</span><h2>Tratamentele și prețurile <em>din %s.</em></h2>'
            '<p class="lead">Prețurile de listă, pe ședință, la %s. La plata online, pe site, plătești mai puțin.</p></div>\n'
            '  <div class="cty-svc">\n    <div>\n%s\n    </div>\n    <div>\n%s\n    </div>\n  </div>\n</div></section>'
            % (e(c), e(c), e(k['street']), '\n'.join(cols[:half]), '\n'.join(cols[half:])))
def city_ld(c):
    items = []
    for g, ids in GROUPS:
        for i in ids:
            x = BY.get(i)
            if not x or c not in x['cities']: continue
            for o in offers_of(x, c):
                o = dict(o); o['itemOffered'] = {'@type': 'Service', 'name': LNAME.get(i, x['name']), 'url': SITE + 'tratament-' + i}
                items.append(o)
    cat = {'@type': 'OfferCatalog', 'name': 'Tratamente și prețuri, Centrul360 ' + c, 'itemListElement': items}
    return '<script type="application/ld+json">%s</script>' % json.dumps(dict({'@context': 'https://schema.org'}, **clinic_ld(c, cat)), ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
def home_ld():
    """the home page: the business and both clinics (the AI assistants and Google read who, where, when, how to reach them)"""
    org = {'@type': 'Organization', '@id': SITE + '#org', 'name': 'Centrul360', 'url': SITE, 'logo': SITE + 'brand_asset/brand/icon-512.png',
           'description': 'Clinici de estetică non-invazivă în Timișoara și Arad: HIFU, Liposonix, Red Sculpt, 40K Slim, BioLifting, EMS, '
                          'epilare laser cu Elysion Pro U (aparat certificat medical) și tratamente faciale.',
           'sameAs': SOCIAL, 'aggregateRating': {'@type': 'AggregateRating', 'ratingValue': '4.9', 'bestRating': '5', 'reviewCount': '400'},
           'subOrganization': [{'@id': SITE + CLINICS[c]['slug'] + '#clinica'} for c in CLINICS]}
    graph = [org] + [clinic_ld(c) for c in CLINICS]
    return '<script type="application/ld+json">%s</script>' % json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
def write_cities():
    f = os.path.join(SRC, 'home-bf.html')
    s = open(f, encoding='utf-8').read()
    n = re.sub(r'<!--seo:ld-->.*?<!--/seo:ld-->', lambda m: '<!--seo:ld-->\n%s\n<!--/seo:ld-->' % home_ld(), s, flags=re.S)
    if n != s: open(f, 'w', encoding='utf-8').write(n)
    for c, k in CLINICS.items():
        f = os.path.join(SRC, k['slug'] + '.html')
        s = open(f, encoding='utf-8').read()
        n = s
        for mark, body in (('ld', city_ld(c)), ('list', city_list(c))):
            n = re.sub(r'<!--seo:%s-->.*?<!--/seo:%s-->' % (mark, mark), lambda m: '<!--seo:%s-->\n%s\n<!--/seo:%s-->' % (mark, body, mark), n, flags=re.S)
        if n != s: open(f, 'w', encoding='utf-8').write(n)
def llms():
    """/llms.txt: the clinics, the treatments and their prices, in plain words with links (some AI crawlers read it)"""
    L = ['# Centrul360', '',
         '> Clinici de estetică non-invazivă în Timișoara și Arad: HIFU, Liposonix, Red Sculpt, 40K Slim, BioLifting, EMS, epilare laser '
         'și tratamente faciale. Fără operație, fără ace. 4,9 pe Google, 360+ recenzii.', '',
         'Prețurile sunt în lei: prețul de listă al unei ședințe și pachetele din lista de prețuri. La plata online, pe site, prețul e mai mic.', '',
         '## Clinici', '']
    for c, k in CLINICS.items():
        L.append('- [Centrul360 %s](%s%s): %s, %s. De luni până vineri, %s-%s. Telefon %s.' % (c, SITE, k['slug'], k['street'], c, k['open'], k['close'], k['tel_h']))
    for g, ids in GROUPS:
        L += ['', '## ' + g, '']
        for i in ids:
            x = BY.get(i)
            if not x: continue
            ses = (x.get('session') or {}).get('sessions', '')
            ses = 'Câte ședințe: ' + ses[:1].lower() + ses[1:] if ses else ''
            dur = 'O ședință: %s.' % ro_min(x.get('minutesLabel') or x['minutes']) if x.get('minutes') and i != 'epilare' else \
                  'O ședință: aproximativ 30 de minute pentru inghinal și axile, 90 de minute pentru Full Body.' if i == 'epilare' else ''
            dev = ' Aparat: Elysion Pro U, laser diodă cu răcire activă, aparat certificat medical.' if i == 'epilare' else ''
            if x.get('guarantee'): dev += ' Garanție scrisă: ' + GUARANTEE[0].lower() + GUARANTEE[1:]
            L.append('- [%s](%stratament-%s): %s. %s%s %s %s' % (LNAME.get(i, x['name']), SITE, i, 'doar în Timișoara' if x['cities'] == ['Timișoara'] else 'în Timișoara și Arad',
                     dur, dev, ' '.join(p for p in (online_fixed_txt(x), price_list_txt(x)) if p), ses))
            # (the laser, 3.12: the same facts as its page's questions, in plain sentences an AI answer can quote)
            if i == 'epilare':
                c = epi_cmp()
                L.append('  - Pentru Full Body: %d ședințe, %s (%s/ședință), tot corpul, fără față, cu garanție scrisă.' % (c['fb']['n'], nlei(c['fb']['price']), nlei(c['fbs'])))
                L.append('  - Doar pentru %s: %d ședințe, %s (%s/ședință), ambele zone în aceeași vizită.' % (c['ia']['word'], c['ia']['n'], nlei(c['ia']['price']), nlei(c['ias'])))
                L.extend('  - %s %s' % (f['q'], f['a']) for f in epi_qa())
    L += ['', '## Pagini', '', '- [Prețuri](%spreturi): lista completă de prețuri' % SITE, '- [Oferte](%soferte): ofertele de azi, cu plata online' % SITE,
          '- [Rezultate](%srezultate): rezultate reale, înainte și după' % SITE, '- [Echipa](%sechipa)' % SITE, '']
    out = '\n'.join(re.sub(r'\s+$', '', l).replace('\u00a0', ' ') for l in L)
    if '—' in out or '–' in out: raise SystemExit('llms.txt: a long dash slipped in')
    return out

def page(x):
    i = x['id']; ppid = x.get('pp') or i; epi = i == 'epilare'
    zones = x.get('zones') or []; sess = x.get('sess') or [1, 3, 6]; full = x['full']
    img, own = pic(x)
    hasz = bool(zones) or epi
    z0 = EPI_PK[0]['word'] if epi else (zones[0] if zones else '')
    f0, p0 = (EPI_PK[0]['full'], EPI_PK[0]['price']) if epi else first_px(ppid, zones, full)
    out = ['<!--meta\ntitle: %s -%d%% · Reduceri de Crăciun · Centrul360\ndescription: %s\ndock: off\n-->' % (x['name'], pct2(f0, p0), x['promise'] + ' ' + ' '.join(b + '.' for b in x['bullets'])),
           '<link rel="stylesheet" href="/v2/shop.css"><link rel="stylesheet" href="/v2/pp.css">']
    data = {'id': ppid, 'page': i, 'name': x['name'], 'zones': zones, 'sess': sess, 'full': full, 'minutes': x.get('minutes'), 'cities': x['cities'], 'pct': PCT,
            'pairs': [p['id'] for p in x.get('pairs', [])], 'epi': EPI_PICK if epi else None, 'px': px_of(x, zones)}
    zp = {z: list(zone_px(ppid, z, full)) for z in zones if (ZONEP.get(ppid) or {}).get(z) or (BFZ.get(ppid) or {}).get(z)}
    if zp: data['zp'] = {z: [int(round(a)), int(round(b))] for z, (a, b) in zp.items()}
    if cover(i): data['cov'], data['covText'] = cover(i)
    out.append('<script type="application/json" id="tp-data">%s</script>' % json.dumps(data, ensure_ascii=False).replace('</', '<\\/'))
    faq = faq_of(x)
    out.append(ld_of(x, zones, faq))
    # (search, 3.12: the city under the name in the first heading; the facts' links)
    out.append('<style>.tp-h2 h1 .tp-h1c{display:block;margin-top:10px;font-family:var(--mono);font-size:12px;font-weight:500;letter-spacing:.16em;'
               'text-transform:uppercase;line-height:1.4;color:rgba(255,255,255,.62)}.tp-facts dd a{color:inherit;text-decoration:underline;'
               'text-decoration-color:rgba(11,11,13,.25);text-underline-offset:3px}'
               '.tp-gar-l{list-style:none;margin:22px 0 0;padding:0;display:grid;gap:12px}.tp-gar-l li{display:flex;gap:12px;align-items:flex-start;font-size:15.5px;line-height:1.45;color:var(--ink)}'
               '.tp-gar-l i{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:50%;background:rgba(20,165,150,.12);color:var(--teal2)}.tp-gar-l .ic{width:14px;height:14px}'
               '.tp-h2 .tp-cert{display:flex;align-items:center;gap:8px;margin:12px 0 0;font-size:15px;font-weight:600;letter-spacing:-.01em;color:#fff}'
               '.tp-h2 .tp-cert .ic{width:18px;height:18px;flex:none;color:var(--acc)}.tp-facts dd b{font-weight:650}'
               '.tp-gar-c p + p{margin-top:10px}@media (min-width:760px){.tp-gar-l{grid-template-columns:1fr 1fr;gap:14px 32px}}</style>')
    out.append('<div class="tp" data-tp="%s">' % e(i))

    # ---- 1. the hero, one black card (the owner, 25.11: „bagă totul în cardul negru: numele, bullet-urile, descrierea, prețul;
    #      poza după zonă, ca un e-commerce pe bune; ordinea e haotică, pagina trebuie să vândă”). In order: the photo of the zone
    #      (v2/pp.js swaps it, brand_asset/tratamente/hero/), Black Friday and the time left, the name and its zone, the price ONCE,
    #      the Google rating, the promise, the reasons, the zone and the sessions, the one button, what happens after it.
    out.append(hero(x, zones, sess, full, epi, img, own, ppid, z0, hasz))
    # (the laser, 2.12: its two packages as banners right under the buy box; v2/pp.js puts them in, from v2/shop.js)
    if epi: out.append('<section class="tp-s tp-pk-s" id="pachet" hidden><div class="wrap"></div></section>')
    # (search, 3.12: Full Body or several zones, sensitive skin; the numbers and the device, in plain words, near the top)
    if epi: out.append('<style>%s</style>' % EPI_CSS + epi_block())

    # ---- 2. what it does, in three tiles (not in the lean page: the hero's bullets say it)
    if not LEAN: out.append('<section class="tp-s tp-what"><div class="wrap">%s<div class="tp-tiles">%s</div></div></section>' % (
        head('Ce face, pe scurt', 'Trei lucruri, <em>spuse simplu.</em>'),
        ''.join('<article class="tp-tile rv"><span class="tp-ico">%s</span><h3>%s</h3><p>%s</p></article>' % (icon(t['icon']), e(t['t']), e(t['s'])) for t in x['tiles'])))

    # ---- 3. the real results, a slow slider with arrows and dots (the owner, 2.12: „în product pages slider cu rezultatele, care se
    #      învârte încet, cu săgeți și puncte jos”; v2/pp.js moves it): this treatment's own cases first, then the clinic's other
    #      approved cases of the same kind (face or body), each with its own treatment under the photo; only the approved set (8.11)
    rs = slides(x)
    if rs:
        # the pictures wait in data-src: the shell puts them in after the page has loaded, when the row comes near (speed, 25.11)
        # (3.12: the 800-wide copy where it exists, the slide is at most ~430 px wide; „Înainte / După” under each photo)
        s800 = lambda u: u.replace('.webp', '-800.webp') if os.path.exists(os.path.join(ROOT, u.lstrip('/').replace('.webp', '-800.webp'))) else u
        figs = ''.join('<figure class="tp-case" style="--ar:%.4f"><div class="tp-cf"><img data-src="%s" alt="Înainte și după: %s, %s" width="%d" height="%d" loading="lazy" decoding="async" draggable="false"></div><figcaption><b>%s</b><span>Înainte / După · %s</span></figcaption></figure>' % (
            r['w'] / r['h'], e(s800(r['src'])), e(r['title']), e(r['sub']), r['w'], r['h'], e(r['title']), e(r['sub'])) for r in rs)
        chev = lambda d: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="%s"/></svg>' % d
        out.append('<section class="tp-s tp-res" id="rezultate"><div class="wrap">%s<div class="tp-sl rv" data-tp-sl role="region" aria-roledescription="carusel" aria-label="Rezultate reale, înainte și după"><div class="tp-cases"><div class="tp-sl-tr">%s</div></div><div class="tp-sl-nav" hidden><button type="button" class="tp-sl-b" data-tp-sl-go="-1" aria-label="Cazul de dinainte">%s</button><div class="tp-sl-dots"></div><button type="button" class="tp-sl-b" data-tp-sl-go="1" aria-label="Cazul următor">%s</button></div></div><p class="tp-note">%s</p></div></section>' % (
            head('Rezultate reale', x.get('resultsH') or 'Nu promitem. <em>Îți arătăm.</em>', x.get('resultsLead') or 'Clientele noastre, fotografiate la noi, înainte și după.'),
            figs, chev('M15 5l-7 7 7 7'), chev('M9 5l7 7-7 7'), e(x.get('resultsNote') or 'Rezultatele diferă de la o persoană la alta.')))

    # ---- 4. how it works: the explainer, step by step, and the video
    a, svg, leg = scene(x)
    steps = ''.join('<li><button type="button" data-tp-s="%d"><span class="n">0%d</span><span class="t"><b>%s</b> %s</span><i class="bar"><i></i></i></button></li>' % (k + 1, k + 1, e(s['b']), e(s['t'])) for k, s in enumerate(x['how']['steps']))
    ar = art(x)
    loop = ''
    if ar.get('video') and not NO_3D:
        loop = ('<figure class="tp-loop rv"><div class="ph"><video muted loop playsinline preload="none" poster="%s" data-tp-auto data-src="%s" aria-label="%s"></video><span class="tp-ill lt">Ilustrație 3D</span></div></figure>'
                % (e(ar.get('poster') or ''), e(ar['video']), e('Cum funcționează ' + x['name'] + ', în 3D')))
    vid = ''
    v = x.get('video') or VSL.get(x['id'])
    if v and not LEAN:
        vid = ('<div class="tp-vsl">%s<figure class="tp-vid rv%s"><div class="ph"><video src="%s" poster="%s" playsinline preload="none" aria-label="%s"></video><button type="button" class="tp-play" data-tp-play aria-label="Pornește video-ul">%s</button></div><figcaption><b>%s</b><span>%s</span></figcaption></figure></div>'
               % (eyebrow('Video · pe scurt'), ' wide' if v.get('ratio') else '', e(v['src']), e(v['poster']), e(v['title']), icon('play'), e(v['title']), e(v['sub'])))
    pr = proc_fig(x)
    if pr:
        css, fig = pr
        out.append('<section class="tp-s tp-how" id="cum-functioneaza"><div class="wrap">%s%s<div class="tp-proc">%s%s</div>%s</div></section>' % (
            head('Cum funcționează', x['how']['h'], x['how']['text']), loop, ('<style>\n%s\n</style>' % css) if css else '', fig, vid))
    else:
        out.append('<section class="tp-s tp-how" id="cum-functioneaza"><div class="wrap">%s%s<div class="tp-how-g"><figure class="tp-anim a-%s" data-tp-anim data-step="0">%s<figcaption>%s<span class="tp-ill">Ilustrație</span></figcaption></figure><ol class="tp-steps">%s</ol></div>%s</div></section>' % (
            head('Cum funcționează', x['how']['h'], x['how']['text']), loop, a, svg, leg, steps, vid))

    # ---- (the laser, 3.12: „Trebuie pusă epilarea înapoi pe site, cum era înainte, foarte trustworthy, cu garanția, cu totul”):
    #      the Elysion Pro U page's own sections, word for word (v2/src/_proc/epilare-laser.html): the device that turns, a real
    #      session on film, why more sessions, how the sessions go
    if epi:
        xs = open(os.path.join(SRC, '_proc', 'epilare-laser.html'), encoding='utf-8').read()
        out.append(re.sub(r'^\s*<!--.*?-->\s*', '', xs, flags=re.S).strip())

    # ---- 5. the zones: tap one, it is chosen in the buy box
    # (the owner, 25.11: „nu vreau lucruri de genul copilărești, doar lucrurile profesionale”): no drawn body or face map; the
    # zone is chosen in the buy box. Kept behind NO_MAP in case a real, photographic map comes later
    mz = x.get('mapZones') or []
    if not NO_MAP and x.get('map') and (zones or mz or epi):
        sid = 'm' + re.sub(r'[^a-z0-9]', '', i)
        tap = bool(zones) or epi
        if epi:
            ek = epi_keys(); labels = {k: lab for k, lab, g in ek}; genders = {k: g for k, lab, g in ek}
            svgm = body_map([k for k, lab, g in ek], sid, epi=True, labels=labels, genders=genders)
            side = ('<div class="tp-seg lt" role="group" aria-label="Pentru"><button type="button" data-tp-g="f" aria-pressed="true">Femei</button><button type="button" data-tp-g="m" aria-pressed="false">Bărbați</button></div>'
                    '<div class="tp-zchips">%s</div>' % ''.join('<button type="button" data-tp-zone="%s" data-gx="%s" aria-pressed="%s"%s>%s</button>' % (k, g, 'true' if k == 'full-body' else 'false', '' if 'f' in g else ' hidden', e(lab)) for k, lab, g in ek))
            h2, lead = 'Alege zona. <em>Apasă pe ea.</em>', 'Tot corpul sau doar zonele tale. Full Body înseamnă toate zonele de corp, fără față.'
        elif x['map'] == 'body':
            svgm = body_map(zones, sid)
            side = '<div class="tp-zchips">%s</div>' % ''.join('<button type="button" data-tp-zone="%s" aria-pressed="%s">%s</button>' % (e(z), 'true' if k == 0 else 'false', e(z)) for k, z in enumerate(zones))
            h2, lead = 'Alege zona. <em>Apasă pe ea.</em>', 'Prețul e pe zonă și pe ședință. Zona aleasă trece direct în coș.'
        else:
            svgm = face_map(zones or mz, bool(zones), sid)
            if zones:
                side = '<div class="tp-zchips">%s</div>' % ''.join('<button type="button" data-tp-zone="%s" aria-pressed="%s">%s</button>' % (e(z), 'true' if k == 0 else 'false', e(z)) for k, z in enumerate(zones))
                h2, lead = 'Alege zona. <em>Apasă pe ea.</em>', 'O zonă mică a feței, la alegere. Zona aleasă trece direct în coș.'
            else:
                side = '<ul class="tp-zlist">%s</ul>' % ''.join('<li>%s<span>%s</span></li>' % (icon('check'), e(z)) for z in mz)
                h2, lead = 'Unde <em>lucrează.</em>', 'Zonele pe care le lucrăm într-o ședință.'
        readout = ('<div class="tp-pick"><div><small>Ai ales</small><b data-tp-name>%s</b><span class="pz"><b data-tp-price>%s</b> <s data-tp-full>%s</s></span></div><button type="button" class="btn book gold tp-cta sm" data-tp-add>Programează%s</button></div>'
                   % (e(x['name'] + ' ' + z0), lei(p0), lei(f0), ARROW)) if tap else ''
        out.append('<section class="tp-s tp-zones" id="zone"><div class="wrap">%s<div class="tp-map-g%s"><div class="tp-map%s%s">%s</div><div class="tp-map-side">%s%s</div></div></div></section>' % (
            head('Zone', h2, lead), ' tp-tapz' if tap else '', ' pick' if tap else '', ' tp-epi' if epi else '', svgm, side, readout))

    # ---- 6. who it is for, in her words (the lean page: only the two lists, after the session)
    who = ''
    fit = x.get('fit') or {}
    if (x.get('voice') and not LEAN) or fit.get('yes'):
        body = ''
        if x.get('voice') and not LEAN: body += '<ul class="tp-probs">%s</ul>' % ''.join('<li class="rv">%s<span>%s</span></li>' % (icon('target'), e(v)) for v in x['voice'])
        if x.get('why') and not LEAN: body += '<p class="tp-why rv"><b>Nu e vina ta.</b> %s</p>' % e(re.sub(r'\s*Nu e vina ta\.$', '', x['why']))
        if fit.get('yes'):
            body += '<div class="tp-fit"><div class="y rv"><h3>E pentru tine dacă</h3><ul>%s</ul></div>%s</div>' % (
                ''.join('<li>%s<span>%s</span></li>' % (icon('check'), e(y)) for y in fit['yes']),
                '<div class="n rv"><h3>Nu e pentru tine dacă</h3><ul>%s</ul></div>' % ''.join('<li>%s<span>%s</span></li>' % (icon('x'), e(y)) for y in fit['no']) if fit.get('no') else '')
        who = '<section class="tp-s tp-who"><div class="wrap">%s%s</div></section>' % (head('Pentru cine e', 'E potrivit <em>pentru tine?</em>') if LEAN else head('Pentru cine e', 'Ce <em>rezolvă.</em>'), body)
        if not LEAN: out.append(who)

    # ---- 7. the facts, in plain words (search, 3.12: what Google's AI answer quotes from a clinic's own page): each clinic's
    #      address, hours and phone, the device, how long, how many sessions, the prices, then the session itself
    ses = x.get('session') or {}
    facts = []
    for c in cities_of(x):
        k = CLINICS[c]
        facts.append(('pin', c, '%s. De luni până vineri, %s-%s. Telefon <a href="tel:%s">%s</a>.' % (e('Centrul360, ' + k['street']), k['open'], k['close'], k['tel'], k['tel_h'])))
    if epi: facts.append(('laser', 'Aparatul', 'Elysion Pro U: laser diodă cu răcire activă, <b>aparat certificat medical</b>.'))
    if x.get('guarantee'): facts.append(('shield', 'Garanția', 'Garanție scrisă. ' + e(GUARANTEE) + ' ' + e(GUARANTEE_PK) + ' <a href="#garantie">Condițiile</a>'))
    if epi: facts.append(('clock', 'Durata', 'Aproximativ 30 de minute pentru inghinal și axile, 90 de minute pentru Full Body.'))
    elif x.get('minutes'): facts.append(('clock', 'Durata', e('O ședință durează ' + ro_min(x.get('minutesLabel') or x['minutes']) + '.')))
    if ses.get('sessions'): facts.append(('repeat', 'Câte ședințe', e(ses['sessions'])))
    facts.append(('balance', 'Prețul', ' '.join(p for p in (e(online_fixed_txt(x)), e(price_list_txt(x)), online_live_html(x)) if p)))
    for k, ic, lab in (('feel', 'feel', 'Ce simți'), ('recovery', 'refresh', 'Recuperarea'), ('when', 'calendar', 'Când se vede')):
        if ses.get(k): facts.append((ic, lab, e(ses[k])))
    lead = '%s se face la Centrul360 %s.' % (cap(qname(x)), 'în Timișoara și în Arad' if len(cities_of(x)) > 1 else 'doar în ' + cities_of(x)[0])
    # (the laser: the Elysion Pro U page's own first words)
    if epi: lead = CERT + ', doar în Timișoara. Scapi de firele nedorite cu laserul diodă Elysion Pro U și sistemul lui de răcire: confortabil, sigur pe orice tip de piele și eficient ședință după ședință.'
    out.append('<section class="tp-s tp-ses" id="pe-scurt"><div class="wrap">%s<dl class="tp-facts">%s</dl></div></section>' % (
        head('Pe scurt', '%s în <em>%s.</em>' % (e(LNAME.get(i, x['name'])), e(in_cities(x))), lead),
        ''.join('<div class="rv"><dt>%s<span>%s</span></dt><dd>%s</dd></div>' % (icon(ic), e(a_), b_) for ic, a_, b_ in facts)))
    if LEAN and who: out.append(who)

    # ---- (laser only) the written guarantee, word for word as the Elysion Pro U page stated it (live until 1.12; the owner, 3.12:
    #      „cu garanția, cu totul”), its terms as in Politica de garanție și returnare
    if x.get('guarantee'):
        tick = '<i aria-hidden="true">%s</i>' % icon('check')
        out.append('<section class="tp-s tp-gar" id="garantie"><div class="wrap"><div class="tp-gar-c rv"><span class="tp-gar-i">%s</span><div>%s<h2>Dacă părul crește la loc, <em>continuăm gratuit.</em></h2>'
                   '<p>%s</p><p><b>%s</b></p><p>De aceea la prima ședință îți spunem sincer dacă ești sau nu un caz potrivit. <b>Nu luăm cazuri pe care nu le putem rezolva.</b></p>'
                   '<ul class="tp-gar-l">%s</ul>'
                   '<details class="tp-cond"><summary>Condițiile garanției<i aria-hidden="true"></i></summary><div class="a"><p><b>Protocolul complet înseamnă:</b> toate ședințele recomandate de specialistă, la intervalele indicate, fără pauze nereprogramate; indicațiile de înainte și după ședință, respectate; evaluarea de la final, făcută de specialistă (cu poze).</p>'
                   '<p><b>Garanția nu acoperă:</b> firul alb, blond, roșcat sau foarte fin, pe care laserul nu îl vede; cauze hormonale sau medicamentoase noi (de exemplu sarcina sau tratamente hormonale); zonele care nu au fost tratate în protocol.</p>'
                   '<p>Garanția înseamnă ședințe gratuite în plus, nu bani înapoi. Toate detaliile, în <a href="{{base}}politica-de-garantie#laser">Politica de garanție și returnare</a>.</p></div></details></div></div></div></section>' % (
                       icon('shield'), eyebrow('Garanție scrisă · epilare laser'), e(GUARANTEE), e(GUARANTEE_PK), ''.join('<li>%s<span>%s</span></li>' % (tick, e(t)) for t in GUARANTEE_PTS)))

    # ---- 8. what goes well with it (the server's pairs, with the reason)
    prs = []
    # (a pair with zones goes on the zone she has here, else its first: v2/pp.js pairZone)
    pz = lambda q: (zones[0] if zones and zones[0] in (q.get('zones') or []) else (q.get('zones') or [''])[0])
    for p in x.get('pairs', []):
        q = BY.get(p['id'])
        if not q: continue
        qf, qp = zone_px(q.get('pp') or q['id'], pz(q), q['full'])
        qi, qown = pic(q)
        qi = small(q, qi, 300)
        prs.append('<article class="tp-pair rv" data-tp-pair="%s"><a class="th" href="{{base}}tratament-%s" tabindex="-1" aria-hidden="true"><img src="%s" alt="" loading="lazy" decoding="async" style="object-position:%s"></a>'
                   '<div class="tx"><a href="{{base}}tratament-%s"><b>%s</b></a><p>%s</p><span class="pz"><b data-tp-pp>%s</b> <s data-tp-pf>%s</s></span></div>'
                   '<button type="button" class="tp-plus" data-tp-plus="%s" aria-label="Adaugă %s în coș">%s</button></article>' % (
                       e(q['id']), q['id'], e(qi), (full_pos(q) if art(q).get('full') else 'center top') if qown else pic_pos(q), q['id'], e(q['name']), e(p['why']), lei(qp), lei(qf), e(q.get('pp') or q['id']), e(q['name']), icon('plus')))
    if prs:
        # „tot la -50%” only when every one of them is (2.12: some have a price of their own)
        half = all(pct2(*zone_px(p['id'], pz(BY[p['id']]), BY[p['id']].get('full', 0))) >= PCT for p in x.get('pairs', []) if BY.get(p['id']))
        tot = 'tot la -%d%%.' % PCT if half else 'tot la preț de Crăciun.'
        lead = 'Procedurile se completează între ele. Le adaugi cu un tap, ' + tot
        out.append('<section class="tp-s tp-pairs-s"><div class="wrap">%s<div class="tp-pairs">%s</div></div></section>' % (
            head('Merge super în combinație cu', 'Mai bine <em>împreună.</em>', lead), ''.join(prs)))

    # ---- 9. the questions
    # (search, 3.12: what it costs and where first, then its own on the sessions and the pain; the same words as its FAQPage)
    if faq:
        out.append('<section class="tp-s tp-q"><div class="wrap tp-q-g">%s<div class="tp-faq">%s</div></div></section>' % (
            head('Întrebări', 'Bine de <em>știut.</em>', '', ' left'),
            ''.join('<details><summary><span>%s</span><i aria-hidden="true"></i></summary><div class="a"><p>%s</p></div></details>' % (e(f['q']), e(f['a'])) for f in faq)))

    # ---- 10. the reviews (only the real ones) and the last call
    # (the owner, 3.12: each clinic's own Google rating, Timișoara 4,9 from 210, Arad 5,0 from 153, api/_lib/gads-plan.js; v2/pp.js
    # keeps only the clinic she chose, ?oras= or the cart's)
    rate = ''.join('<div class="tp-sc-c" data-tp-city="%s"><b>%s</b><span class="st">%s</span><p><b>%s</b> %d recenzii Google</p></div>' % (c, r, STAR * 5, c, n)
                   for c, r, n in RATES if c in x['cities'])
    out.append('<section class="tp-s tp-rev" id="recenzii"><div class="wrap"><div class="tp-score rv"><span class="g">%s</span><div class="tp-sc%s">%s</div></div><div class="tp-revs">%s</div></div></section>' % (
        GLOGO, ' two' if rate.count('tp-sc-c') > 1 else '', rate, ''.join('<figure class="rv"><span class="st">%s</span><blockquote>„%s”</blockquote><figcaption><b>%s</b> · %s</figcaption></figure>' % (STAR * 5, e(t), e(n), e(c)) for n, c, t in REVIEWS)))
    # (the owner, 3.12: the buy box, the real results, the Google reviews, the packages, then the rest as it was; v2/pp.js order)
    at = next(i for i, t in enumerate(out) if t.startswith('<section class="tp-hero'))
    for cls in ('tp-res', 'tp-rev', 'tp-pk-s' if epi else 'tp-pairs-s'):
        j = next((i for i, t in enumerate(out) if t.startswith('<section class="tp-s %s"' % cls)), None)
        if j is None: continue
        t = out.pop(j)
        if j < at: at -= 1
        at += 1
        out.insert(at, t)
    out.append('<section class="tp-s tp-end"><div class="wrap"><div class="tp-end-c">%s<h2>%s, <em>%s</em></h2><p>Până marți 8.12, ora 12:00, online sau la clinică, același preț. Online primești și un cadou.</p>'
               '<div class="tp-cells" data-tp-tm role="timer" aria-label="Timpul rămas">%s</div><div class="tp-end-pr"><b data-tp-price>%s</b> <s data-tp-full>%s</s></div><button type="button" class="btn book gold tp-cta" data-tp-add>Programează online%s</button></div></div></section>' % (
                   eyebrow('Reduceri de Crăciun · -%d%%' % pct2(f0, p0), ' dk'), e(x['name']),
                   # „la jumătate de preț” only when it is (2.12: some sessions and zones have a price of their own)
                   'la jumătate de preț.' if pct2(f0, p0) >= PCT and not epi else 'la preț de Crăciun.', TM_CELLS, lei(p0), lei(f0), ARROW))

    # ---- the phone's buy bar
    # (with something in the cart, its bag and count sit in the bar: the shop's own cart bar stays away on the phone)
    bag = ('<button type="button" class="tp-bag" data-tp-bag data-cart hidden tabindex="-1" aria-label="Coșul tău"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
           '<path d="M5.2 8.5h13.6l-.9 10.6a2 2 0 0 1-2 1.9H8.1a2 2 0 0 1-2-1.9z"/><path d="M8.8 10.5V7.2a3.2 3.2 0 0 1 6.4 0v3.3"/></svg><i></i></button>')
    out.append('<div class="tp-bar" data-tp-bar aria-hidden="true"><div class="tx"><b data-tp-name>%s</b><span><b data-tp-price>%s</b> <s data-tp-full>%s</s></span></div>%s<button type="button" class="btn book gold" data-tp-add tabindex="-1">Programează%s</button></div>' % (
        e(x['name'] + (' ' + z0 if hasz else '')), lei(p0), lei(f0), bag, ARROW))

    out.append('</div><script src="/v2/shop.js" defer></script><script src="/v2/pp.js" defer></script>' + (SEO_JS if 'data-seo-px' in ''.join(out) else ''))
    return '\n'.join(out) + '\n'

EPI_SALE = True  # the same switch as api/_lib/shop.js (sold again from 2.12, the owner: „pornește”)

if __name__ == '__main__':
    import sys
    if '--llms' in sys.argv:
        d = sys.argv[sys.argv.index('--llms') + 1]
        open(os.path.join(d, 'llms.txt'), 'w', encoding='utf-8').write(llms())
        raise SystemExit(0)
    for x in ITEMS:
        s = page(x)
        # laser epilation, not sold for now (the owner, 25.11; api/_lib/shop.js EPI_SALE): its shop page leads to the device's page
        if x['id'] == 'epilare' and not EPI_SALE:
            continue  # laser epilation is off the site (the owner, 1.12): no page; /tratament-epilare leads to /oferte (vercel.json)
            s = ('<!--meta\ntitle: Epilare laser · Elysion Pro U · Centrul360\ndescription: Epilare laser cu Elysion Pro U, la Centrul360 Timișoara.\n'
                 'robots: noindex,follow\ndock: off\n-->\n<script>location.replace("{{base}}epilare-laser" + location.search + location.hash)</script>\n'
                 '<section class="s"><div class="wrap"><p class="lead"><a href="{{base}}epilare-laser">Epilare laser · Elysion Pro U</a></p></div></section>\n')
        if '—' in s or '–' in s: raise SystemExit(x['id'] + ': a long dash slipped in')
        open(os.path.join(SRC, 'tratament-%s.html' % x['id']), 'w', encoding='utf-8').write(s)
    write_cities()
    print('wrote', len(ITEMS), 'pages and the clinic pages\' treatments and prices')
