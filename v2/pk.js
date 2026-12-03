/* Centrul360, a package's own page (v2/pachete.py writes it; the owner, 3.12). The buy box: its zone (where the package has
   zones), „Aleg pachetul” puts it in the cart and opens the cart (window.C360Shop of v2/shop.js, the same cart as everywhere).
   A banner tapped elsewhere put it in the cart already (v2/shop.js posterPick): here it shows „În coș”, the zone still editable
   (the package moves to the zone she picks), the button goes to the cart. The laser's packages: how many are left of the 30, and
   at 0 „S-au terminat”, not to be bought. The price is the page's, checked against the shop's live catalog. */
(function () {
  'use strict';
  var root = document.querySelector('[data-pk]'), dataEl = document.getElementById('pk-data');
  if (!root || !dataEl) return;
  var P = JSON.parse(dataEl.textContent), $$ = function (s) { return [].slice.call(root.querySelectorAll(s)); };
  var lei = function (n) { return Math.round(Number(n) || 0).toLocaleString('ro-RO') + ' lei'; };
  var ARROW = '<svg class="ar" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  var shop = function () { return window.C360Shop || null; };
  var mine = function () { var s = shop(); return s ? s.lines().filter(function (l) { return l.id === P.id; }) : []; };
  var inCart = function (z) { return mine().some(function (l) { return (l.zone || '') === (z || ''); }); };
  // the zone: the address's (a banner's), else the one in her cart, else the first
  var q = ''; try { q = new URLSearchParams(location.search).get('zona') || ''; } catch (e) { /* old browser */ }
  var zone = P.zones.indexOf(q) > -1 ? q : '';
  if (!zone && P.zones.length) { var c = mine()[0]; zone = c && P.zones.indexOf(c.zone) > -1 ? c.zone : P.zones[0]; }
  var out = false, gone = false, busy = false;

  function paint() {
    $$('[data-pk-zone]').forEach(function (b) { var on = b.getAttribute('data-pk-zone') === zone; b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-checked', String(on)); });
    var has = inCart(zone), inl = root.querySelector('[data-pk-in]');
    if (inl) { inl.hidden = !has || out; inl.querySelector('span').textContent = 'În coș' + (zone ? ', pe zona ' + zone : ''); }
    $$('[data-pk-add]').forEach(function (b) {
      b.disabled = out || gone;
      b.classList.toggle('pk-go', has && !out && !gone);
      b.innerHTML = out ? 'S-au terminat' : gone ? 'Momentan indisponibil' : has ? 'Finalizează comanda' + ARROW : 'Aleg pachetul' + ARROW;
    });
  }
  // the live numbers: the price (the same as the page's, unless it changed since the page was made), the laser's stock
  function live() {
    var s = shop(); if (!s) return;
    var pr = s.price(P.id, zone, 1);
    if (pr && pr.amount > 0) {
      $$('[data-pk-price]').forEach(function (el) { el.textContent = lei(pr.amount); });
      $$('[data-pk-full]').forEach(function (el) { el.textContent = lei(pr.full); });
      $$('[data-pk-saved]').forEach(function (el) { el.textContent = lei(pr.full - pr.amount); });
      $$('[data-pk-per]').forEach(function (el) { var n = +el.getAttribute('data-n'); if (n > 0) el.textContent = (el.getAttribute('data-avg') === '1' ? 'în medie ' : '') + lei(Math.round(pr.amount / n)) + ' / ședință'; });
    }
    // (the area's other packages in the choice: their live price; one the shop no longer sells leaves the choice)
    $$('[data-pk-pick]').forEach(function (b) { var q = s.price(b.getAttribute('data-pk-pick'), zone, 1), zp = b.querySelector('[data-pk-zp]'); if (q && q.amount > 0 && zp) zp.textContent = lei(q.amount); });
    s.catalog().then(function (c) {
      // (a package the shop no longer sells: not to be bought here either)
      gone = !!c && !s.price(P.id, zone, 1);
      if (c) $$('[data-pk-pick]').forEach(function (b) { var id = b.getAttribute('data-pk-pick'); b.parentNode.hidden = id !== P.id && !s.price(id, zone, 1); });
      var st = c && c.terms && c.terms.epiStock;
      if (P.laser && st && st.max > 0) {
        out = !(st.left > 0);
        $$('[data-pk-left]').forEach(function (el) { el.hidden = false; el.classList.toggle('out', out); el.textContent = out ? 'S-au terminat toate cele ' + st.max + ' de pachete' : 'Mai sunt ' + st.left + ' din ' + st.max; });
      }
      paint();
    });
  }
  root.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-pk-zone], [data-pk-add], [data-pk-pick]');
    if (!t || busy) return;
    var s = shop();
    if (t.hasAttribute('data-pk-pick')) { pick(t.getAttribute('data-pk-pick'), t); return; }
    if (t.hasAttribute('data-pk-zone')) {
      var to = t.getAttribute('data-pk-zone'), from = zone;
      if (to === from) return;
      zone = to;
      try { history.replaceState(null, '', location.pathname + '?zona=' + encodeURIComponent(to) + location.hash); } catch (x) { /* fine */ }
      // (in her cart on the zone she leaves, and not on this one yet: the package moves with her choice)
      if (s && inCart(from) && !inCart(to)) { busy = true; s.packZone(P.id, from, to).then(function () { busy = false; paint(); }, function () { busy = false; paint(); }); }
      paint(); live();
      return;
    }
    if (t.disabled || !s) return;
    if (inCart(zone)) { s.open(t); return; }
    busy = true;
    s.addMany([{ id: P.id, zone: zone, qty: 1 }], t).then(function () { busy = false; paint(); }, function () { busy = false; paint(); });
  });
  // the order of the page (the owner, 3.12): the buy box, the real results, the Google reviews, then the rest as it was
  // (v2/pachete.py writes it so; a page written before it gets it here)
  function order() {
    var hero = root.querySelector('.tp-hero'); if (!hero) return;
    var at = hero;
    ['.pk-res', '.tp-rev'].forEach(function (s) {
      var el = root.querySelector(s);
      if (!el || el.parentNode !== hero.parentNode) return;
      if (at.nextElementSibling !== el) at.parentNode.insertBefore(el, at.nextElementSibling);
      at = el;
    });
  }
  order();
  // the Google rating of her clinic (the owner, 3.12; Timișoara 4,9 from 210 reviews, Arad 5,0 from 153): the clinic she chose
  // (?oras=, the cart's), the only one that does the package, else both
  function score() {
    var sc = root.querySelector('.tp-rev .tp-score'); if (!sc) return;
    var city = '';
    try {
      var qo = new URLSearchParams(location.search).get('oras') || '';
      city = /^arad$/i.test(qo) ? 'Arad' : /^tim/i.test(qo) ? 'Timișoara' : '';
      if (!city) { var kc = JSON.parse(localStorage.getItem('c360-shop3') || 'null'); if (kc && (kc.city === 'Arad' || kc.city === 'Timișoara')) city = kc.city; }
    } catch (e) { /* none */ }
    if (P.cities && P.cities.length === 1) city = P.cities[0];
    if (!sc.querySelector('.tp-sc')) {
      var g = sc.querySelector('.g'), st = sc.querySelector('.st');
      sc.innerHTML = (g ? g.outerHTML : '') + '<div class="tp-sc">' + [['Timișoara', '4,9', 210], ['Arad', '5,0', 153]].map(function (r) {
        return '<div class="tp-sc-c" data-tp-city="' + r[0] + '"><b>' + r[1] + '</b>' + (st ? st.outerHTML : '') + '<p><b>' + r[0] + '</b> ' + r[2] + ' recenzii Google</p></div>';
      }).join('') + '</div>';
    }
    var cells = [].slice.call(sc.querySelectorAll('.tp-sc-c')), mine = cells.filter(function (c) { return c.getAttribute('data-tp-city') === city; });
    cells.forEach(function (c) { c.hidden = !!mine.length && mine.indexOf(c) < 0; });
    sc.querySelector('.tp-sc').classList.toggle('two', cells.filter(function (c) { return !c.hidden; }).length > 1);
  }
  score();

  // ---- the whole ladder of the area on the page (the owner, 3.12): its three packages, the cheapest, the middle one (recommended,
  // in gold, as on the site's banners) and the biggest, as rows in the buy box, like the laser's „Full Body, câte ședințe?”. The
  // package she came to is ticked; a tap on another one makes the page that package's: its photo, name, price, sessions, what is
  // in it, its results, its questions, the total and what goes into the cart, the address too (its own page's, to share), without
  // a reload. Every package's words are its own page's (fetched once), nothing typed here; v2/pachete.py writes the rows, a page
  // written before them gets them here.
  var LAD = /^scara-([a-z]+)-(\d+)$/.exec(P.id), SNAP = {}, want = P.id, reduce = false, zmem = zone;
  try { reduce = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (x) { /* fine */ }
  var heroIn = function () { return root.querySelector('.tp-hero .tp-in'); };
  var urlOf = function (id) { return location.pathname.replace(/pachet-[a-z]+-\d+(?=(\.html)?\/?$)/, 'pachet-' + id.replace(/^scara-/, '')); };
  var tierOf = function (id) { var m = /-(\d+)$/.exec(id); return m ? +m[1] : 0; };
  // a package's page, as she would see it: its data, its words, its sections
  function snap(doc, own) {
    var r = doc.querySelector('[data-pk]'), d = doc.getElementById('pk-data'), hero = r && r.querySelector('.tp-hero');
    if (!r || !d || !hero || !hero.querySelector('.tp-in')) return null;
    var cp = function (n) { return own ? n.cloneNode(true) : n; }, img = hero.querySelector('.tp-ph img'), md = doc.querySelector('meta[name="description"]');
    return { P: JSON.parse(d.textContent), title: doc.title, desc: md ? md.getAttribute('content') : '', img: img ? { src: img.getAttribute('src'), alt: img.getAttribute('alt'), style: img.getAttribute('style') } : null,
      inn: cp(hero.querySelector('.tp-in')), secs: [].slice.call(r.children).filter(function (n) { return n !== hero; }).map(cp) };
  }
  function get(id) {
    if (!SNAP[id]) SNAP[id] = fetch(urlOf(id), { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.text() : null; })
      .then(function (t) { var s = t && snap(new DOMParser().parseFromString(t, 'text/html')); return s && s.P.id === id ? s : null; }, function () { return null; });
    return SNAP[id];
  }
  // a row (George, 3.12, variant A): only a short name, its price and one small line „6 ședințe · 160 lei/ședință”; the middle one
  // „Recomandat”. The short name: the first step „Primul pas”, the others their real duration from the package's own name (as
  // v2/pachete.py short_w), the long name and its words stay in the hero above
  var shortOf = function (k) { if (tierOf(k.id) === 1) return 'Primul pas'; var m = /(\d+ (?:de )?(?:zile|săptămâni|luni)|o lună)/.exec(k.name); return m ? m[1] : k.name; };
  function rowHtml(s) {
    var k = s.P, per = s.inn.querySelector('[data-pk-per]'), b = s.inn.querySelector('.pk-ses b'), n = per ? +per.getAttribute('data-n') : 0, on = k.id === P.id;
    var esc = function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'); }, nb = function (x) { return x.replace(/ /g, '\u00a0'); };
    var line = b && n > 0 ? nb(b.textContent) + ' · ' + nb(lei(Math.round(k.price / n))) + '/ședință' : '';
    return '<div class="tp-zr' + (on ? ' on' : '') + '"><button type="button" role="radio"' + (tierOf(k.id) === 2 ? ' class="rec"' : '') + ' data-tp-zone="' + esc(k.id) + '" data-pk-pick="' + esc(k.id) + '" aria-pressed="' + on + '" aria-checked="' + on + '">' +
      '<i class="tp-box" aria-hidden="true"></i><span class="tp-zl">' + esc(shortOf(k)) + '<small>' + esc(line) + '</small></span><span class="tp-zp" data-pk-zp>' + lei(k.price) + '</span></button></div>';
  }
  // the choice under the bullets, the zone under it, then the total and the button (the laser's order)
  function ensure() {
    var inn = heroIn(), buy = inn && inn.querySelector('.pk-buy'), pk = root.querySelector('.pk-pick');
    if (!buy || !pk) return;
    if (pk.parentNode !== inn || pk.nextElementSibling !== (inn.querySelector('.pk-zones') || buy)) inn.insertBefore(pk, inn.querySelector('.pk-zones') || buy);
    if (!buy.querySelector('.pk-tot')) {
      var ses = inn.querySelector('.pk-ses'), b = ses && ses.querySelector('b'), sp = ses && ses.querySelector('[data-pk-per]');
      var tot = document.createElement('div');
      tot.className = 'tp-tot pk-tot';
      tot.innerHTML = '<span>Total<small class="tp-per"></small></span><span class="tp-tot-p"><b data-pk-price>' + lei(P.price) + '</b> <s data-pk-full>' + lei(P.full) + '</s></span>';
      var sm = tot.querySelector('small');
      if (b) sm.appendChild(document.createTextNode(b.textContent + (sp ? ' · ' : '')));
      if (sp) sm.appendChild(sp.cloneNode(true));
      buy.insertBefore(tot, buy.firstChild);
    }
  }
  function rows(id) {
    $$('[data-pk-pick]').forEach(function (b) { var on = b.getAttribute('data-pk-pick') === id; b.setAttribute('aria-pressed', String(on)); b.setAttribute('aria-checked', String(on)); b.parentNode.classList.toggle('on', on); });
  }
  // the page becomes the package she ticked; the row she tapped stays where her finger is
  function apply(s, from) {
    var y0 = from ? from.getBoundingClientRect().top : 0;
    P = s.P; root.setAttribute('data-pk', P.id);
    // (her zone stays hers: through a package without zones and back, it is still the one she chose)
    if (zone) zmem = zone;
    if (P.zones.length) { if (P.zones.indexOf(zone) < 0) { var c = mine()[0]; zone = P.zones.indexOf(zmem) > -1 ? zmem : c && P.zones.indexOf(c.zone) > -1 ? c.zone : P.zones[0]; } } else zone = '';
    var img = root.querySelector('.tp-hero .tp-ph img');
    if (img && s.img) { ['src', 'alt', 'style'].forEach(function (a) { if (s.img[a] != null) img.setAttribute(a, s.img[a]); }); }
    var inn = heroIn(), pk = root.querySelector('.pk-pick'), nw = document.importNode(s.inn, true);
    [].forEach.call(nw.querySelectorAll('.pk-pick'), function (n) { n.parentNode.removeChild(n); });
    // (the choice itself stays put, the tapped row keeps her focus; the rest around it is the new package's)
    [].slice.call(inn.childNodes).forEach(function (n) { if (n !== pk) inn.removeChild(n); });
    var cut = nw.querySelector(':scope > .pk-zones') || nw.querySelector(':scope > .pk-buy'), before = true;
    [].slice.call(nw.childNodes).forEach(function (n) {
      if (n === cut) before = false;
      if (pk && pk.parentNode === inn && before) inn.insertBefore(n, pk); else inn.appendChild(n);
    });
    ensure();
    var hero = root.querySelector('.tp-hero');
    [].slice.call(root.children).forEach(function (n) { if (n !== hero) root.removeChild(n); });
    s.secs.forEach(function (n) { root.appendChild(document.importNode(n, true)); });
    $$('.rv').forEach(function (n) { n.classList.add('in'); });
    order(); score();
    if (!reduce) {
      [].forEach.call(inn.children, function (n) { if (n !== pk) { n.classList.remove('pk-sw'); void n.offsetWidth; n.classList.add('pk-sw'); } });
      if (img) { img.classList.remove('pk-sw'); void img.offsetWidth; img.classList.add('pk-sw'); }
    }
    document.title = s.title;
    var md = document.querySelector('meta[name="description"]'); if (md && s.desc) md.setAttribute('content', s.desc);
    var cn = document.querySelector('link[rel="canonical"]'); if (cn) cn.setAttribute('href', cn.getAttribute('href').replace(/pachet-[a-z]+-\d+/, 'pachet-' + P.id.replace(/^scara-/, '')));
    try {
      var qs = new URLSearchParams(location.search);
      if (zone) qs.set('zona', zone); else qs.delete('zona');
      var q = qs.toString();
      history.replaceState(null, '', urlOf(P.id) + (q ? '?' + q : '') + location.hash);
    } catch (x) { /* fine */ }
    rows(P.id);
    if (from) { var dy = from.getBoundingClientRect().top - y0; if (Math.abs(dy) > 1) { try { window.scrollBy({ top: dy, behavior: 'instant' }); } catch (x) { window.scrollBy(0, dy); } } }
    paint(); live();
  }
  function pick(id, from) {
    if (id === want && id === P.id) return;
    want = id; rows(id);
    get(id).then(function (s) {
      if (want !== id) return;
      if (s) apply(s, from); else location.href = urlOf(id);
    });
  }
  if (LAD) {
    var s0 = snap(document, true);
    SNAP[P.id] = Promise.resolve(s0);
    var drawn = $$('[data-pk-pick]').map(function (b) { return b.getAttribute('data-pk-pick'); });
    if (drawn.length) {
      ensure();
      // (her next tap is instant: the others' pages, once the page is idle)
      var idle = window.requestIdleCallback || function (f) { return setTimeout(f, 1200); };
      idle(function () { drawn.forEach(function (id) { if (id !== P.id) get(id); }); });
    } else {
      var ids = [1, 2, 3].map(function (n) { return 'scara-' + LAD[1] + '-' + n; });
      Promise.all(ids.map(get)).then(function (ss) {
        ss = ss.filter(Boolean);
        if (ss.length < 2 || root.querySelector('.pk-pick') || P.id !== LAD[0]) return;
        var inn = heroIn(); if (!inn || !inn.querySelector('.pk-buy')) return;
        var box = document.createElement('div');
        box.className = 'tp-opts pk-pick';
        box.innerHTML = '<div class="tp-opt"><p class="tp-l">Alege pachetul</p><div class="tp-chips tp-ck tp-one" role="radiogroup" aria-label="Pachetul">' + ss.map(rowHtml).join('') + '</div></div>';
        inn.appendChild(box);
        ensure(); paint(); live();
      });
    }
  }
  document.addEventListener('c360:cart', paint);
  document.addEventListener('c360:shop', live);
  paint();
  if (shop()) shop().catalog().then(live);
})();
