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
//   - he approves: the job runs at once (api/ads-transit.js, that job only, through run() as on the clock; a clock run in
//     progress is waited for half a minute). Otherwise (the clock still busy, a video Meta still processes) the minute
//     clock (api/ads-site-tick.js) makes it within 5 minutes; a job with notBefore starts at its moment, approved before
//   - he rejects: never made. He asks a change (a short note): not made as it is; GET /api/ads-transit with the Bearer key
//     lists the notes (decided, status 'change'). Change the ad in place (same names): as soon as what it shows is not
//     what he saw, it comes back to him as „Refăcută”. The same after his yes while it is not made yet: only what he
//     saw goes live. Changing only a `why` changes nothing
//   - never take `transit` off a job that waits: it would run at the next clock without him. Taking the job out of JOBS
//     takes the proposal out of Transit
//   - a job with transit that is already done is not asked about (nothing to approve)
//
// data/ads-transit.json: { items: { <id>: { id, job, campaign, ad, fp (what he saw), status: pending | approved | rejected |
//   change, at, redone, decidedAt, by, byName, note, history: [{ at, what, by, byName, note }] } } }
// What was made and what Meta answered stays in data/ads-once.json (site.<job>.<campaign>.ads, done, lastError).

const crypto = require('crypto');
const { readJSON, writeJSON, readJSONTagged, writeJSONIf } = require('./store');

const KEY = 'data/ads-transit.json';
const ONCE_KEY = 'data/ads-once.json';
const KEEP_MS = 60 * 864e5;
const sha = (s) => crypto.createHash('sha1').update(String(s)).digest('hex');
const idOf = (job, camp, ad) => sha([job, camp || '', ad || ''].join('\u0001')).slice(0, 12);
// what he looks at and what is made; the reasons („why”) left out: a better line is not a new ad
const fpOf = (x) => sha(JSON.stringify(x, (k, v) => (k === 'why' ? undefined : v))).slice(0, 12);

// the cards of a job: one per ad of a site job, one for any other job
function proposalsOf(j) {
  if (!j || !j.transit || !j.id) return [];
  if (j.site && Array.isArray(j.site.campaigns)) {
    const s = Object.assign({}, j.site, { campaigns: undefined }), out = [];
    j.site.campaigns.forEach((c) => (c.ads || []).forEach((a) => out.push({ id: idOf(j.id, c.name, a.name), job: j.id, campaign: c.name, ad: a.name, c, a,
      fp: fpOf({ s, c: Object.assign({}, c, { ads: undefined }), a, from: j.notBefore || '' }) })));
    return out;
  }
  return [{ id: idOf(j.id), job: j.id, campaign: '', ad: '', fp: fpOf(Object.assign({}, j, { id: undefined, transit: undefined })) }];
}
// on Meta already: a site ad by its id written down, any other job when it is done
function made(once, j, p) {
  if (p.campaign || p.ad) { const sc = (((once.site || {})[j.id] || {})[p.campaign]) || {}; return (sc.ads || {})[p.ad] || ''; }
  return (once.done || {})[j.id] ? 'done' : '';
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
// comes back as „Refăcută” (unless it is on Meta already), one whose job left the list goes. Then his phone (opts.silent:
// he sees them on his page, nothing rings; opts.tell false: no word at all). → { doc, jobs, once }
async function sync(opts) {
  const o = opts || {};
  const jobs = jobsList();
  const once = o.once || (await readJSON(ONCE_KEY, {})) || {};
  const now = new Date().toISOString(), live = new Set();
  const { doc } = await update((d) => {
    let ch = false;
    live.clear();
    for (const j of jobs) {
      for (const p of proposalsOf(j)) {
        live.add(p.id);
        const r = d.items[p.id];
        if (!r) {
          if ((once.done || {})[j.id] || made(once, j, p)) continue; // made before it ever waited here: nothing to ask
          d.items[p.id] = { id: p.id, job: j.id, campaign: p.campaign, ad: p.ad, fp: p.fp, status: 'pending', at: now, history: [] };
          ch = true;
          continue;
        }
        if (r.fp === p.fp || made(once, j, p)) continue;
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
  if (o.tell !== false) await tellOwner(doc, jobs, !!o.silent).catch((e) => console.error('ads-transit tell:', e.message));
  return { doc, jobs, once };
}
// his phone and his bell: what waits, one line that counts it (_lib/wait-push.js)
async function tellOwner(doc, jobs, silent) {
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const list = Object.values(doc.items).filter((r) => r.status === 'pending' && byId.has(r.job)).sort((a, b) => String(a.at).localeCompare(String(b.at)));
  return require('./wait-push').tell('ads', list.map((r) => ({ key: r.id + '@' + r.fp, label: labelOf(byId.get(r.job), r) })), { silent });
}

// The gate of ads-once.js run(): what may be made now. opts.peek: read what is here, no sync and no word (the clock's
// status, the minute clock's question). A store that can't be read holds every transit job (never made without him).
async function gate(jobsIn, once, opts) {
  const o = opts || {}, on = once || {};
  let doc = null;
  try { doc = o.peek ? await load() : (await sync({ once: on })).doc; } catch (e) { console.error('ads-transit gate:', e.message); }
  const memo = new Map();
  const ps = (j) => { if (!memo.has(j.id)) memo.set(j.id, proposalsOf(j)); return memo.get(j.id); };
  const rec = (p) => (doc && doc.items[p.id]) || null;
  const approved = (p) => { const r = rec(p); return !!r && r.status === 'approved' && r.fp === p.fp; };
  // waits for his look (or for a change he asked): a card without a record yet counts as waiting
  const waits = (p) => { const r = rec(p); return !r || r.status === 'pending' || r.status === 'change' || (r.status === 'approved' && r.fp !== p.fp); };
  const G = {
    adOk(j, c, a) { if (!j.transit) return true; const p = ps(j).find((x) => x.campaign === c.name && x.ad === a.name); return !!p && approved(p); },
    campaignOk(j, c) { return !j.transit || (c.ads || []).some((a) => G.adOk(j, c, a)); },
    // something of the job still waits for him: the job stays open (not done) after making what he approved
    open(j) { return !!j.transit && ps(j).some((p) => !made(on, j, p) && waits(p)); },
    // the job has work now: something approved not made yet, or (all he approved made, nothing waiting) its last steps
    runnable(j) {
      if (!j.transit) return true;
      if (!doc) return false;
      const ok = ps(j).filter(approved);
      if (!ok.length) return false;
      return ok.some((p) => !made(on, j, p)) || !G.open(j);
    },
    // a refusal that lasts: given up 3 days after his newest yes (not after the job's date: he may say yes days later)
    late(j) {
      const last = ps(j).map(rec).filter((r) => r && r.status === 'approved').reduce((m, r) => Math.max(m, Date.parse(r.decidedAt || 0) || 0), 0);
      return !!last && Date.now() - last > 3 * 864e5;
    },
  };
  return G;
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
  if (j.site && p.c) {
    const c = p.c, a = p.a, S = j.site;
    const sc = (((once.site || {})[j.id] || {})[c.name]) || {};
    const km = c.radiusKm || d.radiusKm || 7, ages = S.ages || [];
    const v = a.video && a.video.url ? { type: 'video', src: local(a.video.url), poster: local(a.video.thumb) } : picture(a.image) ? { type: 'image', src: picture(a.image), story: picture(a.story) } : null;
    return { kind: 'ad', title: shortName(a.name), name: a.name, city: c.city || '', cityShort: CITY_SHORT[c.city] || '', budget: Number(c.budget) || 0, inCampaign: (c.ads || []).length,
      campaign: c.name, adset: c.adsetName || (c.city + ' ' + km + ' km · ' + (c.everyone ? 'femei și bărbați ' : 'femei ') + ages.join('-')), newCampaign: !sc.campaignId,
      audience: { women: !c.everyone, ages, km, warm: !!c.audJob }, dest: c.formId || c.formJob ? { kind: 'form' } : { kind: 'site', path: String(a.path || c.path || '').split('?')[0] },
      creative: v, text: String(a.text || ''), headlines: (a.headlines || []).filter(Boolean).map(String), description: String(a.description || ''), cta: a.cta || S.cta || '',
      why: String(a.why || c.why || j.why || ''), from: j.notBefore || '', until: S.endTime || '' };
  }
  if (j.b2b && j.b2b.campaign) {
    const c = j.b2b.campaign;
    return { kind: 'ad', title: shortName(c.adName || c.name), name: c.adName || c.name, city: 'România', cityShort: 'RO', budget: Number(c.budget) || 0, inCampaign: 1, campaign: c.name, adset: c.adsetName || '',
      newCampaign: true, audience: { women: false, ages: c.ages || [], km: 0 }, dest: { kind: 'form' }, creative: picture(c.image) ? { type: 'image', src: picture(c.image) } : null,
      text: String(c.text || ''), headlines: (c.headlines || []).filter(Boolean).map(String), description: String(c.description || ''), cta: c.cta || '', why: String(j.why || ''), from: j.notBefore || '', until: '' };
  }
  const changes = Array.isArray(j.actions) ? j.actions.map(actionLine) : Object.keys(OTHER).filter((k) => j[k]).map((k) => OTHER[k]);
  return { kind: 'changes', title: String(j.why || j.id), changes, why: String(j.why || ''), from: j.notBefore || '' };
}
function labelOf(j, r) {
  const p = j && proposalsOf(j).find((x) => x.id === r.id);
  if (!p) return '';
  const v = viewOf(j, p, {}, {});
  return v.kind === 'ad' ? [v.cityShort, v.title.replace(/\s*·\s*/g, ' '), v.budget ? v.budget + ' lei/zi' : ''].filter(Boolean).join(', ') : v.title.slice(0, 80);
}
// an approved one: on Meta, being made, or refused (Meta's words); read from the record itself (its job, campaign and ad),
// so one whose job has since left the code still says what happened
function stateOf(r, once, from) {
  if (r.status !== 'approved') return { state: r.status === 'pending' ? 'waiting' : r.status };
  const m = made(once, { id: r.job }, r);
  if (m) return { state: 'made', adId: m === 'done' ? '' : String(m) };
  const st = (once.site || {})[r.job] || {}, sc = st[r.campaign] || {};
  const ME = require('./meta-error'); // never Meta's raw words on a page
  if ((once.done || {})[r.job]) {
    const end = (once.log || []).filter((e) => e.job === r.job && e.expired).pop();
    return { state: 'error', error: ME.action((end && end.why) || sc.error || 'nu s-a putut face'), final: true };
  }
  const last = st.lastError && Date.parse(st.lastError.at) >= Date.parse(r.decidedAt || 0) ? st.lastError.why : '';
  if (last) return { state: 'error', error: ME.action(last) };
  // approved, its moment not come yet (notBefore): it starts then, on its own
  return from && Date.parse(from) > Date.now() ? { state: 'scheduled', from } : { state: 'publishing' };
}

// His page: what waits (oldest first) and what he decided (newest first). opts.silent: he sees them, nothing rings.
async function list(opts) {
  const o = opts || {};
  const { doc, jobs, once } = await sync({ silent: !!o.silent, tell: o.tell });
  let defaults = {};
  try { defaults = await require('./meta-ads').loadDefaults(readJSON); } catch (e) { /* the usual radius */ }
  const byId = new Map(jobs.map((j) => [j.id, j]));
  const items = Object.values(doc.items).map((r) => {
    const j = byId.get(r.job), p = j && proposalsOf(j).find((x) => x.id === r.id);
    const v = j && p ? viewOf(j, p, once, defaults) : { kind: 'gone', title: shortName(r.ad || r.job) };
    return Object.assign(v, { id: r.id, job: r.job, fp: r.fp, status: r.status, at: r.at, redone: r.redone || '', decidedAt: r.decidedAt || '', byName: r.byName || '', note: r.note || '' }, stateOf(r, once, j && j.notBefore));
  });
  const waiting = items.filter((x) => x.status === 'pending' && x.kind !== 'gone').sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const decided = items.filter((x) => x.status !== 'pending').sort((a, b) => String(b.decidedAt).localeCompare(String(a.decidedAt))).slice(0, 30);
  return { waiting, decided, count: waiting.length };
}
const count = async () => (await list({})).count;

// His decision on cards: items [{ id, fp }] (fp: the version he saw; a yes needs it to be the one that would go live).
// what: approve | reject | change | undo (a rejected one or a change asked: back to waiting). → { done, changed, jobs }
async function decide(items, what, note, who) {
  if (!['approve', 'reject', 'change', 'undo'].includes(what)) throw Object.assign(new Error('invalid_action'), { status: 400 });
  const want = new Map((Array.isArray(items) ? items : []).slice(0, 100).map((x) => [String((x && x.id) || ''), String((x && x.fp) || '')]).filter(([id]) => /^[0-9a-f]{12}$/.test(id)));
  if (!want.size) throw Object.assign(new Error('invalid_items'), { status: 400 });
  await sync({ tell: false }); // the code's latest first: a card whose content changed since he looked is not decided blind
  const now = new Date().toISOString(), w = { id: (who && who.id) || '', name: (who && who.name) || '' };
  const STATUS = { approve: 'approved', reject: 'rejected', change: 'change' };
  const out = { done: [], changed: [], jobs: [] };
  await update((d) => {
    out.done = []; out.changed = []; out.jobs = [];
    for (const [id, fp] of want) {
      const r = d.items[id];
      if (!r) { out.changed.push(id); continue; }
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

module.exports = { KEY, proposalsOf, idOf, made, load, sync, gate, due, list, count, decide, viewOf, shortName };
