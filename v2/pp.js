/* ============================================================
   Centrul360, a treatment's page in the Black Friday shop (v2/tratamente.py writes it, v2/pp.css draws it).
     #tp-data            the page's facts: the product (the server's id), its zones, the sessions, the list price
     [data-tp-buy]       the buy box: the zones (each ticked one with its own sessions), or the sessions of a treatment without
                         zones (1×, 3×, 6× or 1×, 2×, 3×), the price at -50%, „Rezervă oferta”
     [data-tp-zone]      a zone, in the buy box, on the body or face map, in the chips: one choice everywhere
     [data-tp-q]         a ticked zone's own sessions, minus and plus on its row (data-tp-qz: the zone; Full Face / Full Body: all of them)
     [data-tp-add]       puts what she chose in the cart (window.C360Shop of v2/shop.js), from the button it was pressed on; the
                         page shows what the cart holds of this treatment („În coș · Finalizează” when it is the same)
     [data-tp-anim]      the explainer: three steps that play when it is in sight, a tap jumps to a step
     [data-tp-bar]       the phone's buy bar: from the first screen, away only while the buy box or the last call is in sight;
                         it carries the cart (its count opens it), so the shop's own cart bar stays away on the phone
     [data-tp-hp]        the price line under the name (-50%, the price, the list price), the same price as the buy box
     [data-tp-tm]        the time left to the end of Black Friday (the server's clock)
   The price is the server's (/api/shop); the page shows the list price at -50% until it answers. Reduced motion: no loops,
   the explainer shows its last step and changes only when tapped.
   ============================================================ */
(function () {
  'use strict';
  var root = document.querySelector('[data-tp]'), dataEl = document.getElementById('tp-data');
  if (!root || !dataEl) return;
  var CFG; try { CFG = JSON.parse(dataEl.textContent); } catch (e) { return; }
  var BASE = /^\/v2\//.test(location.pathname) ? '/v2/' : '/';
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var lei = function (n) { return Math.round(Number(n) || 0).toLocaleString('ro-RO') + ' lei'; };
  // the laser (2.12: only its packages, „Full Body” and „inghinal total și axile”, 8 visits each): [{ id, label, word, n, full, price }]
  var EPI = CFG.epi && CFG.epi.length && CFG.epi[0].n ? CFG.epi : null;
  // (3.12, the owner: exactly three choices, all Full Body: 1 session 490 lei crossed 920, 6 sessions 2.890 crossed 5.520, 8 sessions
  // 3.120 crossed 7.360, the recommended one and the first chosen; inghinal and axile only among the packages lower on the page. The
  // server's prices, api/_lib/shop.js EPI_ONE; v2/tratamente.py writes them, a page written before it gets them here)
  var EPI3 = [{ id: 'epilare-full-body', label: '1 ședință', word: 'Full Body, o ședință', n: 1, full: 920, price: 490 },
    { id: 'epilare-full-body-x6', label: '6 ședințe', word: 'Full Body, 6 ședințe', n: 6, full: 5520, price: 2890 },
    { id: 'scara-epilare', label: '8 ședințe', word: 'Full Body', n: 8, full: 7360, price: 3120, rec: true }];
  if (EPI) EPI = EPI3.map(function (k) { var o = CFG.epi.filter(function (x) { return x.id === k.id; })[0]; return Object.assign({}, k, o || {}, { label: k.label, rec: k.rec }); });
  var ZONED = !EPI && !!(CFG.zones && CFG.zones.length); // a treatment with zones: each zone its own sessions, no count for all
  // the zone rows say only the zone, no price beside it (the owner, 3.12 seara): the price shows big in the card once a zone is ticked
  if (ZONED) document.documentElement.classList.add('tp-nozp');
  var END = Date.parse('2026-12-08T09:59:59.000Z'), offset = 0;
  // zones: the zones she ticked (several at once, the owner 2.12), zq: each one's own sessions (the owner, 2.12: „poate vreau 2
  // ședințe de lipo abdomen și doar una de șolduri”), all: the all-zones option (Full Face / Full Body) ticked, qa: its sessions,
  // prev: the zones she had before it (unticked, it gives them back); zone: the one in focus (the last ticked: its photo, its
  // words, its packages); n: the sessions of a treatment without zones; cart: the cart's lines (v2/shop.js), inCart: their keys
  // (3.12, the owner: no zone ticked for her; only the zone an ad sent her to, ?zona=, below)
  var S = { zone: '', zones: [], zq: {}, all: false, qa: 1, prev: null, key: EPI ? 'scara-epilare' : '', n: 1, pct: CFG.pct || 50, inCart: {}, cart: [] };
  var clamp = function (v, a, b) { return Math.max(a, Math.min(b, v)); };
  var qz = function (z) { return clamp(Math.floor(Number(S.zq[z])) || 1, 1, 10); };
  var ZONA = ''; // the zone an ad sent her to (?zona=)
  var CAT = null; // the server's products by id
  var ALLZ = 'Full Body'; // the twin <id>-toate (the owner, 25.11: „Full Body”, not „Toate zonele”)
  // „Full Face” on the face's zones (the owner, 25.11): HIFU Full Face, BioLifting Full Face
  var FF = 'Full Face', FULLF = { hifu: 'hifu-full-face', biolifting: 'biolifting-full-face' };
  // the zone an ad sends her to (?zona=gat, ?zona=full-face; the ads per zone, 25.11): that zone is chosen from the start
  (function () {
    try {
      var z = new URLSearchParams(location.search).get('zona'); if (!z || EPI) return;
      var f = function (t) { return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
      var all = (CFG.zones || []).concat([ALLZ, FF]);
      var m = all.filter(function (x) { return f(x) === f(z); })[0] || all.filter(function (x) { return f(x).indexOf(f(z) + '-') === 0; })[0];
      if (m) { S.zone = m; ZONA = m; if (m === ALLZ || m === FF) S.all = true; else { S.zones = [m]; S.zq = {}; S.zq[m] = 1; } }
    } catch (e) { /* the first zone */ }
  })();

  // ---- what she picked → the product, its name and price
  // before /api/shop answers: the page's own estimate (v2/tratamente.py px_of: its price of its own, 2.12), else -pct%
  function estF(id, full) { var o = CFG.px && CFG.px[id]; return o ? o[0] : full; }
  function estP(id, full) { var o = CFG.px && CFG.px[id]; return o ? o[1] : Math.round(full * (100 - S.pct) / 100); }
  // a zone's own price, during Black Friday and after it (api/_lib/shop.js zp; the owner, 2.12: HIFU Gușă and Contur 190 from
  // 290, Gât 249 from 350, Decolteu 249 from 400): [the crossed price, what she pays], the server's once it answered, else the
  // page's (v2/tratamente.py, CFG.zp); null: the zone has the treatment's price
  function zpOf(z) {
    var q = CAT && CAT[CFG.id];
    if (q) { var o = q.zp && q.zp[z]; return o ? [o.full, o.price] : null; }
    return (CFG.zp && CFG.zp[z]) || null;
  }
  // the discount a price really is, never rounded up (api/_lib/shop.js pctOf)
  function pctOf(full, price) { return full > 0 && price < full ? Math.floor((full - price) * 100 / full + 1e-6) : 0; }
  function epiRow(id) { return (EPI || []).filter(function (k) { return k.id === id; })[0]; }
  // its visits and what one costs, „8 ședințe · 390 lei ședința” (kept together where the line wraps, v2/tratamente.py epi_per)
  // (3.12: in the words of the laser's banners, „8 ședințe · 390 lei / ședință”)
  // (under the total: „o ședință”, „6 ședințe · 482 lei / ședință”; on a row, row: true, its name says the sessions: „în loc de 920 lei”,
  // „482 lei / ședință”)
  function epiPer(n, price, full, row) { var per = lei(Math.round(price / n)).replace(/ /g, '\u00a0') + '\u00a0/\u00a0ședință'; return n === 1 ? (row ? 'în loc de ' + lei(full).replace(/ /g, '\u00a0') : 'o ședință') : row ? per : n + '\u00a0ședințe · ' + per; }
  function cur() {
    if (EPI) {
      var row = epiRow(S.key) || EPI[0], p = CAT && CAT[row.id];
      return { id: row.id, zone: '', label: row.word, name: 'Epilare ' + row.word, full: p ? p.full : row.full, price: p ? p.price : row.price, ok: !CAT || !!p, visits: row.n };
    }
    // „Toate zonele”: the twin product <id>-toate (one session on every zone)
    if (S.zone === ALLZ) {
      var t = CAT && CAT[CFG.id + '-toate'], tf = t ? t.full : estF(CFG.id + '-toate', CFG.full * Math.max(1, (CFG.zones || []).length));
      return { id: CFG.id + '-toate', zone: '', label: ALLZ, name: CFG.name + ' ' + ALLZ, full: tf, price: t ? t.price : estP(CFG.id + '-toate', tf), ok: !CAT || !!t };
    }
    if (S.zone === FF && FULLF[CFG.id]) {
      var ff = CAT && CAT[FULLF[CFG.id]];
      return { id: FULLF[CFG.id], zone: '', label: FF, name: ff ? ff.name : CFG.name + ' ' + FF, full: ff ? ff.full : estF(FULLF[CFG.id], CFG.full), price: ff ? ff.price : estP(FULLF[CFG.id], CFG.full), ok: !CAT || !!ff };
    }
    var q = CAT && CAT[CFG.id], zz = zpOf(S.zone);
    var full = zz ? zz[0] : q ? q.full : CFG.full;
    return { id: CFG.id, zone: S.zone, label: S.zone, name: CFG.name + (S.zone ? ' ' + S.zone : ''), full: full, price: zz ? zz[1] : q ? q.price : estP(CFG.id, full), ok: !CAT || !!q };
  }
  // ---- the zones as a checklist (the owner, 2.12: „check box, în care să poți alege mai multe, iar dacă apasă cineva pe Full
  // Face să se bifeze toate”; a client could not find the Full Face price): several zones at once, their prices added up; the
  // all-zones option (Full Face / Full Body) ticks every zone at its own price; every zone ticked one by one becomes that option
  function allName() { var b = $('[data-tp-zone].all'); return b && !b.hidden ? b.getAttribute('data-tp-zone') : ''; }
  function zonesNow() { return $$('.tp-chips [data-tp-zone]:not(.all)').filter(function (b) { return !b.hidden; }).map(function (b) { return b.getAttribute('data-tp-zone'); }); }
  // the zones its all-zones option holds (the owner, 2.12: „HIFU Full Face nu include și gât sau decolteu, alea sunt separat”):
  // Full Body every zone; HIFU Full Face gușa, conturul, pomeții, fruntea, ochii și gura (the server's covers, else the page's, CFG.cov). The
  // others (HIFU Gât, Decolteu) are ticked on top of it, each with its own sessions, at its own price
  function covInfo() {
    var A = allName(); if (!A) return null;
    var p = CAT && (A === FF ? CAT[FULLF[CFG.id]] : CAT[CFG.id + '-toate']), c = p ? p.covers : A === FF ? CFG.cov : null;
    return c && c.length ? { zones: c, text: p ? p.coverText : CFG.covText } : null;
  }
  function covNow() { if (!allName()) return []; var c = covInfo(), zs = zonesNow(); return c ? zs.filter(function (z) { return c.zones.indexOf(z) > -1; }) : zs; }
  var isCov = function (z) { return covNow().indexOf(z) > -1; };
  // (S.zones while Full Face is ticked: only the zones apart from it)
  var exNow = function () { return S.all ? S.zones.filter(function (z) { return !isCov(z); }) : []; };
  function lineFor(z) { var keep = S.zone; S.zone = z; var c = cur(); S.zone = keep; return c; }
  // what she chose, a line per zone with its own sessions (n); Full Face / Full Body one line with its own
  var withN = function (c, n) { c.n = n; return c; };
  function lines() {
    if (EPI) return [withN(cur(), 1)];
    if (!ZONED) return [withN(cur(), S.n)];
    if (S.all && allName()) {
      var head = allDear(S.qa) ? covNow().map(function (z) { return withN(lineFor(z), S.qa); }) : [withN(lineFor(allName()), S.qa)];
      return head.concat(exNow().map(function (z) { return withN(lineFor(z), qz(z)); }));
    }
    return S.zones.map(function (z) { return withN(lineFor(z), qz(z)); });
  }
  // the all-zones option is never dearer than its zones one by one (EMS × 6: three 6-session packages, 2.250 lei; Full Body × 6
  // has no package of its own, 3.060; HIFU after Black Friday: Gușă, Contur, Pomeți and Frunte one by one cost less than Full
  // Face): then it is its zones at the zones' prices, as the cart has it (v2/shop.js allRows)
  function allDear(n) {
    var A = allName(), cz = covNow();
    if (!A || !CAT || !cz.length) return false;
    return costAt(lineFor(A), n) > cz.reduce(function (s, z) { return s + costAt(lineFor(z), n); }, 0);
  }
  function totals(ls) {
    var t = 0, f = 0;
    ls.forEach(function (c) { var n = c.n || 1, pk = packFor(c, n); t += pk ? pk.price : c.price * n; f += pk ? pk.full : c.full * n; });
    // (the extra for more zones, the owner 3.12: 2 zones -10%, 3 -15%, 4 or more -20%, the same sum as the cart and the server,
    // window.C360Shop.extra; the crossed price stays the list total)
    var sh = shop(), x = sh && sh.extra && ls.length ? sh.extra(ls.map(function (c) { return { id: c.id, zone: c.zone || '', qty: c.n || 1 }; })) : null;
    return { tot: t - (x ? x.off : 0), full: f, x: x && x.off > 0 ? x : null };
  }
  // what a line costs at n sessions (a package of the price list where N sessions are one)
  var costAt = function (c, n) { var pk = packFor(c, n); return pk ? pk.price : c.price * n; };
  var andJoin = function (a) { return a.length < 2 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' și ' + a[a.length - 1]; };
  // the same as the cart's card (v2/shop.js gSet): Full Face / Full Body ticks every zone, with the most sessions a zone had, and
  // unticked gives back the zones she had before it; a zone taken out of it leaves the others at its sessions; a zone ticked comes
  // with 1 session; every zone ticked at the same sessions is Full Face / Full Body (the cheaper way, as the cart has it)
  var snap = function () { return { zones: S.zones.slice(), zq: Object.assign({}, S.zq) }; };
  // (the most sessions a zone Full Face holds has: a tick on Full Face comes with them)
  var maxQ = function () { var cz = S.zones.filter(isCov); return cz.length ? Math.max.apply(null, cz.map(qz)) : 1; };
  function allUp(was) {
    var A = allName(), cz = covNow();
    if (!A || cz.length < 2 || !cz.every(function (z) { return S.zones.indexOf(z) > -1; }) || !cz.every(function (z) { return qz(z) === qz(cz[0]); })) return;
    S.prev = was; S.qa = qz(cz[0]); S.all = true;
    S.zones = S.zones.filter(function (z) { return !isCov(z); });
  }
  function toggleZone(v) {
    var A = allName(), zs = zonesNow(), cz = covNow(), was = snap(), on = false;
    if (A && v === A) {
      // (ticked: the zones it holds go into it; unticked: the zones she had before it come back; Gât and Decolteu stay as they are)
      if (!S.all) { S.prev = was; S.qa = maxQ(); S.all = true; S.zones = S.zones.filter(function (z) { return !isCov(z); }); }
      else {
        var pv = S.prev, ex = exNow(), zq = {};
        S.all = false; S.prev = null;
        S.zones = (pv ? pv.zones.filter(isCov) : []).concat(ex);
        S.zones.forEach(function (z) { zq[z] = ex.indexOf(z) > -1 ? qz(z) : pv && pv.zq[z] || 1; });
        S.zq = zq;
      }
    } else if (S.all && isCov(v)) {
      // (a zone taken out of Full Face: the others it holds stay, at its sessions)
      S.all = false; S.prev = null;
      var ex2 = S.zones.slice();
      S.zones = cz.filter(function (z) { return z !== v; }).concat(ex2);
      cz.forEach(function (z) { if (z !== v) S.zq[z] = S.qa; });
    } else {
      if (!S.all) S.prev = null;
      var i = S.zones.indexOf(v);
      if (i > -1) { S.zones.splice(i, 1); delete S.zq[v]; } else { S.zones.push(v); S.zq[v] = 1; on = true; if (!S.all) allUp(was); }
    }
    S.zones = zs.filter(function (z) { return S.zones.indexOf(z) > -1; });
    // (in focus: the zone just ticked, its photo and its words; else Full Face, else the last zone)
    S.zone = on && !isCov(v) && S.zones.indexOf(v) > -1 ? v : S.all ? A : (S.zones.indexOf(v) > -1 ? v : (S.zones[S.zones.length - 1] || ''));
    paint();
  }
  // a ticked zone's own sessions (1 to 10; the others keep theirs); Full Face / Full Body's: all its zones at once; a zone it does
  // not hold (HIFU Gât, Decolteu) keeps its own under it too
  function stepZone(z, d) {
    var A = allName();
    if (A && z === A) { if (S.all) { S.qa = clamp(S.qa + d, 1, 10); paint(); } return; }
    if ((S.all && isCov(z)) || S.zones.indexOf(z) < 0) return;
    var was = snap();
    S.zq[z] = clamp(qz(z) + d, 1, 10);
    if (!S.all) allUp(was);
    S.zone = S.all && isCov(z) ? A : z;
    paint();
  }
  var keyOf = function (id, zone) { return id + '|' + (zone || ''); };
  // N sessions that are a package of the price list (<id>-x<N>, 25.11, the audit): the package's price, never the single × N
  function packFor(c, n) { if (!CAT || !(n > 1)) return null; var k = CAT[c.id + '-x' + n]; return k && k.pack === n ? k : null; }

  // ---- painting: every price, name and choice on the page from the same state
  function setText(el, t) { if (!el || el.textContent === t) return; el.textContent = t; if (!reduce) { el.classList.remove('tp-flip'); void el.offsetWidth; el.classList.add('tp-flip'); } }
  // the packages that hold this treatment (the owner, 25.11: „și aici, regăsit în pachetele X”, instead of „mai bine împreună”):
  // the price list's packages and the problem packages (api/_lib/shop.js), on the zone she picked; a tap puts one in the cart.
  // A treatment in no package keeps its pairs.
  var PK = null, pkKey = '';
  function pkName(k, z) { return k.bundle ? k.name + (z ? ', ' + z : '') : z ? k.name.replace(' · ', ' ' + z + ' · ') : k.name; }
  function pkSave(k) {
    var one = function (id) { var q = CAT[id]; if (!q) return 0; var b = q.base ? CAT[q.base] : q; return b ? b.price * (q.pack || 1) : 0; };
    return k.bundle ? (k.parts || []).reduce(function (s, x) { return s + one(x.id) * x.n; }, 0) - k.price : one(k.id) - k.price;
  }
  // a problem package's sessions in all (its parts, each a session or a package of sessions)
  function pkN(k) { return (k.parts || []).reduce(function (s, x) { var q = CAT && CAT[x.id]; return s + (q ? x.n * (q.pack || 1) : 0); }, 0); }
  function pkSec() {
    // (the laser, 2.12: its two packages, as banners, in a section of their own under the buy box)
    var sec = $(EPI ? '.tp-pk-s' : '.tp-pairs-s');
    if (!sec || !PK) return;
    // the three posters of the page's area (the owner, 2.12), drawn by v2/shop.js, the same as in the cart
    var sh = window.C360Shop, q0 = CAT && CAT[CFG.id], area = EPI ? 'epilare' : q0 && q0.need;
    if (sh && typeof sh.posters === 'function' && area) {
      var zz = !EPI && S.zone && S.zone !== ALLZ && S.zone !== FF ? S.zone : '';
      var ph = sh.posters(area, zz);
      if (ph) {
        var pkey = 'pst|' + zz + '|' + Object.keys(S.inCart).join();
        if (pkey === pkKey) return;
        pkKey = pkey;
        $('.wrap', sec).innerHTML = '<header class="tp-head"><h2>' + (EPI ? 'Epilarea laser, <em>în pachet.</em>' : 'Mai avantajos <em>în pachet.</em>') + '</h2></header>' + ph;
        sec.hidden = false;
        return;
      }
    }
    if (EPI) return;
    var z = S.zone && S.zone !== ALLZ && S.zone !== FF ? S.zone : '';
    // only what her clinic does (25.11, the audit: EMS packages offered in Arad): the clinic she chose (?oras=, the cart's), else
    // the packages done in both clinics
    var city = '';
    try { var qo = new URLSearchParams(location.search).get('oras') || ''; city = /^arad$/i.test(qo) ? 'Arad' : /^tim/i.test(qo) ? 'Timișoara' : ''; if (!city) { var kc = JSON.parse(localStorage.getItem('c360-shop3') || 'null'); if (kc && (kc.city === 'Arad' || kc.city === 'Timișoara')) city = kc.city; } } catch (e) { /* none */ }
    var here = function (k) { var cs = k.cities || []; return city ? cs.indexOf(city) > -1 : cs.length > 1; };
    var list = PK.filter(function (k) { return here(k) && (k.base === CFG.id || (k.bundle && (k.for || []).indexOf(CFG.id) > -1)) && (!k.zones.length || !z || k.zones.indexOf(z) > -1); });
    // the same choice as the cart (v2/shop.js ladder, the owner 25.11): the solution, a more complete one, the top one, cheapest
    // first; the first step only when the solution is a big jump from one session; the price list's packages only with no problem
    // package for this treatment
    // a niche package (Mami) only when nothing else fits, as in the cart
    var bs0 = list.filter(function (k) { return k.bundle; }), bsN = bs0.filter(function (k) { return !k.niche; }), bs = bsN.length ? bsN : bs0, one = (CAT[CFG.id] || {}).price || 0;
    var of = function (t) { return bs.filter(function (k) { return (k.tier || 2) === t; }).sort(function (a, b) { return a.price - b.price; }); };
    var sol = of(2)[0], more = sol ? of(3).filter(function (k) { return k.price > sol.price; })[0] : of(3)[0];
    var top = bs.slice().sort(function (a, b) { return b.price - a.price; })[0];
    var start = !sol || sol.price > one * 2.5 ? of(1).filter(function (k) { return k.price > one; })[0] : null;
    var pick = [sol, more, top, start].filter(function (k, i, a) { return k && a.indexOf(k) === i; });
    list = bs.length ? pick.sort(function (a, b) { return a.price - b.price; }) : list.sort(function (a, b) { return a.pack - b.pack; }).slice(0, 3);
    var key = z + '|' + list.map(function (k) { return k.id + (S.inCart[keyOf(k.id, k.zones.length ? z : '')] ? '+' : ''); }).join();
    if (!list.length || key === pkKey) return;
    pkKey = key;
    var PLUS = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
    var CHECK = '<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>';
    var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    $('.wrap', sec).innerHTML = '<header class="tp-head"><p class="tp-eye">Se regăsește în pachetele</p><h2>Mai avantajos <em>în pachet.</em></h2><p class="tp-lead">Aceeași procedură, în pachetul care îți aduce rezultatul complet.</p></header>' +
      '<div class="tp-pairs">' + list.map(function (k) {
        var kz = k.zones.length ? z || k.zones[0] : '', on = !!S.inCart[keyOf(k.id, kz)], sv = pkSave(k), home = k.home || k.base || CFG.id;
        return '<article class="tp-pair tp-pk"><span class="th" aria-hidden="true"><img src="/brand_asset/tratamente/' + esc(home) + '-300.webp?v=2" alt="" loading="lazy" decoding="async"></span>' +
          // the zone in the name only when she picked one here (Full Body, Full Face, a page without zones: none chosen for her)
          '<div class="tx"><b>' + esc(pkName(k, z ? kz : '')) + '</b><p>' + esc(k.bundle ? k.inc + (pkN(k) > 1 ? ' · ' + pkN(k) + ' ședințe · ' + lei(Math.round(k.price / pkN(k))) + ' / ședință' : '') : k.pack + ' ședințe · ' + lei(Math.round(k.price / k.pack)) + ' / ședință') + '</p>' +
          '<span class="pz"><b>' + lei(k.price) + '</b> <s>' + lei(k.full) + '</s></span></div>' +
          '<button type="button" class="tp-plus' + (on ? ' in' : '') + '" data-tp-pk="' + esc(k.id) + '" data-tp-pkz="' + esc(kz) + '" aria-label="' + (on ? 'În coș' : 'Adaugă ' + esc(pkName(k, kz)) + ' în coș') + '">' + (on ? CHECK : PLUS) + '</button></article>';
      }).join('') + '</div>';
    sec.hidden = false;
  }
  // ---- the photo of the zone she picked (the owner, 25.11: „dacă apăs pe gât, tot poza cu gușă apare; ca un e-commerce pe bune”):
  // brand_asset/tratamente/hero/<page>--<zone>.webp, the treatment's own hero/<page>.webp, as listed in hero/index.json (the photos
  // arrive one by one); a zone without its photo keeps the treatment's
  var HX = null, heroImg = $('[data-tp-img]'), WIDE = window.matchMedia ? matchMedia('(min-width:900px)') : null;
  var slug = function (z) { return String(z).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
  function heroName() {
    var z = S.zone, pg = CFG.page || CFG.id, k = pg + '--' + slug(z);
    if (z === FF && FULLF[pg] && HX[FULLF[pg]]) return FULLF[pg];
    // (a name in its place: the zone shows that photo, HIFU Decolteu the one of HIFU Gât, 2.12)
    if (z && z !== ALLZ && z !== FF && HX[k]) return typeof HX[k] === 'string' && /^[a-z0-9-]+$/.test(HX[k]) ? HX[k] : k;
    return HX[pg] ? pg : '';
  }
  function heroPaint() {
    if (!HX || !heroImg || EPI) return;
    var n = heroName(); if (!n) return;
    // (on a computer the photo is a tall box: the zone's tall photo, <name>--tall, when hero/index.json lists it, 3.12)
    if (WIDE && WIDE.matches && HX[n + '--tall']) n += '--tall';
    var u = '/brand_asset/tratamente/hero/' + n + '.webp?v=' + (HX._v || 1);
    if (heroImg.getAttribute('src') === u) return;
    var pre = new Image();
    pre.onload = function () {
      if (reduce) { heroImg.src = u; heroImg.style.objectPosition = '50% 45%'; return; }
      heroImg.classList.add('fade');
      setTimeout(function () { heroImg.src = u; heroImg.style.objectPosition = '50% 45%'; heroImg.classList.remove('fade'); }, 200);
    };
    pre.src = u;
  }
  if (heroImg && !EPI) fetch('/brand_asset/tratamente/hero/index.json?t=' + Math.floor(Date.now() / 600000), { headers: { Accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { HX = d && typeof d === 'object' ? d : null; heroPaint(); }).catch(function () { /* the treatment's picture stays */ });
  // (across 900 px, a phone turned or a window made narrower: the photo for that box)
  if (WIDE) { var wideCh = function () { heroPaint(); }; if (WIDE.addEventListener) WIDE.addEventListener('change', wideCh); else if (WIDE.addListener) WIDE.addListener(wideCh); }

  // the words of the zone she chose (25.11): the eyebrow, the promise and the three reasons follow the zone, like the picture
  var ZC = null;
  try { var zcEl = document.querySelector('[data-tp-zc]'); if (zcEl) ZC = JSON.parse(zcEl.textContent); } catch (e) { ZC = null; }
  // (HIFU's eyes and mouth, 3.12: a page written before their words came gets them here, never the gușă's; v2/products-content.json)
  if (ZC && CFG.id === 'hifu') [['Zona ochilor (laba gâștei)', 'Zona ochilor · riduri fine', 'Pentru ridurile fine din jurul ochilor, laba gâștei.', 'Pentru riduri fine în jurul ochilor'],
    ['Zona gurii (riduri cod de bare)', 'Zona gurii · riduri fine', 'Pentru ridurile fine din jurul gurii, cod de bare.', 'Pentru riduri fine în jurul gurii']].forEach(function (r) {
    if (!ZC[r[0]]) ZC[r[0]] = { kind: r[1], promise: r[2], bullets: [r[3], 'Fără ace, fără operație', 'Fără pauză, fără recuperare'] };
  });
  function copyPaint() {
    if (!ZC || EPI) return;
    var c = ZC[S.zone] || ZC._; if (!c) return;
    var eye = document.querySelector('[data-tp-eye]'), pr = document.querySelector('[data-tp-promise]'), ul = document.querySelector('[data-tp-bul]');
    if (eye) eye.textContent = c.kind;
    if (pr) pr.textContent = c.promise;
    if (ul) [].forEach.call(ul.querySelectorAll('li > span'), function (sp, i) { if (c.bullets[i]) sp.textContent = c.bullets[i]; });
  }
  // what the total covers, in words: „o ședință”, „pachet de 2 ședințe · 320 lei / ședință”, „2 zone · 3 ședințe în total”
  function perOf(ls, tot) {
    if (!ls.length) return 'alege o zonă';
    // (a laser package: its visits and what one costs, „8 ședințe · 390 lei ședința”)
    if (EPI) return epiPer(ls[0].visits || 1, tot);
    var ns = ls.map(function (c) { return c.n || 1; }), n = ns[0];
    if (S.all && ZONED && allName()) { var ex = exNow(); return (S.qa > 1 ? S.qa + ' ședințe, pe ' : 'o ședință, pe ') + (covInfo() ? 'toată fața' : 'toate zonele') + (ex.length ? ' + ' + andJoin(ex) : ''); }
    if (ls.length === 1) return n > 1 ? (packFor(ls[0], n) ? 'pachet de ' : '') + n + ' ședințe · ' + lei(Math.round(tot / n)) + ' / ședință' : 'o ședință';
    var same = ns.every(function (x) { return x === n; }), sum = ns.reduce(function (a, b) { return a + b; }, 0);
    return ls.length + ' zone · ' + (same ? (n > 1 ? n + ' ședințe pe zonă' : 'o ședință pe zonă') : sum + ' ședințe în total');
  }
  function paint() {
    var ls = lines(), n = S.n, c = ls[0] || cur(), multi = ls.length > 1, T = totals(ls);
    var tot = T.tot, totF = T.full, none = !ls.length;
    pkSec(); heroPaint(); copyPaint();
    // (no zone ticked: the lowest real price of a zone, „de la”, with its crossed price)
    var low = none && ZONED ? zonesNow().map(lineFor).sort(function (a, b) { return a.price - b.price; })[0] : null;
    $$('[data-tp-price]').forEach(function (el) { setText(el, low ? 'de la ' + lei(low.price) : lei(tot)); });
    $$('[data-tp-full]').forEach(function (el) { setText(el, lei(low ? low.full : totF)); });
    $$('[data-tp-save]').forEach(function (el) { setText(el, 'Economisești ' + lei(totF - tot)); });
    var per = perOf(ls, tot) + (T.x ? ' · încă\u00a0-' + T.x.pct + '%' : '');
    $$('[data-tp-per]').forEach(function (el) { if (el.textContent !== per) el.textContent = per; });
    // (Full Body / Full Face ticked: its name, also when it is every zone at the zones' price, allDear)
    var A0 = S.all ? allName() : '', ex0 = exNow();
    var nm = none ? CFG.name : A0 ? CFG.name + ' ' + A0 + (ex0.length ? ' + ' + ex0.join(' + ') : '') : multi ? CFG.name + ' ' + andJoin(S.zones) : c.name;
    $$('[data-tp-name]').forEach(function (el) { setText(el, nm); });
    $$('.tp-pct').forEach(function (el) { el.textContent = '-' + (low ? pctOf(low.full, low.price) : totF > 0 ? pctOf(totF, tot) : S.pct) + '%'; });
    var zn = $('[data-tp-zn]'), zl = none ? '' : A0 ? A0 + (ex0.length === 1 ? ' + ' + ex0[0] : ex0.length ? ' + ' + ex0.length + ' zone' : '') : (multi ? (ls.length > 2 ? ls.length + ' zone' : S.zones.join(' + ')) : c.label);
    if (zn && zn.textContent !== zl) {
      if (reduce) zn.textContent = zl;
      else { zn.classList.add('sw'); setTimeout(function () { zn.textContent = zl; zn.classList.remove('sw'); }, 220); }
    }
    // the zone everywhere: chips, map dots, map regions
    var picked = EPI ? S.key : S.zone;
    var A = allName();
    $$('[data-tp-zone]').forEach(function (b) {
      var bz = b.getAttribute('data-tp-zone');
      var on = EPI ? bz === picked : bz === A ? S.all : ((S.all && isCov(bz)) || S.zones.indexOf(bz) > -1);
      if (b.tagName === 'BUTTON') b.setAttribute('aria-pressed', String(on)); else b.classList.toggle('on', on);
      // (a laser package's row: chosen, its price and what one visit costs, the server's; one the server does not sell goes)
      if (EPI) {
        var r0 = b.closest('.tp-zr'), k0 = epiRow(bz), q0 = CAT && CAT[bz];
        if (r0) { r0.classList.toggle('on', on); r0.hidden = !!CAT && !q0; }
        if (k0 && q0) { var zp0 = $('[data-tp-zp]', b), zs0 = $('[data-tp-zs]', b), t0 = lei(q0.price), s0 = epiPer(k0.n, q0.price, q0.full, true); if (zp0 && zp0.textContent !== t0) zp0.textContent = t0; if (zs0 && zs0.textContent !== s0) zs0.textContent = s0; }
      }
    });
    $$('.tp-map.pick [data-tp-region]').forEach(function (r) { var rz = r.getAttribute('data-tp-region'); r.classList.toggle('on', EPI ? rz === picked : (S.all && isCov(rz)) || S.zones.indexOf(rz) > -1); });
    // each zone's own price on its row, at its own sessions (its stepper under its name, once ticked); the all-zones option's
    // price on its row, with the sessions a tick on it brings (the most a zone has); „mai avantajos” on it when the zones ticked
    // cost as much or more
    if (ZONED) {
      var cz = covNow(), ci = covInfo(), mQ = S.all ? S.qa : maxQ();
      // (Full Face / Full Body at m sessions, never dearer than its zones at m: as the cart has it, v2/shop.js allRows)
      var allAt = function (m) { return A && cz.length ? Math.min(costAt(lineFor(A), m), cz.reduce(function (s0, z) { return s0 + costAt(lineFor(z), m); }, 0)) : 0; };
      $$('.tp-ck [data-tp-zone]').forEach(function (b) {
        var bz = b.getAttribute('data-tp-zone'), isA = b.classList.contains('all'), r = b.closest('.tp-zr'), lz = lineFor(bz), ok = lz && lz.ok !== false && lz.price;
        // (under Full Face / Full Body a zone it holds costs nothing more and has no sessions of its own: „inclus”; HIFU Gât and
        // Decolteu, apart from it, keep their price and their sessions)
        var inc = !isA && S.all && cz.indexOf(bz) > -1;
        var on = isA ? S.all : inc || S.zones.indexOf(bz) > -1, q = isA ? (S.all ? S.qa : 0) : !inc && on ? qz(bz) : 0;
        var t = !ok ? '' : isA ? lei(allAt(mQ)) : inc ? 'inclus' : lei(on ? costAt(lz, q) : lz.price);
        var el = $('[data-tp-zp]', b); if (el && el.textContent !== t) el.textContent = t;
        if (isA) {
          var sm = $('.tp-zl small', b), sub = (ci && ci.text ? 'toată fața: ' + ci.text : (bz === FF ? 'toată fața, ' : '') + 'toate cele ' + cz.length + ' zone') + (!S.all && mQ > 1 ? ', câte ' + mQ + ' ședințe' : '');
          if (sm && sm.textContent !== sub) sm.textContent = sub;
          var zc = S.zones.filter(function (z) { return cz.indexOf(z) > -1; }), sum = zc.reduce(function (s0, z) { return s0 + costAt(lineFor(z), qz(z)); }, 0);
          b.classList.toggle('deal', !S.all && zc.length > 1 && !!ok && sum >= allAt(mQ));
        }
        if (r) { r.classList.toggle('on', on); stepPaint($('.tp-zs', r), q); }
      });
    }
    $$('[data-tp-n]').forEach(function (b) { b.setAttribute('aria-pressed', String(+b.getAttribute('data-tp-n') === n)); });
    if (DD) DD.paint(none ? [] : A0 ? [A0].concat(ex0) : S.zones.slice());
    pairsPaint();
    // (the laser's packages: how many are left of the 30, the server's count; none: „S-au terminat”, 2.12)
    // (the stock is the packages': a single session is never „S-au terminat”)
    var st = EPI && S.stock && S.stock.max > 0 ? S.stock : null, gone = !!st && !(st.left > 0) && /^scara-/.test(S.key);
    $$('[data-tp-left]').forEach(function (el) { var t = st && /^scara-/.test(S.key) ? (gone ? 'S-au terminat' : 'Mai sunt ' + st.left + ' din ' + st.max) : ''; if (el.textContent !== t) el.textContent = t; });
    // the buttons: what the cart holds of this treatment is what she chose → finish
    var mine = !none && (EPI ? !!S.inCart[keyOf(c.id, '')] : sameAsCart(ls));
    $$('[data-tp-add]').forEach(function (b) {
      var bar = !!b.closest('[data-tp-bar]'), sm = b.classList.contains('sm');
      b.classList.toggle('in', mine);
      var st = (mine ? 'in' : 'out') + (bar || sm ? 's' : '');
      if (none) st = 'none';
      if (gone && !mine) st = 'gone';
      if (b.getAttribute('data-st') !== st) { b.setAttribute('data-st', st); b.innerHTML = st === 'gone' ? 'S-au terminat' : none ? 'Alege o zonă' : mine ? (bar || sm ? 'Finalizează' : '&#10003; În coș · Finalizează') + ARROW : (bar || sm ? 'Programează' : 'Programează online') + ARROW; }
      b.disabled = st === 'gone' || (!none && ls.some(function (l) { return !l.ok; }));
    });
  }
  var ARROW = '<svg class="ar" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  // a row's sessions: they unfold under its name when it is ticked (and fold away when it is not, or under Full Face / Full Body)
  function stepPaint(zs, q) {
    if (!zs) return;
    zs.classList.toggle('off', !q);
    if (!q) return; // (folding away, it keeps its last number)
    var o = $('output', zs); if (o && o.textContent !== String(q)) setText(o, String(q));
    var m = $('[data-tp-q="-1"]', zs), p = $('[data-tp-q="1"]', zs);
    if (m) m.disabled = q <= 1;
    if (p) p.disabled = q >= 10;
  }
  var MINUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 12h12"/></svg>';
  var PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 6v12M6 12h12"/></svg>';
  // (a page written before 2.12, still in a browser's cache: its rows get their frame and their sessions here, Full Face / Full
  // Body goes first, the count for all the zones goes away)
  (function rowsUp() {
    var ck = $('.tp-chips.tp-ck');
    if (!ck || !ZONED) return;
    var esc = function (t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    $$('[data-tp-zone]', ck).forEach(function (b) {
      if (b.parentNode.classList.contains('tp-zr')) return;
      var z = esc(b.getAttribute('data-tp-zone')), w = document.createElement('div');
      w.className = 'tp-zr' + (b.classList.contains('all') ? ' all' : '');
      b.parentNode.insertBefore(w, b); w.appendChild(b);
      if (!$('.tp-zl small', b)) { var zl = $('.tp-zl', b); if (zl) zl.appendChild(document.createElement('small')); }
      w.insertAdjacentHTML('beforeend', '<div class="tp-zs off"><div><div class="tp-zs-in"><span class="tp-zs-l">Ședințe</span><div class="tp-step" role="group" aria-label="Ședințe, ' + z + '">' +
        '<button type="button" data-tp-q="-1" data-tp-qz="' + z + '" aria-label="O ședință mai puțin, ' + z + '" disabled>' + MINUS + '</button><output aria-live="polite">1</output>' +
        '<button type="button" data-tp-q="1" data-tp-qz="' + z + '" aria-label="Încă o ședință, ' + z + '">' + PLUS + '</button></div></div></div></div>');
    });
    var a = $('.tp-zr.all', ck); if (a && a !== ck.firstElementChild) ck.insertBefore(a, ck.firstElementChild);
    $$('[data-tp-n]').forEach(function (b) { var o = b.closest('.tp-opt'); if (o) o.style.display = 'none'; });
  })();
  // ---- the zones in a dropdown (the owner, 3.12: the list was very long): one button, „Alege zone”, the same rows unfold out of
  // it and fold back into it; closed, it says what she ticked („Gușă”, „Gușă + 2”). Nothing ticked and „Programează”: it opens
  // and asks for a zone. The laser's three rows (.tp-one) stay as they are
  var DD = (function ddUp() {
    var ck = $('.tp-chips.tp-ck:not(.tp-one)');
    if (!ck || !ZONED) return null;
    var dd = ck.closest('.tp-dd'), opt = ck.closest('.tp-opt') || ck.parentNode;
    if (!dd) {
      dd = document.createElement('div'); dd.className = 'tp-dd';
      dd.innerHTML = '<button type="button" class="tp-dd-b" aria-expanded="false" aria-controls="tp-dd-p"><span class="tp-dd-t"><small></small><b>Alege zone</b></span>' +
        '<svg class="tp-dd-c" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>' +
        '<div class="tp-dd-p" id="tp-dd-p"><div><div class="tp-dd-in"></div></div></div>';
      ck.parentNode.insertBefore(dd, ck); $('.tp-dd-in', dd).appendChild(ck);
    }
    opt.classList.add('dd');
    var b = $('.tp-dd-b', dd), p = $('.tp-dd-p', dd), tb = $('.tp-dd-t b', dd), ts = $('.tp-dd-t small', dd), last = null;
    function set(on) {
      dd.classList.toggle('open', on); b.setAttribute('aria-expanded', String(on));
      if ('inert' in p) p.inert = !on; else p.setAttribute('aria-hidden', String(!on));
    }
    set(false);
    b.addEventListener('click', function () { set(!dd.classList.contains('open')); });
    return {
      paint: function (names) {
        if (names.length) dd.classList.remove('ask');
        var ask = !names.length && dd.classList.contains('ask');
        var t = names.length ? names[0] + (names.length > 1 ? ' + ' + (names.length - 1) : '') : ask ? 'Alege o zonă' : 'Alege zone';
        var s = names.length ? (names.length > 1 ? andJoin(names) : 'Zona aleasă') : ask ? 'bifează una sau mai multe' : '';
        var k = t + '|' + s; if (k === last) return; last = k;
        tb.textContent = t; ts.textContent = s;
        dd.classList.toggle('has', !!names.length);
        b.setAttribute('aria-label', names.length ? 'Zonele alese: ' + andJoin(names) + '. Schimbă zonele' : 'Alege zone');
      },
      // („Programează” with nothing ticked: the list opens, comes into view and asks, softly)
      ask: function () {
        set(true);
        dd.classList.remove('ask'); void dd.offsetWidth; dd.classList.add('ask');
        last = null; paint();
        setTimeout(function () { dd.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); }, reduce ? 0 : 60);
      }
    };
  })();
  // this treatment in the cart (v2/shop.js keeps a line per zone): its zones and their sessions, its Full Face / Full Body; the
  // page's choice in the same words, so the two can be compared
  function procLines(list) {
    var ids = {}; ids[CFG.id] = 'z'; ids[CFG.id + '-toate'] = 'a'; if (FULLF[CFG.id]) ids[FULLF[CFG.id]] = 'a';
    var out = [];
    (list || []).forEach(function (l) {
      if (!l || !l.id) return;
      var p = CAT && CAT[l.id], m = /^(.+)-x(\d+)$/.exec(l.id), base = p && p.pack ? p.base : m && !(p && !p.pack) ? m[1] : l.id, k = ids[base];
      if (!k) return;
      var pack = p ? p.pack || 1 : m ? +m[2] : 1;
      out.push({ base: base, zone: k === 'a' ? '' : l.zone || '', ses: clamp((Number(l.qty) || 1) * pack, 1, 10), all: k === 'a' });
    });
    return out;
  }
  var sigOf = function (a) { return a.map(function (x) { return x.base + '|' + x.zone + '|' + x.ses; }).sort().join(','); };
  function sameAsCart(ls) { return sigOf(procLines(S.cart)) === sigOf(ls.map(function (c) { return { base: c.id, zone: c.zone || '', ses: c.n || 1 }; })); }
  // the page shows what the cart holds of this treatment (the owner, 2.12: a count changed in the cart is the count here too, never
  // put back from what the page had): once at the start and whenever the cart's lines of it change; with nothing of it in the
  // cart, the page keeps her choice. The zone an ad sent her to is ticked too, the first time, when the cart does not have it yet.
  var cartSig = null;
  function cartSync() {
    if (EPI) return;
    var mine = procLines(S.cart), sig = sigOf(mine), first = cartSig === null;
    if (sig === cartSig) return;
    cartSig = sig;
    if (!mine.length) return;
    if (!ZONED) { if (mine.length === 1 && !mine[0].zone) S.n = mine[0].ses; return; }
    var A = allName(), zs = zonesNow(), cz = covNow(), al = mine.filter(function (x) { return x.all; })[0];
    var zq = {}; mine.forEach(function (x) { if (!x.all && zs.indexOf(x.zone) > -1) zq[x.zone] = x.ses; });
    // (the zones apart from Full Face, HIFU Gât and Decolteu, with their sessions)
    var apart = function () { S.zones = zs.filter(function (z) { return zq[z] && cz.indexOf(z) < 0; }); S.zones.forEach(function (z) { S.zq[z] = zq[z]; }); };
    if (al && A) {
      if (!S.all) S.prev = snap();
      S.all = true; S.qa = al.ses; apart();
    } else {
      var zl = zs.filter(function (z) { return zq[z]; });
      if (!zl.length) return;
      if (A && cz.length > 1 && cz.every(function (z) { return zq[z]; }) && cz.every(function (z) { return zq[z] === zq[cz[0]]; })) { if (!S.all) S.prev = snap(); S.all = true; S.qa = zq[cz[0]]; apart(); }
      else {
        S.all = false; S.prev = null; S.zones = zl; S.zq = zq;
        if (first && ZONA && zs.indexOf(ZONA) > -1 && !zq[ZONA]) { S.zq[ZONA] = 1; S.zones = zs.filter(function (z) { return S.zq[z]; }); }
      }
    }
    S.zone = S.all ? (S.zones.indexOf(S.zone) > -1 ? S.zone : A) : first && ZONA && S.zones.indexOf(ZONA) > -1 ? ZONA : S.zones.indexOf(S.zone) > -1 ? S.zone : S.zones[S.zones.length - 1];
  }

  // ---- the cart (v2/shop.js): its new API add({id, zone, qty}, from) opens its own popup; the older add(id, zone, qty) does not
  function shop() { return window.C360Shop && typeof window.C360Shop.add === 'function' ? window.C360Shop : null; }
  function isNew(s) { return typeof s.catalog === 'function' || typeof s.price === 'function'; }
  function addToCart(id, zone, qty, from, quiet) {
    var s = shop();
    if (!s) { location.href = BASE + 'oferte'; return false; }
    try {
      if (isNew(s)) s.add({ id: id, zone: zone || '', qty: qty || 1 }, from);
      else { s.add(id, zone || '', qty || 1); if (!quiet && typeof s.open === 'function') setTimeout(function () { s.open(); }, 80); }
    } catch (e) { return false; }
    S.inCart[keyOf(id, zone)] = 1;
    return true;
  }
  function openCart() { var s = shop(); if (s && typeof s.open === 'function') s.open(); }
  // what is already in her cart (kept by shop.js on this device); read again whenever the cart changes (a line taken out in the
  // cart, a zone changed in the popup), so the buttons never say „În coș” for something that is not
  function syncCart() {
    var list = null, s = shop();
    if (s && typeof s.lines === 'function') { try { list = s.lines(); } catch (e) { list = null; } }
    if (!list) { try { var kept = JSON.parse(localStorage.getItem('c360-shop3') || 'null'); list = kept && Array.isArray(kept.cart) ? kept.cart : []; } catch (e) { list = []; } }
    S.inCart = {}; S.cart = list;
    list.forEach(function (l) { if (l && l.id) S.inCart[keyOf(l.id, l.zone)] = 1; });
    // the bag counts cards, as the cart shows them (a procedure with all its zones is one card, v2/shop.js)
    if (s && typeof s.cards === 'function') { try { return s.cards(); } catch (e) { /* the lines */ } }
    return list.length;
  }
  syncCart(); cartSync();
  document.addEventListener('c360:cart', function () { bagPaint(syncCart()); cartSync(); paint(); });
  document.addEventListener('c360:shop', function () { bagPaint(syncCart()); cartSync(); paint(); });
  // the bar's bag: how many lines are in the cart; a tap opens it
  function bagPaint(n) {
    var b = $('[data-tp-bag]'); if (!b) return;
    b.hidden = !n;
    var i = $('i', b); if (i) i.textContent = n || '';
    b.setAttribute('aria-label', n ? 'Coșul tău, ' + n + (n === 1 ? ' tratament' : ' tratamente') : 'Coșul tău');
  }
  bagPaint(syncCart());
  // what goes well with it: the paired treatment on the zone she picked here when it has it (Liposonix Coapse → EMS Coapse)
  function pairZone(p) { return p && p.zones && p.zones.length ? (p.zones.indexOf(S.zone) > -1 ? S.zone : p.zones[0]) : ''; }
  function pairsPaint() {
    $$('[data-tp-pair] [data-tp-plus]').forEach(function (b) {
      var id = b.getAttribute('data-tp-plus'), p = CAT && CAT[id], z = pairZone(p), on = !!S.inCart[keyOf(id, z)];
      b.classList.toggle('in', on);
      var nm = p ? p.name + (z ? ' ' + z : '') : '';
      if (nm) b.setAttribute('aria-label', on ? nm + ', în coș' : 'Adaugă ' + nm + ' în coș');
    });
  }

  // ---- taps
  root.addEventListener('click', onTap);
  // (the bar sits inside the page's root: one listener, else a tap on its button adds and then opens the cart at once)
  var bar = $('[data-tp-bar]'); if (bar && !root.contains(bar)) bar.addEventListener('click', onTap);
  function onTap(e) {
    var t = e.target;
    var zq = t.closest('[data-tp-q]');
    if (zq) { if (!zq.disabled) stepZone(zq.getAttribute('data-tp-qz'), +zq.getAttribute('data-tp-q')); return; }
    var z = t.closest('[data-tp-zone]');
    if (z) { pickZone(z.getAttribute('data-tp-zone'), z); return; }
    var nb = t.closest('[data-tp-n]');
    if (nb) { S.n = +nb.getAttribute('data-tp-n') || 1; paint(); return; }
    var a = t.closest('[data-tp-add]');
    if (a) {
      var ls = lines();
      if (!ls.length) { if (DD) DD.ask(); else { var ck = $('.tp-ck'); if (ck) ck.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' }); } return; }
      // (what the cart holds of it is what she chose: the cart opens)
      if (EPI ? !!S.inCart[keyOf(ls[0].id, '')] : sameAsCart(ls)) { openCart(); return; }
      var items = ls.map(function (c) { var pk = packFor(c, c.n); return { id: pk ? pk.id : c.id, zone: c.zone, qty: pk ? 1 : c.n }; });
      var sh = shop();
      // (a laser package: into the cart and the cart opens, as its banner does)
      if (EPI && sh && typeof sh.addMany === 'function') { sh.addMany([{ id: ls[0].id, zone: '', qty: 1 }], a); S.inCart[keyOf(ls[0].id, '')] = 1; paint(); return; }
      // a treatment with zones: its card in the cart becomes exactly her choice here, each zone at its own sessions (a zone she
      // unticked here goes, a count changed here is the count there)
      if (ZONED && sh && typeof sh.put === 'function') { sh.put(CFG.id, items, a); return; }
      // (one line: the cart's add sets its sessions; the cart of before, several lines: each one not in the cart yet)
      if (items.length === 1) { if (addToCart(items[0].id, items[0].zone, items[0].qty, a)) paint(); return; }
      var todo = items.filter(function (x) { return !S.inCart[keyOf(x.id, x.zone)]; });
      if (!todo.length) { openCart(); return; }
      if (sh && typeof sh.addMany === 'function') { sh.addMany(todo, a); todo.forEach(function (x) { S.inCart[keyOf(x.id, x.zone)] = 1; }); paint(); return; }
      todo.forEach(function (x, i) { addToCart(x.id, x.zone, x.qty, i === todo.length - 1 ? a : null, i < todo.length - 1); });
      paint();
      return;
    }
    var pk = t.closest('[data-tp-pk]');
    if (pk) {
      if (pk.classList.contains('in')) { openCart(); return; }
      if (addToCart(pk.getAttribute('data-tp-pk'), pk.getAttribute('data-tp-pkz'), 1, pk, true)) { pkKey = ''; pkSec(); }
      return;
    }
    var pl = t.closest('[data-tp-plus]');
    if (pl) {
      var pid = pl.getAttribute('data-tp-plus'), p = CAT && CAT[pid], pz = pairZone(p);
      if (pl.classList.contains('in')) { openCart(); return; }
      if (addToCart(pid, pz, 1, pl, true)) { pl.classList.add('in'); pl.setAttribute('aria-label', 'În coș'); }
      return;
    }
    var st = t.closest('[data-tp-s]');
    if (st) { anim.jump(+st.getAttribute('data-tp-s')); return; }
    var pv = t.closest('[data-tp-play]');
    if (pv) { var fig = pv.closest('.tp-vid'), v = fig && $('video', fig); if (v) { v.controls = true; fig.classList.add('playing'); var pr = v.play(); if (pr && pr.catch) pr.catch(function () {}); } return; }
  }
  function pickZone(v, from) {
    if (EPI) { if (!epiRow(v)) return; S.key = v; paint(); } else toggleZone(v);
    // a tap on the map: the chip of that zone comes into view in the buy box's row (laser zones scroll sideways)
    var chip = $('.tp-chips [data-tp-zone="' + v.replace(/"/g, '') + '"]');
    if (chip && chip.parentNode.classList.contains('sc')) { var row = chip.parentNode; row.scrollLeft = chip.offsetLeft - row.clientWidth / 2 + chip.offsetWidth / 2; }
    if (from && from.closest && from.closest('svg') && navigator.vibrate) { try { navigator.vibrate(8); } catch (e) { /* none */ } }
  }

  // ---- the server's catalog and clock
  function load() {
    var get = function () { return fetch('/api/shop', { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }); };
    // the answer the page's head already asked for (window.C360Pre, the same one v2/shop.js uses), else its own
    var pre = window.C360Pre && window.C360Pre.shop;
    return (pre ? pre.catch(get) : get()).then(function (d) {
      if (!d || !d.ok || !Array.isArray(d.products)) return;
      CAT = {}; d.products.forEach(function (p) { CAT[p.id] = p; });
      PK = Array.isArray(d.packs) ? d.packs : []; PK.forEach(function (p) { CAT[p.id] = CAT[p.id] || p; });
      if (d.terms) { if (d.terms.end) END = Date.parse(d.terms.end); if (d.terms.now) offset = d.terms.now - Date.now(); if (d.terms.pct) S.pct = d.terms.pct; S.stock = d.terms.epiStock || null; }
      // the zones the server sells (a chip it does not know goes away)
      var q = CAT[CFG.id];
      if (!EPI && q && q.zones && q.zones.length) {
        $$('[data-tp-zone]').forEach(function (b) { var z = b.getAttribute('data-tp-zone'), ok = q.zones.indexOf(z) > -1 || (z === ALLZ && !!CAT[CFG.id + '-toate']) || (z === FF && !!(FULLF[CFG.id] && CAT[FULLF[CFG.id]])); if (b.tagName === 'BUTTON') { b.hidden = !ok; var w = b.parentNode.classList.contains('tp-zr') ? b.parentNode : null; if (w) w.hidden = !ok; } else b.style.display = ok ? '' : 'none'; });
        S.zones = S.zones.filter(function (z) { return q.zones.indexOf(z) > -1; });
        Object.keys(S.zq).forEach(function (z) { if (S.zones.indexOf(z) < 0) delete S.zq[z]; });
        if (S.all && !allName()) S.all = false;
        // (a zone the server does not sell: the last one ticked, else none; nothing is ticked for her, 3.12)
        if (S.zone && q.zones.indexOf(S.zone) < 0 && !(S.zone === ALLZ && CAT[CFG.id + '-toate']) && !(S.zone === FF && FULLF[CFG.id] && CAT[FULLF[CFG.id]])) S.zone = S.all ? allName() : S.zones[S.zones.length - 1] || '';
      }
      // what goes well with it: the server's prices; a treatment it does not sell keeps only its link
      $$('[data-tp-pair]').forEach(function (el) {
        var b = $('[data-tp-plus]', el), p = b && CAT[b.getAttribute('data-tp-plus')];
        if (!p) { if (b) b.hidden = true; return; }
        var pp = $('[data-tp-pp]', el), pf = $('[data-tp-pf]', el), pzz = pairZone(p), o = pzz && p.zp && p.zp[pzz];
        if (pp) pp.textContent = lei(o ? o.price : p.price); if (pf) pf.textContent = lei(o ? o.full : p.full);
      });
      syncCart(); cartSync(); paint(); tick();
    }).catch(function () { /* the page keeps the list price at -50% */ });
  }

  // ---- the time left: days, hours, minutes, seconds
  function tick() {
    var ms = Math.max(0, END - (Date.now() + offset)), s = Math.floor(ms / 1000);
    var v = [Math.floor(s / 86400), Math.floor(s % 86400 / 3600), Math.floor(s % 3600 / 60), s % 60];
    $$('[data-tp-tm] [data-u]').forEach(function (b) { var x = v[+b.getAttribute('data-u')]; b.textContent = (x < 10 ? '0' : '') + x; });
    $$('[data-tp-tm] [data-uu]').forEach(function (el) { var k = +el.getAttribute('data-uu'), one = v[k] === 1; el.textContent = k === 0 ? (one ? 'zi' : 'zile') : k === 1 ? (one ? 'oră' : 'ore') : k === 2 ? 'min' : 'sec'; });
    // the time is up (the offer ended): no countdown stuck at 00
    $$('[data-tp-tm]').forEach(function (el) { var d = ms > 0 ? '' : 'none'; if (el.style.display !== d) el.style.display = d; });
  }
  tick(); setInterval(tick, 1000);

  // ---- the phone's buy bar: there from the first screen (the ad's visitor sees the price and the button at once), away only
  // while the buy box or the last call is in sight (the same price and button twice, one over the other)
  var buy = $('[data-tp-buy]'), endC = $('.tp-end-c'), pick = $('.tp-pick'), barOn = null, boxOn = null, ticking = false;
  document.body.classList.add('tp-page');
  function inSight(el, h) { var r = el && el.getBoundingClientRect(); return !!(r && r.height && r.top < h - 96 && r.bottom > 96); }
  function barCheck() {
    ticking = false;
    if (!bar || !buy) return;
    var h = innerHeight, box = inSight(buy, h) || inSight(endC, h);
    var pr = pick && pick.getBoundingClientRect(), atPick = pr && pr.height && pr.top < h && pr.bottom > 0;
    var on = !box && !atPick && innerWidth < 960;
    // the shop's cart bar never sits over the buy box's own button (on a computer too)
    if (box !== boxOn) { boxOn = box; document.body.classList.toggle('tp-buy-on', box); }
    if (on !== barOn) {
      barOn = on;
      bar.classList.toggle('on', on); bar.setAttribute('aria-hidden', String(!on));
      $$('button', bar).forEach(function (b) { b.tabIndex = on ? 0 : -1; });
      document.body.classList.toggle('tp-bar-on', on); document.body.classList.toggle('pp-bar-on', on);
    }
  }

  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(barCheck); } }, { passive: true });
  addEventListener('resize', barCheck);
  // the cookie question also sits at the bottom (on the first visit, the ad's visitor): while it is open the bar waits above it
  var ck = $('.ck');
  function ckLift() {
    if (!bar || !ck) return;
    var on = document.body.classList.contains('ck-open') && !ck.hidden, v = '';
    if (on) { var cs = getComputedStyle(ck); v = Math.round((parseFloat(cs.bottom) || 10) + ck.offsetHeight + 10) + 'px'; }
    if (bar.style.bottom !== v) bar.style.bottom = v;
  }
  if (ck && window.MutationObserver) new MutationObserver(ckLift).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  addEventListener('resize', ckLift);
  ckLift();

  // ---- the explainer: step 1, 2, 3 while it is in sight; a tap jumps to a step and it goes on from there
  var anim = (function () {
    var fig = $('[data-tp-anim]'), lis = fig ? $$('.tp-steps li', fig.parentNode) : [];
    var DUR = [3600, 3600, 4400], i = 0, timer = 0, seen = false, vis = false;
    function set(k, instant) {
      if (!fig) return;
      if (instant) fig.classList.add('nt');
      fig.setAttribute('data-step', String(k));
      for (var s = 1; s <= 3; s++) fig.classList.toggle('s' + s, k >= s);
      lis.forEach(function (li, j) {
        li.classList.toggle('on', j === k - 1); li.classList.toggle('done', j < k - 1);
        li.style.setProperty('--dur', DUR[j] + 'ms');
        var bar = $('.bar i', li); if (bar && j === k - 1) { bar.style.animation = 'none'; void bar.offsetWidth; bar.style.animation = ''; }
      });
      if (instant) { void fig.offsetWidth; fig.classList.remove('nt'); }
      i = k;
    }
    function next() {
      clearTimeout(timer);
      if (!vis || document.hidden) return;
      if (i < 3) { set(i + 1); timer = setTimeout(next, DUR[i - 1]); return; }
      // the loop starts over: a soft fade, back to the start, step 1
      fig.classList.add('rst');
      timer = setTimeout(function () {
        set(0, true); fig.classList.remove('rst');
        timer = setTimeout(next, 420);
      }, 480);
    }
    function start() { if (reduce) return; fig.classList.add('run'); clearTimeout(timer); timer = setTimeout(i === 0 ? next : next, i === 0 ? 350 : DUR[Math.max(0, i - 1)]); }
    function stop() { clearTimeout(timer); if (fig) fig.classList.remove('run'); }
    function jump(k) {
      if (!fig) return;
      clearTimeout(timer);
      if (k < i) { set(0, true); }
      set(k);
      if (!reduce && vis) timer = setTimeout(next, DUR[k - 1] + 2600);
    }
    if (fig) {
      if (reduce) { set(3, true); fig.parentNode.classList.add('still'); }
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (es) {
          es.forEach(function (en) { vis = en.isIntersecting; if (vis) { seen = true; start(); } else stop(); });
        }, { threshold: 0.35 }).observe(fig);
      } else if (!reduce) { vis = true; start(); }
      document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else if (vis) start(); });
    }
    return { jump: jump };
  })();

  // ---- the questions open and close softly
  $$('.tp-faq details, .tp-cond').forEach(function (d) {
    var sum = $('summary', d), body = $('.a', d);
    if (!sum || !body || reduce || !body.animate) return;
    sum.addEventListener('click', function (e) {
      e.preventDefault();
      if (d._busy) return;
      d._busy = true;
      if (!d.open) {
        d.open = true;
        var h = body.scrollHeight;
        body.animate([{ height: '0px', opacity: 0 }, { height: h + 'px', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' }).onfinish = function () { d._busy = false; };
      } else {
        var h2 = body.scrollHeight;
        body.animate([{ height: h2 + 'px', opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 320, easing: 'cubic-bezier(.65,0,.35,1)' }).onfinish = function () { d.open = false; d._busy = false; };
      }
    });
  });

  // ---- the 3D loops: loaded when close, playing only while in sight (silent, in a loop); with less motion, a still with controls
  $$('video[data-tp-auto]').forEach(function (v) {
    var load = function () { if (!v.getAttribute('src') && v.getAttribute('data-src')) v.src = v.getAttribute('data-src'); };
    if (reduce) { load(); v.controls = true; return; }
    v.muted = true;
    if (!('IntersectionObserver' in window)) { load(); v.autoplay = true; return; }
    new IntersectionObserver(function (es) { es.forEach(function (en) { if (en.isIntersecting) { load(); var p = v.play(); if (p && p.catch) p.catch(function () {}); } else if (v.getAttribute('src')) v.pause(); }); }, { threshold: 0.25, rootMargin: '200px 0px' }).observe(v);
  });

  // ---- the treatment's own picture, when it exists after the page was made (v2/art.json)
  var img = $('[data-tp-img]'), stage = img && img.closest('.tp-stage');
  // (a page made with its own full photo already has it: nothing to ask)
  if (img && stage && !stage.classList.contains('own') && !stage.classList.contains('full')) {
    (window.C360Pre && window.C360Pre.art ? window.C360Pre.art : fetch('/v2/art.json', { headers: { Accept: 'application/json' } }).then(function (r) { return r.ok ? r.json() : null; })).then(function (a) {
      var x = a && (a[CFG.id] || a[CFG.page]);
      if (!x || !x.img || img.getAttribute('src') === x.img) return;
      var pre = new Image();
      pre.onload = function () { img.classList.add('fade'); setTimeout(function () { img.src = x.img; img.style.objectPosition = 'center bottom'; img.classList.remove('fade'); stage.classList.add('own'); }, 400); };
      pre.src = x.img;
    }).catch(function () { /* keep the cut-out */ });
  }

  // ---- Meta: the treatment's page was seen (ViewContent), once, only with her consent (like the cart's AddToCart)
  var vcDone = false;
  function vc() {
    if (vcDone || !window.fbq || !window.C360_CONSENT) return;
    vcDone = true;
    try { var c = cur(); window.fbq('track', 'ViewContent', { content_ids: [c.id], content_type: 'product', content_name: c.name, value: c.price, currency: 'RON' }); } catch (e) { /* no pixel */ }
  }
  setTimeout(vc, 1200);
  document.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('[data-ck="y"]')) setTimeout(vc, 300); });

  // ---- the real results, a slow slider (the owner, 2.12: „slider cu rezultatele, care se învârte încet, cu săgeți și puncte jos”):
  //      every 5 seconds the next case comes in from the right, slowly; the arrows, the dots and a swipe move it too; it waits while
  //      the mouse is on it, a little after a tap, while it is out of sight and with reduced motion; endless (copies at both ends,
  //      so after the last case comes the first, carried, never rewound). All the cases fit: it stands still, without arrows.
  function slider(root) {
    var vp = root.querySelector('.tp-cases'), tr = root.querySelector('.tp-sl-tr'), nav = root.querySelector('.tp-sl-nav'), dots = root.querySelector('.tp-sl-dots');
    if (!vp || !tr || !nav || !dots) return;
    var real = [].slice.call(tr.children), n = real.length;
    if (n < 2) return;
    var C = Math.min(3, n);
    var copy = function (el) { var k = el.cloneNode(true); k.setAttribute('aria-hidden', 'true'); k.classList.add('cp'); return k; };
    var pre = document.createDocumentFragment();
    real.slice(n - C).forEach(function (el) { pre.appendChild(copy(el)); });
    tr.insertBefore(pre, tr.firstChild);
    real.slice(0, C).forEach(function (el) { tr.appendChild(copy(el)); });
    dots.innerHTML = real.map(function (el, k) { return '<button type="button" aria-label="Cazul ' + (k + 1) + ' din ' + n + '"></button>'; }).join('');
    var ds = [].slice.call(dots.children);
    var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    var i = 0, P = 1, fit = false, seen = false, hold = false, timer = 0, lastW = 0;
    var per = function () { return Math.max(1, parseInt(getComputedStyle(root).getPropertyValue('--per'), 10) || 1); };
    var place = function (anim, px) {
      tr.style.transition = anim ? '' : 'none';
      tr.style.transform = 'translate3d(' + (px ? 'calc(' + (-(i + C) * 100 / P) + '% + ' + px + 'px)' : (-(i + C) * 100 / P) + '%') + ',0,0)';
      if (!anim) void tr.offsetWidth;
      var on = ((i % n) + n) % n;
      ds.forEach(function (d, k) { if (k === on) d.setAttribute('aria-current', 'true'); else d.removeAttribute('aria-current'); });
    };
    // back inside the real cases (after a turn through the copies), without a move
    var norm = function () { if (i >= n || i < 0) { i = ((i % n) + n) % n; place(false); } };
    var step = function (d) { if (fit) return; norm(); i += d; place(true); };
    var stop = function () { clearTimeout(timer); timer = 0; };
    var go = function (ms) { stop(); if (still || fit || hold || !seen || document.hidden) return; timer = setTimeout(function () { step(1); go(); }, ms || 5000); };
    tr.addEventListener('transitionend', function (e) { if (e.target === tr && e.propertyName === 'transform') norm(); });
    var layout = function () {
      var w = root.clientWidth; if (w === lastW) return; lastW = w;
      P = per(); fit = n <= P;
      root.classList.toggle('sl-fit', fit); nav.hidden = fit;
      if (fit) { stop(); i = 0; tr.style.transition = 'none'; tr.style.transform = ''; return; }
      norm(); place(false); go();
    };
    root.classList.add('sl-on');
    layout();
    nav.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      if (b.hasAttribute('data-tp-sl-go')) step(Number(b.getAttribute('data-tp-sl-go')));
      else { var k = ds.indexOf(b); if (k >= 0 && !fit) { norm(); i = k; place(true); } }
      go(9000);
    });
    // a swipe (or the mouse, dragged): the row follows the finger, then goes on to the next case or back
    var pid = null, sx = 0, sy = 0, dx = 0, drag = 0;
    vp.addEventListener('pointerdown', function (e) {
      if (fit || (e.pointerType === 'mouse' && e.button !== 0)) return;
      norm(); pid = e.pointerId; sx = e.clientX; sy = e.clientY; dx = 0; drag = 0; stop();
    });
    vp.addEventListener('pointermove', function (e) {
      if (e.pointerId !== pid) return;
      var mx = e.clientX - sx, my = e.clientY - sy;
      if (!drag) { if (Math.abs(mx) < 8 && Math.abs(my) < 8) return; drag = Math.abs(mx) > Math.abs(my) ? 1 : -1; if (drag > 0) { try { vp.setPointerCapture(pid); } catch (er) { /* fine */ } } }
      if (drag < 0) return;
      dx = mx; place(false, dx);
    });
    var up = function (e) {
      if (e.pointerId !== pid) return; pid = null;
      if (drag > 0) { if (Math.abs(dx) > Math.min(70, vp.clientWidth / P / 5)) step(dx < 0 ? 1 : -1); else place(true); }
      drag = 0; go(9000);
    };
    vp.addEventListener('pointerup', up); vp.addEventListener('pointercancel', up);
    if (matchMedia('(hover: hover)').matches) {
      root.addEventListener('mouseenter', function () { hold = true; stop(); });
      root.addEventListener('mouseleave', function () { hold = false; go(); });
    }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { seen = es[0].isIntersecting; if (seen) go(); else stop(); }, { threshold: .35 }).observe(root);
    else { seen = true; go(); }
    document.addEventListener('visibilitychange', function () { if (document.hidden) stop(); else go(); });
    var rz = 0; addEventListener('resize', function () { cancelAnimationFrame(rz); rz = requestAnimationFrame(layout); });
  }
  // (3.12, George: an ad for the gușă or the contour, ?zona=gusa / contur: the gușă cases come first, the rest after them, in order)
  (function gusaFirst() {
    if (!/^(Gușă|Contur mandibular)$/.test(ZONA)) return;
    [].forEach.call(document.querySelectorAll('[data-tp-sl] .tp-sl-tr'), function (tr) {
      var fs = [].slice.call(tr.children), g = fs.filter(function (f) { var b = f.querySelector('figcaption b'); return b && /gușă/i.test(b.textContent); });
      g.concat(fs.filter(function (f) { return g.indexOf(f) < 0; })).forEach(function (f) { tr.appendChild(f); });
    });
  })();
  [].forEach.call(document.querySelectorAll('[data-tp-sl]'), slider);

  // ---- the laser's three rows (3.12): 1, 6 and 8 Full Body sessions, the 8 „Recomandat”, under „Full Body, câte ședințe?”; a page
  // written before them gets them here
  (function epiRows() {
    if (!EPI) return;
    var ck = $('.tp-ck.tp-one'); if (!ck) return;
    var l = ck.parentNode && $('.tp-l', ck.parentNode);
    if (l && l.firstChild && l.firstChild.nodeType === 3 && l.firstChild.nodeValue !== 'Full Body, câte ședințe? ') l.firstChild.nodeValue = 'Full Body, câte ședințe? ';
    var ids = $$('[data-tp-zone]', ck).map(function (b) { return b.getAttribute('data-tp-zone'); }).join();
    if (ids === EPI.map(function (k) { return k.id; }).join()) return;
    ck.innerHTML = EPI.map(function (k) {
      var on = k.id === S.key;
      return '<div class="tp-zr' + (on ? ' on' : '') + '"><button type="button"' + (k.rec ? ' class="rec"' : '') + ' data-tp-zone="' + k.id + '" aria-pressed="' + on + '"><i class="tp-box" aria-hidden="true"></i>' +
        '<span class="tp-zl">' + k.label + '<small data-tp-zs>' + epiPer(k.n, k.price, k.full, true) + '</small></span><span class="tp-zp" data-tp-zp>' + lei(k.price) + '</span></button></div>';
    }).join('');
  })();
  // ---- the order of the page (the owner, 3.12): the buy box, the real results, the Google reviews, the packages, then the rest as
  // it was (v2/tratamente.py writes it so; a page written before it gets it here, before the reveals start)
  (function order() {
    var hero = $('.tp-hero', root); if (!hero) return;
    var at = hero;
    ['.tp-res', '.tp-rev', EPI ? '.tp-pk-s' : '.tp-pairs-s'].forEach(function (q) {
      var el = $(q, root);
      if (!el || el.parentNode !== hero.parentNode) return;
      if (at.nextElementSibling !== el) at.parentNode.insertBefore(el, at.nextElementSibling);
      at = el;
    });
  })();
  // ---- the Google rating of her clinic (the owner, 3.12; each clinic's own, Timișoara 4,9 from 210 reviews, Arad 5,0 from 153,
  // api/_lib/gads-plan.js): the clinic she chose (?oras=, the cart's), the only one that does this treatment, else both
  (function score() {
    var sc = $('.tp-rev .tp-score', root); if (!sc) return;
    var city = '';
    try {
      var qo = new URLSearchParams(location.search).get('oras') || '';
      city = /^arad$/i.test(qo) ? 'Arad' : /^tim/i.test(qo) ? 'Timișoara' : '';
      if (!city) { var kc = JSON.parse(localStorage.getItem('c360-shop3') || 'null'); if (kc && (kc.city === 'Arad' || kc.city === 'Timișoara')) city = kc.city; }
    } catch (e) { /* none */ }
    var cs = CFG.cities || [];
    if (cs.length === 1) city = cs[0];
    if (!$('.tp-sc', sc)) {
      var g = $('.g', sc), st = $('.st', sc);
      var RATE = [['Timișoara', '4,9', 210], ['Arad', '5,0', 153]];
      sc.innerHTML = (g ? g.outerHTML : '') + '<div class="tp-sc">' + RATE.map(function (r) {
        return '<div class="tp-sc-c" data-tp-city="' + r[0] + '"><b>' + r[1] + '</b>' + (st ? st.outerHTML : '') + '<p><b>' + r[0] + '</b> ' + r[2] + ' recenzii Google</p></div>';
      }).join('') + '</div>';
    }
    var cells = $$('.tp-sc-c', sc), mine = cells.filter(function (c) { return c.getAttribute('data-tp-city') === city; });
    cells.forEach(function (c) { c.hidden = !!mine.length && mine.indexOf(c) < 0; });
    $('.tp-sc', sc).classList.toggle('two', cells.filter(function (c) { return !c.hidden; }).length > 1);
  })();
  // the laser's package from a link (?pachet=epilare-ia: its banner, the old /pachet-epilare-ia) and from its banner on this page
  // (v2/shop.js posterPick): the buy box takes it and comes into view
  if (EPI) {
    // (a package not among the three, inghinal and axile: the packages lower on the page come into view, once they are drawn)
    try {
      var pq = new URLSearchParams(location.search).get('pachet'), pid = pq ? 'scara-' + pq.replace(/^scara-/, '') : '';
      if (pid && epiRow(pid)) S.key = pid;
      else if (pid) { var tries = 0, look = setInterval(function () { var sec = $('.tp-pk-s'); if ((sec && !sec.hidden && $('.pst', sec)) || ++tries > 40) { clearInterval(look); if (sec && !sec.hidden) sec.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' }); } }, 150); }
    } catch (e) { /* the first */ }
    window.C360PP = { epi: function (id) {
      if (!epiRow(id)) return false;
      S.key = id; paint();
      var box = $('[data-tp-buy]');
      if (box) box.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      return true;
    } };
  }

  paint(); barCheck(); load();
})();
