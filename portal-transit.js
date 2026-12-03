// Centrul360 portal, Marketing → „Transit reclame” (the owner, 2.12: „La Ad Engine să avem tot așa o parte de Transit, ca la
// Content… cum le aprob eu, le urci imediat pe Meta”). The new ads Claude proposes (code jobs with transit,
// api/_lib/ads-transit.js) wait here for his yes, one card at a time as in Content → Transit: the creative (the video
// plays), the texts as Meta shows them, the budget a day, who sees it, the campaign, one line „De ce”.
//   ✓ / a swipe right / →   approved: the 5-minute clock puts it on Meta („Se publică” until then)
//   ✕ / a swipe left / ←    rejected: never made („Anulează” brings it back, while its job is not done)
//   ✎                       a change, in a short note: it comes back here as „Refăcută”
// A decision is for the card drawn, as drawn (its fingerprint is read from it: an ad changed meanwhile comes back as new,
// and a card changed under his eyes is drawn again, marked „S-a schimbat”); a card just shown takes a yes or a no only
// after a moment on screen (a double tap never decides the next one unseen). „Aprobă tot (N)”, and the switch to the grid
// of covers: a tap opens one as the card, the check chooses several, then „Aprobă” or „Respinge” for all of them. Under
// it, what he decided: on Meta, being made, why it isn't, rejected, a change asked. The push „N reclame de aprobat” opens
// it (#transit); his page on screen tells the server what he has seen (his phone doesn't ring for it) and takes that
// line off this device's notifications; a look from anywhere else tells nothing. Admin only; API: api/ads-transit.js.
(function () {
  'use strict';
  const K = window.K;
  if (!K) return;
  const { esc, icon } = K;
  const VIEW_KEY = 'c360_atx_view';
  const readView = () => { try { return localStorage.getItem(VIEW_KEY) === 'grid' ? 'grid' : 'card'; } catch (e) { return 'card'; } };
  const saveView = (v) => { try { localStorage.setItem(VIEW_KEY, v); } catch (e) { /* this visit only */ } };
  // d: the server's lists; local: decisions on their way (the card moves on at once); last: the last reject / change
  // shown: the card on screen and since when (a yes or a no only after ARM ms); drawn: the version of each card drawn;
  // changed: cards whose version changed while drawn („S-a schimbat”); told: what was last reported seen
  const S = { d: null, err: '', view: readView(), focus: '', skip: [], sel: new Set(), local: new Map(), last: null, seen: 0, sound: false, pollT: 0, polls: 0, loading: false, countAt: 0,
    shown: null, drawn: new Map(), changed: new Set(), told: '' };
  const ARM = 700;
  let panel = null;
  const reduced = () => K.reduceMotion || document.documentElement.classList.contains('c360-reduce');
  const isAdmin = () => !!(K.data && K.data.isAdmin);

  const CTA = { SIGN_UP: 'Înscrie-te', BOOK_NOW: 'Rezervă', SHOP_NOW: 'Cumpără', BUY_NOW: 'Cumpără', ORDER_NOW: 'Comandă', LEARN_MORE: 'Află mai multe', GET_OFFER: 'Vezi oferta', APPLY_NOW: 'Aplică', GET_QUOTE: 'Cere o ofertă' };
  const MI = {
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
    card: '<rect x="6" y="2.5" width="12" height="19" rx="3"/>',
    play: '<path d="M8 5.5v13a.6.6 0 0 0 .9.5l10.2-6.5a.6.6 0 0 0 0-1L8.9 5a.6.6 0 0 0-.9.5z"/>',
  };
  const mi = (n) => '<svg class="k-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + MI[n] + '</svg>';
  const SPK = {
    off: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l4 6M21 9l-4 6"/></svg>',
    on: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/></svg>',
  };
  const TZ = 'Europe/Bucharest';
  const fDay = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }), fTime = new Intl.DateTimeFormat('ro-RO', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  const when = (iso) => {
    if (!iso) return '';
    const t = Date.parse(iso), d = fDay.format(new Date(t)), today = fDay.format(new Date()), yday = fDay.format(new Date(Date.now() - 864e5));
    return (d === today ? 'azi' : d === yday ? 'ieri' : d.slice(8, 10) + '.' + d.slice(5, 7)) + ', ' + fTime.format(new Date(t));
  };
  const pl = (n, one, many) => (n === 1 ? '1 ' + one : n + (n % 100 >= 20 || (n % 100 === 0 && n > 0) ? ' de ' : ' ') + many);

  // ------------------------------------------------------------------ the lists
  const waiting = () => ((S.d && S.d.waiting) || []).filter((x) => !S.local.has(x.id));
  const STATE_OF = { approve: 'publishing', reject: 'rejected', change: 'change' };
  function decided() {
    const mine = [...S.local.values()].map((l) => Object.assign({}, l.item, { status: l.what === 'approve' ? 'approved' : STATE_OF[l.what], state: STATE_OF[l.what], decidedAt: l.at, note: l.note, byName: '' }));
    return mine.reverse().concat(((S.d && S.d.decided) || []).filter((x) => !S.local.has(x.id)));
  }
  function current() {
    const q = waiting();
    if (S.focus) { const f = q.find((x) => x.id === S.focus); if (f) return f; }
    const f = q.find((x) => !S.skip.includes(x.id));
    if (f) return f;
    if (q.length) S.skip = [];
    return q[0] || null;
  }
  const count = () => (S.d ? waiting().length : 0);
  const badge = () => { if (S.d) K.badge('transit', count(), 'hot'); };

  // ------------------------------------------------------------------ the page
  function mount(p) {
    panel = p;
    p.classList.add('k-panel', 'atx');
    p.innerHTML = '<div class="k-head"><div><div class="k-eyebrow">Marketing</div><h2>Transit reclame</h2></div></div><div data-atx-body><div class="k-skel" style="height:420px;border-radius:28px"></div></div>';
    p.addEventListener('click', onClick);
  }
  async function load(quiet) {
    if (S.loading) return;
    S.loading = true;
    try { took(await K.api('/api/ads-transit')); S.err = ''; }
    catch (err) { if (!S.d) S.err = K.errText(err, 'Nu am putut încărca reclamele.'); }
    finally { S.loading = false; }
    if (quiet && S.d) refresh(); else paint();
    badge();
    poll();
  }
  // after new lists: a card whose version changed while drawn is marked; „Anulează” goes for a card whose job is done
  function took(d) {
    S.d = d;
    ((d && d.waiting) || []).forEach((x) => { const was = S.drawn.get(x.id); if (was && was !== x.fp) { S.changed.add(x.id); S.sel.delete(x.id); } });
    if (S.last && ((d && d.decided) || []).some((x) => x.closed && S.last.ids.includes(x.id))) S.last = null;
  }
  // his page on screen tells the server what he has in front of him (his phone doesn't ring for it); only while it is
  // seen, and once per version of the list
  function tellSeen() {
    if (!S.d || document.hidden || !K.isActive('transit')) return;
    clearLine();
    const items = waiting().map((x) => ({ id: x.id, fp: x.fp })), key = items.map((x) => x.id + '@' + x.fp).sort().join(',');
    if (!items.length || key === S.told) return;
    S.told = key;
    K.api('/api/ads-transit', { action: 'seen', items }).catch(() => { S.told = ''; });
  }
  // the line „N reclame de aprobat” among this device's notifications goes while the queue is in front of him (a count
  // that fell since never stays behind here; a push can't take a line back)
  function clearLine() {
    try {
      const sw = navigator.serviceWorker;
      if (sw) sw.getRegistration().then((r) => (r && r.getNotifications ? r.getNotifications({ tag: 'wait-ads' }) : [])).then((ns) => ns.forEach((n) => n.close())).catch(() => {});
    } catch (e) { /* no notifications on this device */ }
  }
  function paint() {
    const body = panel && panel.querySelector('[data-atx-body]');
    if (!body) return;
    if (!S.d) { body.innerHTML = S.err ? '<section class="k-card">' + K.empty('alert', 'Nu s-a putut încărca', esc(S.err), '<button type="button" class="k-btn is-outline" data-atx-retry>' + icon('refresh') + 'Încearcă din nou</button>') + '</section>' : '<div class="k-skel" style="height:420px;border-radius:28px"></div>'; return; }
    stopMedia();
    if (!waiting().length) S.seen = 0; // the next ones count from 1 again
    body.innerHTML = '<div data-atx-q>' + queue() + '</div><div data-atx-hist>' + history() + '</div>';
    drawn(body);
    wireMedia(body);
    wireSwipe(body);
    tellSeen();
  }
  // what is drawn now: each card's version; the card on screen since when (a new one, or a new version: from now)
  function drawn(root) {
    root.querySelectorAll('[data-atx-fp]').forEach((el) => { const id = el.dataset.atxC || el.dataset.atxGt; if (id) S.drawn.set(id, el.dataset.atxFp); });
    const c = root.querySelector('[data-atx-c]');
    if (!c) { S.shown = null; return; }
    if (!S.shown || S.shown.id !== c.dataset.atxC || S.shown.fp !== c.dataset.atxFp) S.shown = { id: c.dataset.atxC, fp: c.dataset.atxFp, at: Date.now() };
  }
  // a yes or a no on the card drawn, after a moment on screen: { id, fp } as drawn, or null
  function picked(force) {
    const c = panel && panel.querySelector('[data-atx-c]');
    if (!c || !S.shown || S.shown.id !== c.dataset.atxC) return null;
    if (!force && Date.now() - S.shown.at < ARM) return null;
    return { id: c.dataset.atxC, fp: c.dataset.atxFp };
  }
  // after an answer from the server: the card on screen stays (its video keeps playing) when it is still the one to show
  function refresh() {
    const host = panel && panel.querySelector('[data-atx-q]');
    if (!host) return paint();
    const cur = current(), shown = host.querySelector('[data-atx-c]');
    if (S.view === 'grid' && waiting().length > 1) return paint();
    // another card, or the same one changed meanwhile: drawn again (marked „S-a schimbat”, a moment before it takes a decision)
    if (!shown || !cur || shown.dataset.atxC !== cur.id || shown.dataset.atxFp !== cur.fp) return paint();
    const bar = host.querySelector('[data-atx-bar]');
    if (bar) bar.outerHTML = barHtml(cur);
    const h = panel.querySelector('[data-atx-hist]');
    if (h) h.innerHTML = history();
    tellSeen();
  }

  // ------------------------------------------------------------------ one card at a time
  function queue() {
    const q = waiting(), it = current();
    const undo = S.last ? '<button type="button" class="k-btn is-ghost is-sm atx-undo" data-atx-undo-last>' + icon('undo') + 'Anulează</button>' : '';
    if (!it) {
      return '<section class="atx-done">' + (undo ? '<div class="atx-bar"><span class="k-grow"></span>' + undo + '</div>' : '') +
        '<span class="atx-done-ic">' + icon('checkCircle') + '</span><b>Nimic de aprobat</b><p>Reclamele noi apar aici. Primești o notificare pe telefon când apare una.</p></section>';
    }
    if (S.view === 'grid' && q.length > 1) return grid(q);
    const peek = q.length > 1 ? '<div class="atx-peek" aria-hidden="true"></div>' : '';
    return '<section class="atx-q">' + barHtml(it) + '<div class="atx-stage">' + peek + card(it) + '</div>' +
      '<div class="atx-acts"><div class="atx-dock">' +
      '<span class="atx-act"><button type="button" class="atx-b is-no" data-atx-no aria-label="Respinge (săgeata stânga)">' + icon('x') + '</button><small>Respinge</small></span>' +
      '<span class="atx-act"><button type="button" class="atx-b is-ch" data-atx-ch aria-label="Cere o schimbare">' + icon('pen') + '</button><small>Schimbare</small></span>' +
      '<span class="atx-act"><button type="button" class="atx-b is-ok" data-atx-ok aria-label="Aprobă (săgeata dreapta)">' + icon('check') + '</button><small>Aprobă</small></span></div></div>' +
      '<p class="atx-keys"><kbd>←</kbd> Respinge <kbd>→</kbd> Aprobă <kbd>↓</kbd> Următoarea <kbd>Z</kbd> Anulează</p></section>';
  }
  function barHtml(it) {
    const q = waiting();
    const undo = S.last ? '<button type="button" class="k-btn is-ghost is-sm atx-undo" data-atx-undo-last>' + icon('undo') + 'Anulează</button>' : '';
    const all = q.length > 1 ? '<button type="button" class="k-btn is-ghost is-sm atx-all" data-atx-all>' + icon('checkCircle') + 'Aprobă tot (' + q.length + ')</button>' : '';
    const sw = q.length > 1 ? viewSwitch() : '';
    const skipB = q.length > 1 ? '<button type="button" class="k-btn is-ghost is-sm" data-atx-skip aria-label="Următoarea, fără decizie (săgeata jos)">Următoarea' + icon('right') + '</button>' : '';
    const total = S.seen + q.length, pos = Math.min(total, S.seen + 1 + Math.max(0, q.indexOf(it)));
    const dots = total <= 12 ? '<span class="atx-dots" aria-hidden="true">' + Array.from({ length: total }, (_, i) => '<i class="' + (i < S.seen ? 'is-done' : i === pos - 1 ? 'is-on' : '') + '"></i>').join('') + '</span>' : '';
    return '<div class="atx-bar" data-atx-bar><span class="atx-n"><b>' + pos + '</b> din ' + total + '</span>' + dots + '<span class="k-grow"></span>' + undo +
      (skipB || all ? '<span class="atx-ba">' + skipB + all + '</span>' : '') + sw + '</div>';
  }
  function viewSwitch() {
    const b = (v, ic, label) => '<button type="button" class="' + (S.view === v ? 'is-on' : '') + '" data-atx-view="' + v + '" aria-pressed="' + (S.view === v) + '" aria-label="' + label + '" title="' + label + '">' + mi(ic) + '</button>';
    return '<span class="atx-vw" role="group" aria-label="Cum arată">' + b('card', 'card', 'Una câte una') + b('grid', 'grid', 'Toate, în grilă') + '</span>';
  }
  const cover = (x) => (x.creative ? (x.creative.type === 'video' ? x.creative.poster : x.creative.src) || '' : '');
  function media(x) {
    const c = x.creative;
    if (!c) return '<div class="atx-m is-plain"><span class="atx-m-ic">' + icon(x.kind === 'changes' ? 'sliders' : 'image') + '</span>' + stamps() + '</div>';
    return '<div class="atx-m">' +
      (c.type === 'video' ? '<video data-atx-vid src="' + esc(c.src) + '"' + (c.poster ? ' poster="' + esc(c.poster) + '"' : '') + ' muted playsinline loop preload="metadata"></video>' +
        '<button type="button" class="atx-snd' + (S.sound ? ' is-on' : '') + '" data-atx-snd aria-label="Sunet">' + (S.sound ? SPK.on : SPK.off) + '</button>'
        : '<img class="atx-img" src="' + esc(c.src) + '" alt="" draggable="false">') + stamps() + '</div>';
  }
  const stamps = () => '<span class="atx-stamp is-ok" aria-hidden="true">' + icon('check') + 'Aprobă</span><span class="atx-stamp is-no" aria-hidden="true">' + icon('x') + 'Respinge</span>';
  const destOf = (x) => (!x.dest ? '' : x.dest.kind === 'site' ? 'centrul360.com' + (x.dest.path ? '/' + x.dest.path : '') : 'Formular Facebook');
  function whoSees(x) {
    const a = x.audience || {}, ages = (a.ages || []).length ? ' ' + a.ages.join('-') : '';
    return [(x.city || '') + (a.km ? ', ' + a.km + ' km' : ''), (a.women ? 'femei' : 'femei și bărbați') + ages, a.warm ? 'doar cine ne știe deja' : ''].filter(Boolean).join(' · ');
  }
  // ------------------------------------------------------------------ Google Ads: how the ad looks to a client
  // (api/_lib/gads-preview.js: read from what the job makes). Search: Google on a phone, 2-3 of the combinations Google
  // shows per ad group, under the search that brings it; Performance Max and Demand Gen: the ad in each place it shows.
  // The settings only under „Detalii”, the money in one line.
  const GKIND = { search: 'Căutare', pmax: 'Performance Max', dg: 'Demand Gen' };
  const FAV = '/brand_asset/favicon-32.png';
  // ad text, escaped; a placeholder Google would print as it is („{N}”) marked, so it is seen before „Aprobă”
  const gt = (t) => esc(t).replace(/\{[\w$~+/]+\}/g, (m) => '<mark class="gpv-bad" title="Necompletat: apare așa în reclamă">' + m + '</mark>');
  const gTitle = (x) => { const t = String(x.title || '').replace(/^Google Ads:\s*/i, ''); return t.charAt(0).toUpperCase() + t.slice(1); };
  const len = (a) => a.reduce((n, s) => n + s.length, 0);
  // up to n lines, these first then the rest in order; never one that repeats another („HIFU Gușă” next to „HIFU Gușă: 190 Lei”)
  const fold = (t) => String(t).toLowerCase();
  const pick = (list, idx, n) => {
    const out = [], order = idx.concat(list.map((_, i) => i));
    for (const i of order) {
      const v = list[i % (list.length || 1)];
      if (out.length >= n) break;
      if (v && !out.some((o) => fold(o).includes(fold(v)) || fold(v).includes(fold(o)))) out.push(v);
    }
    return out;
  };
  // a combination as Google draws it on a phone: 2-3 titles joined with „ | ” (the third only where it fits on two lines),
  // one or two descriptions (the second where it fits)
  function combo(ad, v) {
    const H = (ad.tri ? [[0, 1, 2], [3, 4, 5], [6, 7, 8]] : [[0, 1, 2], [1, 3, 4], [2, 5, 6]])[v % 3], D = [[0, 1], [1, 2], [2, 0]][v % 3];
    let hs = pick(ad.heads || [], H, 3), ds = pick(ad.descs || [], D, 2);
    if (hs.length > 2 && len(hs) + 6 > 64) hs = hs.slice(0, 2);
    if (ds.length > 1 && len(ds) > 140) ds = ds.slice(0, 1);
    return { hs, ds, url: ad.url };
  }
  function combosOf(ads) {
    const a = ads || [];
    if (!a.length) return [];
    const list = a.length > 1 ? [combo(a[0], 0), combo(a[1], 0), combo(a[0], 1)] : [combo(a[0], 0), combo(a[0], 1), combo(a[0], 2)];
    const seen = new Set();
    return list.filter((c) => { const k = c.hs.join('|') + '#' + c.ds.join('|'); if (seen.has(k)) return false; seen.add(k); return c.hs.length > 0; });
  }
  const gDots = '<svg class="gpv-kb" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';
  const gChev = '<svg class="gpv-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const site = (name, url, logo) => '<div class="gpv-site"><span class="gpv-fav"><img src="' + esc(logo || FAV) + '" alt="" draggable="false"></span><span class="gpv-sn"><b>' + esc(name || 'Centrul360') + '</b><small>' + esc(url || 'www.centrul360.com') + '</small></span>' + gDots + '</div>';
  // one search ad: „Sponsorizat”, the site, the blue title, the description, the callouts and sitelinks (where given)
  function sAd(c, ext) {
    const e = ext || {}, co = (e.callouts || []).slice(0, 4), sl = (e.sitelinks || []).slice(0, 4);
    return '<div class="gpv-s"><span class="gpv-sp">Sponsorizat</span>' + site('Centrul360', c.url) +
      '<p class="gpv-t">' + gt(c.hs.join(' | ')) + '</p><p class="gpv-d">' + gt(c.ds.join(' ')) + (co.length ? ' <span class="gpv-co">' + gt(co.join(' · ')) + '</span>' : '') + '</p>' +
      (sl.length ? '<ul class="gpv-sl">' + sl.map((s) => '<li><span><b>' + gt(s.t) + '</b>' + (s.d1 ? '<small>' + gt([s.d1, s.d2].filter(Boolean).join(' · ')) + '</small>' : '') + '</span>' + gChev + '</li>').join('') + '</ul>' : '') + '</div>';
  }
  // the search box on top of the results, with what she typed
  const gLogo = '<span class="gpv-glogo" aria-hidden="true"><i>G</i><i>o</i><i>o</i><i>g</i><i>l</i><i>e</i></span>';
  const sBox = (q) => '<div class="gpv-q">' + gLogo + '<span class="gpv-qi"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 16l4 4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg><span>' + esc(q) + '</span></span></div>';
  // a sideways row of looks (a swipe inside the card scrolls it; the card itself is decided from its picture or the buttons)
  const gRow = (slides, labels) => '<div class="gpv-row' + (slides.length > 1 ? '' : ' is-one') + '">' + slides.map((s, i) => '<div class="gpv-slide">' + (labels && labels[i] ? '<small class="gpv-pl">' + esc(labels[i]) + '</small>' : '') + s + '</div>').join('') + '</div>';
  const nVar = (n) => (n > 1 ? '<small class="gpv-n">' + n + ' variante, glisează</small>' : '');
  function sGroup(g, ext) {
    const cs = combosOf(g.ads);
    return '<section class="gpv-g"><div class="gpv-gh"><span class="gpv-who">Cineva caută</span><b>„' + esc(g.q || g.name) + '”</b>' + (g.q && g.name ? '<small>' + esc(g.name) + (g.fresh ? ' <i class="gpv-new">grup nou</i>' : '') + '</small>' : '') + nVar(cs.length) + '</div>' +
      gRow(cs.map((c, i) => sAd(c, i === 0 ? ext : null))) + '</section>';
  }
  // the groups of a city: the first ones in sight, the rest one tap away
  function sCity(c, many) {
    const SHOW = 3, gs = c.groups || [], ext = { sitelinks: c.sitelinks, callouts: c.callouts };
    const head = many ? '<h4 class="gpv-city">' + esc(c.city) + '<small>' + gs.length + (gs.length === 1 ? ' grup' : ' grupuri') + '</small></h4>' : '';
    const first = gs.slice(0, SHOW).map((g, i) => sGroup(g, i === 0 ? ext : null)).join(''), rest = gs.slice(SHOW);
    return head + first + (rest.length ? '<details class="gpv-rest"><summary>Încă ' + rest.length + (rest.length === 1 ? ' grup' : ' grupuri') + ' (' + esc(rest.map((g) => g.name).join(', ')) + ')</summary>' + rest.map((g) => sGroup(g)).join('') + '</details>' : '');
  }
  // the image ads: Discover (or a site of Google's network), YouTube, Shorts, Gmail
  const btn = '<span class="gpv-btn">Rezervă</span>';
  const img = (src, cls) => (src ? '<img class="' + cls + '" src="' + esc(src) + '" alt="" loading="lazy" decoding="async" draggable="false">' : '<span class="' + cls + ' is-none"></span>');
  function discover(p) {
    return '<div class="gpv-dc">' + img(p.land, 'gpv-im') + '<div class="gpv-dcb"><p class="gpv-dt">' + gt(p.long || p.head) + '</p><p class="gpv-dd">' + gt(p.desc) + '</p>' +
      '<div class="gpv-dcf"><span class="gpv-fav"><img src="' + esc(p.logo || FAV) + '" alt="" draggable="false"></span><span class="gpv-by"><b>' + esc(p.business) + '</b><small>Sponsorizat</small></span>' + btn + '</div></div></div>';
  }
  function youtube(p) {
    return '<div class="gpv-yt">' + img(p.land2 || p.land, 'gpv-im') + '<div class="gpv-ytb"><span class="gpv-fav"><img src="' + esc(p.logo || FAV) + '" alt="" draggable="false"></span><span class="gpv-by"><b>' + gt(p.head) + '</b><small><em>Sponsorizat</em> · ' + esc(p.business) + '</small></span>' + gDots + '</div>' +
      '<div class="gpv-ytc"><span>' + gt(p.desc) + '</span>' + btn + '</div></div>';
  }
  function shorts(p) {
    return '<div class="gpv-sh">' + img(p.portrait || p.square, 'gpv-im') + '<div class="gpv-shb"><span class="gpv-by"><span class="gpv-fav"><img src="' + esc(p.logo || FAV) + '" alt="" draggable="false"></span><b>' + esc(p.business) + '</b><small>Sponsorizat</small></span>' +
      '<p>' + gt(p.head) + '</p><span class="gpv-btn is-w">Rezervă</span></div></div>';
  }
  function gmail(p) {
    return '<div class="gpv-gm"><div class="gpv-gmr"><span class="gpv-fav is-lg"><img src="' + esc(p.logo || FAV) + '" alt="" draggable="false"></span><span class="gpv-gmt"><span><i>Sponsorizat</i><b>' + esc(p.business) + '</b></span><strong>' + gt(p.head) + '</strong><small>' + gt(p.desc) + '</small></span>' +
      '<svg class="gpv-star" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg></div>' +
      (p.square ? '<div class="gpv-gmo">' + img(p.square, 'gpv-im') + '<span><strong>' + gt(p.long || p.head) + '</strong>' + btn + '</span></div>' : '') + '</div>';
  }
  const strip = (list) => (list.length ? '<div class="gpv-pics">' + list.map((s) => '<img src="' + esc(s) + '" alt="" loading="lazy" decoding="async" draggable="false">').join('') + '</div>' : '');
  // the look of one asset group (Performance Max) or one ad (Demand Gen)
  function look(g, G, k) {
    const v = (list, i) => (list && list.length ? list[i % list.length] : '');
    return { head: v(g.heads, k + 1) || v(g.heads, 0), long: v(g.longs, k), desc: v(g.descs, k), land: v(g.land, k), land2: v(g.land, k + 1), square: v(g.square, k), portrait: v(g.portrait, k),
      logo: g.logo || G.logo, business: g.business || G.business || 'Centrul360' };
  }
  function pGroup(g, G) {
    const p = look(g, G, 0), s = combo({ heads: g.heads, descs: g.descs, url: g.url }, 0);
    const slides = [discover(p), sAd(s), youtube(look(g, G, 1)), gmail(look(g, G, 2))];
    const pics = [].concat(g.land, g.square, g.portrait);
    return '<section class="gpv-g"><div class="gpv-gh"><span class="gpv-who">Grupul</span><b>' + esc(g.name) + '</b><small>spre ' + esc(g.url) + '</small>' + nVar(slides.length) + '</div>' +
      gRow(slides, ['Discover și site-uri', 'Pe Google', 'YouTube', 'Gmail']) + (pics.length ? '<small class="gpv-pl">Toate pozele (' + pics.length + ')</small>' + strip(pics) : '') + '</section>';
  }
  function dAd(a, G) {
    const p = look(a, G, 0), slides = [discover(p)], labels = ['Discover'];
    if (a.portrait.length || a.square.length) { slides.push(shorts(look(a, G, 1))); labels.push('YouTube Shorts'); }
    slides.push(gmail(look(a, G, 2))); labels.push('Gmail');
    const pics = [].concat(a.land, a.square, a.portrait);
    return '<section class="gpv-g"><div class="gpv-gh"><span class="gpv-who">Reclama</span><b>' + esc(a.name || a.heads[0]) + '</b><small>spre ' + esc(a.url) + '</small>' + nVar(slides.length) + '</div>' +
      gRow(slides, labels) + (pics.length ? '<small class="gpv-pl">Toate pozele (' + pics.length + ')</small>' + strip(pics) : '') + '</section>';
  }
  // the top of the card (what the swipe moves): the first ad as she meets it
  function gHero(G) {
    let inner = '';
    if (G.type === 'search') {
      const c = G.cities[0], g = c && c.groups[0], cs = g ? combosOf(g.ads) : [];
      inner = '<div class="gpv-phone">' + sBox(g ? g.q || g.name : '') + (cs[0] ? sAd(cs[0], { sitelinks: c.sitelinks, callouts: c.callouts }) : '') + '</div>';
    } else if (G.type === 'pmax') inner = '<div class="gpv-phone is-feed">' + discover(look(G.groups[0], G, 0)) + '</div>';
    else inner = '<div class="gpv-phone is-feed">' + discover(look(G.ads[0], G, 0)) + '</div>';
    return '<div class="atx-m is-g">' + inner + stamps() + '</div>';
  }
  function gcard(x, redone) {
    const G = x.gprev, id = esc(x.id), fpa = ' data-atx-fp="' + esc(x.fp || '') + '"';
    const where = G.type === 'search' ? G.cities.map((c) => c.city).join(' și ') : G.city;
    let body = '';
    if (G.type === 'search') body = G.cities.map((c) => sCity(c, G.cities.length > 1)).join('');
    else if (G.type === 'pmax') body = G.groups.map((g) => pGroup(g, G)).join('');
    else body = G.ads.map((a) => dAd(a, G)).join('');
    const todo = (G.todo || []).length ? '<p class="atx-f gpv-todo">' + icon('alert') + '<span><b>Înainte de „Aprobă”</b>' + G.todo.length + ' setări de oprit în Google Ads (le vezi în Detalii)</span></p>' : '';
    const money = G.budget ? '<p class="gpv-money">Buget: ' + esc(typeof G.budget === 'number' ? G.budget + ' lei/zi' : G.budget) + (G.type === 'dg' && G.audience ? ' · ' + esc(G.audience) : '') + '</p>' : '';
    const more = '<details class="gpv-more"><summary>Detalii</summary><ul class="atx-chg">' + (x.changes || []).map((c) => '<li>' + icon('right') + '<span>' + esc(c) + '</span></li>').join('') + '</ul>' +
      (x.from ? '<dl class="atx-facts"><div><dt>Pornește</dt><dd>' + esc(when(x.from)) + '</dd></div></dl>' : '') + '</details>';
    return '<article class="atx-c is-g" data-atx-c="' + id + '"' + fpa + '>' + gHero(G) + '<div class="atx-i"><div class="atx-h"><small>' + esc(['Google', GKIND[G.type], where].filter(Boolean).join(' · ')) + '</small><h3>' + esc(gTitle(x)) + '</h3></div>' +
      redone + todo + '<div class="gpv">' + body + '</div>' + money + more + '</div></article>';
  }

  function card(x) {
    const id = esc(x.id), fpa = ' data-atx-fp="' + esc(x.fp || '') + '"';
    const redone = (S.changed.has(x.id) ? '<p class="atx-f">' + icon('refresh') + '<span><b>S-a schimbat</b>Între timp a venit o variantă nouă: asta e cea de acum.</span></p>' : '') +
      (x.redone ? '<p class="atx-f">' + icon('refresh') + '<span><b>Refăcută</b>' + (x.note ? 'Ai cerut: „' + esc(x.note) + '”' : 'După ce ai cerut o schimbare.') + '</span></p>' : '');
    const why = x.why ? '<p class="atx-why"><b>De ce</b><span>' + esc(x.why) + '</span></p>' : '';
    if (x.kind === 'changes' && x.gprev) return gcard(x, redone);
    if (x.kind === 'changes') {
      return '<article class="atx-c" data-atx-c="' + id + '"' + fpa + '>' + media(x) + '<div class="atx-i"><div class="atx-h"><small>Schimbări în cont</small><h3>' + esc(x.title) + '</h3></div>' + redone +
        '<ul class="atx-chg">' + (x.changes || []).map((c) => '<li>' + icon('right') + '<span>' + esc(c) + '</span></li>').join('') + '</ul>' +
        // a Google Ads job's pictures, whole (the account crops them per place)
        ((x.pics || []).length ? '<div class="atx-pics">' + x.pics.map((p) => '<img src="' + esc(p) + '" alt="" loading="lazy" decoding="async" draggable="false">').join('') + '</div>' : '') +
        (x.from ? '<dl class="atx-facts"><div><dt>Pornește</dt><dd>' + esc(when(x.from)) + '</dd></div></dl>' : '') + '</div></article>';
    }
    const long = x.text.length > 220 || (x.text.match(/\n/g) || []).length > 4;
    const hs = x.headlines || [];
    const ad = '<div class="atx-ad"><p class="atx-pt' + (long ? ' is-cut' : '') + '">' + esc(x.text) + '</p>' + (long ? '<button type="button" class="atx-more" data-atx-more>Tot textul</button>' : '') +
      '<div class="atx-lk"><span class="atx-lk-t"><small>' + esc(destOf(x)) + '</small><b>' + esc(hs[0] || '') + '</b>' + (x.description ? '<em>' + esc(x.description) + '</em>' : '') + '</span>' +
      (x.cta ? '<span class="atx-cta">' + esc(CTA[x.cta] || x.cta) + '</span>' : '') + '</div>' +
      (hs.length > 1 ? '<div class="atx-hs"><small>Meta încearcă și titlurile</small><ul>' + hs.slice(1).map((h) => '<li>' + esc(h) + '</li>').join('') + '</ul></div>' : '') + '</div>';
    const facts = '<dl class="atx-facts">' +
      '<div><dt>Bugetul</dt><dd>' + (x.budget ? x.budget + ' lei/zi' + (x.inCampaign > 1 ? ', pe campanie (' + x.inCampaign + ' reclame)' : '') : '-') + '</dd></div>' +
      '<div><dt>Cine o vede</dt><dd>' + esc(whoSees(x)) + '</dd></div>' +
      '<div><dt>Campania</dt><dd>' + esc(x.campaign) + '<i>' + (x.newCampaign ? 'nouă' : 'existentă: intră în ea') + '</i></dd></div>' +
      (x.from ? '<div><dt>Pornește</dt><dd>' + esc(when(x.from)) + '</dd></div>' : '') + (x.until ? '<div><dt>Se oprește</dt><dd>' + esc(when(x.until)) + '</dd></div>' : '') +
      // what his yes also does, at the end of the job
      ((x.pauseAfter || []).length ? '<div><dt>La final</dt><dd>Oprește: ' + esc(x.pauseAfter.join(', ')) + '</dd></div>' : '') +
      (x.sharePixel ? '<div><dt>Pixelul</dt><dd>Partajează pixelul site-ului cu contul de reclame</dd></div>' : '') + '</dl>';
    return '<article class="atx-c" data-atx-c="' + id + '"' + fpa + '>' + media(x) + '<div class="atx-i"><div class="atx-h"><small>' + esc([x.city, x.dest && x.dest.kind === 'site' ? 'pe site' : 'pe formular'].filter(Boolean).join(' · ')) + '</small><h3>' + esc(x.title) + '</h3></div>' +
      redone + why + ad + facts + '</div></article>';
  }

  // ------------------------------------------------------------------ the grid: every cover, several chosen at once
  function grid(q) {
    const n = S.sel.size;
    const all = '<button type="button" class="k-btn is-ghost is-sm atx-all" data-atx-all>' + icon('checkCircle') + 'Aprobă tot (' + q.length + ')</button>';
    const pick = '<button type="button" class="k-btn is-ghost is-sm" data-atx-selall>' + icon('listCheck') + (n === q.length ? 'Niciuna' : 'Alege tot') + '</button>';
    const undo = S.last ? '<button type="button" class="k-btn is-ghost is-sm atx-undo" data-atx-undo-last>' + icon('undo') + 'Anulează</button>' : '';
    const bar = '<div class="atx-bar"><span class="atx-n"><b>' + q.length + '</b> de aprobat</span><span class="k-grow"></span>' + undo + '<span class="atx-ba">' + pick + all + '</span>' + viewSwitch() + '</div>';
    const selbar = n ? '<div class="atx-selbar" role="toolbar" aria-label="Cele alese"><span class="atx-sel-n"><b>' + n + '</b> ' + (n === 1 ? 'aleasă' : 'alese') + '</span><span class="k-grow"></span>' +
      '<button type="button" class="k-btn is-sm atx-sb-no" data-atx-bulk="reject">' + icon('x') + 'Respinge</button><button type="button" class="k-btn is-sm atx-sb-ok" data-atx-bulk="approve">' + icon('check') + 'Aprobă</button>' +
      '<button type="button" class="k-icon-btn" data-atx-selx aria-label="Renunță la alegere">' + icon('x') + '</button></div>' : '';
    return '<section class="atx-q is-grid">' + bar + '<div class="atx-g" role="list">' + q.map(tile).join('') + '</div>' + selbar + '</section>';
  }
  // a Google tile: what it looks like, not a settings icon. Search: a mini result (the first pinned title, one line of text);
  // Performance Max / Demand Gen: its first picture (already ordered, the strongest first) with the first title under it
  function gTile(x) {
    const G = x.gprev;
    if (!G) return null;
    const city = x.cityShort || '', quoted = (/„([^”]+)”/.exec(x.title || '') || [])[1] || '';
    const withCity = (n) => (!city || new RegExp('\\b' + city + '$').test(n) ? n : n + ' ' + city);
    if (G.type === 'search') {
      const gs = [].concat(...(G.cities || []).map((c) => c.groups || [])), g = gs[0], a = g && g.ads && g.ads[0];
      if (!a) return null;
      const label = gs.length === 1 ? 'Căutare · ' + withCity(g.name || 'Căutări') : 'Căutare · ' + gs.length + ' grupuri' + (city ? ' ' + city : (G.cities || []).length > 1 ? ' ' + G.cities.map((c) => (/^Timi/.test(c.city) ? 'TM' : /^Arad/.test(c.city) ? 'AR' : c.city)).join(' + ') : '');
      const cap = (a.descs || [])[0] || '';
      return { label, sub: 'Google Ads · Căutare', mock: '<span class="atx-gs"><i class="atx-gs-sp">Sponsorizat</i><span class="atx-gs-site"><span class="atx-gs-fav"><img src="' + esc(FAV) + '" alt="" draggable="false"></span><b>Centrul360</b></span>' +
        '<span class="atx-gs-t">' + gt((a.heads || [])[0] || '') + '</span><span class="atx-gs-d">' + gt(cap) + '</span></span>' };
    }
    const grp = G.type === 'pmax' ? (G.groups || [])[0] : (G.ads || [])[0];
    if (!grp) return null;
    const pic = (grp.portrait || [])[0] || (grp.square || [])[0] || (grp.land || [])[0] || x.creative && x.creative.src || '';
    const head = (grp.heads || [])[0] || '';
    const name = G.type === 'pmax' ? 'Performance Max · ' + withCity(quoted || grp.name || '') : 'Demand Gen · ' + withCity(quoted && quoted.replace(/\s+(TM|AR)$/, '') || '') ;
    return { label: name.replace(/ · $/, ''), sub: 'Google Ads · ' + (G.type === 'pmax' ? 'Performance Max' : 'Demand Gen'), pic, cap: head };
  }
  function tile(x) {
    const id = esc(x.id), g = x.kind === 'changes' ? gTile(x) : null, img = g ? (g.pic || '') : cover(x), on = S.sel.has(x.id);
    const tags = (x.cityShort ? '<i>' + esc(x.cityShort) + '</i>' : '') + (x.budget ? '<i>' + x.budget + ' lei/zi</i>' : '') +
      (x.redone || S.changed.has(x.id) ? '<i class="is-re" title="' + (S.changed.has(x.id) ? 'S-a schimbat' : 'Refăcută') + '">' + icon('refresh') + '</i>' : '');
    const sub = g ? g.sub : x.kind === 'changes' ? 'Schimbări în cont' : (x.dest && x.dest.kind === 'site' ? 'Pe site' : 'Pe formular') + (x.newCampaign ? ' · campanie nouă' : '');
    return '<div class="atx-gt' + (on ? ' is-sel' : '') + '" role="listitem" data-atx-gt="' + id + '" data-atx-fp="' + esc(x.fp || '') + '"><button type="button" class="atx-gt-b" data-atx-open="' + id + '" aria-label="' + esc(x.title) + '"><span class="atx-gt-c' + (img || g ? '' : ' is-plain') + (g && g.mock ? ' is-gsearch' : '') + (g && g.cap && img ? ' has-cap' : '') + '">' +
      (g && g.mock ? g.mock : img ? '<img src="' + esc(img) + '" alt="" loading="lazy" decoding="async" draggable="false">' : '<span class="atx-gt-ph">' + icon(x.kind === 'changes' ? 'sliders' : 'image') + '</span>') +
      (g && g.cap && img ? '<span class="atx-gt-cap">' + gt(g.cap) + '</span>' : '') +
      (tags ? '<span class="atx-gt-tags">' + tags + '</span>' : '') + (x.creative && x.creative.type === 'video' ? '<span class="atx-gt-v">' + mi('play') + '</span>' : '') + '</span>' +
      '<span class="atx-gt-i"><b>' + esc(g ? g.label : x.title) + '</b><small>' + esc(sub) + '</small></span></button>' +
      '<button type="button" class="atx-gt-s' + (on ? ' is-on' : '') + '" data-atx-sel="' + id + '" aria-pressed="' + on + '" aria-label="' + (on ? 'Scoate din alese' : 'Alege') + '">' + icon('check') + '</button></div>';
  }

  // ------------------------------------------------------------------ what he decided
  const TAG = {
    made: ['is-good', 'check', 'Pe Meta'], publishing: ['is-info', 'refresh', 'Se publică'], scheduled: ['is-info', 'calendar', 'Programată'], error: ['is-bad', 'alert', 'Nepublicată'],
    rejected: ['', 'x', 'Respinsă'], change: ['is-warn', 'pen', 'Se reface'], gone: ['', 'x', 'Scoasă'],
  };
  function history() {
    const list = decided().slice(0, 12);
    if (!list.length) return '';
    return '<section class="atx-hist"><h3>Decise</h3><div class="atx-rows">' + list.map(row).join('') + '</div></section>';
  }
  function row(x) {
    const st = x.state === 'made' && x.kind === 'changes' ? ['is-good', 'check', 'Făcută'] : TAG[x.state] || TAG.gone, mine = S.local.has(x.id);
    // a mark of what it is, not the picture (a creative decoded whole for a 44 px square, twenty times, weighs on a phone)
    const kind = x.kind === 'changes' ? 'sliders' : x.creative && x.creative.type === 'video' ? 'video' : 'image';
    // (a card whose job is done never comes back: no „Înapoi” for it)
    const back = !mine && !x.closed && (x.state === 'rejected' || x.state === 'change') && x.kind !== 'gone';
    const err = x.state === 'error' ? '<em class="is-bad">' + esc(x.error || '') + (x.final ? '' : ' Mai încerc.') + '</em>' : x.state === 'publishing' ? '<em>Intră pe Meta în circa 5 minute.</em>' : '';
    return '<div class="atx-row' + (mine ? ' is-mine' : '') + '" data-atx-row="' + esc(x.id) + '"><span class="atx-th">' + icon(kind) + '</span>' +
      '<span class="atx-main"><b>' + esc(x.title) + '</b><small>' + esc([x.cityShort, when(x.decidedAt), x.byName, x.state === 'scheduled' ? 'pornește ' + when(x.from) : ''].filter(Boolean).join(' · ')) + '</small>' + (x.note ? '<em>„' + esc(x.note) + '”</em>' : '') + err + '</span>' +
      '<span class="atx-rt"><span class="k-tag ' + st[0] + '">' + icon(st[1]) + st[2] + '</span>' + (back ? '<button type="button" class="k-btn is-ghost is-sm atx-back" data-atx-back="' + esc(x.id) + '" title="Înapoi în Transit">' + icon('undo') + '<span>Înapoi</span></button>' : '') + '</span></div>';
  }

  // ------------------------------------------------------------------ deciding
  // each decision goes at once and is only written down there (closing the app a second later loses nothing); the
  // 5-minute clock makes what he approved. picks: [{ id, fp }], each card's version as it was drawn
  const send = (body) => K.api('/api/ads-transit', body, { timeout: 30000 });
  async function decide(picks, what, note) {
    const fps = new Map(picks.map((p) => [p.id, p.fp]));
    const list = waiting().filter((x) => fps.has(x.id));
    if (!list.length) return;
    const at = new Date().toISOString();
    list.forEach((x) => S.local.set(x.id, { what, note: note || '', at, item: x }));
    S.seen += list.length; S.focus = ''; S.sel.clear(); S.last = null;
    if (what === 'reject') K.ui().toast(list.length === 1 ? 'Respinsă. Nu pleacă pe Meta.' : pl(list.length, 'respinsă', 'respinse') + '.', 'info');
    if (what === 'change') K.ui().toast('Trimisă la refăcut. Revine aici.', 'success');
    paint(); badge();
    try {
      const r = await send(Object.assign({ action: what, items: list.map((x) => ({ id: x.id, fp: fps.get(x.id) || '' })) }, note ? { note } : {}));
      list.forEach((x) => { S.local.delete(x.id); S.changed.delete(x.id); });
      took(r);
      // „Anulează” once the server has it (an undo can never overtake the decision it undoes)
      const kept = list.map((x) => x.id).filter((id) => (r.done || []).includes(id));
      if (what !== 'approve' && kept.length) S.last = { ids: kept, what };
      if (r.stale && r.stale.length) { S.seen = Math.max(0, S.seen - r.stale.length); K.ui().toast(r.stale.length === 1 ? 'Reclama s-a schimbat între timp: uite varianta nouă.' : 'Unele s-au schimbat între timp: uite variantele noi.', 'info'); }
      if (what === 'approve') told(list, r);
      refresh(); badge(); poll();
    } catch (err) {
      list.forEach((x) => S.local.delete(x.id));
      S.seen = Math.max(0, S.seen - list.length);
      K.ui().toast(K.errText(err, 'Nu am putut salva. Încearcă din nou.'), 'error');
      load(true);
    }
  }
  // after a yes: what the server approved now (r.done), counted; when it goes on Meta (one line)
  function told(list, r) {
    const done = new Set(r.done || []), by = new Map((r.decided || []).map((x) => [x.id, x])), mine = [...done].map((id) => by.get(id)).filter(Boolean);
    if (!mine.length) { if (!(r.stale || []).length) K.ui().toast(list.length === 1 ? 'Era deja decisă.' : 'Erau deja decise.', 'info'); return; }
    const n = mine.length, bad = mine.find((x) => x.state === 'error'), later = mine.find((x) => x.state === 'scheduled'), now = mine.some((x) => x.state === 'publishing');
    const head = n === 1 ? 'Aprobată.' : pl(n, 'reclamă aprobată', 'reclame aprobate') + '.';
    if (bad) K.ui().toast('Nu a plecat pe Meta: ' + (bad.error || 'încerc din nou'), 'error');
    else if (later && !now) K.ui().toast(head + ' Pornește ' + when(later.from) + '.', 'success');
    else if (now) K.ui().toast(head + ' Intră pe Meta în circa 5 minute.', 'success');
    else K.ui().toast(head + (n === 1 ? ' E pe Meta.' : ' Sunt pe Meta.'), 'success');
  }
  // the card flies to its side, then the next one comes forward
  function fly(id, side) {
    const c = panel && panel.querySelector('[data-atx-c="' + id + '"]');
    if (!c || reduced()) return Promise.resolve();
    c.classList.add(side === 'ok' ? 'is-out-ok' : 'is-out-no');
    c.style.transform = '';
    return new Promise((ok) => setTimeout(ok, 240));
  }
  // a yes or a no: on the card drawn, as drawn, once it has been on screen a moment
  async function act(what, btn) {
    if (S.flying) return;
    const p = picked(what === 'change'), x = p && waiting().find((y) => y.id === p.id);
    if (!x) return;
    if (what === 'change') return askChange(x, p, btn);
    S.flying = true;
    try { await fly(x.id, what === 'approve' ? 'ok' : 'no'); } finally { S.flying = false; }
    decide([p], what);
  }
  function askChange(x, p, btn) {
    const dr = K.drawer({
      title: 'Ce schimbăm?', subtitle: esc(x.title + (x.city ? ', ' + x.city : '')), icon: 'pen', width: 480, from: btn || undefined,
      body: '<div class="atx-rq"><p>Reclama nu pleacă așa. Varianta nouă apare aici, ca „Refăcută”.</p><label class="k-field"><span>Ce ai vrea altfel</span><textarea data-atx-note rows="4" maxlength="1000" placeholder="Ex.: altă poză, prețul mai mare în titlu"></textarea></label></div>',
      footer: '<button type="button" class="k-btn is-ghost" data-atx-cancel>Renunță</button><span class="k-grow"></span><button type="button" class="k-btn is-primary" data-atx-send>' + icon('check') + 'Trimite</button>',
      onMount(el) {
        el.querySelector('[data-atx-cancel]').addEventListener('click', () => dr.close());
        el.querySelector('[data-atx-send]').addEventListener('click', async () => {
          const t = el.querySelector('[data-atx-note]'), note = t.value.trim();
          if (note.length < 2) { K.ui().toast('Scrie pe scurt ce schimbăm.', 'error'); t.focus(); return; }
          dr.close();
          await fly(x.id, 'no');
          decide([p], 'change', note);
        });
      },
    });
  }
  // the versions as drawn now (a cover in the grid, the card), taken before the question: a change meanwhile comes back
  const drawnPicks = (list) => list.map((x) => ({ id: x.id, fp: S.drawn.get(x.id) || x.fp }));
  async function approveAll() {
    const q = waiting();
    if (!q.length) return;
    const picks = drawnPicks(q);
    const ok = await K.ui().confirm({ title: q.length === 1 ? 'Aprobi reclama?' : 'Aprobi toate cele ' + q.length + '?', message: 'Intră pe Meta în circa 5 minute, fiecare cu bugetul ei.', confirmText: 'Aprobă tot' });
    if (ok) decide(picks, 'approve');
  }
  async function bulk(what) {
    const list = waiting().filter((x) => S.sel.has(x.id));
    if (!list.length) return;
    const n = list.length, picks = drawnPicks(list);
    const ok = what === 'approve'
      ? await K.ui().confirm({ title: n === 1 ? 'Aprobi reclama aleasă?' : 'Aprobi cele ' + n + ' alese?', message: 'Intră pe Meta în circa 5 minute, fiecare cu bugetul ei.', confirmText: 'Aprobă' })
      : await K.ui().confirm({ title: n === 1 ? 'Respingi reclama aleasă?' : 'Respingi cele ' + n + ' alese?', message: 'Nu pleacă pe Meta.', confirmText: 'Respinge', danger: true });
    if (ok) decide(picks, what);
  }
  async function undo(ids) {
    try {
      took(await send({ action: 'undo', items: ids.map((id) => ({ id })) }));
      if (S.last && ids.some((id) => S.last.ids.includes(id))) S.last = null;
      S.seen = Math.max(0, S.seen - ids.length); S.focus = ids[0]; S.view = waiting().length > 1 ? S.view : 'card';
      K.ui().toast('E din nou de aprobat.', 'success');
      paint(); badge();
    } catch (err) {
      // its job is done meanwhile: nothing of it comes back
      if (err && err.code === 'job_done') { S.last = null; K.ui().toast('Nu mai revine în Transit: s-a încheiat.', 'info'); load(true); return; }
      K.ui().toast(K.errText(err, 'Nu am putut anula.'), 'error');
    }
  }
  // what he approved goes on Meta at the next 5-minute clock: asked again every 15 seconds, for about 10 minutes
  function poll() {
    clearTimeout(S.pollT);
    const busy = ((S.d && S.d.decided) || []).some((x) => x.state === 'publishing');
    if (!busy) { S.polls = 0; return; }
    if (S.polls++ > 40) return;
    S.pollT = setTimeout(async () => {
      if (document.hidden || !K.isActive('transit')) return poll();
      const was = new Map(((S.d && S.d.decided) || []).map((x) => [x.id, x.state]));
      try { took(await K.api('/api/ads-transit')); } catch (e) { return poll(); }
      const now = (S.d.decided || []).filter((x) => was.get(x.id) === 'publishing' && x.state !== 'publishing');
      if (now.length) {
        const bad = now.find((x) => x.state === 'error'), on = now.filter((x) => x.state === 'made');
        if (bad) K.ui().toast('Nu a plecat pe Meta: ' + (bad.error || ''), 'error');
        else if (on.length) K.ui().toast(on.length === 1 ? 'E pe Meta: ' + on[0].title : pl(on.length, 'reclamă', 'reclame') + ' pe Meta.', 'success');
      }
      refresh(); badge(); poll();
    }, 15000);
  }

  // ------------------------------------------------------------------ taps
  function onClick(e) {
    const t = e.target;
    if (t.closest('[data-atx-retry]')) return load();
    const c = panel.querySelector('[data-atx-c]'), x = c && waiting().find((y) => y.id === c.dataset.atxC);
    if (t.closest('[data-atx-ok]')) return act('approve');
    if (t.closest('[data-atx-no]')) return act('reject');
    const ch = t.closest('[data-atx-ch]'); if (ch) return act('change', ch);
    if (t.closest('[data-atx-skip]')) { if (x) { S.skip = S.skip.filter((y) => y !== x.id).concat(x.id); S.focus = ''; paint(); } return; }
    if (t.closest('[data-atx-all]')) return approveAll();
    if (t.closest('[data-atx-undo-last]')) { if (S.last) undo(S.last.ids); return; }
    const bk = t.closest('[data-atx-back]'); if (bk) return undo([bk.dataset.atxBack]);
    const more = t.closest('[data-atx-more]');
    if (more) { const p = more.previousElementSibling; if (p) { p.classList.toggle('is-cut'); more.textContent = p.classList.contains('is-cut') ? 'Tot textul' : 'Mai puțin'; } return; }
    const vw = t.closest('[data-atx-view]'); if (vw) return setView(vw.dataset.atxView);
    const op = t.closest('[data-atx-open]'); if (op) return openTile(op);
    const sl = t.closest('[data-atx-sel]');
    if (sl) { const id = sl.dataset.atxSel; if (S.sel.has(id)) S.sel.delete(id); else S.sel.add(id); return repaintGrid(); }
    if (t.closest('[data-atx-selall]')) { const q = waiting(); if (S.sel.size === q.length) S.sel.clear(); else q.forEach((y) => S.sel.add(y.id)); return repaintGrid(); }
    if (t.closest('[data-atx-selx]')) { S.sel.clear(); return repaintGrid(); }
    const bl = t.closest('[data-atx-bulk]'); if (bl) return bulk(bl.dataset.atxBulk);
    // a tap on the video: sound on or off
    const sn = t.closest('[data-atx-snd], .atx-m');
    const v = sn && (sn.closest('.atx-m') || sn).querySelector('video[data-atx-vid]');
    if (v) { if (S.moved) { S.moved = false; return; } sound(v); }
  }
  function repaintGrid() {
    const host = panel.querySelector('[data-atx-q]');
    if (!host) return;
    const y = window.scrollY;
    host.innerHTML = queue();
    window.scrollTo(0, y);
  }
  // the grid ↔ the card: a cover grows into the card, the card goes back into its cover
  function setView(v) {
    v = v === 'grid' ? 'grid' : 'card';
    if (v === S.view) return;
    const m = panel.querySelector('[data-atx-c] .atx-m'), from = m ? m.getBoundingClientRect() : null, id = (current() || {}).id;
    S.view = v; saveView(v);
    paint();
    if (v === 'grid' && from && id) {
      const tc = panel.querySelector('[data-atx-open="' + id + '"] .atx-gt-c');
      if (tc) { tc.scrollIntoView({ block: 'nearest' }); morph(tc, from); }
    }
  }
  function openTile(btn) {
    const cv = btn.querySelector('.atx-gt-c'), from = cv ? cv.getBoundingClientRect() : null;
    S.focus = btn.dataset.atxOpen; S.view = 'card';
    paint();
    const c = panel.querySelector('[data-atx-c]');
    if (!c) return;
    const top = c.getBoundingClientRect().top;
    if (top < 60 || top > window.innerHeight * 0.45) window.scrollTo({ top: Math.max(0, top + window.scrollY - 76), behavior: 'auto' });
    const m = c.querySelector('.atx-m');
    if (m && from) morph(m, from);
  }
  // el is drawn where it belongs; it starts at `from` (another box's place and size) and settles (transform only)
  function morph(el, from) {
    if (reduced() || !el.animate) return;
    const to = el.getBoundingClientRect();
    if (!to.width || !to.height) return;
    const sx = from.width / to.width, sy = from.height / to.height;
    el.animate([{ transformOrigin: '0 0', transform: 'translate(' + (from.left - to.left) + 'px,' + (from.top - to.top) + 'px) scale(' + sx + ',' + sy + ')' }, { transformOrigin: '0 0', transform: 'none' }],
      { duration: 380, easing: 'cubic-bezier(.32,.72,0,1)' });
  }

  // ------------------------------------------------------------------ the video: plays muted while on screen, a tap for sound
  let io = null;
  function wireMedia(root) {
    const vids = root.querySelectorAll('video[data-atx-vid]');
    if (!vids.length) return;
    if (!('IntersectionObserver' in window)) { if (!reduced()) vids.forEach((v) => v.play().catch(() => {})); return; }
    if (!io) io = new IntersectionObserver((list) => list.forEach((x) => {
      const v = x.target;
      if (x.isIntersecting && x.intersectionRatio >= 0.5) { if (reduced()) return; if (S.sound) v.muted = false; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); }
      else if (!v.paused) v.pause();
    }), { threshold: [0, 0.5] });
    vids.forEach((v) => io.observe(v));
  }
  // before a repaint: the videos stop and let go of their decoder now (not whenever the page is collected)
  function stopMedia() {
    if (io) io.disconnect();
    if (panel) panel.querySelectorAll('video[data-atx-vid]').forEach((v) => { try { v.pause(); v.removeAttribute('src'); v.load(); } catch (e) { /* gone */ } });
  }
  function sound(v) {
    const on = v.muted;
    v.muted = !on; S.sound = on;
    const b = v.parentElement.querySelector('[data-atx-snd]');
    if (b) { b.innerHTML = on ? SPK.on : SPK.off; b.classList.toggle('is-on', on); }
    if (v.paused) v.play().catch(() => {});
  }

  // ------------------------------------------------------------------ the swipe: the card follows the finger
  function wireSwipe(root) {
    const card = root.querySelector('[data-atx-c]');
    if (!card) return;
    let x0 = 0, y0 = 0, dx = 0, on = false, locked = '', t0 = 0, pid = null;
    const set = (v) => { card.style.transform = v ? 'translateX(' + v + 'px) rotate(' + (v / 22).toFixed(2) + 'deg)' : ''; card.style.setProperty('--ok', Math.max(0, Math.min(1, v / 110)).toFixed(2)); card.style.setProperty('--no', Math.max(0, Math.min(1, -v / 110)).toFixed(2)); };
    card.addEventListener('pointerdown', (e) => {
      if (e.button || e.target.closest('button, a, textarea, input, .atx-i')) return;
      on = true; locked = ''; x0 = e.clientX; y0 = e.clientY; dx = 0; t0 = Date.now(); pid = e.pointerId; S.moved = false;
    });
    card.addEventListener('pointermove', (e) => {
      if (!on || e.pointerId !== pid) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (!locked) { if (Math.abs(mx) < 8 && Math.abs(my) < 8) return; locked = Math.abs(mx) > Math.abs(my) ? 'x' : 'y'; if (locked === 'x') { card.setPointerCapture(pid); card.classList.add('is-drag'); } }
      if (locked !== 'x') return;
      e.preventDefault(); dx = mx; S.moved = true; set(dx);
    });
    const end = () => {
      if (!on) return;
      on = false;
      card.classList.remove('is-drag');
      if (locked !== 'x') return;
      const fast = Math.abs(dx) / Math.max(1, Date.now() - t0) > 0.6 && Math.abs(dx) > 50;
      // the card drawn, as drawn, once it has been on screen a moment
      const p = picked(), x = p && p.id === card.dataset.atxC ? waiting().find((y) => y.id === p.id) : null;
      const go = (what, cls) => { S.flying = true; card.classList.add(cls); card.style.transform = ''; setTimeout(() => { S.flying = false; decide([p], what); }, reduced() ? 0 : 240); };
      if (x && !S.flying && (dx > 110 || (fast && dx > 0))) return go('approve', 'is-out-ok');
      if (x && !S.flying && (dx < -110 || (fast && dx < 0))) return go('reject', 'is-out-no');
      set(0);
      setTimeout(() => { S.moved = false; }, 0);
    };
    card.addEventListener('pointerup', end);
    card.addEventListener('pointercancel', end);
  }
  // ← → ↓ and Z on a keyboard, only while this page is on screen and nothing else is open
  document.addEventListener('keydown', (e) => {
    if (!panel || !S.d || !K.isActive('transit') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (document.querySelector('.k-drawer-root.is-open, .c360-dialog-root, .c360-palette-root')) return;
    if (e.target && e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.repeat) return; // a key held down decides once, never the next cards unseen
    const x = S.view === 'grid' && waiting().length > 1 ? null : current();
    if (e.key === 'ArrowRight' && x) { e.preventDefault(); act('approve'); }
    else if (e.key === 'ArrowLeft' && x) { e.preventDefault(); act('reject'); }
    else if (e.key === 'ArrowDown' && x && waiting().length > 1) { e.preventDefault(); S.skip = S.skip.filter((y) => y !== x.id).concat(x.id); S.focus = ''; paint(); }
    else if ((e.key === 'z' || e.key === 'Z') && S.last) { e.preventDefault(); undo(S.last.ids); }
  });

  // ------------------------------------------------------------------ the number on the menu
  // fresh with the portal's data (a save anywhere, a proposal that came) and every 2 minutes; his page asks the whole list
  async function countNow() {
    if (!isAdmin() || Date.now() - S.countAt < 15000) return;
    S.countAt = Date.now();
    if (K.isActive('transit')) { if (!S.local.size && !document.hidden) load(true); return; }
    try { const r = await K.api('/api/ads-transit?count=1'); K.badge('transit', Math.max(0, (r.count || 0) - S.local.size), 'hot'); } catch (e) { /* the number only */ }
  }
  K.on('data', () => { countNow(); });
  setInterval(() => { if (!document.hidden) { S.countAt = 0; countNow(); } }, 120000);

  K.section('transit', { mount, show() { S.countAt = Date.now(); load(!!S.d); } });
})();
