// The carts on the site, live (the owner, 4.12: „la Site să am și coșurile active și când sunt live; să-mi scrie și coșul activ și
// checkout-ul”). Same privacy as the visit counter (api/site-pulse.js): no cookie, nothing that names her in what the page sends;
// one visitor = the counter's daily fingerprint (sid).
//
// What the page sends (site-pulse.js C360P.cart, from v2/shop.js), only when the cart or the step changes:
//   ln  the cart's lines [[product id, zone, sessions]] (at most 14)   v   its total in lei, as the cart shows it
//   st  the step: '' (the sheet closed: her page says it), 'c' the cart open, 'w' the clinic and the hour, 'y' the payment,
//       'd' paid                                                       ci  her clinic          w   [day, hour] she picked
//   o   the order the payment page made (C360-…, opaque; the admin links it to the order and its contact, never the page)
//   ad  the ad's id (c360_ad), ck the click's kind (f: fbclid, g: gclid / gbraid / wbraid, t: ttclid)
//   tp  she pressed „Plătesc” (to myPOS) on the payment sheet
// Kept a day per document, 48 hours read back:
//   data/site/carts-<YYYY-MM-DD>.json { v: 1, s: { <sid>: { a, t, p, st, sa, top, ln, v, ci, w, o, pd, pl, pv, d, src, ad, ck, camp, geo, hx } } }
//     a first seen · t last change · p her page · st the step now · sa since when · top the furthest step · pd paid at
//     pl, pv what she paid for and its total (the page empties the cart once paid) · hx the steps with their time (the last 10)
// An empty cart with no step is never written for someone not there yet (a page view without a cart costs nothing here).
//
// The admin's view (api/site-pulse.js ?view=carts, decorate for ?view=stats): who is on the site now with her step and her cart,
// every cart of the last N hours (live first), the abandoned ones and the paid ones, and the numbers on top.

const { readJSON, readJSONTagged, writeJSON, writeJSONIf } = require('./store');

const MAX_SIDS = 3000;
const RANK = { b: 0, p: 1, c: 2, w: 3, y: 4, d: 5 };
const STEP_OK = /^[cwyd]?$/;
const ID_OK = /^[a-z0-9][a-z0-9-]{0,59}$/;
const ORDER_OK = /^C360-[a-z0-9]{6,30}$/;
const roDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
const keyOf = (day) => 'data/site/carts-' + day + '.json';
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
// a product page: a treatment, a package, the card, the laser
const PRODUCT = /^\/(v2\/)?(tratament-|pachet-|card-sarbatori|epilare-laser)/;
const stageOfPath = (p) => (PRODUCT.test(String(p || '')) ? 'p' : 'b');

// what the page sent, made safe
function cleanCart(b) {
  const ln = (Array.isArray(b.ln) ? b.ln : []).slice(0, 14).map((x) => {
    const a = Array.isArray(x) ? x : [];
    const id = String(a[0] || '').toLowerCase();
    if (!ID_OK.test(id)) return null;
    return [id, clip(a[1], 40).replace(/[<>]/g, ''), Math.max(1, Math.min(10, Math.floor(Number(a[2]) || 1)))];
  }).filter(Boolean);
  const st = STEP_OK.test(String(b.st || '')) ? String(b.st || '') : '';
  const ci = b.ci === 'Arad' || b.ci === 'Timișoara' ? b.ci : '';
  const w = Array.isArray(b.w) && /^\d{4}-\d{2}-\d{2}$/.test(String(b.w[0])) && /^\d{1,2}:\d{2}$/.test(String(b.w[1])) ? [String(b.w[0]), String(b.w[1])] : null;
  const o = ORDER_OK.test(String(b.o || '')) ? String(b.o) : '';
  const v = Math.max(0, Math.min(200000, Math.round(Number(b.v) || 0)));
  const ad = /^\d{5,25}$/.test(String(b.ad || '')) ? String(b.ad) : '';
  const ck = /^[fgt]$/.test(String(b.ck || '')) ? String(b.ck) : '';
  return { ln, st, ci, w, o, v, ad, ck, tp: b.tp ? 1 : 0 };
}

// one change of one visitor's cart or step. meta: { path, dev, geo, src, camp }. Never throws.
async function record(sid, body, meta, now) {
  try {
    if (!sid) return;
    const m = meta || {}, c = cleanCart(body || {});
    const at = now || Date.now();
    const key = keyOf(roDay(at));
    for (let i = 0; i < 4; i++) {
      const { data, etag } = await readJSONTagged(key, null);
      const d = data && data.s ? data : { v: 1, s: {} };
      let e = d.s[sid];
      if (!e) {
        if (!c.ln.length && !c.st && !c.o) return; // nothing in the cart, nowhere in the checkout: nothing to keep
        if (Object.keys(d.s).length >= MAX_SIDS) return;
        e = d.s[sid] = { a: at, top: 'b', hx: [] };
      }
      const step = c.st || stageOfPath(m.path);
      if (e.st !== step) { e.st = step; e.sa = at; e.hx = (e.hx || []).concat([[step, at]]).slice(-10); }
      if (RANK[step] > RANK[e.top || 'b']) e.top = step;
      if (step === 'd' && !e.pd) e.pd = at;
      // paid: the cart empties itself on the page; what she paid for stays (pl, its total pv)
      if (step === 'd' && !c.ln.length && e.ln && e.ln.length) { e.pl = e.ln; e.pv = e.v; }
      e.t = at; e.p = clip(m.path, 120); e.ln = c.ln; e.v = c.v;
      if (c.ci) e.ci = c.ci;
      if (c.w) e.w = c.w; else if (step !== 'y' && step !== 'd') delete e.w;
      if (c.o) e.o = c.o;
      // „Plătesc” pressed: on her way to myPOS (kept while she is at the payment)
      if (c.tp && step === 'y') { if (!e.tp) e.tp = at; } else if (step !== 'y') delete e.tp;
      if (m.dev === 'm' || m.dev === 'd') e.d = m.dev;
      if (!e.src && m.src) e.src = clip(m.src, 40);
      if (!e.camp && m.camp) e.camp = clip(m.camp, 40);
      if (c.ad && !e.ad) e.ad = c.ad;
      if (c.ck && !e.ck) e.ck = c.ck;
      if (m.geo && !e.geo) e.geo = [m.geo[0] || '', m.geo[1] || ''];
      const ok = etag ? await writeJSONIf(key, d, etag, { quiet: true }) : (await writeJSON(key, d, { quiet: true }), true);
      if (ok) return;
    }
  } catch (e) { console.error('site-carts:', e.message); }
}

// ------------------------------------------------------------------ where she came from, in words
const NETS = { instagram: 'Instagram', facebook: 'Facebook', tiktok: 'TikTok', youtube: 'YouTube', google: 'Google, căutare', whatsapp: 'WhatsApp', direct: 'Direct', altele: 'Alt site', bio: 'Bio', story: 'Story', dm: 'Mesaj' };
const PAID = /^(paid|cpc|ppc|ads?|paid_?social|paidsocial|reclama|sponsored)$/;
function channel(src, ad, ck, camp) {
  const s = String(src || '').toLowerCase();
  const [net, med] = s.split(':');
  const name = (n) => NETS[n] || (n ? n.charAt(0).toUpperCase() + n.slice(1) : 'Direct');
  if (ad || ((net === 'facebook' || net === 'instagram' || net === 'meta' || net === 'fb' || net === 'ig') && PAID.test(med || ''))) return { g: 'meta', t: 'Reclamă Meta', camp: camp || '', ad: ad || '' };
  if (ck === 'g' || (net === 'google' && PAID.test(med || ''))) return { g: 'google', t: 'Reclamă Google', camp: camp || '', ad: '' };
  if (ck === 't' && net === 'tiktok') return { g: 'organic', t: 'TikTok', camp: camp || '', ad: '' };
  if (!net || net === 'direct') return ck === 'f' ? { g: 'organic', t: 'Facebook / Instagram', camp: camp || '', ad: '' } : { g: 'direct', t: 'Direct', camp: camp || '', ad: '' };
  return { g: 'organic', t: name(net) + (med && !NETS[med] ? ' · ' + med : med ? ' · ' + NETS[med] : ''), camp: camp || '', ad: '' };
}

// ------------------------------------------------------------------ the cart, in words (the catalog's own names)
let CAT = null, CAT_AT = 0;
function catalog() {
  if (CAT && Date.now() - CAT_AT < 10 * 60e3) return CAT;
  try { CAT = new Map(require('./shop').catalog('', Date.now()).map((p) => [p.id, p])); } catch (e) { CAT = new Map(); }
  CAT_AT = Date.now();
  return CAT;
}
// [[id, zone, qty]] → [{ t: name, z: [[zone, sessions]] | null, q: sessions }], n cards, value from the catalog (when the page sent none)
function itemsOf(ln) {
  const cat = catalog(), by = new Map();
  let val = 0;
  (ln || []).forEach(([id, zone, qty]) => {
    const card = /^card-(\d{2,5})$/.exec(id);
    let t, ses = qty, z = zone || '';
    if (card) { t = 'Card de Sărbători ' + Number(card[1]).toLocaleString('ro-RO') + ' lei'; val += Number(card[1]); z = ''; }
    else {
      const p = cat.get(id);
      if (!p) { t = id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()); }
      else {
        const base = p.base && cat.get(p.base);
        t = (base && !p.bundle ? base.name : p.name).replace(/\s*·\s*\d+\s*ședințe?$/i, '');
        ses = qty * (p.pack || 1);
        if (!p.zones || !p.zones.length) z = '';
        val += (p.price || 0) * qty;
      }
    }
    const g = by.get(t) || { t, z: [], q: 0 };
    g.q += ses;
    if (z) g.z.push([z, ses]);
    by.set(t, g);
  });
  const items = [...by.values()].map((g) => (g.z.length ? { t: g.t, z: g.z, q: g.q } : { t: g.t, z: null, q: g.q }));
  return { items, n: items.length, val };
}

// ------------------------------------------------------------------ reading back
async function readDays(now, hours) {
  const days = [];
  for (let t = now - hours * 3600e3; ; t += 864e5) { const d = roDay(Math.min(t, now)); if (!days.includes(d)) days.push(d); if (t >= now) break; }
  if (!days.includes(roDay(now))) days.push(roDay(now));
  const docs = await Promise.all(days.map((d) => readJSON(keyOf(d), null).catch(() => null)));
  return days.map((d, i) => ({ day: d, s: (docs[i] && docs[i].s) || {} }));
}

// a row counted before the source was kept on it (the hour of the change): the site or the campaign it came from
const guess = (f) => { const x = String(f || '').toLowerCase(); if (!x) return 'direct'; if (/instagram/.test(x)) return 'instagram'; if (/facebook|fb\./.test(x)) return 'facebook'; if (/google\./.test(x)) return 'google'; if (/tiktok/.test(x)) return 'tiktok'; if (/whatsapp|wa\.me/.test(x)) return 'whatsapp'; return 'altele'; };

// the checkout's step still holds for someone on the site: the same page, said within the page's own life (its beats stop
// after 30 minutes; another page, or the same one opened again, sends her step again when her cart is not empty)
const sheetOn = (e, v) => !!(e && /[cwyd]/.test(e.st || '') && e.p === v.path && e.t >= v.at - 35 * 60e3);

// the live rows (api/site-pulse.js liveNow: { sid, path, dev, from, at, geo, src }) with her step and her cart (today's document)
function decorate(live, today) {
  const s = (today && today.s) || {};
  return live.map((v) => {
    const e = s[v.sid];
    const ch = channel(v.src ? v.src[0] : guess(v.from), (e && e.ad) || (v.src && v.src[1]), (e && e.ck) || (v.src && v.src[2]), (e && e.camp) || (v.src && v.src[3]));
    const out = { id: String(v.sid || '').slice(0, 10), path: v.path, dev: v.dev, from: v.from, at: v.at, geo: v.geo, ch };
    // her step: the checkout's while she is on the page it was said on (the sheet open), else her page's
    const fresh = sheetOn(e, v);
    out.st = fresh ? e.st : stageOfPath(v.path);
    out.sa = fresh ? e.sa : null;
    if (e && e.ln && e.ln.length) { const it = itemsOf(e.ln); out.n = it.n; out.v = e.v || it.val; out.items = it.items; }
    if (e) { out.top = e.top || 'b'; if (e.ci) out.city = e.ci; if (e.w && /[wy]/.test(out.st)) out.slot = e.w; if (e.hx && e.hx.length) out.hx = e.hx; }
    return out;
  });
}

// the orders of today and yesterday (api/_lib/pay-orders.js, the owner's own out), once every 45 s at most per instance
let ORD = null, ORD_AT = 0;
async function orders(now) {
  if (ORD && now - ORD_AT < 45e3) return ORD;
  try {
    const O = require('./pay-orders');
    const r = await O.list({ since: roDay(now - 864e5), until: roDay(now) });
    ORD = { rows: r.rows || [], at: now };
  } catch (e) { ORD = ORD || { rows: [], at: now }; }
  ORD_AT = now;
  return ORD;
}

// GET ?view=carts&hours=N: everything the live block shows. live: liveNow's rows (with sid).
async function view(now, live, hours) {
  const h = Math.max(1, Math.min(48, Math.round(Number(hours) || 24)));
  const [days, ord] = await Promise.all([readDays(now, h), orders(now)]);
  const today = days.find((x) => x.day === roDay(now)) || { s: {} };
  const byOrder = new Map(ord.rows.map((r) => [r.id, r]));
  const liveBy = new Map(live.map((v) => [v.sid, v]));
  const since = now - h * 3600e3;
  const carts = [];
  days.forEach(({ day, s }) => Object.keys(s).forEach((sid) => {
    const e = s[sid];
    if (!e || e.t < since) return;
    const o = e.o ? byOrder.get(e.o) : null;
    const it = itemsOf(e.ln && e.ln.length ? e.ln : e.pl);
    if (!it.n && !o && !e.pd && RANK[e.top || 'b'] < RANK.y) return; // emptied before the checkout: not a cart any more
    const lv = day === today.day ? liveBy.get(sid) : null;
    const paid = !!e.pd || !!(o && (o.state === 'paid' || o.state === 'partial'));
    const top = paid ? 'd' : e.top || 'b';
    const step = lv ? (sheetOn(e, lv) ? e.st : stageOfPath(lv.path)) : e.st;
    // what happened: paid, live now, on myPOS now (she pressed „Plătesc” a moment ago and the site's page went quiet: she pays in
    // myPOS's page), or she left (at the payment, at the hour, with the cart)
    const mypos = !paid && !lv && e.st === 'y' && e.tp && now - e.t < 20 * 60e3;
    const state = paid ? 'paid' : lv ? 'live' : mypos ? 'mypos' : top === 'y' ? 'left-pay' : top === 'w' ? 'left-hour' : 'left-cart';
    const ch = channel(e.src, e.ad, e.ck, e.camp);
    const row = {
      id: day.slice(5) + '-' + sid.slice(0, 8), live: !!lv, state, st: step || 'b', sa: lv && step === e.st ? e.sa : null, top,
      first: e.a, last: Math.max(e.t, lv ? lv.at : 0), path: lv ? lv.path : e.p, dev: e.d || (lv && lv.dev) || '', geo: (lv && lv.geo) || e.geo || null,
      atPay: !paid && ((!!lv && step === 'y') || mypos), tp: !!e.tp,
      city: e.ci || '', slot: e.w || null, items: it.items, n: it.n, value: (e.ln && e.ln.length ? e.v : e.pv) || it.val || (o && o.amount) || 0, ch, hx: e.hx || [],
    };
    if (o) row.order = { id: o.id, state: o.state, stateLabel: o.stateLabel, amount: o.amount, title: o.title || '', name: o.name || '', phone: o.phone || '', city: o.city || '', lead: o.lead || '' };
    else if (e.o) row.order = { id: e.o };
    carts.push(row);
  }));
  // live first, then the furthest in the checkout, then the newest
  carts.sort((a, b) => (b.live - a.live) || (a.live && b.live ? RANK[b.st] - RANK[a.st] : 0) || b.last - a.last);
  const open = carts.filter((c) => c.state !== 'paid' && c.n);
  const day0 = roDay(now);
  // the site's own checkouts (a payment link made by the desk is not one)
  const site = ord.rows.filter((r) => r.kind !== 'custom');
  const started = site.filter((r) => roDay(Date.parse(r.at)) === day0);
  const paidToday = site.filter((r) => (r.state === 'paid' || r.state === 'partial') && r.paidAt && roDay(Date.parse(r.paidAt)) === day0);
  const liveRows = decorate(live, today);
  return {
    now: new Date(now).toISOString(), hours: h,
    live: liveRows,
    carts: carts.slice(0, 120),
    kpi: {
      live: live.length, liveCarts: liveRows.filter((v) => v.n).length,
      carts: open.length, cartsLive: open.filter((c) => c.live).length, value: open.reduce((s, c) => s + (c.value || 0), 0),
      left: carts.filter((c) => c.state === 'left-pay').length,
      atPay: carts.filter((c) => c.atPay).length, mypos: carts.filter((c) => c.atPay && c.tp).length,
      started: started.length, startedLei: Math.round(started.reduce((s, r) => s + (Number(r.amount) || 0), 0)),
      paid: paidToday.length, paidLei: Math.round(paidToday.reduce((s, r) => s + (Number(r.amount) || 0), 0)),
    },
  };
}

// ------------------------------------------------------------------ per ad (4.12, Admin → Reclame: our own numbers)
// The carts and the checkouts of the days { since, until } (Bucharest days, from the first day carts were kept), per Meta ad
// (the ad's id she landed with, c360_ad) and per Google Ads campaign (a Google click, its utm_campaign: ad-landings gKey).
// One visitor once a day: a cart = she put something in it (or went further), a checkout = she reached the payment (the
// payment sheet, or the payment page made her order). Each checkout with its key, so the orders can be added without twice:
// 'o:<order id>' when the page made one, else 's:<day>:<sid>'. Counts only, nothing of hers.
async function byAd(days, first) {
  const { gKey } = require('./ad-landings');
  const today = roDay(Date.now());
  const since = days && days.since > first ? days.since : first;
  const until = days && days.until < today ? days.until : today;
  const list = [];
  for (let d = since; d <= until && list.length < 400; d = roDay(Date.parse(d + 'T12:00:00Z') + 864e5)) list.push(d);
  const docs = await Promise.all(list.map((d) => readJSON(keyOf(d), null).catch(() => null)));
  const out = { ads: {}, google: {} };
  docs.forEach((doc, i) => Object.keys((doc && doc.s) || {}).forEach((sid) => {
    const e = doc.s[sid];
    if (!e) return;
    const g = !e.ad && (e.ck === 'g' || /^google:(cpc|ppc|paid|ads?)$/i.test(String(e.src || '')));
    if (!(e.ad && /^[1-9]\d{4,24}$/.test(e.ad)) && !g) return; // no ad (a test id starts with 0)
    const box = e.ad ? (out.ads[e.ad] = out.ads[e.ad] || { carts: 0, checkouts: [] }) : (out.google[gKey(e.camp).slice(2)] = out.google[gKey(e.camp).slice(2)] || { carts: 0, checkouts: [] });
    const top = RANK[e.top || 'b'] || 0;
    const had = (e.ln && e.ln.length) || (e.pl && e.pl.length);
    if (had || top >= RANK.c) box.carts++;
    if (top >= RANK.y || e.o || e.pd) box.checkouts.push(e.o ? 'o:' + e.o : 's:' + list[i] + ':' + sid);
  }));
  return out;
}

module.exports = { record, view, decorate, channel, itemsOf, cleanCart, stageOfPath, byAd, RANK, keyOf };
