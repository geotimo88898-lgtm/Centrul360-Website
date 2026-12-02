// Centrul360 portal, aspectul nou: Panou → KPI, deschiderea cinematică (adminul și managerul, doar sub html.ui-nou).
// Cifrele importante ale perioadei alese, ca un HUD: încasările (cifra se derulează și numără, graficul zilelor se desenează,
// ↑ / ↓ față de perioada de dinainte), programările, rata de prezentare (arcul se rotește în poziție), clientele care au plătit.
// portal-kpi.js îi dă răspunsul perioadei (C360Deck.render, sub bara perioadelor): prima dată spectacolul întreg, la o
// perioadă nouă cifrele alunecă din cele vechi în cele noi (fără să mai aștepte o cerere a lui). Ce nu are valoare nu apare.
// Mișcare doar cu transform și opacity; liniște pentru „mai puțină mișcare”.
(function () {
  'use strict';
  var html = document.documentElement;
  if (!html.classList.contains('ui-nou')) return;
  var calm = function () { return html.classList.contains('c360-reduce') || (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches); };
  var K = function () { return window.K; };
  var D = function () { return window.K && window.K.data; };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var num = function (n, dec) { return (Number(n) || 0).toLocaleString('ro-RO', { maximumFractionDigits: dec || 0, minimumFractionDigits: 0 }); };
  var HUES = ['#2fd6c3', '#48d6ff', '#ffd27a', '#ff9f6b', '#5cf2a0', '#ff6f91', '#7fb2ff', '#ffe45c', '#9ff2e8'];

  // ------------------------------------------------------------------ the tiles, only what has a value
  // the manager (r.scope, 16.11: „ce o interesează pe ea cel mai mult”): her bonus condition big (how many cosmeticians are over
  // 1.500 lei a day, the one closest under it and what she still needs a day), then the three levers she moves: the calendar of
  // the next 7 days vs its target (full plus the no-shows of 60 days), the leads called in 5 minutes, the consultations ending with a package vs 50%. No money totals.
  function mgrTiles(r, pl) {
    var out = [], cl = Object.keys(r.clinic || {}), T = (r.targets && r.targets.perDay) || 1500;
    var orphanH = 0, shown = [], team = [], cap = 0, booked = 0, capT = 0, tot = 0, w5 = 0, never = 0, ct = 0, cp = 0;
    cl.forEach(function (c) {
      var x = r.clinic[c];
      (x.team || []).forEach(function (p) { shown.push(p); if (!p.trainee) team.push(p); }); // „în formare”: shown, out of the bonus count
      orphanH += x.fill.orphanHours || 0;
      cap += x.fill.capHours || 0; booked += x.fill.bookedHours || 0; capT += (x.fill.capHours || 0) * (x.fill.targetPct || 150);
      tot += x.reception.total || 0; w5 += x.reception.within5 || 0; never += x.reception.never || 0;
      ct += x.consults.total || 0; cp += x.consults.withPackage || 0;
    });
    team.sort(function (a, b) { return b.perDay - a.perDay; }); shown.sort(function (a, b) { return b.perDay - a.perDay; });
    // the calendar's target: each clinic's (full plus its no-shows of 60 days), weighted by its hours
    var F = cap ? Math.round(capT / cap) : Math.round((cl[0] && r.clinic[cl[0]].fill.targetPct) || 150);
    var ok = team.filter(function (p) { return p.ok; }).length;
    var near = team.filter(function (p) { return !p.ok; })[0];
    var first = function (n) { return String(n || '').split(' ')[0]; };
    out.push({ id: 'bonus', cls: 'hero', html:
      '<small>Bonusul · ' + esc(pl) + '</small>' +
      (team.length ? '<div class="row"><b class="big" data-count="' + ok + '">0</b><em class="unit">din ' + team.length + '</em></div>' +
        '<p>cosmeticiene peste <b>' + num(T) + ' lei</b> pe zi lucrată</p>' +
        (near ? '<p class="sx-near">' + esc(first(near.name)) + ' e cea mai aproape: mai are nevoie de <b>' + num(near.gap) + ' lei</b> pe zi</p>' : '<p class="sx-near">Toate sunt peste țintă.</p>') +
        '<ol class="sx-bon">' + shown.map(function (p, i) { return '<li style="--i:' + i + '" class="' + (p.ok ? 'ok' : p.trainee ? 'tr' : '') + '"><span>' + esc(p.name) + (p.trainee ? ' <small>în formare</small>' : '') + '</span><em>' + num(p.perDay) + ' lei</em><i><u style="--w:' + Math.min(1, p.perDay / (T * 2)).toFixed(3) + '"></u><s></s></i></li>'; }).join('') + '</ol>'
        : '<div class="row"><b class="big">-</b></div><p>nicio zi lucrată în perioada asta</p>') });
    var lever = function (id, label, val, target, line) {
      if (val == null) return;
      out.push({ id: id, cls: 'gauge', html: '<small>' + label + '</small>' + gauge(Math.min(100, (val / target) * 100)) + '<b class="mid" data-count="' + Math.round(val) + '" data-suf="%">0</b><p>' + line + '</p>' });
    };
    lever('calendar', 'Calendar, 7 zile', cap ? Math.round((booked / cap) * 100) : null, F, 'ținta ' + F + '% · ' + (Math.round(Math.max(0, cap - booked)) === 1 ? '1 oră liberă' : num(Math.max(0, cap - booked)) + ' h libere') + (orphanH > 0 ? ' · + ' + num(orphanH, 1) + ' h rămase fără cosmeticiană' : ''));
    lever('reception', 'Sunate în 5 minute', tot ? Math.round((w5 / tot) * 100) : null, 100, w5 + ' din ' + tot + (never ? ' · <b>' + (never === 1 ? '1 nesunat' : never + ' nesunate') + '</b>' : ''));
    lever('consults', 'Consultații cu upsell', ct ? Math.round((cp / ct) * 100) : null, 50, 'ținta 50% · ' + cp + ' din ' + ct);
    // more she may put on her deck (Coloane): no money totals here either
    var f = r.funnel || {}, b = r.bookings || {}, v = r.visits || {};
    if (f.leads != null) out.push(plain('leads', 'Leaduri · ' + pl, f.leads, { sub: f.contacted ? num(f.contacted) + ' contactate' : '' }));
    if (b.made) out.push(plain('made', 'Programări făcute', Math.max(0, b.made - (b.cancelled || 0)), { sub: b.cancelled ? num(b.cancelled) + ' anulate, nu intră' : 'fără anulări' }));
    var rate = v.rate != null ? v.rate : b.rates && b.rates.came;
    if (rate != null) out.push({ id: 'showRate', cls: 'gauge', html: '<small>Au venit · ' + esc(pl) + '</small>' + gauge(rate) + '<b class="mid" data-count="' + Math.round(rate) + '" data-suf="%">0</b><p>' + num(v.came || b.came) + ' au venit din ' + num(v.due || b.due) + ' programate (și anulate)</p>' });
    return out;
  }
  // a tile with one number (Coloane's extras): its label, the number (lei, %, decimals), a short line
  function plain(id, label, val, o) {
    o = o || {};
    if (val == null || !isFinite(Number(val))) return null;
    return { id: id, cls: '', html: '<small>' + esc(label) + '</small><b data-count="' + Number(val) + '"' + (o.suf ? ' data-suf="' + esc(o.suf) + '"' : '') + (o.dec ? ' data-dec="' + o.dec + '"' : '') + '>0</b>' + (o.sub ? '<p>' + o.sub + '</p>' : '') };
  }
  // the deck's numbers, picked with „Coloane” in KPI (portal-kpi.js), in the order picked; nothing picked: the four of before.
  // A number without a value isn't shown.
  var OWN = [['revenue', 'Încasări', 'Bani'], ['payments', 'Plăți', 'Bani'], ['ticket', 'Bon mediu', 'Bani'], ['packages', 'Pachete vândute', 'Bani'], ['refunds', 'Rambursări', 'Bani'],
    ['leads', 'Leaduri', 'Cliente'], ['booked', 'Programări', 'Cliente'], ['showRate', 'Au venit (rata)', 'Cliente'], ['clients', 'Cliente care au plătit', 'Cliente'],
    ['upsellRate', 'Upsell la vizită', 'Cliente'], ['cancelRate', 'Anulări', 'Cliente'], ['rebookRate', 'Revin', 'Cliente'],
    ['spend', 'Cheltuit pe reclame', 'Reclame'], ['cpl', 'Cost pe lead', 'Reclame'], ['perBooked', 'Cost pe programare', 'Reclame'], ['perCame', 'Cost pe clientă venită', 'Reclame'], ['roas', 'ROAS', 'Reclame']];
  var MGR = [['bonus', 'Bonusul, 1.500 lei pe zi'], ['calendar', 'Calendar, 7 zile'], ['reception', 'Sunate în 5 minute'], ['consults', 'Consultații cu upsell'],
    ['leads', 'Leaduri'], ['made', 'Programări făcute'], ['showRate', 'Au venit (rata)']];
  var DEF = { own: ['revenue', 'booked', 'showRate', 'clients'], mgr: ['bonus', 'calendar', 'reception', 'consults'] };
  function tiles(r, pl, ids) {
    var list = (r.scope ? mgrTiles(r, pl) : ownTiles(r, pl)).filter(Boolean), by = {};
    list.forEach(function (t) { if (!by[t.id]) by[t.id] = t; });
    return (ids && ids.length ? ids : DEF[r.scope ? 'mgr' : 'own']).map(function (id) { return by[id]; }).filter(Boolean);
  }
  function ownTiles(r, pl) {
    var out = [], m = r.money || {}, v = r.visits || {}, b = r.bookings || {}, f = r.funnel || {}, a = r.ads && r.ads.totals;
    var trend = (r.trend || []).map(function (x) { return x.revenue || 0; });
    out.push({ id: 'revenue', cls: 'hero', html:
      '<small>Încasări · ' + esc(pl) + '</small>' +
      '<div class="row"><b class="big" data-count="' + (m.revenue || 0) + '">0</b><em class="unit">lei</em></div>' +
      // the ticket and the upsell are in „Banii” below: here only the count
      '<p>' + num(m.payments) + ' ' + (m.payments === 1 ? 'plată' : 'plăți') + delta(m.revenue, r.prev && r.prev.summary && r.prev.summary.revenue, r.prev) + '</p>' +
      (trend.length > 1 ? spark(trend) : hourly(r.range) ) });
    var made = b.made || 0, sch = v.scheduled || 0;
    // the same count as Calendar: without the cancelled ones (said under the number)
    var live = made ? Math.max(0, made - (b.cancelled || 0)) : sch;
    // George, 24.11: the ones made from the ads first, the sessions of packages already sold apart (not new bookings)
    if (made && b.fromAdsLive != null) {
      var other = Math.max(0, live - (b.fromAdsLive || 0) - (b.packLive || 0));
      out.push({ id: 'booked', cls: '', html: '<small>Programări din reclame</small><b data-count="' + (b.fromAdsLive || 0) + '">0</b><p>+ ' + num(other) + ' din alte surse' + (b.packLive ? ' · ' + num(b.packLive) + (b.packLive === 1 ? ' ședință' : ' ședințe') + ' din pachete, separat' : '') + (b.cancelled ? ' · ' + num(b.cancelled) + ' anulate, nu intră' : '') + '</p>' });
    } else if (made || sch) out.push({ id: 'booked', cls: '', html: '<small>' + (made ? 'Programări făcute' : 'Programări') + '</small><b data-count="' + live + '">0</b><p>' + (made ? (b.confirmed ? num(b.confirmed) + ' confirmate' : 'fără anulări') + (b.cancelled ? ' · ' + num(b.cancelled) + ' anulate, nu intră' : '') : 'în calendar, inclusiv anulate') + '</p>' });
    var rate = v.rate != null ? v.rate : b.rates && b.rates.came;
    if (rate != null) out.push({ id: 'showRate', cls: 'gauge', html: '<small>Au venit · ' + esc(pl) + '</small>' + gauge(rate) + '<b class="mid" data-count="' + Math.round(rate) + '" data-suf="%">0</b><p>' + num(v.came || b.came) + ' au venit din ' + num(v.due || b.due) + ' programate (și anulate)</p>' });
    // the leads are in the row below (Leaduri): the tile only counts the clients who paid
    if (m.clients) out.push({ id: 'clients', cls: '', html: '<small>Cliente care au plătit</small><b data-count="' + m.clients + '">0</b>' });
    // the extras (Coloane, 2.12)
    var ps = r.prev && r.prev.summary, R = r.rates && r.rates.all, pk = r.packages || {}, lei2 = function (x) { return x != null && x < 100 ? 2 : 0; };
    out.push(plain('leads', 'Leaduri · ' + pl, f.leads, { sub: (f.contacted ? num(f.contacted) + ' contactate' : 'niciunul contactat încă') + delta(f.leads || 0, ps && ps.leads, r.prev) }));
    out.push(plain('payments', 'Plăți', m.payments, { sub: m.payments ? 'bon mediu ' + num(m.ticket) + ' lei' : '' }));
    if (m.payments) out.push(plain('ticket', 'Bon mediu', m.ticket, { suf: ' lei' }));
    out.push(plain('packages', 'Pachete vândute', pk.count || 0, { sub: pk.count ? 'medie ' + num(pk.avg) + ' lei' : '' }));
    if (m.refunds && m.refunds.count) out.push(plain('refunds', 'Rambursări', m.refunds.lei, { suf: ' lei', sub: num(m.refunds.count) + (m.refunds.count === 1 ? ' rambursare' : ' rambursări') }));
    if (R && R.upsell && R.upsell.came) out.push(plain('upsellRate', 'Upsell la vizită', R.upsell.pct, { suf: '%', sub: num(R.upsell.upsold) + ' din ' + num(R.upsell.came) + ' vizite' }));
    if (R && R.cancel && R.cancel.made) out.push(plain('cancelRate', 'Anulări', R.cancel.pct, { suf: '%', sub: num(R.cancel.cancelled) + ' din ' + num(R.cancel.made) + ' programări' }));
    if (R && R.rebook && R.rebook.clients) out.push(plain('rebookRate', 'Revin', R.rebook.pct, { suf: '%', sub: num(R.rebook.back) + ' din ' + num(R.rebook.clients) + ' cu o nouă programare' }));
    if (a && a.spend) {
      out.push(plain('spend', 'Cheltuit pe reclame', a.spend, { suf: ' lei', sub: delta(a.spend, ps && ps.spend, r.prev).replace(/^ · /, '') }));
      out.push(plain('cpl', 'Cost pe lead', a.cpl, { suf: ' lei', dec: lei2(a.cpl) }));
      out.push(plain('perBooked', 'Cost pe programare', a.perBooked, { suf: ' lei', dec: lei2(a.perBooked) }));
      out.push(plain('perCame', 'Cost pe clientă venită', a.perCame, { suf: ' lei', dec: lei2(a.perCame) }));
      out.push(plain('roas', 'ROAS', a.roas, { dec: 2, sub: 'lei încasați la 1 leu' }));
    }
    // the ads and the cosmeticians' race have their own full sections below (Reclamele, Echipa): not twice
    return out;
  }
  // the period as the KPI bar writes it: „16 nov”, „1-16 nov”, „18 oct-16 nov”
  function span(rg) {
    var k = K(); if (!rg || !k || !k.dateShort) return '';
    var a = k.dateShort(rg.since), z = k.dateShort(rg.until);
    if (rg.since === rg.until) return a;
    return rg.since.slice(0, 7) === rg.until.slice(0, 7) ? a.split(' ')[0] + '-' + z : a + '-' + z;
  }
  // ↑ / ↓ against the previous period of the same length (portal-kpi.js says which one in the bar)
  function delta(cur, prev, pr) {
    if (prev == null || !Number(prev)) return '';
    var p = Math.round(((cur - prev) / Math.abs(prev)) * 100);
    return ' · <span class="sx-dl ' + (p > 0 ? 'up' : p < 0 ? 'down' : '') + '" title="' + esc(pr && pr.cut ? 'față de ieri, la aceeași oră' : 'față de perioada de dinainte') + '">' + (p > 0 ? '↑ ' : p < 0 ? '↓ ' : '') + (p ? Math.abs(p) + '%' : '=') + '</span>';
  }
  function top(range) {
    var d = D(); if (!d || !range) return [];
    var names = {}; ((d.admin && d.admin.employees) || d.activeEmployees || []).forEach(function (e) { names[e.id] = e.name; });
    var by = {};
    (d.incasari || []).forEach(function (s) { if (s.date >= range.since && s.date <= range.until) { var id = s.performedBy || s.employeeId; if (!names[id]) return; by[id] = (by[id] || 0) + (Number(s.amount) || 0); } });
    return Object.keys(by).map(function (id) { return { name: names[id], sum: by[id] }; }).filter(function (x) { return x.sum > 0; }).sort(function (a, b) { return b.sum - a.sum; }).slice(0, 5);
  }
  // one day: the money as it came in, hour by hour (cumulative), from the portal's own payments
  function hourly(range) {
    var d = D(); if (!d || !range) return '';
    var h = []; for (var i = 0; i < 24; i++) h.push(0);
    (d.incasari || []).forEach(function (s) { if (s.date < range.since || s.date > range.until) return; var t = s.time || (s.createdAt ? new Date(s.createdAt).toTimeString().slice(0, 5) : ''); var hh = parseInt(t, 10); if (!isNaN(hh)) h[hh] += Number(s.amount) || 0; });
    var first = h.findIndex(function (x) { return x; }); if (first < 0) return '';
    var last = 23; while (last > first && !h[last]) last--;
    var now = new Date().getHours(); if (range.until === (K().today ? K().today() : '') && now > last) last = now;
    var acc = 0, vals = []; for (var j = Math.max(0, first - 1); j <= last; j++) { acc += h[j]; vals.push(acc); }
    return vals.length > 1 ? spark(vals) : '';
  }
  function spark(vals) {
    var W = 600, H = 120, max = Math.max.apply(null, vals) || 1, n = vals.length;
    var pts = vals.map(function (v, i) { return [(i / (n - 1)) * W, H - 8 - (v / max) * (H - 20)]; });
    var d = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var last = pts[pts.length - 1];
    return '<div class="sx-spark"><svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="sxsg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2fd6c3" stop-opacity=".45"/><stop offset="1" stop-color="#2fd6c3" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + d + ' L' + W + ' ' + H + ' L0 ' + H + ' Z" fill="url(#sxsg)"/><path d="' + d + '" fill="none" stroke="#bff8f0" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>' +
      '<span class="dot" style="left:' + (last[0] / W * 100).toFixed(2) + '%;top:' + (last[1] / H * 100).toFixed(2) + '%"></span><span class="cover"></span></div>';
  }
  function gauge(p) {
    var C = 2 * Math.PI * 52, v = Math.max(0, Math.min(100, p)) / 100;
    return '<svg class="sx-gauge" viewBox="0 0 120 120" aria-hidden="true"><circle class="trk" cx="60" cy="60" r="52" fill="none" stroke-width="7"/>' +
      '<g class="arc"><circle cx="60" cy="60" r="52" fill="none" stroke="url(#sxgg)" stroke-width="7" stroke-linecap="round" stroke-dasharray="' + (C * v).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 60 60)"/></g>' +
      '<defs><linearGradient id="sxgg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#5cf2a0"/><stop offset="1" stop-color="#2fd6c3"/></linearGradient></defs>' +
      '<g class="ticks">' + Array.apply(null, Array(36)).map(function (x, i) { var a = i * 10 * Math.PI / 180; return '<line x1="' + (60 + Math.cos(a) * 58).toFixed(1) + '" y1="' + (60 + Math.sin(a) * 58).toFixed(1) + '" x2="' + (60 + Math.cos(a) * 61).toFixed(1) + '" y2="' + (60 + Math.sin(a) * 61).toFixed(1) + '"/>'; }).join('') + '</g></svg>';
  }

  // ------------------------------------------------------------------ the show
  // first: the digits spin and land, the tiles rise, the scan sweeps; then, at every new period, the numbers slide from
  // the old ones to the new ones (half a second), nothing else moves
  function play(deck, from) {
    var nodes = deck.querySelectorAll('[data-count]');
    Array.prototype.forEach.call(nodes, function (el, i) {
      var to = Number(el.dataset.count) || 0, suf = el.dataset.suf || '', f0 = from ? from[el.dataset.k] : null, dec = Number(el.dataset.dec) || 0;
      if (calm()) { el.textContent = num(to, dec) + suf; return; }
      if (f0 != null) {
        var s0 = performance.now();
        (function slide(t) { var p = Math.min(1, (t - s0) / 520), e = 1 - Math.pow(1 - p, 3); el.textContent = num(f0 + (to - f0) * e, dec) + suf; if (p < 1) requestAnimationFrame(slide); })(s0);
        return;
      }
      var t0 = performance.now() + 250 + i * 110, ms = 1600, digits = String(Math.round(to)).length;
      (function step(t) {
        if (t < t0) { requestAnimationFrame(step); return; }
        var p = Math.min(1, (t - t0) / ms), e = p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
        // the first moments: the digits spin like a counter, then it lands on the real number
        if (p < 0.18 && to > 9) { var s = ''; for (var k = 0; k < digits; k++) s += Math.floor(Math.random() * 10); el.textContent = num(Number(s)) + suf; }
        else el.textContent = num(to * e, dec) + suf;
        if (p < 1) requestAnimationFrame(step); else el.textContent = num(to, dec) + suf;
      })(performance.now());
    });
    if (!from) { deck.classList.remove('go'); void deck.offsetWidth; deck.classList.add('go'); }
  }
  function render(deck, r, pl, ids) {
    var t = tiles(r, pl, ids);
    var key = JSON.stringify([pl, r.range, t.map(function (x) { return x.html; })]);
    if (deck._key === key) return;
    var shape = t.map(function (x) { return x.cls; }).join('|');
    // the numbers on the deck now, by tile: where the slide starts
    var from = null;
    if (deck._shape === shape && deck.childElementCount) {
      from = {};
      Array.prototype.forEach.call(deck.querySelectorAll('[data-count]'), function (el, i) { from['n' + i] = Number(el.dataset.count) || 0; });
    }
    deck._key = key; deck._shape = shape;
    deck.innerHTML = '<div class="sx-d-scan" aria-hidden="true"></div>' +
      '<div class="sx-d-head"><span><i></i>KPI · ' + esc(pl) + '</span><span>' + esc(span(r.range)) + '</span></div>' +
      '<div class="sx-d-grid">' + t.map(function (x, i) { return '<article class="sx-t ' + x.cls + '" style="--i:' + i + '"><b class="cn tl"></b><b class="cn tr"></b><b class="cn bl"></b><b class="cn br"></b>' + x.html + '</article>'; }).join('') + '</div>';
    Array.prototype.forEach.call(deck.querySelectorAll('[data-count]'), function (el, i) { el.dataset.k = 'n' + i; });
    // a new period: the tiles stay where they are (no new entrance, portal-kpi.css .kq-still), only the numbers slide
    if (from) deck.classList.add('go', 'kq-still'); else deck.classList.remove('kq-still');
    play(deck, from);
  }
  window.C360Deck = {
    render: render,
    // what Coloane offers (portal-kpi.js): the owner's numbers or the manager's, and the ones shown when nothing is picked
    catalog: function (mgr) { return (mgr ? MGR : OWN).map(function (x) { return { id: x[0], label: x[1], group: x[2] || '' }; }); },
    defaults: function (mgr) { return DEF[mgr ? 'mgr' : 'own'].slice(); },
  };
})();
