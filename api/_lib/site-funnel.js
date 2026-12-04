// The site's funnel, per source (the owner, 21.11: „dacă ne bubuie un video organic sau vin de pe story, să ne asigurăm
// 100% că nu site-ul e problema conversiei”). Same privacy as the visit counter (api/site-pulse.js): no cookie, nothing
// kept on her device, nothing that names her; one visitor = the counter's daily fingerprint (sid).
//
// The steps, each counted once per visitor and day, under the source she came from (her first page of the day says it):
//   visit  a page of the site
//   cta    she tapped a main action (buy the card, reserve it, the lead filter, a booking)
//   open   a buying window opened (the card's, or the lead filter's)
//   start  she started filling it (the lead filter's first answer, the card form sent)
//   lead   she left her details (the lead filter, a card reserved in the clinic)
//   pay    she went to a secure payment page (myPOS): the card's, or the shop's
//   cart   the shop: she put a treatment in the cart
//   checkout the shop: she opened the checkout (the hour and the payment)
// The source: utm_source (+ utm_medium) when the link has them, else the app she reads in (Instagram, Facebook, TikTok
// in-app browsers), else the referrer's site, else direct. The page sends its own guess; the server keeps it clean.
//   data/site/funnel-<YYYY-MM-DD>.json { v: 1, s: { <sid>: [source, mask] }, f: { <source>: { visit, cta, ... } } }
// The paid cards come from the card's own orders (data/card-sarbatori.json, their track: utm, the app), per day and source.
//
// The card's own funnel (the owner, 21.11, Admin → Campanii → Cardul de Sărbători): the same visitor, also counted under
// a segment, phone (m) or computer (d) apart: „c:<utm_campaign>:<m|d>” (her first link of the day with utm_campaign says
// it; every step after counts under it, on any page) and „p:card:<m|d>” (only what she does on /card-sarbatori). Its
// steps (CARD), each once per visitor and day: visit, seen (the card's block came into view), buy („Plătesc online”),
// pay (sent to myPOS), res („Rezerv în clinică”), rsent (the clinic form sent). Each segment's first visits by hour too.
//   row  = [source, mask, campaign, { <segment>: mask }, device]     d.k = { <segment>: { visit, seen, ..., h: { HH: n } } }
// A personal link's token (?c=, opaque, made by api/_lib/card-blast.js tokenOf; never a phone or a name): the card's steps
// of that visitor under it too, with the time of each, so Admin → Campanii can show what that one person did:
//   d.t = { <token>: { <step>: ms } }   (at most MAX_TOKENS a day)

const { readJSON, readJSONTagged, writeJSON, writeJSONIf } = require('./store');

const STEPS = ['visit', 'cta', 'open', 'start', 'lead', 'pay', 'cart', 'checkout', 'product', 'extra', 'tap', 'paid']; // cart, checkout: the shop (v2/shop.js, 24.11): a treatment put in the cart, the checkout opened
// (4.12, Admin → Site → „Drumul până la plată”): product a treatment's page seen, extra one more thing added from the cart, tap
// „Plătesc” pressed (to myPOS), paid the payment went through. FLOW is that road, in order; each visitor's row also keeps her
// clinic (row[5]: the one she chose, else the clinic's city she reads from), and where she came from in four words (row[7]:
// meta, google, organic, direct). flow(days) adds them up per day (a finished day once, data/site/flow-<day>.json).
const BIT = STEPS.reduce((o, s, i) => (o[s] = 1 << i, o), {});
const MAX_SIDS = 8000;
const MAX_TOKENS = 3000;
const ro = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const keyOf = (day) => 'data/site/funnel-' + day + '.json';

// a source as the page sent it, made safe: a-z, 0-9, „:” between the network and the medium (instagram:story)
function cleanSource(s) {
  const x = String(s || '').toLowerCase().replace(/[^a-z0-9:._-]/g, '').slice(0, 40);
  if (!x) return 'direct';
  const [net, med] = x.split(':');
  const N = { ig: 'instagram', insta: 'instagram', instagram: 'instagram', fb: 'facebook', facebook: 'facebook', meta: 'facebook', tt: 'tiktok', tiktok: 'tiktok', yt: 'youtube', youtube: 'youtube', wa: 'whatsapp', whatsapp: 'whatsapp', google: 'google' };
  const n = N[net] || net;
  return (med ? n + ':' + med.replace(/[^a-z0-9_-]/g, '').slice(0, 16) : n) || 'direct';
}
// a card order's source, from what it kept (api/card-sarbatori.js trackOf)
function sourceOfTrack(t) {
  const x = t || {};
  if (x.utm_source) return cleanSource(x.utm_source + (x.utm_medium ? ':' + x.utm_medium : ''));
  const ua = String(x.ua || '');
  if (/Instagram/i.test(ua)) return 'instagram';
  if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'facebook';
  if (/musical_ly|TikTok|Bytedance/i.test(ua)) return 'tiktok';
  if (x.fbclid) return 'facebook';
  return 'necunoscut';
}

// the card's steps and what the page sends for them (site-pulse.js ev, v2/cs-buy.js)
const CARD = ['visit', 'seen', 'buy', 'pay', 'res', 'rsent'];
const CBIT = CARD.reduce((o, s, i) => (o[s] = 1 << i, o), {});
const CARD_EV = { visit: 'visit', 'cs-seen': 'seen', 'cs-buy': 'buy', pay: 'pay', 'cs-res': 'res', 'cs-sent': 'rsent' };
const cleanCamp = (c) => String(c || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40);
const CARD_PAGE = /^\/card-sarbatori(\.html)?\/?$/;
const FLOW = ['visit', 'product', 'cart', 'extra', 'checkout', 'pay', 'tap', 'paid'];
const PRODUCT = /^\/(v2\/)?(tratament-|pachet-|card-sarbatori|epilare-laser)/;
const cityOf = (ci, geo) => (ci === 'Arad' || ci === 'Timișoara' ? ci : /^arad$/i.test(String(geo || '')) ? 'Arad' : /^timi[sș]oara$/i.test(String(geo || '')) ? 'Timișoara' : '');
const roHour = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', hour: '2-digit', hourCycle: 'h23' }).format(d);

// one step of one visitor; a page view is the step 'visit'. meta (optional): { camp: utm_campaign, path, dev: 'm' | 'd' }.
// Never throws.
async function record(sid, source, step, now, meta) {
  try {
    const cstep = CARD_EV[step] || '';
    if (!sid || (!BIT[step] && !cstep)) return;
    const m = meta || {};
    const at = new Date(now || Date.now());
    const key = keyOf(ro(at)), hh = roHour(at);
    for (let i = 0; i < 4; i++) {
      const { data, etag } = await readJSONTagged(key, null);
      const d = data || { v: 1, s: {}, f: {} };
      let row = d.s[sid];
      if (!row) {
        if (Object.keys(d.s).length >= MAX_SIDS) return;
        row = d.s[sid] = [cleanSource(source), 0];
      }
      let changed = false;
      // her clinic and where she came from, for the road to the payment (FLOW)
      const city = cityOf(m.city, m.geo);
      if (city && (row[5] !== city) && (m.city || !row[5])) { row[5] = city; changed = true; }
      if (!row[7]) { row[7] = require('./site-carts').channel(row[0], m.ad, m.ck, '').g; changed = true; }
      // the site's funnel: a step counts once a day for her, and a step without a counted visit counts the visit too
      if (BIT[step]) {
        const src = row[0];
        const steps = step === 'visit' ? ['visit'] : ['visit', step];
        if (PRODUCT.test(String(m.path || ''))) steps.push('product');
        for (const s of steps) {
          if (row[1] & BIT[s]) continue;
          row[1] |= BIT[s];
          const f = d.f[src] = d.f[src] || {};
          f[s] = (f[s] || 0) + 1;
          changed = true;
        }
      }
      // the card's segments (the campaign she came from, the card's page), phone or computer apart
      if (cstep) {
        const camp = cleanCamp(m.camp);
        if (camp && !row[2]) { row[2] = camp; changed = true; }
        if (!row[4] && (m.dev === 'm' || m.dev === 'd')) { row[4] = m.dev; changed = true; }
        const dev = row[4] || (m.dev === 'm' ? 'm' : 'd');
        const segs = [];
        if (row[2]) segs.push('c:' + row[2] + ':' + dev);
        if (CARD_PAGE.test(String(m.path || ''))) segs.push('p:card:' + dev);
        if (segs.length) {
          const masks = row[3] = row[3] && typeof row[3] === 'object' ? row[3] : {};
          d.k = d.k || {};
          for (const g of segs) {
            for (const s of cstep === 'visit' ? ['visit'] : ['visit', cstep]) {
              if ((masks[g] || 0) & CBIT[s]) continue;
              masks[g] = (masks[g] || 0) | CBIT[s];
              const k = d.k[g] = d.k[g] || { h: {} };
              k[s] = (k[s] || 0) + 1;
              if (s === 'visit') k.h[hh] = (k.h[hh] || 0) + 1;
              changed = true;
            }
          }
        }
      }
      // her personal link: the card's steps with their time, under the token
      if (cstep && m.tok && /^[A-Za-z0-9_-]{6,24}$/.test(m.tok)) {
        d.t = d.t || {};
        if (d.t[m.tok] || Object.keys(d.t).length < MAX_TOKENS) {
          const x = d.t[m.tok] = d.t[m.tok] || {};
          for (const s of cstep === 'visit' ? ['visit'] : ['visit', cstep]) if (!x[s]) { x[s] = at.getTime(); changed = true; }
        }
      }
      if (!changed) return;
      const ok = etag ? await writeJSONIf(key, d, etag, { quiet: true }) : (await writeJSON(key, d, { quiet: true }), true);
      if (ok) return;
    }
  } catch (e) { console.error('site-funnel:', e.message); }
}

// the card's segments from a day on (Admin → Campanii): { days, segs: { <segment>: { visit, seen, ... } },
// hours: { <segment>: { 'YYYY-MM-DD HH': visits } } }, at most 31 days
async function segments(fromIso) {
  const now = Date.now();
  const from = Math.max(Date.parse(fromIso) || now, now - 30 * 864e5);
  const list = [];
  for (let t = from; ro(new Date(t)) <= ro(new Date(now)) && list.length < 32; t += 864e5) { const day = ro(new Date(t)); if (!list.includes(day)) list.push(day); }
  if (!list.includes(ro(new Date(now)))) list.push(ro(new Date(now)));
  const docs = await Promise.all(list.map((day) => readJSON(keyOf(day), null).catch(() => null)));
  const segs = {}, hours = {}, tokens = {};
  docs.forEach((doc, i) => {
    Object.entries((doc && doc.t) || {}).forEach(([tok, x]) => { const o = tokens[tok] = tokens[tok] || {}; Object.keys(x).forEach((s) => { if (!o[s] || x[s] < o[s]) o[s] = x[s]; }); });
    const k = (doc && doc.k) || {};
    Object.keys(k).forEach((g) => {
      const o = segs[g] = segs[g] || {};
      CARD.forEach((s) => { if (k[g][s]) o[s] = (o[s] || 0) + k[g][s]; });
      const h = hours[g] = hours[g] || {};
      Object.keys(k[g].h || {}).forEach((hh) => { h[list[i] + ' ' + hh] = (h[list[i] + ' ' + hh] || 0) + k[g].h[hh]; });
    });
  });
  return { days: list, steps: CARD, segs, hours, tokens };
}

// GET ?view=funnel&days=N: per day and in all, per source, the steps; plus the card orders (sent to pay / reserved / paid)
// and the site's lead-filter leads, per source
// (days: N, the last N days ending today; or the list of days itself, YYYY-MM-DD, at most 180: api/site-pulse.js rangeOf)
async function view(days) {
  let list = [];
  if (Array.isArray(days)) list = days.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d))).slice(-180); // api/site-pulse.js MAX_DAYS
  if (!list.length) {
    const n = Math.max(1, Math.min(60, Number(days) || 14));
    const now = Date.now();
    for (let i = n - 1; i >= 0; i--) list.push(ro(new Date(now - i * 864e5)));
  }
  const [docs, orders, leads] = await Promise.all([
    Promise.all(list.map((d) => readJSON(keyOf(d), null).catch(() => null))),
    readJSON('data/card-sarbatori.json', []).catch(() => []),
    readJSON('data/leads.json', []).catch(() => []),
  ]);
  const total = {};
  const add = (o, src, k, v) => { const r = o[src] = o[src] || {}; r[k] = (r[k] || 0) + (v || 1); };
  const byDay = list.map((day, i) => {
    const f = (docs[i] && docs[i].f) || {};
    const row = { day, sources: {} };
    Object.keys(f).forEach((src) => STEPS.forEach((s) => { if (f[src][s]) { add(row.sources, src, s, f[src][s]); add(total, src, s, f[src][s]); } }));
    return row;
  });
  const inDays = (iso) => { const d = iso ? ro(new Date(iso)) : ''; return list.indexOf(d); };
  (Array.isArray(orders) ? orders : []).forEach((r) => {
    const i = inDays(r && r.created);
    if (i < 0 || !r || r.status === 'draft') return;
    const src = sourceOfTrack(r.track);
    const k = r.status === 'platit' ? 'cardsPaid' : r.status === 'rezervat' ? 'cardsReserved' : r.status === 'asteptare' ? 'cardsToPay' : r.status === 'anulat' ? 'cardsCancelled' : '';
    if (!k) return;
    add(byDay[i].sources, src, k, 1);
    add(total, src, k, 1);
    if (r.status === 'platit') { add(byDay[i].sources, src, 'cardsLei', Number(r.amount) || 0); add(total, src, 'cardsLei', Number(r.amount) || 0); }
  });
  (Array.isArray(leads) ? leads : []).forEach((l) => {
    if (!l || l.source !== 'site' || !l.lf) return;
    const i = inDays(l.createdAt);
    if (i < 0) return;
    const src = cleanSource(l.siteSource || 'site');
    add(byDay[i].sources, src, 'lfLeads', 1);
    add(total, src, 'lfLeads', 1);
  });
  return { ok: true, steps: STEPS, days: byDay, total };
}

// ------------------------------------------------------------------ the road to the payment, kept per day
// The visits' steps come from the visitors' rows (this file's documents); the payments from the site's own orders (Admin →
// Comenzi și plăți, api/_lib/pay-orders.js), for every day, whatever the page measured then. A step the page did not measure yet
// is never a 0: FROM says from which day each one is measured (the owner, 4.12: „nu 0 doar pentru că nu se măsura”).
//   visit since the counter (7.11) · pay (the payment page opened) since 21.11 · cart, checkout since the shop (24.11)
//   product, extra, and the visitors' clinic and source in four words, since 4.12 (TRACK); before it, a visit's source is what
//   its page said then: a Google ad (utm cpc / gclid) and an ad link with utm paid are known, direct, WhatsApp, TikTok, a story
//   are organic or direct, but Facebook / Instagram without tags may have been an ad (Meta's links carried only c360_ad, which
//   was not kept): „unknown”, never counted as Meta, organic or direct.
//   orders  an order made by the site's checkout (the payment page made it: on her way to myPOS) · paid  paid, or paid in part
const TRACK = '2026-12-04';
const FROM = { visit: '2026-11-07', pay: '2026-11-21', cart: '2026-11-24', checkout: '2026-11-24', product: TRACK, extra: TRACK };
const VROAD = ['visit', 'product', 'cart', 'checkout', 'pay'];
const OLD = ['visit', 'cart', 'checkout', 'pay'];
// a row from before TRACK: where she came from, as far as its page said
function oldGroup(src) {
  const [net, med] = String(src || '').split(':');
  if (!net || net === 'direct') return 'direct';
  const g = require('./site-carts').channel(src, '', '', '').g;
  if (g === 'meta' || g === 'google') return g;
  if ((net === 'facebook' || net === 'instagram') && !med) return 'unknown';
  return g;
}
// one day's visits: { v: 2, g: { '<meta|google|organic|direct|unknown>|<Timișoara|Arad|>': { visit, product, cart, extra, checkout, pay } } }
// (each visitor once, as far as she got: a step she skipped counts as passed, among the steps her row measured)
function flowOfDoc(doc) {
  const g = {};
  Object.values((doc && doc.s) || {}).forEach((row) => {
    if (!Array.isArray(row)) return;
    const mask = row[1] || 0, tracked = !!row[7];
    const road = tracked ? VROAD : OLD;
    let last = -1;
    road.forEach((s, i) => { if (mask & BIT[s]) last = i; });
    if (last < 0) return;
    const k = (tracked ? row[7] : oldGroup(row[0])) + '|' + (tracked ? row[5] || '' : '');
    const o = g[k] = g[k] || {};
    road.forEach((s, i) => { if (i <= last) o[s] = (o[s] || 0) + 1; });
    if (tracked && (mask & BIT.extra)) o.extra = (o.extra || 0) + 1;
  });
  return { v: 2, g };
}
// an order's source in four words (its saved src: c360-book.js, api/_lib/booking.js sourceOf; app: the browser it was paid in,
// its trace's 'ua' code, e.g. ios-ig: read in Instagram, so not typed in by hand)
function orderGroup(src, app) {
  const s = src && typeof src === 'object' ? src : null;
  if (!s) return 'unknown';
  const t = s.tag || {}, us = String(t.source || '').toLowerCase(), um = String(t.medium || '').toLowerCase();
  if (/^\d{5,25}$/.test(String(t.ad || '')) || (/facebook|^fb$|instagram|^ig$|meta/.test(us) && /paid|cpc|ad|ppc/.test(um))) return 'meta';
  if (t.gclid || t.gbraid || t.wbraid || (/google/.test(us) && /cpc|ppc|paid|ad/.test(um))) return 'google';
  if (!s.ref && !us && !t.fbclid && !t.ttclid && !s.app && !/-(ig|fb|tt)$/.test(String(app || ''))) return 'direct';
  return 'organic';
}
// the site's orders of these days, per day: { <day>: { '<group>|<city>': { orders, paid, paidLei } } }; each person once a day
// (her phone; an order without one on its own), a desk's payment link (custom) and the owner's own orders out. 60 s in memory.
const ORD = new Map();
async function ordersOf(list) {
  if (!list.length) return {};
  const key = list[0] + '_' + list[list.length - 1];
  const hit = ORD.get(key);
  if (hit && Date.now() - hit.at < 60e3) return hit.v;
  const P = require('./pay'), O = require('./pay-orders');
  const set = new Set(list);
  const dayOf = (iso) => ro(new Date(Date.parse(iso) || 0));
  const idx = ((await readJSON(P.INDEX, [])) || []).filter((x) => x && x.id && set.has(dayOf(x.at)));
  const all = [];
  for (let i = 0; i < idx.length; i += 16) {
    const part = await Promise.all(idx.slice(i, i + 16).map((x) => P.readOrder(x.id).then((r) => r.data, () => null)));
    part.forEach((o) => { if (o && !o.test && o.kind !== 'test' && o.kind !== 'custom') all.push(o); });
  }
  const out = {}, seen = new Set(), paidSeen = new Set();
  O.withoutOwner(all).forEach((o) => {
    const day = dayOf(o.createdAt);
    if (!set.has(day)) return;
    const who = String(o.phone || '').replace(/\D/g, '').slice(-9) || o.id;
    const ua = ((o.trace || []).find((x) => x && x.step === 'ua') || {}).code;
    const k = orderGroup(o.src, ua) + '|' + (o.city === 'Arad' || o.city === 'Timișoara' ? o.city : '');
    const r = (out[day] = out[day] || {})[k] = out[day][k] || { orders: 0, paid: 0, paidLei: 0 };
    if (!seen.has(day + who)) { seen.add(day + who); r.orders++; }
    const st = O.stateOf(o, false);
    if (st === 'paid' || st === 'partial') {
      if (!paidSeen.has(day + who)) { paidSeen.add(day + who); r.paid++; }
      r.paidLei += st === 'partial' && Array.isArray(o.parts) ? o.parts.filter((x) => x.paidAt).reduce((t, x) => t + Number(x.amount || 0), 0) : Number(o.amount) || 0;
    }
  });
  Object.values(out).forEach((d) => Object.values(d).forEach((r) => { r.paidLei = Math.round(r.paidLei); }));
  ORD.set(key, { at: Date.now(), v: out });
  if (ORD.size > 30) ORD.delete(ORD.keys().next().value);
  return out;
}
// GET ?view=flow: the days asked (YYYY-MM-DD; api/site-pulse.js rangeOf), each with its visits (g) and its orders (o)
async function flow(days) {
  const list = (Array.isArray(days) ? days : []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d))).slice(-180);
  const today = ro(new Date());
  const [per, ord] = await Promise.all([Promise.all(list.map(async (day) => {
    if (day < today) { const c = await readJSON('data/site/flow-' + day + '.json', null).catch(() => null); if (c && c.v === 2 && c.g) return c; }
    const f = flowOfDoc(await readJSON(keyOf(day), null).catch(() => null));
    if (day < today) await writeJSON('data/site/flow-' + day + '.json', f, { quiet: true }).catch(() => {});
    return f;
  })), ordersOf(list).catch(() => ({}))]);
  return { ok: true, steps: FLOW, from: FROM, track: TRACK, days: list.map((day, i) => ({ day, g: per[i].g, o: ord[day] || {} })) };
}

module.exports = { STEPS, CARD, FLOW, FROM, TRACK, record, view, flow, flowOfDoc, orderGroup, oldGroup, segments, cleanSource, cleanCamp, sourceOfTrack };
