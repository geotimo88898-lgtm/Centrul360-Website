// /api/site-pulse: the site, seen from the portal (Admin → Site).
//
// POST (public, from the site's own pages: /site-pulse.js): one page view. No cookie, nothing kept on the visitor's device and
// nothing that names a person: the page's path, the site it came from (only its host), the campaign (utm_source), phone or
// computer, how long the page took to load. One visitor = one daily fingerprint made here from the address and the browser
// with a secret, changed every day, never reversible (like Plausible); the address itself is never kept.
// Counted per hour in data/site/<YYYY-MM-DD-HH>.json (a conditional write, so two views at once both count).
//
// GET (admin): ?view=stats  → who is on the site right now (seen in the last 5 minutes, and on which page), today hour by hour,
//                             the last 7 / 30 days, top pages, where they came from, phones vs computers, load time; plus what
//                             the site brought: the sign-ups (leads with source "site") and the online bookings.
//              ?view=health → the main pages asked right now: answer, time, size; kept (the last 400 checks) for the history.
//              ?view=carts&hours=N → the carts, live (api/_lib/site-carts.js): who is on the site now with her step in the checkout
//                             and her cart, every cart of the last N hours (24 by default, 48 at most), the numbers on top.
// POST with x: 1 (site-pulse.js C360P.cart, from v2/shop.js): her cart and her step changed (api/_lib/site-carts.js record).

const { readJSON, readJSONTagged, writeJSON, writeJSONIf } = require('./_lib/store');
const { requireAdmin } = require('./_lib/auth');
const crypto = require('crypto');

const ORIGIN = /^https:\/\/([\w-]+\.)?centrul360\.com$/;
const LIVE_MS = 5 * 60e3;
const HEALTH_KEY = 'data/site-health.json';
const PAGES = ['/', '/oferte', '/programare', '/preturi', '/rezultate', '/echipa', '/grasime-localizata', '/epilare-laser', '/timisoara', '/arad', '/v2/', '/sitemap.xml', '/robots.txt', '/api/offers-public'];
const tries = new Map();

const ro = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).format(d).replace(', ', '-').replace(/[^\d-]/g, '');
const dayOf = (d) => ro(d).slice(0, 10);
const hourKey = (d) => 'data/site/' + ro(d).slice(0, 13) + '.json';
const clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const bump = (o, k, n) => { if (!k) return; o[k] = (o[k] || 0) + (n || 1); };

async function hit(req, res) {
  const origin = String(req.headers.origin || '');
  if (origin && !ORIGIN.test(origin) && !/^http:\/\/localhost(:\d+)?$/.test(origin)) { res.status(403).end(); return; }
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'x';
  const now = Date.now();
  // a page asked with an ad's id, seen by the Worker itself (cf/worker.js adLanding; its own token, never from outside):
  // the landing counted for that ad (api/_lib/ad-landings.js), no page view (the page's own beacon counts that)
  // (a landing that does not come from the Worker itself counts nowhere)
  if (req.body && req.body.land && !(globalThis.__C360_INTERNAL && req.headers['x-c360-internal'] === globalThis.__C360_INTERNAL)) { res.status(204).end(); return; }
  if (req.body && req.body.land) {
    const ua0 = String(req.headers['user-agent'] || '');
    if (!/bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|meta-externalagent/i.test(ua0)) {
      const sid0 = crypto.createHmac('sha256', String(process.env.PORTAL_SECRET || 'c360')).update(dayOf(new Date(now)) + '|' + ip + '|' + ua0).digest('base64url').slice(0, 16);
      await require('./_lib/ad-landings').record('e', sid0, String(req.body.ad || ''), now);
    }
    res.status(204).end(); return;
  }
  const mine = (tries.get(ip) || []).filter((t) => now - t < 60e3);
  if (mine.length >= 40) { res.status(204).end(); return; }
  tries.set(ip, mine.concat(now));
  if (tries.size > 5000) tries.clear();
  let b = req.body || {};
  if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
  if (Buffer.isBuffer(b)) { try { b = JSON.parse(b.toString('utf8')); } catch (e) { b = {}; } }
  const ua = String(req.headers['user-agent'] || '');
  if (/bot|crawl|spider|slurp|preview|headless|lighthouse/i.test(ua)) { res.status(204).end(); return; }
  const sid = crypto.createHmac('sha256', String(process.env.PORTAL_SECRET || 'c360')).update(dayOf(new Date(now)) + '|' + ip + '|' + ua).digest('base64url').slice(0, 16);
  const beat = !!b.h; // the page is still open (every minute while it is visible): she is still there, no new view
  // the city the visit comes from (Cloudflare's, by the address; the address itself is never kept): for the globe
  const gp = String(req.headers['x-c360-geo'] || '').split('|').map((x) => { try { return decodeURIComponent(x); } catch (e) { return ''; } });
  const geo = gp[0] ? [clip(gp[0], 2), clip(gp[1], 40), Math.round(Number(gp[2]) * 10) / 10 || 0, Math.round(Number(gp[3]) * 10) / 10 || 0] : null;
  const path = clip(String(b.p || '/').split('?')[0].split('#')[0], 120) || '/';
  if (!sid || /^\/(api|portal|login|creative|fise)\b/.test(path)) { res.status(204).end(); return; }
  // the funnel (api/_lib/site-funnel.js): a step of the visit (b.e), or the visit itself; the preview (/v2/) on its own line
  const F = require('./_lib/site-funnel');
  const preview = /^\/v2(\/|$)/.test(path);
  const fsrc = preview ? 'preview' : b.s;
  // the card's campaign funnel (Admin → Campanii): the link's utm_campaign, the page, phone or computer; never the preview
  const fmeta = preview ? null : { camp: clip(b.c, 40), path, dev: b.d === 'm' ? 'm' : b.d === 'd' ? 'd' : '', tok: /^[A-Za-z0-9_-]{6,24}$/.test(String(b.k || '')) ? String(b.k) : '',
    // the road to the payment (api/_lib/site-funnel.js FLOW): her clinic (chosen, else her city), the ad and the click she came with
    city: b.ci === 'Arad' || b.ci === 'Timișoara' ? b.ci : '', geo: geo ? geo[1] : '', ad: /^\d{5,25}$/.test(String(b.ad || '')) ? String(b.ad) : '', ck: /^[fgt]$/.test(String(b.ck || '')) ? String(b.ck) : '' };
  // the ad she came from, seen by the page (api/_lib/ad-landings.js b): a test id (starting with 0) counts only there,
  // never in the site's views, steps or carts
  const AL = require('./_lib/ad-landings');
  if (fmeta && fmeta.ad && !beat && !b.e && !b.x) await AL.record('b', sid, fmeta.ad, now);
  // a Google Ads click (4.12): the page's click kind (g) or its source google:cpc, counted per campaign (utm_campaign)
  else if (fmeta && !fmeta.ad && !beat && !b.e && !b.x && (fmeta.ck === 'g' || /^google:(cpc|ppc|paid|ads?)$/i.test(String(b.s || '')))) await AL.record('b', sid, AL.gKey(b.c), now);
  if (fmeta && fmeta.ad && AL.isTest(fmeta.ad)) { res.status(204).end(); return; }
  if (b.e) { await F.record(sid, fsrc, String(b.e).slice(0, 12), 0, fmeta); res.status(204).end(); return; }
  // her cart or her step in the checkout changed (never the preview: the owner's own looking)
  if (b.x) { if (!preview) await require('./_lib/site-carts').record(sid, b, { path, dev: fmeta.dev, geo, src: F.cleanSource(b.s), camp: clip(b.c, 40) }); res.status(204).end(); return; }
  if (!beat) await F.record(sid, fsrc, 'visit', 0, fmeta);
  let ref = clip(b.r, 80).toLowerCase().replace(/^www\./, '');
  if (/centrul360\.com$/.test(ref)) ref = '';
  const utm = clip(b.u, 40).toLowerCase().replace(/[^\w.-]/g, '');
  const dev = b.d === 'm' ? 'm' : 'd';
  const ms = Math.max(0, Math.min(60000, Math.round(Number(b.t) || 0)));
  // where she came from, for the live view (api/_lib/site-carts.js channel): the page's guess, the ad's id, the click's kind, the campaign
  const srcRow = [F.cleanSource(b.s), /^\d{5,25}$/.test(String(b.ad || '')) ? String(b.ad) : '', /^[fgt]$/.test(String(b.ck || '')) ? String(b.ck) : '', clip(b.c, 40)];
  const key = hourKey(new Date(now));
  for (let i = 0; i < 4; i++) {
    const { data, etag } = await readJSONTagged(key, null);
    const h = data || { v: 1, views: 0, s: {}, p: {}, r: {}, u: {}, d: {}, t: [0, 0], g: {} };
    const known = h.s[sid];
    if (beat && !known) break; // a heartbeat from a visit counted in the hour before: nothing to add
    if (!beat) h.views++;
    // [first, last, page, phone or computer, the site or campaign she came from, her city, [source, ad id, click kind, campaign]]
    if (!known && Object.keys(h.s).length < 6000) h.s[sid] = [now, now, path, dev, ref || utm || '', geo, srcRow];
    else if (known) { known[1] = now; known[2] = path; }
    if (!beat) bump(h.p, path);
    if (!known) { bump(h.r, ref || (utm ? 'campanie: ' + utm : 'direct')); bump(h.d, dev); if (utm) bump(h.u, utm); if (geo) { h.g = h.g || {}; bump(h.g, geo[1] ? geo[1] + ', ' + geo[0] : geo[0]); } }
    // the load time: with the visit, or (4.12, the visit now leaves as soon as the page is read) a moment later, on its own
  if (ms && (!beat || b.lt)) { h.t[0] += ms; h.t[1]++; }
    try {
      const ok = etag ? await writeJSONIf(key, h, etag, { quiet: true }) : (await writeJSON(key, h, { quiet: true }), true);
      if (ok) break; // someone else counted at the same moment: read again and add ours on top
    } catch (e) { if (i === 3) console.error('site-pulse hit:', e.message); }
  }
  res.status(204).end();
}

// ------------------------------------------------------------------ the numbers
function emptyDay() { return { views: 0, visitors: 0, p: {}, r: {}, d: {}, g: {}, t: [0, 0], hours: Array(24).fill(0) }; }
function addHour(day, h, hour) {
  if (!h) return;
  day.views += h.views || 0;
  day.visitors += Object.keys(h.s || {}).length;
  day.hours[hour] += h.views || 0;
  ['p', 'r', 'd', 'g'].forEach((k) => Object.keys(h[k] || {}).forEach((x) => bump(day[k] = day[k] || {}, x, h[k][x])));
  if (h.t) { day.t[0] += h.t[0]; day.t[1] += h.t[1]; }
}
async function readDay(date, isToday) {
  if (!isToday) { const c = await readJSON('data/site/day-' + date + '.json', null).catch(() => null); if (c) return c; }
  const day = emptyDay();
  const hours = await Promise.all(Array.from({ length: 24 }, (_, i) => readJSON('data/site/' + date + '-' + String(i).padStart(2, '0') + '.json', null).catch(() => null)));
  hours.forEach((h, i) => addHour(day, h, i));
  // a finished day is kept as one document: the next reading of it is one read, not 24
  if (!isToday) await writeJSON('data/site/day-' + date + '.json', day, { quiet: true }).catch(() => {});
  return day;
}
const top = (o, n) => Object.keys(o || {}).map((k) => ({ k, n: o[k] })).sort((a, b) => b.n - a.n).slice(0, n);

// the period Admin → Site asks for (the owner, 22.11: „Ieri”, „7 zile”, an interval; 2.12: exact days and Tot timpul): the days
// are Bucharest's calendar days.
//   ?days=N (ending today) · ?from=YYYY-MM-DD&to=YYYY-MM-DD (or ?since=&until=) · ?period=max (from the site's first counted day)
//   · nothing = the live page
// Never before FIRST (the counter's first day) nor after today, and at most MAX_DAYS at once (each day is a read): a period
// cut by either says so in `clipped`, one short line the page shows. Days all before FIRST: none (empty, never 7 nov's numbers
// in their place); ?days=N: N at most MAX_N.
const MAX_DAYS = 180;
const FIRST = '2026-11-07';
const MAX_N = 3660;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const calAdd = (day, n) => { const t = Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) + n * 864e5; return new Date(t).toISOString().slice(0, 10); };
const validDay = (x) => ISO.test(x) && calAdd(x, 0) === x;
const MON = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const short = (d) => Number(d.slice(8, 10)) + ' ' + MON[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4);
function rangeOf(q) {
  q = q || {};
  const today = dayOf(new Date());
  const a = q.from != null ? q.from : q.since, b = q.to != null ? q.to : q.until;
  let from, to, clipped = '';
  if (a != null || b != null) {
    from = String(a || ''); to = String(b || a || '');
    if (!validDay(from) || !validDay(to)) return { error: 'bad_range' };
    if (to > today) to = today;
    if (from > to) return { error: 'bad_range' };
  } else if (q.period === 'max' || q.period === 'all') {
    from = FIRST; to = today;
  } else if (q.days != null) {
    const n = Math.round(Number(q.days));
    if (!(n >= 1)) return { error: 'bad_range' };
    to = today; from = calAdd(today, -(Math.min(n, MAX_N) - 1));
  } else return null;
  if (to < FIRST) return { from, to, today, list: [], empty: true, clipped: 'Site-ul se numără de pe ' + short(FIRST) + ': în zilele alese nu sunt cifre.' };
  if (from < FIRST) { if (a != null && q.period !== 'max') clipped = 'Site-ul se numără de pe ' + short(FIRST) + ': cifrele sunt de atunci.'; from = FIRST; }
  if (from < calAdd(to, -(MAX_DAYS - 1))) { from = calAdd(to, -(MAX_DAYS - 1)); clipped = 'Cel mult ' + MAX_DAYS + ' de zile odată: cifrele sunt de pe ' + short(from) + ' până pe ' + short(to) + '.'; }
  const list = [];
  for (let d = from; d <= to; d = calAdd(d, 1)) list.push(d);
  return { from, to, today, list, clipped };
}

async function stats(req, res) {
  const now = new Date();
  const range = rangeOf(req.query);
  if (range && range.error) { res.status(400).json({ error: range.error }); return; }
  if (range) return await period(res, now, range);
  const today = dayOf(now);
  const days = [];
  for (let i = 29; i >= 0; i--) days.push(dayOf(new Date(now.getTime() - i * 864e5)));
  const [byDay, cur, prev, leads] = await Promise.all([
    Promise.all(days.map((d) => readDay(d, d === today))),
    readJSON(hourKey(now), null).catch(() => null),
    readJSON(hourKey(new Date(now.getTime() - 3600e3)), null).catch(() => null),
    readJSON('data/leads.json', []),
  ]);
  // who is on the site now: seen in the last 5 minutes, with the page they are on
  const live = liveOf(now, cur, prev);
  const sum = (arr, k) => arr.reduce((a, d) => a + (d[k] || 0), 0);
  const merge = (arr) => { const o = emptyDay(); arr.forEach((d) => { o.views += d.views; o.visitors += d.visitors; ['p', 'r', 'd', 'g'].forEach((k) => Object.keys(d[k] || {}).forEach((x) => bump(o[k], x, d[k][x]))); o.t[0] += d.t[0]; o.t[1] += d.t[1]; }); return o; };
  const t = byDay[byDay.length - 1], w = merge(byDay.slice(-7)), m = merge(byDay);
  // what the site brought (real, from the Pipeline): sign-ups and online bookings, per day
  const siteLeads = (leads || []).filter((l) => l.source === 'site');
  const perDay = (pred) => days.map((d) => siteLeads.filter((l) => pred(l) && dayOf(new Date(l.createdAt || 0)) === d).length);
  const forms = perDay((l) => l.createdBy !== 'site-booking'), books = perDay((l) => l.createdBy === 'site-booking');
  const s7 = (a) => a.slice(-7).reduce((x, y) => x + y, 0), s30 = (a) => a.reduce((x, y) => x + y, 0);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    now: now.toISOString(), counting: !!(sum(byDay, 'views') || cur),
    live: await withCarts(now, live),
    today: { views: t.views, visitors: t.visitors, hours: t.hours, load: t.t[1] ? Math.round(t.t[0] / t.t[1]) : null, pages: top(t.p, 8), from: top(t.r, 6), dev: t.d },
    week: { views: w.views, visitors: w.visitors, load: w.t[1] ? Math.round(w.t[0] / w.t[1]) : null, pages: top(w.p, 8), from: top(w.r, 8), dev: w.d, places: top(w.g, 8) },
    month: { views: m.views, visitors: m.visitors },
    days: days.map((d, i) => ({ d, views: byDay[i].views, visitors: byDay[i].visitors, forms: forms[i], books: books[i] })),
    brought: { today: { forms: forms[29], books: books[29] }, week: { forms: s7(forms), books: s7(books) }, month: { forms: s30(forms), books: s30(books) } },
  });
}

// who is on the site now: seen in the last 5 minutes, with the page they are on (sid and src stay on the server: withCarts)
function liveOf(now, cur, prev) {
  const live = {};
  [prev, cur].forEach((h) => Object.keys((h && h.s) || {}).forEach((sid) => { const x = h.s[sid]; if (now - x[1] < LIVE_MS) live[sid] = { sid, path: x[2], dev: x[3], from: x[4], at: x[1], geo: x[5] || null, src: Array.isArray(x[6]) ? x[6] : null }; }));
  return Object.keys(live).map((k) => live[k]).sort((a, b) => b.at - a.at);
}
async function liveNow(now) {
  const [cur, prev] = await Promise.all([readJSON(hourKey(now), null).catch(() => null), readJSON(hourKey(new Date(now.getTime() - 3600e3)), null).catch(() => null)]);
  return liveOf(now, cur, prev);
}
// the live rows as the page shows them: her step in the checkout and her cart (today's carts), where she came from in words
async function withCarts(now, live) {
  const C = require('./_lib/site-carts');
  const today = await readJSON(C.keyOf(dayOf(now)), null).catch(() => null);
  return C.decorate(live, today);
}

// one period, every number of the section over its days: visitors, pages, sources, phone/computer, cities, load,
// what the site brought (sign-ups, online bookings), per day (or per hour, for one day) and the funnel per source
async function period(res, now, r) {
  const [byDay, live, leads, fun] = await Promise.all([
    Promise.all(r.list.map((d) => readDay(d, d === r.today))),
    liveNow(now),
    readJSON('data/leads.json', []).catch(() => []),
    r.list.length ? require('./_lib/site-funnel').view(r.list).catch(() => null) : null,
  ]);
  const m = emptyDay();
  byDay.forEach((d, i) => {
    m.views += d.views || 0; m.visitors += d.visitors || 0;
    ['p', 'r', 'd', 'g'].forEach((k) => Object.keys(d[k] || {}).forEach((x) => bump(m[k], x, d[k][x])));
    if (d.t) { m.t[0] += d.t[0]; m.t[1] += d.t[1]; }
    if (r.list.length === 1) m.hours = (d.hours || []).slice(0, 24);
  });
  const siteLeads = (Array.isArray(leads) ? leads : []).filter((l) => l && l.source === 'site');
  const at = {}; r.list.forEach((d, i) => { at[d] = i; });
  const forms = r.list.map(() => 0), books = r.list.map(() => 0);
  siteLeads.forEach((l) => { const i = at[dayOf(new Date(l.createdAt || 0))]; if (i == null) return; if (l.createdBy === 'site-booking') books[i]++; else forms[i]++; });
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({
    now: now.toISOString(), live: await withCarts(now, live),
    period: {
      start: r.from, end: r.to, n: r.list.length, today: r.today, open: r.to === r.today, clipped: r.clipped || '',
      views: m.views, visitors: m.visitors, load: m.t[1] ? Math.round(m.t[0] / m.t[1]) : null,
      pages: top(m.p, 10), from: top(m.r, 10), dev: m.d, places: top(m.g, 10), hours: r.list.length === 1 ? m.hours : null,
      forms: sum(forms), books: sum(books),
      days: r.list.map((d, i) => ({ d, views: byDay[i].views || 0, visitors: byDay[i].visitors || 0, forms: forms[i], books: books[i] })),
    },
    funnel: fun ? { steps: fun.steps, total: fun.total } : null,
  });
}

async function health(req, res) {
  const base = 'https://www.centrul360.com';
  const rows = await Promise.all(PAGES.map(async (p) => {
    const t0 = Date.now();
    try {
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 10000);
      const r = await fetch(base + p, { redirect: 'manual', signal: ctl.signal, headers: { 'user-agent': 'Centrul360-Health/1.0' } });
      const buf = await r.arrayBuffer(); clearTimeout(to);
      return { p, status: r.status, ms: Date.now() - t0, kb: Math.round(buf.byteLength / 102.4) / 10 };
    } catch (e) { return { p, status: 0, ms: Date.now() - t0, kb: 0, err: e.name === 'AbortError' ? 'timeout' : 'nu răspunde' }; }
  }));
  const ok = rows.filter((r) => r.status >= 200 && r.status < 400).length;
  const check = { at: new Date().toISOString(), ok, n: rows.length, ms: Math.round(rows.reduce((a, r) => a + r.ms, 0) / rows.length) };
  let hist = await readJSON(HEALTH_KEY, []).catch(() => []);
  if (!Array.isArray(hist)) hist = [];
  const last = hist[hist.length - 1];
  // at most one kept check every 10 minutes (the page asks every minute while it is open)
  if (!last || Date.now() - Date.parse(last.at) > 10 * 60e3) { hist.push(check); hist = hist.slice(-400); await writeJSON(HEALTH_KEY, hist, { quiet: true }).catch(() => {}); }
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ rows, check, history: hist.slice(-144) });
}

module.exports = async (req, res) => {
  try {
    if (req.method === 'POST') return await hit(req, res);
    if (req.method !== 'GET') { res.status(405).json({ error: 'method_not_allowed' }); return; }
    // the admin, or Claude's key (server to server, the same one the content intake reads): the funnel audit
    if (!require('./_lib/content').fromProducer(req)) { const session = await requireAdmin(req, res); if (!session) return; req.c360Admin = true; }
    if ((req.query || {}).view === 'health') return await health(req, res);
    // the carts, live (Admin → Site → Trafic, the block under the globe): her name and phone only for the admin, from her order
    if ((req.query || {}).view === 'carts') {
      const now = new Date();
      const d = await require('./_lib/site-carts').view(now.getTime(), await liveNow(now), req.query.hours);
      if (!req.c360Admin) d.carts.forEach((c) => { if (c.order) { delete c.order.name; delete c.order.phone; } });
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(d);
      return;
    }
    // „Organic → vânzări”: the organic sources only, with the keyword messages (api/_lib/organic-sales.js)
    // both take ?days=N or ?from=&to= (Bucharest days, as the stats)
    const v = (req.query || {}).view;
    // „Drumul până la plată” (4.12): the visitors of each day, step by step, per source and clinic (api/_lib/site-funnel.js flow)
    if (v === 'flow') {
      const q = req.query;
      const r = (q.from != null || q.to != null || q.since != null || q.until != null || q.period === 'max' || q.days != null) ? rangeOf(q) : rangeOf({ days: 1 });
      if (r && r.error) { res.status(400).json({ error: r.error }); return; }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(Object.assign(await require('./_lib/site-funnel').flow(r.list), { clipped: r.clipped || '' }));
      return;
    }
    if (v === 'organic' || v === 'funnel') {
      const q = req.query;
      const r = (q.from != null || q.to != null || q.since != null || q.until != null || q.period === 'max') ? rangeOf(q) : null;
      if (r && r.error) { res.status(400).json({ error: r.error }); return; }
      const arg = r ? r.list : req.query.days;
      res.setHeader('Cache-Control', 'no-store');
      // days all before the site's first: none (an empty list would be read as the last 14 days)
      if (r && r.empty) { res.status(200).json(v === 'organic' ? { ok: true, days: [], total: {}, dm: {}, clipped: r.clipped } : { ok: true, steps: require('./_lib/site-funnel').STEPS, days: [], total: {}, clipped: r.clipped }); return; }
      res.status(200).json(await require(v === 'organic' ? './_lib/organic-sales' : './_lib/site-funnel').view(arg));
      return;
    }
    return await stats(req, res);
  } catch (err) {
    console.error('site-pulse error:', err.message);
    if (!res.headersSent) res.status(500).json({ error: 'server_error' });
  }
};
