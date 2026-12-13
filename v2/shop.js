/* ============================================================
   Centrul360, the Black Friday shop (the owner, 24-25.11). Every treatment of the price list, one session at -50%, paid online
   by card, until Sunday 29.11 23:59:59 in Romania (the same end for everyone). The look: Apple / glass / Tesla / Nike and
   Summitlane; the motion: „Tap. Don't cut. Carry.” (what opens grows from the button that opened it and goes back into it).
   The sums are always the server's (/api/shop); the payment is api/shop.js hold → c360-pay.js kind 'shop'.

   On a page:
     [data-bfs]          the first screen's slider: the middle card in front, its two neighbours smaller, round and round
     [data-bfo]          all the offers: two drop-downs (the category, the clinic); „Toate” mixed (a few of the most requested, two
                         rows of packages, the Holiday Cards, a few more treatments, the other packages, the rest), „Toate, pe categorii”
                         in order (the treatments, the packages by problem, the cards)
     [data-pp="<id>"]    a treatment's buy box (zone, sessions, price, „Rezervă oferta”) + [data-pp-hi], [data-pp-pairs]
     [data-shop-ids="a,b,c"]  a content page's own offers: the shop's cards for those products (data-city: only that clinic's)
     [data-tm]           the timer: days, hours, minutes, seconds in equal cells
     [data-cart]         any element: opens the cart (the header's bag has it)

   The API, stable (v2/pp.js and the header use it):
     C360Shop.add({ id, zone, qty }, originEl)  puts it in the cart (qty = sessions 1-10; zone = one of the product's zones,
                                               else its first) and opens „Adăugat în coș” growing from originEl
                                               → Promise<boolean> (false: unknown id, or no catalog)
     C360Shop.put(id, [{ id, zone, qty }], originEl)  a product page's zones, each with its own sessions (or its Full Face /
                                               Full Body): the procedure's card becomes exactly that → Promise<boolean>
     C360Shop.open(originEl)                    opens the cart sheet (growing from originEl when given) → Promise
     C360Shop.price(id, zone, qty)              → { amount, full, saved, unit, unitFull, pct, qty, zone, name } at this
                                               moment's prices, or null (no catalog yet, unknown id)
     C360Shop.extra([{ id, zone, qty }])        → the extra for more in the cart of that choice (3.12: 2 zones -10%, 3 -15%,
                                               4 or more -20%, never past half the list price): { n, pct, off, word, next }, or
                                               null (no catalog yet); what the cart and the server take off
     C360Shop.catalog()                         → Promise<{ terms, products } | null> (pictures from v2/art.json applied)
     C360Shop.count()                           → the lines in the cart
     C360Shop.cards()                           → the cards the cart shows (a procedure with all its zones is one card)
     C360Shop.lines()                           → [{ id, zone, qty }], what is in the cart now (a line per zone)
     document events: 'c360:cart' (detail { n, cards, amount }) when the cart changes; 'c360:shop' when the catalog is here.
   The cart keeps a line per zone (Liposonix Abdomen inferior and Liposonix Coapse interior are two lines: the server prices
   them, the order and the booking read them) and shows one card per procedure (the owner, 2.12: „procedura HIFU și mai jos
   toate zonele selectate”), its zones as a checklist, each ticked zone with its own sessions (the owner, 2.12: „2 ședințe de
   lipo abdomen și doar una de șolduri”). Every zone choice is that checklist, the same as the product pages: „Adăugat în
   coș”, the cart's card. The clinic is one choice everywhere: the offers' filter, ?oras=, the checkout; unknown,
   the checkout asks (nothing preselected); a clinic that does not do a line (EMS, Împachetare, the laser in Arad) offers to
   take it out or to switch.
   Card → treatment page: a View Transition where the browser has it (@view-transition in shop.css and in the shell's
   head). The treatment page names its hero picture `view-transition-name: pic-<product id>`; the
   tapped card's picture takes the same name just before leaving, so the photo carries over; back on the list, the same
   card takes it again (pagereveal). One name per page: the card never keeps it after the transition.
   Kept on this device only: her cart and her clinic (localStorage 'c360-shop3'; the header reads the count from it).
   ============================================================ */
(function () {
  'use strict';
  if (window.C360Shop) return;
  var KEY = 'c360-shop3';
  var BASE = /^\/v2\//.test(location.pathname) ? '/v2/' : '/';
  // the pay step with two ways (George, 4.12 ~13:10: „pune în față rezervarea cu plata la clinică și dă ceva în plus pentru plata
  // online”; api/_lib/pay-two.js): „Plătesc online acum →” with „🎁 + masaj facial CADOU”, and under it „Rezerv acum, plătesc la
  // clinică”, both at the offer price. On the /v2/ preview; on every page once the server says so (the catalog's terms.two,
  // read with the page: nothing more is asked of a live visitor)
  var TWO0 = BASE === '/v2/';
  var twoOn = function () { return TWO0 || !!(D && D.terms && D.terms.two); };
  // the gift for paying online, by what the cart's treatments cost (George, 4.12; the same steps as api/_lib/pay-two.js GIFTS, its
  // value the catalog's list price): the facial massage, BioLifting from 300 lei, Tratament intensiv antirid from 900 lei
  var GIFTS2 = [[900, 'antirid', 'Tratament intensiv antirid', 'Tratament antirid'], [300, 'biolifting', 'BioLifting, o zonă', 'BioLifting, o zonă'], [0, 'masaj-facial', 'Masaj facial clasic', 'masaj facial']];
  function giftOf(g) { var p = byId(g[1]); return { at: g[0], id: g[1], name: g[2], short: g[3], full: p && p.full ? p.full : 0 }; }
  function giftAt(sum) { for (var i = 0; i < GIFTS2.length; i++) if (sum >= GIFTS2[i][0]) return giftOf(GIFTS2[i]); return giftOf(GIFTS2[GIFTS2.length - 1]); }
  function giftNext(sum) { for (var i = GIFTS2.length - 1; i >= 0; i--) if (GIFTS2[i][0] > sum) return giftOf(GIFTS2[i]); return null; }
  // what the cart's treatments cost (the Card de Sărbători apart, the extra for more taken off), as the server counts it
  function tlSum(tl, x) { return tl.reduce(function (s, y) { return s + y.pr * y.qty; }, 0) - ((x && x.off) || 0); }
  // the gold tag on the pay button (George, 4.12 evening: „lung și pe un rând”): one long line, „🎁 CADOU LA PLATA ONLINE:” and the gift with its value
  var giftBadge = function (g) { return '🎁 CADOU LA PLATA ONLINE: ' + (g.id === 'masaj-facial' ? 'Masaj facial' : g.name) + (g.full ? ' · valoare ' + lei(g.full) : ''); };
  var giftWords = function (g) { return 'CADOU ' + g.name + (g.full ? ' (valoare ' + lei(g.full) + ')' : ''); };
  // the cart's line under the total: the gift reached now, and what brings the next one
  // (George 9.12: „la plata online primești extra 10% reducere din prețul deja redus, fără tratamente cadou… simplu de
  // înțeles și mult mai scurt”; api/_lib/pay-two.js EXTRA): the cart's line and the gold tag say the price paid online
  var EXTRA = 10;
  var lessX = function (a) { return Math.round(a * (100 - EXTRA) / 100); };
  var xBadge = function (a) { return ('EXTRA -' + EXTRA + '% ONLINE · ÎNCĂ ' + lei(a - lessX(a)) + ' ÎN MINUS').toUpperCase(); };
  function giftLine(t) {
    if (!twoOn() || !bfOn() || !t.tl.length) return '';
    var sum = tlSum(t.tl, t.x);
    return '<b>La plata online: încă -' + EXTRA + '%, plătești ' + lei(lessX(sum)) + '</b>';
  }
  var OFFERS = BASE + 'oferte';
  var END0 = '2026-12-23T21:59:59.000Z'; // the server's end (api/_lib/shop.js BF.end); the timer starts with it, the server's word replaces it
  var ADDR = { 'Timișoara': 'Str. Bucegi 7, Timișoara', Arad: 'Str. Ioan Alexandru 16-18, Arad' };
  var MAPS = { 'Timișoara': 'https://www.google.com/maps/search/?api=1&query=Centrul360%20Strada%20Bucegi%207%20Timisoara', Arad: 'https://www.google.com/maps/search/?api=1&query=Centrul360%20Strada%20Ioan%20Alexandru%2016-18%20Arad' };
  var WD = ['Du', 'Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ'];
  var WDL = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];
  var MO = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
  var MOS = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];
  var NEED = { corp: 'Corp', gusa: 'Gușă', fata: 'Față', epilare: 'Epilare' };
  // „Toate” is the mixed feed, „Toate, pe categorii” the same offers in order: the treatments, the packages by problem, the cards
  // (the owner, 2.12: „să fie puțin mai amestecat și dacă vor să le organizeze, să aibă acolo o secțiune de organizare”)
  var FILTERS = [['all', 'Toate'], ['categorii', 'Toate, pe categorii'], ['pachete', 'Pachete'], ['top', 'Cele mai cerute'], ['corp', 'Corp'], ['gusa', 'Gușă'], ['fata', 'Față'], ['epilare', 'Epilare']];
  var FILTER_T = { all: 'Toate ofertele', categorii: 'Toate, pe categorii', pachete: 'Pachete', top: 'Cele mai cerute', corp: 'Corp', gusa: 'Gușă și contur', fata: 'Față', epilare: 'Epilare laser' };
  var SORTS = [['rec', 'Recomandate'], ['asc', 'Preț crescător'], ['desc', 'Preț descrescător'], ['az', 'Nume, A la Z']];
  var svg = function (d, w) { return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 2) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>'; };
  var I = {
    bag: svg('<path d="M5.2 8.5h13.6l-.9 10.6a2 2 0 0 1-2 1.9H8.1a2 2 0 0 1-2-1.9z"/><path d="M8.8 10.5V7.2a3.2 3.2 0 0 1 6.4 0v3.3"/>', 1.6),
    check: svg('<path d="M20 6L9 17l-5-5"/>', 2.6),
    x: svg('<path d="M18 6L6 18M6 6l12 12"/>'),
    back: svg('<path d="M15 18l-6-6 6-6"/>'),
    arrow: '<svg class="ar" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
    chev: svg('<path d="M9 6l6 6-6 6"/>'),
    down: svg('<path d="M6 9l6 6 6-6"/>'),
    minus: svg('<path d="M6 12h12"/>', 2.2),
    plus: svg('<path d="M12 6v12M6 12h12"/>', 2.2),
    trash: svg('<path d="M5 7h14M10 11v6M14 11v6M6.5 7l.8 12a2 2 0 0 0 2 1.9h5.4a2 2 0 0 0 2-1.9l.8-12M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2"/>', 1.8),
    pin: svg('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>', 1.8),
    cal: svg('<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>', 1.8),
    star: svg('<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>', 1.8),
    spark: svg('<path d="M12 3v3M12 18v3M3 12h3M18 12h3M6.3 6.3l2.1 2.1M15.6 15.6l2.1 2.1M6.3 17.7l2.1-2.1M15.6 8.4l2.1-2.1"/>', 1.8),
    tag: svg('<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.3"/>', 1.8),
  };
  // why each pair helps (the owner: „să dea soluții complete”)
  var WHY = {
    'liposonix>ems': 'Grăsimea pleacă, mușchiul de sub ea se tonifiază', 'liposonix>radiofrecventa': 'Strânge pielea după ce scade grăsimea', 'liposonix>cavitatie': 'Lucrează și pe celelalte depozite',
    'cavitatie>ems': 'Mai puțină grăsime, mușchi mai definit', 'cavitatie>radiofrecventa': 'Pielea rămâne fermă', 'cavitatie>liposonix': 'Pentru grăsimea cea mai încăpățânată',
    'ems>liposonix': 'Scapi și de grăsimea de deasupra mușchiului', 'ems>cavitatie': 'Mai puțină grăsime, mușchi mai definit', 'ems>impachetare': 'Detox și drenaj după tonifiere',
    'radiofrecventa>liposonix': 'Și grăsimea care nu pleacă cu sportul', 'radiofrecventa>impachetare': 'Celulita, lucrată din două părți', 'radiofrecventa>hifu-corp': 'Lifting mai profund pe aceeași zonă',
    'hifu-corp>radiofrecventa': 'Fermitate și la suprafață', 'hifu-corp>ems': 'Și mușchiul tonifiat', 'hifu-corp>liposonix': 'Și grăsimea redusă',
    'impachetare>radiofrecventa': 'Fermitate după detox', 'impachetare>cavitatie': 'Și grăsimea localizată',
    'hifu>biolifting': 'Piele mai fermă pe aceeași zonă', 'hifu>masaj-facial': 'Relaxare pentru față și gât',
    'biolifting>hifu': 'Lifting mai profund', 'biolifting>masaj-facial': 'Relaxare pentru față și gât',
    'hifu-full-face>biolifting-full-face': 'Fermitate și la suprafață', 'hifu-full-face>restart': 'Ten luminos imediat',
    'biolifting-full-face>hifu-full-face': 'Lifting mai profund', 'biolifting-full-face>restart': 'Ten luminos imediat',
    'restart>masaj-facial': 'Relaxare și ten odihnit', 'restart>biolifting-full-face': 'Și fermitate', 'restart>hidratare': 'Și hidratare în profunzime',
    'masaj-facial>restart': 'Ten luminos imediat', 'masaj-facial>hidratare': 'Hidratare în profunzime',
    'hidratare>masaj-facial': 'Relaxare și ten odihnit', 'hidratare>restart': 'Ten luminos imediat',
    'antirid>biolifting-full-face': 'Colagen pentru riduri', 'antirid>hifu-full-face': 'Lifting fără operație',
    'redness>hidratare': 'Bariera pielii refăcută', 'redness>masaj-facial': 'Relaxare pentru ten sensibil',
    'sebum-off>microneedling': 'Și urmele de acnee', 'sebum-off>restart': 'Ten luminos imediat',
    'microneedling>hidratare': 'Hidratare după regenerare', 'microneedling>restart': 'Ten luminos imediat',
    'periocular>hidratare': 'Hidratare în profunzime', 'periocular>biolifting-full-face': 'Fermitate pe toată fața',
  };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var lei = function (n) { return Math.round(Number(n) || 0).toLocaleString('ro-RO') + ' lei'; };
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var fev = function (n) { try { if (window.C360P) window.C360P.ev(n); } catch (e) { /* the funnel never breaks the shop */ } };
  var px = function (name, data) { try { if (window.fbq && window.C360_CONSENT) window.fbq('track', name, data || {}); } catch (e) { /* no pixel */ } };
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var emit = function (name, detail) { try { document.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) { /* old browser */ } };

  var D = null, ART = {}, offset = 0;
  var S = { keep: {}, zkeep: {}, city: '', cart: [], zone: {}, n: {}, zopen: {}, step: 'cart', visit: 'first', date: '', time: '', days: null, hold: null, paid: null };
  // her clinic is hers to choose: a city kept before v2 was the old default (Timișoara), not her choice, so it is not trusted
  try { var kept = JSON.parse(localStorage.getItem(KEY) || 'null'); if (kept) { if (kept.v === 2 && (kept.city === 'Arad' || kept.city === 'Timișoara')) S.city = kept.city; if (Array.isArray(kept.cart)) S.cart = kept.cart.filter(function (l) { return l && l.id; }).slice(0, 40); } } catch (e) { /* private mode */ } // (packNorm keeps 12 lines of treatments, MAXL, and the card)
  var qs = new URLSearchParams(location.search);
  if (/^arad$/i.test(qs.get('oras') || '')) S.city = 'Arad'; else if (/^tim/i.test(qs.get('oras') || '')) S.city = 'Timișoara';
  // the cart as the server prices it and as its cards show it (once the catalog is here, when the cart is shown, before the hour and
  // the payment, after a procedure's lines are written), so every line has its row on its card and the total is the server's:
  //   a line on a zone its product has (api/_lib/shop.js zoneIn: the zone, else its family, else the first; none without zones);
  //   a procedure with its Full Face / Full Body line holds every zone: its zone lines go;
  //   one line per procedure and zone: two lines on one zone (a cart of before) are one, their sessions added up;
  //   every zone at the same sessions: the cheaper way, its Full Face / Full Body line or the zones one by one (allRows);
  //   N sessions of a treatment that are a package of the price list (<id>-x<N>): the package, at its own (lower) price, never the
  //   single session × N (25.11, the audit: 2 × Liposonix 640 when the 2-session package is 490);
  //   at most MAXL lines of treatments, as one order holds (the card apart)
  var packNorm = function () {
    if (typeof byId !== 'function' || !D) return false;
    var was = JSON.stringify(S.cart), P = {}, order = [];
    S.cart.forEach(function (l) {
      var p = l && byId(l.id);
      if (!p) return;
      if (p.card) { order.push({ card: l }); return; }
      var b = procOf(p), k = gk(b), whole = !p.bundle && !!altBase(noPack(p));
      var z = whole ? ALLZ : p.zones.length ? zoneIn(p.zones, l.zone || '') || p.zones[0] : '';
      var ses = p.bundle ? qOf(l.qty) : qOf(l.qty) * (p.pack || 1), g = P[k];
      if (!g) { g = P[k] = { b: b, at: {}, rows: [] }; order.push({ g: g }); }
      var r = g.at[z];
      if (r) { r.ses += ses; r.l = null; return; }
      r = g.at[z] = { l: l, p: p, z: z, ses: ses }; g.rows.push(r);
    });
    var out = [], tl = 0;
    order.forEach(function (o) {
      if (o.card) { out.push(o.card); return; }
      var b = o.g.b, all = o.g.at[ALLZ], oa = !b.bundle && allOpt(b), cz = oa ? covOf(b) : [];
      // (its Full Face / Full Body line holds the zones of its option: their own lines go; HIFU Gât and Decolteu stay, 2.12)
      var ex = function (r) { return r !== all && cz.indexOf(r.z) < 0; };
      var rows = all ? [all].concat(o.g.rows.filter(ex)) : o.g.rows;
      var ls = rows.map(function (r) {
        var zone = r.z === ALLZ ? '' : r.z;
        if (r.l) { r.l.zone = zone; r.l.qty = qOf(r.l.qty); return r.l; }
        return { id: b.bundle ? r.p.id : noPack(r.p).id, zone: zone, qty: qOf(r.ses) };
      });
      var cr = rows.filter(function (r) { return r !== all && !ex(r); });
      var n = !oa ? 0 : all ? all.ses : cz.length > 1 && cr.length === cz.length && cr.every(function (r) { return r.ses === cr[0].ses; }) ? cr[0].ses : 0;
      if (n) {
        var want = allRows(b, oa, qOf(n)), whole = want.length === 1 && want[0].id === oa.p.id;
        if (whole !== !!all) ls = want.concat(ls.filter(function (l, i) { return ex(rows[i]); }));
      }
      ls.forEach(function (l) {
        var k = l.qty > 1 && byId(l.id + '-x' + l.qty);
        if (k && k.pack === l.qty && k.base === l.id) { l.id = k.id; l.qty = 1; }
        if (tl < MAXL) { out.push(l); tl++; } else S.cap = 1; // (more than one order holds: the cart says so when it opens)
      });
    });
    S.cart = out;
    if (JSON.stringify(S.cart) === was) return false;
    save();
    return true;
  };
  var save = function () { try { localStorage.setItem(KEY, JSON.stringify({ v: 2, city: S.city, cart: S.cart })); } catch (e) { /* private mode */ } pulse(); };
  // the cart as Admin → Site sees it live (site-pulse.js C360P.cart, 4.12): the lines (product ids, zones, sessions), the total, the
  // step of the checkout open now ('' closed, c the cart, w the clinic and the hour, y the payment, d paid), her clinic, the hour
  // she picked. Never her name or phone. Sent by site-pulse.js only when it changes; nothing before the catalog is here (no total yet)
  var STG = { cart: 'c', when: 'w', pay: 'y', done: 'd' };
  function pulse() {
    try {
      if (!D) return;
      var t = totals(), st = sheetOn ? STG[S.step] || '' : '';
      var x = { ln: S.cart.slice(0, 14).map(function (l) { return [l.id, l.zone || '', l.qty || 1]; }), v: Math.round(t.amount || 0), st: st, ci: S.city || '',
        w: (st === 'w' || st === 'y') && S.date && S.time ? [S.date, S.time] : null };
      if (window.C360P && window.C360P.cart) window.C360P.cart(x); else window.C360Cart = x;
    } catch (e) { /* the live view never breaks the shop */ }
  }
  if (qs.get('oras')) save();
  // this visit only: the offers' order, the slider's card, where the list was (so back from a treatment lands where she was)
  var ss = { get: function (k) { try { return sessionStorage.getItem(k); } catch (e) { return null; } }, set: function (k, v) { try { sessionStorage.setItem(k, v); } catch (e) { /* private mode */ } } };

  // ---- the data
  // the Card de Sărbători in the cart (the owner, 25.11: „se bagă și el în coș ca restul, doar el are o pagină separată”): a line of
  // its own (card-490, card-990, card-9900), one card at a time, its price as it is (no -50%, outside the shop's gift tiers), never
  // a session; its numbers from /api/card-sarbatori (the credit, Black Friday's credit online, the VIP's price online)
  var CS = null, CSP = null, CARD_GET = { 490: 1000, 990: 2500, 9900: 30000 };
  function csLoad() {
    if (!CSP) CSP = fetch('/api/card-sarbatori', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (d) { if (d && d.tiers) CS = d; return CS; }, function () { CSP = null; return null; });
    return CSP;
  }
  var cardTier = function (id) { var m = /^card-(490|990|9900)$/.exec(String(id || '')); return m ? +m[1] : 0; };
  function cardGet(t) {
    var b = CS && CS.bf;
    if (b && b.on && Number(b.tier) === t && Date.now() + offset < Date.parse(b.until)) return Number(b.creditOnline) || CARD_GET[t];
    return Number(CS && CS.tiers && CS.tiers[t]) || CARD_GET[t];
  }
  // until when the card can be used (the card's server says it)
  function cardUntil() {
    var v = CS && CS.validUntil && new Date(CS.validUntil);
    try { if (v && !isNaN(v)) return 'Valabil până pe ' + new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', day: 'numeric', month: 'long', year: 'numeric' }).format(v); } catch (e) { /* old browser */ }
    return 'Pe tratamente, la Centrul360';
  }
  function cardProd(t) {
    var pay = t === 9900 && CS && CS.online && Number(CS.online[9900]) ? Number(CS.online[9900]) : t;
    return { id: 'card-' + t, card: t, name: t === 9900 ? 'Cardul VIP Transformarea 360' : 'Cardul de Sărbători ' + lei(t), need: 'card', zones: [], cities: ['Timișoara', 'Arad'], full: pay, price: pay, minutes: 0, pairs: [], get: cardGet(t) };
  }
  // (held: a package no longer offered, 30.11, still known for a cart that has it)
  var byId = function (id) { if (!D) return null; var ct = cardTier(id); if (ct) return cardProd(ct); var f = function (p) { return p.id === id; }; return D.products.filter(f)[0] || (D.packs || []).filter(f)[0] || (D.held || []).filter(f)[0]; };
  // the laser only in its packages (the owner, 2.12: „nu vreau să mai vindem ședințe singulare pe site… doar pachete”): its sessions
  // come as held (the packages name them), never into the cart (api/_lib/shop.js sold, the server refuses them too)
  // (and one Full Body session on its own, 490 lei, the owner 3.12; the stock of 30 is the packages' only)
  var EPI_ONE = { 'epilare-full-body': 1, 'epilare-full-body-x6': 1 };
  var sold = function (p) { return !!p && (!!p.card || p.need !== 'epilare' || !!EPI_ONE[p.id] || (!!p.ladder && !epiOut())); };
  // the laser's packages, a stock of 30 for both (the owner, 2.12: „doar 30 de pachete la prețurile astea”), the server's count
  var epiSt = function () { var s = D && D.terms && D.terms.epiStock; return s && s.max > 0 ? s : null; };
  var epiOut = function () { var s = epiSt(); return !!s && !(s.left > 0); };
  var epiLeftW = function () { var s = epiSt(); return s && s.left > 0 ? 'Mai sunt ' + s.left + ' din ' + s.max : ''; };
  // the price list's packages of a treatment (api/_lib/shop.js: <id>-x<N>, pack N), smallest first
  var packsOf = function (p) { return p ? (D.packs || []).filter(function (k) { return k.base === p.id; }).sort(function (a, b) { return a.pack - b.pack; }) : []; };
  // a package's price for one session
  var perSes = function (p) { return Math.round(p.price / (p.pack || p.ses || 1)); };
  // the problem packages that contain a treatment in the cart (api/_lib/shop.js BUNDLES)
  var bundlesOf = function (p) { return (D.packs || []).filter(function (k) { return k.bundle && k.for.indexOf(p.id) > -1; }); };
  // how many sessions bring the result (the owner, 25.11): [the least, said as, per zone]; HIFU: one is enough (no word)
  var REC = { liposonix: [2, '2', 1], cavitatie: [6, '6', 1], ems: [6, '6-8', 1], radiofrecventa: [6, '6-10', 1], biolifting: [4, '4', 1], 'biolifting-full-face': [4, '4', 0],
    restart: [3, '3-4', 0], hidratare: [3, '3-4', 0], 'sebum-off': [4, '4', 0], microneedling: [3, '3', 0], periocular: [3, '3', 0], antirid: [4, '4', 0], redness: [4, '4', 0], impachetare: [4, '4', 0] };
  var recOf = function (p) { var id = p.base || p.id, r = p.need === 'epilare' ? [6, '6-8', 1] : REC[id.replace(/-toate$/, '')]; return r ? r.concat([+String(r[1]).split('-').pop()]) : null; };
  var inCity = function (q) { var c = cityNow(); return !c || q.cities.indexOf(c) > -1; };
  // „Da, vreau rezultate optime” (the owner, 25.11: „să-mi mai bage doar unul în coș, 2 Liposonix Abdomen, e mai logic”): the
  // line goes up to the recommended sessions of the same treatment (a package line goes back to its sessions)
  function optPlan(x) {
    var r = recOf(x.p);
    if (!r || x.qty * (x.p.pack || 1) >= r[0]) return null;
    var base = x.p.pack ? byId(x.p.base) : x.p;
    return base ? { id: base.id, qty: r[0] } : null;
  }
  // on a procedure's card: every zone of it with fewer sessions goes up to the recommended ones, a zone with more keeps them (a
  // line's key: that line, as before)
  function optimal(key) {
    if (/^p:/.test(key)) {
      var g = gOf(key), r = g && recOf(g.all ? noPack(g.all.p) : g.bp);
      if (!r || g.min >= r[0]) return;
      if (gAllOn(g) || !g.bp.zones.length) { if (!gSes(key, Math.max(g.ses, r[0]))) { capSay(); return; } }
      else {
        var mine = g.zl.map(function (x) { return { id: noPack(x.p).id, zone: x.zone, qty: sesOf(x) }; }), up = mine.map(function (w) { return { id: w.id, zone: w.zone, qty: Math.max(w.qty, r[0]) }; });
        // (every zone ticked and now at the same sessions: Full Body; unticked, the zones come back as they were)
        var cz = covOf(g.bp), uc = up.filter(function (w) { return cz.indexOf(w.zone) > -1; });
        if (!PREV[key] && g.opt && cz.length > 1 && uc.length === cz.length && uc.every(function (w) { return w.qty === uc[0].qty; })) PREV[key] = mine.filter(function (w) { return cz.indexOf(w.zone) > -1; });
        if (!gPut(key, up)) { capSay(); return; }
        mine.forEach(function (w) { ZQ[key + '|' + w.zone] = Math.max(w.qty, r[0]); });
      }
      changed(true); repaintAll();
      if (sheetOn && S.step === 'cart') gSoft(key);
      return;
    }
    var l = lineByKey(key), p = l && byId(l.id);
    if (!p) return;
    var o = optPlan({ p: p, qty: l.qty || 1, zone: l.zone, key: key });
    if (!o) return;
    if (o.id === l.id) { setQty(key, o.qty, true); if (sheetOn && S.step === 'cart') paneCart(); return; }
    toPack(key, o.id, o.qty);
  }
  var zoneOf = function (p) { return p.zones.length ? (S.zone[p.id] && p.zones.indexOf(S.zone[p.id]) > -1 ? S.zone[p.id] : p.zones[0]) : ''; };
  // one session of a product on a zone, as the server prices it (api/_lib/shop.js zoneUnit): its zone's own price (zp: HIFU
  // Gușă and Contur 190 from 290, Gât 249 from 350, Decolteu 249 from 400; the owner, 2.12), else the product's
  var zpr = function (p, z) { var o = p && !p.pack && !p.bundle && z && p.zp && p.zp[z]; return o ? { a: o.price, f: o.full } : { a: p.price, f: p.full }; };
  var nameOf = function (p, zone) { return p.bundle ? p.name + (zone ? ', ' + zone : '') : p.pack && zone ? p.name.replace(' · ', ' ' + zone + ' · ') : p.name + (zone ? ' ' + zone : ''); };
  var keyOf = function (id, zone) { return id + '|' + (zone || ''); };
  var lineOf = function (id, zone) { return S.cart.filter(function (l) { return l.id === id && (l.zone || '') === (zone || ''); })[0]; };
  var lineByKey = function (k) { return S.cart.filter(function (l) { return keyOf(l.id, l.zone) === k; })[0]; };
  // „in the cart” is per procedure (any of its zones); a Full Face / Full Body card only when that option itself is in it
  var has = function (p) {
    if (!p || !D) return false;
    var q = noPack(p), k = gkeyOf(q), whole = !!altBase(q);
    return S.cart.some(function (l) { var x = byId(l.id); return x && !x.card && (whole ? noPack(x).id === q.id : gkeyOf(x) === k); });
  };
  var freeZone = function (p) { return p.zones.filter(function (z) { return !lineOf(p.id, z); })[0] || ''; };
  var onlyHtml = function (p, cls) { return p.cities.length === 1 ? '<span class="' + cls + '">Doar ' + esc(p.cities[0]) + '</span>' : ''; };
  // (pr, fu: one session of the line on its zone, its zone's own price where it has one: HIFU Gușă 190 from 290, 2.12)
  var lines = function () { return S.cart.map(function (l) { var p = byId(l.id), u = p && zpr(p, l.zone || ''); return p ? { p: p, zone: l.zone || '', qty: l.qty || 1, key: keyOf(l.id, l.zone), pr: u.a, fu: u.f } : null; }).filter(Boolean); };
  // the sessions she can pick (the owner: 1×, 3×, 6×, or 1×, 2×, 3× for HIFU, HIFU Full Face, HIFU corp and Liposonix)
  var sessOf = function (p) { return /^(hifu|hifu-full-face|hifu-corp|liposonix)$/.test(p.id) ? [1, 2, 3] : [1, 3, 6]; };
  var nOf = function (p) { var n = S.n[p.id]; return sessOf(p).indexOf(n) > -1 ? n : 1; };
  var urlOf = function (p) { return BASE + 'tratament-' + (p.need === 'epilare' ? 'epilare' : p.home || p.base || p.id); };
  // where a treatment's card takes her (the owner, 3.12: its „Programează” put a zone she never chose into the cart and she got
  // lost): its page, never the cart; the zone when the card names one (?zona=, v2/pp.js), the clinic when the page has one (?oras=)
  var slug = function (t) { return String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
  var QCITY = /^arad$/i.test(qs.get('oras') || '') ? 'Arad' : /^tim/i.test(qs.get('oras') || '') ? 'Timișoara' : '';
  var goOf = function (p, zone, city) { var q = []; if (zone) q.push('zona=' + slug(zone)); if (city || QCITY) q.push('oras=' + slug(city || QCITY)); return urlOf(p) + (q.length ? '?' + q.join('&') : ''); };
  var artOf = function (p) { return ART[p.id] || (p.base && ART[p.base]) || (p.home && ART[p.home]) || (p.need === 'epilare' && ART.epilare) || null; };
  // „Toate zonele”: a treatment with zones has a twin <id>-toate (one session on every zone, its own price)
  var ALLZ = '__toate', twinOf = function (p) { return p && !p.base ? byId(p.id + '-toate') : null; };
  var picOf = function (p) { var a = artOf(p); return (a && a.img) || p.photo; };
  // a whole photo on black (v2/art.json full, the owner 25.11): its focal point goes on every <img> that shows it
  var fullOf = function (p) { var a = artOf(p); return !!(a && a.img && a.full); };
  var posOf = function (p) { var a = artOf(p); return fullOf(p) && a.pos ? ' style="object-position:' + esc(String(a.pos).replace(/[^0-9% .a-z]/g, '')) + '"' : ''; };
  // where the picture is small, a smaller copy of it (v2/tools/pic-sizes.py: <id>-600.webp, <id>-300.webp, listed in art.json "w";
  // the pictures themselves are 966 wide): the 2-up tiles take the 600 one (the big one only on a screen that needs it), the
  // thumbnails the 300 one. A picture without copies stays as it is.
  var picW = function (p, w) { var a = artOf(p), u = picOf(p); return a && a.img && u === a.img && (a.w || []).indexOf(w) > -1 ? u.replace(/\.webp(\?|$)/, '-' + w + '.webp$1') : u; };
  // the offers' cards show the problem (the owner, 25.11: „la HIFU gușă o doamnă cu gușă, la abdomen la fel; la epilare lasă cum e”):
  // brand_asset/tratamente/problem/<id>.webp (900) and -450, the subject in the upper right, fading into black
  var PROB = { hifu: 1, biolifting: 1, 'hifu-corp': 1, liposonix: 1, cavitatie: 1, radiofrecventa: 1, ems: 1, impachetare: 1, restart: 1, hidratare: 1, antirid: 1, redness: 1, 'sebum-off': 1, 'masaj-facial': 1 };
  var tileImg = function (p) {
    if (PROB[p.id]) { var pb = '/brand_asset/tratamente/problem/' + p.id; return 'class="pb" src="' + pb + '-450.webp?v=4" srcset="' + pb + '-450.webp?v=4 450w, ' + pb + '.webp?v=4 900w" sizes="(max-width:640px) calc(40vw - 20px), 230px"'; } var s = picW(p, 600), u = picOf(p); return 'src="' + esc(s) + '"' + (s !== u ? ' srcset="' + esc(s) + ' 600w, ' + esc(u) + ' 966w" sizes="(max-width:640px) calc(50vw - 31px), 270px"' : ''); };
  var sesWord = function (n) { return n === 1 ? '1 ședință' : n + ' ședințe'; };
  var qOf = function (v) { return clamp(Math.floor(Number(v) || 1), 1, 10); };
  // the clinic: hers (the offers' filter, ?oras=, the checkout: one choice everywhere); with no choice, the one clinic her cart
  // can only be done in; else none, and the checkout asks
  function mustCity() {
    var must = '';
    lines().forEach(function (x) { if (x.p.cities.length === 1) must = x.p.cities[0]; });
    return must;
  }
  function cityNow() { return S.city || mustCity(); }
  // the lines her clinic does not do (EMS, Împachetare, the laser in Arad), and the clinic that does them all
  var clashOf = function () { return S.city ? lines().filter(function (x) { return x.p.cities.indexOf(S.city) < 0; }) : []; };
  var fixCity = function () { return ['Timișoara', 'Arad'].filter(function (c) { return c !== S.city && lines().every(function (x) { return x.p.cities.indexOf(c) > -1; }); })[0] || ''; };
  function setCity(c) {
    if (c !== 'Arad' && c !== 'Timișoara') c = '';
    if (c === S.city) return;
    S.city = c; save();
    // the offers' clinic filter follows (and the other way round, in the filter's own handler)
    var dd = $('[data-dd="city"]');
    if (dd && F.city !== c) { F.city = c; ddSet(dd, c); grid(false); }
  }
  // ---- more in the cart, a little less on each (the owner, 3.12: „să se mai adauge reduceri dacă adaugă mai multe chestii… nu cu
  // mult, dar să se vadă”): the server's rule (api/_lib/shop.js extraOf, its steps in /api/shop terms.extra), shown here, decided
  // there. Each zone of each treatment counts once (its sessions do not; a Full Body its zones, HIFU Full Face its four), 2 → -10%,
  // 3 → -15%, 4 or more → -20% off those lines, never past half a line's list price; the packages and the card apart
  // (10.12: no extra for more zones any more; the server's word wins, an empty list included)
  var XDEF = { steps: [], cap: 50 };
  var xRule = function () { var x = D && D.terms && D.terms.extra; return x && x.steps ? x : XDEF; };
  var roN = function (n, w) { return n + (n % 100 === 0 || n % 100 >= 20 ? ' de ' : ' ') + w; };
  function unitsOf(p, zone) {
    if (!p || p.card || p.bundle || p.need === 'epilare') return [];
    var b = p.pack ? byId(p.base) || p : p, root = RFULL[b.base || b.id] || b.base || b.id;
    return (b.allOf || b.covers || [zone || '']).map(function (z) { return root + '|' + z; });
  }
  // ls: [{ p, zone, qty, pr, fu }] (lines()) → { n: the zones counted, pct, off: lei, word: „2 zone”, next: { n, pct } }
  function extraOf(ls) {
    var R = xRule(), keys = {}, on = [], pct = 0, nx = null;
    ls.forEach(function (x) { var u = unitsOf(x.p, x.zone); if (!u.length) return; u.forEach(function (k) { keys[k] = 1; }); on.push(x); });
    var ks = Object.keys(keys), n = ks.length;
    R.steps.forEach(function (st) { if (n >= st[0]) pct = st[1]; else if (!nx) nx = st; });
    var raw = on.reduce(function (sum, x) {
      var price = x.pr * x.qty, list = x.p.pack ? (byId(x.p.base) || x.p).full * x.p.pack * x.qty : x.fu * x.qty;
      return sum + Math.max(0, Math.min(price * pct / 100, price - list * (100 - R.cap) / 100));
    }, 0);
    return { n: n, pct: pct, off: Math.floor(raw + 1e-6), word: roN(n, ks.every(function (k) { return !/\|$/.test(k); }) ? 'zone' : 'tratamente'), next: n && nx ? { n: nx[0], pct: nx[1] } : null };
  }
  // [{ id, zone, qty }] (a product page's choice) → its extra, as the cart would have it (N sessions that are a package: the package)
  function extraFor(items) {
    if (!D) return null;
    return extraOf((items || []).map(function (w) {
      var p = byId(w.id), q = qOf(w.qty), k = p && q > 1 && byId(p.id + '-x' + q);
      if (k && k.pack === q && k.base === p.id) { p = k; q = 1; }
      if (!p) return null;
      var u = zpr(p, w.zone || '');
      return { p: p, zone: w.zone || '', qty: q, pr: u.a, fu: u.f };
    }).filter(Boolean));
  }
  // what the cart says of it: „Reducere pentru 2 zone: -10%” (its sum beside it; „2 tratamente” when one has no zone), and the
  // next step, what counts („Adaugă încă o zonă sau un tratament și primești -15% la toate”, none from 4)
  var xLab = function (x) { return 'Reducere pentru ' + x.word + ': -' + x.pct + '%'; };
  var xNext = function (x) { return x && x.next ? 'Adaugă încă o zonă sau un tratament și primești -' + x.next.pct + '% la toate' : ''; };
  var xHave = function (x) { return x && x.off > 0 ? xLab(x) + ' (-' + lei(x.off).replace(' ', '\u00a0') + ')' : ''; };
  // the cart's sums; tl: the treatments (what has an hour), cards: the card (never a session); sub: the lines' sum, x: the extra,
  // amount: what she pays (the server's quote, the same rule)
  function totals() {
    var l = lines(), full = 0, sub = 0, n = 0, tl = [], cards = [];
    l.forEach(function (x) { full += x.fu * x.qty; sub += x.pr * x.qty; if (x.p.card) cards.push(x); else { tl.push(x); n += x.qty * (x.p.pack || x.p.ses || 1); } });
    var xt = extraOf(tl);
    return { lines: l, tl: tl, cards: cards, full: full, sub: sub, x: xt, amount: sub - xt.off, saved: full - sub + xt.off, n: n };
  }
  // the bottom bar's words: how many cards (a procedure with all its zones is one)
  var ftN = function (t) { var n = groups(t.tl).length; return t.tl.length ? 'Total, ' + (n === 1 ? '1 tratament' : n + ' tratamente') + (t.cards.length ? ' + cardul' : '') : 'Total'; };
  // the card and the treatments in one payment, once the server takes them together (api/_lib/shop.js CARD_MIX); until then
  // the treatments are paid first and the card right after them
  var mixOn = function () { return !!(D && D.cardMix); };
  function addCard(t, city) {
    t = Number(t); if (!CARD_GET[t]) return false;
    S.cart = S.cart.filter(function (l) { return !cardTier(l.id); });
    S.cart.push({ id: 'card-' + t, zone: '', qty: 1 });
    if (city === 'Arad' || city === 'Timișoara') setCity(city);
    fev('cart');
    var p = cardProd(t);
    px('AddToCart', { value: p.price, currency: 'RON', content_ids: [p.id], content_type: 'product', content_name: p.name });
    changed(true);
    // its numbers (Black Friday's credit, the VIP's price online): the line painted again once they are here
    csLoad().then(function () { headCart(); bar(); if (sheetOn && S.step === 'cart') paneCart(); });
    return true;
  }
  var pct = function () { return D ? D.terms.pct : 50; };
  // the discount a price really is, never rounded up (the owner, 2.12: some sessions have a price of their own, not -50%)
  var pctOf = function (full, price) { return full > 0 && price < full ? Math.floor((full - price) * 100 / full + 1e-6) : 0; };
  var bfOn = function () { return !!(D && D.terms && D.terms.bf); }; // Black Friday's words only while the server says it is on

  // ================= one card per procedure (the owner, 2.12: „în coș, când am selectat mai multe zone, să-mi apară procedura
  // HIFU și mai jos toate zonele selectate; să nu se creeze mai multe carduri cu HIFU”) =================
  // The cart stays a line per zone ({ id, zone, qty }: what the server prices, what the order, the booking and the admin read);
  // the screen groups the lines: a procedure is a treatment with its zones, its „all zones” option (Full Body, Full Face) and its
  // price list packages of N sessions (<id>-x<N>); a package and the Card de Sărbători are cards of their own. Every zone has
  // its own sessions, a stepper on its row (the owner, 2.12: „poate vreau 2 ședințe de lipo abdomen și doar una de șolduri”;
  // N sessions of a zone that are a price list package cost that package, here and on the server); its Full Face / Full Body
  // line has its own, for every zone at once; a treatment without zones has its sessions on its card.
  var MAXL = 12; // the lines one order holds (api/_lib/shop.js clean): the cart never holds more than the server prices (the card aside: it is paid as itself)
  var noPack = function (p) { return p && p.pack ? byId(p.base) || p : p; }; // N sessions of a treatment → the treatment
  var sesOf = function (x) { return (x.qty || 1) * (x.p.pack || 1); };       // a line's sessions
  function procOf(p) { if (!p || p.card) return null; if (p.bundle) return p; var q = noPack(p); return altBase(q) || q; }
  var gk = function (b) { return (b.bundle ? 'k:' : 'p:') + b.id; };
  var gkeyOf = function (p) { var b = procOf(p); return b ? gk(b) : ''; };
  // the „all zones” option of a treatment with zones: { p: Full Body / Full Face, label }
  function allOpt(bp) { var a = bp && !bp.bundle && bp.zones.length ? altsOf(bp)[0] : null, q = a && byId(a.id); return q ? { p: q, label: a.label } : null; }
  // what N sessions of a product cost, as the server prices them (a price list package when N sessions are one; else N × one
  // session on that zone, its zone's own price where it has one)
  function costOf(p, n, z) { var k = n > 1 && byId(p.id + '-x' + n); if (k && k.pack === n && k.base === p.id) return { a: k.price, f: k.full }; var u = zpr(p, z); return { a: u.a * n, f: u.f * n }; }
  // the zones its „all zones” option holds: Full Body every zone; HIFU Full Face gușa, conturul, pomeții, fruntea, ochii și gura (the owner,
  // 2.12: „HIFU Full Face nu include și gât sau decolteu, alea sunt separat”: Gât and Decolteu go on top of it, each with its own
  // sessions, at its own price)
  function covOf(bp) { var o = bp && !bp.bundle && allOpt(bp), c = o && o.p.covers; return !o ? [] : c && c.length ? bp.zones.filter(function (z) { return c.indexOf(z) > -1; }) : bp.zones.slice(); }
  // the zones it holds at n sessions, the cheaper way: its Full Face / Full Body line, else each of them at n (EMS × 6: three
  // 6-session packages cost 2.250, Full Body × 6 has no package of its own and costs 3.060; HIFU after Black Friday: Gușă,
  // Contur, Pomeți and Frunte one by one cost less than Full Face); never dearer than its zones. The zones it does not hold are not
  // in it: the caller keeps them
  function allRows(bp, o, n) {
    var cz = covOf(bp), sum = cz.reduce(function (s, z) { return s + costOf(bp, n, z).a; }, 0);
    return costOf(o.p, n).a <= sum ? [{ id: o.p.id, zone: '', qty: n }] : cz.map(function (z) { return { id: bp.id, zone: z, qty: n }; });
  }
  // the card holds every zone of its „all zones” option: its Full Face / Full Body line, or each of those zones at the same
  // sessions (the cheaper way above); the zones it does not hold (HIFU Gât, Decolteu) stay apart, with their own sessions
  var gAllOn = function (g) {
    if (!g || !g.opt) return false;
    if (g.all) return true;
    var cz = covOf(g.bp), rows = cz.map(function (z) { return g.zl.filter(function (x) { return x.zone === z; })[0]; });
    return cz.length > 1 && rows.every(Boolean) && rows.every(function (x) { return sesOf(x) === sesOf(rows[0]); });
  };
  // the sessions of its „all zones” part, while the card holds it
  var allSes = function (g) { return g.all ? sesOf(g.all) : g.cv && g.cv.length ? sesOf(g.cv[0]) : 1; };
  // a zone the product has (api/_lib/shop.js zoneIn): the zone, else one of its family (Abdomen → Abdomen inferior), else none
  var famOf = function (z) { return /^Abdomen /.test(z) ? 'Abdomen' : /^Coapse /.test(z) ? 'Coapse' : z; };
  var zoneIn = function (zones, z) { return zones.indexOf(z) > -1 ? z : zones.filter(function (x) { return famOf(x) === z || x === famOf(z) || famOf(x) === famOf(z); })[0] || ''; };
  // the cards: { key, bp (the procedure, the package, the card's product), lines, all (its Full Body / Full Face line), zl (its
  // zones' lines), amount, full, ses (the most sessions of a line; a package's: how many), min (the fewest), mixed (zones with
  // different sessions) }
  function gFill(g) {
    var o = g.card ? null : allOpt(g.bp);
    g.opt = o;
    g.all = o ? g.lines.filter(function (x) { return noPack(x.p) === o.p; })[0] || null : null;
    g.zl = g.lines.filter(function (x) { return x !== g.all; });
    // (cv: the lines on the zones its „all zones” option holds; ex: on the others, HIFU Gât and Decolteu, always apart)
    var cz = o ? covOf(g.bp) : [];
    g.ex = o ? g.zl.filter(function (x) { return cz.indexOf(x.zone) < 0; }) : [];
    g.cv = g.zl.filter(function (x) { return g.ex.indexOf(x) < 0; });
    g.amount = g.lines.reduce(function (s, x) { return s + x.pr * x.qty; }, 0);
    g.full = g.lines.reduce(function (s, x) { return s + x.fu * x.qty; }, 0);
    var ss = g.lines.map(function (x) { return g.pack || g.card ? x.qty || 1 : sesOf(x); });
    g.ses = ss.length ? Math.max.apply(null, ss) : 1;
    g.min = ss.length ? Math.min.apply(null, ss) : 1;
    g.mixed = ss.some(function (s) { return s !== ss[0]; });
    return g;
  }
  function groups(only) {
    var out = [], by = {};
    (only || lines()).forEach(function (x) {
      var b = procOf(x.p), k = b ? gk(b) : 'c:' + x.key, g = by[k];
      if (!g) { g = by[k] = { key: k, bp: b || x.p, lines: [], card: !b, pack: !!(b && b.bundle) }; out.push(g); }
      g.lines.push(x);
    });
    return out.map(gFill);
  }
  var gOf = function (k) { return groups().filter(function (g) { return g.key === k; })[0] || null; };
  var gNew = function (bp) { return gFill({ key: gk(bp), bp: bp, lines: [], card: false, pack: !!bp.bundle }); };
  // the cards before the catalog is here (the header's count at once): the same grouping, from the ids alone
  var RFULL = { 'hifu-full-face': 'hifu', 'biolifting-full-face': 'biolifting' };
  function cardsN() {
    if (D) return groups().length;
    var seen = {};
    S.cart.forEach(function (l) {
      var id = String(l.id || ''), b = id.replace(/-x\d+$/, '');
      seen[cardTier(id) ? 'c' + id : /^(pachet|scara)-/.test(id) ? 'k' + id : 'p' + (RFULL[b] || b.replace(/-toate$/, ''))] = 1;
    });
    return Object.keys(seen).length;
  }
  // a procedure's lines rewritten in one go, at its card's place; N sessions written as the treatment × N (packNorm makes them
  // the price list's package where there is one, as the server does). false: more lines than one order holds
  // the zones she had before the card held every zone (she ticked Full Body / Full Face, or the last zone, or gave every zone the
  // same sessions), each with its sessions: unticked, Full Body / Full Face gives them back as they were. Kept while every zone
  // stays ticked (a zone's sessions changed under Full Face is still that choice); a zone ticked or unticked ends it
  var PREV = {};
  function gPut(k, want) {
    var raw = S.cart.filter(function (l) { var p = byId(l.id); return p && !p.card && gkeyOf(p) === k; });
    var seen = {}, add = [];
    want.forEach(function (w) { var key = keyOf(w.id, w.zone); if (seen[key]) return; seen[key] = 1; add.push({ id: w.id, zone: w.zone || '', qty: qOf(w.qty) }); });
    if (S.cart.filter(function (l) { return !cardTier(l.id); }).length - raw.length + add.length > MAXL) return false;
    var at = raw.length ? S.cart.indexOf(raw[0]) : S.cart.length;
    S.cart = S.cart.filter(function (l) { return raw.indexOf(l) < 0; });
    Array.prototype.splice.apply(S.cart, [Math.min(at, S.cart.length), 0].concat(add));
    packNorm();
    // (a card left empty forgets its zones' sessions: a zone ticked on it again, or the procedure added again, starts at 1)
    if (!add.length) zqDrop(k);
    return true;
  }
  // a zone of a procedure ticked or not (z: a zone, or ALLZ for its „all zones” option), the same as on the product pages: the
  // „all zones” option ticks every zone (one line at its own price, or each zone where that is cheaper: allRows); a zone taken out
  // of it leaves the others; every zone ticked one by one at the same sessions becomes that option. ses: the sessions of what
  // comes in (a tile's, a product page's); else a zone she ticks has 1, or the sessions it had before she unticked it (ZQ); the
  // „all zones” option the most a zone of the card has; another package on a package's card, the card's. → true, 'same'
  // (nothing to change: Full Face already holds that zone), or 'full' (more than one order holds)
  var ZQ = {}; // a zone's sessions while its card is in the cart (unticked and ticked again, it comes back as it was)
  var zqDrop = function (k) { Object.keys(ZQ).forEach(function (q) { if (q.indexOf(k + '|') === 0) delete ZQ[q]; }); };
  function gSet(bp, z, on, ses) {
    var k = gk(bp), g = gOf(k) || gNew(bp), o = g.opt, n = ses || g.ses || 1, all = gAllOn(g), cz = covOf(bp);
    var row = function (zz, s) { return { id: bp.id, zone: zz, qty: s || n }; };
    var line = function (x) { return { id: g.pack ? x.p.id : noPack(x.p).id, zone: x.zone, qty: g.pack ? x.qty : sesOf(x) }; };
    var mine = g.zl.map(line);
    var hasZ = function (l, zz) { return l.some(function (w) { return w.zone === zz; }); };
    var inCv = function (w) { return cz.indexOf(w.zone) > -1; }, isEx = !!o && z !== ALLZ && cz.indexOf(z) < 0;
    var byZ = function (a, b) { return bp.zones.indexOf(a.zone) - bp.zones.indexOf(b.zone); };
    // (the zones its „all zones” option does not hold, HIFU Gât and Decolteu: as they are, whatever happens to it; head: its
    // „all zones” part as it is, its line or its zones at the same sessions)
    var exs = o ? mine.filter(function (w) { return !inCv(w); }) : [];
    var head = all ? (g.all ? [line(g.all)] : mine.filter(inCv)) : [];
    var want, prev = PREV[k], as = all ? allSes(g) : 0;
    if (z === ALLZ) {
      if (!o || (on ? all && (!ses || ses === as) : !all)) return 'same';
      if (on && all) want = allRows(bp, o, ses).concat(exs); // (its sessions changed: a product page's „Rezervă” with 2)
      else if (on) { var cv = mine.filter(inCv); PREV[k] = cv; want = allRows(bp, o, cv.length ? Math.max.apply(null, [ses || 1].concat(cv.map(function (w) { return w.qty; }))) : ses || 1).concat(exs); }
      else { delete PREV[k]; want = (prev || []).filter(inCv).concat(exs); }
    } else if (all && !isEx) {
      if (on) return 'same'; // the whole face or body already holds it
      delete PREV[k];
      ZQ[k + '|' + z] = as;
      want = cz.filter(function (zz) { return zz !== z; }).map(function (zz) { return row(zz, as); }).concat(exs);
    } else {
      // (a zone apart from its „all zones” part, or any zone while that is not ticked)
      var rest = all ? exs : mine;
      if (on) {
        if (!all) delete PREV[k];
        var r2 = hasZ(rest, z) ? rest.map(function (w) { return w.zone === z && ses ? row(z, ses) : w; }) : rest.concat([row(z, g.pack ? 0 : ses || ZQ[k + '|' + z] || 1)]);
        r2.sort(byZ);
        want = head.concat(r2);
        // (every zone of its „all zones” option ticked at the same sessions: that option, the cheaper way)
        var cr = r2.filter(inCv);
        if (!all && o && cz.length > 1 && cz.every(function (zz) { return hasZ(cr, zz); }) && cr.every(function (w) { return w.qty === cr[0].qty; })) {
          PREV[k] = rest.filter(inCv);
          want = allRows(bp, o, cr[0].qty).concat(r2.filter(function (w) { return !inCv(w); }));
        }
      } else {
        if (!all) delete PREV[k];
        if (!g.pack) rest.forEach(function (w) { if (w.zone === z) ZQ[k + '|' + z] = w.qty; });
        want = head.concat(rest.filter(function (w) { return w.zone !== z; }));
      }
    }
    if (!gPut(k, want)) { if (prev) PREV[k] = prev; else delete PREV[k]; return 'full'; }
    if (on && z !== ALLZ) S.zone[bp.id] = z;
    return true;
  }
  // the card's sessions, for all of it: a treatment without zones, a package's count, Full Face / Full Body (all its zones: the
  // cheaper way at n, allRows). Never on zones with sessions of their own (gZoneSes). false: more lines than one order holds
  function gSes(k, n) {
    var g = gOf(k);
    if (!g || g.card) return false;
    // (its Full Face / Full Body part at n, the zones it does not hold keep theirs)
    if (gAllOn(g)) return gPut(k, allRows(g.bp, g.opt, n).concat(g.ex.map(function (x) { return { id: noPack(x.p).id, zone: x.zone, qty: sesOf(x) }; })));
    return gPut(k, g.lines.map(function (x) { return { id: g.pack ? x.p.id : noPack(x.p).id, zone: x.zone, qty: n }; }));
  }
  // one zone's own sessions (the owner, 2.12: „poate vreau 2 ședințe de lipo abdomen și doar una de șolduri”): d more or fewer
  // (abs: exactly d), from 1 to 10; the other zones keep theirs. Its Full Face / Full Body row: every zone at once (gSes). Under
  // Full Face / Full Body a zone has no sessions of its own (its row says „inclus”, no stepper): Full Face is one count, and a
  // zone split from it one by one was dearer for fewer sessions (HIFU Full Face × 2, 1.020 lei; Gușă -1, 1.305). To give the
  // zones different counts she unticks it. Every zone at the same sessions again is Full Face / Full Body again (the cheaper
  // way: packNorm, as ticking the last zone). → true, 'same' (nothing to change), 'full' (more lines than one order holds)
  function gZoneSes(bp, z, d, abs) {
    var k = gk(bp), g = gOf(k);
    if (!g || g.pack || g.card || !bp.zones.length) return 'same';
    var all = gAllOn(g), cz = covOf(bp), isEx = !!g.opt && z !== ALLZ && cz.indexOf(z) < 0;
    if (z === ALLZ) {
      var as = allSes(g), na = abs ? qOf(d) : clamp(as + d, 1, 10);
      if (!all || na === as) return 'same';
      return gSes(k, na) ? true : 'full';
    }
    // (a zone under Full Face has no sessions of its own; HIFU Gât and Decolteu, apart from it, have theirs)
    if (all && !isEx) return 'same';
    var x = g.zl.filter(function (y) { return y.zone === z; })[0], cur = x ? sesOf(x) : 0;
    if (!cur) return 'same';
    var n = abs ? qOf(d) : clamp(cur + d, 1, 10);
    if (n === cur) return 'same';
    var line = function (y) { return { id: noPack(y.p).id, zone: y.zone, qty: sesOf(y) }; };
    var mine = g.zl.map(line);
    var want = (g.all ? [line(g.all)] : []).concat(mine.map(function (w) { return w.zone === z ? { id: w.id, zone: z, qty: n } : w; }));
    // (every zone of its „all zones” option at the same sessions now: Full Face / Full Body; unticked, it gives back the zones she
    // had before it, or else the zones as they were a tap ago)
    var prev = PREV[k], cr = want.filter(function (w) { return cz.indexOf(w.zone) > -1; });
    if (!prev && !all && g.opt && cz.length > 1 && cr.length === cz.length && cr.every(function (w) { return w.qty === n; })) PREV[k] = mine.filter(function (w) { return cz.indexOf(w.zone) > -1; });
    if (!gPut(k, want)) { if (prev) PREV[k] = prev; else delete PREV[k]; return 'full'; }
    ZQ[k + '|' + z] = n;
    return true;
  }
  var gDrop = function (k) { delete PREV[k]; gPut(k, []); };
  // a card's name (the offers' names: „HIFU facial”, „HIFU corporal”), its words for the summaries (the checkout, the payment)
  var gTitle = function (g) { return g.card || g.pack ? g.bp.name : cardName(g.bp); };
  // its words without the sessions („HIFU Gușă + Gât + Contur mandibular”, „EMS Full Body”): her first visit says them
  function gName(g) {
    if (g.card) return g.bp.name;
    var bp = g.bp, zs = g.zl.map(function (x) { return x.zone; }).filter(Boolean);
    if (g.pack) return bp.name + (zs.length ? ', ' + zs.join(', ') : '');
    // (the zones Full Face does not hold after it: „HIFU Full Face + Gât”)
    var ex = g.ex && g.ex.length ? ' + ' + g.ex.map(function (x) { return x.zone; }).join(' + ') : '';
    if (g.all) return noPack(g.all.p).name + ex;
    return bp.name + (gAllOn(g) ? ' ' + g.opt.label + ex : zs.length ? ' ' + zs.join(' + ') : '');
  }
  function gLabel(g) {
    if (g.card) return g.bp.name;
    if (g.pack) return gName(g) + (g.ses > 1 ? ' × ' + g.ses : '');
    // (its Full Face / Full Body part said once, the zones it does not hold after it, each with its sessions)
    var all = gAllOn(g), ps = all ? [{ w: g.opt.label, s: allSes(g) }].concat(g.ex.map(function (x) { return { w: x.zone, s: sesOf(x) }; })) : g.lines.map(function (x) { return { w: x.zone, s: sesOf(x) }; });
    if (ps.some(function (x) { return x.s !== ps[0].s; })) return g.bp.name + ' ' + ps.map(function (x) { return x.w + ', ' + sesWord(x.s); }).join(' + ');
    return gName(g) + (ps[0].s > 1 ? ', ' + sesWord(ps[0].s) + (ps.length > 1 ? ' pe zonă' : '') : '');
  }
  var gLabels = function (gs) { return gs.map(gLabel); };

  // a number that changes rolls in softly (only transform and opacity)
  function roll(el, text) {
    if (!el || el.textContent === text) return;
    el.textContent = text;
    if (!reduce && el.animate) el.animate([{ transform: 'translateY(35%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
  }

  // ================= the timer: equal cells, each with its unit under it =================
  function parts() {
    var end = Date.parse(D ? D.terms.end : END0), ms = end - (Date.now() + offset);
    if (ms <= 0) return null;
    var s = Math.floor(ms / 1000);
    return [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60];
  }
  var two = function (n) { return (n < 10 ? '0' : '') + n; };
  var UNITS = [['zi', 'zile'], ['oră', 'ore'], ['min', 'min'], ['sec', 'sec']];
  function tmHtml(v) {
    var p = parts() || [0, 0, 0, 0];
    return '<div class="tm' + (v ? ' ' + v : '') + '" data-tmx role="timer" aria-label="Timpul rămas până la final"><span class="tm-l">' + (v === 's' ? 'Reducerile de Crăciun se termină în' : 'Oferta se încheie în') + '</span><span class="tm-c">' +
      UNITS.map(function (u, i) { return '<i><b data-tmv="' + i + '">' + two(p[i]) + '</b><small data-tmu="' + i + '">' + (p[i] === 1 ? u[0] : u[1]) + '</small></i>'; }).join('') + '</span></div>';
  }
  var ended = false;
  function tick() {
    var p = parts();
    $$('[data-tm]').forEach(function (el) { if (!el.hasAttribute('data-tmx')) el.outerHTML = tmHtml(el.getAttribute('data-tm')); });
    $$('[data-tmv]').forEach(function (b) { var i = +b.getAttribute('data-tmv'), t = p ? two(p[i]) : '00'; if (b.textContent !== t) { b.textContent = t; if (!reduce) { b.classList.remove('tk'); void b.offsetWidth; b.classList.add('tk'); } } });
    $$('[data-tmu]').forEach(function (u) { var i = +u.getAttribute('data-tmu'); u.textContent = p && p[i] === 1 ? UNITS[i][0] : UNITS[i][1]; });
    // the time is up (the offer ended): no countdown stuck at 00
    $$('[data-tmx]').forEach(function (el) { var d = p ? '' : 'none'; if (el.style.display !== d) el.style.display = d; });
    if (D && D.terms.bf && !p && !ended) { ended = true; load(true); }
  }

  // ================= the card: the site's Black Friday card =================
  function sesHtml(p, light) {
    var n = nOf(p), list = sessOf(p);
    return '<div class="ses' + (light ? ' l' : '') + '" role="radiogroup" aria-label="Câte ședințe" style="--n:' + list.length + ';--i:' + Math.max(0, list.indexOf(n)) + '">' +
      list.map(function (k) { return '<button type="button" role="radio" data-n="' + k + '" aria-checked="' + (k === n) + '" aria-label="' + sesWord(k) + '">' + k + '×</button>'; }).join('') + '</div>';
  }
  // the card's call to action: a big arrow alone, to the treatment's page (the card grows into it, openCard)
  var GO_AR = '<svg class="ar" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16M14 5l7 7-7 7"/></svg>';
  var arrowGo = function (u) { return '<a class="btn book gold bfc-cta go" href="' + u + '" data-go aria-label="Vezi detalii">' + GO_AR + '</a>'; };
  // o.wait: the picture waits (data-src) until the card comes near the front of the slider; o.first: the slider's first picture
  function cardHtml(p, o) {
    o = o || {};
    var z = zoneOf(p), n = nOf(p), u = goOf(p, z, o.city), zp = zpr(p, z);
    return '<article class="slip has-pic bfc" data-p="' + esc(p.id) + '" data-href="' + u + '" data-w="1">' +
      '<span class="pic' + (fullOf(p) ? ' full' : '') + '" aria-hidden="true"><img ' + (o.wait ? 'data-src' : 'src') + '="' + esc(picOf(p)) + '" alt=""' + (o.first ? ' fetchpriority="high"' : ' decoding="async"') + posOf(p) + '></span>' +
      '<span class="pct">-' + pctOf(zp.f, zp.a) + '%</span>' + onlyHtml(p, 'bfc-c') +
      '<span class="k"><b>' + (bfOn() ? 'Reduceri de Crăciun' : 'Oferta online') + '</b> · ' + esc(NEED[p.need] || '') + '</span>' +
      '<h3><a href="' + u + '">' + esc(nameOf(p, z)) + '</a></h3>' +
      '<ul class="bfc-b">' + p.b.slice(0, 2).map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '</ul>' +
      sesHtml(p) +
      '<div class="pr"><b data-pr>' + lei(zp.a * n) + '</b><s data-full>' + lei(zp.f * n) + '</s></div>' +
      arrowGo(u) + '</article>';
  }
  // a card changes in place (the thumb slides, the price rolls; nothing is drawn again)
  function paintCard(card) {
    var p = byId(card.getAttribute('data-p'));
    if (!p) return;
    var n = nOf(p), list = sessOf(p), ses = $('.ses', card), zp = zpr(p, zoneOf(p));
    if (ses) { ses.style.setProperty('--i', Math.max(0, list.indexOf(n))); $$('[data-n]', ses).forEach(function (b) { b.setAttribute('aria-checked', String(+b.getAttribute('data-n') === n)); }); }
    // (an Oferte tile: the lowest zone, „de la”, 3.12)
    var tp = card.classList.contains('bft') ? tilePx(p) : { a: zp.a * n, f: zp.f * n };
    roll($('[data-pr]', card), tilePr(tp));
    var f = $('[data-full]', card); if (f) f.textContent = lei(tp.f);
    var a = $('h3 a', card); if (a) a.textContent = card.classList.contains('bft') ? cardName(p) : nameOf(p, zoneOf(p));
    // (a card that names a zone: its zone may have changed, and where it goes with it)
    if (!card.classList.contains('bft')) { var cb = card.closest('[data-city]'), u = goOf(p, zoneOf(p), cb && cb.getAttribute('data-city')); card.setAttribute('data-href', u); $$('h3 a, [data-go]', card).forEach(function (x) { x.setAttribute('href', u); }); }
  }
  function repaint(pid) { $$('.bfc[data-p="' + pid + '"]').forEach(paintCard); ppBuy(); }
  var repaintAll = function () { $$('.bfc[data-p]').forEach(paintCard); ppBuy(); };
  // a shop payment confirmed after she came back to the site (c360-pay.js resume; the tab that paid may be gone): the
  // treatments paid leave the cart, as onPaid does, so the same cart is not paid twice (29.11: one cart paid twice, 8
  // minutes apart, from one phone). The cards stay when they are paid on their own; paid inside the same payment (mixOn), the
  // cart empties whole, as onPaid does
  window.addEventListener('c360:paid', function (e) {
    var d = (e && e.detail) || {};
    if (d.kind !== 'shop' || S.payRun) return;
    var had = S.cart.length;
    S.cart = mixOn() ? [] : S.cart.filter(function (l) { return cardTier(l.id); });
    if (S.cart.length === had) return;
    S.hold = null; S.time = ''; S.days = null; daysKey = '';
    changed(); repaintAll();
  });
  // the rim's light runs only on the cards in sight
  var seen = window.IntersectionObserver ? new IntersectionObserver(function (es) { es.forEach(function (e) { if (!e.target.closest('.bfs-st')) e.target.classList.toggle('vis', e.isIntersecting); }); }, { rootMargin: '60px' }) : null;
  var watch = function (root) { if (seen) $$('.bfc', root).forEach(function (c) { seen.observe(c); }); };

  // ================= the slider: the middle card in front, its neighbours smaller; it follows the finger =================
  var SL = { el: null, cards: [], n: 0, pos: 0, step: 200, mid: -1, timer: 0, hold: 0, drag: null, dragged: 0, vis: true, over: false };
  function slider() {
    var box = $('[data-bfs]');
    if (!box || !D || box.hasAttribute('data-on')) return;
    var list = D.terms.show.map(byId).filter(Boolean);
    // her clinic known: only what it does (Arad: no EMS, no laser)
    var here = S.city ? list.filter(function (p) { return p.cities.indexOf(S.city) > -1; }) : list;
    if (here.length >= 3) list = here;
    if (!list.length) return;
    box.setAttribute('data-on', '');
    box.setAttribute('aria-roledescription', 'carusel');
    // only the card in front and its two neighbours show at first: the others' pictures load after the page (speed, 25.11)
    box.innerHTML = '<div class="bfs-st">' + list.map(function (p, k) { return cardHtml(p, { wait: Math.min(k, list.length - k) > 1, first: k === 0 }); }).join('') + '</div><div class="bfs-dots">' +
      list.map(function (p, k) { return '<button type="button" data-dot="' + k + '" aria-label="' + esc(p.name) + '"></button>'; }).join('') + '</div>';
    SL.el = box; SL.cards = $$('.bfs-st > .bfc', box); SL.n = SL.cards.length;
    // back on the page in this visit: the card she left in front is in front again
    var was = ss.get('c360-bfs'), at = list.map(function (p) { return p.id; }).indexOf(was);
    if (at > 0) SL.pos = at;
    measure(); layout(true);
    requestAnimationFrame(function () { box.classList.add('on'); });
    box.addEventListener('pointerdown', function (e) {
      if (e.button > 0) return;
      SL.drag = { x: e.clientX, y: e.clientY, pos: SL.pos, on: false, id: e.pointerId, lx: e.clientX, lt: e.timeStamp, v: 0 };
      pause();
    });
    box.addEventListener('pointermove', function (e) {
      var g = SL.drag;
      if (!g || g.id !== e.pointerId) return;
      var dx = e.clientX - g.x, dy = e.clientY - g.y;
      if (!g.on) {
        if (Math.abs(dx) < 7) return;
        if (Math.abs(dy) > Math.abs(dx)) { SL.drag = null; return; }
        g.on = true; box.classList.add('drag');
        try { box.setPointerCapture(e.pointerId); } catch (x) { /* fine */ }
      }
      var dt = e.timeStamp - g.lt;
      if (dt > 0) g.v = 0.6 * g.v + 0.4 * ((e.clientX - g.lx) / dt);
      g.lx = e.clientX; g.lt = e.timeStamp;
      SL.pos = g.pos - dx / SL.step;
      layout();
    });
    var up = function () {
      var g = SL.drag; SL.drag = null;
      if (!g || !g.on) return;
      box.classList.remove('drag');
      var to = Math.round(SL.pos);
      if (to === Math.round(g.pos) && Math.abs(g.v) > 0.35) to += g.v < 0 ? 1 : -1;
      SL.pos = to; SL.dragged = Date.now();
      layout(); pause();
    };
    box.addEventListener('pointerup', up);
    box.addEventListener('pointercancel', up);
    box.addEventListener('mouseenter', function () { SL.over = true; });
    box.addEventListener('mouseleave', function () { SL.over = false; });
    addEventListener('resize', function () { measure(); layout(true); });
    if (window.IntersectionObserver) new IntersectionObserver(function (es) { SL.vis = es[0].isIntersecting; }).observe(box);
    if (!reduce) SL.timer = setInterval(function () { if (document.hidden || !SL.vis || SL.over || SL.drag || sheetOn || pop || Date.now() < SL.hold) return; SL.pos += 1; layout(); }, 5200);
    afterLoad(function () { SL.cards.forEach(warm); });
  }
  // a waiting picture starts loading (it comes near the front, or the page has loaded)
  function warm(c) { var i = $('img[data-src]', c); if (i) { i.src = i.getAttribute('data-src'); i.removeAttribute('data-src'); } }
  function afterLoad(fn) { var go = function () { setTimeout(fn, 400); }; if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true }); }
  function measure() {
    var c = SL.cards[0];
    if (!c) return;
    var w = c.offsetWidth, W = innerWidth;
    SL.step = W >= 1024 ? w * 0.58 : W >= 641 ? w * 0.86 : w * 0.8;
    SL.k = W >= 1024 ? 0.1 : 0.14;
  }
  function pose(d) {
    var a = Math.abs(d), s = d < 0 ? -1 : 1;
    var x = s * (Math.min(a, 1) * SL.step + Math.max(a - 1, 0) * SL.step * 0.62);
    var sc = 1 - Math.min(a, 1) * SL.k - Math.max(a - 1, 0) * 0.08;
    var op = a <= 1 ? 1 - a * 0.42 : Math.max(0, 0.58 - (a - 1) * 0.58);
    return { t: 'translate3d(' + x.toFixed(1) + 'px,0,0) scale(' + sc.toFixed(4) + ')', o: op.toFixed(3), z: String(20 - Math.round(a * 4)) };
  }
  function layout(instant) {
    if (!SL.n) return;
    var mid = ((Math.round(SL.pos) % SL.n) + SL.n) % SL.n;
    SL.cards.forEach(function (c, k) {
      var d = k - SL.pos;
      d = ((d % SL.n) + SL.n) % SL.n;
      if (d > SL.n / 2) d -= SL.n;
      var P = pose(d);
      if (instant) c.style.transition = 'none';
      c.style.transform = P.t; c.style.opacity = P.o; c.style.zIndex = P.z;
      c.style.visibility = Math.abs(d) > 2.4 ? 'hidden' : '';
      if (Math.abs(d) < 2) warm(c);
      if (instant) { void c.offsetWidth; c.style.transition = ''; }
    });
    if (mid !== SL.mid) {
      SL.mid = mid;
      SL.cards.forEach(function (c, k) {
        var on = k === mid;
        c.classList.toggle('mid', on); c.classList.toggle('vis', on);
        c.setAttribute('aria-hidden', String(!on));
        $$('a, button', c).forEach(function (b) { if (on) b.removeAttribute('tabindex'); else b.setAttribute('tabindex', '-1'); });
      });
      $$('[data-dot]', SL.el).forEach(function (b, k) { b.setAttribute('aria-current', String(k === mid)); });
      ss.set('c360-bfs', SL.cards[mid].getAttribute('data-p'));
    }
  }
  var pause = function () { SL.hold = Date.now() + 9000; };
  function sliderTo(k) {
    var d = k - SL.pos; d = ((d % SL.n) + SL.n) % SL.n; if (d > SL.n / 2) d -= SL.n;
    SL.pos = Math.round(SL.pos + d); layout(); pause();
  }

  // ================= a content page's offers (Grăsime localizată, Celulită...): the shop's own cards, the same as everywhere =================
  function needGrids() {
    if (!D) return;
    $$('[data-shop-ids]').forEach(function (box) {
      if (box.hasAttribute('data-on')) return;
      var city = box.getAttribute('data-city') || '';
      var list = box.getAttribute('data-shop-ids').split(',').map(function (x) { return byId(x.trim()); })
        .filter(function (p) { return sold(p) && (!city || p.cities.indexOf(city) > -1); }).slice(0, 3);
      if (!list.length) return;
      box.setAttribute('data-on', '');
      box.innerHTML = '<div class="shop-ng">' + list.map(function (p) { return cardHtml(p, { city: city }); }).join('') + '</div>' +
        '<a class="shop-ng-all" href="' + OFFERS + '">Vezi toate ofertele' + I.arrow + '</a>';
      watch(box);
    });
  }

  // ================= all the offers: two drop-downs, the treatments' cards, the packages, the Holiday Cards =================
  var F = { k: 'all', sort: 'rec', city: '' };
  var NEED_ORDER = ['corp', 'gusa', 'fata', 'epilare'];
  // chosen inside their treatment („Full Face” on HIFU and BioLifting), not offered as cards of their own
  var OPT_ONLY = { 'hifu-full-face': 1, 'biolifting-full-face': 1 };
  // the most common problems (the owner, 25.11: „la alte oferte cele mai comune probleme, ca să avem add to cart mare”):
  // [the problem, in her words; the treatment that answers it; its zone]
  var COMMON = [['Gușă, bărbie dublă', 'hifu', 'Gușă'], ['Burtică', 'liposonix', 'Abdomen inferior'], ['Celulită', 'radiofrecventa', 'Coapse'], ['Riduri pe față', 'biolifting-full-face', ''],
    ['Ten obosit, fără strălucire', 'restart', ''], ['Brațe lăsate', 'hifu-corp', 'Brațe'], ['Roșeață, piele sensibilă', 'redness', '']];
  var CHEV_D = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  function offers() {
    var el = $('[data-bfo]');
    if (!el || !D) return;
    // nothing to sell under a filter (laser epilation: only its packages, 2.12): no such filter
    FILTERS = FILTERS.filter(function (f) { return f[0] !== 'epilare' || postersOf('epilare').length; });
    if (F.k === 'epilare' && !FILTERS.some(function (f) { return f[0] === 'epilare'; })) F.k = 'all';
    var h = (location.hash || '').slice(1);
    if (FILTERS.some(function (f) { return f[0] === h; })) F.k = h;
    // the clinic is hers (kept, or ?oras=); the order is kept for this visit (back from a treatment, it is as she left it)
    F.city = S.city;
    // two drop-downs and nothing else (the owner, 2.12: „toate, cele mai căutate, corp, gușă sau față, să le pui tot cu drop
    // down. Și să avem doar 2 drop-down-uri și e mult mai liberă toată pagina”): the category, the clinic; the order is ours
    F.sort = 'rec';
    // the page in three sections (the owner, 2.12): the treatments, the packages by problem, the Holiday Cards; under „Toate” mixed
    // (mixPaint): a few of the most requested, two rows of packages, the cards, a few more treatments, the other packages, the rest
    // (the owner, 2.12: „ca la scroll să fie puțin mai dopamine stimulant”). One line of plain links under the title carries her
    // to the packages and the cards (navPaint)
    el.innerHTML = '<div class="bfo-f two"><div class="bfo-tools">' +
      ddHtml('cat', 'Categoria', FILTERS, F.k, 'l') + ddHtml('city', 'Clinica', CITIES_F, F.city, 'r') +
      '</div></div>' +
      '<div class="bfo-head"><h2 data-fh></h2><p class="bfo-trust"><span class="st" aria-hidden="true">★★★★★</span><b>4,9</b> pe Google · 360+ recenzii</p></div>' +
      '<nav class="bfo-nav" data-nav aria-label="Pe această pagină" hidden></nav>' +
      '<section class="bfo-sec" data-sec="t" tabindex="-1" aria-label="Tratamente"><h3 class="bfo-sub" data-sec-h hidden>Tratamente</h3><div class="bfo-g tiles" data-grid></div></section>' +
      '<section class="bfo-sec bfo-pk" data-sec="p" data-pk tabindex="-1" aria-label="Pachete"></section>' +
      '<section class="bfo-sec bfo-cd" data-sec="c" data-cards tabindex="-1" aria-label="Carduri de Sărbători"></section>' +
      '<section class="bfo-sec" data-sec="t2" aria-label="Tratamente" hidden><h3 class="bfo-sub">Tratamente</h3><div class="bfo-g tiles" data-grid2></div></section>' +
      '<section class="bfo-sec bfo-pk" data-sec="p2" data-pk2 aria-label="Mai multe pachete" hidden></section>' +
      '<section class="bfo-sec" data-sec="t3" aria-label="Mai multe tratamente" hidden><h3 class="bfo-sub">Mai multe tratamente</h3><div class="bfo-g tiles" data-grid3></div></section>';
    csLoad().then(function () { cardPaint(false); });
    el.style.minHeight = '';
    grid(false);
    // back from a treatment (not from the browser's page cache): where she was in the list
    var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0], y = +ss.get('c360-bfo-y') || 0;
    if (nav && nav.type === 'back_forward' && y > 0) requestAnimationFrame(function () { scrollTo(0, y); });
  }
  addEventListener('pagehide', function () { if ($('[data-grid]')) ss.set('c360-bfo-y', String(Math.round(scrollY))); });
  function ddSet(dd, v) {
    var o = $$('[data-ddo]', dd).filter(function (x) { return x.getAttribute('data-ddo') === v; })[0];
    if (!o) return;
    $$('[data-ddo]', dd).forEach(function (x) { x.setAttribute('aria-selected', String(x === o)); });
    $('[data-ddv]', dd).textContent = $('span', o).textContent;
    $('.bfo-ddb', dd).setAttribute('aria-label', ({ sort: 'Sortează', cat: 'Categoria' }[dd.getAttribute('data-dd')] || 'Clinica') + ': ' + $('span', o).textContent);
  }
  var CITIES_F = [['', 'Ambele clinici'], ['Timișoara', 'Timișoara'], ['Arad', 'Arad']];
  function ddHtml(key, label, opts, val, side) {
    var cur = opts.filter(function (o) { return o[0] === val; })[0] || opts[0];
    return '<div class="bfo-dd ' + side + '" data-dd="' + key + '"><button type="button" class="bfo-ddb" aria-haspopup="listbox" aria-expanded="false" aria-label="' + label + ': ' + esc(cur[1]) + '">' +
      '<span data-ddv>' + esc(cur[1]) + '</span>' + CHEV_D + '</button><div class="bfo-ddm" role="listbox" aria-label="' + label + '">' +
      opts.map(function (o) { return '<button type="button" role="option" data-ddo="' + esc(o[0]) + '" aria-selected="' + (o[0] === cur[0]) + '">' + I.check + '<span>' + esc(o[1]) + '</span></button>'; }).join('') + '</div></div>';
  }
  function ddClose(except) { $$('.bfo-dd.open').forEach(function (d) { if (d === except) return; d.classList.remove('open'); $('.bfo-ddb', d).setAttribute('aria-expanded', 'false'); }); }
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t.closest) return;
    var b = t.closest('.bfo-ddb');
    if (b) { var d = b.closest('.bfo-dd'), on = !d.classList.contains('open'); ddClose(d); d.classList.toggle('open', on); b.setAttribute('aria-expanded', String(on)); return; }
    var o = t.closest('[data-ddo]');
    if (o) {
      var dd = o.closest('.bfo-dd'), key = dd.getAttribute('data-dd'), v = o.getAttribute('data-ddo');
      // the clinic picked here is the checkout's clinic too
      if (key === 'sort') { F.sort = v; ss.set('c360-bfo-sort', v); }
      else if (key === 'cat') { F.k = v; try { history.replaceState(null, '', '#' + v); } catch (x) { /* fine */ } }
      else { F.city = v; S.city = v; save(); }
      ddSet(dd, v);
      ddClose(); grid(true);
      // the bar stuck on top: the list from its start
      var bf0 = $('.bfo-f'); if (key === 'cat' && bf0 && bf0.getBoundingClientRect().top < 90) scrollTo({ top: $('[data-bfo]').getBoundingClientRect().top + scrollY - 90, behavior: reduce ? 'auto' : 'smooth' });
      return;
    }
    if (!t.closest('.bfo-dd')) ddClose();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') ddClose(); });
  function listFor(k) {
    var list;
    if (k === 'pachete') return [];
    if (k === 'top') list = D.terms.show.map(byId).filter(function (p) { return p && !OPT_ONLY[p.id]; });
    else list = D.products.filter(function (p) { return !p.allOf && !OPT_ONLY[p.id] && sold(p) && (k === 'all' || k === 'categorii' || p.need === k); });
    if (F.city) list = list.filter(function (p) { return p.cities.indexOf(F.city) > -1; });
    var rank = function (p) { var i = D.terms.show.indexOf(p.id); return i > -1 ? i : 100 + NEED_ORDER.indexOf(p.need) * 50 + D.products.indexOf(p) / 100; };
    var cmp = { rec: function (x, y) { return rank(x) - rank(y); }, asc: function (x, y) { return x.price - y.price; }, desc: function (x, y) { return y.price - x.price; },
      az: function (x, y) { return x.name.localeCompare(y.name, 'ro'); } }[F.sort] || null;
    return cmp && (k !== 'top' || F.sort !== 'rec') ? list.slice().sort(cmp) : list;
  }
  // a small product card for the grid: the picture, -50%, the name, the price, „Rezervă oferta”; a tap on it opens the treatment.
  // The first row's pictures load at once (the first one first), the others when they come near.
  // the card's name: the treatment, not a zone (the owner, 25.11: „doar procedura, zona o aleg ele”: HIFU facial, HIFU corporal…)
  var CARD = { hifu: 'HIFU facial', 'hifu-corp': 'HIFU corporal', liposonix: 'Liposonix', radiofrecventa: 'Red Sculpt', ems: 'EMS',
    cavitatie: '40K Slim', biolifting: 'BioLifting', 'epilare-full-body': 'Epilare laser Full Body', 'epilare-axile': 'Epilare laser axile',
    'epilare-inghinal-total': 'Epilare laser inghinal' };
  var cardName = function (p) { return CARD[p.id] || p.name; };
  // two reasons on every card, the result said plainly (the owner, 25.11: „două bullet points clare, directe: elimină grăsimea
  // localizată, strânge pielea lăsată, aspect de lifting; nu «fără ace»”)
  var WHY2 = {
    liposonix: ['Elimină grăsimea localizată', 'Contur mai suplu'],
    hifu: ['Strânge pielea lăsată', 'Aspect de lifting'],
    'hifu-corp': ['Strânge pielea lăsată', 'Piele mai fermă'],
    biolifting: ['Piele mai fermă', 'Mai puține riduri fine'],
    restart: ['Ten luminos imediat', 'Ten curat și odihnit'],
    radiofrecventa: ['Reduce celulita', 'Strânge pielea'],
    cavitatie: ['Reduce grăsimea localizată', 'Piele mai netedă'],
    ems: ['Tonifiază mușchii', 'Abdomen mai ferm'],
    impachetare: ['Reduce retenția de apă', 'Picioare ușoare'],
    hidratare: ['Hidratare în profunzime', 'Ten fin, catifelat'],
    antirid: ['Diminuează ridurile', 'Piele mai fermă'],
    redness: ['Calmează roșeața', 'Ten mai uniform'],
    'sebum-off': ['Curăță porii', 'Ten fără luciu'],
    'masaj-facial': ['Relaxare profundă', 'Ten odihnit, fără tensiune'],
    'epilare-full-body': ['Aparat certificat medical', 'Piele fină, fără ras'],
    'epilare-axile': ['Aparat certificat medical', 'Axile fine, fără ras'],
    'epilare-inghinal-total': ['Aparat certificat medical', 'Fără ras, fără iritații'],
  };
  var TICK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
  var why2Html = function (p) { var w = WHY2[p.id] || (p.b || []).slice(0, 2); return w.length ? '<ul class="bft-l">' + w.map(function (x) { return '<li>' + TICK + '<span>' + esc(x) + '</span></li>'; }).join('') + '</ul>' : ''; };
  // a tile's price (the owner, 3.12: zones with different prices show the lowest, „de la 145 lei”, crossed that same zone's list
  // price; the product page says each zone's own): { a, f, from }
  function tilePx(p) {
    var n = nOf(p), z = zoneOf(p), zp = zpr(p, z), lo = zp, diff = false;
    (p.zones || []).forEach(function (x) { var u = zpr(p, x); if (u.a !== zp.a) diff = true; if (u.a < lo.a) lo = u; });
    return diff ? { a: lo.a, f: lo.f, from: true } : { a: zp.a * n, f: zp.f * n, from: false };
  }
  var tilePr = function (t) { return (t.from ? 'de la ' : '') + lei(t.a); };
  function tileHtml(p, k) {
    var u = goOf(p, '', F.city), tp = tilePx(p);
    return '<article class="bfc bft" data-p="' + esc(p.id) + '" data-href="' + u + '" data-w="1">' +
      '<span class="pic" aria-hidden="true"><img ' + tileImg(p) + ' alt=""' + (k === 0 ? ' fetchpriority="high"' : k < 4 ? '' : ' loading="lazy"') + ' decoding="async"' + (PROB[p.id] ? '' : posOf(p)) + '></span>' +
      '<span class="pct">-' + pctOf(tp.f, tp.a) + '%</span>' + onlyHtml(p, 'bft-c') +
      '<div class="bft-b"><h3><a href="' + u + '">' + esc(cardName(p)) + '</a></h3>' + why2Html(p) +
      '<div class="pr"><b data-pr>' + tilePr(tp) + '</b><s data-full>' + lei(tp.f) + '</s></div>' +
      arrowGo(u) + '</div></article>';
  }
  function grid(anim) {
    var g = $('[data-grid]');
    if (!g) return;
    var mix = F.k === 'all', list = listFor(F.k);
    // the treatments first; under „Pachete” none (the packages, then the cards); under „Epilare” neither (the laser has only its
    // packages, 2.12), unless her clinic has none of them
    var only = F.k === 'pachete' || (F.k === 'epilare' && postersOf('epilare', F.city).length > 0);
    $('[data-fh]').textContent = FILTER_T[F.k];
    var ts = g.closest('[data-sec]'); if (ts) ts.hidden = only;
    var th = $('[data-sec-h]'); if (th) th.textContent = mix ? 'Cele mai cerute' : 'Tratamente';
    var cut = mix ? mixCut(g, list.length) : [list.length, list.length];
    // no count of the treatments (the owner, 25.11: „nu scrie câte sunt”)
    g.innerHTML = cut[0] ? list.slice(0, cut[0]).map(tileHtml).join('') : only ? '' : '<p class="bfo-none">Nu e niciun tratament aici' + (F.city ? ' în ' + esc(F.city) : '') + '.</p>';
    // the mixed feed's other treatments: a few more after the cards, the rest after the other packages (their pictures load when
    // they come near)
    var more = [[$('[data-grid2]'), list.slice(cut[0], cut[1])], [$('[data-grid3]'), list.slice(cut[1])]].filter(function (x) { return x[0]; });
    more.forEach(function (x) { x[0].innerHTML = x[1].map(function (p, k) { return tileHtml(p, k + 4); }).join(''); x[0].closest('[data-sec]').hidden = !x[1].length; });
    var gs = [g].concat(more.map(function (x) { return x[0]; }));
    if (anim && !reduce) gs.forEach(function (gg) { $$('.bfc', gg).forEach(function (c, k) { c.style.setProperty('--k', Math.min(k, 8)); c.classList.add('enter'); c.addEventListener('animationend', function () { c.classList.remove('enter'); }, { once: true }); }); });
    gs.forEach(watch); thumbAll();
    packPaint(anim); cardPaint(anim);
    // (once every block has its place: the ones under the first screen rise as she reaches them)
    gs.forEach(smooth);
  }
  // the mixed feed's cuts (the owner, 2.12: „câteva oferte cele mai cerute… după aia restul”): about 4 of the most requested, about 5
  // more after the cards, the rest at the end; each block fills its rows at the width it is drawn in (2 a row on a phone, 3 on a
  // tablet, 4 on a computer), so no row is left half empty; a new width with other rows draws it again
  var colsOf = function (g) { return (getComputedStyle(g).gridTemplateColumns || '').split(' ').length || 2; }, mixCols = 0;
  function mixCut(g, n) {
    var c = mixCols = colsOf(g), rows = function (x) { return c * Math.max(1, Math.round(x / c)); }, a = Math.min(n, rows(4));
    return [a, Math.min(n, a + rows(5))];
  }
  addEventListener('resize', function () { var g = D && F.k === 'all' && $('[data-grid]'); if (g && mixCols && colsOf(g) !== mixCols) grid(false); });
  // the scroll (the owner, 25.11: „uniform și scroll experience nice”): a picture fades in when it arrives (no pop), and the
  // cards under the first screen rise gently into view, once, a row at a time (the first screen shows at once)
  function smooth(g) {
    $$('.bft .pic img', g).forEach(function (im) {
      if (im.complete && im.naturalWidth) return;
      im.classList.add('ld');
      var done = function () { im.classList.toggle('ld', false); };
      im.addEventListener('load', done, { once: true }); im.addEventListener('error', done, { once: true });
    });
    if (reduce || !('IntersectionObserver' in window)) return;
    var cols = (getComputedStyle(g).gridTemplateColumns || '').split(' ').length || 2, vh = innerHeight;
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (!e.isIntersecting) return;
        var c = e.target; io.unobserve(c);
        c.classList.add('up');
        setTimeout(function () { c.classList.toggle('rise', false); c.classList.toggle('up', false); }, 1100);
      });
    }, { rootMargin: '0px 0px -6% 0px' });
    $$('.bft', g).forEach(function (c, k) {
      if (c.getBoundingClientRect().top < vh) return;
      c.style.setProperty('--c', k % cols); c.classList.add('rise'); io.observe(c);
    });
  }
  // the light segmented controls: the white thumb sits under the chosen part, and slides to the next one
  function thumb(seg, still) {
    if (!seg) return;
    var b = $('[aria-selected="true"], [aria-checked="true"]', seg), i = $('.sg-i', seg);
    if (!b || !i) return;
    if (still) seg.classList.add('still');
    i.style.width = b.offsetWidth + 'px';
    i.style.transform = 'translateX(' + b.offsetLeft + 'px)';
    if (still) { void i.offsetWidth; seg.classList.remove('still'); }
  }
  var thumbAll = function () { $$('.seg').forEach(function (s) { thumb(s, true); }); };
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(thumbAll);
  addEventListener('resize', thumbAll);

  // ================= a treatment's page: the buy box and what goes well with it =================
  function ppBuy() {
    var box = $('[data-pp]');
    if (!box || !D) return;
    var p = byId(box.getAttribute('data-pp'));
    if (!p) return;
    var z = zoneOf(p), n = nOf(p), mine = has(p), zp = zpr(p, z);
    box.innerHTML = (p.zones.length ? '<p class="pp-l">Zona</p><div class="seg d wr" role="radiogroup" aria-label="Zona">' + p.zones.map(function (x) { return '<button type="button" role="radio" data-ppz="' + esc(x) + '" aria-checked="' + (x === z) + '">' + esc(x) + '</button>'; }).join('') + '</div>' : '') +
      '<p class="pp-l">Ședințe</p>' + sesHtml(p) +
      '<div class="pp-pr"><b>' + lei(zp.a * n) + '</b><s>' + lei(zp.f * n) + '</s><span>' + (n > 1 ? lei(zp.a) + ' / ședință' : '') + '</span></div>' +
      '<p class="pp-save">Economisești ' + lei((zp.f - zp.a) * n) + '</p>' +
      '<button type="button" class="btn book gold pp-cta" data-ppadd>' + (mine ? I.check + ' În coș, finalizează' : 'Programează online' + I.arrow) + '</button>' +
      '<ul class="pp-trust"><li>Plată securizată cu cardul</li><li>Alegi ora după, confirmare pe WhatsApp</li><li>' + (p.cities.length === 1 ? 'Doar în ' + esc(p.cities[0]) : 'Timișoara și Arad') + '</li></ul>';
    var hi = $('[data-pp-hi]');
    if (hi && !hi.childElementCount) hi.innerHTML = p.b.slice(0, 2).map(function (b) { return '<li>' + esc(b) + '</li>'; }).join('') + '<li>' + p.minutes + ' min / ședință</li>';
    var pr = $('[data-pp-pairs]');
    if (pr) pr.innerHTML = p.pairs.map(byId).filter(Boolean).map(function (q) { return pairHtml(p, q, true); }).join('');
    ppSticky(p, n, mine);
  }
  // the treatment page's buy bar (phone): appears when the buy box is out of sight
  var ppBar = null;
  function ppSticky(p, n, mine) {
    if (!ppBar) {
      ppBar = document.createElement('div'); ppBar.className = 'pp-bar';
      document.body.appendChild(ppBar);
      var box = $('[data-pp]');
      if (window.IntersectionObserver && box) new IntersectionObserver(function (es) { es.forEach(function (e) { var on = !e.isIntersecting && e.boundingClientRect.top < 0; ppBar.classList.toggle('on', on); document.body.classList.toggle('pp-bar-on', on); }); }).observe(box);
    }
    var zp = zpr(p, zoneOf(p));
    ppBar.innerHTML = '<div><b>' + esc(nameOf(p, zoneOf(p))) + '</b><span><s>' + lei(zp.f * n) + '</s> ' + lei(zp.a * n) + '</span></div><button type="button" class="btn book gold" data-ppadd>' + (mine ? 'Finalizează' : 'Programează') + I.arrow + '</button>';
  }
  function pairHtml(from, q, dark) {
    var z = q.zones.indexOf(zoneOf(from)) > -1 ? zoneOf(from) : zoneOf(q), on = !!lineOf(q.id, z);
    return '<div class="pair' + (dark ? ' d' : '') + '" data-href="' + urlOf(q) + '"><span class="th"><img src="' + esc(picW(q, 300)) + '" alt="" decoding="async"' + posOf(q) + '></span>' +
      '<div><a href="' + urlOf(q) + '"><b>' + esc(nameOf(q, z)) + '</b></a><small>' + esc(WHY[from.id + '>' + q.id] || 'Se completează bine') + '</small><span class="pz"><s>' + lei(zpr(q, z).f) + '</s> <b>' + lei(zpr(q, z).a) + '</b></span></div>' +
      '<button type="button" class="sh-plus' + (on ? ' in' : '') + '" data-plus="' + esc(q.id) + '" data-pz="' + esc(z) + '" aria-label="' + (on ? 'În coș' : 'Adaugă') + '">' + (on ? I.check : I.plus) + '</button></div>';

  }

  // ================= the cart =================
  function changed(bump) {
    save(); headCart(bump); bar(bump);
    var t = totals(); emit('c360:cart', { n: S.cart.length, cards: cardsN(), amount: t.amount });
  }
  // into the cart: a treatment with zones goes onto its procedure's card (the zone ticked there; its Full Body / Full Face
  // ticks them all), with these sessions; the rest one line each. false: not known, or more than one order holds (said)
  function add(id, zone, qty) {
    var p = byId(id);
    if (!sold(p)) return false;
    var b = procOf(p), q = qOf(qty || 1), r = true;
    if (b && b.zones.length) r = gSet(b, altBase(noPack(p)) ? ALLZ : b.zones.indexOf(zone) > -1 ? zone : zoneOf(b), true, b.bundle ? q : q * (p.pack || 1));
    else if (b) r = gPut(gk(b), [{ id: b.id, zone: '', qty: b.bundle ? q : q * (p.pack || 1) }]) || 'full';
    if (r === 'full') { capSay(); return false; }
    if (r === 'same') return true; // (already in it: no second „AddToCart” for Meta)
    fev('cart');
    px('AddToCart', { value: zpr(p, zone).a * q, currency: 'RON', content_ids: [id], content_type: 'product', content_name: nameOf(p, zone) });
    changed(true); repaintAll();
    if (sheetOn && S.step === 'cart') paneCart();
    return true;
  }
  // „cel mult 12”: one order holds 12 lines (zones and treatments); said once, softly, where she is
  function capSay() {
    // (on the sheet, over its bottom bar: the cart drawn again does not take it away)
    var host = pop ? $('.sp-ft', pop.el) : sheetOn && sheet ? sheet : null;
    if (!host) { S.cap = 1; return; } // the cart says it when it opens
    var n = $('.sh-cap', host);
    if (!n) { n = document.createElement('p'); n.className = 'sh-cap'; n.setAttribute('role', 'status'); if (host === sheet) host.appendChild(n); else host.insertBefore(n, host.firstChild); }
    n.textContent = 'O comandă are cel mult ' + MAXL + ' zone și tratamente. Finalizează-o, apoi fă încă una.';
    clearTimeout(n._t); n._t = setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 7000);
  }
  function setQty(key, d, abs) {
    var l = lineByKey(key);
    if (!l) return;
    l.qty = abs ? qOf(d) : clamp((l.qty || 1) + d, 0, 10);
    if (!l.qty) S.cart = S.cart.filter(function (x) { return x !== l; });
    var p = byId(l.id); if (p && sessOf(p).indexOf(l.qty) > -1) S.n[l.id] = l.qty;
    changed(); repaint(l.id);
  }
  function headCart(bump) {
    var n = cardsN();
    $$('.hx-cart').forEach(function (b) {
      b.classList.toggle('has', n > 0);
      var i = $('i', b); if (i) i.textContent = n || '';
      b.setAttribute('aria-label', n ? 'Coșul tău, ' + n + (n === 1 ? ' tratament' : ' tratamente') : 'Coșul tău');
      if (bump && n && !reduce) { b.classList.remove('bump'); void b.offsetWidth; b.classList.add('bump'); }
    });
  }
  function bar(bump) {
    var b = $('.sh-bar');
    if (!b) {
      b = document.createElement('div');
      b.className = 'sh-bar';
      b.innerHTML = '<button type="button" data-cart><span class="ct">' + I.bag + '<i></i></span><span class="tx"><small></small><b></b></span><span class="cta">Finalizează' + I.arrow + '</span></button>';
      document.body.appendChild(b);
    }
    var t = totals(), gs = groups();
    // with something in the cart it stays, also on the content pages (above their consultation dock: shop.css); a treatment
    // page's own buy bar takes its place on the phone (pp.css)
    b.classList.toggle('on', t.lines.length > 0 && !sheetOn && !pop);
    $('.ct i', b).textContent = gs.length;
    $('.tx small', b).textContent = gs.length === 1 ? gLabel(gs[0]) : gs.length + ' tratamente';
    $('.tx b', b).innerHTML = lei(t.amount) + (t.saved > 0 ? '<s>' + lei(t.full) + '</s>' : '');
    if (bump && !reduce) { b.classList.remove('sh-bump'); void b.offsetWidth; b.classList.add('sh-bump'); }
  }

  // ================= motion: a surface grows from the button that opened it, and goes back into it =================
  function rectOf(el) {
    if (!el || !el.isConnected) return null;
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return null;
    return r;
  }
  function fromBg(el) {
    try { var cs = getComputedStyle(el); if (cs.backgroundImage && cs.backgroundImage !== 'none') return cs.backgroundImage; if (!/rgba\(.*,\s*0\)$|transparent/.test(cs.backgroundColor)) return cs.backgroundColor; } catch (e) { /* none */ }
    return '#fff';
  }
  function morphAt(box, r) {
    var q = box.getBoundingClientRect();
    var w = Math.min(r.width, q.width), h = Math.min(r.height, q.height);
    var ox = r.left + (r.width - w) / 2, oy = r.top + (r.height - h) / 2;
    var cx = clamp(ox - q.left, 0, q.width - w), cy = clamp(oy - q.top, 0, q.height - h);
    var f = function (v) { return v.toFixed(1) + 'px'; };
    return { t: 'translate(' + f(ox - q.left - cx) + ',' + f(oy - q.top - cy) + ')', c: 'inset(' + f(cy) + ' ' + f(q.width - cx - w) + ' ' + f(q.height - cy - h) + ' ' + f(cx) + ' round ' + f(Math.min(w, h) / 2) + ')' };
  }
  var setClip = function (el, v) { el.style.clipPath = v; el.style.webkitClipPath = v; };
  function growIn(box, origin, rad) {
    var r = reduce ? null : rectOf(origin);
    clearTimeout(box._t);
    box.classList.remove('closing', 'slide', 'in');
    if (!r) { box.classList.add('slide', 'on'); void box.offsetWidth; box.classList.add('in'); return; }
    box.style.setProperty('--from', fromBg(origin));
    box.style.transition = 'none';
    box.style.transform = 'none'; setClip(box, 'none');
    box.classList.add('on', 'from');
    var m = morphAt(box, r);
    box.style.transform = m.t; setClip(box, m.c);
    void box.offsetWidth;
    box.style.transition = '';
    box.style.transform = 'translate(0px,0px)'; setClip(box, 'inset(0px 0px 0px 0px round ' + rad + ')');
    requestAnimationFrame(function () { box.classList.remove('from'); });
    box._t = setTimeout(function () { box.style.transition = 'none'; box.style.transform = ''; setClip(box, ''); void box.offsetWidth; box.style.transition = ''; }, 760);
  }
  function growOut(box, origin, rad, done) {
    var r = reduce ? null : rectOf(origin);
    clearTimeout(box._t);
    var end = function () { box.classList.remove('on', 'closing', 'from', 'slide', 'in'); box.style.transition = 'none'; box.style.transform = ''; setClip(box, ''); void box.offsetWidth; box.style.transition = ''; if (done) done(); };
    if (!r) {
      if (!box.classList.contains('slide')) { box.style.transition = 'none'; box.classList.add('slide', 'in'); void box.offsetWidth; box.style.transition = ''; }
      box.classList.remove('in');
      box._t = setTimeout(end, reduce ? 0 : 560);
      return;
    }
    box.style.setProperty('--from', fromBg(origin));
    box.classList.remove('slide', 'in');
    box.style.transition = 'none';
    box.style.transform = 'none'; setClip(box, 'inset(0px 0px 0px 0px round ' + rad + ')');
    var m = morphAt(box, r);
    void box.offsetWidth;
    box.style.transition = '';
    box.classList.add('closing');
    box.style.transform = m.t; setClip(box, m.c);
    box._t = setTimeout(end, 640);
  }

  // ================= „Adăugat în coș”: the zones as a checklist, the sessions, the total, then finish or add more =================
  var pop = null, veil = null;
  function needVeil() {
    if (!veil) {
      veil = document.createElement('div'); veil.className = 'sh-veil';
      document.body.appendChild(veil);
      veil.addEventListener('click', function () { if (pop) closePop(); else closeSheet(); });
    }
    return veil;
  }
  // the other ways to take a treatment with zones (the owner, 25.11): „Full Body” (its twin <id>-toate) and, on the face, „Full
  // Face” (HIFU Full Face, BioLifting Full Face); the last row of its zones' checklist, not cards of their own
  var FULLF = { hifu: 'hifu-full-face', biolifting: 'biolifting-full-face' };
  function altsOf(bp) {
    var l = [], tw = twinOf(bp), f = FULLF[bp.id] && byId(FULLF[bp.id]);
    if (tw) l.push({ id: tw.id, label: 'Full Body' });
    if (f) l.push({ id: f.id, label: 'Full Face' });
    return l;
  }
  // the treatment with zones behind „Full Body” or „Full Face” (null for any other)
  function altBase(p) {
    if (!p) return null;
    if (p.allOf) return byId(p.base);
    for (var k in FULLF) if (FULLF[k] === p.id) return byId(k);
    return null;
  }
  // ---- the zones' checklist (the product pages' rows, v2/pp.css .tp-ck, on the light sheets): a big row for each zone (its box,
  // its name, its price), the „all zones” option first, right under „Alege zonele”, set apart, with what it covers (the owner,
  // 2.12: „nu am văzut full face”; last, it was under the fold on a phone). In the popover every row shows; on the cart's card
  // the ticked ones, the others one tap away („Adaugă o zonă”). A ticked row has its own sessions under its name („Ședințe” and
  // its stepper), its price follows them (what it costs in the cart); a row not ticked: what that zone costs with the sessions it
  // would come with (1, or the ones it had a moment ago on this card, said under its name). q: a row's sessions on its stepper
  // (0: none)
  function ckState(bp, g, n) {
    var o = bp.bundle ? null : allOpt(bp), allOn = gAllOn(g), out = {}, k = gk(bp), has1 = !!(g && g.lines.length), cz = o ? covOf(bp) : [];
    // (an empty card: a treatment's Full Face / Full Body comes with one session, as its tick puts it in; a package's next zone
    // with the popover's count)
    n = has1 ? g.ses : bp.bundle ? n || 1 : 1;
    // (on the cart's card a row she unticked stays, unticked, until the cart closes: a second tap brings it back)
    var kept = function (z) { return !!S.zkeep[k + '|' + z]; };
    bp.zones.forEach(function (z) {
      // (under its Full Face / Full Body line a zone it holds costs nothing more: „inclus”, no sessions of its own, Full Face has
      // them; a zone it does not hold, HIFU Gât and Decolteu, keeps its row, its price and its sessions; on a package another zone
      // is another package: „+990 lei”, no sessions of its own)
      var inc = allOn && cz.indexOf(z) > -1;
      var x = g && g.zl.filter(function (y) { return y.zone === z; })[0], zq = !x && !inc && !bp.bundle ? ZQ[k + '|' + z] || 1 : 0;
      out[z] = { label: z, on: inc || !!x, q: bp.bundle || inc ? 0 : x ? sesOf(x) : 0,
        pr: inc ? 'inclus' : x ? lei(x.pr * x.qty) : bp.bundle ? (has1 ? '+' : '') + lei(costOf(bp, n).a) : lei(costOf(bp, zq, z).a),
        sub: bp.bundle && x && g.mixed ? sesWord(x.qty) : zq > 1 ? sesWord(zq) : '', hid: inc || (!x && !kept(z)) };
    });
    if (o) {
      // its price: what its part of the card costs with it, else its zones at the most sessions one of them has, the cheaper way
      // (allRows; what a tick on it puts in the cart, said under it: „câte 2 ședințe”)
      var cv = g ? g.cv : [], nA = cv.length ? Math.max.apply(null, cv.map(sesOf)) : 1;
      var ap = allOn ? (g.all ? g.all.pr * g.all.qty : cv.reduce(function (s, x) { return s + x.pr * x.qty; }, 0)) : Math.min(costOf(o.p, nA).a, cz.reduce(function (s, z) { return s + costOf(bp, nA, z).a; }, 0));
      var sum = cv.reduce(function (s, x) { return s + x.pr * x.qty; }, 0);
      var deal = !allOn && cv.length > 1 && sum >= ap;
      // (on the cart's card it shows once it is ticked, or cheaper than the zones ticked: „Mai avantajos acum”)
      out[ALLZ] = { label: o.label, all: true, on: allOn, q: allOn ? allSes(g) : 0, pr: lei(ap),
        sub: covSub(bp, o) + (!allOn && nA > 1 ? ', câte ' + sesWord(nA) : ''), hid: !allOn && !deal && !kept(ALLZ), deal: deal };
    }
    return out;
  }
  // what Full Face / Full Body holds, under its name: „toată fața: gușa, conturul, pomeții, fruntea, ochii și gura” (HIFU, the owner 2.12),
  // „toată fața, toate cele 5 zone”, „toate cele 7 zone”
  function covSub(bp, o) { return o.p.covers && o.p.coverText ? 'toată fața: ' + o.p.coverText : (o.label === 'Full Face' ? 'toată fața, ' : '') + 'toate cele ' + covOf(bp).length + ' zone'; }
  // the rows: its „all zones” option first, then the zones it holds, then the others (HIFU: Gât and Decolteu last, apart)
  var ckKeys = function (bp, st) { if (!st[ALLZ]) return bp.zones.slice(); var cz = covOf(bp); return [ALLZ].concat(cz, bp.zones.filter(function (z) { return cz.indexOf(z) < 0; })); };
  // a row's own sessions, under its name inside its frame: they unfold when the row is ticked and fold away when it is not
  // (the minus stops at 1: the box takes the zone out)
  function zsHtml(k, z, s) {
    var q = s.q || 1, nm = esc(s.label);
    return '<div class="zs' + (s.q ? '' : ' off') + '"><div><div class="zs-in"><span class="zs-l">Ședințe</span><div class="sh-step" role="group" aria-label="Ședințe, ' + nm + '">' +
      '<button type="button" data-zq="-1" data-zcg="' + esc(k) + '" data-zz="' + esc(z) + '" aria-label="O ședință mai puțin, ' + nm + '"' + (q <= 1 ? ' disabled' : '') + '>' + I.minus + '</button>' +
      '<output aria-live="polite">' + q + '</output><button type="button" data-zq="1" data-zcg="' + esc(k) + '" data-zz="' + esc(z) + '" aria-label="Încă o ședință, ' + nm + '"' + (q >= 10 ? ' disabled' : '') + '>' + I.plus + '</button></div></div></div></div>';
  }
  function zsPaint(zs, q) {
    zs.classList.toggle('off', !q);
    if (!q) return; // (folding away, it keeps its last number)
    roll($('output', zs), String(q));
    var m = $('[data-zq="-1"]', zs), p = $('[data-zq="1"]', zs);
    if (m) m.disabled = q <= 1;
    if (p) p.disabled = q >= 10;
  }
  function ckHtml(bp, g, where, n) {
    var st = ckState(bp, g, n), cart = where === 'cart', k = gk(bp);
    return '<div class="sh-ck" role="group" aria-label="Zonele">' + ckKeys(bp, st).map(function (z) {
      var s = st[z];
      return '<div class="ckw' + (s.all ? ' wall' : '') + (cart && s.hid ? ' hid' : '') + '"><div><div class="ckr' + (s.on ? ' on' : '') + (s.all ? ' all' + (s.deal ? ' deal' : '') : '') + '">' +
        '<button type="button" class="ckb" role="checkbox" aria-checked="' + s.on + '" data-zc="' + esc(z) + '" data-zcg="' + esc(k) + '"><i class="bx" aria-hidden="true"></i><span class="zl">' + esc(s.label) + '<small>' + esc(s.sub) + '</small></span><span class="zp">' + s.pr + '</span></button>' +
        (bp.bundle ? '' : zsHtml(k, z, s)) + '</div></div></div>';
    }).join('') + '</div>';
  }
  // the same rows painted again in place (the box fills, a row's sessions unfold, its price rolls, a row folds away on the
  // card): nothing is drawn anew
  function ckPaint(box, bp, g, where, n) {
    var st = ckState(bp, g, n);
    $$('[data-zc]', box).forEach(function (b) {
      var s = st[b.getAttribute('data-zc')];
      if (!s) return;
      var r = b.parentNode;
      if (b.getAttribute('aria-checked') !== String(s.on)) b.setAttribute('aria-checked', String(s.on));
      r.classList.toggle('on', s.on);
      var zp = $('.zp', b), sm = $('.zl small', b);
      if (zp && zp.textContent !== s.pr) roll(zp, s.pr);
      if (sm && sm.textContent !== s.sub) sm.textContent = s.sub;
      if (s.all) r.classList.toggle('deal', !!s.deal);
      var zs = $('.zs', r); if (zs) zsPaint(zs, s.q);
      r.parentNode.parentNode.classList.toggle('hid', where === 'cart' && s.hid);
    });
    return st;
  }
  // the sessions' words on a card with one count (a treatment without zones; a package: how many)
  var sesLab = function (g, bp) { return (bp || g.bp).bundle ? 'Pachete' : 'Ședințe'; };
  // what a card costs with its own extra for more zones (3.12), as its product page says it: „Adăugat în coș” (the cart's total has
  // the whole cart's, its own row)
  var gPay = function (g) { return g.amount - extraOf(g.lines).off; };
  // what the total covers, in a word: „2 zone, 3 ședințe în total”, „Full Face”, „un pachet”; the extra when there is one
  function totSub(g, bp) {
    var x = g && g.lines.length ? extraOf(g.lines) : null;
    if (x && x.off > 0) return totSub0(g, bp) + ' · -' + x.pct + '%';
    return totSub0(g, bp);
  }
  function totSub0(g, bp) {
    if (!g || !g.lines.length) return bp.zones.length ? 'bifează o zonă' : '';
    if (g.pack) return g.ses === 1 ? 'un pachet' : g.ses + ' pachete';
    if (gAllOn(g)) { var as = allSes(g); return g.opt.label + (as > 1 ? ', ' + sesWord(as) : '') + g.ex.map(function (x) { var s1 = sesOf(x); return ' + ' + x.zone + (s1 > 1 ? ', ' + sesWord(s1) : ''); }).join(''); }
    // (a treatment without zones: its sessions are on the stepper right above it)
    var n = g.zl.length, s = g.zl.reduce(function (t, x) { return t + sesOf(x); }, 0);
    return !g.zl[0] || !g.zl[0].zone ? '' : n === 1 ? '1 zonă' + (s > 1 ? ', ' + sesWord(s) : '') : n + ' zone' + (s > n ? ', ' + sesWord(s) + ' în total' : '');
  }
  function stepHtml(key, qty, min) {
    return '<div class="sh-step" role="group" aria-label="Ședințe"><button type="button" data-q="-1" data-k="' + esc(key) + '" data-ico="' + (qty <= 1 && !min ? 't' : 'm') + '" aria-label="' + (qty <= 1 && !min ? 'Scoate din coș' : 'O ședință mai puțin') + '"' + (qty <= 1 && min ? ' disabled' : '') + '>' + (qty <= 1 && !min ? I.trash : I.minus) + '</button>' +
      '<output aria-live="polite">' + qty + '</output><button type="button" data-q="1" data-k="' + esc(key) + '" aria-label="Încă o ședință"' + (qty >= 10 ? ' disabled' : '') + '>' + I.plus + '</button></div>';
  }
  function stepPaint(st, qty, min) {
    if (!st) return;
    var m = $('[data-q="-1"]', st), pl = $('[data-q="1"]', st), out = $('output', st), bin = qty <= 1 && !min;
    roll(out, String(qty));
    if (m) { m.disabled = qty <= 1 && !!min; m.setAttribute('aria-label', bin ? 'Scoate din coș' : 'O ședință mai puțin'); if (m.getAttribute('data-ico') !== (bin ? 't' : 'm')) { m.setAttribute('data-ico', bin ? 't' : 'm'); m.innerHTML = bin ? I.trash : I.minus; } }
    if (pl) pl.disabled = qty >= 10;
  }
  // the popover: the procedure (its picture, its name, „Adăugat în coș”), its zones to tick (one or more; Full Face / Full Body
  // ticks them all), each ticked zone with its own sessions, the total, one clear button; what is ticked is in the cart at once.
  // A treatment without zones: its sessions in the foot, by the total
  function popHtml(bp) {
    var g = gOf(gk(bp)), on = !!(g && g.lines.length), zoned = bp.zones.length > 0, n = on ? g.ses : pop ? pop.ses : 1;
    return '<div class="sp-in">' +
      '<div class="sp-top"><span class="th"><img src="' + esc(picW(bp, 300)) + '" alt=""' + posOf(bp) + '></span><div class="sp-tt"><b>' + esc(bp.bundle ? bp.name : cardName(bp)) + '</b>' +
      '<small data-sp-st' + (on ? '' : ' class="no"') + '>' + (on ? I.check + 'Adăugat în coș' : 'Bifează o zonă') + '</small>' + onlyHtml(bp, 'sp-c') + '</div>' +
      '<button type="button" class="sh-ic" data-pop-x aria-label="Închide">' + I.x + '</button></div>' +
      (zoned ? '<div class="sp-sc"><p class="sp-lz">Alege zonele<small>' + (bp.bundle ? 'bifează una sau mai multe' : 'bifează una sau mai multe, fiecare cu ședințele ei') + '</small></p>' + ckHtml(bp, g, 'pop', n) + '</div>' : '') +
      // (the sessions of a treatment without zones in the fixed foot, by the total: always in sight)
      '<div class="sp-ft">' + (bp.bundle || zoned ? '' : '<div class="sp-row"><span data-sp-sl>' + sesLab(g, bp) + '</span>' + stepHtml('pop', n, 1) + '</div>') + '<div class="sp-tot"><span>Total<small data-sp-sub>' + esc(totSub(g, bp)) + '</small></span><span class="pz"><b data-sp-p>' + lei(on ? gPay(g) : 0) + '</b><s data-sp-f>' + (on && g.full > gPay(g) ? lei(g.full) : '') + '</s></span></div>' +
      '<button type="button" class="sh-go" data-checkout' + (on ? '' : ' disabled') + '>' + (on ? 'Finalizează rezervarea' + I.arrow : 'Bifează o zonă') + '</button>' +
      '<button type="button" class="sh-more" data-pop-x>Mai adaug și altele</button></div></div>';
  }
  function openPop(id, zone, from) {
    var p = byId(id), bp = procOf(p);
    if (!bp) return;
    if (pop) { pop.el.remove(); pop = null; }
    needVeil();
    var el = document.createElement('div'), g0 = gOf(gk(bp));
    el.className = 'sh-pop'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Adăugat în coș');
    pop = { el: el, bp: bp, k: gk(bp), from: from, ses: g0 ? g0.ses : 1 };
    el.innerHTML = popHtml(bp);
    document.body.appendChild(el);
    // on a wide screen it stands next to its button; on the phone it sits at the bottom, in reach of the thumb
    var r = rectOf(from);
    if (r && innerWidth >= 700) {
      el.classList.add('anchored');
      var h = Math.min(el.offsetHeight, innerHeight - 24), w = el.offsetWidth;
      var top = r.top - h - 14 > 12 ? r.top - h - 14 : clamp(r.bottom + 14, 12, innerHeight - h - 12);
      el.style.left = clamp(r.left + r.width / 2 - w / 2, 12, innerWidth - w - 12) + 'px';
      el.style.top = top + 'px';
      // (a ticked zone grows by its sessions: the popover grows down to the window's foot at most, then its zones scroll)
      el.style.maxHeight = Math.max(h, innerHeight - top - 12) + 'px';
    }
    bar();
    veil.classList.add('on');
    growIn(el, from, '30px');
    var sc = $('.sp-sc', el);
    if (sc) { sc.addEventListener('scroll', function () { scMore(sc); }, { passive: true }); scMore(sc); }
    setTimeout(function () { var b = $('[data-checkout]', el); if (b && pop && pop.el === el) try { b.focus({ preventScroll: true }); } catch (e) { /* old browser */ } }, 420);
  }
  // more zones under the fold (Liposonix: 7 and Full Body): the list's foot fades, so she sees it goes on
  function scMore(sc) { sc.classList.toggle('sp-fd', sc.scrollHeight - sc.scrollTop - sc.clientHeight > 6); }
  // a zone's row that grew (its sessions unfolded under it): in sight in the list that scrolls (the popover's zones, the cart),
  // only up and down, above the list's faded foot, its top never pushed out (in the popover, never under Full Face / Full Body,
  // which stays at the list's top: v2/shop.css .sp-sc .wall)
  function seeRow(el) {
    setTimeout(function () {
      var r = el && el.isConnected && el.closest('.ckr'), sc = r && (r.closest('.sp-sc') || r.closest('.sh-pane'));
      if (!sc) return;
      var w = sc.classList.contains('sp-sc') && !r.classList.contains('all') ? $('.ckw.wall', sc) : null, top = w ? w.offsetHeight : 0;
      var a = r.getBoundingClientRect(), b = sc.getBoundingClientRect(), d = Math.min(a.top - b.top - 8 - top, a.bottom - b.bottom + (sc.classList.contains('sp-sc') ? 52 : 16));
      if (d > 0) { try { sc.scrollBy({ top: d, behavior: reduce ? 'auto' : 'smooth' }); } catch (x) { sc.scrollTop += d; } }
    }, 470);
  }
  // after a tick or a session: the boxes, the total and the button, in place
  function popPaint() {
    if (!pop) return;
    var bp = pop.bp, g = gOf(pop.k), on = !!(g && g.lines.length), el = pop.el;
    if (on) pop.ses = g.ses;
    var st = $('[data-sp-st]', el);
    if (st) { st.classList.toggle('no', !on); st.innerHTML = on ? I.check + 'Adăugat în coș' : 'Bifează o zonă'; }
    var ck = $('.sh-ck', el); if (ck) ckPaint(ck, bp, g, 'pop', pop.ses);
    var sc = $('.sp-sc', el); if (sc) scMore(sc);
    roll($('[data-sp-p]', el), lei(on ? gPay(g) : 0));
    $('[data-sp-f]', el).textContent = on && g.full > gPay(g) ? lei(g.full) : '';
    $('[data-sp-sub]', el).textContent = totSub(g, bp);
    var sl = $('[data-sp-sl]', el); if (sl) sl.textContent = sesLab(g, bp);
    stepPaint($('.sp-ft .sh-step', el), pop.ses, 1);
    var go = $('[data-checkout]', el);
    if (go && go.disabled === on) { go.disabled = !on; go.innerHTML = on ? 'Finalizează rezervarea' + I.arrow : 'Bifează o zonă'; }
  }
  // the popover's sessions, a treatment without zones (nothing in the cart yet: the next tick's)
  function popQty(d) {
    if (!pop) return;
    var g = gOf(pop.k), n = clamp((g && g.lines.length ? g.ses : pop.ses) + d, 1, 10);
    pop.ses = n;
    if (g && g.lines.length) { gSes(pop.k, n); changed(); repaintAll(); }
    popPaint();
  }
  function closePop(then) {
    if (!pop) return;
    var p = pop; pop = null;
    if (!then) veil.classList.remove('on');
    if (then) { p.el.style.transition = 'opacity .25s'; p.el.style.opacity = '0'; setTimeout(function () { p.el.remove(); }, 260); then(); return; }
    growOut(p.el, p.from, '30px', function () { p.el.remove(); bar(); });
    try { if (p.from && p.from.isConnected) p.from.focus({ preventScroll: true }); } catch (e) { /* old browser */ }
  }

  // ================= the checkout: the cart, the clinic and the hour, her name and the payment =================
  var sheet = null, sheetOn = false, sheetFrom = null;
  var ORDER = ['cart', 'when', 'pay', 'done'];
  var TITLES = { cart: 'Coșul tău', when: 'Clinica și ora', pay: 'Datele tale și plata', done: 'Gata' };
  var radOf = function () { return innerWidth >= 900 ? '30px' : '30px 30px 0px 0px'; };
  function openSheet(step, from) {
    needVeil();
    if (!sheet) {
      sheet = document.createElement('div'); sheet.className = 'sh-sheet'; sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-labelledby', 'shT');
      sheet.innerHTML = '<div class="sh-sh"><button type="button" class="sh-ic" data-back hidden aria-label="Înapoi">' + I.back + '</button><div class="sh-tt"><h3 id="shT"></h3><span class="sh-steps" aria-hidden="true"><i></i><i></i><i></i></span></div><button type="button" class="sh-ic" data-close aria-label="Închide">' + I.x + '</button></div>' +
        '<div class="sh-body">' + ORDER.map(function (s) { return '<div class="sh-pane r" data-pane="' + s + '"></div>'; }).join('') + '</div><div class="sh-foot" data-foot hidden></div>';
      document.body.appendChild(sheet);
    }
    if (sheetOn) { go(step || 'cart'); return; }
    sheetOn = true; sheetFrom = from || null; S.keep = {}; S.zkeep = {};
    bar();
    document.body.classList.add('sh-lock');
    go(step || 'cart', true);
    veil.classList.add('on');
    growIn(sheet, from, radOf());
    setTimeout(function () { try { $('[data-close]', sheet).focus({ preventScroll: true }); } catch (e) { /* old browser */ } }, 450);
  }
  function closeSheet() {
    if (!sheet || !sheetOn) return;
    if (S.step === 'pay' && S.hold) release();
    S.payRun = null; clearTimeout(S.payTimer); S.payStart = 0; addrBack(); // (no last resort on a closed sheet, 4.12)
    veil.classList.remove('on');
    sheetOn = false;
    document.body.classList.remove('sh-lock');
    if (S.step === 'done') { S.step = 'cart'; S.paid = null; }
    pulse();
    var bag = $$('.hx-cart').filter(function (b) { return rectOf(b); })[0];
    var from = sheetFrom && rectOf(sheetFrom) ? sheetFrom : bag || null;
    growOut(sheet, from, radOf(), function () { bar(); });
  }
  function foot(html) { var f = $('[data-foot]', sheet); f.innerHTML = html || ''; f.hidden = !html; }
  function go(step, instant) {
    var to = ORDER.indexOf(step);
    if (S.step === 'pay' && step !== 'pay' && step !== 'done' && S.hold) release();
    if (step !== 'pay') { S.payRun = null; clearTimeout(S.payTimer); S.payStart = 0; addrBack(); var cl0 = $('.sh-clinic', sheet); if (cl0) cl0.remove(); } // (the pay step's own, 4.12)
    S.step = step;
    $('#shT', sheet).textContent = TITLES[step];
    $('[data-back]', sheet).hidden = step === 'cart' || step === 'done';
    $('.sh-steps', sheet).style.visibility = step === 'done' ? 'hidden' : '';
    $$('.sh-steps i', sheet).forEach(function (i, k) { i.classList.toggle('on', k <= Math.min(to, 2)); });
    ({ cart: paneCart, when: paneWhen, pay: panePay, done: paneDone })[step]();
    $$('.sh-pane', sheet).forEach(function (p) {
      var i = ORDER.indexOf(p.getAttribute('data-pane'));
      if (instant) p.style.transition = 'none';
      p.classList.toggle('l', i < to); p.classList.toggle('r', i > to);
      if (instant) { void p.offsetWidth; p.style.transition = ''; }
    });
    var cur = pane(step); if (cur) cur.scrollTop = 0;
    tick(); thumbAll(); pulse();
  }
  function pane(s) { return $('[data-pane="' + s + '"]', sheet); }
  // a small card: „Merge super în combinație cu” (with the reason) and the other offers; one tap adds it, the card opens its page
  function miniHtml(q, why, zone, title) {
    var z = zone || zoneOf(q), has = !!lineOf(q.id, z);
    return '<div class="sh-pc sh-card" data-href="' + urlOf(q) + '"><span class="th"><img src="' + esc(picW(q, 600)) + '" alt="" loading="lazy" decoding="async"' + posOf(q) + '></span><b>' + esc(title || nameOf(q, z)) + '</b>' + (why ? '<small>' + esc(why) + '</small>' : '') +
      '<span class="pz"><b>' + lei(zpr(q, z).a) + '</b><s>' + lei(zpr(q, z).f) + '</s></span>' +
      '<button type="button" class="sh-plus' + (has ? ' in' : '') + '" data-plus="' + esc(q.id) + '" data-pz="' + esc(z) + '" aria-label="' + (has ? 'În coș, scoate ' : 'Adaugă ') + esc(nameOf(q, z)) + '">' + (has ? I.check : I.plus) + '</button></div>';
  }
  // „Recomandăm X ședințe pentru rezultate optime” (the owner, 25.11), on a line with fewer sessions than that; „pe zonă” where
  // the sessions are counted per zone
  function recHtml(x) {
    var r = recOf(x.p);
    if (!r || x.qty * (x.p.pack || 1) >= r[0]) return '';
    var o = optPlan(x);
    return '<div class="sh-rec"><p>' + I.spark + '<span>Recomandăm <b>' + r[1] + ' ședințe' + (r[2] ? ' pe zonă' : '') + '</b> pentru rezultate optime</span></p>' +
      (o && x.key ? '<button type="button" class="sh-rec-go" data-opt="' + esc(x.key) + '">Da, vreau rezultate optime</button>' : '') + '</div>';
  }
  // the same on a procedure's card, while a zone of it has fewer sessions than that; the button for all of its zones
  function recG(g) {
    if (g.card || g.pack) return '';
    var r = recOf(g.all ? noPack(g.all.p) : g.bp);
    if (!r || g.min >= r[0]) return '';
    return '<div class="sh-rec"><p>' + I.spark + '<span>Recomandăm <b>' + r[1] + ' ședințe' + (r[2] && !g.all ? ' pe zonă' : '') + '</b> pentru rezultate optime</span></p>' +
      '<button type="button" class="sh-rec-go" data-opt="' + esc(g.key) + '">Da, vreau rezultate optime</button></div>';
  }
  // a package that contains her session (the owner, 25.11: „în ce pachet se regăsește ședința”, instead of „merge super cu”):
  // the package, its price, a session's price in it, what she saves against separate sessions; „Trec la pachet” swaps the line
  // what a problem package saves against its treatments one session at a time
  function bundleSave(k) {
    return (k.parts || []).reduce(function (s, x) { var q = byId(x.id), b = q && (q.base ? byId(q.base) : q); return s + (b ? b.price * x.n * (q.pack || 1) : 0); }, 0) - k.price;
  }
  // ================= her plan: packages made on the spot from what she has in the cart =================
  // (the owner, 25.11: „un generator de pachete, personalizate din ce bagă în coș, să nu pierdem valoare: Liposonix abdomen și
  // Liposonix zona lombară → pachet pentru amândouă, nu doar pentru abdomen; corporal și facial → un pachet pentru corp și unul
  // pentru față; o soluție completă pentru orice caută”). Her treatments (a session or a package of sessions, not a problem package
  // she already took, not the card) go in groups: body, face (gușă included), epilation. In a group, one package that holds all of
  // them on the same zone when there is one; else the best package for each treatment and zone. Two plans: the recommended one
  // (the solutions) and the complete one (the complete packages); „Aleg planul” puts the plan in place of those sessions.
  var GRP = { corp: 'corp', gusa: 'fata', fata: 'fata', epilare: 'epilare' };
  function plansOf(t) {
    // her clinic's, else (no clinic yet) only what both clinics do (25.11, the audit: EMS plans offered with no clinic chosen)
    var city = cityNow(), here = function (k) { return city ? k.cities.indexOf(city) > -1 : k.cities.length > 1; };
    var units = t.lines.filter(function (x) { return !x.p.card && !x.p.bundle && !x.p.allOf; }).map(function (x) {
      return { x: x, id: (x.p.base || x.p.id).replace(/-toate$/, ''), zone: x.zone || '', g: GRP[x.p.need] || x.p.need };
    });
    if (units.length < 2) return null;
    var B = (D.packs || []).filter(function (k) { return k.bundle && here(k); });
    // the price list's package of a treatment: the sessions recommended for the result, else its biggest
    var sessPack = function (u) { var b = byId(u.id), ks = packsOf(b).filter(function (k) { return here(k) && (!u.zone || !k.zones.length || k.zones.indexOf(u.zone) > -1); }), r = b && recOf(b); return ks.filter(function (k) { return r && k.pack >= r[0]; })[0] || ks[ks.length - 1] || null; };
    var fits = function (k, u) { return (k.for || []).indexOf(u.id) > -1 && (!u.zone || !k.zones.length || k.zones.indexOf(u.zone) > -1); };
    // the zone a package takes for these treatments: the one zone they share (none: no zone), or false when they are on two zones
    var zoneFor = function (k, us) { var zs = []; us.forEach(function (u) { if (u.zone && zs.indexOf(u.zone) < 0) zs.push(u.zone); }); return zs.length > 1 ? false : k.zones.length ? zs[0] || k.zones[0] : ''; };
    var best = function (us, tiers) {
      var c = B.filter(function (k) { return tiers.indexOf(k.tier || 2) > -1 && us.every(function (u) { return fits(k, u); }) && zoneFor(k, us) !== false; });
      c.sort(function (a, b) { return ((a.niche ? 1 : 0) - (b.niche ? 1 : 0)) || (tiers.indexOf(a.tier || 2) - tiers.indexOf(b.tier || 2)) || (a.price - b.price); });
      return c[0] || null;
    };
    var build = function (tiers) {
      var out = [], used = [];
      var put = function (k, us) { var z = zoneFor(k, us); if (!out.some(function (o) { return o.k === k && o.zone === z; })) out.push({ k: k, zone: z }); used = used.concat(us); };
      var groups = {}; units.forEach(function (u) { (groups[u.g] = groups[u.g] || []).push(u); });
      Object.keys(groups).forEach(function (g) {
        var us = groups[g], one = best(us, tiers);
        if (one) { put(one, us); return; }
        // the same zone first (Liposonix and EMS on the abdomen: one package), then each treatment on its zone
        var byZone = {}; us.forEach(function (u) { (byZone[u.zone] = byZone[u.zone] || []).push(u); });
        Object.keys(byZone).forEach(function (z) {
          var zs = byZone[z], k = best(zs, tiers);
          if (k) { put(k, zs); return; }
          zs.forEach(function (u) { var k1 = best([u], tiers) || best([u], [2, 3, 1]) || sessPack(u); if (k1) put(k1, [u]); });
        });
      });
      if (!out.length) return null;
      var price = out.reduce(function (s, o) { return s + o.k.price; }, 0), full = out.reduce(function (s, o) { return s + o.k.full; }, 0);
      return { items: out, keys: used.map(function (u) { return u.x.key; }), price: price, full: full };
    };
    var rec = build([2, 3, 1]), all = build([3, 2, 1]);
    if (all && rec && all.items.every(function (o, i) { return rec.items[i] && rec.items[i].k === o.k; }) && all.items.length === rec.items.length) all = null;
    if (!rec) return null;
    var now = t.lines.filter(function (x) { return rec.keys.indexOf(x.key) > -1; }).reduce(function (s, x) { return s + x.pr * x.qty; }, 0);
    if (all && all.price <= rec.price) all = null;
    return { rec: rec, all: all, now: now };
  }
  var PLANS = null;
  function planHtml(pl, which) {
    var rec = which === 'rec';
    return '<div class="sh-plan sh-card' + (rec ? ' rec' : '') + '">' + (rec ? '<p class="sh-pk-rec">' + I.star + 'Recomandat pentru tine</p>' : '') +
      '<b class="sh-plan-t">' + (rec ? 'Planul tău' : 'Planul complet') + ', ' + (pl.items.length === 1 ? 'un pachet' : pl.items.length + ' pachete') + '</b>' +
      '<ul class="sh-plan-l">' + pl.items.map(function (o) {
        return '<li><span><b>' + esc(nameOf(o.k, o.zone)) + '</b><small>' + esc(o.k.inc) + '</small></span><em>' + lei(o.k.price) + '</em></li>';
      }).join('') + '</ul>' +
      '<div class="sh-plan-f"><div class="pz"><b>' + lei(pl.price) + '</b><s>' + lei(pl.full) + '</s></div>' +
      '<button type="button" class="sh-pk-go" data-plan="' + which + '">Aleg planul' + I.arrow + '</button></div></div>';
  }
  // the plan in place of the sessions it holds (the card and the rest stay)
  function choosePlan(which) {
    var pl = PLANS && PLANS[which];
    if (!pl) return;
    S.cart = S.cart.filter(function (l) { return pl.keys.indexOf(keyOf(l.id, l.zone)) < 0; });
    pl.items.forEach(function (o) { var had = lineOf(o.k.id, o.zone); if (had) had.qty = qOf((had.qty || 1) + 1); else S.cart.push({ id: o.k.id, zone: o.zone, qty: 1 }); });
    fev('cart');
    px('AddToCart', { value: pl.price, currency: 'RON', content_ids: pl.items.map(function (o) { return o.k.id; }), content_type: 'product', content_name: which === 'rec' ? 'Planul tău' : 'Planul complet' });
    changed(true); repaintAll();
    if (sheetOn && S.step === 'cart') { paneCart(); var el = pane('cart'); if (el) el.scrollTop = 0; }
  }
  // the packages she sees (the owner, 25.11): first the solution for what she chose, then, when there is one, a more complete one,
  // and the top one for who can afford it („să nu-i oferim 500 de lei unei cliente care poate 5.000, dar nici să le împingem pe
  // toate”), and the first step, the cheapest; the price list's packages only when there is room. Cheapest first. „Recomandăm acest
  // pachet” only on the solution that fits her cart best (the solution of the treatments she has the most of in it); none once she
  // took a package.
  function ladder(packs, t) {
    var mine = {}; t.lines.forEach(function (x) { mine[(x.p.base || x.p.id).replace(/-toate$/, '')] = 1; });
    var fit = function (k) { return (k.for || []).filter(function (id) { return mine[id]; }).length; };
    var bs = packs.filter(function (y) { return y.k.bundle; }), ls = packs.filter(function (y) { return !y.k.bundle; });
    var by = function (a, b) { return ((a.k.niche ? 1 : 0) - (b.k.niche ? 1 : 0)) || (fit(b.k) - fit(a.k)) || (a.k.price - b.k.price); };
    var of = function (tier) { return bs.filter(function (y) { return (y.k.tier || 2) === tier; }).sort(by); };
    var sol = of(2)[0], more = sol ? of(3).filter(function (y) { return y.k.price > sol.k.price; })[0] : of(3)[0];
    var top = bs.slice().sort(function (a, b) { return b.k.price - a.k.price; })[0];
    // the cheap step (the owner, 25.11: „upsell-urile ieftine sunt bune, nu le elimina, doar oferă-le când chiar e nevoie”): only
    // when the solution is more than twice and a half what she has of those treatments; the price list's packages only with
    // no problem package for her
    var have = t.lines.reduce(function (s, x) { return s + (sol && (sol.k.for || []).indexOf((x.p.base || x.p.id).replace(/-toate$/, '')) > -1 ? x.pr * x.qty : 0); }, 0);
    var start = !sol || sol.k.price > have * 2.5 ? of(1).filter(function (y) { return y.k.price > have; })[0] : null;
    var pick = [sol, more, top, start].filter(function (y, i, a) { return y && a.indexOf(y) === i; });
    if (!bs.length) ls.forEach(function (y) { if (pick.length < 3) pick.push(y); });
    pick.sort(function (a, b) { return a.k.price - b.k.price; });
    if (sol && !t.lines.some(function (x) { return x.p.bundle; })) sol.rec = true;
    return pick;
  }
  // a package's card (the owner, 25.11: „la pachete șterge «economisești» și pune cu highlight ce are deja în coș”): what it holds,
  // the treatment she already has in the cart marked, its price
  function packHtml(o) {
    var k = o.k, mine = function (id) { return lines().some(function (x) { return x.p.id === id || x.p.base === id; }); };
    var inc = k.bundle ? (k.parts || []).map(function (x) {
      var q = byId(x.id), b = q && (q.base ? byId(q.base) : q), n = x.n * ((q && q.pack) || 1);
      if (!b) return '';
      var t = esc((q.allOf ? q.name : b.name) + ', ' + (n === 1 ? '1 ședință' : n + ' ședințe'));
      return mine(b.id) ? '<mark>' + I.check + t + '</mark>' : '<span>' + t + '</span>';
    }).join('<i>+</i>') : '<mark>' + I.check + esc(byId(k.base) ? byId(k.base).name : k.name) + '</mark><span>' + k.pack + ' ședințe, ' + lei(perSes(k)) + ' ședința</span>';
    return '<div class="sh-pk sh-card' + (o.rec ? ' rec' : '') + '">' + (o.rec ? '<p class="sh-pk-rec">' + I.star + 'Recomandăm acest pachet</p>' : '') + '<span class="th"><img src="' + esc(picW(k, 300)) + '" alt="" loading="lazy" decoding="async"' + posOf(k) + '></span>' +
      '<div class="sh-pk-m"><b>' + esc(nameOf(k, o.x.zone)) + '</b><span class="inc">' + inc + '</span></div>' +
      '<div class="pz"><b>' + lei(k.price) + '</b><s>' + lei(k.full) + '</s></div>' +
      '<button type="button" class="sh-pk-go" data-pack="' + esc(k.id) + '" data-pk-from="' + esc(o.x.key) + '">' + (k.bundle ? 'Aleg pachetul' : 'Trec la pachet') + I.arrow + '</button></div>';
  }
  // ================= the packages as small banners (the owner, 2.12: „cardurile actuale de pachete sunt foarte îngrămădite, toate
  // cu o poză sus… vreau să nu mai fie așa îngrămădit și sufocant, totul să fie clean, mai mic, ca să poți vedea mai multe pachete
  // dintr-un singur scroll… începe cu cel mai mic, după mijlociu și după pachetul cel mai mare”; „să fie tot așa flyer/banner
  // ca la cardurile de sărbători… foarte clean, doar cu ce trebuie”). The flyer of the Holiday Card's ads, low: the words on the
  // left (its name, its price big with the crossed one beside it, one line of what is in it, one button), its picture on the
  // right, from the top to the bottom, fading into the banner on its left, the discount as a gold sticker on the top edge,
  // „Recomandat” only on the recommended one (lit in gold). Start, Recomandat, Complet, in this order everywhere: the
  // offers page, a treatment's page, the cart.
  // one name per treatment in the line of what is in it; Full Face said in full (2.12: „BioLifting Full Face”, „3× HIFU Full Face ·
  // 2× HIFU Gușă”, never „5× HIFU”)
  var PART_W = { hifu: 'HIFU', 'hifu-full-face': 'HIFU Full Face', 'hifu-corp': 'HIFU corporal', biolifting: 'BioLifting', 'biolifting-full-face': 'BioLifting Full Face', restart: 'Restart', hidratare: 'Hidratare', antirid: 'Antirid', liposonix: 'Liposonix', cavitatie: '40K Slim', radiofrecventa: 'Red Sculpt' };
  // a name too long for one line of the banner, said shorter (the cart and the order keep the whole name)
  // under every laser name (the owner, 3.12: „oriunde avem epilare laser să fie scris epilare laser și mai jos certificat
  // medical”): the server's word on its packages (api/_lib/shop.js CERT), the same for its sessions
  var certOf = function (p) { return !p ? '' : p.cert || (p.need === 'epilare' ? 'Aparat certificat medical' : ''); };
  var PST_N = { 'scara-fata-2': 'Ten luminos și ferm', 'scara-corp-1': 'Primul pas spre suplețe', 'scara-epilare': 'Epilare laser Full Body', 'scara-epilare-ia': 'Epilare inghinal și axile' };
  // an area's posters; with a clinic, only the ones done there (the laser's package: only Timișoara)
  function postersOf(area, city) { return ((D && D.packs) || []).filter(function (k) { return k.ladder === area && (!city || k.cities.indexOf(city) > -1); }).sort(function (a, b) { return (a.tier - b.tier) || (a.price - b.price); }); }
  // what is in it, one line: how many sessions of each treatment, each treatment once („3× HIFU · 5× BioLifting · 1× Restart”;
  // the × keeps a count apart from a name that starts with a number: „4× 40K Slim”, never „4 40K Slim”)
  // a part's word: a part on a zone of its own says it („HIFU Gât”, „HIFU Decolteu”, never merged into „HIFU”)
  function partW(k, x, q) { var w = PART_W[q.base || q.id] || q.name; return x.z ? w + ' ' + x.z : w; }
  // a package of one treatment (the laser's Full Body × 8, 2.12): its sessions and what one costs in it, „8 ședințe · 390 lei
  // ședința”; else ''
  // (and the laser's zones done in the same visit, inghinal total and axile × 8, 2.12: „8 ședințe · 100 lei ședința”)
  function oneLine(k) {
    var ps = k.parts || [], ns = ps.map(function (x) { var q = byId(x.id); return q && (ps.length === 1 || q.need === 'epilare') ? x.n * (q.pack || 1) : 0; }), n1 = ns[0] || 0;
    return n1 > 1 && ns.every(function (n) { return n === n1; }) ? n1 + '\u00a0ședințe\u00a0· ' + lei(Math.round(k.price / n1)).replace(/ /g, '\u00a0') + '\u00a0/\u00a0ședință' : '';
  }
  // how many sessions in all and what one costs (the owner, 3.12: „să fie clar câte ședințe îs și care e prețul per ședință”);
  // the laser's zones done in the same visit count once; a package of several treatments: the average
  function pkSes(k) {
    var ps = k.parts || [], one = 0, all = 0, ids = {};
    ps.forEach(function (x) { var q = byId(x.id); if (!q) return; var n = x.n * (q.pack || 1); ids[x.id] = 1; if (q.need === 'epilare') one = Math.max(one, n); else all += n; });
    var n = one + all, avg = Object.keys(ids).length > 1 && !one;
    return n > 0 ? { n: n, avg: avg, per: Math.round(k.price / n) } : null;
  }
  function sesHtml(k) {
    var o = pkSes(k); if (!o) return '';
    return '<p class="pst-ses"><b>' + o.n + '\u00a0' + (o.n === 1 ? 'ședință' : o.n >= 20 ? 'de\u00a0ședințe' : 'ședințe') + '</b><span>' + (o.avg ? 'în medie ' : '') + lei(o.per).replace(/ /g, '\u00a0') + '\u00a0/\u00a0ședință</span></p>';
  }
  function incLine(k) {
    if (oneLine(k)) return '';
    var out = [], at = {};
    (k.parts || []).forEach(function (x) {
      var q = byId(x.id); if (!q) return;
      var w = partW(k, x, q), n = x.n * (q.pack || 1);
      if (at[w] != null) out[at[w]].n += n; else { at[w] = out.length; out.push({ w: w, n: n }); }
    });
    // (a count stays with its name, and a dot with the name before it, when the line wraps)
    return out.map(function (o) { return o.n + '×\u00a0' + o.w.replace(/ /g, '\u00a0'); }).join('\u00a0· ');
  }
  // the discount as it really is (pctOf: never rounded up)
  var stickerHtml = function (full, price) { var p = pctOf(full, price); return p ? '<span class="pst-pct">-' + p + '%</span>' : ''; };
  // a package's price: the price, big, and the crossed price beside it (the owner, 2.12: „nu scrie ca la carduri, în loc de
  // aia cu plătești / primești scrie doar prețul și prețul tăiat”); the crossed one is its sessions one by one at the price list
  var priceHtml = function (price, full) { return '<p class="pst-pz"><b>' + lei(price) + '</b>' + (full > price ? '<s><span class="pst-vh">în loc de </span>' + lei(full) + '</s>' : '') + '</p>'; };
  // a card's: „Plătești X lei.” then „Primești Y lei.” (the owner, 21.11: always what she pays first, then what she gets); the
  // VIP's flyer says „Primiți” (hers and her family's)
  var dealHtml = function (pay, get, word) { return '<p class="pst-pay">Plătești ' + lei(pay) + '.</p><p class="pst-get">' + (word || 'Primești') + ' ' + lei(get) + '.</p>'; };
  // the button's words: what it does, or that it is in the cart already
  var goHtml = function (on, word) { return on ? I.check + '<span>În coș</span>' : '<span>' + word + '</span>' + I.arrow; };
  function posterHtml(k, zone, from) {
    var z = k.zones.length ? (k.zones.indexOf(zone) > -1 ? zone : k.zones[0]) : '', on = !!lineOf(k.id, z), rec = k.tier === 2;
    // (the laser's: how many are left of the 30, or none: „S-au terminat”, not to be bought)
    var epi = k.ladder === 'epilare' && epiSt(), out = epi && epiOut();
    return '<article class="pst t' + k.tier + (rec ? ' rec' : '') + '">' +
      '<span class="pst-fx" aria-hidden="true">' + (k.pic ? '<img class="pst-fig" src="/brand_asset/pachete/' + esc(k.pic) + '.webp" alt="" loading="lazy" decoding="async">' : '') + '</span>' +
      (rec ? '<p class="pst-tag">' + I.star + 'Recomandat</p>' : '') + stickerHtml(k.full, k.price) +
      '<div class="pst-b"><p class="pst-n">' + esc(PST_N[k.id] || k.name) + '</p>' + (certOf(k) ? '<p class="pst-cert">' + I.check + '<span>' + esc(certOf(k)) + '</span></p>' : '') + priceHtml(k.price, k.full) + sesHtml(k) +
      (incLine(k) ? '<p class="pst-inc">' + esc(incLine(k)) + '</p>' : '<p class="pst-inc"></p>') + (epi && !out ? '<p class="pst-left">' + esc(epiLeftW()) + '</p>' : '') +
      (out ? '<button type="button" class="pst-go out" disabled>S-au terminat</button></div></article>' :
      '<button type="button" class="pst-go' + (on ? ' in' : '') + '" data-poster="' + esc(k.id) + '" data-poster-z="' + esc(z) + '"' + (from ? ' data-poster-from="' + esc(from) + '"' : '') + '>' +
      goHtml(on, 'Aleg pachetul') + '</button></div></article>');
  }
  // (a row of three; the laser's packages, also when only one of them is left, 2.12)
  var ONE = { epilare: 1 };
  function postersHtml(area, zone, from, city) { var ks = postersOf(area, city); return ks.length > 1 || (ks.length && ONE[area]) ? '<div class="pst-row">' + ks.map(function (k) { return posterHtml(k, zone, from); }).join('') + '</div>' : ''; }
  // the offers page's packages (the owner, 2.12: „la pachete le organizăm pe probleme și vreau toate pachetele pentru problema
  // respectivă… să nu fie complicat deloc”): one block per problem, named as she says it, with all three of its packages; under
  // an area's filter only that area's
  // (PK_PROB: PROB above is the treatment tiles' problem pictures)
  // (the laser, 2.12: its two packages, only where they are done; the clinic she chose here decides)
  var PK_PROB = [['gusa', 'Gușă și bărbie dublă'], ['fata', 'Față: fermitate, riduri, ten'], ['corp', 'Corp: grăsime localizată, piele lăsată'], ['epilare', 'Păr nedorit: epilare laser']];
  // the mixed feed (part 1, 2): the laser's packages first where they are done, then the gușă's (the owner, 2.12: „pachetul de
  // epilare laser să fie primul, și după rândul de la gușă”), two rows before the cards; the others after them
  var MIX_PK = ['epilare', 'gusa', 'corp', 'fata'];
  function packsBlock(k, part) {
    if (!D || k === 'top') return '';
    var ps = PK_PROB.filter(function (a) { return (k === 'all' || k === 'categorii' || k === 'pachete' || k === a[0]) && postersOf(a[0], F.city).length; });
    if (part) { ps.sort(function (a, b) { return MIX_PK.indexOf(a[0]) - MIX_PK.indexOf(b[0]); }); ps = part === 1 ? ps.slice(0, 2) : ps.slice(2); }
    var html = ps.map(function (a) { var row = postersHtml(a[0], '', '', F.city); return row ? '<div class="pst-pb">' + (ps.length > 1 || part ? '<h4 class="pst-pt">' + a[1] + '</h4>' : '') + row + '</div>' : ''; }).join('');
    // („Pachete” is the page's own title under its filter)
    return html ? (k === 'pachete' ? '' : '<h3 class="bfo-sub">' + (part === 2 ? 'Mai multe pachete' : 'Pachete') + '</h3>') + html : '';
  }
  // ================= the Holiday Cards, the page's last section (the owner, 2.12: „o secțiune dedicată cardurilor… ultima
  // secțiune, unde e foarte nice și pot vedea toate cardurile”; „cardul de sărbători nu arată ca și cardul nostru”): every card
  // on sale while it is sold, each the very card she gets (brand_asset/card, drawn by api/_lib/card-image.js through
  // v2/tools/card-pics.js), smallest first, each as its printed flyer (the owner, 2.12: „fundalul de la card 1 să fie alb, de la
  // card 2 roz și de la card 3 negru, așa cum am făcut flyerele alea de printat, în același stil”): its eyebrow, what she pays,
  // what she gets, a pill, the card, three checks in his words; then, in place of the flyer's foot, one button that puts it in
  // the cart and opens it (the same as „Plătesc online” on the card's page) and what paying online adds. The sums come from the
  // card's terms, never written in.
  var CARD_EYE = { 490: ['Cardul de Sărbători'], 990: ['Cardul de Sărbători', 'Cel mai cumpărat'], 9900: ['Cardul VIP', 'Transformarea 360'] };
  // (a sum stays whole on one line: „2.500 lei”)
  var nbLei = function (n) { return lei(n).replace(/ /g, '\u00a0'); };
  var nCards = function (n) { return n === 1 ? '1 card' : n % 100 >= 1 && n % 100 <= 19 ? n + ' carduri' : n + ' de carduri'; };
  // until when the card can be used, as the flyer says it („30.06.2027”), from the card's server
  function cardDay() {
    var v = CS && CS.validUntil && new Date(CS.validUntil);
    try { if (v && !isNaN(v)) return new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', day: '2-digit', month: '2-digit', year: 'numeric' }).format(v); } catch (e) { /* old browser */ }
    return '';
  }
  // the VIP's pill, only what its stock makes true (CS.vip, per clinic: max, stock): „Doar 5 carduri pe clinică” while every
  // clinic she looks at has one left; one of the two sold out: where there still are; nothing it cannot say for sure
  function vipPill() {
    var v = CS.vip, C = ['Timișoara', 'Arad'];
    if (!v) return '';
    var has = function (c) { var x = v[c]; return !!x && Number(x.stock != null ? x.stock : x.left) > 0; };
    var mx = function (c) { return Math.floor(Number(v[c] && v[c].max)) || 0; };
    var here = F.city ? [F.city] : C, live = here.filter(has);
    if (!live.length) return '';
    if (live.length < here.length) return 'Mai sunt doar la ' + live[0];
    if (mx(C[0]) > 0 && mx(C[0]) === mx(C[1])) return 'Doar ' + nCards(mx(C[0])) + ' pe clinică';
    return F.city && mx(F.city) > 0 ? 'Doar ' + nCards(mx(F.city)) + ' la ' + F.city : '';
  }
  // the three checks, a bold lead and the rest, in his words; how many times more is the terms' own, never rounded up
  // (1.000 for 490: „dublu”; 2.500 for 990: 2,5; 30.000 for 9.900: 3)
  function cardChecks(t) {
    var get = cardGet(t), m = Math.floor(get / t * 2 + 1e-9) / 2, day = cardDay();
    var more = m >= 1.5 ? [m === 2 ? 'Primești dublu:' : 'De ' + String(m).replace('.', ',') + ' ori mai mult:', nbLei(get) + ' pentru ' + nbLei(t)] : null;
    // (where a line breaks, the words that go together stay together: „vrei tu,”, „la 5 persoane”, „o ședință”, „pe 30.06.2027”)
    var gift = day ? ['Pentru tine sau cadou,', 'valabil până pe\u00a0' + day] : ['Pentru tine sau cadou', ''];
    var L = t === 490 ? [more, ['Orice tratament', 'vrei\u00a0tu, la prețurile de\u00a0listă'], gift]
      : t === 990 ? [more, ['Ajunge pentru un pachet întreg,', 'nu doar o\u00a0ședință'], gift]
        : [more, ['Îl împarți cu cei dragi:', 'la\u00a05\u00a0persoane, ' + nbLei(Math.floor(get / 5)) + ' fiecare'], ['Începi cu revizia completă', 'și planul tău personal']];
    return '<ul class="cb-ul">' + L.filter(Boolean).map(function (x) {
      return '<li><span class="cb-ck" aria-hidden="true">' + I.check + '</span><span><b>' + esc(x[0]) + '</b>' + (x[1] ? ' ' + esc(x[1]) : '') + '</span></li>';
    }).join('') + '</ul>';
  }
  function cardBanner() {
    if (!CS || !CS.open) return '';
    // (the VIP one has its own stock in each clinic: not offered where none is left, her clinic's, else both)
    var vipGone = function () { var v = CS.vip || {}, gone = function (c) { return v[c] && Number(v[c].stock) <= 0; }; return F.city ? gone(F.city) : gone('Timișoara') && gone('Arad'); };
    var sale = (Array.isArray(CS.sale) ? CS.sale : [490, 990, 9900]).map(Number).filter(function (t) { return CARD_GET[t] && CS.tiers && CS.tiers[t] && !(t === 9900 && vipGone()); }).sort(function (a, b) { return a - b; });
    if (!sale.length) return '';
    return '<h3 class="bfo-sub">Carduri de Sărbători</h3><p class="bfo-lead">Pentru orice tratament, pentru tine sau cadou.</p>' +
      '<div class="cb-row" data-cb-row>' + sale.map(cardOne).join('') + '</div>' +
      // a slideshow on the phone (the owner, 3.12 seara: the three cards one under another hold up those who don't want one)
      (sale.length > 1 ? '<div class="cb-dots" aria-hidden="true">' + sale.map(function (t, i) { return '<button type="button" tabindex="-1" data-cb-dot="' + i + '"' + (i ? '' : ' class="on"') + '></button>'; }).join('') + '</div>' : '');
  }
  // the cards' slideshow: the dot of the card in view, a tap on a dot brings its card
  document.addEventListener('scroll', function (e) {
    var row = e.target; if (!row || !row.matches || !row.matches('[data-cb-row]')) return;
    var cs = row.children, mid = row.scrollLeft + row.clientWidth / 2, k = 0;
    for (var i = 0; i < cs.length; i++) if (cs[i].offsetLeft <= mid) k = i;
    var d = row.nextElementSibling; if (d && d.classList.contains('cb-dots')) [].forEach.call(d.children, function (b, i) { b.classList.toggle('on', i === k); });
  }, true);
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-cb-dot]'); if (!b) return;
    var row = b.parentNode.previousElementSibling, c = row && row.children[+b.getAttribute('data-cb-dot')];
    if (c) row.scrollTo({ left: c.offsetLeft - (row.clientWidth - c.offsetWidth) / 2, behavior: 'smooth' });
  });
  function cardOne(t) {
    var vip = t === 9900, on = S.cart.some(function (l) { return l.id === 'card-' + t; });
    // paying online (api/_lib/card-terms.js): a BioLifting session with the 490 and 990 cards; the VIP 10% less, only where
    // its page says so too (its price online known, or the checkout in the page: v2/cs-card.js)
    var vipOn = vip ? Number(CS.online && CS.online[t]) || (CS.embedded ? Math.round(t * 0.9) : 0) : 0;
    // (the sum stays whole on one line: „8.910 lei”)
    var bonus = vip ? (vipOn ? 'La plata online: ' + lei(vipOn).replace(' ', '\u00a0') + ', cu 10% mai puțin' : '') : '+ BioLifting cadou la plata online';
    // the pill: what she saves (what she gets less what she pays); the VIP's, how few there are (no -NN% sticker: the pill says it)
    var save = cardGet(t) - t, pill = vip ? vipPill() : save > 0 ? 'Economisești ' + nbLei(save) : '';
    return '<article class="cb c' + t + (vip ? ' vip' : t === 990 ? ' best' : '') + '">' +
      '<p class="cb-eye">' + CARD_EYE[t].map(function (w) { return '<span>' + esc(w) + '</span>'; }).join('<i> · </i>') + '</p>' +
      dealHtml(t, cardGet(t), vip ? 'Primiți' : '') + (pill ? '<p class="cb-pill">' + esc(pill) + '</p>' : '') +
      '<span class="cb-pic"><img src="/brand_asset/card/card-' + t + '.webp" width="560" height="382" alt="' + esc((vip ? 'Cardul VIP Transformarea 360' : 'Cardul de Sărbători') + ', credit ' + lei(CS.tiers[t])) + '" loading="lazy" decoding="async"></span>' +
      cardChecks(t) +
      '<div class="cb-go"><button type="button" class="pst-go' + (on ? ' in' : '') + '" data-cardbuy="' + t + '">' + goHtml(on, 'Vreau cardul') + '</button>' +
      (bonus ? '<p class="pst-inc">' + esc(bonus) + '</p>' : '') + '</div></article>';
  }
  // the three sections: the treatments (grid), the packages (packPaint, with the treatments), the cards (cardPaint, again once
  // their terms are here, nothing else drawn again). The treatments' own title and the links to the sections below only where
  // the packages follow the treatments (Toate, Corp, Gușă, Față); under „Pachete” and „Cele mai cerute” the next section
  // follows right away. Both are drawn with the treatments, so nothing moves when the card's terms arrive: its link joins the
  // same line.
  var SEC_W = { p: 'Pachete', c: 'Carduri de Sărbători' };
  var DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>';
  function packPaint(anim) {
    var pk = $('[data-pk]'), pk2 = $('[data-pk2]'), ts = $('[data-sec="t"]'), th = $('[data-sec-h]'), mix = F.k === 'all';
    if (!pk) return;
    pk.innerHTML = packsBlock(F.k, mix ? 1 : 0); pk.hidden = !pk.innerHTML;
    // (the mixed feed's other packages, after the cards and a few more treatments)
    if (pk2) { pk2.innerHTML = mix ? packsBlock(F.k, 2) : ''; pk2.hidden = !pk2.innerHTML; bannersIn(pk2, anim); }
    if (th) th.hidden = pk.hidden || !ts || ts.hidden;
    navPaint();
    bannersIn(pk, anim);
  }
  function cardPaint(anim) {
    var cd = $('[data-cards]');
    if (!cd) return;
    cd.innerHTML = cardBanner(); cd.hidden = !cd.innerHTML;
    navPaint();
    bannersIn(cd, anim);
  }
  // the links: one quiet line under the title („Pachete ↓ · Carduri de Sărbători ↓”), plain words, never a control
  function navPaint() {
    var nav = $('[data-nav]'), pk = $('[data-pk]'), cd = $('[data-cards]'), ts = $('[data-sec="t"]');
    if (!nav || !pk) return;
    var ks = pk.hidden || !ts || ts.hidden ? [] : ['p'].concat(cd && !cd.hidden ? ['c'] : []);
    nav.hidden = !ks.length;
    nav.innerHTML = ks.map(function (k) { return '<button type="button" data-jump="' + k + '">' + SEC_W[k] + DOWN + '</button>'; }).join('<i aria-hidden="true">·</i>');
  }
  // a section's banners: in with the filter's change, the ones under the first screen up softly as she reaches them
  function bannersIn(box, anim) {
    var bs = $$('.pst, .cb', box);
    if (anim && !reduce) bs.forEach(function (c, k) { c.style.setProperty('--k', Math.min(k, 8)); c.classList.add('enter'); c.addEventListener('animationend', function () { c.classList.remove('enter'); }, { once: true }); });
    rise(bs);
  }
  // the banners under the first screen come up softly as she reaches them, once (as the treatments' cards, smooth above)
  function rise(list) {
    if (reduce || !('IntersectionObserver' in window)) return;
    var vh = innerHeight, io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (!e.isIntersecting) return; var c = e.target; io.unobserve(c); c.classList.add('up'); setTimeout(function () { c.classList.remove('rise', 'up'); }, 1100); });
    }, { rootMargin: '0px 0px -6% 0px' });
    list.forEach(function (c) { if (c.getBoundingClientRect().top < vh) return; c.classList.add('rise'); io.observe(c); });
  }
  // the banners' buttons say what is in the cart, in place, when the cart changes (nothing drawn again)
  document.addEventListener('c360:cart', function () {
    $$('.pst-go[data-poster]').forEach(function (b) { var on = !!lineOf(b.getAttribute('data-poster'), b.getAttribute('data-poster-z') || ''); if (b.classList.contains('in') !== on) { b.classList.toggle('in', on); b.innerHTML = goHtml(on, 'Aleg pachetul'); } });
    $$('.pst-go[data-cardbuy]').forEach(function (b) { var t = b.getAttribute('data-cardbuy'), on = S.cart.some(function (l) { return l.id === 'card-' + t; }); if (b.classList.contains('in') !== on) { b.classList.toggle('in', on); b.innerHTML = goHtml(on, 'Vreau cardul'); } });
  });
  document.addEventListener('click', function (e) {
    var t = e.target; if (!t.closest) return;
    // a banner is one big button (the owner, 2.12: „dacă apăs pe ele nu se întâmplă absolut nimic”): a tap anywhere on a package's
    // or a card's banner does what its own button does (into the cart and the cart opens; in it already, the cart opens); the
    // button keeps the keyboard's focus, the banner is not a control of its own
    var ban = t.closest('.pst, .cb');
    if (ban && !t.closest('a, button')) { var bb = $('.pst-go', ban); if (bb && !bb.disabled) bb.click(); return; }
    // a link: the page carries her to that section (smooth; at once when she asked for less motion), its title near the top
    var j = t.closest('[data-jump]');
    if (j) {
      var sec = $('[data-sec="' + j.getAttribute('data-jump') + '"]');
      if (!sec) return;
      // (at once with less motion: the page's own smooth scrolling is set aside for this jump)
      if (reduce) { var hs = document.documentElement.style, was = hs.scrollBehavior; hs.scrollBehavior = 'auto'; sec.scrollIntoView({ block: 'start' }); hs.scrollBehavior = was; }
      else sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      sec.focus({ preventScroll: true });
      return;
    }
    // a card: into the cart and the cart opens from the button (the card's own page does the same, C360Shop.addCard); her
    // clinic when she chose one, else the cart asks
    var cb = t.closest('[data-cardbuy]');
    if (cb) { var tier = +cb.getAttribute('data-cardbuy'); if (S.cart.some(function (l) { return l.id === 'card-' + tier; })) { openSheet('cart', cb); return; } if (addCard(tier, F.city || S.city)) openSheet('cart', cb); }
  });
  // a package's own page (v2/pachete.py writes them, the owner, 3.12: „fiecare pachet să aibă pagina lui… mai multe detalii”):
  // /pachet-<id without scara->, its zone in ?zona=; '' for a package with no page
  // (the laser's packages, the owner 3.12: no page of their own, the laser's page from the menu, its package chosen there)
  var EPI_PG = { 'scara-epilare': 'tratament-epilare', 'scara-epilare-ia': 'tratament-epilare?pachet=epilare-ia' };
  var pkUrl = function (k, z) { return EPI_PG[k.id] ? BASE + EPI_PG[k.id] : /^scara-/.test(k.id) ? BASE + 'pachet-' + k.id.replace(/^scara-/, '') + (z && k.zones.indexOf(z) > -1 ? '?zona=' + encodeURIComponent(z) : '') : ''; };
  // a poster's button: the package in place of her session when it holds it (one line less), else next to it; then its own page
  // opens (3.12: the cart quietly, the page shows it „În coș”; in the cart already, only the page), its picture carried over;
  // a package with no page: the cart, as before
  function posterPick(b) {
    var id = b.getAttribute('data-poster'), z = b.getAttribute('data-poster-z') || '', from = b.getAttribute('data-poster-from'), k = byId(id);
    if (!k) return;
    var url = pkUrl(k, z), go = function () { var f = b.closest('.pst'); f = f && $('.pst-fig', f); if (f) f.style.viewTransitionName = 'pk-' + k.id; location.href = url; };
    // (the laser's: straight to its page, where she picks and books; on that page already, its buy box takes the package, v2/pp.js)
    if (EPI_PG[k.id]) {
      if (!(window.C360PP && typeof window.C360PP.epi === 'function')) { location.href = url; return; }
      if (window.C360PP.epi(id, b)) return;
      url = ''; // (on the laser page, a package not among its three choices, inghinal and axile: into the cart and the cart opens)
    }
    if (lineOf(id, z)) { if (url) go(); else openSheet('cart', b); return; }
    var l = from && lineByKey(from), lp = l && byId(l.id), base = lp && (lp.base || lp.id).replace(/-toate$/, '');
    if (l && (k.parts || []).some(function (x) { var q = byId(x.id); return q && (q.base || q.id) === base; })) toPack(from, id);
    else { add(id, z, 1); changed(true); repaintAll(); }
    if (url) { go(); return; }
    if (sheetOn && S.step === 'cart') paneCart(); else openSheet('cart', b);
  }
  // the line becomes the package, on the same zone (one package; one already in the cart gets one more)
  function toPack(key, packId, n) {
    var l = lineByKey(key), k = byId(packId);
    if (!l || !k) return;
    var from = l.id, z = l.zone || '', had = lineOf(packId, z), i = S.cart.indexOf(l);
    if (had) { had.qty = qOf((had.qty || 1) + (n || 1)); S.cart.splice(i, 1); } else S.cart[i] = { id: packId, zone: z, qty: n || 1 };
    fev('cart');
    px('AddToCart', { value: k.price * (n || 1), currency: 'RON', content_ids: [packId], content_type: 'product', content_name: nameOf(k, z) });
    changed(true); repaint(from);
    if (sheetOn && S.step === 'cart') paneCart();
  }
  // the Card de Sărbători's line, a card of its own (as it was)
  function lineHtml(x) {
    var cu = BASE + 'card-sarbatori', bfc = x.p.card === 990 && x.p.get > CARD_GET[990];
    return '<li class="sh-li sh-card cd" data-line="' + esc(x.key) + '"><a class="th cdth' + (x.p.card === 9900 ? ' vip' : '') + '" href="' + cu + '" aria-hidden="true" tabindex="-1"><span><small>Card</small>' + esc(lei(x.p.get).replace(' lei', '')) + '<small>lei</small></span></a>' +
      '<div class="sh-li-m"><a class="sh-li-n" href="' + cu + '">' + esc(x.p.name) + '</a><span class="sh-li-x">Plătești ' + lei(x.p.price) + '. Primești ' + lei(x.p.get) + ' pe tratamente.</span></div>' +
      '<div class="pz"><b>' + lei(x.p.price) + '</b></div>' +
      '<div class="sh-li-b"><small>' + (bfc ? 'Reduceri de Crăciun, doar online' : cardUntil()) + '</small><div class="sh-step" role="group" aria-label="Cardul"><button type="button" data-q="-1" data-k="' + esc(x.key) + '" data-ico="t" aria-label="Scoate din coș">' + I.trash + '</button></div></div></li>';
  }
  // a procedure's card (the owner, 2.12): its picture, its name, what it covers and its price; under it its zones as ticks (the
  // ticked ones, each with its own sessions; the others one tap away, „Adaugă o zonă”, the card growing in place); the
  // recommended sessions. A treatment without zones: its sessions once, on its card. A package the same, its zones the places
  // it is done on. Untick the last zone: the card folds away.
  // (a package of several treatments: its sessions in all and what one costs, as on its banner, the owner 3.12)
  var sesW = function (k) { var o = pkSes(k); return o && o.n > 1 ? o.n + '\u00a0' + (o.n >= 20 ? 'de\u00a0ședințe' : 'ședințe') + ' · ' + (o.avg ? 'în medie ' : '') + lei(o.per).replace(/ /g, '\u00a0') + '\u00a0/\u00a0ședință' : ''; };
  var partsOf = function (k) {
    if (k.ladder === 'epilare' && epiLeftW()) return oneLine(k) + ' · ' + epiLeftW();
    if (oneLine(k)) return oneLine(k);
    var ps = (k.parts || []).map(function (x) { var q = byId(x.id); return q ? x.n * (q.pack || 1) + ' ' + partW(k, x, q) : ''; }).filter(Boolean).join(' · ') || k.inc || '';
    return ps + (sesW(k) ? (ps ? ' · ' : '') + sesW(k) : '');
  };
  // (a card with zones says nothing more under its name: its ticked zones and its sessions say it)
  var gSub = function (g) { var c = certOf(g.bp); return (c ? c + ' · ' : '') + (g.pack ? partsOf(g.bp) : g.bp.zones.length ? '' : (NEED[g.bp.need] || '') + ' · ' + g.bp.minutes + ' min'); };
  // (a package: another zone is another package, at its price, said on the button and on the row: „+990 lei”)
  var zmIn = function (g, open) { var all = gAllOn(g); return (open || all ? I.down : I.plus) + '<span>' + (open ? 'Ascunde zonele' : all ? 'Schimbă zonele' : g.pack ? 'Încă un pachet, pe altă zonă' : 'Adaugă o zonă') + '</span>'; };
  var zmHid = function (g, open) { var st = ckState(g.bp, g); return !open && !Object.keys(st).some(function (z) { return st[z].hid; }); };
  function gHtml(g) {
    if (g.card) return lineHtml(g.lines[0]);
    var bp = g.bp, u = urlOf(bp), zoned = bp.zones.length > 0, open = zoned && !!S.zopen[g.key];
    return '<li class="sh-li sh-card sh-g' + (zoned ? ' z' : '') + (g.pack ? ' pk' : '') + (open ? ' open' : '') + '" data-gk="' + esc(g.key) + '">' +
      '<a class="th" href="' + u + '" aria-hidden="true" tabindex="-1"><img src="' + esc(picW(bp, 300)) + '" alt=""' + posOf(bp) + '></a>' +
      '<div class="sh-li-m"><a class="sh-li-n" href="' + u + '">' + esc(gTitle(g)) + '</a><span class="sh-li-x" data-g-sub>' + esc(gSub(g)) + '</span></div>' +
      '<div class="pz"><b data-g-a>' + lei(g.amount) + '</b><s data-g-f>' + (g.full > g.amount ? lei(g.full) : '') + '</s></div>' +
      (zoned ? '<div class="sh-gz">' + ckHtml(bp, g, 'cart') + '<button type="button" class="sh-zmore" data-zmore="' + esc(g.key) + '" aria-expanded="' + open + '"' + (zmHid(g, open) ? ' hidden' : '') + '>' + zmIn(g, open) + '</button></div>' : '') +
      // (one rule on every card: at its lowest count the stepper's minus is the bin and takes the whole card out, all its zones;
      // a card with zones, its sessions on each zone, and a package with zones, one per zone ticked, have the bin alone in the
      // same place, no second count; a package's cart of before with 2 of it keeps the stepper)
      '<div class="sh-li-b">' + liB(g) + '</div>' + recG(g) + '</li>';
  }
  var binOnly = function (g) { return g.bp.zones.length > 0 && (!g.pack || g.ses < 2); };
  var liB = function (g) { return binOnly(g) ? '<small data-g-sl></small>' + binHtml(g.key, g.pack ? 'Pachetul' : 'Tratamentul') : '<small data-g-sl>' + esc(sesLab(g)) + '</small>' + stepHtml(g.key, g.ses, 0); };
  // (the bin alone: the stepper's place and width, the bin where the stepper's bin is, its word next to it; it takes the whole
  // card out, whatever the sessions)
  var binHtml = function (key, what) { return '<div class="sh-step bo" role="group" aria-label="' + (what || 'Pachetul') + '"><button type="button" data-q="-1" data-bin data-k="' + esc(key) + '" data-ico="t" aria-label="Scoate din coș">' + I.trash + '<span aria-hidden="true">Scoate</span></button></div>'; };
  // a card changed in place (a tick, a session): its numbers roll, its boxes fill, a row folds away; a card left empty folds away
  function gSoft(k) {
    var el = pane('cart'), li = el && $$('.sh-g', el).filter(function (x) { return x.getAttribute('data-gk') === k; })[0], g = gOf(k);
    if (!li) { paneCart(); return; }
    if (!g) {
      if (reduce || !li.animate) { paneCart(); return; }
      li.style.overflow = 'hidden';
      li.animate([{ opacity: 1, transform: 'none', height: li.offsetHeight + 'px' }, { opacity: 0, transform: 'scale(.96)', height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '-10px' }], { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' }).onfinish = paneCart;
      return;
    }
    var open = li.classList.contains('open');
    roll($('[data-g-a]', li), lei(g.amount));
    $('[data-g-f]', li).textContent = g.full > g.amount ? lei(g.full) : '';
    $('[data-g-sub]', li).textContent = gSub(g);
    var ck = $('.sh-ck', li); if (ck) ckPaint(ck, g.bp, g, 'cart');
    var zm = $('[data-zmore]', li); if (zm) { zm.hidden = zmHid(g, open); zm.innerHTML = zmIn(g, open); }
    // (the bin alone or the stepper, as the card is now: a package that became two of it has its stepper back)
    var lb = $('.sh-li-b', li), isBin = !!(lb && $('[data-bin]', lb));
    if (lb && isBin !== binOnly(g)) lb.innerHTML = liB(g);
    else if (lb && !isBin) { $('[data-g-sl]', lb).textContent = sesLab(g); stepPaint($('.sh-step', lb), g.ses, 0); }
    var rc = $('.sh-rec', li), rh = recG(g);
    if (rc) rc.remove();
    if (rh) li.insertAdjacentHTML('beforeend', rh);
    totSoft();
  }
  // the discount of the treatments (the card has its own price, no -%): the same as the payment says
  var tlPct = function (t) { var f = 0, a = 0; t.tl.forEach(function (x) { f += x.fu * x.qty; a += x.pr * x.qty; }); return pctOf(f, a); };
  // the cart's sums and its bottom bar, rolled to the new numbers
  function totSoft() {
    var el = pane('cart'), t = totals();
    sumPaint(el, t);
    var tp = $('[data-t-pct]', el); if (tp) tp.textContent = 'Reduceri de Crăciun -' + tlPct(t) + '%';
  }
  // the money rows (the price list's, the discount's, the extra's, the total, what she saves, the next step) and the bottom bar
  function sumPaint(el, t) {
    var set = function (sel, v) { var x = $(sel, el); if (x) roll(x, v); };
    set('[data-t-full]', lei(t.full)); set('[data-t-saved]', '-' + lei(t.full - t.sub)); set('[data-t-amount]', lei(t.amount)); set('[data-t-save]', 'Economisești ' + lei(t.saved));
    var xr = $('[data-t-x]', el), nx = $('[data-t-nx]', el), w = xNext(t.x);
    if (xr) { xr.hidden = !(t.x.off > 0); $('[data-t-xl]', xr).textContent = xLab(t.x); if (t.x.off > 0) roll($('[data-t-xv]', xr), '-' + lei(t.x.off)); }
    // (the gift for paying online, the two ways, 4.12)
    var gl = $('[data-t-g]', el); if (gl) { var gh = giftLine(t); if (gl.innerHTML !== gh) gl.innerHTML = gh; gl.hidden = !gh; }
    if (nx) {
      var hv = xHave(t.x), na = $('[data-t-nxa]', nx), nb = $('[data-t-nxb]', nx);
      nx.hidden = !hv && !w;
      if (na) { na.hidden = !hv; if (hv) na.textContent = hv; }
      if (nb) { nb.hidden = !w; if (w) nb.textContent = w; }
    }
    var fa = $('[data-ft-a]', sheet); if (fa) roll(fa, lei(t.amount));
    var ff = $('[data-ft-f]', sheet); if (ff) ff.textContent = lei(t.full);
    var fn = $('[data-ft-n]', sheet); if (fn) fn.textContent = ftN(t);
  }
  function paneCart() {
    if (packNorm()) changed();
    var el = pane('cart'), t = totals(), onlyCard = !t.tl.length && t.cards.length > 0;
    if (!t.lines.length) {
      el.innerHTML = '<div class="sh-empty">' + I.bag + '<h4>Coșul e gol</h4><p>Alege un tratament din oferte.</p><a class="sh-go" href="' + OFFERS + '">Vezi ofertele' + I.arrow + '</a></div>';
      foot(''); return;
    }
    // the suggestions: her clinic's (both, while she has not chosen); a treatment already in the cart is offered on a zone not in
    // the cart yet, or left out; one she added from here stays, checked, so she can take it back
    var city = cityNow(), pairs = [];
    var here = function (q) { return city ? q.cities.indexOf(city) > -1 : q.cities.length > 1; };
    var mine = function (q, z) { return !!lineOf(q.id, z) && !S.keep[keyOf(q.id, z)]; };
    t.lines.forEach(function (x) {
      x.p.pairs.forEach(function (id) {
        var q = byId(id);
        if (!q || !here(q) || pairs.some(function (y) { return y.q === q; })) return;
        var z = q.zones.length ? (q.zones.indexOf(x.zone) > -1 ? x.zone : zoneOf(q)) : '';
        if (mine(q, z)) { if (!q.zones.length || !freeZone(q)) return; z = freeZone(q); }
        pairs.push({ q: q, why: WHY[x.p.id + '>' + q.id] || 'Se completează bine', zone: z });
      });
    });
    pairs = pairs.slice(0, 4);
    var packs = [];
    t.lines.forEach(function (x) {
      if (x.p.allOf || x.p.bundle) return;
      var have = x.qty * (x.p.pack || 1);
      packsOf(x.p.pack ? byId(x.p.base) : x.p).forEach(function (k) {
        if (k.pack > have && here(k) && !lineOf(k.id, x.zone)) packs.push({ x: x, k: k });
      });
      bundlesOf(x.p).forEach(function (k) {
        var z = k.zones.length ? x.zone : '';
        if ((!k.zones.length || k.zones.indexOf(x.zone) > -1) && here(k) && !lineOf(k.id, z) && !packs.some(function (y) { return y.k === k; })) packs.push({ x: x, k: k });
      });
    });
    // the posters (2.12) in place of the plans and the packages: the area of her dearest treatment, until she takes a package
    packs = []; PLANS = null;
    var main = t.lines.filter(function (x) { return !x.p.card && !x.p.bundle; }).sort(function (a, b) { return b.pr - a.pr; })[0];
    var posters = main && !t.lines.some(function (x) { return x.p.ladder; }) ? postersHtml(main.p.need, main.zone, main.key, city) : '';
    // (not a procedure that already has its card: its zones and its Full Face / Full Body are chosen on that card)
    var common = COMMON.map(function (c) { var q = byId(c[1]); return q && here(q) && !S.cart.some(function (l) { var lp = byId(l.id); return l.id === q.id || (lp && (lp.base === q.id || (lp.bundle && lp.for.indexOf(q.id) > -1) || (!lp.card && gkeyOf(lp) === gkeyOf(q)))); }) ? { c: c, q: q } : null; }).filter(Boolean).slice(0, 6);
    var rest = D.terms.show.map(byId).filter(function (p) { return p && here(p) && !pairs.some(function (y) { return y.q === p; }) && !S.cart.some(function (l) { return (l.id === p.id || l.id.indexOf(p.id + '-x') === 0) && !S.keep[keyOf(l.id, l.zone)]; }); }).slice(0, 5);
    el.innerHTML = '<div class="sh-tmw">' + tmHtml('s') + '</div>' +
      '<ul class="sh-lines">' + groups().map(gHtml).join('') + '</ul>' +
      // (the extra for more in the cart, 3.12: what she has, „Reducere pentru 2 zone: -10% (-79 lei)”, and the next step, „Adaugă
      // încă o zonă sau un tratament și primești -15% la toate”, right under her cards; the total's own row below)
      (onlyCard ? '' : '<p class="sh-nx" data-t-nx' + (xHave(t.x) || xNext(t.x) ? '' : ' hidden') + '>' + I.spark + '<span><b data-t-nxa' + (xHave(t.x) ? '' : ' hidden') + '>' + esc(xHave(t.x)) + '</b><small data-t-nxb' + (xNext(t.x) ? '' : ' hidden') + '>' + esc(xNext(t.x)) + '</small></span></p>') +
      (onlyCard ? '<p class="sh-lab">Clinica ta</p><div class="seg sh-seg" role="radiogroup" aria-label="Clinica"><i class="sg-i" aria-hidden="true"></i>' +
        ['Timișoara', 'Arad'].map(function (c) { return '<button type="button" role="radio" data-city="' + c + '" aria-checked="' + (c === S.city) + '">' + c + '</button>'; }).join('') + '</div>' +
        '<p class="sh-note" data-cd-c hidden>Alege clinica, apoi plata.</p>' : '') +
      (PLANS ? '<p class="sh-lab">Planul tău, din ce ai ales</p><div class="sh-pks">' + planHtml(PLANS.rec, 'rec') + (PLANS.all ? planHtml(PLANS.all, 'all') : '') + '</div>' : '') +
      (packs.length ? '<p class="sh-lab">' + (PLANS ? 'Sau un singur pachet' : 'Poți alege pachetul') + '</p><div class="sh-pks">' + packs.map(packHtml).join('') + '</div>' : '') +
      (posters ? '<p class="sh-lab">Mai avantajos în pachet</p>' + posters : '') +
      (false ? '<p class="sh-lab">Merge super în combinație cu</p><div class="sh-rail">' + pairs.map(function (y) { return miniHtml(y.q, y.why, y.zone); }).join('') + '</div>' : '') +
      (common.length ? '<p class="sh-lab">Cele mai întâlnite probleme</p><div class="sh-rail">' + common.map(function (y) { return miniHtml(y.q, nameOf(y.q, y.c[2]), y.c[2], y.c[0]); }).join('') + '</div><a class="sh-link" href="' + OFFERS + '">Vezi toate ofertele' + I.chev + '</a>' : '') +
      // (the extra for more in the cart, 3.12: its own row, „Reducere pentru 2 zone: -10%” and -79 lei)
      (onlyCard ? '' : '<div class="sh-stack sh-card">' + (t.saved > 0 ? '<div><span>Preț normal</span><s data-t-full>' + lei(t.full) + '</s></div>' : '') +
        (t.full > t.sub ? '<div class="sv"><span data-t-pct>Reduceri de Crăciun -' + tlPct(t) + '%</span><span data-t-saved>-' + lei(t.full - t.sub) + '</span></div>' : '') +
        '<div class="sv" data-t-x' + (t.x.off > 0 ? '' : ' hidden') + '><span data-t-xl>' + esc(xLab(t.x)) + '</span><span data-t-xv>-' + lei(t.x.off) + '</span></div>' +
        '<div class="tot"><span>Total</span><b data-t-amount>' + lei(t.amount) + '</b></div></div>') +
      (t.saved > 0 ? '<p class="sh-save">' + I.tag + '<span data-t-save>Economisești ' + lei(t.saved) + '</span></p>' : '') +
      (onlyCard ? '' : '<p class="sh-gnext" data-t-g' + (giftLine(t) ? '>' + giftLine(t) : ' hidden>') + '</p>') +
      '<p class="sh-fine">' + (onlyCard ? 'Plata online, cu cardul bancar. Cardul de Sărbători îți vine pe WhatsApp după plată.' : (twoOn() && !t.cards.length ? (bfOn() ? 'Plătești online sau la clinică. Online, încă -10% din prețul redus.' : 'Plătești online sau la clinică, același preț.')
        : 'Plata doar online, cu cardul. Programarea se confirmă după plată.' + (t.cards.length && !mixOn() ? ' Cardul de Sărbători îl plătești imediat după.' : ''))) + '</p>';
    if (window.C360Arrows) window.C360Arrows(el);
    if (onlyCard) thumbAll();
    foot('<div class="sh-ft-t"><small data-ft-n>' + ftN(t) + '</small><b><span data-ft-a>' + lei(t.amount) + '</span>' + (t.saved > 0 ? '<s data-ft-f>' + lei(t.full) + '</s>' : '') + '</b></div>' +
      (onlyCard ? '<button type="button" class="sh-go" data-cardpay>Spre plată' + I.arrow + '</button>' : '<button type="button" class="sh-go" data-go="when">Continuă' + I.arrow + '</button>'));
    // what did not fit in this order (more than 12 zones and treatments), said here once
    if (S.cap) { S.cap = 0; capSay(); }
  }
  function cartSoft(key) {
    var el = pane('cart'), li = el && $$('.sh-li', el).filter(function (x) { return x.getAttribute('data-line') === key; })[0], l = lineByKey(key);
    if (!li) { paneCart(); return; }
    if (!l) {
      if (reduce || !li.animate) { paneCart(); return; }
      li.style.overflow = 'hidden';
      li.animate([{ opacity: 1, transform: 'none', height: li.offsetHeight + 'px' }, { opacity: 0, transform: 'scale(.96)', height: '0px', paddingTop: '0px', paddingBottom: '0px', marginTop: '-10px' }], { duration: 380, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' }).onfinish = paneCart;
      return;
    }
    var p = byId(l.id), q = l.qty, t = totals(), zp = zpr(p, l.zone || '');
    roll($('.pz b', li), lei(zp.a * q)); $('.pz s', li).textContent = lei(zp.f * q);
    $('.sh-li-b small', li).textContent = p.bundle ? p.inc : lei(perSes(p)) + ' / ședință';
    var rc = $('.sh-rec', li), rh = recHtml({ p: p, qty: q, zone: l.zone, key: key });
    if (rc) rc.remove();
    if (rh) li.insertAdjacentHTML('beforeend', rh);
    stepPaint($('.sh-step', li), q, 0);
    sumPaint(el, t);
  }
  function mainLine() { return totals().tl.slice().sort(function (a, b) { return b.p.full - a.p.full; })[0]; }
  // her first visit, as the server books it (api/_lib/shop.js quote main): the dearest line and the other zones of its card, one
  // session on each zone, at most 90 minutes like a Full Body (the desk plans the rest)
  function firstVisit() {
    var tl = totals().tl, m = tl.slice().sort(function (a, b) { return b.p.full - a.p.full; })[0];
    if (!m) return null;
    var g = groups(tl).filter(function (y) { return y.lines.indexOf(m) > -1; })[0];
    var sum = g.lines.reduce(function (s, x) { return s + (x.p.minutes || 0); }, 0);
    return { m: m, g: g, min: Math.max(m.p.minutes || 0, Math.min(90, sum)) };
  }
  function whenLine() { if (!S.city) return 'Alege clinica'; if (clashOf().length) return 'Alege ce faci mai sus'; if (!S.time || !S.date) return 'Alege ziua și ora'; var x
 = new Date(S.date + 'T12:00:00'); return WDL[x.getDay()].replace(/^./, function (c) { return c.toUpperCase(); }) + ' ' + x.getDate() + ' ' + MOS[x.getMonth()] + ', ' + S.time; }
  // the clinic first (none chosen: she picks, nothing is preselected), then the day and the hour; the first visit is one line
  function paneWhen() {
    if (packNorm()) changed();
    var el = pane('when'), m = mainLine();
    if (!m) { go('cart'); return; }
    S.city = cityNow(); save();
    fev('checkout');
    px('InitiateCheckout', { value: totals().amount, currency: 'RON', num_items: totals().n });
    S.visit = 'first';
    el.innerHTML = '<p class="sh-lab" style="margin-top:10px">Clinica</p><div class="seg sh-seg" role="radiogroup" aria-label="Clinica"><i class="sg-i" aria-hidden="true"></i>' +
      ['Timișoara', 'Arad'].map(function (c) { return '<button type="button" role="radio" data-city="' + c + '" aria-checked="' + (c === S.city) + '">' + c + '</button>'; }).join('') + '</div>' +
      '<p class="sh-addr" data-addr' + (S.city ? '' : ' hidden') + '>' + I.pin + '<span>' + esc(ADDR[S.city] || '') + '</span></p>' +
      '<p class="sh-note" data-pick-c' + (S.city ? ' hidden' : '') + '>Alege clinica și îți arătăm orele libere.</p>' +
      '<p class="sh-note" data-only hidden></p><div data-clash hidden></div>' +
      '<div data-wh' + (S.city ? '' : ' hidden') + '>' +
      // no free consultation any more (the owner, 25.11): her first visit is her first session
      '<p class="sh-note" data-visit-n>' + esc(visitNote()) + '</p>' +
      '<p class="sh-lab">Ziua</p><div data-days><div class="sh-wait">Caut orele libere…</div></div><div data-slots></div></div>';
    foot('<div class="sh-ft-t"><small data-ft-c>' + esc(S.city ? 'Centrul360 ' + S.city : 'Clinica') + '</small><b class="sm" data-when>' + esc(whenLine()) + '</b></div><button type="button" class="sh-go" data-go="pay" disabled>Spre plată' + I.arrow + '</button>');
    whenSync();
  }
  // the visit starts with a consultation, then the treatment (the owner, 3.12 seara: „să scrie că se programează inițial la consultație, după se face procedura”)
  function visitNote() { var f = firstVisit(); return 'Te programezi întâi la consultație: specialista îți vede zona și îți spune ce se potrivește. După consultație se face procedura' + (f ? ' (' + gName(f.g) + ', ' + f.min + ' min).' : '.'); }
  // after the clinic changed or a line went: the address, what her clinic does not do, the hours
  function whenSync() {
    var el = pane('when');
    if (!el || S.step !== 'when') return;
    if (!mainLine()) { go('cart'); return; }
    var bad = clashOf(), ok = !!S.city && !bad.length;
    var ad = $('[data-addr]', el); if (ad) { ad.hidden = !S.city; $('span', ad).textContent = ADDR[S.city] || ''; }
    var pc = $('[data-pick-c]', el); if (pc) pc.hidden = !!S.city;
    // why this clinic (the cart has what only it does)
    // (a procedure with all its zones is one name, as on its card)
    var only = ok ? gLabels(groups(lines().filter(function (x) { return x.p.cities.length === 1; }))) : [];
    var on1 = $('[data-only]', el); if (on1) { on1.hidden = !only.length; on1.textContent = only.length ? only.join(', ') + (only.length === 1 ? ' se face' : ' se fac') + ' doar în ' + S.city + '.' : ''; }
    var cl = $('[data-clash]', el);
    if (cl) {
      var to = fixCity(), bg = groups(bad), one = bg.length === 1;
      cl.hidden = !bad.length;
      cl.innerHTML = bad.length ? '<div class="sh-clash sh-card"><p><b>' + (one ? 'Se face doar în ' : 'Se fac doar în ') + esc(bad[0].p.cities[0]) + '</b>' + (one ? 'Tratamentul de mai jos nu se face' : 'Tratamentele de mai jos nu se fac') + ' în ' + esc(S.city) + '.</p><ul>' +
        bg.map(function (g) { return '<li><span>' + esc(gLabel(g)) + '</span><button type="button" class="sh-rm" data-rm="' + esc(g.card ? g.lines[0].key : g.key) + '">Scoate</button></li>'; }).join('') + '</ul>' +
        (to ? '<button type="button" class="sh-go l" data-city-to="' + esc(to) + '">Schimbă pe ' + esc(to) + '</button>' : '') + '</div>' : '';
    }
    var wh = $('[data-wh]', el);
    if (wh) { var was = wh.hidden; wh.hidden = !ok; if (was && ok) thumb($('.sh-vis', wh), true); }
    var vn = $('[data-visit-n]', el); if (vn) vn.textContent = visitNote();
    var fc = $('[data-ft-c]', sheet); if (fc) fc.textContent = S.city ? 'Centrul360 ' + S.city : 'Clinica';
    if (ok) days();
    whenFoot();
  }
  // a day tapped: its hours come into sight (on a small phone they are under the fold)
  function slotsInView() {
    var el = pane('when'), sl = el && $('[data-slots]', el);
    if (!sl || !sl.firstChild) return;
    var r = sl.getBoundingClientRect(), pr = el.getBoundingClientRect(), d = Math.min(r.bottom - pr.bottom + 16, r.top - pr.top - 8);
    if (d > 0) { try { el.scrollBy({ top: d, behavior: reduce ? 'auto' : 'smooth' }); } catch (e) { el.scrollTop += d; } }
  }
  var daysKey = '';
  function days() {
    var f = firstVisit(), m = f && f.m, el = pane('when');
    if (!m) return;
    var k = S.city + '|' + S.visit + '|' + (S.visit === 'first' ? m.p.ref + '|' + f.min : '');
    if (k !== daysKey) { daysKey = k; S.days = null; S.date = ''; S.time = ''; }
    if (S.days) { drawDays(); return; }
    var box = $('[data-days]', el); if (box) box.innerHTML = '<div class="sh-wait">Caut orele libere…</div>';
    var sl = $('[data-slots]', el); if (sl) sl.innerHTML = '';
    var url = '/api/booking?city=' + encodeURIComponent(S.city) + (S.visit === 'consult' ? '&service=consult' : '&service=custom&treatment=' + encodeURIComponent(m.p.ref) + (f.min ? '&minutes=' + f.min : ''));
    fetch(url, { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (d) {
      if (k !== daysKey) return;
      S.days = (d && d.on && d.days) || [];
      drawDays();
    }, function () { var x = $('[data-days]', el); if (x) x.innerHTML = '<div class="sh-alert">Nu am putut încărca orele. Verifică internetul și încearcă din nou.</div>'; });
  }
  function drawDays() {
    var el = pane('when'), box = $('[data-days]', el);
    if (!box) return;
    var list = (S.days || []).slice(0, 21), open = list.filter(function (d) { return d.slots && d.slots.length; });
    if (!open.length) { box.innerHTML = '<div class="sh-alert">Nu mai sunt ore libere online în zilele următoare. Încearcă cealaltă variantă de mai sus.</div>'; $('[data-slots]', el).innerHTML = ''; whenFoot(); return; }
    if (!S.date || !open.some(function (d) { return d.date === S.date; })) S.date = open[0].date;
    var keep = $('.sh-days', box), sl = keep ? keep.scrollLeft : 0;
    box.innerHTML = '<div class="sh-days" role="radiogroup" aria-label="Ziua">' + list.map(function (d) {
      var x = new Date(d.date + 'T12:00:00');
      return '<button type="button" role="radio" data-day="' + d.date + '" aria-checked="' + (d.date === S.date) + '"' + (d.slots && d.slots.length ? '' : ' disabled') + ' aria-label="' + esc(nice(d.date)) + '"><small>' + WD[x.getDay()] + '</small><b>' + x.getDate() + '</b><em>' + MOS[x.getMonth()] + '</em></button>';
    }).join('') + '</div>';
    if (sl) $('.sh-days', box).scrollLeft = sl;
    var day = list.filter(function (d) { return d.date === S.date; })[0];
    if (S.time && day.slots.indexOf(S.time) < 0) S.time = '';
    $('[data-slots]', el).innerHTML = '<p class="sh-lab">Ora · ' + esc(nice(S.date)) + '</p><div class="sh-slots" role="radiogroup" aria-label="Ora">' + day.slots.map(function (t) { return '<button type="button" role="radio" data-time="' + t + '" aria-checked="' + (t === S.time) + '">' + t + '</button>'; }).join('') + '</div>';
    whenFoot();
  }
  function whenFoot() { var w = $('[data-when]', sheet); if (w) w.textContent = whenLine(); var b = $('[data-go="pay"]', sheet); if (b) b.disabled = !S.time || !S.city || clashOf().length > 0; pulse(); }
  function nice(date) { var x = new Date(date + 'T12:00:00'); return WDL[x.getDay()] + ' ' + x.getDate() + ' ' + MO[x.getMonth()]; }

  var payP = null;
  function payScript() {
    if (window.C360Pay) return Promise.resolve(window.C360Pay);
    if (!payP) payP = new Promise(function (ok, no) { var s = document.createElement('script'); s.src = '/c360-pay.js'; s.async = true; s.onload = function () { return window.C360Pay ? ok(window.C360Pay) : no(); }; s.onerror = function () { payP = null; no(); }; document.head.appendChild(s); });
    return payP;
  }
  function release() {
    var h = S.hold; S.hold = null;
    if (h) fetch('/api/booking', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ release: h.id, key: h.key }) }).catch(function () {});
  }
  // the deposit that keeps the cart's price (api/_lib/shop.js DEPOSIT; the server's sum is the one paid)
  // off since 26.11 (the owner: „vreau înapoi cu plata integral”): the whole sum is paid online, no choice shown
  var DEPOSIT = 49, DEPOSIT_ON = false;
  // ==== the pay step, 4.12 (the owner: in two days 6 people from the ads reached the payment on their phones, inside Facebook's
  // and Instagram's own browsers, and did not pay). Three things, all on this step only:
  //   1. a few reasons to trust it, by what is in the cart, under the button (proofHtml)
  //   2. never by default, only when she clearly cannot pay (refused twice, or once with an error, or 3 minutes on a payment she
  //      started): „Nu merge plata?” (clinicOffer): in an app's browser first the same order in the phone's browser (browserGo),
  //      then the hour booked now, to pay at the clinic, then „Mai încerc cu cardul”
  // her treatment's real before / after: only the approved cases of the site's results (catalog 02, 05, 08, 11, 16, 23, 24, 35,
  // 37, 39), each with its own words; a treatment without one shows none
  var CASES = {
    '02': ['cazul-02-hifu-gusa', 'HIFU gușă', '1 ședință', 1391, 1400], '05': ['cazul-05-liposonix-solduri', 'Liposonix șolduri', '1 ședință', 1400, 944],
    '08': ['cazul-08-pachet-mini-belly', 'Liposonix + EMS, abdomen', '1 Liposonix + 4 EMS', 1287, 1400], '11': ['cazul-11-facial-restart-arad', 'Tratament Restart', '1 ședință', 1400, 944],
    '16': ['cazul-16-hifu-gusa-tm-4', 'HIFU gușă și contur', '1 ședință', 1283, 1400], '23': ['cazul-23-hifu-periocular-tm', 'HIFU periocular', '1 ședință', 1400, 946],
    '24': ['cazul-24-hifu-gat-arad', 'HIFU gât', '1 ședință', 1400, 946], '37': ['cazul-37-rf-sculpt-tm-2', 'Red Sculpt gușă', '3 ședințe', 1400, 945],
    '39': ['cazul-39-hifu-abdomen-tm', 'HIFU abdomen', '1 ședință', 1400, 946],
  };
  // the treatment (and its zone, where the site has that zone's case) → its case; '' : the treatment's own
  var PROOF = { hifu: { 'Gușă': '02', 'Contur mandibular': '16', 'Gât': '24', 'Zona ochilor (laba gâștei)': '23', '': '02' }, liposonix: { 'Flancuri': '05', 'Abdomen inferior': '08', 'Abdomen superior': '08', '': '05' },
    ems: { 'Abdomen': '08', '': '08' }, radiofrecventa: { '': '37' }, 'hifu-corp': { '': '39' }, restart: { '': '11' } };
  // each clinic's own Google rating, as the treatment pages show it (v2/pp.js)
  var RATE = { 'Timișoara': ['4,9', 210], Arad: ['5,0', 153] };
  var LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>';
  function caseOf(x) {
    var p = noPack(x.p), ids = p.bundle ? (p.for || []) : [p.base || p.id];
    for (var i = 0; i < ids.length; i++) { var m = PROOF[ids[i]]; if (m) return CASES[m[x.zone] || m['']] ? m[x.zone] || m[''] : ''; }
    return '';
  }
  // two benefits of the dearest treatment in the cart, the shop's own words for it (a package: its treatment's)
  function goodOf(x) {
    var p = noPack(x.p);
    if (p.bundle) { var f = byId((p.for || [])[0]); if (f && f.b) p = f; }
    return (p.b || []).slice(0, 2);
  }
  function proofHtml(pl, city) {
    var ls = pl.filter(function (x) { return !x.p.card; }).sort(function (a, b) { return b.p.full - a.p.full; });
    if (!ls.length) return '';
    var k = '', r = RATE[city] || RATE['Timișoara'];
    for (var i = 0; i < ls.length && !k; i++) k = caseOf(ls[i]);
    var c = k && CASES[k], good = goodOf(ls[0]);
    return '<div class="sh-proof" aria-label="De ce e sigur">' +
      (c ? '<button type="button" class="sh-proof-pic" data-proof aria-label="Mărește rezultatul: ' + esc(c[1]) + '" aria-expanded="false" style="--ar:' + (c[3] / c[4]).toFixed(3) + '"><img src="/brand_asset/catalog/' + c[0] + '-800.webp" alt="Înainte și după: ' + esc(c[1]) + ', ' + esc(c[2]) + '" loading="lazy" decoding="async" width="' + c[3] + '" height="' + c[4] + '"><small><span>Rezultat real</span><span>' + esc(c[1]) + ' · ' + esc(c[2]) + '</span></small></button>' : '') +
      '<div class="sh-proof-t"><p class="sh-proof-r" aria-label="' + r[0] + ' din 5 pe Google, ' + r[1] + ' recenzii, Centrul360 ' + esc(city || 'Timișoara') + '"><span class="st" aria-hidden="true">★★★★★</span><b>' + r[0] + '</b> pe Google · ' + esc(city || 'Timișoara') + '</p>' +
      (good.length ? '<ul>' + good.map(function (g) { return '<li>' + I.check + '<span>' + esc(g) + '</span></li>'; }).join('') + '</ul>' : '') + '</div>' +
      '<p class="sh-proof-f">' + LOCK + '<span>' + (twoOn() ? 'Plata online e securizată prin myPOS.' : 'Plată securizată myPOS, doar cu cardul.') + ' Nu poți ajunge? Ne anunți din timp și mutăm ora.</span></p></div>';
  }
  // the picture grows into the block where it is, and back (the owner's „Tap. Don't cut. Carry.”)
  function proofZoom(b) {
    var box = b.closest('.sh-proof'); if (!box) return;
    var a = b.getBoundingClientRect(), on = !box.classList.contains('big');
    box.classList.toggle('big', on); b.setAttribute('aria-expanded', String(on));
    if (reduce || !b.animate) return;
    var z = b.getBoundingClientRect();
    b.animate([{ transform: 'translate(' + (a.left - z.left) + 'px,' + (a.top - z.top) + 'px) scale(' + (a.width / z.width) + ',' + (a.height / z.height) + ')' }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
  }
  // ---- an app's own browser (Facebook, Instagram): the payment often stalls there (its pages, the bank's 3-D Secure, the bank's
  // app; 4.12: half of the unpaid tries were in it). Offered only inside „Nu merge plata?” (the owner, 4.12: nothing extra on the
  // pay page), its first button: the same order in the phone's browser, her saved checkout (/api/pay-go?w=, the order's own link,
  // api/_lib/pay.js resumeLink), the same lines, the same price. Never „mai sigur” (the owner: it sounds like a scam), no Apple Pay /
  // Google Pay promised (myPOS's payment request page does not document them).
  // Android: Chrome, by an intent (the link itself when Chrome is not there). iPhone: no link can leave the app for sure, so the
  // link is copied and the page's own address becomes the order's link for a while, so the app's „••• → Deschide în Safari”
  // opens the same order (WKWebView's address follows history.replaceState); back to the shop's address when the sheet closes
  var UA = navigator.userAgent || '';
  var IN_FBIG = /FBAN|FBAV|FB_IAB|FBIOS|Instagram/.test(UA), IOS = /iPhone|iPad|iPod/.test(UA), ANDROID = /Android/.test(UA);
  var inAppOn = function () { return IN_FBIG && (IOS || ANDROID); };
  var BROWSER = ANDROID ? 'Chrome' : 'Safari';
  var payPost = function (b) { return fetch('/api/pay', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }).then(function (r) { return r.json(); }, function () { return { error: 'net' }; }); };
  function copyText(t) {
    try { if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return copyOld(t); }); } catch (e) { /* the old way */ }
    return Promise.resolve(copyOld(t));
  }
  function copyOld(t) { try { var a = document.createElement('textarea'); a.value = t; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;top:0;left:0;opacity:0'; document.body.appendChild(a); a.select(); var ok = document.execCommand('copy'); a.remove(); return ok; } catch (e) { return false; } }
  var addrWas = '';
  function addrBack() { if (!addrWas) return; try { history.replaceState(history.state, '', addrWas); } catch (e) { /* fine */ } addrWas = ''; }
  function addrTo(url) { try { var u = new URL(url); if (u.origin !== location.origin) return; if (!addrWas) addrWas = location.pathname + location.search + location.hash; history.replaceState(history.state, '', u.pathname + u.search); } catch (e) { /* another site's link, an old browser */ } }
  // her name and phone: the pay step's fields (the order's own, saved by c360-pay.js), else what this device gave
  function payWho() {
    var el = pane('pay'), nm = el && $('[name="cp-name"]', el), ph = el && $('[name="cp-phone"]', el), me = null;
    try { me = JSON.parse(localStorage.getItem('c360-book-me') || 'null'); } catch (e) { /* none */ }
    var name = nm && nm.value.trim() ? nm.value.trim() : (me && me.name) || '', phone = ph && ph.value.trim() ? ph.value.trim() : (me && me.phone) || '';
    return { name: name, phone: phone };
  }
  function browserGo(btn, box, o) {
    var say = $('[data-clinic-bsay]', box);
    var tell = function (h) { say.innerHTML = h; };
    var w = payWho();
    if (w.name.length < 2 || w.phone.replace(/\D/g, '').length < 9) { tell('Scrie întâi numele și telefonul la plată.'); return; }
    btn.disabled = true; btn.classList.add('busy');
    payPost({ action: 'contact', orderId: o.orderId, key: o.key, name: w.name, phone: w.phone, notice: 'whatsapp-confirmation' }).then(function (c) {
      if (c && c.error) return c;
      try { localStorage.setItem('c360-book-me', JSON.stringify({ name: w.name, phone: w.phone })); } catch (e) { /* private mode */ }
      return payPost({ action: 'resume', orderId: o.orderId, key: o.key });
    }).then(function (r) {
      btn.disabled = false; btn.classList.remove('busy');
      if (!r || !r.url || !/^https:\/\//.test(r.url)) { tell(r && r.error === 'bad_phone' ? 'Numărul de telefon nu pare corect.' : r && r.error === 'already_paid' ? 'Comanda e deja plătită.' : 'Nu am putut pregăti linkul. Încearcă din nou într-o clipă.'); return; }
      S.inApp = Date.now();
      addrTo(r.url);
      if (ANDROID) {
        payPost({ action: 'trace', orderId: o.orderId, key: o.key, step: 'popup', code: 'tap-android' });
        location.href = 'intent://' + r.url.replace(/^https:\/\//, '') + '#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(r.url) + ';end';
        tell('Se deschide în Chrome. Dacă nu se deschide, apasă ⋮ sus, apoi Deschide în Chrome.');
        return;
      }
      payPost({ action: 'trace', orderId: o.orderId, key: o.key, step: 'popup', code: 'tap-ios' });
      copyText(r.url).then(function (ok) {
        btn.classList.add('done'); btn.innerHTML = I.check + (ok ? 'Linkul e copiat' : 'Linkul e gata');
        tell('Apasă <b>•••</b> sus, apoi <b>Deschide în Safari</b>.');
      });
    });
  }
  // ---- „Nu merge plata?”: never by default. Her card refused twice, or once with an error, or 3 minutes on a payment she started
  // without it passing. Inside Facebook's or Instagram's browser its first button is the phone's browser (above); then the hour she
  // chose booked now, to pay at the clinic (api/_lib/pay.js shopToClinic), at the usual price (the online price is for paying
  // online, as the slip's „plătesc în clinică”), asked first without booking (dry: the hour still hers, the price), so the sheet
  // only says what is true; then „Mai încerc cu cardul”. Once per order; each step on the order's trace
  var WAIT_PAY = 3 * 60e3;
  function payTrouble(x) {
    var o = S.payOrder; if (!o || !x) return;
    if (x.type === 'started') { if (!S.payStart) S.payStart = Date.now(); clearTimeout(S.payTimer); S.payTimer = setTimeout(payLate, WAIT_PAY + 500); return; }
    if (x.type === 'refused') { S.payBad = (S.payBad || 0) + 1; if (x.hard || S.payBad >= 2) clinicOffer(x.hard ? 'hard' : 'refused', o); }
  }
  function payLate() {
    var o = S.payOrder;
    if (!o || !S.payStart || Date.now() - S.payStart < WAIT_PAY || document.hidden || S.inApp) return;
    if (sheetOn && S.step === 'pay') clinicOffer('time', o);
  }
  // back on the page (the app's browser kept it, or she came back from myPOS's page): the 3 minutes are counted from her tap
  addEventListener('pageshow', function () { setTimeout(payLate, 400); });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) setTimeout(payLate, 400); });
  // the page opened again after myPOS's page (c360-pay.js resume: her tap's order still open): the same offer, on its own
  addEventListener('c360:pay-pending', function (e) {
    var d = e && e.detail; if (!d || !d.orderId || !d.key) return;
    var left = WAIT_PAY - (Date.now() - (Number(d.at) || 0));
    setTimeout(function () { if (!document.hidden && !(sheetOn && S.step === 'done')) clinicOffer('time', { orderId: d.orderId, key: d.key, title: d.title }); }, Math.max(0, left));
  });
  var clinicSaid = {};
  function clinicOffer(why, o) {
    // (once per order on a page; „Mai încerc cu cardul” keeps it away for this visit)
    if (!o || clinicSaid[o.orderId] || ss.get('c360-clinic-no-' + o.orderId)) return;
    clinicSaid[o.orderId] = 1;
    var app = inAppOn();
    payPost({ action: 'clinic', orderId: o.orderId, key: o.key, dry: true, why: why }).then(function (d) {
      // the hour no longer to be had (taken, too close): in an app's browser the phone's browser is still offered, else nothing
      var hour = !!(d && d.ok && d.date);
      if (!hour && !app) { delete clinicSaid[o.orderId]; return; }
      var inSheet = sheetOn && S.step === 'pay' && S.payOrder && S.payOrder.orderId === o.orderId;
      var host = inSheet ? sheet : document.body;
      var old = $('.sh-clinic', host); if (old) old.remove();
      var box = document.createElement('div');
      box.className = 'sh-clinic' + (inSheet ? '' : ' alone') + (app ? ' app' : '');
      box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'shCl');
      var card = hour ? '<div class="sh-sum sh-card"><div><i>' + I.cal + '</i><span><b>' + esc(nice(d.date).replace(/^./, function (c) { return c.toUpperCase(); })) + ', ora ' + esc(d.time) + '</b><small>Centrul360 ' + esc(d.city) + ' · ' + esc(ADDR[d.city] || '') + '</small></span></div>' +
        '<div><i>' + I.bag + '</i><span><b>La clinică plătești ' + lei(d.amount) + '</b><small>' + (d.offer ? 'Prețul ofertei rămâne al tău.' : 'Prețul obișnuit. Reducerea rămâne doar pentru plata online.') + '</small></span></div></div>' : '';
      var say = '<div class="sh-clinic-say" data-clinic-say hidden></div>';
      var clinicBtn = '<button type="button" class="sh-go' + (app ? ' sec' : '') + '" data-clinic-go>Rezerv acum, plătesc la clinică</button>';
      var noBtn = '<button type="button" class="sh-go l" data-clinic-x>Mai încerc cu cardul</button>';
      box.innerHTML = '<div class="sh-clinic-bg" data-clinic-x></div><div class="sh-clinic-p"><i class="sh-clinic-h" aria-hidden="true"></i><h3 id="shCl">Nu merge plata?</h3>' +
        (app
          // Facebook / Instagram: the phone's browser first, then the clinic, then the card again
          ? '<div class="sh-clinic-o"><button type="button" class="sh-go" data-clinic-browser>Încearcă din nou în ' + BROWSER + '</button><p class="sh-clinic-n" data-clinic-bsay>Aceeași comandă, același preț.</p></div>' +
            (hour ? '<div class="sh-clinic-o">' + card + say + clinicBtn + '<p class="sh-clinic-n">Îți păstrăm ora.</p></div>' : '') + noBtn
          : '<p>Îți păstrăm ora: rezervi acum și plătești la clinică.</p>' + card + say + clinicBtn + noBtn) + '</div>';
      host.appendChild(box);
      void box.offsetWidth; box.classList.add('on');
      if (app) payPost({ action: 'trace', orderId: o.orderId, key: o.key, step: 'popup', code: 'browser-' + (ANDROID ? 'chrome' : 'safari') });
      var shut = function () { addrBack(); box.classList.remove('on'); setTimeout(function () { box.remove(); }, 450); };
      box.addEventListener('click', function (e) {
        if (e.target.closest('[data-clinic-x]')) { ss.set('c360-clinic-no-' + o.orderId, '1'); payPost({ action: 'trace', orderId: o.orderId, key: o.key, step: 'clinic', code: 'no' }); shut(); return; }
        var bb = e.target.closest('[data-clinic-browser]'); if (bb) { browserGo(bb, box, o); return; }
        var b = e.target.closest('[data-clinic-go]'); if (!b) return;
        b.disabled = true; b.textContent = 'Rezerv…';
        payPost({ action: 'trace', orderId: o.orderId, key: o.key, step: 'clinic', code: 'tap' });
        payPost({ action: 'clinic', orderId: o.orderId, key: o.key }).then(function (r) {
          if (!r || !r.ok) {
            b.disabled = false; b.textContent = 'Rezerv acum, plătesc la clinică';
            var s = $('[data-clinic-say]', box);
            s.textContent = clinicErr(r);
            s.hidden = false; return;
          }
          shut();
          clinicBooked(r, o, inSheet);
        });
      });
    });
  }
  // why the hour could not be booked to pay at the clinic, in her words
  function clinicErr(r) {
    return r && r.error === 'taken' ? 'Ora tocmai s-a ocupat. Alege altă oră, din pasul de dinainte.' : r && r.error === 'expired' ? 'Ora e prea aproape. Alege altă oră, din pasul de dinainte.' : r && r.error === 'missing_contact' ? 'Scrie numele și telefonul la plată, apoi încearcă din nou.' : 'Nu am putut rezerva. Încearcă din nou într-o clipă.';
  }
  // booked to pay at the clinic („Nu merge plata?”, or the pay step's second way): the payment on this page stops, the cart is
  // done, her done screen says she pays at the clinic (the price the server booked: the offer's with the two ways)
  function clinicBooked(r, o, inSheet) {
    try { localStorage.removeItem('c360-pay-pending'); } catch (x) { /* private mode */ }
    clearTimeout(S.payTimer); S.payStart = 0;
    try { if (window.C360Pay && window.C360Pay.close) window.C360Pay.close(); } catch (x) { /* nothing running */ }
    S.hold = null; S.cart = S.cart.filter(function (l) { return cardTier(l.id); }); save(); S.time = ''; S.days = null; daysKey = '';
    S.paid = { clinic: true, offer: !!r.offer, full: r.full, amount: r.amount, date: r.date, time: r.time, city: r.city, lines: inSheet && S.payWords ? S.payWords : [String(o.title || '').replace(/^Comandă online\s*[:·]\s*/i, '')], visit: S.visit, orderId: o.orderId, key: o.key };
    if (inSheet) { S.payRun = null; go('done'); } else openSheet('done');
    changed(); repaintAll();
  }
  function panePay() {
    if (packNorm()) changed();
    var el = pane('pay'), t = totals(), mine = {};
    S.payRun = mine;
    foot('');
    if (!t.tl.length) { if (t.cards.length && S.city) payCard(el, t.cards[0], mine); else go('cart'); return; }
    // what this payment holds: the treatments, and the card when the server takes them together
    var mix = mixOn() && t.cards.length > 0, pl = mix ? t.lines : t.tl;
    // (the extra for more in the cart, 3.12: the treatments' own, never the card's)
    var px0 = extraOf(pl);
    t = { lines: pl, x: px0, amount: pl.reduce(function (s, x) { return s + x.pr * x.qty; }, 0) - px0.off, full: pl.reduce(function (s, x) { return s + x.fu * x.qty; }, 0) };
    // its words: one per card, as the cart shows them („HIFU Gușă + Gât”); the server's lines stay one per zone
    var ws = gLabels(groups(pl));
    // „Rezerv cu avans” (the owner, 26.11: new clients reached the payment and did not pay the whole treatment online): 49 lei now,
    // the price kept, the rest at the clinic (api/_lib/shop.js DEPOSIT); the first choice. Not with the card in the cart
    var canDep = DEPOSIT_ON && !mix && t.amount > DEPOSIT, dep = canDep && S.payFull !== true, rest = t.amount - DEPOSIT;
    var modes = canDep ? '<div class="sh-paymode" role="radiogroup" aria-label="Cum plătești">' +
      '<button type="button" role="radio" class="sh-pm sh-card' + (dep ? ' on' : '') + '" aria-checked="' + dep + '" data-paymode="dep"><i></i><span><b>Rezerv cu ' + lei(DEPOSIT) + ' avans</b><small>Prețul de ' + lei(t.amount) + ' rămâne al tău. Restul de ' + lei(rest) + ' îl plătești la clinică.</small></span></button>' +
      '<button type="button" role="radio" class="sh-pm sh-card' + (dep ? '' : ' on') + '" aria-checked="' + !dep + '" data-paymode="full"><i></i><span><b>Plătesc tot acum, ' + lei(t.amount) + '</b><small>La clinică nu mai plătești nimic.</small></span></button></div>' : '';
    // the two ways (4.12): not with the deposit, nor with the Card de Sărbători paid in the same payment (it is paid online). Both
    // ways in sight on a phone: what she booked in one row (the day, the hour, the clinic, what), the address on the done screen
    var two = twoOn() && !dep && !mix;
    // paying online while the offer runs: EXTRA % less (George 9.12), at the clinic the offer price
    var xOn = two && bfOn(), xAmt = lessX(t.amount);
    el.innerHTML = (two ? '<div class="sh-sum sh-card sh-sum1"><div><i>' + I.cal + '</i><span><b>' + esc(nice(S.date).replace(/^./, function (c) { return c.toUpperCase(); })) + ', ora ' + esc(S.time) + '</b><small>' + ws.map(esc).join(', ') + ' · ' + (S.visit === 'consult' ? 'Consultația gratuită · ' : '') + 'Centrul360 ' + esc(S.city) + '</small></span></div></div>'
      : '<div class="sh-sum sh-card"><div><i>' + I.cal + '</i><span><b>' + esc(nice(S.date).replace(/^./, function (c) { return c.toUpperCase(); })) + ', ora ' + esc(S.time) + '</b><small>' + (S.visit === 'consult' ? 'Consultația gratuită, 30 min' : 'Prima ședință') + ' · Centrul360 ' + esc(S.city) + '</small></span></div>' +
      '<div><i>' + I.bag + '</i><span><b>' + ws.map(esc).join('<br>') + '</b><small>' + esc(ADDR[S.city]) + '</small></span></div></div>') +
      modes + '<div data-pay><div class="sh-wait">Pregătesc plata…</div></div>' + proofHtml(pl, S.city);
    el.classList.toggle('two', two);
    // (the block says the payment is secured: the payment's own line under the button goes, one screen on a phone)
    el.classList.toggle('proof', !!$('.sh-proof', el));
    // (4.12: the order, what she started, what was refused: for the browser switch and the last resort)
    S.payOrder = null; S.payStart = 0; S.payBad = 0; S.inApp = 0; S.payWords = ws; clearTimeout(S.payTimer);
    fev('pay');
    var src = null; try { src = window.C360Src ? window.C360Src() : null; } catch (e) { /* none */ }
    var prevHold = S.hold; S.hold = null;
    var fail = function () { if (S.payRun === mine) $('[data-pay]', el).innerHTML = '<div class="sh-alert">Nu am putut porni plata. Verifică internetul și încearcă din nou.</div><button type="button" class="sh-go" data-go="when" style="margin-top:14px">Înapoi</button>'; };
    payScript().then(function (P) {
      return P.ready().then(function (on) {
        if (S.payRun !== mine) return;
        if (!on) { $('[data-pay]', el).innerHTML = '<div class="sh-alert">Plata online nu e pornită încă pe această pagină.</div>'; return; }
        var holdP = fetch('/api/shop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'hold', city: S.city, items: t.lines.filter(function (x) { return !x.p.card; }).map(function (x) { return { id: x.p.id, zone: x.zone, qty: x.qty }; }), card: mix ? { tier: totals().cards[0].p.card, qty: 1 } : undefined, deposit: dep, prev: prevHold ? prevHold.id : undefined, prevKey: prevHold ? prevHold.key : undefined, visit: S.visit, date: S.date, time: S.time, page: location.pathname, src: src, adc: window.C360_CONSENT === true ? 1 : 0 }) })
          .then(function (r) { return r.json(); }, function () { return { error: 'net' }; })
          .then(function (d) {
            if (S.payRun !== mine) { if (d && d.hold) fetch('/api/booking', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ release: d.hold.id, key: d.hold.key }) }).catch(function () {}); return Promise.reject({ code: 'gone' }); }
            if (!d || !d.hold) return Promise.reject({ code: (d && d.error) || 'net' });
            S.hold = d.hold;
            return d.hold.id;
          });
        var me = null; try { me = JSON.parse(localStorage.getItem('c360-book-me') || 'null'); } catch (e) { /* none */ }
        P.open({
          kind: 'shop', ref: holdP, city: S.city, page: location.pathname, mount: $('[data-pay]', el), payText: two ? (xOn ? 'Plătesc online ' + lei(xAmt) + ' →' : 'Plătesc online acum →') : 'Rezervă oferta →',
          // (George 10.12: the online price and the clinic's, side by side, clear)
          prices: xOn ? { clinic: t.amount, full: t.full } : null,
          payGift: xOn ? xBadge(t.amount) : '',
          alt: two ? { text: 'Rezerv acum, plătesc la clinică', note: xOn ? 'Plătești ' + lei(t.amount) + ' la clinică.' : 'Același preț, ' + lei(t.amount) + ', îl plătești la clinică.', busy: 'Rezerv…', onTap: function (c) {
            var o = { orderId: c.orderId, key: c.key, title: ws.join(' · ') };
            payPost({ action: 'trace', orderId: c.orderId, key: c.key, step: 'clinic', code: 'pick' });
            return payPost({ action: 'clinic', orderId: c.orderId, key: c.key, chosen: true }).then(function (r) {
              if (!r || !r.ok) return { said: clinicErr(r) };
              if (S.payRun === mine) clinicBooked(r, o, true);
              return { ok: true };
            });
          } } : null,
          preview: dep ? { amount: DEPOSIT, full: DEPOSIT, title: 'Avans · ' + ws.join(' · '), bonusText: 'Avans · restul de ' + lei(rest) + ' la clinică' }
            : { amount: xOn ? xAmt : t.amount, full: t.full, title: ws.join(' · '), bonusText: '-' + pctOf(t.full, t.amount + t.x.off) + '% Reduceri de Crăciun' + (xOn ? ', încă -' + EXTRA + '% online' : '') + (t.x.off > 0 ? ', -' + lei(t.x.off) + ' pentru ' + t.x.word : '') },
          contact: me && me.name ? { name: me.name, phone: me.phone } : undefined,
          onContact: function (c) { try { localStorage.setItem('c360-book-me', JSON.stringify({ name: c.name, phone: c.phone })); } catch (e) { /* private mode */ } },
          onOrder: function (r) { if (S.payRun === mine) S.payOrder = { orderId: r.orderId, key: r.key, title: ws.join(' · ') }; },
          onTrouble: function (x) { if (S.payRun === mine) payTrouble(x); },
          onError: function (code) {
            if (S.payRun !== mine || code === 'gone') return;
            if (code === 'sold_out') { $('[data-pay]', el).innerHTML = '<div class="sh-alert">Pachetele de epilare laser s-au terminat.</div><button type="button" class="sh-go" data-go="cart" style="margin-top:14px">Înapoi la coș</button>'; return; }
            if (code === 'taken') { S.time = ''; S.days = null; daysKey = ''; go('when'); setTimeout(function () { var w = pane('when'); if (w) w.insertAdjacentHTML('afterbegin', '<div class="sh-alert">Ora aleasă tocmai a fost ocupată. Alege, te rog, altă oră.</div>'); }, 300); return; }
            fail();
          },
          onPaid: function (r) {
            if (S.payRun !== mine) return;
            // a 990 lei deposit paid after the whole sum was refused (c360-pay.js, George 29.11): the rest is said, at the clinic
            var paidAmt = Number(r.amount) || 0, restAfter = paidAmt > 0 && paidAmt < (xOn ? xAmt : t.amount) ? Math.round(((xOn ? xAmt : t.amount) - paidAmt) * 100) / 100 : 0;
            S.paid = { amount: r.amount || (dep ? DEPOSIT : xOn ? xAmt : t.amount), rest: dep ? rest : restAfter, confirmed: r.confirmed, date: S.date, time: S.time, city: S.city, lines: ws, visit: S.visit, orderId: r.orderId, key: r.key, gift: null };
            S.hold = null; S.cart = mix ? [] : S.cart.filter(function (l) { return cardTier(l.id); }); save(); S.time = ''; S.days = null; daysKey = '';
            go('done'); changed(); repaintAll();
          },
        });
      });
    }, fail);
  }
  // the card alone, no hour to choose: its order (POST /api/card-sarbatori, as the card's page makes it) and the payment sheet in
  // this pane (c360-pay.js kind 'card'); the card, its codes and the WhatsApp come from the card's server after the payment
  function payCard(el, x, mine) {
    var tier = x.p.card, city = S.city, PMSG = { sold_out: 'Cardurile s-au terminat.', not_enough: 'Cardurile s-au terminat.', closed: 'Oferta cardului s-a încheiat.', too_many: 'Prea multe încercări. Încearcă din nou în câteva minute.', too_many_cards: 'Pe acest număr sunt deja multe carduri. Te sunăm noi.', missing_city: 'Alege clinica.' };
    el.innerHTML = '<div class="sh-sum sh-card"><div><i>' + I.bag + '</i><span><b>' + esc(x.p.name) + '</b><small>Plătești ' + lei(x.p.price) + '. Primești ' + lei(x.p.get) + ' pe tratamente.</small></span></div>' +
      '<div><i>' + I.pin + '</i><span><b>Centrul360 ' + esc(city) + '</b><small>' + esc(ADDR[city]) + '</small></span></div></div>' +
      '<div data-pay><div class="sh-wait">Pregătesc plata…</div></div>';
    var say = function (code) { if (S.payRun === mine) $('[data-pay]', el).innerHTML = '<div class="sh-alert">' + esc(PMSG[code] || 'Nu am putut porni plata. Verifică internetul și încearcă din nou.') + '</div><button type="button" class="sh-go" data-go="cart" style="margin-top:14px">Înapoi la coș</button>'; };
    var val = { content_name: x.p.name, content_ids: [x.p.id], content_type: 'product', value: x.p.price, currency: 'RON', num_items: 1 };
    var body = { embedded: true, preview: BASE === '/v2/', contactLater: true, tier: tier, qty: 1, pay: 'online', forWho: 'eu', phone: '', city: city, website: '', page: location.href, src: window.C360Src ? window.C360Src() : undefined };
    try { if (window.C360P && window.C360P.tok) body.ct = window.C360P.tok; } catch (e) { /* no token */ }
    if (window.C360_CONSENT === true) body.event_id = 'lead.' + Date.now().toString(36) + '.' + Math.random().toString(36).slice(2, 10);
    fev('pay'); px('InitiateCheckout', val);
    var lead = { val: val, eid: body.event_id };
    var order = fetch('/api/card-sarbatori', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }, function () { return { error: 'net' }; })
      .then(function (d) {
        if (S.payRun !== mine) return Promise.reject({ code: 'gone' });
        // the checkout switched off on the server: the card's PayLink, as on its page
        if (d && d.ok && d.link && !d.embedded) { location.href = d.link; return Promise.reject({ code: 'gone' }); }
        if (!(d && d.ok && d.id)) return Promise.reject({ code: (d && d.error) || 'net' });
        return d.id;
      });
    payScript().then(function (P) {
      return P.ready().then(function (on) {
        if (S.payRun !== mine) return;
        if (!on) { say('net'); return; }
        var me = null; try { me = JSON.parse(localStorage.getItem('c360-book-me') || 'null'); } catch (e) { /* none */ }
        P.open({
          kind: 'card', ref: order, city: city, page: location.href, mount: $('[data-pay]', el),
          preview: { amount: x.p.price, full: x.p.full, title: x.p.name + ' · ' + lei(x.p.get) + ' în tratamente', bonusText: tier === 9900 ? '−10% la plata online' : '' },
          contact: me && me.name ? { name: me.name, phone: me.phone } : {},
          onContact: function (c) {
            try { localStorage.setItem('c360-book-me', JSON.stringify({ name: c.name, phone: c.phone })); } catch (e) { /* private mode */ }
            if (lead) { try { if (window.fbq && window.C360_CONSENT) window.fbq('track', 'Lead', lead.val, lead.eid ? { eventID: lead.eid } : undefined); } catch (e) { /* no pixel */ } lead = null; }
          },
          onError: function (code) { if (code !== 'gone') say(code); },
          onPaid: function (r) {
            if (S.payRun !== mine) return;
            fev('paid');
            S.paid = { card: true, name: x.p.name, amount: (r && r.amount) || x.p.price, get: x.p.get, city: city, confirmed: r && r.confirmed };
            S.cart = S.cart.filter(function (l) { return !cardTier(l.id); }); save();
            go('done'); changed(); repaintAll();
          },
        });
      });
    }, function () { say('net'); });
  }
  function paneDone() {
    var el = pane('done'), p = S.paid;
    if (!p) { el.innerHTML = ''; foot(''); return; }
    if (p.card) {
      el.innerHTML = '<div class="sh-done"><div class="ok">' + I.check + '</div><h2>' + (p.confirmed ? 'Plata a ajuns.' : 'Plata se confirmă.') + '</h2><p>Cardul îți vine pe WhatsApp în câteva minute.</p>' +
        '<div class="sh-sum sh-card"><div><i>' + I.bag + '</i><span><b>' + esc(p.name) + '</b><small>Plătit online ' + lei(p.amount) + '. Primești ' + lei(p.get) + ' pe tratamente.</small></span></div>' +
        '<div><i>' + I.pin + '</i><span><b>Centrul360 ' + esc(p.city) + '</b><small>' + esc(ADDR[p.city]) + '</small></span></div></div></div>';
      foot('<button type="button" class="sh-go" data-close style="flex:1">Închide</button>');
      return;
    }
    // booked to pay at the clinic (the pay step's last resort, 4.12; its second way, the two ways): nothing paid, the price the
    // server booked (the usual one, or the offer's with the two ways)
    if (p.clinic) {
      el.innerHTML = '<div class="sh-done"><div class="ok">' + I.check + '</div><h2>Rezervat. Ne vedem ' + esc(nice(p.date)) + '.</h2><p>Ora e a ta. Plătești la clinică, în ziua programării. Îți scriem pe WhatsApp să confirmi programarea.</p>' +
        '<div class="sh-sum sh-card"><div><i>' + I.cal + '</i><span><b>' + esc(nice(p.date).replace(/^./, function (c) { return c.toUpperCase(); })) + ', ora ' + esc(p.time) + '</b><small>' + (p.visit === 'consult' ? 'Consultația gratuită' : 'Prima ședință') + '</small></span></div>' +
        '<div><i>' + I.bag + '</i><span><b>La clinică plătești ' + lei(p.amount) + (p.offer && p.full > p.amount ? ' <s>' + lei(p.full) + '</s>' : '') + '</b><small>' + (p.offer ? 'Prețul ofertei, păstrat.<br>' : '') + (p.lines || []).map(esc).join('<br>') + '</small></span></div>' +
        '<div><i>' + I.pin + '</i><span><b>Centrul360 ' + esc(p.city) + '</b><small>' + esc(ADDR[p.city] || '') + (MAPS[p.city] ? ' · <a href="' + MAPS[p.city] + '" target="_blank" rel="noopener">Vezi pe hartă</a>' : '') + '</small></span></div></div>' + heardHtml(p) + '</div>';
      foot('<button type="button" class="sh-go" data-close style="flex:1">Închide</button>');
      heardWire(el, p);
      return;
    }
    var left = totals().cards[0];
    el.innerHTML = '<div class="sh-done"><div class="ok">' + I.check + '</div><h2>' + (p.rest > 0 ? 'Rezervat' : 'Plătit') + '. Ne vedem ' + esc(nice(p.date)) + '.</h2><p>' + (p.confirmed ? 'Programarea e confirmată: întâi consultația, apoi procedura. Îți trimitem confirmarea și pe WhatsApp.' : 'Banca mai confirmă plata câteva clipe. Îți scriem pe WhatsApp imediat ce vine.') + '</p>' +
      '<div class="sh-sum sh-card"><div><i>' + I.cal + '</i><span><b>' + esc(nice(p.date).replace(/^./, function (c) { return c.toUpperCase(); })) + ', ora ' + esc(p.time) + '</b><small>' + (p.visit === 'consult' ? 'Consultația gratuită' : 'Prima ședință') + '</small></span></div>' +
      '<div><i>' + I.bag + '</i><span><b>' + lei(p.amount) + (p.rest > 0 ? ' avans, plătit online' : ', plătit online') + '</b><small>' + (p.rest > 0 ? 'Restul de ' + lei(p.rest) + ' îl plătești la clinică.<br>' : '') + p.lines.map(esc).join('<br>') + '</small></span></div>' +
      // the gift for paying online (the two ways, 4.12; api/_lib/pay-two.js): on her booking, said here
      (p.gift ? '<div class="sh-gift"><i aria-hidden="true">🎁</i><span><b>' + esc(p.gift.name) + '</b><small>Cadoul tău pentru plata online' + (p.gift.full ? ', valoare ' + lei(p.gift.full) : '') + '</small></span><em>Gratuit</em></div>' : '') +
      '<div><i>' + I.pin + '</i><span><b>Centrul360 ' + esc(p.city) + '</b><small>' + esc(ADDR[p.city]) + ' · <a href="' + MAPS[p.city] + '" target="_blank" rel="noopener">Vezi pe hartă</a></small></span></div></div>' +
      (left ? '<div class="sh-cdnext sh-card"><b>Mai ai în coș: ' + esc(left.p.name) + '</b><small>Plătești ' + lei(left.p.price) + '. Primești ' + lei(left.p.get) + ' pe tratamente.</small></div>' : '') +
      '<div data-up></div>' + heardHtml(p) + '</div>';
    heardWire(el, p);
    foot(left ? '<button type="button" class="sh-go l" data-close>Închide</button><button type="button" class="sh-go" data-cardpay>Plătește cardul' + I.arrow + '</button>' : '<button type="button" class="sh-go" data-close style="flex:1">Închide</button>');
    upLoad(p);
  }
  // ---- where she heard of us (George 13.12: „da, pune întrebarea după programare”): one tap on her done screen, after the
  // booking is made (nothing asked before it), kept on her order (/api/pay action 'heard', api/_lib/pay.js heard). The source
  // the site sees is only her last step (a Google search can follow an ad seen on Instagram); this is what she says
  var HEARD = [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['google', 'Google'], ['prietena', 'O prietenă'], ['altceva', 'Altceva']];
  function heardHtml(p) {
    if (!p || !p.orderId || !p.key) return '';
    return '<div class="sh-heard" data-heard><p class="sh-heard-q">' + (p.heard ? 'Mulțumim!' : 'De unde ai aflat de noi?') + '</p>' +
      '<div class="sh-heard-o" role="group" aria-label="De unde ai aflat de noi">' + HEARD.map(function (h) {
        return '<button type="button" class="sh-chip' + (p.heard === h[0] ? ' on' : '') + '" data-heard-a="' + h[0] + '"' + (p.heard ? ' disabled' : '') + '>' + h[1] + '</button>';
      }).join('') + '</div></div>';
  }
  function heardWire(el, p) {
    var box = el && $('[data-heard]', el);
    if (!box) return;
    box.addEventListener('click', function (e) {
      var b = e.target.closest('[data-heard-a]');
      if (!b || p.heard || S.paid !== p) return;
      p.heard = b.getAttribute('data-heard-a');
      $$('[data-heard-a]', box).forEach(function (x) { x.disabled = true; x.classList.toggle('on', x === b); });
      $('.sh-heard-q', box).textContent = 'Mulțumim!';
      payPost({ action: 'heard', orderId: p.orderId, key: p.key, answer: p.heard });
    });
  }
  // ---- the package after the payment (the owner, 3.12: „da”): she paid one treatment, her done screen offers its area's
  // recommended package for the difference. The server decides everything (/api/shop action 'upgrade', api/_lib/shop.js upOffer:
  // her own paid order by its id and key, within 7 days, the credit once) and the difference is paid like any order
  // (c360-pay.js kind 'upgrade'); this only shows it and opens the payment in place, under the button
  var upDay = function (iso) { try { return new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', day: 'numeric', month: 'long' }).format(new Date(iso)); } catch (e) { return ''; } };
  function upLoad(p, n) {
    if (!p || !p.orderId || !p.key || p.rest > 0 || p.upNo) return;
    if (p.up) { upPaint(p); return; }
    fetch('/api/shop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'upgrade', orderId: p.orderId, key: p.key }) })
      .then(function (r) { return r.json(); }, function () { return null; })
      .then(function (d) {
        if (S.paid !== p) return;
        // (the bank still confirming her payment: asked again a little later, a minute at most)
        if (d && d.error === 'up_not_paid' && (n || 0) < 15) { setTimeout(function () { upLoad(p, (n || 0) + 1); }, 4000); return; }
        if (!d || !d.ok || !d.offer) { p.upNo = true; return; }
        p.up = d.offer; upPaint(p);
      });
  }
  function upHtml(p) {
    var f = p.up, k = byId(f.id) || {}, inc = String(f.inc || '').split(' + ').filter(Boolean);
    if (p.upPaid) {
      return '<div class="sh-up sh-card on"><p class="sh-up-k">' + I.check + 'Ai trecut la pachet</p><h3>' + esc(f.name) + '</h3>' +
        '<p class="sh-up-d">' + (p.upPaid.confirmed ? 'Ai plătit încă ' + lei(p.upPaid.amount) + '. ' : 'Banca mai confirmă plata câteva clipe. ') + 'Programarea ta rămâne; celelalte ședințe le stabilim împreună la clinică.</p></div>';
    }
    return '<div class="sh-up sh-card"><p class="sh-up-k">' + I.star + 'Treci la pachet, plătești doar diferența</p>' +
      '<div class="sh-up-h">' + (k.pic ? '<span class="th"><img src="/brand_asset/pachete/' + esc(k.pic) + '.webp" alt="" loading="lazy" decoding="async"></span>' : '') +
      '<span><h3>' + esc(f.name) + '</h3><small>' + esc(f.b || '') + (f.ses ? (f.b ? ' · ' : '') + f.ses + ' ședințe' : '') + '</small></span></div>' +
      (inc.length ? '<ul class="sh-up-inc">' + inc.map(function (x) { return '<li>' + I.check + '<span>' + esc(x) + '</span></li>'; }).join('') + '</ul>' : '') +
      '<div class="sh-up-pr"><span>Pachetul</span><span><b>' + lei(f.price) + '</b>' + (f.full > f.price ? '<s>' + lei(f.full) + '</s>' : '') + '</span></div>' +
      '<p class="sh-up-d">Ai plătit deja ' + lei(f.credit) + '. Plătești doar diferența: <b>' + lei(f.diff) + '</b>.</p>' +
      '<button type="button" class="sh-go" data-up-go>Plătesc diferența, ' + lei(f.diff) + I.arrow + '</button>' +
      '<div data-up-pay></div>' + (upDay(f.until) ? '<small class="sh-up-t">Oferta e valabilă până pe ' + esc(upDay(f.until)) + '.</small>' : '') + '</div>';
  }
  function upPaint(p) {
    var el = pane('done'), box = el && $('[data-up]', el);
    if (!box || S.paid !== p || !p.up) return;
    box.innerHTML = upHtml(p);
    var go = $('[data-up-go]', box);
    if (go) go.addEventListener('click', function () { upPay(p, go); });
  }
  function upPay(p, btn) {
    var f = p.up, box = $('[data-up-pay]', pane('done'));
    if (!box || !f) return;
    btn.hidden = true;
    box.innerHTML = '<div class="sh-wait">Pregătesc plata…</div>';
    var fail = function () { box.innerHTML = '<div class="sh-alert">Nu am putut porni plata. Verifică internetul și încearcă din nou.</div>'; btn.hidden = false; };
    var me = null; try { me = JSON.parse(localStorage.getItem('c360-book-me') || 'null'); } catch (e) { /* none */ }
    payScript().then(function (P) {
      return P.ready().then(function (on) {
        if (!on) { fail(); return; }
        P.open({
          kind: 'upgrade', ref: p.orderId, upKey: p.key, city: p.city, page: location.pathname, mount: box,
          preview: { amount: f.diff, full: f.diff, title: 'Trecere la pachet: ' + f.line, bonusText: 'Ai plătit deja ' + lei(f.credit) },
          contact: me && me.name ? { name: me.name, phone: me.phone } : undefined,
          onContact: function (c) { try { localStorage.setItem('c360-book-me', JSON.stringify({ name: c.name, phone: c.phone })); } catch (e) { /* private mode */ } },
          onPaid: function (r) { if (S.paid !== p) return; fev('paid'); p.upPaid = { amount: (r && r.amount) || f.diff, confirmed: !!(r && r.confirmed) }; upPaint(p); },
        });
      });
    }, fail);
  }

  // ================= the card → its treatment page: the picture and the name carry over (View Transitions) =================
  // the name the treatment page gives its hero picture (v2/tratamente.py): pic-<the product's id> (pic-epilare-full-body on the laser page)
  var vtOf = function (p) { return 'pic-' + String(p.id).replace(/[^a-z0-9-]/g, ''); };
  function vtSet(card, on) {
    var p = byId(card.getAttribute('data-p')), img = $('.pic img', card);
    if (!p || !img) return null;
    var name = vtOf(p);
    if (on) {
      // one name per page: anything else that carries it gives it up to the card that was tapped
      $$('img, picture, figure, [class*="pic"], [style*="view-transition-name"]').forEach(function (x) { if (x !== img && getComputedStyle(x).viewTransitionName === name) x.style.viewTransitionName = 'none'; });
    }
    img.style.viewTransitionName = on ? name : '';
    return img;
  }
  function openCard(card, href) {
    try { sessionStorage.setItem('c360-vt', card.getAttribute('data-p')); } catch (e) { /* private mode */ }
    vtSet(card, true);
    if (!reduce && !('onpagereveal' in window)) card.classList.add('press');
    location.href = href;
  }
  // back from a treatment page: its card takes the name again, so the picture flies back into it
  addEventListener('pagereveal', function (e) {
    var id = ''; try { id = sessionStorage.getItem('c360-vt') || ''; } catch (x) { /* private mode */ }
    $$('.bfc').forEach(function (c) { vtSet(c, false); c.classList.remove('press'); });
    if (!e.viewTransition || !id) return;
    var card = $('.bfs-st > .bfc.mid[data-p="' + id + '"]') || $('.bfo-g > .bfc[data-p="' + id + '"]');
    if (!card) return;
    vtSet(card, true);
    e.viewTransition.finished.then(function () { vtSet(card, false); }, function () { vtSet(card, false); });
  });
  addEventListener('pageshow', function (e) { if (e.persisted) $$('.bfc.press').forEach(function (c) { c.classList.remove('press'); }); });

  // ================= taps =================
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (!t.closest) return;
    var card = t.closest('.bfc[data-p]');
    if (card && card.closest('.bfs-st')) {
      if (SL.dragged && Date.now() - SL.dragged < 400) { e.preventDefault(); return; }
      if (!card.classList.contains('mid')) { e.preventDefault(); sliderTo(SL.cards.indexOf(card)); return; }
    }
    var dot = t.closest('[data-dot]'); if (dot) { sliderTo(+dot.getAttribute('data-dot')); return; }
    var nb = t.closest('[data-n]');
    if (nb) {
      var host = nb.closest('[data-p]') || nb.closest('[data-pp]'), pid = host && (host.getAttribute('data-p') || host.getAttribute('data-pp'));
      // in the cart already: a treatment without zones, Full Face / Full Body (also when the card names one of its zones: they are
      // in it, at its sessions), its sessions; a treatment with zones, only the zone the card names, when it is in the cart on its
      // own (every other zone keeps its own sessions)
      if (pid) {
        S.n[pid] = +nb.getAttribute('data-n'); var p0 = byId(pid);
        if (has(p0)) { var b0 = procOf(p0); if (b0.bundle || !b0.zones.length || altBase(noPack(p0)) || gAllOn(gOf(gk(b0)))) gSes(gk(b0), S.n[pid]); else gZoneSes(b0, zoneOf(p0), S.n[pid], true); changed(); }
        repaint(pid); pause();
      }
      return;
    }
    var ppa = t.closest('[data-ppadd]');
    if (ppa) { var pp = byId($('[data-pp]').getAttribute('data-pp')); if (has(pp)) { openSheet('cart', ppa); return; } add(pp.id, zoneOf(pp), nOf(pp)); openPop(pp.id, zoneOf(pp), ppa); return; }
    var ppz = t.closest('[data-ppz]'); if (ppz) { S.zone[$('[data-pp]').getAttribute('data-pp')] = ppz.getAttribute('data-ppz'); ppBuy(); return; }
    if (card && !t.closest('a, button')) { openCard(card, card.getAttribute('data-href')); return; }
    // (the name and the arrow: the treatment's page too, never the cart; the card grows into it)
    if (card && t.closest('h3 a, [data-go]')) { e.preventDefault(); pause(); openCard(card, t.closest('a').getAttribute('href')); return; }
    // a zone's row (the popover, a card in the cart): ticked → in the cart at once, unticked → out; the sums follow
    var ck = t.closest('[data-zc]');
    if (ck) {
      var ckg = ck.getAttribute('data-zcg'), cbp = byId(ckg.slice(2)), cz = ck.getAttribute('data-zc'), con = ck.getAttribute('aria-checked') !== 'true', inPop = !!(pop && pop.el.contains(ck));
      if (!cbp) return;
      // (a package's card left empty in the popover: the next zone with its count; a zone of a treatment comes with its own: 1,
      // or the sessions it had a moment ago)
      var cr = gSet(cbp, cz, con, inPop && !gOf(ckg) && cbp.bundle ? pop.ses : 0);
      if (cr === 'full') { capSay(); return; }
      if (cr === 'same') { if (inPop) popPaint(); return; }
      // (on the cart's card the row she unticked stays in sight, unticked, until the cart closes)
      if (!con && !inPop) S.zkeep[ckg + '|' + cz] = 1;
      if (con) { fev('cart'); px('AddToCart', { value: cz === ALLZ ? (allOpt(cbp) || { p: cbp }).p.price : zpr(cbp, cz).a, currency: 'RON', content_ids: [cz === ALLZ && allOpt(cbp) ? allOpt(cbp).p.id : cbp.id], content_type: 'product', content_name: cz === ALLZ && allOpt(cbp) ? allOpt(cbp).p.name : nameOf(cbp, cz) }); }
      changed(con); repaintAll();
      if (inPop) popPaint(); else if (sheetOn && S.step === 'cart') gSoft(ckg);
      // (a row ticked near the foot of the list: its sessions, unfolding under it, come into sight)
      if (con && !cbp.bundle) seeRow(ck);
      return;
    }
    // a zone's own sessions, on its row (the popover, a card in the cart): that zone only, the others keep theirs; Full Face /
    // Full Body's row: every zone at once. The price on the row, the card's and the cart's totals follow
    var zq = t.closest('[data-zq]');
    if (zq) {
      if (zq.disabled) return;
      var zqk = zq.getAttribute('data-zcg'), zqb = byId(zqk.slice(2)), zqz = zq.getAttribute('data-zz'), zqp = !!(pop && pop.el.contains(zq));
      if (!zqb) return;
      var zqAll = gAllOn(gOf(zqk)), zqr = gZoneSes(zqb, zqz, +zq.getAttribute('data-zq'));
      if (zqr === 'full') { capSay(); return; }
      if (zqr === 'same') return;
      changed(); repaintAll();
      if (zqp) popPaint();
      else if (sheetOn && S.step === 'cart') {
        // (every zone at the same sessions now is Full Body / Full Face: the zones she is counting stay in sight, the card open)
        var zqli = $$('.sh-g', pane('cart')).filter(function (x) { return x.getAttribute('data-gk') === zqk; })[0];
        if (zqli && zqz !== ALLZ && !zqAll && gAllOn(gOf(zqk)) && !zqli.classList.contains('open')) {
          S.zopen[zqk] = true; zqli.classList.add('open');
          var zqm = $('[data-zmore]', zqli); if (zqm) zqm.setAttribute('aria-expanded', 'true');
        }
        gSoft(zqk);
      }
      return;
    }
    // „Adaugă o zonă” on a card: the other zones open in place, under the ticked ones (and close again)
    var zm = t.closest('[data-zmore]');
    if (zm) {
      var zli = zm.closest('.sh-g'), zop = !zli.classList.contains('open'), zg = gOf(zm.getAttribute('data-zmore'));
      S.zopen[zm.getAttribute('data-zmore')] = zop;
      zli.classList.toggle('open', zop); zm.setAttribute('aria-expanded', String(zop));
      if (zg) zm.innerHTML = zmIn(zg, zop);
      // (the cart's own list scrolls, only up and down: the button comes into sight under the rows that opened)
      if (zop) setTimeout(function () {
        var pn = zm.closest('.sh-pane'); if (!pn || !zm.isConnected) return;
        var d = zm.getBoundingClientRect().bottom - pn.getBoundingClientRect().bottom + 12;
        if (d > 0) { try { pn.scrollBy({ top: d, behavior: reduce ? 'auto' : 'smooth' }); } catch (x) { pn.scrollTop += d; } }
      }, 460);
      return;
    }
    var co = t.closest('[data-checkout]'); if (co) { if (co.disabled) return; var from = co; closePop(function () { openSheet('cart', from); }); return; }
    if (t.closest('[data-pop-x]')) { closePop(); return; }
    var op = t.closest('[data-opt]'); if (op) { optimal(op.getAttribute('data-opt')); return; }
    var po = t.closest('[data-poster]'); if (po) { posterPick(po); return; }
    var dg = t.closest('[data-ddgo]');
    if (dg) { var dd0 = $('[data-dd="cat"]'); F.k = dg.getAttribute('data-ddgo'); if (dd0) ddSet(dd0, F.k); try { history.replaceState(null, '', '#' + F.k); } catch (x) { /* fine */ } grid(true);
      var top0 = $('[data-bfo]'); if (top0) scrollTo({ top: top0.getBoundingClientRect().top + scrollY - 90, behavior: reduce ? 'auto' : 'smooth' }); return; }
    var pk = t.closest('[data-pack]'); if (pk) { toPack(pk.getAttribute('data-pk-from'), pk.getAttribute('data-pack')); return; }
    var pln = t.closest('[data-plan]'); if (pln) { choosePlan(pln.getAttribute('data-plan')); return; }
    // (the pay step, 4.12: the result's picture)
    var prf = t.closest('[data-proof]'); if (prf) { proofZoom(prf); return; }
    var pm = t.closest('[data-paymode]'); if (pm) { var full = pm.getAttribute('data-paymode') === 'full'; if (full !== (S.payFull === true) && S.step === 'pay' && S.hold) { S.payFull = full; panePay(); } return; }
    var plus = t.closest('[data-plus]');
    if (plus) {
      var id = plus.getAttribute('data-plus'), q = byId(id), z2 = plus.getAttribute('data-pz') || (q ? zoneOf(q) : ''), had = !!lineOf(id, z2);
      if (sheet && sheet.contains(plus)) S.keep[keyOf(id, z2)] = 1;
      if (had) setQty(keyOf(id, z2), -99); else add(id, z2, 1);
      if (sheetOn && S.step === 'cart') paneCart();
      return;
    }
    // the steppers: the popover's, a card's (a treatment without zones: its sessions; at 1 the bin takes the card out; the bin
    // alone of a card with zones takes it all out), the Card de Sărbători's
    var qb = t.closest('[data-q]');
    if (qb) {
      if (qb.disabled) return;
      var qk = qb.getAttribute('data-k'), dq = +qb.getAttribute('data-q');
      if (qk === 'pop') { popQty(dq); return; }
      if (/^[pk]:/.test(qk)) {
        var qg = gOf(qk); if (!qg) return;
        if (qb.hasAttribute('data-bin') || qg.ses + dq < 1) gDrop(qk); else gSes(qk, clamp(qg.ses + dq, 1, 10));
        changed(); repaintAll();
        if (sheetOn && S.step === 'cart') gSoft(qk);
        return;
      }
      setQty(qk, dq); if (sheetOn && S.step === 'cart') { if (packNorm()) { changed(); paneCart(); } else cartSoft(qk); }
      return;
    }
    var fb = t.closest('[data-f]');
    if (fb) {
      var k = fb.getAttribute('data-f'); if (k === F.k) return;
      F.k = k; $$('[data-f]').forEach(function (b) { b.setAttribute('aria-selected', String(b === fb)); }); if (fb.closest('.seg')) thumb(fb.closest('.seg'));
      try { history.replaceState(null, '', '#' + k); } catch (x) { /* fine */ }
      grid(true);
      var f = $('.bfo-f'); if (f && f.getBoundingClientRect().top < 90) scrollTo({ top: $('[data-bfo]').getBoundingClientRect().top + scrollY - 90, behavior: reduce ? 'auto' : 'smooth' });
      return;
    }
    var cartB = t.closest('[data-cart]'); if (cartB) { openSheet('cart', cartB); return; }
    if (t.closest('[data-close]')) { closeSheet(); return; }
    if (t.closest('[data-back]')) { go(ORDER[Math.max(0, ORDER.indexOf(S.step) - 1)]); return; }
    var cdp = t.closest('[data-cardpay]');
    if (cdp && sheet && sheet.contains(cdp)) {
      if (!S.city) { var nc = $('[data-cd-c]', sheet); if (nc) { nc.hidden = false; nc.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); } return; }
      go('pay'); return;
    }
    var gg = t.closest('[data-go]'); if (gg && sheet && sheet.contains(gg)) { if (!gg.disabled) go(gg.getAttribute('data-go')); return; }
    var c = t.closest('[data-city]') || t.closest('[data-city-to]');
    if (c && !c.disabled && sheet && sheet.contains(c)) {
      setCity(c.getAttribute('data-city') || c.getAttribute('data-city-to'));
      $$('[data-city]', sheet).forEach(function (b) { b.setAttribute('aria-checked', String(b.getAttribute('data-city') === S.city)); }); thumb($('.sh-seg', sheet));
      var ncc = $('[data-cd-c]', sheet); if (ncc) ncc.hidden = true;
      whenSync(); return;
    }
    // the clinic does not do it: one tap takes it out of the cart (a procedure with all its zones)
    var rm = t.closest('[data-rm]');
    if (rm && sheet && sheet.contains(rm)) { var rk = rm.getAttribute('data-rm'); if (/^[pk]:/.test(rk)) { gDrop(rk); changed(); repaintAll(); } else setQty(rk, -99); whenSync(); return; }
    var v = t.closest('[data-visit]');
    if (v) {
      S.visit = v.getAttribute('data-visit');
      $$('[data-visit]', sheet).forEach(function (b) { b.setAttribute('aria-checked', String(b === v)); }); thumb(v.closest('.seg'));
      var vn = $('[data-visit-n]', sheet); if (vn) vn.textContent = visitNote();
      days(); return;
    }
    var dy = t.closest('[data-day]'); if (dy) { S.date = dy.getAttribute('data-day'); S.time = ''; drawDays(); slotsInView(); return; }
    var tm = t.closest('[data-time]'); if (tm) { S.time = tm.getAttribute('data-time'); $$('[data-time]', sheet).forEach(function (b) { b.setAttribute('aria-checked', String(b === tm)); }); whenFoot(); return; }
    // a whole suggestion card opens its treatment's page
    var row = t.closest('[data-href]'); if (row && !t.closest('a,button')) { location.href = row.getAttribute('data-href'); }
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { if (pop) closePop(); else if (sheetOn) closeSheet(); } });

  // ================= the catalog =================
  var CAT = null, catOk = null;
  CAT = new Promise(function (ok) { catOk = ok; });
  // the first time, the answers the page's head already asked for (window.C360Pre, v2/build.py: the shop's pages ask from the
  // head, before the styles, so the first screen does not wait for this script); again later (fresh), new ones
  function load(fresh) {
    var pre = fresh !== true && window.C360Pre;
    var art = (pre && pre.art ? pre.art : fetch('/v2/art.json', { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : {}; })).catch(function () { return {}; });
    var api = pre && pre.shop ? pre.shop.catch(function () { return fetch('/api/shop', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }); })
      : fetch('/api/shop', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); });
    return Promise.all([api, art]).then(function (x) {
      var d = x[0];
      if (!d || !d.ok) throw new Error('shop');
      ART = x[1] && typeof x[1] === 'object' ? x[1] : {};
      D = d; offset = d.terms.now - Date.now();
      S.cart = S.cart.filter(function (l) { return l && sold(byId(l.id)); });
      // a cart kept from before: as the server prices it and its cards show it, from the first sum on the page
      packNorm();
      // the card's numbers (its credit, Black Friday's, the VIP's price): the lines painted again once they are here
      if (S.cart.some(function (l) { return cardTier(l.id); })) csLoad().then(function () { headCart(); bar(); if (sheetOn && S.step === 'cart') paneCart(); });
      slider(); offers(); needGrids(); ppBuy(); watch(document); headCart(); bar(); tick();
      catOk(D);
      pulse();
      emit('c360:shop', { terms: D.terms, products: D.products });
      if (/[?&#]cos\b/.test(location.search + location.hash) && lines().length) openSheet('cart');
    }).catch(function () {
      var g = $('[data-bfo]') || $('[data-bfs]') || $('[data-shop-ids]');
      if (g) g.innerHTML = '<div class="sh-alert" style="max-width:420px;margin:0 auto">Nu am putut încărca ofertele. Reîncarcă pagina.</div>';
      catOk(null);
    });
  }

  window.C360Shop = {
    add: function (o, from) {
      o = o || {};
      return CAT.then(function () {
        var p = byId(o.id); if (!sold(p)) return false;
        var z = p.zones.indexOf(o.zone) > -1 ? o.zone : zoneOf(p);
        // (more than one order holds: the cart opens and says so)
        if (add(p.id, z, qOf(o.qty))) openPop(p.id, z, from); else openSheet('cart', from);
        return true;
      });
    },
    // several lines at once (a product page's zones ticked together, 2.12): all of them in the cart, then the cart opens once
    addMany: function (list, from) {
      return CAT.then(function () {
        var n = 0;
        (list || []).forEach(function (o) { var p = o && byId(o.id); if (!sold(p)) return; var z = p.zones.indexOf(o.zone) > -1 ? o.zone : zoneOf(p); if (add(p.id, z, qOf(o.qty))) n++; });
        if ((n || S.cap) && D) openSheet('cart', from);
        return n > 0;
      });
    },
    // a product page's choice for a treatment with zones (v2/pp.js, 2.12): its zones, each with its own sessions, or its Full
    // Face / Full Body with its own; the procedure's card becomes exactly that (a zone she unticked there goes, a zone's count is
    // the page's), then „Adăugat în coș” (one zone) or the cart (more). list: [{ id, zone, qty }], id a treatment, its N-session
    // package or its Full Face / Full Body. → Promise<boolean>
    put: function (id, list, from) {
      return CAT.then(function () {
        var bp = procOf(byId(id));
        if (!bp || bp.bundle || !bp.zones.length) return false;
        var k = gk(bp), g = gOf(k), want = [], whole = false;
        (list || []).forEach(function (o) {
          var p = o && byId(o.id), q = noPack(p);
          if (!p || p.card || procOf(p) !== bp) return;
          var ses = qOf(o.qty) * (p.pack || 1);
          if (altBase(q)) { whole = true; want.push({ id: q.id, zone: '', qty: ses }); return; }
          var z = zoneIn(bp.zones, o.zone || '');
          if (z) want.push({ id: bp.id, zone: z, qty: ses });
        });
        if (!want.length) return false;
        // (Full Face / Full Body put on zones she had: unticked in the cart, it gives them back, as a tick on its row does)
        var cz = covOf(bp), mine = g ? g.zl.filter(function (x) { return cz.indexOf(x.zone) > -1; }).map(function (x) { return { id: noPack(x.p).id, zone: x.zone, qty: sesOf(x) }; }) : [];
        var prev = PREV[k];
        if (whole && !gAllOn(g)) PREV[k] = mine; else if (!whole) delete PREV[k];
        if (!gPut(k, want)) { if (prev) PREV[k] = prev; else delete PREV[k]; capSay(); openSheet('cart', from); return false; }
        var g1 = gOf(k);
        fev('cart');
        px('AddToCart', { value: g1 ? g1.amount : 0, currency: 'RON', content_ids: want.map(function (w) { return w.id; }), content_type: 'product', content_name: g1 ? gName(g1) : bp.name });
        changed(true); repaintAll();
        if (want.length === 1) openPop(want[0].id, want[0].zone, from); else openSheet('cart', from);
        return true;
      });
    },
    open: function (from) { return CAT.then(function () { if (D) openSheet('cart', from); }); },
    // a package's page (v2/pk.js, 3.12): the package in the cart moves to another of its zones, quietly (one in the cart on that
    // zone already: nothing to move) → Promise<boolean>
    packZone: function (id, from, to) {
      return CAT.then(function () {
        var k = byId(id), b = k && procOf(k), l = b && b.bundle && lineOf(id, from);
        if (!l || from === to || b.zones.indexOf(to) < 0 || lineOf(id, to)) return false;
        if (gSet(b, to, true, l.qty || 1) !== true) return false;
        gSet(b, from, false); changed(); repaintAll();
        return true;
      });
    },
    posters: function (area, zone) { return D ? postersHtml(area, zone, '') : ''; },
    price: function (id, zone, qty) {
      var p = byId(id); if (!p) return null;
      var q = qOf(qty), z = p.zones.indexOf(zone) > -1 ? zone : zoneOf(p), u = zpr(p, z);
      return { amount: u.a * q, full: u.f * q, saved: (u.f - u.a) * q, unit: u.a, unitFull: u.f, pct: pctOf(u.f, u.a), qty: q, zone: z, name: nameOf(p, z) };
    },
    catalog: function () { return CAT.then(function () { return D ? { terms: D.terms, products: D.products.map(function (p) { return Object.assign({}, p, { photo: picOf(p) }); }) } : null; }); },
    // the extra for more in the cart (3.12) of a choice [{ id, zone, qty }], as the cart and the server have it: { n, pct, off, word,
    // next } (null before the catalog)
    extra: function (items) { return extraFor(items); },
    // the Card de Sărbători (its page, v2/cs-buy.js): tier 490 / 990 / 9900, her clinic when she chose it there; the cart opens
    addCard: function (tier, city, from) {
      // its numbers first (up to 1.5 s), so the line opens with the right credit
      var wait = Promise.race([csLoad(), new Promise(function (ok) { setTimeout(ok, 1500); })]);
      return Promise.all([CAT, wait]).then(function () { if (!D || !addCard(tier, city)) return false; openSheet('cart', from); return true; });
    },
    count: function () { return S.cart.length; },
    // the cards the cart shows (a procedure with all its zones is one): the bag's number
    cards: function () { return cardsN(); },
    lines: function () { return S.cart.map(function (l) { return { id: l.id, zone: l.zone || '', qty: l.qty || 1 }; }); },
  };
  tick();
  headCart();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
  setInterval(tick, 1000);
  // no release when the page goes away (25.11, the audit): in Instagram's and Facebook's browsers she pays on myPOS in this same
  // tab, so leaving the page is how the payment starts; the hour stays hers until she goes back or closes the sheet here, or for
  // the hold's 15 minutes when she never comes back
})();
