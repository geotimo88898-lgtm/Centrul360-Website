/* Christmas on the site (v2/xmas.css): the snow of the first screen of each page and, since 3.12, a few glass baubles on the
   black first screens (offers, home, treatments). Only under html.xmas (every page sets it until 7 January 2027); the snow
   never with reduced motion (the baubles then simply hang still); few flakes on a phone. The card's own pages have theirs.
   OFF SWITCH for the 3.12 decorations (baubles, hats, holly, the tree, the garland, the snow): DECOR = false below; the page is
   then as on 2.12. All of Christmas ends by itself on 7 January 2027 (XMAS_UNTIL in the pages). */
(function () {
  'use strict';
  // the cards start at 490 lei since 22.11 (the 290 one is out of sale): the menu's pill and the home page's pill, until the
  // pages are written again (v2/src has it already)
  try {
    [].slice.call(document.querySelectorAll('.xm-pill, .pill')).forEach(function (el) {
      var w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), t;
      while ((t = w.nextNode())) if (t.nodeValue.indexOf('de la 290 lei') >= 0) t.nodeValue = t.nodeValue.replace('de la 290 lei', 'de la 490 lei');
    });
  } catch (e) {}
  if (!document.documentElement.classList.contains('xmas')) return;
  var DECOR = true; // false: no baubles, no holly, no snow on the offers' black screen (v2/xmas.css keys them on html.xm-on)
  var calm = matchMedia('(prefers-reduced-motion: reduce)').matches, wide = innerWidth > 920, uid = 0;

  // the baubles: gold, rose and raspberry glass, a gold cap; v2/xmas.css places them (and shows only some on a phone)
  var GLASS = { gold: ['#fff6dc', '#e6c47c', '#9c7128'], rose: ['#fff1ea', '#eab4a2', '#9e5a49'], wine: ['#ff9fb3', '#b3173f', '#4f0718'] };
  var ball = function (c) {
    var g = GLASS[c], id = 'xmg' + (++uid);
    return '<svg viewBox="0 0 24 30" aria-hidden="true"><defs><radialGradient id="' + id + '" cx=".36" cy=".36" r=".78"><stop offset="0" stop-color="' + g[0] +
      '"/><stop offset=".45" stop-color="' + g[1] + '"/><stop offset="1" stop-color="' + g[2] + '"/></radialGradient></defs>' +
      '<path d="M10.2 3.4a1.8 1.8 0 1 1 3.6 0" fill="none" stroke="#d9b56c" stroke-width="1.1"/><rect x="8.6" y="3.6" width="6.8" height="4.2" rx="1" fill="#d9b56c"/>' +
      '<rect x="8.6" y="5.6" width="6.8" height=".7" fill="#a8823c"/><circle cx="12" cy="18.6" r="11" fill="url(#' + id + ')"/>' +
      (c === 'wine' ? '<ellipse cx="12" cy="18.6" rx="10.9" ry="2.4" fill="none" stroke="#f2cf7e" stroke-opacity=".55" stroke-width=".8"/>' : '') +
      '<ellipse cx="8.2" cy="14" rx="3" ry="1.9" fill="#fff" opacity=".45" transform="rotate(-35 8.2 14)"/></svg>';
  };
  var hang = function (host, colours) {
    if (!host || host.querySelector(':scope > .xm-orn')) return;
    var box = document.createElement('div'); box.className = 'xm-orn'; box.setAttribute('aria-hidden', 'true');
    box.innerHTML = colours.map(function (c) { return '<i>' + ball(c) + '</i>'; }).join('');
    host.insertBefore(box, host.firstChild);
  };
  if (DECOR) try {
    document.documentElement.classList.add('xm-on');
    [].slice.call(document.querySelectorAll('main > section.bfh')).forEach(function (h) { hang(h, ['rose', 'wine', 'gold', 'gold', 'wine', 'rose']); });
    var card = document.querySelector('.tp-hero .tp-card');
    if (card) { hang(card, ['gold', 'wine']); hang(card.querySelector('.tp-ph'), ['gold', 'wine']); }
  } catch (e) {}

  // 3.12 seara (the owner: „să împodobești site-ul efectiv”): the whole page, not only the first screen. A Santa hat or a sprig
  // of holly on each big section title, in turn (on its first letter, so it sits on the word wherever the title wraps), a bauble on the cards'
  // corners, scattered snowflakes in the sections' margins and in the footer, a small decorated tree in the footer, a garland
  // on the cart. Nothing on the card's own pages (they have their Christmas). Cards and the cart come later (v2/shop.js), so
  // a light observer decorates what appears.
  var own = document.querySelector('.csc-xmas');
  var mark = function (el) { if (!el || el.hasAttribute('data-xm')) return false; el.setAttribute('data-xm', ''); return true; };
  var deco = function (cls, html) { var i = document.createElement('i'); i.className = cls; i.setAttribute('aria-hidden', 'true'); if (html) i.innerHTML = html; return i; };
  // the letter to dress: the first visible letter of the title (the hat or the sprig sit on its top left corner)
  var letter = function (h, last) {
    var w = document.createTreeWalker(h, NodeFilter.SHOW_TEXT, null), t, pick = null;
    while ((t = w.nextNode())) { if (/\S/.test(t.nodeValue) && !t.parentNode.closest('.xm-c,[hidden],.sr')) { pick = t; if (!last) break; } }
    if (!pick) return null;
    var v = pick.nodeValue, k = last ? v.search(/\S\s*$/) : v.search(/\S/);
    if (!last && /[„"«(]/.test(v.charAt(k)) && /\S/.test(v.charAt(k + 1))) k++;
    var r = pick.splitText(k); r.splitText(1);
    var c = document.createElement('span'); c.className = 'xm-c'; r.parentNode.insertBefore(c, r); c.appendChild(r);
    return c;
  };
  var flakes = function (host, n, seed) {
    if (!host || host.querySelector(':scope > .xm-sp')) return;
    var box = document.createElement('div'); box.className = 'xm-sp'; box.setAttribute('aria-hidden', 'true'); var h = '';
    for (var i = 0; i < n; i++) {
      var r = function (a) { var x = Math.sin(seed * 97 + i * 31 + a * 7) * 10000; return x - Math.floor(x); };
      var side = i % 2 ? 100 - r(1) * 9 : r(1) * 9; // in the margins only
      h += '<i style="left:' + side.toFixed(1) + '%;top:' + (8 + r(2) * 80).toFixed(1) + '%;--s:' + (9 + r(3) * 9).toFixed(1) + 'px;--d:' + (6 + r(4) * 6).toFixed(1) + 's;--w:-' + (r(5) * 8).toFixed(1) + 's;--c:' + TINT2[i % TINT2.length] + '">' + FLAKE2 + '</i>';
    }
    box.innerHTML = h; host.classList.add('xm-sec'); host.insertBefore(box, host.firstChild);
  };
  var FLAKE2 = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10"/><path d="M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5M3.9 10.6l2.9-.8-.8-2.9M20.1 13.4l-2.9.8.8 2.9M3.9 13.4l2.9.8-.8 2.9M20.1 10.6l-2.9-.8.8-2.9"/></svg>';
  var TINT2 = ['rgba(201,160,74,.55)', 'rgba(217,73,127,.35)', 'rgba(20,165,150,.35)', 'rgba(201,160,74,.4)'];
  var TREE = '<svg viewBox="0 0 64 84" aria-hidden="true"><path d="M32 10 46 32H39l11 18H42l12 20H10l12-20h-8l11-18h-7Z" fill="#2f7a52"/><path d="M32 10 46 32H39l11 18H42l12 20H32Z" fill="#256645"/>' +
    '<path d="M21 36c7 4 15 4 22-1M17 55c10 5 21 5 31-1" fill="none" stroke="#e3c27a" stroke-width="1.3" stroke-linecap="round" opacity=".85"/>' +
    '<rect x="28" y="70" width="8" height="9" rx="1.5" fill="#7a4b2e"/>' +
    '<circle cx="27" cy="27" r="2.4" fill="#d22e45"/><circle cx="38" cy="41" r="2.6" fill="#e6c47c"/><circle cx="24" cy="46" r="2.6" fill="#eab4a2"/><circle cx="41" cy="60" r="2.8" fill="#d22e45"/><circle cx="21" cy="64" r="2.8" fill="#e6c47c"/><circle cx="31" cy="56" r="2.2" fill="#eab4a2"/>' +
    '<path class="xm-star" d="M32 1.5l2.2 4.6 5 .7-3.6 3.5.9 5L32 12.9l-4.5 2.4.9-5-3.6-3.5 5-.7Z" fill="#f3d589"/></svg>';
  var dress = function () {
    try {
      // the titles of the sections (not the black first screens), a hat and a sprig in turn
      var k = 0;
      var list = [];
      [].slice.call(document.querySelectorAll('main section')).forEach(function (sec) {
        if (sec.parentElement.closest('section') || sec.matches('.bfh, .tp-hero, .hero, .csc-xmas')) return;
        var h = sec.querySelector('h2'); if (h) list.push([sec, h]);
      });
      [].slice.call(document.querySelectorAll('main .bfo h2')).forEach(function (h) { list.push([null, h]); });
      list.forEach(function (x) {
        var sec = x[0], h = x[1]; if (h.hasAttribute('data-xm') || !h.offsetParent || parseFloat(getComputedStyle(h).fontSize) < 30) return; mark(h);
        var c = letter(h, false);
        if (c) c.appendChild(deco(k % 2 ? 'xm-hl' : 'xm-hat'));
        if (sec && k % 2 === 0) flakes(sec, innerWidth > 920 ? 6 : 3, k + 1);
        k++;
      });
      // the cards: the home's four, the offers (a bauble on the corner, every third a hat)
      [].slice.call(document.querySelectorAll('.home-tc .home-ph, .bfc')).forEach(function (el, i) {
        if (!mark(el)) return;
        el.appendChild(i % 3 === 1 ? deco('xm-ch') : deco('xm-cb', ball(['gold', 'wine', 'rose'][i % 3])));
      });
      // the footer: a little tree and a few flakes
      var f = document.querySelector('body > footer');
      if (f && mark(f)) { f.classList.add('xm-sec'); flakes(f, innerWidth > 920 ? 8 : 4, 9); f.appendChild(deco('xm-tree', TREE)); }
      // the cart: a garland along its top edge
      var sh = document.querySelector('.sh-sheet');
      if (sh && mark(sh)) sh.appendChild(deco('xm-gl', '<svg viewBox="0 0 300 22" preserveAspectRatio="none"><path d="M0 2C50 20 100 20 150 2c50 18 100 18 150 0" fill="none" stroke="#2f7a52" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke"/><path d="M0 2C50 20 100 20 150 2c50 18 100 18 150 0" fill="none" stroke="#e3c27a" stroke-width="1" stroke-dasharray="2 7" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>' +
        '<b style="left:16.6%"></b><b class="w" style="left:33.3%"></b><b class="r" style="left:66.6%"></b><b style="left:83.3%"></b>'));
    } catch (e) {}
  };
  if (DECOR && !own) {
    dress();
    var due = 0;
    try { new MutationObserver(function () { if (!due) due = setTimeout(function () { due = 0; dress(); }, 250); }).observe(document.body, { childList: true, subtree: true }); } catch (e) {}
  }

  if (calm) return;
  var FLAKE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10"/><path d="M9.5 3.5 12 6l2.5-2.5M9.5 20.5 12 18l2.5 2.5"/></svg>';
  var DOT = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="currentColor"/></svg>';
  var TINTS = ['rgba(201,160,74,.6)', 'rgba(217,73,127,.45)', 'rgba(20,165,150,.4)', 'rgba(227,194,122,.65)'];
  // where a flake may start: on a hero beside its picture (a computer) or anywhere (a phone); on the black offers screen
  // only at the two sides, where the baubles hang, never across the title
  var snow = function (hero, edges) {
    var n = edges ? (wide ? 16 : 8) : (wide ? 22 : 9), html = '';
    for (var i = 0; i < n; i++) {
      var dot = i % 3 === 2, s = dot ? 4 + Math.random() * 4 : 9 + Math.random() * 9, side = edges ? (wide ? 20 : 15) : 0;
      var left = edges ? (i % 2 ? Math.random() * side : 100 - side + Math.random() * side) : (wide ? 54 + Math.random() * 46 : Math.random() * 100);
      html += '<i style="left:' + left.toFixed(1) + '%;--s:' + (edges && !wide ? s * 0.8 : s).toFixed(1) + 'px;--d:' + (14 + Math.random() * 12).toFixed(1) +
        's;--w:-' + (Math.random() * 24).toFixed(1) + 's;--x:' + (Math.random() * (edges ? 24 : 50) - (edges ? 12 : 25)).toFixed(0) + 'px;--o:' + (dot ? 0.7 : 0.85) + ';--c:' + TINTS[i % TINTS.length] + '">' + (dot ? DOT : FLAKE) + '</i>';
    }
    var box = document.createElement('div'); box.className = 'xm-snow'; box.setAttribute('aria-hidden', 'true'); box.innerHTML = html;
    hero.insertBefore(box, hero.firstChild);
    var size = function () { box.style.setProperty('--h', (box.offsetHeight + 30) + 'px'); };
    size(); addEventListener('resize', size);
  };
  var hero = document.querySelector('main > section.hero:not(.csc-xmas)');
  if (hero) snow(hero, false);
  if (DECOR) [].slice.call(document.querySelectorAll('main > section.bfh')).forEach(function (h) { snow(h, true); });
})();
