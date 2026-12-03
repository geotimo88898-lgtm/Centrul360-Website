// Google Ads without Google Cloud (30.11: the owner couldn't tell which Google account owns YouTube's Cloud project, so
// the API stayed off there): a Google Ads script, pasted once in the clinic's account (Google Ads → Instrumente → Acțiuni
// în bloc → Scripturi) and run every hour, carries the account's numbers here and Claude's changes there. Nothing to
// approve at Google: the script runs inside the account, as the person who pasted it.
//  - GET /api/gads-bridge?k=<key>&a=<customer id>: this run's work: the changes to make (the gads jobs of
//    api/_lib/ads-once.js not made yet; `{cid}` in their resource names becomes the account's id, `{made:<job>:<n>}` the
//    n-th result of an earlier job, which must be done and ok first: opsOf) and the questions to answer (REPORTS below,
//    plus the read-only questions queued through claude-report what=gaql).
//  - POST /api/gads-bridge?k=<key> { claim } before a change (claimed once, atomically: a run cut short never makes it
//    twice, and the API path in ads-once.js claims the same way), { results } right after it, { account, reports, asks }
//    at the end of the run.
//  - The key: made from the portal's secret (PORTAL_SECRET), so it is the same on every request and never stored; written
//    into the script Integrări → Google Ads gives to copy (admins only). A new KEY_LABEL means pasting the script again.
// data/gads-bridge.json { seen: { at, account, v } }, data/gads-bridge-state.json { at, account, v,
// reports: { id: { rows } | { error } }, asks: { id: { query, at, rows | error } } }, data/gads-bridge-jobs.json
// { claimed: { id: { at, by } }, done: { id: { at, by, ok, results, errors } } }, data/gads-bridge-asks.json [{ id, query, at }],
// data/gads-claim/<job id> (the lock).

const crypto = require('crypto');
const { readJSON, writeJSON, createOnce } = require('./store');

const KEY_DOC = 'data/gads-bridge.json';
const KEY_LABEL = 'gads-bridge-1';
const STATE_DOC = 'data/gads-bridge-state.json';
const JOBS_DOC = 'data/gads-bridge-jobs.json';
const ASKS_DOC = 'data/gads-bridge-asks.json';
const VERSION = 1; // the script's version (an older one pasted still works; Integrări says to paste the new one)
const ORIGIN = () => String(process.env.ADMIN_PUBLIC_ORIGIN || 'https://admin.centrul360.com').replace(/\/+$/, '');

// the questions every run answers (the same list the API path asks, claude-report.js)
const REPORTS = [
  { id: 'customer', max: 1, query: 'SELECT customer.id, customer.descriptive_name, customer.currency_code, customer.time_zone, customer.auto_tagging_enabled, customer.status, customer.conversion_tracking_setting.conversion_tracking_id FROM customer' },
  { id: 'campaigns', max: 200, query: "SELECT campaign.id, campaign.name, campaign.status, campaign.serving_status, campaign.advertising_channel_type, campaign.bidding_strategy_type, campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'" },
  { id: 'perf30', max: 200, query: 'SELECT campaign.id, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date DURING LAST_30_DAYS' },
  { id: 'today', max: 200, query: 'SELECT campaign.id, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions, metrics.conversions_value FROM campaign WHERE segments.date DURING TODAY' },
  { id: 'days', max: 31, query: 'SELECT segments.date, metrics.cost_micros, metrics.clicks, metrics.impressions, metrics.conversions, metrics.conversions_value FROM customer WHERE segments.date DURING LAST_14_DAYS' },
  { id: 'conversions', max: 100, query: "SELECT conversion_action.id, conversion_action.name, conversion_action.status, conversion_action.type, conversion_action.category, conversion_action.primary_for_goal, conversion_action.counting_type, conversion_action.tag_snippets FROM conversion_action WHERE conversion_action.status != 'REMOVED'" },
  { id: 'billing', max: 20, query: 'SELECT billing_setup.id, billing_setup.status FROM billing_setup' },
  { id: 'terms', max: 200, query: 'SELECT search_term_view.search_term, campaign.name, metrics.clicks, metrics.impressions, metrics.cost_micros, metrics.conversions FROM search_term_view WHERE segments.date DURING LAST_7_DAYS ORDER BY metrics.cost_micros DESC LIMIT 200' },
];

const digits = (x) => String(x || '').replace(/\D/g, '');
const now = () => new Date().toISOString();
const safeId = (id) => String(id || '').replace(/[^\w.-]/g, '').slice(0, 100);

// ---------------------------------------------------------------- the key
// none without the portal's secret (a key made from an empty secret would be guessable)
const bridgeKey = () => (process.env.PORTAL_SECRET ? crypto.createHmac('sha256', process.env.PORTAL_SECRET).update(KEY_LABEL).digest('hex').slice(0, 48) : '');
function checkKey(k) {
  const want = bridgeKey();
  const a = Buffer.from(want), b = Buffer.from(String(k || ''));
  return !!want && a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------------------------------------------------------------- the script the owner pastes (ES5, as Google Ads runs it)
function script(key) {
  return [
    '// Centrul360: Google Ads <-> admin. Lipit o singură dată în contul clinicii (Instrumente → Acțiuni în bloc → Scripturi),',
    '// rulează din oră în oră: trimite cifrele contului în admin și face schimbările hotărâte acolo. Nu schimba nimic aici.',
    "var ADMIN = '" + ORIGIN() + "/api/gads-bridge';",
    "var KEY = '" + key + "';",
    'var V = ' + VERSION + ';',
    '',
    'function main() {',
    '  var acct = AdsApp.currentAccount();',
    '  var account = { id: acct.getCustomerId(), name: acct.getName(), currency: acct.getCurrencyCode(), timeZone: acct.getTimeZone() };',
    "  var plan = call('get', '&a=' + encodeURIComponent(account.id) + '&v=' + V, null);",
    "  if (!plan || !plan.ok) { Logger.log('Adminul n-a răspuns: ' + JSON.stringify(plan)); return; }",
    '  var jobs = plan.jobs || [];',
    '  for (var i = 0; i < jobs.length; i++) {',
    '    var j = jobs[i];',
    "    var c = call('post', '', { claim: j.id, account: account, v: V });",
    '    if (!c || !c.ok || !c.claimed) continue;',
    '    var res;',
    '    try {',
    '      var rs = AdsApp.mutateAll(j.ops, { partialFailure: false });',
    '      var ok = true, made = [], errs = [];',
    '      for (var k = 0; k < rs.length; k++) {',
    '        if (rs[k].isSuccessful()) made.push(rs[k].getResourceName());',
    "        else { ok = false; errs.push((rs[k].getErrorMessages() || []).join('; ')); }",
    '      }',
    '      res = { ok: ok, results: made, errors: errs };',
    '    } catch (e) { res = { ok: false, results: [], errors: [String(e)] }; }',
    '    var r = {}; r[j.id] = res;',
    "    call('post', '', { results: r, account: account, v: V });",
    "    Logger.log('Schimbare ' + j.id + ': ' + (res.ok ? 'făcută' : 'refuzată: ' + res.errors.join(' | ')));",
    '  }',
    '  var out = { account: account, v: V, reports: {}, asks: {} };',
    '  var qs = (plan.reports || []).concat(plan.asks || []);',
    '  for (var q = 0; q < qs.length; q++) {',
    '    var rows = [];',
    '    try {',
    '      var it = AdsApp.search(qs[q].query);',
    '      while (it.hasNext() && rows.length < (qs[q].max || 500)) rows.push(it.next());',
    '      (qs[q].ask ? out.asks : out.reports)[qs[q].id] = { rows: rows };',
    '    } catch (e) { (qs[q].ask ? out.asks : out.reports)[qs[q].id] = { error: String(e).slice(0, 400) }; }',
    '  }',
    "  var done = call('post', '', out);",
    "  Logger.log(done && done.ok ? 'Trimis în admin.' : 'Adminul n-a primit cifrele: ' + JSON.stringify(done));",
    '}',
    '',
    'function call(method, extra, body) {',
    '  try {',
    '    var o = { method: method, muteHttpExceptions: true };',
    "    if (body) { o.contentType = 'application/json'; o.payload = JSON.stringify(body); }",
    "    var r = UrlFetchApp.fetch(ADMIN + '?k=' + KEY + extra, o);",
    "    return JSON.parse(r.getContentText() || '{}');",
    "  } catch (e) { Logger.log('admin: ' + e); return null; }",
    '}',
    '',
  ].join('\n');
}

// ---------------------------------------------------------------- the jobs (shared with the API path, ads-once.js)
async function jobsDoc() { const d = (await readJSON(JOBS_DOC, {})) || {}; return { claimed: d.claimed || {}, done: d.done || {} }; }
// a change is made once: whoever gets the lock (the script here, or the API path) makes it
async function claim(id, by) {
  id = safeId(id);
  if (!id) return false;
  const got = await createOnce('data/gads-claim/' + id, (by || '') + ' ' + now());
  if (!got) return false;
  const d = await jobsDoc();
  d.claimed[id] = { at: now(), by: by || '' };
  await writeJSON(JOBS_DOC, d);
  return true;
}
async function finish(id, by, r) {
  id = safeId(id);
  const d = await jobsDoc();
  d.done[id] = { at: now(), by: by || '', ok: !!(r && r.ok), results: (r && r.results) || [], errors: (r && r.errors) || [] };
  await writeJSON(JOBS_DOC, d);
}
// a job's operations, `{cid}` made the account's id. A later job may name what an earlier one made: {made:<job id>:<n>} is
// that job's n-th result (its n-th operation: all or none, so result n is operation n). Until that job is done and ok, or
// while its builder fails: null, it waits. [] is a job with nothing left to do (its builder found nothing, e.g. a promotion
// once the offer is over): never served, ads-once.js closes it. The API path (ads-once.js) reads it the same way, `{cid}`
// kept for google-ads.js
const MADE = /\{made:([\w.-]+):(\d+)\}/g;
function opsOf(j, done, cid) {
  let miss = false, s;
  try { s = JSON.stringify(j.gads.ops); } catch (e) { console.error('gads-bridge: ' + j.id + ': ' + e.message); return null; }
  s = String(s || '[]').split('{cid}').join(cid).replace(MADE, (m, id, n) => {
    const r = (done || {})[id];
    const x = r && r.ok && Array.isArray(r.results) ? r.results[Number(n)] : '';
    if (!x) miss = true;
    return x ? JSON.stringify(String(x)).slice(1, -1) : m;
  });
  const ops = miss ? null : JSON.parse(s);
  return Array.isArray(ops) ? ops : null;
}
// a picture a job uploads (gads-push.js imgOps: {img:<file>} as an image asset's data, the file in brand_asset/ads/): its bytes,
// base64, read from the site when the job is served, so nothing big sits in the code. null while one of them can't be read as
// a picture (the job waits: e.g. right after a deploy, before the files are on the site); ops with none: as they are
const SITE_ADS = 'https://www.centrul360.com/brand_asset/ads/';
const IMG = /\{img:([\w.-]+)\}/g;
const isPic = (b) => b.length > 8 && ((b[0] === 0xff && b[1] === 0xd8) || (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47));
// A YouTube video an ad plays ({ytv:<key>}: yt-ad-videos.js, uploaded unlisted by /api/ai-media yt-upload): its id, read
// here too; null while it isn't uploaded or YouTube keeps it private (the job waits, as for a picture)
async function withMedia(ops) {
  if (!Array.isArray(ops)) return ops;
  let s = JSON.stringify(ops);
  const YA = require('./yt-ad-videos');
  if (YA.keysIn(s).length) {
    try { s = await YA.fill(s); } catch (e) { return null; }
    if (s == null) return null;
    ops = JSON.parse(s);
  }
  const files = [...new Set([...s.matchAll(IMG)].map((m) => m[1]))];
  if (!files.length) return ops;
  const got = {};
  for (const f of files) {
    try {
      const r = await fetch(SITE_ADS + encodeURIComponent(f));
      if (!r.ok) return null;
      const b = Buffer.from(await r.arrayBuffer());
      if (!isPic(b) || b.length > 5e6) return null; // Google's limit is 5.120 KB; a page in place of the file is not a picture
      got[f] = b.toString('base64');
    } catch (e) { return null; }
  }
  return JSON.parse(s.replace(IMG, (m, f) => got[f]));
}
// the gads jobs nobody has claimed yet, their `{cid}` made the account's id. One with transit (Admin → Transit reclame)
// only once the owner approved it, exactly as it is (_lib/ads-transit.js gate, a look only): until then, or rejected, the
// script never sees it; a Transit store that can't be read gives none of them
// (opts.media: their pictures read in, for the script; a job whose pictures can't be read now is left for the next run)
async function pendingJobs(account, opts) {
  const { JOBS } = require('./ads-once');
  const [d, once] = await Promise.all([jobsDoc(), readJSON('data/ads-once.json', {}).then((x) => x || {})]);
  const cid = digits(account);
  const G = JOBS.some((j) => j.gads && j.transit) ? await require('./ads-transit').gate(JOBS, once, { peek: true }) : null;
  const list = JOBS.filter((j) => j.gads && !(once.done || {})[j.id] && !d.claimed[j.id] && !d.done[j.id] && !(j.notBefore && Date.now() < Date.parse(j.notBefore)) && (!j.transit || (G && G.runnable(j))))
    .map((j) => ({ id: j.id, why: j.why || '', ops: opsOf(j, d.done, cid) })).filter((j) => j.ops && j.ops.length);
  if (!(opts && opts.media)) return list;
  const out = [];
  for (const j of list) { const ops = await withMedia(j.ops); if (ops && ops.length) out.push(Object.assign(j, { ops })); }
  return out;
}

// ---------------------------------------------------------------- the questions
async function asks() { return ((await readJSON(ASKS_DOC, [])) || []).filter((a) => a && a.id && a.query); }
// a read-only question for the next run (the same question once; at most 20 waiting)
async function ask(query) {
  const q = String(query || '').trim();
  const id = 'q' + crypto.createHash('sha256').update(q).digest('hex').slice(0, 12);
  const list = await asks();
  if (!list.some((a) => a.id === id)) { list.push({ id, query: q, at: now() }); await writeJSON(ASKS_DOC, list.slice(-20)); }
  return id;
}

// ---------------------------------------------------------------- the script's calls
async function plan(account, v) {
  await writeJSON(KEY_DOC, { seen: { at: now(), account: String(account || '').slice(0, 20), v: Number(v) || 0 } }, { quiet: true });
  // the API path, when it works, makes the changes itself (ads-once.js); the script then only reports
  const GA = require('./google-ads');
  const st = await GA.summary().catch(() => ({}));
  // (3.12: the Cloud login may see another account than the clinic's; the API takes over only on the clinic's own account)
  const apiOk = !!(st.connected && st.customerId && st.check && st.check.ok) && String(st.customerId).replace(/\D/g, '') === String(account || '').replace(/\D/g, '');
  return { ok: true, at: now(), jobs: apiOk ? [] : await pendingJobs(account, { media: true }), reports: REPORTS, asks: (await asks()).map((a) => ({ id: a.id, query: a.query, max: 500, ask: true })) };
}
async function receive(body) {
  body = body || {};
  const account = body.account || {};
  const by = 'script ' + String(account.id || '');
  // only a change this run may make now (the same list plan() gives: a transit one he hasn't approved is never claimed)
  if (body.claim) return { ok: true, claimed: (await pendingJobs(account.id)).some((j) => j.id === safeId(body.claim)) && (await claim(body.claim, by)) };
  if (body.results && typeof body.results === 'object') {
    for (const [id, r] of Object.entries(body.results)) await finish(id, by, r);
    return { ok: true };
  }
  if (body.reports || body.asks) {
    const prev = (await readJSON(STATE_DOC, {})) || {};
    const pending = await asks();
    const answered = Object.assign({}, prev.asks || {});
    for (const [id, r] of Object.entries(body.asks || {})) {
      const a = pending.find((x) => x.id === id);
      answered[id] = Object.assign({ query: a ? a.query : (answered[id] || {}).query || '', at: now() }, r && r.error ? { error: String(r.error).slice(0, 400) } : { rows: (r && r.rows) || [] });
    }
    // only the latest 30 answers are kept
    const keep = Object.entries(answered).sort((x, y) => String(y[1].at).localeCompare(String(x[1].at))).slice(0, 30);
    await writeJSON(STATE_DOC, { at: now(), account, v: Number(body.v) || 0, reports: body.reports || {}, asks: Object.fromEntries(keep) });
    if (Object.keys(body.asks || {}).length) await writeJSON(ASKS_DOC, pending.filter((a) => !(body.asks || {})[a.id]));
    return { ok: true };
  }
  return { ok: false, error: 'empty' };
}

// ---------------------------------------------------------------- what the admin and the report see
async function summary() {
  const [k, state, jobs, waiting] = await Promise.all([readJSON(KEY_DOC, {}).then((x) => x || {}), readJSON(STATE_DOC, {}).then((x) => x || {}), jobsDoc(), asks()]);
  return { seen: k.seen || null, version: VERSION, state: state.at ? state : null, jobs, asksWaiting: waiting.length };
}
// Integrări → Google Ads: the script to copy (with its key: admins only) and its last run
async function card() {
  const [d, st] = await Promise.all([readJSON(KEY_DOC, {}).then((x) => x || {}), readJSON(STATE_DOC, {}).then((x) => x || {})]);
  const key = bridgeKey();
  return { script: key ? script(key) : '', seen: d.seen || null, version: VERSION, old: !!(d.seen && d.seen.v && d.seen.v < VERSION),
    account: st.account && st.account.id ? { id: String(st.account.id), name: String(st.account.name || '') } : null, reportedAt: st.at || '' };
}

module.exports = { REPORTS, VERSION, checkKey, script, claim, finish, jobsDoc, opsOf, withMedia, pendingJobs, ask, asks, plan, receive, summary, card };
