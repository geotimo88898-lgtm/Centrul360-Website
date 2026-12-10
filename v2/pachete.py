#!/usr/bin/env python3
"""Every package of the online shop gets its own page (the owner, 3.12: „vreau fiecare pachet să aibă pagina lui, pentru că la
pachete sunt mult mai mult de explicat… nimeni nu o să cumpere pur și simplu dintr-un buton un pachet de 5.000 de lei”).
  python3 v2/pachete.py      writes v2/src/pachet-<id>.html for every package (api/_lib/shop.js LADDER), then python3 v2/build.py
Address: /pachet-<the package id without scara->, e.g. /pachet-gusa-2 (v2/shop.js pkUrl opens it from every banner).
Everything is read, nothing typed: the packages, their parts, zones, cities, prices and crossed prices from the server's own
catalog (node, api/_lib/shop.js catalog: the same numbers the cart charges); the words of each treatment from
v2/products-content.json; the results only from the approved set (21.11), only the cases of the package's own treatments; the
clinics from their pages. No countdown: a package's price does not change when Black Friday ends (its own price in LADDER); the
laser's packages say how many are left of the 30 (live, /api/shop terms.epiStock). The page: the site's product-page look
(v2/pp.css) plus v2/pk.css; v2/pk.js drives the buy box through window.C360Shop (v2/shop.js)."""
import json, os, re, html, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
SRC = os.path.join(HERE, 'src')
SITE = 'https://www.centrul360.com/'
e = lambda s: html.escape(str(s if s is not None else ''), quote=True)
lei = lambda n: '{:,}'.format(int(round(n))).replace(',', '.') + ' lei'
nb = lambda s: s.replace(' ', ' ')
ses_w = lambda n: '1 ședință' if n == 1 else '%d ședințe' % n if n < 20 else '%d de ședințe' % n

# ---------------------------------------------------------------- the server's catalog (the same prices the cart charges)
DUMP = r"""
const S = require('./api/_lib/shop.js');
const l = S.catalog('');
const by = new Map(l.map((p) => [p.id, p]));
const ks = l.filter((p) => p.ladder && S.offered(p));
console.log(JSON.stringify({ stock: S.EPI_STOCK.max, packs: ks.map((k) => ({ id: k.id, name: k.name, price: k.price, full: k.full, zones: k.zones,
  cities: k.cities, ses: k.ses, pic: k.pic, b: k.b, tier: k.tier, area: k.ladder,
  parts: k.parts.map((x) => { const q = by.get(x.id) || {}; return { id: x.id, n: x.n * (q.pack || 1), z: x.z || '', name: q.name || x.id, base: q.base || '' }; }) })) }));
"""
env = dict(os.environ)
# (the repo's node_modules, else the main checkout's: a worktree has none)
env['NODE_PATH'] = os.pathsep.join(x for x in [os.path.join(ROOT, 'node_modules'), '/home/user/centrul360-website/node_modules', env.get('NODE_PATH', '')] if x)
DATA = json.loads(subprocess.run(['node', '-e', DUMP], cwd=ROOT, env=env, check=True, capture_output=True, text=True).stdout)
PACKS = DATA['packs']

# ---------------------------------------------------------------- words read from the code and the site's pages
SHOPJS = open(os.path.join(HERE, 'shop.js'), encoding='utf-8').read()
# a treatment's short name in a package („HIFU Full Face”, „40K Slim”) and the area's problem, as the banners say them
PART_W = dict(re.findall(r"'?([a-z-]+)'?: '([^']+)'", re.search(r'var PART_W = \{(.*?)\};', SHOPJS).group(1)))
AREA = dict(re.findall(r"\['(gusa|fata|corp|epilare)', '([^']+)'\]", re.search(r'var PK_PROB = \[(.*?)\];', SHOPJS).group(1)))
C = json.load(open(os.path.join(HERE, 'products-content.json'), encoding='utf-8'))
BY = {x['id']: x for x in (C if isinstance(C, list) else C.get('products', []))}
try: ART = json.load(open(os.path.join(HERE, 'art.json'), encoding='utf-8'))
except (OSError, ValueError): ART = {}
def content(pid):
    """a part's treatment in products-content (the laser's zones: the laser's page)"""
    return BY.get('epilare' if pid.startswith('epilare') else pid) or {}
def clinic(city, page):
    raw = open(os.path.join(SRC, page + '.html'), encoding='utf-8').read()
    ld = json.loads(re.search(r'<script type="application/ld\+json">(\{.*?\})</script>', raw).group(1))
    hours = re.search(r'<small>Program</small><b>([^<]+)</b>', raw).group(1).strip()
    tel = ld['telephone']
    return {'city': city, 'addr': ld['address']['streetAddress'], 'hours': hours, 'tel': tel,
            'telw': '0' + tel[3:6] + ' ' + tel[6:9] + ' ' + tel[9:], 'page': page, 'ld': ld}
CLINIC = {'Timișoara': clinic('Timișoara', 'timisoara'), 'Arad': clinic('Arad', 'arad')}
# the site's own words for the trust lines (v2/shop.js, the checkout's TRUST; the treatment pages' buy box; the card's page)
RESCHED = re.search(r"<p>(Nu mai poți ajunge\?[^<]+)</p>", SHOPJS).group(1)
PAYW = 'Plătești cu cardul pe pagina securizată myPOS.'      # v2/src/card-sarbatori.html, the card's payment
assert PAYW in open(os.path.join(SRC, 'card-sarbatori.html'), encoding='utf-8').read() or PAYW in open(os.path.join(HERE, 'cs-buy.js'), encoding='utf-8').read()
PAYONLY = 'Plata doar online, cu cardul. Programarea se confirmă după plată.'   # the cart's last line
assert PAYONLY in SHOPJS
BOOKW = 'Alegi ziua și ora, apoi plătești online, în siguranță.'                  # the treatment pages' buy box
LASER = 'Elysion Pro U · aparat certificat medical'                                # the owner, 3.12
# the real Google ratings (3.12): Timișoara 4,9 from 210, Arad 5,0 from 153; together 4,9 from 363
RATE, RATEN, RATE_LD = '4,9', '360+', {'@type': 'AggregateRating', 'ratingValue': '4.9', 'reviewCount': '363', 'bestRating': '5'}
# the approved before/after set (the owner, 21.11): only these cases, only a package's own treatments' (products-content results)
# (3.12, George: also his HIFU gușă cases, „pune-le peste tot”: 03 (its first pair), 18, 27, 29, 33, 36, 42)
OK_CASES = {'02', '05', '08', '11', '16', '23', '24', '35', '37', '39', '03', '18', '27', '29', '33', '36', '42', '40'}
# a Full Face part's results are its procedure's (HIFU Full Face: the HIFU cases of the face; BioLifting Full Face: BioLifting's)
FULL_OF = {'hifu-full-face': 'hifu', 'biolifting-full-face': 'biolifting'}

SVG_CK = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
STAR = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z"/></svg>'
G = ('<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h6.5c-.3 1.5-1.1 2.7-2.4 3.6v3h3.9c2.3-2.1 3.5-5.2 3.5-8.7z"/>'
     '<path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1C3.4 21.4 7.4 24 12 24z"/>'
     '<path fill="#FBBC05" d="M5.4 14.4c-.2-.7-.4-1.5-.4-2.4s.1-1.6.4-2.4V6.6H1.4C.5 8.2 0 10 0 12s.5 3.8 1.4 5.4l4-3z"/>'
     '<path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4C17.9 1.2 15.2 0 12 0 7.4 0 3.4 2.6 1.4 6.6l4 3.1c.9-2.8 3.5-4.9 6.6-4.9z"/></svg>')
ICO = {
    'pin': '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    'card': '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18M7 15h4"/>',
    'cal': '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    'shield': '<path d="M12 3l7 3v6c0 4.4-3 7.8-7 9-4-1.2-7-4.6-7-9V6z"/><path d="M9 12l2 2 4-4"/>',
    'star': '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
}
ic = lambda k: '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">%s</svg>' % ICO[k]
def pct(full, price): return int((full - price) * 100 // full) if full > 0 and price < full else 0

def slug(k): return 'pachet-' + k['id'].replace('scara-', '')
def word(p):
    """a part, as the banners name it: „HIFU Gât”, „BioLifting Full Face”, „Epilare Full Body”"""
    w = PART_W.get(p['base'] or p['id']) or p['name']
    return w + (' ' + p['z'] if p['z'] else '')
def main_c(k): return content(k['parts'][0]['id'])
def cities_w(k): return 'În ' + ' și '.join(k['cities']) if len(k['cities']) > 1 else 'Doar în ' + k['cities'][0]
def thumb(pid):
    a = ART.get(pid) or ART.get('epilare' if pid.startswith('epilare') else '') or {}
    src = a.get('img') or ''
    if src and 300 in (a.get('w') or []): src = re.sub(r'\.webp(\?|$)', r'-300.webp\1', src, count=1)
    return src, re.sub(r'[^0-9% .a-z]', '', str(a.get('pos') or '50% 40%'))

# what each approved case shows (its treatment, and for HIFU on the face the place), so a package shows only its own treatments' cases
CASE_T = {'02': ('hifu', 'gusa'), '16': ('hifu', 'gusa'), '24': ('hifu', 'gat'), '23': ('hifu', 'fata'), '35': ('radiofrecventa', ''), '37': ('radiofrecventa', ''),
          '11': ('restart', ''), '39': ('hifu-corp', ''), '05': ('liposonix', ''), '08': ('liposonix', ''),
          '03': ('hifu', 'gusa'), '18': ('hifu', 'gusa'), '27': ('hifu', 'gusa'), '29': ('hifu', 'gusa'), '33': ('hifu', 'gusa'),
          '36': ('hifu', 'gusa'), '42': ('hifu', 'gusa'),
          # (3.12, George: 35, 37 and 40 are Red Sculpt on the gușă, as his PDF says, not BioLifting)
          '40': ('radiofrecventa', '')}
assert set(CASE_T) == OK_CASES
CASES = {}
for _x in BY.values():
    for _r in _x.get('results') or []:
        if _r.get('case') in OK_CASES: CASES.setdefault(_r['case'], _r)
def results(k):
    """the approved cases of the package's own treatments: HIFU on the face only where the package does it (a HIFU zone part on
    its zone; HIFU Full Face on the face and the gușă; HIFU on her chosen zone of the gușă and contur: the gușă and the neck)"""
    have = {}
    for p in k['parts']:
        t = FULL_OF.get(p['id'], p['id'])
        if p['id'] == 'hifu-full-face': w = {'gusa', 'fata'}
        elif p['id'] == 'hifu': w = {{'Gușă': 'gusa', 'Gât': 'gat'}.get(p['z'], '')} if p['z'] else {'gusa', 'gat'}
        else: w = {''}
        have.setdefault(t, set()).update(w)
    return [CASES[c] for c in sorted(CASES, key=lambda c: ['02', '16', '18', '36', '29', '03', '33', '27', '42', '24', '23', '39', '05', '08', '35', '40', '37', '11'].index(c))
            if CASE_T[c][0] in have and (CASE_T[c][1] in have[CASE_T[c][0]] or not CASE_T[c][1])]

def rhythm(c):
    """the rhythm of a treatment, only where its page states an interval (word for word)"""
    s = (c.get('session') or {}).get('sessions') or ''
    return s if re.search(r'(săptămân)', s) else ''

def parts_of(k):
    """the parts as she reads them: the laser's zones done in the same visit are one card („Epilare Inghinal total și axile”)"""
    ps = k['parts']
    if k['area'] == 'epilare' and len(ps) > 1:
        ws = [word(p) for p in ps]
        return [dict(ps[0], n=max(p['n'] for p in ps), name=ws[0] + ''.join(' și ' + w.replace('Epilare ', '').lower() for w in ws[1:]), base='', id=ps[0]['id'], one=True)]
    return ps

def part_html(k, p):
    c = content(p['id'])
    zc = ((c.get('zoneCopy') or {}).get(p['z']) or {}) if p['z'] else {}
    promise = zc.get('promise') or c.get('promise') or ''
    how = (c.get('how') or {}).get('text') or ''
    ses = c.get('session') or {}
    src, pos = thumb(p['id'])
    rows = []
    if rhythm(c): rows.append(('Ritmul', rhythm(c)))
    if ses.get('when'): rows.append(('Când se vede', ses['when']))
    page = 'tratament-' + ('epilare' if p['id'].startswith('epilare') else p['id'])
    link = os.path.exists(os.path.join(SRC, page + '.html'))
    name = p['name'] if p.get('one') else word(p)
    return ('<article class="pk-part rv">' +
            ('<span class="pk-th"><img src="%s" alt="" loading="lazy" decoding="async" style="object-position:%s"></span>' % (e(src), pos) if src else '') +
            '<div class="pk-pt"><p class="pk-pn"><b>%s</b><span class="pk-pc">%s</span></p>' % (e(name), e(ses_w(p['n']))) +
            ('<p class="pk-pp">%s</p>' % e(promise) if promise else '') + ('<p class="pk-ph">%s</p>' % e(how) if how else '') +
            (''.join('<p class="pk-pr"><span>%s</span>%s</p>' % (e(a), e(b)) for a, b in rows)) +
            ('<a class="pk-pl" href="{{base}}%s">Despre %s{{arrow}}</a>' % (page, e(c.get('name') or name)) if link else '') +
            '</div></article>')

def single(k):
    """one treatment only (the laser's zones done in the same visit count as one): a real price per session, not an average"""
    return len(set(p['id'] for p in k['parts'])) == 1 or k['area'] == 'epilare'

def faq(k):
    qs = []
    inc = '; '.join('%s, %s' % (word(p), ses_w(p['n'])) for p in k['parts'])
    one = k['area'] == 'epilare' and len(k['parts']) > 1
    qs.append(('Ce primesc în pachet?', '%s. În total, %s.' % (inc, '%d vizite, ambele zone în aceeași vizită' % k['ses'] if one else ses_w(k['ses']))))
    if k['area'] == 'epilare':
        # (search, 3.12: what one session costs, Full Body against several zones, sensitive skin; the laser page's own answers)
        import tratamente as T
        qa = {f['q']: f['a'] for f in T.epi_qa()}
        qs.append(('Cât costă o ședință?', '%s ședința: %s pentru %s.' % (lei(k['price'] / k['ses']), lei(k['price']), ses_w(k['ses']))))
        for q in ('Merită Full Body față de 3-4 zone luate separat?', 'E potrivită epilarea laser pentru piele sensibilă?'):
            if q in qa and (k['id'] == 'scara-epilare' or 'Full Body' not in q): qs.append((q, qa[q]))
    if k['zones']:
        qs.append(('Pe ce zonă se face?', 'Alegi zona când comanzi: %s. Pachetul se face pe zona aleasă; pentru altă zonă, încă un pachet.' % ', '.join(z.lower() if i else z for i, z in enumerate(k['zones']))))
    qs.append(('Unde se face?', ' '.join('%s: %s, %s.' % (c, CLINIC[c]['addr'], CLINIC[c]['hours'].replace(' · ', ', ').lower()) for c in k['cities'])))
    qs.append(('Cum plătesc și cum programez?', '%s %s Planul exact îl stabilim la prima ședință.' % (PAYW, PAYONLY.replace('Plata doar online, cu cardul. ', ''))))
    qs.append(('Ce fac dacă nu mai pot ajunge?', RESCHED.split('? ', 1)[1]))
    for q in main_c(k).get('faq') or []:
        if re.match(r'(Doare|Când văd|Când se văd)', q['q']):
            qs.append((q['q'], q['a']))
            break
    return qs[:9 if k['area'] == 'epilare' else 6]

def per_w(k): return '%s%s / ședință' % ('' if single(k) else 'în medie ', lei(round(k['price'] / k['ses'])))
def short_w(k):
    """a row's short name (George, 3.12, variant A): the first step „Primul pas”, the others their real duration from the
    package's own name („4 săptămâni”, „45 de zile”, „90 de zile”), never one made up; the long name stays in the hero above"""
    if k['tier'] == 1: return 'Primul pas'
    m = re.search(r'(\d+ (?:de )?(?:zile|săptămâni|luni)|o lună)', k['name'])
    return m.group(1) if m else k['name']
def row_w(k):
    """a row's one small line: „6 ședințe · 160 lei/ședință” (no „în medie”, no description)"""
    return '%s · %s/ședință' % (nb(ses_w(k['ses'])), nb(lei(round(k['price'] / k['ses']))))
def ladder(k):
    """the area's packages that have a page, the cheapest first (the owner, 3.12: the whole ladder on each package's page)"""
    return sorted((x for x in PACKS if x['area'] == k['area'] and x['id'] not in NO_PAGE), key=lambda x: (x['tier'], x['price']))
def pick_html(k):
    """the ladder as rows in the buy box, like the laser's „Full Body, câte ședințe?” (v2/pp.css .tp-ck): this package ticked,
    the middle one „Recomandat” in gold; v2/pk.js makes the page the one she taps (the same rows, drawn there for a page without them)"""
    ks = ladder(k)
    if len(ks) < 2: return ''
    row = lambda x, on: ('<div class="tp-zr%s"><button type="button" role="radio"%s data-tp-zone="%s" data-pk-pick="%s" aria-pressed="%s" aria-checked="%s"><i class="tp-box" aria-hidden="true"></i>'
                         '<span class="tp-zl">%s<small>%s</small></span><span class="tp-zp" data-pk-zp>%s</span></button></div>'
                         % (' on' if on else '', ' class="rec"' if x['tier'] == 2 else '', e(x['id']), e(x['id']), str(on).lower(), str(on).lower(),
                            e(short_w(x)), e(row_w(x)), lei(x['price'])))
    return ('<div class="tp-opts pk-pick"><div class="tp-opt"><p class="tp-l">Alege pachetul</p><div class="tp-chips tp-ck tp-one" role="radiogroup" aria-label="Pachetul">%s</div></div></div>'
            % ''.join(row(x, x['id'] == k['id']) for x in ks))
def tot_html(k):
    if len(ladder(k)) < 2: return ''
    return ('<div class="tp-tot pk-tot"><span>Total<small class="tp-per">%s · <span data-pk-per data-n="%d" data-avg="%d">%s</span></small></span><span class="tp-tot-p"><b data-pk-price>%s</b> <s data-pk-full>%s</s></span></div>'
            % (e(ses_w(k['ses'])), k['ses'], 0 if single(k) else 1, e(per_w(k)), lei(k['price']), lei(k['full'])))

def page(k):
    c = main_c(k)
    laser = k['area'] == 'epilare'
    rec = k['tier'] == 2
    sv = k['full'] - k['price']
    p = pct(k['full'], k['price'])
    url = SITE + slug(k)
    src = '/brand_asset/pachete/%s.webp' % k['pic']
    z0 = k['zones'][0] if k['zones'] else ''
    promise = c.get('promise') or ''
    sub = k['b'][0]
    fara = next((b for x in k['parts'] for b in content(x['id']).get('bullets') or [] if b.startswith('Fără')), '')
    buls = [k['b'][1], sub] + ([] if laser else [fara] if fara else []) + [cities_w(k)]
    res = results(k)
    qs = faq(k)
    desc = '%s %s, %s în loc de %s. %s, plata online.' % (promise, sub, lei(k['price']), lei(k['full']), cities_w(k))
    ld = {'@context': 'https://schema.org', '@graph': [
        {'@type': 'Product', 'name': k['name'], 'sku': k['id'], 'url': url, 'image': SITE + src.lstrip('/'), 'description': desc,
         'brand': {'@type': 'Brand', 'name': 'Centrul360'}, 'aggregateRating': RATE_LD,
         'offers': {'@type': 'Offer', 'url': url, 'price': str(k['price']), 'priceCurrency': 'RON',
                    'availability': 'https://schema.org/' + ('LimitedAvailability' if laser else 'InStock'),
                    'seller': {'@type': 'Organization', 'name': 'Centrul360'}}},
        {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in qs]},
        {'@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': 1, 'name': 'Acasă', 'item': SITE},
            {'@type': 'ListItem', 'position': 2, 'name': 'Oferte', 'item': SITE + 'oferte'},
            {'@type': 'ListItem', 'position': 3, 'name': k['name'], 'item': url}]}]}
    data = {'id': k['id'], 'name': k['name'], 'zones': k['zones'], 'price': k['price'], 'full': k['full'], 'laser': laser, 'cities': k['cities']}
    o = []
    o.append('<!--meta\ntitle: %s · Pachet %s · Centrul360\ndescription: %s\ndock: off\npath: %s\n-->' % (k['name'], lei(k['price']), desc, slug(k)))
    o.append('<link rel="stylesheet" href="/v2/shop.css"><link rel="stylesheet" href="/v2/pp.css"><link rel="stylesheet" href="/v2/pk.css">')
    o.append('<script type="application/json" id="pk-data">%s</script>' % json.dumps(data, ensure_ascii=False))
    o.append('<script type="application/ld+json">%s</script>' % json.dumps(ld, ensure_ascii=False, separators=(',', ':')))
    o.append('<div class="tp pk" data-pk="%s">' % e(k['id']))
    # ---- 1. the hero: the package, who it is for, its price, the buy box
    chips = ''
    if k['zones']:
        chips = ('<div class="pk-zones"><p class="tp-l">Alege zona <small>pachetul se face pe zona aleasă</small></p><div class="tp-chips" role="radiogroup" aria-label="Zona">' +
                 ''.join('<button type="button" role="radio" data-pk-zone="%s" aria-pressed="%s" aria-checked="%s">%s</button>' % (e(z), 'true' if z == z0 else 'false', 'true' if z == z0 else 'false', e(z)) for z in k['zones']) +
                 '</div></div>')
    o.append('<section class="tp-hero tp-h2 pk-hero"><div class="wrap"><div class="tp-card" id="cumpara">'
             '<div class="tp-ph pk-ph"><img src="%s" alt="%s" decoding="async" fetchpriority="high" style="view-transition-name:pk-%s"></div><div class="tp-in">' % (e(src), e(k['name']), e(k['id'])) +
             '<p class="tp-eye">Pachet · %s</p>' % e(AREA.get(k['area'], '')) +
             ('<p class="pk-rec">%sRecomandat</p>' % STAR if rec else '') +
             '<h1>%s</h1>' % e(k['name']) +
             # (the owner, 3.12: under the laser, everywhere, its certified device)
             ('<p class="pk-cert">%s<span>%s</span></p>' % (ic('shield'), LASER) if laser else '') +
             '<p class="tp-promise">%s</p>' % e(promise) +
             '<div class="tp-pr"><b data-pk-price>%s</b><s data-pk-full>%s</s>%s</div>' % (lei(k['price']), lei(k['full']), '<span class="tp-pct">-%d%%</span>' % p if p else '') +
             # (the owner, 3.12: right under the price, how many sessions and what one costs: „8 ședințe · 390 lei / ședință”)
             '<p class="pk-ses"><b>%s</b><span data-pk-per data-n="%d" data-avg="%d">%s%s / ședință</span></p>' % (e(ses_w(k['ses'])), k['ses'], 0 if single(k) else 1, '' if single(k) else 'în medie ', lei(round(k['price'] / k['ses']))) +
             '<p class="pk-save"><b>Economisești <span data-pk-saved>%s</span></b><span>Prețul tăiat: ședințele una câte una, la prețul de listă.</span></p>' % lei(sv) +
             ('<p class="pk-left" data-pk-left hidden></p>' if laser else '') +
             '<a class="tp-rate" href="#recenzii"><span class="st" aria-hidden="true">%s</span><b>%s</b><span>pe Google · %s recenzii</span></a>' % (STAR * 5, RATE, RATEN) +
             '<ul class="tp-bul">%s</ul>' % ''.join('<li>%s<span>%s</span></li>' % (SVG_CK, e(b)) for b in buls) +
             pick_html(k) + chips +
             '<div class="pk-buy" data-pk-buy>%s<p class="pk-in" data-pk-in hidden>%s<span></span></p>' % (tot_html(k), SVG_CK.replace('class="ic"', 'class="ic ok"')) +
             '<button type="button" class="btn book gold tp-cta" data-pk-add>Aleg pachetul{{arrow}}</button>'
             '<p class="tp-trust1">%s<span>%s</span></p></div>' % (ic('shield'), BOOKW) +
             '</div></div></div></section>')
    # ---- 2. what she gets
    o.append('<section class="tp-s pk-get" id="ce-primesti"><div class="wrap"><header class="tp-head"><p class="tp-eye">Ce primești</p>'
             '<h2>%s, <em>explicate simplu.</em></h2><p class="tp-lead">%s. Ce face fiecare tratament, pe scurt.</p></header><div class="pk-parts">%s</div></div></section>'
             % (e(ses_w(k['ses']).capitalize()), e(sub), ''.join(part_html(k, x) for x in parts_of(k))))
    # ---- 3. the results (only the approved set, only its treatments), or the laser's device
    if res:
        cs = ''.join('<figure class="pk-case"><img src="%s" alt="Înainte și după: %s, %s" width="%d" height="%d" loading="lazy" decoding="async" style="aspect-ratio:%d/%d"><figcaption><b>%s</b><span>Înainte / După · %s</span></figcaption></figure>'
                     % (e(r['src'].replace('.webp', '-800.webp') if os.path.exists(os.path.join(ROOT, r['src'].lstrip('/').replace('.webp', '-800.webp'))) else r['src']),
                        e(r['title']), e(r['sub']), r['w'], r['h'], r['w'], r['h'], e(r['title']), e(r['sub'])) for r in res)
        o.append('<section class="tp-s pk-res" id="rezultate"><div class="wrap"><header class="tp-head"><p class="tp-eye">Rezultate reale</p><h2>Nu promitem. <em>Îți arătăm.</em></h2>'
                 '<p class="tp-lead">Clientele noastre, fotografiate la noi, înainte și după, cu tratamentele din acest pachet.</p></header>'
                 '<div class="pk-cases">%s</div><p class="tp-note">%s</p></div></section>' % (cs, e(c.get('resultsNote') or 'Rezultatele diferă de la o persoană la alta.')))
    if laser:
        how = c.get('how') or {}
        ses = c.get('session') or {}
        st = ''.join('<li><b>%d · %s</b> %s</li>' % (i + 1, e(s['b']), e(s['t'])) for i, s in enumerate(how.get('steps') or []))
        facts = [('Aparatul', LASER), ('Ce simți', ses.get('feel', '')), ('Recuperarea', ses.get('recovery', '')), ('Câte ședințe', ses.get('sessions', '')), ('Când se vede', ses.get('when', ''))]
        o.append('<section class="tp-s pk-dev" id="aparatul"><div class="wrap"><header class="tp-head"><p class="tp-eye">Aparatul și ședințele</p><h2>Elysion Pro U, <em>certificat medical.</em></h2>'
                 '<p class="tp-lead">%s</p></header><ol class="pk-steps">%s</ol><dl class="tp-facts">%s</dl></div></section>'
                 % (e(how.get('text', '')), st, ''.join('<div class="rv"><dt><span>%s</span></dt><dd>%s</dd></div>' % (e(a), e(b)) for a, b in facts if b)))
    # ---- 4. trust: the clinics, the payment, a visit moved
    cl = ''.join('<div class="pk-cl rv"><p class="pk-cn">%s<b>Centrul360 %s</b></p><p>%s</p><p>%s</p><p><a href="tel:%s">%s</a> · <a href="{{base}}%s">Despre clinică</a></p></div>'
                 % (ic('pin'), e(c2), e(CLINIC[c2]['addr']), e(CLINIC[c2]['hours']), e(CLINIC[c2]['tel']), e(CLINIC[c2]['telw']), CLINIC[c2]['page']) for c2 in k['cities'])
    tr = [(ic('card'), 'Plata', 'Online, cu cardul, pe pagina securizată myPOS (încă -10% din prețul redus), sau la clinică, la prețul redus.'),  # the two ways (4.12)
          (ic('cal'), 'Dacă nu mai poți ajunge', RESCHED.split('? ', 1)[1]),
          (ic('star'), 'Recenzii', '%s pe Google · %s recenzii, în Timișoara și Arad.' % (RATE, RATEN))]
    if laser: tr.insert(0, (ic('shield'), 'Aparatul', LASER))
    o.append('<section class="tp-s pk-trust"><div class="wrap"><header class="tp-head"><p class="tp-eye">De ce e sigur</p><h2>Clinica, plata, <em>programarea.</em></h2></header>'
             '<div class="pk-cls">%s</div><div class="pk-tr">%s</div></div></section>'
             % (cl, ''.join('<div class="rv">%s<p><b>%s</b><span>%s</span></p></div>' % (i, e(a), e(b)) for i, a, b in tr)))
    # ---- 5. the questions
    o.append('<section class="tp-s tp-q"><div class="wrap tp-q-g"><header class="tp-head left"><p class="tp-eye">Întrebări</p><h2>Bine de <em>știut.</em></h2></header><div class="tp-faq">%s</div></div></section>'
             % ''.join('<details><summary><span>%s</span><i aria-hidden="true"></i></summary><div class="a"><p>%s</p></div></details>' % (e(q), e(a)) for q, a in qs))
    # ---- the reviews (the site's three, word for word) and the last call
    revs = [('O experiență foarte plăcută, atmosfera relaxantă, iar rezultatul a fost exact pe măsura așteptărilor.', 'Maria Muntean', 'Timișoara'),
            ('O experiență minunată, d-na Andrea m-a abordat cu căldură și profesionalism.', 'Alina Galuțiu', 'Arad'),
            ('Locație frumoasă, curată, liniștită. Domnișoara este minunată, rezultatul este vizibil.', 'Simona-Mihaela J.', 'Timișoara')]
    # (the owner, 3.12: each clinic's own Google rating, Timișoara 4,9 from 210, Arad 5,0 from 153; v2/pk.js keeps her clinic's)
    rate = ''.join('<div class="tp-sc-c" data-tp-city="%s"><b>%s</b><span class="st">%s</span><p><b>%s</b> %d recenzii Google</p></div>' % (c, r, STAR * 5, c, n)
                   for c, r, n in (('Timișoara', '4,9', 210), ('Arad', '5,0', 153)) if c in k['cities'])
    o.append('<section class="tp-s tp-rev" id="recenzii"><div class="wrap"><div class="tp-score rv"><span class="g">%s</span><div class="tp-sc%s">%s</div></div>'
             '<div class="tp-revs">%s</div></div></section>' % (G, ' two' if rate.count('tp-sc-c') > 1 else '', rate, ''.join('<figure class="rv"><span class="st">%s</span><blockquote>„%s”</blockquote><figcaption><b>%s</b> · %s</figcaption></figure>' % (STAR * 5, e(t), e(n), e(ci)) for t, n, ci in revs)))
    # (the owner, 3.12: the buy box, the real results, the Google reviews, then the rest as it was; v2/pk.js order)
    at = next(i for i, t in enumerate(o) if t.startswith('<section class="tp-hero'))
    for cls in ('pk-res', 'tp-rev'):
        j = next((i for i, t in enumerate(o) if t.startswith('<section class="tp-s %s"' % cls)), None)
        if j is None: continue
        t = o.pop(j)
        if j < at: at -= 1
        at += 1
        o.insert(at, t)
    o.append('<section class="tp-s tp-end"><div class="wrap"><div class="tp-end-c"><p class="tp-eye dk">Pachet · %s</p><h2>%s</h2><p>%s</p>'
             '<div class="tp-end-pr"><b>%s</b> <s>%s</s></div><p class="pk-left" data-pk-left hidden></p><button type="button" class="btn book gold tp-cta" data-pk-add>Aleg pachetul{{arrow}}</button></div></div></section>'
             % (e(AREA.get(k['area'], '')), e(k['name']), e('%s. %s.' % (sub, cities_w(k))), lei(k['price']), lei(k['full'])))
    o.append('</div><script src="/v2/shop.js" defer></script><script src="/v2/pk.js" defer></script>')
    out = '\n'.join(o) + '\n'
    if '—' in out or '–' in out: raise SystemExit(k['id'] + ': a long dash')
    return out

# the laser's packages have no page of their own (the owner, 3.12): their banners open the laser's page from the menu,
# /tratament-epilare (vercel.json sends /pachet-epilare and /pachet-epilare-ia there, the query kept)
NO_PAGE = ('scara-epilare', 'scara-epilare-ia')

if __name__ == '__main__':
    for k in PACKS:
        if k['id'] in NO_PAGE: continue
        open(os.path.join(SRC, slug(k) + '.html'), 'w', encoding='utf-8').write(page(k))
        print('wrote', 'v2/src/' + slug(k) + '.html', '·', lei(k['price']), '/', lei(k['full']), '·', len(results(k)), 'cazuri')
