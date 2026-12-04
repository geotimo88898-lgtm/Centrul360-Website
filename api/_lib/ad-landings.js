// Every landing from a Meta ad on the site, counted by the site itself (4.12: the admin's „Vizite pe pagină” were Meta's
// landing_page_view, which needs the pixel, and the pixel loads only after „Accept” on the cookie bar; AR HIFU Full Face:
// 51 link clicks, 7 such visits). The same privacy as the visit counter (api/site-pulse.js): no cookie, nothing kept on her
// device, nothing that names her; one visitor = the counter's daily fingerprint (sid), never the address.
// A landing is seen two ways:
//   e  the page was served: the Worker saw a page asked with the ad's id (c360_ad in the link), by a real browser
//      (no bot, no prefetch: cf/worker.js adLanding → api/site-pulse.js, internal only)
//   b  the page ran: /site-pulse.js sent its visit with the ad's id (sent as soon as the page is read, not at its load)
// A visit (v) is one visitor once a day per ad, whichever way she was seen; h counts every page served (a reload too).
//   data/site/landings-<YYYY-MM-DD>.json { v: 1, s: { <sid>: { <ad>: mask } }, a: { <ad>: { h, e, b, v } } }   mask: 1 e, 2 b
// An id that starts with 0 is a test (Meta's ids never do): counted here under its own id, never in a site number.
// Google Ads (4.12): the same, per campaign, under 'g:<utm_campaign>' (gKey), for a link with Google's click id or utm google/cpc.
// The first day (FIRST) was counted from the morning by the beacons of the hourly visit files too (site-pulse.js srcRow).

const { readJSON, readJSONTagged, writeJSON, writeJSONIf } = require('./store');

const FIRST = '2026-12-04';
const MAX_SIDS = 8000;
const AD = /^\d{5,25}$/;
// a Google Ads landing (4.12): the link's click id (gclid, gbraid, wbraid) or utm_source=google with a paid medium, counted
// per campaign (its utm_campaign, the campaigns' finalUrlSuffix): 'g:<utm_campaign>' ('g:-' without one)
const GKEY = /^g:[a-z0-9_.-]{1,60}$/;
const gKey = (camp) => 'g:' + (String(camp || '').slice(0, 40).toLowerCase().replace(/[^a-z0-9_.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || '-');
const okKey = (k) => AD.test(k) || GKEY.test(k);
const isTest = (ad) => /^0/.test(String(ad || ''));
const ro = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const keyOf = (day) => 'data/site/landings-' + day + '.json';
const calAdd = (day, n) => new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) + n * 864e5).toISOString().slice(0, 10);

// one landing (kind 'e' or 'b') of one visitor from one ad. Never throws.
async function record(kind, sid, ad, now) {
  try {
    ad = String(ad || '');
    if (!sid || !okKey(ad) || (kind !== 'e' && kind !== 'b')) return false;
    const bit = kind === 'e' ? 1 : 2;
    const key = keyOf(ro(new Date(now || Date.now())));
    for (let i = 0; i < 4; i++) {
      const { data, etag } = await readJSONTagged(key, null);
      const d = data && data.v === 1 ? data : { v: 1, s: {}, a: {} };
      d.s = d.s || {}; d.a = d.a || {};
      let row = d.s[sid];
      if (!row && Object.keys(d.s).length < MAX_SIDS) row = d.s[sid] = {};
      const a = d.a[ad] = d.a[ad] || { h: 0, e: 0, b: 0, v: 0 };
      let changed = false;
      if (kind === 'e') { a.h++; changed = true; }
      if (row) {
        const m = row[ad] || 0;
        if (!(m & bit)) { row[ad] = m | bit; a[kind]++; if (!m) a.v++; changed = true; }
      }
      if (!changed) return true; // already counted today: nothing to write
      try {
        const ok = etag ? await writeJSONIf(key, d, etag, { quiet: true }) : (await writeJSON(key, d, { quiet: true }), true);
        if (ok) return true; // someone else counted at the same moment: read again and add ours on top
      } catch (e) { if (i === 3) throw e; }
    }
  } catch (e) { console.error('ad-landings:', e.message); }
  return false;
}

// the first day: the beacons of the hourly visit files (from 4.12 ~03:15, before this counter), each visitor's first page of
// an hour with its ad, added as b
async function hourlyBeacons(day) {
  const hours = await Promise.all(Array.from({ length: 24 }, (_, i) => readJSON('data/site/' + day + '-' + String(i).padStart(2, '0') + '.json', null).catch(() => null)));
  const s = {};
  hours.forEach((h) => Object.keys((h && h.s) || {}).forEach((sid) => {
    const row = h.s[sid], src = Array.isArray(row) && Array.isArray(row[6]) ? row[6] : null, ad = src ? String(src[1] || '') : '';
    if (AD.test(ad)) { s[sid] = s[sid] || {}; s[sid][ad] = 2; }
  }));
  return s;
}

// one day's numbers per ad: { <ad>: { h, e, b, v } }
const MEMO = new Map();
async function day(d, today) {
  const m = MEMO.get(d);
  if (m && (d < today || Date.now() - m.at < 60e3)) return m.p;
  const p = (async () => {
    const doc = (await readJSON(keyOf(d), null).catch(() => null)) || { s: {}, a: {} };
    if (d !== FIRST) return doc.a || {};
    // the first day: the served pages as counted, the visits again from both ways together
    const s = {}, a = {};
    Object.keys(doc.s || {}).forEach((sid) => { s[sid] = Object.assign({}, doc.s[sid]); });
    const hb = await hourlyBeacons(d).catch(() => ({}));
    Object.keys(hb).forEach((sid) => Object.keys(hb[sid]).forEach((ad) => { s[sid] = s[sid] || {}; s[sid][ad] = (s[sid][ad] || 0) | 2; }));
    Object.keys(doc.a || {}).forEach((ad) => { a[ad] = { h: doc.a[ad].h || 0, e: 0, b: 0, v: 0 }; });
    Object.keys(s).forEach((sid) => Object.keys(s[sid]).forEach((ad) => {
      const x = a[ad] = a[ad] || { h: 0, e: 0, b: 0, v: 0 }, mk = s[sid][ad];
      if (mk & 1) x.e++;
      if (mk & 2) x.b++;
      if (mk) x.v++;
    }));
    return a;
  })();
  MEMO.set(d, { at: Date.now(), p });
  if (MEMO.size > 200) MEMO.delete(MEMO.keys().next().value);
  p.catch(() => MEMO.delete(d));
  return p;
}

// the period's landings per ad (days: { since, until }, Bucharest days; null = since FIRST):
// { covered, from, ads: { <ad>: { visits, landed, ran, served } }, tests: { <ad>: ... }, google: { <utm_campaign>: ... } }
// covered: the whole period is counted (it starts on FIRST or after), so its visits can stand for the period
async function byAd(days) {
  const today = ro(new Date());
  const since = days && days.since > FIRST ? days.since : FIRST;
  const until = days && days.until < today ? days.until : today;
  const out = { covered: !!days && days.since >= FIRST, from: FIRST, ads: {}, tests: {}, google: {} };
  const list = [];
  for (let d = since; d <= until && list.length < 400; d = calAdd(d, 1)) list.push(d);
  const got = await Promise.all(list.map((d) => day(d, today).catch(() => ({}))));
  got.forEach((a) => Object.keys(a || {}).forEach((ad) => {
    const g = GKEY.test(ad), box = g ? out.google : isTest(ad) ? out.tests : out.ads, k = g ? ad.slice(2) : ad;
    const x = box[k] = box[k] || { visits: 0, landed: 0, ran: 0, served: 0 };
    x.visits += a[ad].v || 0; x.landed += a[ad].e || 0; x.ran += a[ad].b || 0; x.served += a[ad].h || 0;
  }));
  return out;
}

module.exports = { record, byAd, isTest, gKey, FIRST, AD, GKEY };
