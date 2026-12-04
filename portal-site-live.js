// Centrul360 portal, Admin → Site → Trafic → Acum: the carts, live (the owner, 4.12: „la Site să am și coșurile active și când
// sunt live; să-mi scrie și coșul activ și checkout-ul, ca să am toate datele astea”).
// Under the globe: the numbers (who is on the site, the carts open and what is in them, the payments started and paid today), then
// two lists. „Pe site acum”: each visitor with her step (a page, a treatment, the cart, the clinic and the hour, the payment, paid),
// how long she has been on it, her cart, where she came from, her city, phone or computer. „Coșuri”: every cart of the last hours,
// the ones on the site now first, with how far she got and whether she left or paid; a cart whose payment page made an order says
// whose it is (her name opens her contact card) and opens that order (Comenzi și plăți) or her lead in the Pipeline.
// A row grows in place when tapped (its details under it) and folds back the same way (Tap. Don't cut. Carry.).
// Data: /api/site-pulse?view=carts&hours=N (api/_lib/site-carts.js), every 15 s while Acum is on screen (portal-nou-site.js).
(function () {
  'use strict';
  var html = document.documentElement;
  if (!html.classList.contains('ui-nou')) return;
  var K = function () { return window.K; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ic = function (n) { return K() && K().icon ? K().icon(n) : ''; };
  var num = function (n) { return (Number(n) || 0).toLocaleString('ro-RO'); };
  var lei = function (n) { return K() && K().lei ? K().lei(n) : num(Math.round(n)) + ' lei'; };
  var BAG = '<svg class="k-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.2 8.5h13.6l-.9 10.6a2 2 0 0 1-2 1.9H8.1a2 2 0 0 1-2-1.9z"/><path d="M8.8 10.5V7.2a3.2 3.2 0 0 1 6.4 0v3.3"/></svg>';

  // the steps of a visit, in order (api/_lib/site-carts.js RANK)
  var STEPS = [['b', 'Pagină', 'Pe site'], ['p', 'Tratament', 'Pe un tratament'], ['c', 'Coș', 'Coșul deschis'], ['w', 'Ora', 'Clinica și ora'], ['y', 'Plată', 'La plată'], ['d', 'Plătit', 'A plătit']];
  var RANK = { b: 0, p: 1, c: 2, w: 3, y: 4, d: 5 };
  var STEP_T = {}; STEPS.forEach(function (s) { STEP_T[s[0]] = s[2]; });
  var STATE = { live: '', paid: 'Plătit', mypos: 'Pe pagina myPOS', 'left-pay': 'A ieșit la plată', 'left-hour': 'A ieșit la alegerea orei', 'left-cart': 'Coș lăsat' };
  var FILTERS = [['all', 'Toate'], ['live', 'Pe site acum'], ['pay', 'La plată acum'], ['left', 'Au ieșit'], ['paid', 'Plătite']];
  var inF = function (r, f) { return f === 'all' || (f === 'live' ? r.live : f === 'pay' ? r.atPay : f === 'left' ? /^left/.test(r.state) : r.state === 'paid'); };
  var HOURS = [[6, '6 ore'], [24, '24 de ore'], [48, '48 de ore']];
  var TONE = { paid: 'is-good', partial: 'is-warn', checking: 'is-warn', refused: 'is-bad', unfinished: 'is-bad', open: 'is-accent' };
  var S = { d: null, err: null, seq: 0, f: 'all', h: 24, open: {}, key: '', seen: {}, now: {} };
  var box = null, tick = 0;
  // a row comes in with a rise only the first time it is on the list (a new reading never replays the others)
  var fresh = function (k) { S.now[k] = 1; return S.seen[k] ? '' : ' is-new'; };

  // ------------------------------------------------------------------ words
  var NAMES = { '': 'Acasă', index: 'Acasă', oferte: 'Oferte', preturi: 'Prețuri', rezultate: 'Rezultate', 'catalog-rezultate': 'Catalog rezultate', echipa: 'Echipa', timisoara: 'Timișoara', arad: 'Arad',
    programare: 'Programare', multumesc: 'Mulțumim', 'card-sarbatori': 'Card de Sărbători', 'grasime-localizata': 'Grăsime localizată', 'gusa-barbie-dubla': 'Gușă și bărbie dublă', 'epilare-laser': 'Epilare laser',
    'tratament-hifu': 'HIFU', 'tratament-hifu-full-face': 'HIFU Full Face', 'tratament-hifu-corp': 'HIFU corporal', 'tratament-radiofrecventa': 'Red Sculpt', 'tratament-cavitatie': '40K Slim', 'tratament-ems': 'EMS',
    'tratament-biolifting': 'BioLifting', 'tratament-biolifting-full-face': 'BioLifting Full Face', 'tratament-epilare': 'Epilare laser', 'tratament-masaj-facial': 'Masaj facial', 'tratament-sebum-off': 'Sebum Off',
    'riduri-linii-fine': 'Riduri și linii fine', 'pete-pigmentare': 'Pete și pigmentare', 'tonifiere-musculara': 'Tonifiere musculară', 'detox-drenaj': 'Detox și drenaj', 'ten-problematic': 'Ten problematic', 'ten-lipsit-de-stralucire': 'Ten fără strălucire' };
  var pageName = function (p) {
    var k = String(p || '/').replace(/^\/v2/, '').replace(/^\//, '').replace(/\.html$/, '').replace(/\/$/, '');
    return NAMES[k] || k.replace(/^tratament-/, '').replace(/-/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); });
  };
  var RO = { bucharest: 'București', timisoara: 'Timișoara', 'cluj-napoca': 'Cluj-Napoca', iasi: 'Iași', brasov: 'Brașov', constanta: 'Constanța', arad: 'Arad', oradea: 'Oradea', resita: 'Reșița', lugoj: 'Lugoj', deva: 'Deva' };
  var cityName = function (g) { if (!g) return ''; var c = String(g[1] || ''), k = c.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); return (g[0] === 'RO' && RO[k]) || c || g[0] || ''; };
  var dur = function (ms) { var m = Math.max(0, Math.round(ms / 60e3)); return m < 1 ? 'sub un minut' : m < 60 ? m + ' min' : Math.floor(m / 60) + ' h' + (m % 60 ? ' ' + (m % 60) + ' min' : ''); };
  var hm = function (ms) { return new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' }).format(new Date(ms)); };
  var dayOf = function (ms) { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); };
  var when = function (ms) { if (!ms) return ''; var d = dayOf(ms); return d === dayOf(Date.now()) ? 'azi, ' + hm(ms) : d === dayOf(Date.now() - 864e5) ? 'ieri, ' + hm(ms) : Number(d.slice(8)) + '.' + d.slice(5, 7) + ', ' + hm(ms); };
  var ago = function (ms) { var m = Math.round((Date.now() - ms) / 60e3); return m < 1 ? 'acum' : m < 60 ? 'acum ' + m + ' min' : when(ms); };
  var WD = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'], MON = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];
  var slotTxt = function (w) { if (!w) return ''; var d = new Date(w[0] + 'T12:00:00Z'); return WD[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ', ora ' + w[1]; };
  var cartWord = function (n) { return n === 1 ? '1 în coș' : n + ' în coș'; };

  // ------------------------------------------------------------------ the block
  function attach(el) {
    if (!el) return;
    box = el;
    box.classList.add('sl');
    box.innerHTML = '<div class="sl-kpis" data-sl-k>' + skelTiles() + '</div>' +
      '<div class="sl-grid">' +
        '<section class="k-card sl-card"><div class="k-card-head"><h3>' + ic('users') + 'Pe site acum, pas cu pas</h3><small><i class="n-live-dot"></i>se actualizează singur</small></div>' +
          '<ol class="sl-legend" aria-hidden="true">' + STEPS.map(function (s, i) { return '<li style="--i:' + i + '">' + s[1] + '</li>'; }).join('') + '</ol>' +
          '<ul class="sl-rows" data-sl-live><li class="sl-skel k-skel"></li><li class="sl-skel k-skel"></li></ul></section>' +
        '<section class="k-card sl-card"><div class="k-card-head"><h3>' + BAG + 'Coșuri</h3>' +
          '<div class="k-seg sl-h" role="radiogroup" aria-label="Din ultimele">' + HOURS.map(function (x) { return '<button type="button" role="radio" data-sl-h="' + x[0] + '" aria-checked="' + (S.h === x[0]) + '" class="' + (S.h === x[0] ? 'is-on' : '') + '">' + x[1] + '</button>'; }).join('') + '</div></div>' +
          '<div class="k-seg sl-f" role="tablist" aria-label="Filtru" data-sl-fs></div>' +
          '<ul class="sl-rows" data-sl-carts><li class="sl-skel k-skel"></li><li class="sl-skel k-skel"></li></ul></section>' +
      '</div><div data-sl-flow></div>';
    box.addEventListener('click', onClick);
    box.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.sl-r-h')) { e.preventDefault(); e.target.click(); } });
    filters();
  }
  function skelTiles() { return [0, 1, 2, 3, 4, 5].map(function () { return '<div class="k-skel sl-tskel"></div>'; }).join(''); }
  function filters() {
    var el = box && box.querySelector('[data-sl-fs]'); if (!el) return;
    var c = S.d ? S.d.carts : [];
    var n = {}; FILTERS.forEach(function (x) { n[x[0]] = c.filter(function (r) { return inF(r, x[0]); }).length; });
    el.innerHTML = FILTERS.map(function (x) { return '<button type="button" role="tab" data-sl-f="' + x[0] + '" class="' + (S.f === x[0] ? 'is-on' : '') + '" aria-selected="' + (S.f === x[0]) + '">' + x[1] + (S.d ? ' <small>' + n[x[0]] + '</small>' : '') + '</button>'; }).join('');
  }

  // ------------------------------------------------------------------ data
  function load() {
    if (!box) return Promise.resolve();
    var my = ++S.seq;
    if (!S.flowAt || Date.now() - S.flowAt > 55e3) { S.flowAt = Date.now(); flow(box.querySelector('[data-sl-flow]')); }
    return K().api('/api/site-pulse?view=carts&hours=' + S.h).then(function (d) { if (my !== S.seq) return; S.d = d; S.err = null; draw(); },
      function (e) { if (my !== S.seq) return; S.err = K().errText ? K().errText(e) : 'Nu am putut citi coșurile.'; draw(); });
  }

  // ------------------------------------------------------------------ drawing
  function tile(icn, label, value, sub, cls) {
    return '<div class="k-stat sl-t ' + (cls || '') + '"><div class="k-stat-top"><span class="k-stat-ic">' + (icn === 'bag' ? BAG : ic(icn)) + '</span>' + esc(label) + '</div><div class="k-stat-value">' + value + '</div><div class="k-stat-sub">' + sub + '</div></div>';
  }
  function draw() {
    if (!box) return;
    var d = S.d;
    if (!d) { if (S.err) { box.querySelector('[data-sl-live]').innerHTML = '<li class="sl-none">' + esc(S.err) + '</li>'; } return; }
    var k = d.kpi, span = d.hours + ' h';
    var key = JSON.stringify([d.kpi, d.live, d.carts, S.f]);
    if (key === S.key) { times(); return; }
    S.key = key;
    S.now = {};
    box.querySelector('[data-sl-k]').innerHTML =
      tile('users', 'Pe site acum', '<span>' + num(k.live) + '</span>', k.liveCarts ? k.liveCarts + (k.liveCarts === 1 ? ' are coșul plin' : ' au coșul plin') : 'niciunul cu coșul plin', 'is-accent') +
      tile('bag', 'Coșuri active', num(k.carts), (k.cartsLive ? k.cartsLive + ' pe site acum · ' : '') + 'în ultimele ' + esc(span)) +
      tile('wallet', 'Valoare în coșuri', esc(lei(k.value)), 'în coșurile neplătite') +
      tile('zap', 'La plată acum', num(k.atPay || 0), k.atPay ? (k.mypos ? k.mypos + ' pe pagina myPOS' : 'pe pagina de plată') : 'nimeni acum', k.atPay ? 'is-hot' : '') +
      tile('card', 'Plăți începute azi', num(k.started), k.started ? esc(lei(k.startedLei)) + ' în total' : 'încă niciuna') +
      tile('checkCircle', 'Plătite azi', num(k.paid), k.paid ? esc(lei(k.paidLei)) + ' încasați online' : 'încă niciuna', 'is-good');
    // who is on the site now
    var live = d.live || [];
    box.querySelector('[data-sl-live]').innerHTML = live.length ? live.slice(0, 40).map(function (v, i) { return liveRow(v, i); }).join('') : '<li class="sl-none">' + ic('users') + 'Nimeni pe site acum.</li>';
    // the carts
    filters();
    var rows = (d.carts || []).filter(function (r) { return inF(r, S.f); });
    box.querySelector('[data-sl-carts]').innerHTML = rows.length ? rows.slice(0, 80).map(function (r, i) { return cartRow(r, i); }).join('')
      : '<li class="sl-none">' + BAG + (S.f === 'all' ? 'Niciun coș în ultimele ' + esc(span) + '.' : 'Nimic aici în ultimele ' + esc(span) + '.') + '</li>';
    S.seen = S.now;
    times();
  }
  // the six steps, filled up to where she is (and, fainter, up to the furthest she got)
  function steps(st, top, paid) {
    var r = RANK[st] || 0, t = Math.max(r, RANK[top] || 0);
    return '<span class="sl-st" aria-hidden="true">' + STEPS.map(function (s, i) { return '<i class="' + (i <= r ? 'on' : i <= t ? 'was' : '') + (i === r && !paid ? ' now' : '') + '"></i>'; }).join('') + '</span>';
  }
  function chip(st, label, cls) { return '<span class="sl-chip s-' + st + (cls ? ' ' + cls : '') + '">' + esc(label) + '</span>'; }
  function srcLine(ch) { return ch ? ch.t + (ch.camp ? ' · ' + ch.camp : '') : ''; }
  function itemsHtml(items) {
    if (!items || !items.length) return '';
    return '<ul class="sl-items">' + items.map(function (x) {
      var z = x.z ? x.z.map(function (y) { return esc(y[0]) + (y[1] > 1 ? ' <b>×' + y[1] + '</b>' : ''); }).join(', ') : '';
      return '<li><span>' + esc(x.t) + '</span><small>' + (z || (x.q > 1 ? x.q + ' ședințe' : '1 ședință')) + '</small></li>';
    }).join('') + '</ul>';
  }
  function kv(rows) {
    rows = rows.filter(function (x) { return x && x[1]; });
    return rows.length ? '<dl class="sl-kv">' + rows.map(function (x) { return '<dt>' + esc(x[0]) + '</dt><dd>' + x[1] + '</dd>'; }).join('') + '</dl>' : '';
  }
  function history(hx) {
    if (!hx || !hx.length) return '';
    return '<ol class="sl-hx">' + hx.map(function (x) { return '<li class="s-' + x[0] + '"><time>' + esc(hm(x[1])) + '</time><span>' + esc(STEP_T[x[0]] || '') + '</span></li>'; }).join('') + '</ol>';
  }
  function srcKv(ch) {
    if (!ch) return [];
    return [['Sursa', esc(ch.t)], ['Campania', esc(ch.camp)], ['Reclama', ch.ad ? 'id ' + esc(ch.ad) : '']];
  }
  function liveRow(v, i) {
    var open = !!S.open['l' + v.id], st = v.st || 'b';
    var meta = [srcLine(v.ch), cityName(v.geo), v.dev === 'm' ? 'telefon' : 'calculator'].filter(Boolean).map(esc).join(' · ');
    var since = v.sa || v.at;
    var more = (v.items ? itemsHtml(v.items) : '') + kv(srcKv(v.ch).concat([['Pagina', esc(pageName(v.path))], ['Clinica aleasă', esc(v.city)], ['Ora aleasă', esc(slotTxt(v.slot))], ['Orașul', esc(cityName(v.geo))]])) + history(v.hx);
    return '<li class="sl-r' + (open ? ' is-open' : '') + fresh('l' + v.id) + '" style="--i:' + Math.min(i, 12) + '" data-sl-k="l' + esc(v.id) + '">' +
      '<div class="sl-r-h" role="button" tabindex="0" aria-expanded="' + open + '">' +
        chip(st, STEP_T[st] || 'Pe site', RANK[st] >= 2 ? 'is-hot' : '') +
        '<span class="sl-r-t"><b><span>' + esc(pageName(v.path)) + '</span></b><small>' + meta + '</small></span>' +
        '<span class="sl-r-c">' + (v.n ? '<small>' + BAG + cartWord(v.n) + '</small><b>' + esc(lei(v.v)) + '</b>' : '') + '<small class="sl-since" data-since="' + since + '" data-pre="' + (v.sa ? 'de ' : 'pe pagină de ') + '"></small></span>' +
        steps(st, v.top || st, st === 'd') +
      '</div><div class="sl-more"><div>' + more + '</div></div></li>';
  }
  function cartRow(r, i) {
    var open = !!S.open['c' + r.id], paid = r.state === 'paid';
    var label = r.live ? (r.st === 'y' && r.tp ? 'A apăsat Plătesc' : STEP_T[r.st] || 'Pe site') : STATE[r.state];
    var tone = paid ? 'is-good' : r.live || r.state === 'mypos' ? (RANK[r.st] >= 2 ? 'is-hot' : '') : r.state === 'left-pay' ? 'is-bad' : 'is-warn';
    var o = r.order;
    var name = o && o.name ? (K().person ? K().person({ name: o.name, phone: o.phone, city: o.city }, { empty: 'Fără nume' }) : esc(o.name)) : '';
    var who = name ? '<span class="sl-who">' + name + '</span>' : '';
    var first = r.items && r.items[0] ? r.items[0].t + (r.items.length > 1 ? ' + încă ' + (r.items.length - 1) : '') : (o ? o.title || 'Comanda ' + o.id : 'Coș golit');
    var value = paid && o && o.amount ? o.amount : r.value;
    var meta = [srcLine(r.ch), r.city || cityName(r.geo), r.dev === 'm' ? 'telefon' : r.dev === 'd' ? 'calculator' : ''].filter(Boolean).map(esc).join(' · ');
    var orderHtml = o ? '<div class="sl-order"><div class="sl-order-a">' + (who ? '<b>' + who + '</b>' : '<b>Comanda ' + esc(o.id) + '</b>') +
        (o.stateLabel ? '<span class="k-tag ' + (TONE[o.state] || '') + '">' + esc(o.stateLabel) + '</span>' : '') + (o.amount ? '<span class="sl-order-sum">' + esc(lei(o.amount)) + '</span>' : '') + '</div>' +
        '<div class="sl-acts"><button type="button" class="k-btn is-outline is-sm" data-sl-order="' + esc(o.id) + '">' + ic('receipt') + 'Vezi comanda</button>' +
        (o.lead ? '<button type="button" class="k-btn is-outline is-sm" data-sl-lead="' + esc(o.lead) + '">' + ic('users') + 'Deschide în Pipeline</button>' : '') + '</div></div>' : '';
    var more = itemsHtml(r.items) + orderHtml +
      kv(srcKv(r.ch).concat([['Clinica aleasă', esc(r.city)], ['Ora aleasă', esc(slotTxt(r.slot))], ['Ultima pagină', esc(pageName(r.path))], ['Orașul', esc(cityName(r.geo))],
        ['Primul pas', esc(when(r.first))], ['Văzută ultima dată', r.live ? 'acum, pe site' : esc(when(r.last))]])) + history(r.hx);
    return '<li class="sl-r' + (open ? ' is-open' : '') + (r.live ? ' is-live' : '') + fresh('c' + r.id) + '" style="--i:' + Math.min(i, 12) + '" data-sl-k="c' + esc(r.id) + '">' +
      '<div class="sl-r-h" role="button" tabindex="0" aria-expanded="' + open + '">' +
        chip(paid ? 'd' : r.live ? r.st : r.top, label, tone) +
        '<span class="sl-r-t"><b>' + (who ? who + '<em>' + esc(first) + '</em>' : '<span>' + esc(first) + '</span>') + '</b><small>' + meta + '</small></span>' +
        '<span class="sl-r-c"><small>' + (paid ? ic('checkCircle') + 'plătit' : r.n ? BAG + cartWord(r.n) : 'coș golit') + '</small><b>' + esc(lei(value)) + '</b>' +
          (r.live ? '<small class="sl-since" data-since="' + (r.sa || r.last) + '" data-pre="' + (r.sa ? 'de ' : '') + '"></small>' : '<small>' + esc(ago(r.last)) + '</small>') + '</span>' +
        steps(paid ? 'd' : r.live ? r.st : r.top, r.top, paid) +
      '</div><div class="sl-more"><div>' + more + '</div></div></li>';
  }
  // how long she has been on her step, every few seconds (no new reading)
  function times() {
    if (!box) return;
    box.querySelectorAll('[data-since]').forEach(function (el) { var t = dur(Date.now() - Number(el.getAttribute('data-since'))); var x = el.getAttribute('data-pre') ? el.getAttribute('data-pre') + t : t; if (el.textContent !== x) el.textContent = x; });
  }

  // ------------------------------------------------------------------ taps
  function onClick(e) {
    var h = e.target.closest('[data-sl-h]');
    if (h) { var n = +h.getAttribute('data-sl-h'); if (n === S.h) return; S.h = n; box.querySelectorAll('[data-sl-h]').forEach(function (b) { var on = b === h; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); }); S.key = ''; load(); return; }
    var f = e.target.closest('[data-sl-f]');
    if (f) { S.f = f.getAttribute('data-sl-f'); S.key = ''; draw(); return; }
    // the order: its drawer grows out of the button (portal-site-orders.js)
    var ob = e.target.closest('[data-sl-order]');
    if (ob) { e.stopPropagation(); if (window.C360SiteOrders && window.C360SiteOrders.open) window.C360SiteOrders.open(ob.getAttribute('data-sl-order'), ob); return; }
    var lb = e.target.closest('[data-sl-lead]');
    if (lb) { e.stopPropagation(); var lid = lb.getAttribute('data-sl-lead'); K().go('pipeline'); setTimeout(function () { if (window.C360Pipeline) window.C360Pipeline.openLead(lid); }, 400); return; }
    // her name: her contact card (K.person handles its own tap)
    if (e.target.closest('[data-ct-person]')) return;
    var head = e.target.closest('.sl-r-h');
    if (head) {
      var li = head.parentNode, k = li.getAttribute('data-sl-k'), on = !li.classList.contains('is-open');
      if (on) S.open[k] = 1; else delete S.open[k];
      li.classList.toggle('is-open', on); head.setAttribute('aria-expanded', String(on));
    }
  }

  // ------------------------------------------------------------------ the page's clock (portal-nou-site.js: Acum on screen)
  function shown() { clearInterval(tick); tick = setInterval(function () { if (!box || !box.isConnected || box.hidden) { clearInterval(tick); return; } times(); }, 10000); }

  // ------------------------------------------------------------------ the road to the payment, kept per day (the owner, 4.12)
  // „Drumul până la plată”: how many came in, saw a treatment, put something in the cart (and, apart, added one more from the cart),
  // reached the hour, the payment; then the payments themselves, from the site's own orders (an order made: on her way to myPOS;
  // paid, with its lei), for any period. Each step with what share of the step before went on and how many left, per source
  // (Meta, Google, organic, direct) and clinic, and day by day. A step the site did not measure on a day is never a 0 there
  // (the owner, 4.12): „nemăsurat” (a dash in the tables), and a step measured on part of the days says from when; the shares
  // compare only days where both steps were measured. /api/site-pulse?view=flow (api/_lib/site-funnel.js flow: from, track).
  // On Acum it has its own days (Azi, Ieri, 7, 30 de zile); on a period, the period's.
  var FLOW = [['visit', 'Au intrat pe site'], ['product', 'Au văzut un tratament'], ['cart', 'Au pus în coș'], ['extra', 'Au mai adăugat din coș'], ['checkout', 'Au ajuns la oră'],
    ['pay', 'Au ajuns la plată'], ['tap', 'Au început plata în myPOS (comenzi)'], ['paid', 'Au plătit (comenzi)']];
  var FCOL = [['visit', 'Intră'], ['product', 'Tratament'], ['cart', 'Coș'], ['checkout', 'Ora'], ['pay', 'Plată'], ['tap', 'myPOS'], ['paid', 'Plătit']];
  var ORDER_STEP = { tap: 'orders', paid: 'paid' };
  var GROUPS = [['all', 'Toate'], ['meta', 'Reclame Meta'], ['google', 'Reclame Google'], ['organic', 'Organic'], ['direct', 'Direct'], ['unknown', 'Sursă nemăsurată (înainte de 4.12)']];
  var CITIES = [['all', 'Toate'], ['Timișoara', 'Timișoara'], ['Arad', 'Arad'], ['', 'Altul sau necunoscut']];
  var NOWD = [['1', 'Azi'], ['y', 'Ieri'], ['7', '7 zile'], ['30', '30 de zile']];
  var NOTE = 'Pașii pe site se măsoară din 4 decembrie; plățile sunt din comenzi, pentru toată perioada.';
  var NOTE2 = '* doar din zilele în care pasul se măsura; procentele compară doar zilele în care se măsurau ambii pași.';
  var F = { g: 'all', c: 'all', d: '1', q: null, data: null, seq: 0, el: null };
  var pct = function (a, b) { return b ? Math.round(a / b * 1000) / 10 : 0; };
  var pctTxt = function (a, b) { return pct(a, b).toLocaleString('ro-RO') + '%'; };
  var NA = '<span class="sl-na" title="nemăsurat">-</span>';
  function flowQuery() {
    if (F.q) return F.q;
    if (F.d === 'y') { var y = dayOf(Date.now() - 864e5); return 'from=' + y + '&to=' + y; }
    return 'days=' + F.d;
  }
  // q: the period's own (portal-nou-site.js drawPeriod: 'from=…&to=…'), or none on Acum
  function flow(el, q) {
    if (!el) return;
    if (F.el !== el) { F.el = el; F.data = null; if (!el.hasAttribute('data-fl-on')) { el.setAttribute('data-fl-on', ''); el.addEventListener('click', flowClick); } }
    F.q = q || null;
    var my = ++F.seq;
    if (!F.data) el.innerHTML = '<section class="k-card sl-card sl-flow"><div class="k-skel" style="height:220px;border-radius:18px"></div></section>';
    return K().api('/api/site-pulse?view=flow&' + flowQuery()).then(function (d) { if (my !== F.seq) return; F.data = d; flowDraw(); },
      function (e) { if (my !== F.seq) return; el.innerHTML = '<section class="k-card sl-card sl-flow">' + K().empty('alert', 'Nu am putut citi drumul până la plată', esc(K().errText ? K().errText(e) : '')) + '</section>'; });
  }
  var keyOk = function (g, c) { return function (k) { var a = k.split('|'); return (g === 'all' || a[0] === g) && (c === 'all' || (a[1] || '') === c); }; };
  // was this step measured on this day, for this source and clinic? The payments: always (the orders). The visits' steps: from
  // their first day; a source or a clinic of a visit only from the day the site kept them (track); the old rows' own „unknown” apart
  function meas(step, day, g, c) {
    var d = F.data || {}, from = d.from || {};
    if (ORDER_STEP[step]) return true;
    if (!from[step] || day < from[step]) return false;
    // the rows of before have no treatment page and no „one more” (their source unmeasured is those rows only)
    if (g === 'unknown' && (step === 'product' || step === 'extra')) return false;
    return ((g === 'all' || g === 'unknown') && c === 'all') || day >= (d.track || '');
  }
  // one step over the days where it was measured: { n, lei, md: measured days, all } or null when none
  function val(step, days, g, c) {
    var ok = days.filter(function (x) { return meas(step, x.day, g, c); });
    if (!ok.length) return null;
    var n = 0, lei = 0, pick = keyOk(g, c);
    ok.forEach(function (x) {
      var src = ORDER_STEP[step] ? x.o : x.g;
      Object.keys(src || {}).forEach(function (k) { if (!pick(k)) return; n += src[k][ORDER_STEP[step] || step] || 0; if (step === 'paid') lei += src[k].paidLei || 0; });
    });
    return { n: n, lei: lei, md: ok, all: days.length };
  }
  // a step against the one before, over the days both were measured
  function pair(step, prev, days, g, c) {
    var both = days.filter(function (x) { return meas(step, x.day, g, c) && meas(prev, x.day, g, c); });
    if (!both.length) return null;
    var a = val(step, both, g, c), b = val(prev, both, g, c);
    return { n: a.n, prev: b.n };
  }
  var prevOf = function (i) { return i === 0 ? null : FLOW[i - 1][0] === 'extra' ? FLOW[i - 2][0] : FLOW[i - 1][0]; };
  var since = function (v) { return v && v.md.length < v.all ? ' <em class="sl-fl-from">din ' + esc(dayLabel(v.md[0].day).replace(/^\S+ /, '')) + '</em>' : ''; };
  function flowDraw() {
    var el = F.el, d = F.data; if (!el || !d) return;
    var days = d.days || [], g0 = F.g, c0 = F.c;
    var vVisit = val('visit', days, g0, c0), top = vVisit ? vVisit.n : 0, partial = false;
    var span = days.length === 1 ? (days[0].day === dayOf(Date.now()) ? 'azi' : dayLabel(days[0].day)) : days.length + ' zile';
    var steps = FLOW.map(function (s, i) {
      var v = val(s[0], days, g0, c0);
      if (!v || v.md.length < v.all) partial = true;
      if (s[0] === 'extra') {
        var pe = pair('extra', 'cart', days, g0, c0);
        return '<li class="sl-fl-x" style="--i:' + i + '"><span class="sl-fl-l">' + esc(s[1]) + since(v) + '</span>' + (v ? '<b>' + num(v.n) + '</b>' : '<b class="sl-fl-na">nemăsurat</b>') +
          '<small>' + (pe && pe.prev ? pctTxt(pe.n, pe.prev) + ' din cele cu coș' : '') + '</small></li>';
      }
      var pk = prevOf(i), p = pk ? pair(s[0], pk, days, g0, c0) : null;
      var lost = p ? Math.max(0, p.prev - p.n) : 0;
      var sub = !v ? 'nu se măsura în zilele alese' : pk ? (p && p.prev && p.n <= p.prev ? pctTxt(p.n, p.prev) + ' merg mai departe' + (lost ? ' · ' + num(lost) + ' pleacă' : '') : '') : (top ? '100%' : '');
      if (v && s[0] === 'paid' && v.lei) sub += (sub ? ' · ' : '') + esc(lei(v.lei)) + ' încasați';
      return '<li style="--i:' + i + ';--w:' + (v ? Math.max(v.n ? 3 : 0, Math.min(100, pct(v.n, top))) : 0) + '%"' + (v ? '' : ' class="is-na"') + '><span class="sl-fl-l">' + esc(s[1]) + since(v) + '</span>' +
        (v ? '<b>' + num(v.n) + '</b>' : '<b class="sl-fl-na">nemăsurat</b>') + '<small>' + sub + '</small><i></i></li>';
    }).join('');
    // a table cell: the number, the share of the column before (both measured), a dash where it was not measured
    var cell = function (dd, gk, ck, c, i) {
      var v = val(c[0], dd, gk, ck);
      if (!v) return '<td>' + NA + '</td>';
      var p = i ? pair(c[0], FCOL[i - 1][0], dd, gk, ck) : null;
      return '<td>' + num(v.n) + (v.md.length < v.all ? '<sup title="din ' + esc(dayLabel(v.md[0].day)) + '">*</sup>' : '') + (p && p.prev && p.n <= p.prev ? '<small>' + pctTxt(p.n, p.prev) + '</small>' : '') + '</td>';
    };
    // „Plătesc”: paid against came in, only over the days both were measured for that row, never for the unmeasured source
    var conv = function (dd, gk, ck) { if (gk === 'unknown') return NA; var p = pair('paid', 'visit', dd, gk, ck); return p && p.prev ? pctTxt(p.n, p.prev) : NA; };
    var hasUnknown = days.some(function (x) { return Object.keys(x.g || {}).some(function (k) { return /^unknown\|/.test(k); }); });
    var groups = GROUPS.filter(function (g) { return g[0] !== 'unknown' || hasUnknown || F.g === 'unknown'; });
    var rows = groups.slice(1).map(function (g) {
      var vv = val('visit', days, g[0], c0), pp = val('paid', days, g[0], c0), tt = val('tap', days, g[0], c0);
      if (!(vv && vv.n) && !(pp && pp.n) && !(tt && tt.n)) return '';
      return '<tr><th>' + esc(g[1]) + '</th>' + FCOL.map(function (c, i) { return cell(days, g[0], c0, c, i); }).join('') +
        '<td>' + (pp ? esc(lei(pp.lei)) : NA) + '</td><td class="sl-fl-conv">' + conv(days, g[0], c0) + '</td></tr>';
    }).join('');
    var perDay = days.length > 1 ? '<div class="sl-fl-days"><h4>Zi cu zi</h4><div class="sl-fl-tw"><table class="sl-fl-t"><thead><tr><th>Ziua</th>' + FCOL.map(function (c) { return '<th>' + esc(c[1]) + '</th>'; }).join('') + '<th>Lei</th></tr></thead><tbody>' +
      days.slice().reverse().map(function (x) { var pp = val('paid', [x], g0, c0); return '<tr><th>' + esc(dayLabel(x.day)) + '</th>' + FCOL.map(function (c) { var v = val(c[0], [x], g0, c0); return '<td>' + (v ? num(v.n) : NA) + '</td>'; }).join('') + '<td>' + (pp ? esc(lei(pp.lei)) : NA) + '</td></tr>'; }).join('') +
      '</tbody></table></div></div>' : '';
    var paidAll = val('paid', days, g0, c0), cv = g0 === 'unknown' ? null : pair('paid', 'visit', days, g0, c0);
    el.innerHTML = '<section class="k-card sl-card sl-flow"><div class="k-card-head"><h3>' + ic('trend') + 'Drumul până la plată</h3><small>' + esc(span) +
        (cv && cv.prev ? ' · ' + pctTxt(cv.n, cv.prev) + ' din vizitatori plătesc' : '') + (paidAll && paidAll.lei ? ' · ' + esc(lei(paidAll.lei)) + ' încasați' : '') + '</small></div>' +
      (d.clipped ? '<p class="k-range-note">' + ic('info') + '<span>' + esc(d.clipped) + '</span></p>' : '') +
      '<div class="sl-fl-bar">' + (F.q ? '' : seg('d', NOWD, F.d, 'Zilele')) + seg('g', groups, F.g, 'Sursa') + seg('c', CITIES, F.c, 'Clinica') + '</div>' +
      (top || (paidAll && paidAll.n) ? '<ol class="sl-fl">' + steps + '</ol>' : '<p class="sl-none">' + ic('trend') + 'Încă nimeni în ' + esc(span) + (F.g !== 'all' || F.c !== 'all' ? ' pentru ce ai ales' : '') + '.</p>') +
      (rows ? '<div class="sl-fl-src"><h4>Pe surse</h4><div class="sl-fl-tw"><table class="sl-fl-t"><thead><tr><th>Sursa</th>' + FCOL.map(function (c) { return '<th>' + esc(c[1]) + '</th>'; }).join('') + '<th>Lei</th><th>Plătesc</th></tr></thead><tbody>' + rows + '</tbody></table></div></div>' : '') +
      perDay + (partial ? '<p class="sl-fl-note">' + ic('info') + '<span>' + esc(NOTE) + (rows.indexOf('<sup') > -1 ? '<br>' + esc(NOTE2) : '') + '</span></p>' : '') + '</section>';
  }
  function seg(k, list, on, label) {
    return '<div class="k-seg sl-fl-seg" role="radiogroup" aria-label="' + esc(label) + '">' + list.map(function (x) { return '<button type="button" role="radio" data-fl-' + k + '="' + esc(x[0]) + '" aria-checked="' + (x[0] === on) + '" class="' + (x[0] === on ? 'is-on' : '') + '">' + esc(x[1]) + '</button>'; }).join('') + '</div>';
  }
  function dayLabel(x) { var dd = new Date(Date.UTC(+x.slice(0, 4), +x.slice(5, 7) - 1, +x.slice(8, 10), 12)); return WD[dd.getUTCDay()] + ' ' + dd.getUTCDate() + ' ' + MON[dd.getUTCMonth()]; }
  function flowClick(e) {
    var b = e.target.closest('[data-fl-d],[data-fl-g],[data-fl-c]'); if (!b) return;
    if (b.hasAttribute('data-fl-d')) { F.d = b.getAttribute('data-fl-d'); flow(F.el, F.q); return; }
    if (b.hasAttribute('data-fl-g')) F.g = b.getAttribute('data-fl-g'); else F.c = b.getAttribute('data-fl-c');
    flowDraw();
  }

  window.C360SiteLive = { attach: attach, load: load, shown: shown, flow: flow };
})();
