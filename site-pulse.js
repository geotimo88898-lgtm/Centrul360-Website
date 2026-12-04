/* Centrul360: the visit counter of the site (seen in the portal, Admin → Site). No cookie, nothing stored on this device,
   nothing that names anyone: the page, where the visit came from, phone or computer, how fast the page loaded.
   And the funnel (21.11): which source she came from (the link's utm, else the app she reads in, else the referrer) and the
   steps she took (a main button, the buying window, a lead, the payment page): window.C360P.ev('cta' | 'open' | 'start' |
   'lead' | 'pay'), counted once per visit on the server (api/_lib/site-funnel.js). The card's own steps ('cs-seen', 'cs-buy',
   'cs-res', 'cs-sent', from v2/cs-buy.js) go with the link's utm_campaign and phone or computer, for Admin → Campanii.
   And the cart, live (4.12): v2/shop.js tells window.C360P.cart({ ln, v, st, ci, w }) what is in the cart (product ids, zones,
   sessions, the total), the step of the checkout she is on, her clinic and the hour she picked; the payment page's order id
   (opaque, c360-pay.js 'c360:order') goes with it. Sent only when it changes (api/_lib/site-carts.js), never her name or phone.
   With it, the ad's id (c360_ad) and which click id the link had (fbclid, gclid…; only that there was one), from the address or
   what this tab kept when she landed (c360-book.js, c360-src). */
(function () {
  try {
    if (navigator.webdriver || /^\/(portal|login|creative)/.test(location.pathname)) return;
    var ref = ''; try { ref = document.referrer ? new URL(document.referrer).hostname : ''; } catch (e) {}
    // the link's tags stay with her from page to page (the owner, 21.11: every organic touch measured up to the sale):
    // a page opened from another page of the site, without tags of its own, takes them from that page's address (the
    // same-site referrer carries it whole), so the card order or the lead made further on still says bio / story / dm.
    // Nothing is stored on her device: the tags only live in the address.
    try {
      var here = new URLSearchParams(location.search), TAGS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'];
      if (!here.get('utm_source') && document.referrer) {
        var prev = new URL(document.referrer);
        if (prev.host === location.host && prev.searchParams.get('utm_source')) {
          TAGS.forEach(function (k) { var v = prev.searchParams.get(k); if (v) here.set(k, v.slice(0, 80)); });
          history.replaceState(history.state, '', location.pathname + '?' + here.toString() + location.hash);
        }
      }
    } catch (e) {}
    var q = {}; try { new URLSearchParams(location.search).forEach(function (v, k) { q[k] = v; }); } catch (e) {}
    var utm = q.utm_source || '', camp = String(q.utm_campaign || '').slice(0, 40);
    var dev = matchMedia('(max-width:720px)').matches ? 'm' : 'd';
    // her personal link's token (?c=..., short and opaque, never a phone or a name): kept for this visit (sessionStorage),
    // sent with every step and with a card order, so a message with a link per person ties her visit to her (Admin → Campanii)
    var tok = /^[A-Za-z0-9_-]{6,24}$/.test(q.c || '') ? q.c : '';
    try { if (tok) sessionStorage.setItem('c360_ct', tok); else tok = sessionStorage.getItem('c360_ct') || ''; } catch (e) {}
    var ua = navigator.userAgent || '';
    // the ad and the click: from the address, else from what this tab kept when she landed (c360-book.js)
    var kept = null; try { kept = JSON.parse(sessionStorage.getItem('c360-src') || 'null'); } catch (e) { /* private mode */ }
    var kt = (kept && kept.tag) || {};
    var ad = /^\d{5,25}$/.test(q.c360_ad || '') ? q.c360_ad : /^\d{5,25}$/.test(String(kt.ad || '')) ? String(kt.ad) : '';
    var ck = q.fbclid || kt.fbclid ? 'f' : q.gclid || q.gbraid || q.wbraid || kt.gclid || kt.gbraid || kt.wbraid ? 'g' : q.ttclid || kt.ttclid ? 't' : '';
    if (!camp && kt.campaign) camp = String(kt.campaign).slice(0, 40);
    // the source: the link's own words first (utm_source[:utm_medium]), then the app she reads in, then the site before
    var src = (function () {
      if (utm) return utm + (q.utm_medium ? ':' + q.utm_medium : '');
      if (/Instagram/i.test(ua)) return 'instagram';
      if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'facebook';
      if (/musical_ly|TikTok|Bytedance/i.test(ua)) return 'tiktok';
      var r = ref.replace(/^www\./, '');
      if (!r || /centrul360\.com$/.test(r)) return q.fbclid ? 'facebook' : 'direct';
      if (/instagram/.test(r)) return 'instagram';
      if (/facebook|fb\.(me|com)/.test(r)) return 'facebook';
      if (/tiktok/.test(r)) return 'tiktok';
      if (/youtube|youtu\.be/.test(r)) return 'youtube';
      if (/google\./.test(r)) return 'google';
      if (/whatsapp|wa\.me|l\.wl\.co/.test(r)) return 'whatsapp';
      return 'altele';
    })();
    var post = function (o) {
      var b = JSON.stringify(o);
      if (navigator.sendBeacon && navigator.sendBeacon('/api/site-pulse', new Blob([b], { type: 'application/json' }))) return;
      fetch('/api/site-pulse', { method: 'POST', body: b, headers: { 'content-type': 'application/json' }, keepalive: true }).catch(function () {});
    };
    var send = function (beat, lt) {
      var nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
      // the load time goes once: with the visit if the page had already loaded, else with the timing that follows
      var t = nav && (beat ? lt : document.readyState === 'complete') ? Math.round(nav.loadEventEnd || nav.domContentLoadedEventEnd || 0) : 0;
      post({ p: location.pathname, r: ref, u: utm, c: camp, k: tok, s: src, d: dev, t: t, h: beat ? 1 : 0, lt: lt ? 1 : 0, ad: ad, ck: ck });
    };
    // the cart: the last state the shop said, sent a moment after it settles (a burst of taps is one message), and once more
    // as the page goes away if it was still waiting. An empty cart nobody sent before on this page: nothing to say
    var cart = null, cartSent = '', cartT = 0, order = '', tapped = 0;
    var cartGo = function () {
      clearTimeout(cartT); cartT = 0;
      if (!cart) return;
      var x = { ln: cart.ln || [], v: cart.v || 0, st: cart.st || '', ci: cart.ci || '', w: cart.w || null, o: order, tp: (cart.tp || tapped) && cart.st === 'y' ? 1 : 0 };
      tapped = x.tp;
      var j = JSON.stringify(x);
      if (j === cartSent) return;
      if (!cartSent && !x.ln.length && !x.st && !x.o) return;
      cartSent = j;
      post({ p: location.pathname, s: src, c: camp, k: tok, d: dev, ad: ad, ck: ck, x: 1, ln: x.ln, v: x.v, st: x.st, ci: x.ci, w: x.w, o: x.o, tp: x.tp });
    };
    // one more thing added while the cart is open (an upsell, another zone): the road's „extra” step (Admin → Site)
    var qty = function (c) { return ((c && c.ln) || []).reduce(function (n, l) { return n + (Number(l[2]) || 1); }, 0); };
    var cartSet = function (o) {
      if (!o || typeof o !== 'object') return;
      if (cart && cart.st === 'c' && o.st === 'c' && qty(cart) > 0 && qty(o) > qty(cart)) ev('extra');
      cart = o; clearTimeout(cartT); cartT = setTimeout(cartGo, 700);
    };
    addEventListener('pagehide', function () { if (cartT) cartGo(); });
    // the payment page made an order (c360-pay.js): its id goes with her cart, so the admin can open it
    document.addEventListener('c360:order', function (e) { var id = e && e.detail && e.detail.orderId; if (!/^C360-[a-z0-9]{6,30}$/.test(String(id || ''))) return; order = String(id); if (cart) cartSet(cart); });
    var sent = {};
    var ev = function (name) { if (!name || sent[name]) return; sent[name] = 1; post({ p: location.pathname, s: src, c: camp, k: tok, d: dev, e: String(name), ad: ad, ck: ck, ci: (cart && cart.ci) || '' }); };
    window.C360P = { ev: ev, src: src, tok: tok, cart: cartSet };
    // the shop may have spoken before this file ran
    if (window.C360Cart) { cartSet(window.C360Cart); window.C360Cart = null; }
    // a main button: the card (buy, reserve), the lead filter, a booking
    document.addEventListener('click', function (e) { if (e.target && e.target.closest && e.target.closest('[data-cs-buy],[data-cs-reserve],[data-lf],[data-book]')) ev('cta'); }, true);
    // „Plătesc” pressed on the payment sheet (c360-pay.js: its pay buttons, to myPOS): the road's „tap” step, and her cart says it
    document.addEventListener('click', function (e) {
      if (!(e.target && e.target.closest && e.target.closest('[data-cp-pay],[data-cp-next],[data-cp-page],[data-cp-split],[data-cp-deposit]'))) return;
      ev('tap'); if (cart && !cart.tp) cartSet(Object.assign({}, cart, { tp: 1 }));
    }, true);
    // the visit leaves as soon as the page is read (4.12: it waited for the whole load, pictures and all, and a woman who
    // closed the in-app browser before that, 1.5 s on 4G, almost 5 on a slow network, was never counted); its load time
    // follows on its own once the page has loaded
    var loaded = document.readyState === 'complete';
    send(false);
    if (!loaded) addEventListener('load', function () { setTimeout(function () { send(true, true); }, 0); });
    // while the page stays open and visible, a quiet "still here" every minute (for 30 minutes at most): the live view knows she is reading
    var n = 0, beat = setInterval(function () { if (++n > 30) { clearInterval(beat); return; } if (!document.hidden) send(true); }, 60000);
  } catch (e) { /* the site works the same without it */ }
})();
