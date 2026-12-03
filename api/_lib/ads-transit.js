// Transit reclame (the owner, 2.12: „La Ad Engine să avem tot așa o parte de Transit, ca la Content… cum le aprob eu, le
// urci imediat pe Meta. Așa am și eu puțin control înainte să se întâmple ceva”): the new ads Claude proposes wait in
// Admin → Transit reclame (portal-transit.js) for his yes. Nothing of a proposal reaches Meta before it.
//
// HOW CLAUDE PROPOSES AN AD: a job of api/_lib/ads-once.js JOBS, exactly as usual, with `transit: true`. Push it to main;
// within 5 minutes it is in Transit and his phone rings („1 reclamă de aprobat”, _lib/wait-push.js).
//   { id: 'leads-hifu-b4-tm-2026-12-02', transit: true, why: 'De ce, într-un rând (ce testează, de ce acum)', site: {
//       cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
//       campaigns: [{ name: 'C360 · TM · HIFU G · B4', adsetName: 'C360 · TM · HIFU G · B4', city: 'Timișoara', radiusKm: 7,
//         budget: 40,                                   // lei a day, the campaign's
//         formId: '1649159630586598',                   // a lead form (or, for the site: path / utm, with site.pixelId)
//         ads: [{ name: 'C360 · TM · HIFU G · B4',
//           image: 'b4-hifu-gusa-tm.jpg',              // brand_asset/ads/ (4:5); story: its 9:16, optional
//           // or video: { url: 'https://www.centrul360.com/brand_asset/ads/b4.mp4', thumb: '…/b4.jpg' }
//           text: 'the primary text', headlines: ['…', '…', '…'], description: '…',
//           why: 'optional: this ad's own line, else the job's why' }] }] } }
//   - every ad of a `site` job is a card of its own: he approves, rejects or asks a change for each; any other job with
//     transit (actions, b2b, …) is one card. The job makes only what he approved: an ad without his yes is never made,
//     a campaign with none is never made; the job is done once nothing of it waits any more
//   - he approves: his yes is written down, and the 5-minute clock (api/ads-site-tick.js, inside the Worker's scheduled
//     event, never cut short by an answer) makes it within 5 minutes; a job with notBefore starts at its moment, approved
//     before. One ad that fails (Meta refuses it, its picture is missing) never holds the others: its card says why, it
//     is tried again, and given up 3 days after his yes (or after notBefore, when that is later)
//   - he rejects: never made. He asks a change (a short note): not made as it is; GET /api/ads-transit with the Bearer key
//     lists the notes (decided, status 'change'). Change the ad in place (same names): as soon as what it shows is not
//     what he saw (its words, or what its picture or video IS: the fingerprint pins the content, not the file's name), it
//     comes back to him as „Refăcută”. The same after his yes while it is not made yet: only what he saw goes live.
//     Changing only a `why` changes nothing
//   - one limit: Meta downloads a video and its poster from their address after the check; a new version, a new file name
//   - an ad joining a campaign already on Meta gets that campaign's ad set as it is (its budget, audience, placements):
//     the card shows those, as they were made, and says the ad joins it; the code's own are for a new campaign only. A
//     change he asks there for the campaign (its budget, its audience) is a job of its own (actions, with transit: its
//     own card); the ad's card comes back once something of the ad changes (`rev: 2` on the ad, when nothing else does)
//   - site.pauseAfter (campaigns it replaces) and site.sharePixel are on each of its cards; the campaigns are switched off
//     only once every new ad of the job is on Meta (one rejected: none is switched off, and that is written down)
//   - never take `transit` off a job that waits: it would run at the next clock without him. Taking the job out of JOBS
//     takes the proposal out of Transit
//   - a job with transit that is already done is closed: nothing of it is asked, nothing of it comes back (a new ad: a
//     new job)
//
// data/ads-transit.json: { items: { <id>: { id, job, campaign, ad, fp (what he saw), was (the fingerprint it had before
//   2.12, when nothing of it changed since: what his phone was told), status: pending | approved | rejected | change, at,
//   redone, decidedAt, by, byName, note, history: [{ at, what, by, byName, note }] } } }
// data/ads-transit-media.json: { <url>: { h (the content's hash), k (its ETag or length) } }
// What was made and what Meta answered stays in data/ads-once.json (site.<job>.<campaign>.ads, adErrors, done, log).

const crypto = require('crypto');
const { readJSON, writeJSON, readJSONTagged, writeJSONIf } = require('./store');

const KEY = 'data/ads-transit.json';
const ONCE_KEY = 'data/ads-once.json';
const MEDIA_KEY = 'data/ads-transit-media.json';
const KEEP_MS = 60 * 864e5;
const sha = (s) => crypto.createHash('sha1').update(String(s)).digest('hex');
const idOf = (job, camp, ad) => sha([job, camp || '', ad || ''].join('\u0001')).slice(0, 12);
// what he looks at and what is made; the reasons („why”) left out: a better line is not a new ad (a rule's RegExp as its text)
const fpOf = (x) => sha(JSON.stringify(x, (k, v) => (k === 'why' ? undefined : v instanceof RegExp ? String(v) : v))).slice(0, 12);
// the fingerprint as it was before 2.12 (its words and file names only): a card written then whose words and files are
// still these is the same card (sync takes it over without asking him again)
const fp0Of = (x) => sha(JSON.stringify(x, (k, v) => (k === 'why' ? undefined : v))).slice(0, 12);
const STATUS = { approve: 'approved', reject: 'rejected', change: 'change' };

// ------------------------------------------------------------------ the pictures and videos, by what they are
// Read where the card and Meta read them (the site: the same Worker serves the card's /brand_asset/ads/ and
// www.centrul360.com), hashed. A read that fails keeps the hash read before (a network hiccup never sends a card back to
// him), and a big video is read whole again only when its ETag or length changes.
const SITE_ADS = 'https://www.centrul360.com/brand_asset/ads/';
const hashOf = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16);
const urlOf = (file) => SITE_ADS + encodeURIComponent(String(file));
// an ad's pictures and video (a site job's ad), or a B2B job's picture, as addresses
function mediaOf(j, a) {
  if (a) return [a.image ? urlOf(a.image) : '', a.story ? urlOf(a.story) : '', a.video && a.video.url ? String(a.video.url) : '', a.video && a.video.thumb ? String(a.video.thumb) : ''].filter(Boolean);
  // a Google Ads job's pictures (gads.pics, brand_asset/ads/: gads-push.js), pinned like an ad's: changed, the card comes back
  if (j && j.gads && Array.isArray(j.gads.pics)) return j.gads.pics.map((f) => urlOf(f));
  const c = j && j.b2b && j.b2b.campaign;
  return c && c.image ? [urlOf(c.image)] : [];
}
const memo = new Map(); // this instance's last look at each address: { h, k, t }
const reading = new Map(); // the whole reads under way: looks at once share one (a big video is read once, not per look)
const tagOf = (r) => { const e = r.headers.get('etag') || '', n = r.headers.get('content-length') || '', m = r.headers.get('last-modified') || ''; return e ? 'e' + e : n && m ? 'n' + n + '|' + m : ''; };
// the body's hash as it comes in (hashOf of the same bytes), never all of it in memory at once
async function hashBody(r) {
  const h = crypto.createHash('sha256'), rd = r.body && r.body.getReader ? r.body.getReader() : null;
  let n = 0;
  if (rd) for (;;) { const x = await rd.read(); if (x.done) break; n += x.value.length; h.update(Buffer.from(x.value)); }
  else { const b = Buffer.from(await r.arrayBuffer()); n = b.length; h.update(b); }
  return n ? h.digest('hex').slice(0, 16) : '';
}
// read whole and hashed: '' when it can't be read (never throws)
async function readHash(url, k) {
  try {
    const r = await fetch(url);
    if (!r.ok) return '';
    const h = await hashBody(r);
    if (h) memo.set(url, { h, k: tagOf(r) || k, t: Date.now() });
    return h;
  } catch (e) { return ''; }
}
// its hash now, '' when it can't be read; prev: as stored; fresh: not from this instance's memory (right before Meta)
async function look(url, prev, fresh) {
  const m = memo.get(url);
  if (!fresh && m && Date.now() - m.t < (m.k ? 60e3 : 30 * 60e3)) return m.h;
  const known = m || prev || null;
  let k = '';
  try { const r = await fetch(url, { method: 'HEAD' }); if (r.ok) k = tagOf(r); } catch (e) { /* read whole, below */ }
  if (k && known && known.k === k && known.h) { memo.set(url, { h: known.h, k, t: Date.now() }); return known.h; }
  let p = reading.get(url);
  if (!p) {
    p = readHash(url, k);
    reading.set(url, p);
    p.then(() => { if (reading.get(url) === p) reading.delete(url); });
  }
  return p;
}
// the hashes of every picture and video the transit jobs name (url → hash): read now where they can be (opts.fresh: those
// read again whatever this instance remembers), else as last known; opts.peek: as last known, nothing read
async function mediaFor(jobs, opts) {
  const o = opts || {};
  const urls = new Set();
  jobs.forEach((j) => {
    if (j.site && Array.isArray(j.site.campaigns)) j.site.campaigns.forEach((c) => (c.ads || []).forEach((a) => mediaOf(j, a).forEach((u) => urls.add(u))));
    else mediaOf(j).forEach((u) => urls.add(u));
  });
  const stored = (await readJSON(MEDIA_KEY, {})) || {};
  const out = new Map();
  if (o.peek) { urls.forEach((u) => { if (stored[u] && stored[u].h) out.set(u, stored[u].h); }); return out; }
  const fresh = new Set(o.fresh || []);
  let ch = false;
  for (const u of urls) { // one at a time: a few big videos never sit in memory together
    const h = await look(u, stored[u], fresh.has(u));
    const k = (memo.get(u) || {}).k || '';
    if (h) { out.set(u, h); if (!stored[u] || stored[u].h !== h || stored[u].k !== k) { stored[u] = { h, k }; ch = true; } }
    else if (stored[u] && stored[u].h) out.set(u, stored[u].h); // not readable now: as it was
  }
  Object.keys(stored).forEach((u) => { if (!urls.has(u)) { delete stored[u]; ch = true; } });
  if (ch) await writeJSON(MEDIA_KEY, stored, { quiet: true });
  return out;
}
// right before an ad goes on Meta (ads-once.js run): these addresses are still what he approved (want: url → hash)
async function verify(urls, want) {
  const stored = (await readJSON(MEDIA_KEY, {})) || {};
  for (const u of urls) {
    const h = await look(u, stored[u], true);
    if (!h) return { ok: false, why: 'nu se poate citi acum' };
    if (h !== (want || {})[u]) return { ok: false, changed: [u], why: 's-a schimbat' };
  }
  return { ok: true };
}

// ------------------------------------------------------------------ the cards
// what a new campaign takes from the code (its ad set: where, who, how much, where it shows) and an ad joining a campaign
// already on Meta does not (meta-ads.js cleanSettings: that ad set's own); recorded when the campaign is made (sc.set)
const SET_C = ['city', 'radiusKm', 'everyone', 'budget', 'adsetName', 'like', 'lal', 'minReach', 'audJob'];
const SET_S = ['ages', 'placements', 'endTime'];
const keep = (o, keys) => keys.reduce((m, k) => (o && o[k] !== undefined ? Object.assign(m, { [k]: o[k] }) : m), {});
const drop = (o, keys) => { const x = Object.assign({}, o); keys.forEach((k) => { delete x[k]; }); return x; };
const setOf = (c, S) => Object.assign(keep(c, SET_C), keep(S, SET_S));

// the cards of a job: one per ad of a site job, one for any other job. ctx: { once (what is on Meta, data/ads-once.json),
// hash (url → its content's hash) }; a picture or video not read yet gives no fingerprint (fp ''): nothing of that ad is
// asked or made until it can be read. fp0: the same card's fingerprint as it was before 2.12
function proposalsOf(j, ctx) {
  if (!j || !j.transit || !j.id) return [];
  const x = ctx || {}, on = x.once || {}, hash = x.hash || (() => '');
  const pin = (urls) => { const m = {}; let ok = true; urls.forEach((u) => { const h = hash(u); if (!h) ok = false; m[u] = h; }); return { m, ok }; };
  if (j.site && Array.isArray(j.site.campaigns)) {
    const S = j.site, s = drop(S, ['campaigns'].concat(SET_S)), s0 = Object.assign({}, S, { campaigns: undefined }), out = [];
    S.campaigns.forEach((c) => {
      const sc = (((on.site || {})[j.id] || {})[c.name]) || {};
      const set = sc.adsetId ? sc.set || { adset: sc.adsetId } : setOf(c, S), cc = drop(c, ['ads'].concat(SET_C)), c0 = Object.assign({}, c, { ads: undefined });
      (c.ads || []).forEach((a) => {
        const md = pin(mediaOf(j, a));
        out.push({ id: idOf(j.id, c.name, a.name), job: j.id, campaign: c.name, ad: a.name, c, a, set, joins: !!sc.adsetId, media: md.m,
          fp: md.ok ? fpOf({ s, c: cc, a, from: j.notBefore || '', set, m: md.m }) : '', fp0: fp0Of({ s: s0, c: c0, a, from: j.notBefore || '' }) });
      });
    });
    return out;
  }
  const md = pin(mediaOf(j)), j0 = Object.assign({}, j, { id: undefined, transit: undefined });
  return [{ id: idOf(j.id), job: j.id, campaign: '', ad: '', media: md.m,
    fp: md.ok ? fpOf(Object.assign({}, j0, Object.keys(md.m).length ? { m: md.m } : {})) : '', fp0: fp0Of(j0) }];
}
// a job that ended without doing it (given up, or Google Ads refused it): its last word in the log
function endOf(once, id) {
  const l = (once.log || []).filter((e) => e.job === id), e = l[l.length - 1];
  return e && (e.expired || e.gads === 'refused') ? e : null;
}
// on Meta already: a site ad by its id written down, any other job when it is done (and not given up)
function made(once, j, p) {
  if (p.campaign || p.ad) { const sc = (((once.site || {})[j.id] || {})[p.campaign]) || {}; return (sc.ads || {})[p.ad] || ''; }
  return (once.done || {})[j.id] && !endOf(once, j.id) ? 'done' : '';
}

async function load() {
  const d = await readJSON(KEY, null);
  const doc = Object.assign({ items: {} }, d && typeof d === 'object' ? d : {});
  if (!doc.items || typeof doc.items !== 'object') doc.items = {};
  return doc;
}
// a change that never overwrites one made meanwhile (the clock syncing while he decides)
async function update(fn) {
  for (let i = 0; i < 8; i++) {
    const { data, etag } = await readJSONTagged(KEY, null);
    const doc = Object.assign({ items: {} }, data && typeof data === 'object' ? data : {});
    if (!doc.items || typeof doc.items !== 'object') doc.items = {};
    const out = await fn(doc);
    if (out === false) return { doc, out };
    if (await writeJSONIf(KEY, doc, etag)) return { doc, out };
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
  }
  throw new Error('ads-transit: busy');
}
const jobsList = () => require('./ads-once').JOBS.filter((j) => j && j.transit && j.id); // (late: ads-once asks this module in run())

// The jobs of the code against what waits here: a new proposal waits for him, one whose content changed since he looked
// comes back as „Refăcută” (unless it is on Meta already, or its job is done: a closed job's cards stay as they are), one
// whose job left the list goes. opts.tell: his phone hears what is new (only the clock asks it; a look never counts as
// told: his page on screen says so, seen()); opts.fresh: addresses read again now. → { doc, jobs, once, ctx }
async function sync(opts) {
  const o = opts || {};
  const jobs = jobsList();
  const once = o.once || (await readJSON(ONCE_KEY, {})) || {};
  const media = await mediaFor(jobs, { fresh: o.fresh });
  const ctx = { once, hash: (u) => media.get(u) || '' };
  const now = new Date().toISOString(), live = new Set();
  const { doc } = await update((d) => {
    let ch = false;
    live.clear();
    for (const j of jobs) {
      const closed = !!(once.done || {})[j.id];
      for (const p of proposalsOf(j, ctx)) {
        live.add(p.id);
        const r = d.items[p.id];
        if (!r) {
          // made before it ever waited here, or its job closed: nothing to ask; its picture not readable yet: next time
          if (closed || made(once, j, p) || !p.fp) continue;
          d.items[p.id] = { id: p.id, job: j.id, campaign: p.campaign, ad: p.ad, fp: p.fp, status: 'pending', at: now, history: [] };
          ch = true;
          continue;
        }
        // a closed job's cards stay as they are; one waiting again (an „Înapoi” that crossed the run closing its job) goes
        // back to what he decided last, for the record; one he never decided goes (nothing of the job is made any more)
        if (closed && r.status === 'pending') {
          const h = (r.history || []).filter((e) => STATUS[e.what]).pop();
          if (h) Object.assign(r, { status: STATUS[h.what], decidedAt: h.at, by: h.by || '', byName: h.byName || '', note: h.note || '' });
          else delete d.items[p.id];
          ch = true;
          continue;
        }
        if (closed || !p.fp || r.fp === p.fp || made(once, j, p)) continue;
        // written before 2.12 and nothing of it changed since (its words and files): the same card, its decision kept;
        // `was` keeps the fingerprint his phone was told (it doesn't ring again for it)
        if (r.fp === p.fp0) { r.was = r.fp; r.fp = p.fp; ch = true; continue; }
        delete r.was;
        if (r.status !== 'pending') {
          r.history = (r.history || []).concat({ at: now, what: 'redone', from: r.status }).slice(-20);
          r.status = 'pending'; r.redone = now;
        }
        r.fp = p.fp;
        ch = true;
      }
    }
    // a proposal whose job left the list goes with it while it waits; a decided one stays two months, for the record
    Object.keys(d.items).forEach((id) => {
      const r = d.items[id];
      if (live.has(id)) return;
      if (r.status === 'pending' || Date.now() - Date.parse(r.decidedAt || r.at || 0) > KEEP_MS) { delete d.items[id]; ch = true; }
    });
    return ch;
  });
  if (o.tell) await tellOwner(doc, jobs, ctx).catch((e) => console.error('ads-transit tell:', e.message));
  return { doc, jobs, once, ctx };
}
// what waits for him (oldest first), as his phone and his bell count it: [{ key: the card and its version, label }]
const keyOf = (r) => r.id + '@' + (r.was || r.fp);
function waitList(doc, jobs, ctx) {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  return Object.values(doc.items).filter((r) => r.status === 'pending' && byId.has(r.job)).sort((a, b) => String(a.at).localeCompare(String(b.at)))
    .map((r) => ({ key: keyOf(r), label: labelOf(byId.get(r.job), r, ctx) }));
}
// his phone and his bell: what waits, one line that counts it (_lib/wait-push.js)
const tellOwner = (doc, jobs, ctx) => require('./wait-push').tell('ads', waitList(doc, jobs, ctx));
// his page on screen (portal-transit.js POST seen, api/ads-transit.js checks it is his): the cards he has in front of him,
// in the version drawn, count as told, so his phone doesn't ring for them. items: [{ id, fp }] as drawn
async function seen(items) {
  const { doc, jobs, ctx } = await sync();
  const keys = new Set();
  (Array.isArray(items) ? items : []).slice(0, 200).forEach((x) => { const r = doc.items[String((x && x.id) || '')]; if (r && r.fp === String((x && x.fp) || '')) keys.add(keyOf(r)); });
  return require('./wait-push').tell('ads', waitList(doc, jobs, ctx), { seen: keys });
}

// The gate of ads-once.js run(): what may be made now. opts.peek: read what is here, no sync and no word (the clock's
// status, the minute clock's question, the Google Ads script's work). A store that can't be read holds every transit job
// (never made without him).
async function gate(jobsIn, once, opts) {
  const o = opts || {}, on = once || {};
  let doc = null, ctx = { once: on, hash: () => '' };
  try {
    if (o.peek) {
      doc = await load();
      const media = await mediaFor(jobsList(), { peek: true });
      ctx = { once: on, hash: (u) => media.get(u) || '' };
    } else ({ doc, ctx } = await sync({ once: on }));
  } catch (e) { doc = null; console.error('ads-transit gate:', e.message); }
  const cards = new Map();
  const ps = (j) => { if (!cards.has(j.id)) cards.set(j.id, proposalsOf(j, ctx)); return cards.get(j.id); };
  const pOf = (j, c, a) => (c && a ? ps(j).find((x) => x.campaign === c.name && x.ad === a.name) : ps(j)[0]) || null;
  const rec = (p) => (doc && doc.items[p.id]) || null;
  const approved = (p) => { const r = rec(p); return !!r && !!p.fp && r.status === 'approved' && r.fp === p.fp; };
  // waits for his look (or for a change he asked): a card without a record yet counts as waiting
  const waits = (p) => { const r = rec(p); return !r || r.status === 'pending' || r.status === 'change' || (r.status === 'approved' && r.fp !== p.fp); };
  // given up for this yes (ads-once.js: 3 days of failures after it): not tried again, its card says why
  const quit = (j, p) => {
    const r = rec(p), e = p.ad ? ((((on.site || {})[j.id] || {})[p.campaign] || {}).adErrors || {})[p.ad] : null;
    return !!(r && e && e.gaveUp && (Date.parse(e.gaveUp) || 0) >= (Date.parse(r.decidedAt || 0) || 0));
  };
  const G = {
    adOk(j, c, a) { if (!j.transit) return true; const p = pOf(j, c, a); return !!p && approved(p); },
    campaignOk(j, c) { return !j.transit || (c.ads || []).some((a) => G.adOk(j, c, a)); },
    // something of the job still waits for him: the job stays open (not done) after making what he approved
    open(j) { return !!j.transit && ps(j).some((p) => !made(on, j, p) && waits(p)); },
    // every card of the job is on Meta (none rejected, none given up): its last steps (pauseAfter) may run
    allMade(j) { return !j.transit || ps(j).every((p) => !!made(on, j, p)); },
    gaveUp(j, c, a) { const p = j.transit && pOf(j, c, a); return !!p && quit(j, p); },
    // what he approved of the ad's pictures and video (url → hash): only these go on Meta
    media(j, c, a) { const p = j.transit && pOf(j, c, a); return (p && p.media) || {}; },
    // the card's version (its fingerprint): what a run of it makes is pinned to it ('' without transit)
    fp(j, c, a) { const p = j.transit && pOf(j, c, a); return (p && p.fp) || ''; },
    // the job has work now: something approved not made yet, or (all he approved made, nothing waiting) its last steps,
    // or what a run of it cut short left on Meta (ads-once.js sc.makingAd: taken as he approved it, else switched off)
    runnable(j) {
      if (!j.transit) return true;
      if (!doc) return false;
      if (Object.values((on.site || {})[j.id] || {}).some((sc) => !!(sc && sc.makingAd))) return true;
      // (B2B) a campaign an attempt made and never saw switched on for good (ads-once.js st.started), its card waiting for
      // him again or refused: it goes off (it may be on: a run cut right after switching it on, or Meta's answer lost)
      const b = (on.b2b || {})[j.id], p0 = ps(j)[0];
      if (b && b.campaignId && !b.started && p0 && p0.fp && !approved(p0)) return true;
      const ok = ps(j).filter(approved);
      if (!ok.length) return false;
      return ok.some((p) => !made(on, j, p) && !quit(j, p)) || !G.open(j);
    },
    // a failure that lasts is given up 3 days after his yes (that ad's; the job's newest without one), counted from the
    // job's notBefore when that is later (approved days ahead: its first try is then)
    late(j, c, a) {
      const list = c && a ? [pOf(j, c, a)] : ps(j);
      const last = list.map((p) => p && rec(p)).filter((r) => r && r.status === 'approved').reduce((m, r) => Math.max(m, Date.parse(r.decidedAt || 0) || 0), 0);
      return !!last && Date.now() - Math.max(last, Date.parse(j.notBefore || '') || 0) > 3 * 864e5;
    },
  };
  return G;
}

// something of this job waits for him now, read now (ads-once.js run, right before it closes the job: an „Înapoi” or a
// card redone while the run made the others keeps the job open). Only the job's cards as the code has them now: a change
// he asked on an ad since renamed or taken out of the job holds nothing
async function waiting(j) {
  const d = await load(), ids = new Set(proposalsOf(j, {}).map((p) => p.id));
  return Object.values(d.items).some((r) => r.job === j.id && ids.has(r.id) && (r.status === 'pending' || r.status === 'change'));
}

// his card of this ad is approved as this version, read now (ads-once.js, as Meta answers a publish: a run that hung while
// he approved another version keeps nothing of what it made)
async function approvedAs(job, camp, ad, fp) {
  const r = (await load()).items[idOf(job, camp, ad)];
  return !!fp && !!r && r.status === 'approved' && r.fp === fp;
}

// the transit jobs approved and not made yet, with their moment come (the minute clock runs them)
async function due() {
  const AO = require('./ads-once');
  const once = (await readJSON(ONCE_KEY, {})) || {};
  const G = await gate(AO.JOBS, once, { peek: true });
  return AO.JOBS.filter((j) => j && j.transit && !(once.done || {})[j.id] && !(j.notBefore && Date.now() < Date.parse(j.notBefore)) && G.runnable(j)).map((j) => j.id);
}

// ------------------------------------------------------------------ what the card shows
const CITY_SHORT = { 'Timișoara': 'TM', Arad: 'AR' };
// „C360 · TM · HIFU G · B4” → „HIFU G · B4”
const shortName = (s) => String(s || '').replace(/^C360\s*·\s*/i, '').replace(/^(TM|AR)\s*·\s*/i, '').trim() || String(s || '');
// a picture or video of ours by its own path (the same Worker serves www and admin), any other link as it is
function local(u) {
  try {
    const x = new URL(String(u || ''));
    if (!/^https?:$/.test(x.protocol)) return '';
    return /(^|\.)centrul360\.com$/.test(x.hostname) ? x.pathname + x.search : x.href;
  } catch (e) { return ''; }
}
const picture = (file) => (/^[\w.-]{1,120}\.(jpe?g|png|webp)$/i.test(String(file || '')) ? '/brand_asset/ads/' + file : '');
const OTHER = { formSite: 'Formular nou pe Pagină', lookalike: 'Public asemănător', audience: 'Publicuri calde', gads: 'Google Ads', template: 'Șablonul formularelor', dropInterests: 'Interese scoase dintr-un set' };
function actionLine(a) {
  const n = String(a.name || a.campaignId || '');
  if (a.status === 'ACTIVE') return 'Pornește: ' + n;
  if (a.status === 'PAUSED') return 'Oprește: ' + n;
  if (a.daily) return n + ': ' + a.daily + ' lei/zi';
  if (a.factor) return n + ': bugetul ×' + a.factor;
  if (a.targeting) return n + ': publicul';
  return n;
}
function viewOf(j, p, once, defaults) {
  const d = defaults || {};
  // a picture or video by what it is (its hash on the address): one saved anew under the same name is fetched anew, never
  // the copy his phone kept of the earlier one
  const ver = (src, key) => { const h = src && p.media && p.media[key]; return h ? src + (src.includes('?') ? '&' : '?') + 'v=' + h : src; };
  if (j.site && p.c) {
    const c = p.c, a = p.a, S = j.site;
    // where, who and how much: the code's for a new campaign; the ad set's as it was made for an ad that joins one
    const k = p.set || setOf(c, S);
    const km = k.radiusKm || d.radiusKm || 7, ages = k.ages || [];
    const v = a.video && a.video.url ? { type: 'video', src: ver(local(a.video.url), String(a.video.url)), poster: ver(local(a.video.thumb), String(a.video.thumb || '')) }
      : picture(a.image) ? { type: 'image', src: ver(picture(a.image), urlOf(a.image)), story: a.story ? ver(picture(a.story), urlOf(a.story)) : '' } : null;
    return { kind: 'ad', title: shortName(a.name), name: a.name, city: c.city || '', cityShort: CITY_SHORT[c.city] || '', budget: Number(k.budget) || 0, inCampaign: (c.ads || []).length,
      campaign: c.name, adset: k.adsetName || (k.city ? k.city + ' ' + km + ' km · ' + (k.everyone ? 'femei și bărbați ' : 'femei ') + ages.join('-') : ''), newCampaign: !p.joins,
      audience: k.city ? { women: !k.everyone, ages, km, warm: !!k.audJob } : null, dest: c.formId || c.formJob ? { kind: 'form' } : { kind: 'site', path: String(a.path || c.path || '').split('?')[0] },
      creative: v, text: String(a.text || ''), headlines: (a.headlines || []).filter(Boolean).map(String), description: String(a.description || ''), cta: a.cta || S.cta || '',
      why: String(a.why || c.why || j.why || ''), from: j.notBefore || '', until: k.endTime || '',
      // what his yes also does, at the end of the job: the campaigns it switches off, the pixel it shares
      pauseAfter: (Array.isArray(S.pauseAfter) ? S.pauseAfter : []).map((x) => String((x && (x.name || x.campaignId)) || '')).filter(Boolean), sharePixel: !!S.sharePixel };
  }
  if (j.b2b && j.b2b.campaign) {
    const c = j.b2b.campaign;
    return { kind: 'ad', title: shortName(c.adName || c.name), name: c.adName || c.name, city: 'România', cityShort: 'RO', budget: Number(c.budget) || 0, inCampaign: 1, campaign: c.name, adset: c.adsetName || '',
      newCampaign: true, audience: { women: false, ages: c.ages || [], km: 0 }, dest: { kind: 'form' }, creative: picture(c.image) ? { type: 'image', src: ver(picture(c.image), urlOf(c.image)) } : null,
      text: String(c.text || ''), headlines: (c.headlines || []).filter(Boolean).map(String), description: String(c.description || ''), cta: c.cta || '', why: String(j.why || ''), from: j.notBefore || '', until: '' };
  }
  // a Google Ads job may list what it does in its own words (gads.show), else its kind
  const changes = Array.isArray(j.actions) ? j.actions.map(actionLine) : j.gads && Array.isArray(j.gads.show) && j.gads.show.length ? j.gads.show.map(String)
    : Object.keys(OTHER).filter((k) => j[k]).map((k) => OTHER[k]);
  // (a Google Ads job's pictures, each as it is now: the first is its cover)
  const pics = j.gads && Array.isArray(j.gads.pics) ? j.gads.pics.map((f) => (picture(f) ? ver(picture(f), urlOf(f)) : '')).filter(Boolean) : [];
  return Object.assign({ kind: 'changes', title: String(j.why || j.id), changes, why: String(j.why || ''), from: j.notBefore || '' }, pics.length ? { pics, creative: { type: 'image', src: pics[0] } } : {},
    j.gads ? gprevOf(j, (f) => (picture(f) ? ver(picture(f), urlOf(f)) : '')) : {});
}
// a Google Ads job: how its ads look to a client (gads-preview.js, read from what the job makes), its pictures as addresses.
// Derived only: proposalsOf's fingerprint never sees it (a new look is not a new card). { gprev, budget?, cityShort? }
function gprevOf(j, src) {
  let g = null;
  try { g = require('./gads-preview').previewOf(j); } catch (e) { console.error('ads-transit gprev:', e.message); }
  if (!g) return {};
  const pic = (list) => (list || []).map(src).filter(Boolean);
  const logo = (f) => (f ? picture(f) : '');
  if (g.type === 'pmax') g.groups.forEach((x) => { x.land = pic(x.land); x.square = pic(x.square); x.portrait = pic(x.portrait); });
  if (g.type === 'dg') g.ads.forEach((x) => { x.land = pic(x.land); x.square = pic(x.square); x.portrait = pic(x.portrait); x.logo = logo(x.logo); });
  if (g.logo !== undefined) g.logo = logo(g.logo);
  // what he turns off in Google Ads before his yes (the launch's own lines): kept in sight, the rest under „Detalii”
  g.todo = (Array.isArray(j.gads.show) ? j.gads.show : []).map(String).filter((x) => /^(Înainte de|De oprit)/.test(x));
  const city = g.type === 'search' ? (g.cities.length === 1 ? g.cities[0].city : '') : g.city;
  return Object.assign({ gprev: g }, g.budget > 0 ? { budget: g.budget } : {}, city && CITY_SHORT[city] ? { cityShort: CITY_SHORT[city], city } : {});
}
function labelOf(j, r, ctx) {
  const p = j && proposalsOf(j, ctx).find((x) => x.id === r.id);
  if (!p) return '';
  const v = viewOf(j, p, {}, {});
  return v.kind === 'ad' ? [v.cityShort, v.title.replace(/\s*·\s*/g, ' '), v.budget ? v.budget + ' lei/zi' : ''].filter(Boolean).join(', ') : v.title.slice(0, 80);
}
// an approved one: on Meta, being made, or why it is not (its own reason, never a refusal that did not happen); read from
// the record itself (its job, campaign and ad), so one whose job has since left the code still says what happened
function stateOf(r, once, from) {
  if (r.status !== 'approved') return { state: r.status === 'pending' ? 'waiting' : r.status };
  const m = made(once, { id: r.job }, r);
  if (m) return { state: 'made', adId: m === 'done' ? '' : String(m) };
  const ME = require('./meta-error'); // never Meta's raw words on a page
  const words = (why) => (String(why || '').trim() ? ME.action(why) : 'Nu s-a făcut.');
  const at = Date.parse(r.decidedAt || 0) || 0, after = (x) => !!x && (Date.parse(x.at) || 0) >= at;
  if (r.campaign || r.ad) {
    const sc = (((once.site || {})[r.job] || {})[r.campaign]) || {}, e = (sc.adErrors || {})[r.ad];
    if (e && e.gaveUp && (Date.parse(e.gaveUp) || 0) >= at) return { state: 'error', error: words(e.why), final: true };
    if (after(e)) return { state: 'error', error: words(e.why) };
    if (after(sc.failed)) return { state: 'error', error: words(sc.failed.why) };
  }
  if ((once.done || {})[r.job]) {
    const end = (once.log || []).filter((e) => e.job === r.job && (e.expired || e.gads === 'refused') && (!e.ad || e.ad === r.ad)).pop();
    return { state: 'error', error: words(end && (end.why || [end.error, end.message].filter(Boolean).join(' '))), final: true };
  }
  // approved, its moment not come yet (notBefore): it starts then, on its own
  return from && Date.parse(from) > Date.now() ? { state: 'scheduled', from } : { state: 'publishing' };
}

// His page: what waits (oldest first) and what he decided (newest first). Reading it tells nobody anything.
async function list() {
  const { doc, jobs, once, ctx } = await sync();
  let defaults = {};
  try { defaults = await require('./meta-ads').loadDefaults(readJSON); } catch (e) { /* the usual radius */ }
  const byId = new Map(jobs.map((j) => [j.id, j])), cards = new Map();
  const psOf = (j) => { if (!cards.has(j.id)) cards.set(j.id, proposalsOf(j, ctx)); return cards.get(j.id); };
  const items = Object.values(doc.items).map((r) => {
    const j = byId.get(r.job), p = j && psOf(j).find((x) => x.id === r.id);
    const v = j && p ? viewOf(j, p, once, defaults) : { kind: 'gone', title: shortName(r.ad || r.job) };
    // one whose job left the code: on Meta, rejected, or taken out (nothing more happens to it); one approved whose
    // picture or video was never read yet: not made until it can be (said so, not „Se publică”)
    const s = !(j && p) ? (r.status === 'rejected' ? { state: 'rejected' } : made(once, { id: r.job }, r) ? stateOf(r, once) : { state: 'gone' })
      : r.status === 'approved' && !p.fp && !made(once, j, p) ? { state: 'error', error: 'Poza sau videoul nu se poate citi acum.' } : stateOf(r, once, j.notBefore);
    // closed: its job is done, so it can't come back to waiting („Înapoi” and „Anulează” are not offered)
    return Object.assign(v, { id: r.id, job: r.job, fp: r.fp, status: r.status, at: r.at, redone: r.redone || '', decidedAt: r.decidedAt || '', byName: r.byName || '', note: r.note || '', closed: !!(once.done || {})[r.job] }, s);
  });
  const waiting = items.filter((x) => x.status === 'pending' && x.kind !== 'gone').sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const decided = items.filter((x) => x.status !== 'pending').sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt))).slice(0, 30);
  return { waiting, decided, count: waiting.length };
}
const count = async () => (await list()).count;

// His decision on cards: items [{ id, fp }] (fp: the version he saw; a yes needs it to be the one that would go live).
// what: approve | reject | change | undo (a rejected one or a change asked: back to waiting). Only written down: the
// 5-minute clock makes what he approved. A card of a job already done never comes back (undo: 409). → { done, changed, jobs }
async function decide(items, what, note, who) {
  if (!['approve', 'reject', 'change', 'undo'].includes(what)) throw Object.assign(new Error('invalid_action'), { status: 400 });
  const want = new Map((Array.isArray(items) ? items : []).slice(0, 100).map((x) => [String((x && x.id) || ''), String((x && x.fp) || '')]).filter(([id]) => /^[0-9a-f]{12}$/.test(id)));
  if (!want.size) throw Object.assign(new Error('invalid_items'), { status: 400 });
  const { once } = await sync(); // the code's latest first: a card whose content changed since he looked is not decided blind
  const closed = (r) => !!(once.done || {})[r.job];
  const now = new Date().toISOString(), w = { id: (who && who.id) || '', name: (who && who.name) || '' };
  const out = { done: [], changed: [], jobs: [] };
  await update((d) => {
    out.done = []; out.changed = []; out.jobs = [];
    if (what === 'undo' && [...want.keys()].some((id) => d.items[id] && closed(d.items[id]))) throw Object.assign(new Error('job_done'), { status: 409 });
    for (const [id, fp] of want) {
      const r = d.items[id];
      if (!r) { out.changed.push(id); continue; }
      if (closed(r)) continue;
      if (what === 'undo') {
        if (r.status !== 'rejected' && r.status !== 'change') continue;
        r.history = (r.history || []).concat({ at: now, what, by: w.id, byName: w.name }).slice(-20);
        r.status = 'pending'; r.note = ''; delete r.decidedAt; delete r.by; delete r.byName;
        out.done.push(id);
        continue;
      }
      if (r.status !== 'pending') continue;
      if (fp !== r.fp && (what === 'approve' || fp)) { out.changed.push(id); continue; }
      r.status = STATUS[what]; r.decidedAt = now; r.by = w.id; r.byName = w.name; r.note = String(note || '').slice(0, 1000);
      r.history = (r.history || []).concat(Object.assign({ at: now, what, by: w.id, byName: w.name }, r.note ? { note: r.note } : {})).slice(-20);
      out.done.push(id);
      if (!out.jobs.includes(r.job)) out.jobs.push(r.job);
    }
    return out.done.length > 0;
  });
  return out;
}

module.exports = { KEY, MEDIA_KEY, proposalsOf, idOf, fpOf, made, load, sync, seen, gate, due, waiting, approvedAs, list, count, decide, viewOf, shortName, setOf, hashOf, urlOf, mediaOf, verify };
