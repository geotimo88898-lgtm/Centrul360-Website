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
    s.catalog().then(function (c) {
      // (a package the shop no longer sells: not to be bought here either)
      gone = !!c && !s.price(P.id, zone, 1);
      var st = c && c.terms && c.terms.epiStock;
      if (P.laser && st && st.max > 0) {
        out = !(st.left > 0);
        $$('[data-pk-left]').forEach(function (el) { el.hidden = false; el.classList.toggle('out', out); el.textContent = out ? 'S-au terminat toate cele ' + st.max + ' de pachete' : 'Mai sunt ' + st.left + ' din ' + st.max; });
      }
      paint();
    });
  }
  root.addEventListener('click', function (e) {
    var t = e.target.closest && e.target.closest('[data-pk-zone], [data-pk-add]');
    if (!t || busy) return;
    var s = shop();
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
  document.addEventListener('c360:cart', paint);
  document.addEventListener('c360:shop', live);
  paint();
  if (shop()) shop().catalog().then(live);
})();
