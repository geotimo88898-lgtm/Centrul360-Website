/* Christmas on the site (v2/xmas.css): the snow of the first screen of each page and, since 3.12, a few glass baubles on the
   black first screens (offers, home, treatments). Only under html.xmas (every page sets it until 7 January 2027); the snow
   never with reduced motion (the baubles then simply hang still); few flakes on a phone. The card's own pages have theirs.
   OFF SWITCH for the 3.12 decorations (baubles, holly, the snow on the black offers screen): DECOR = false below; the page is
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
