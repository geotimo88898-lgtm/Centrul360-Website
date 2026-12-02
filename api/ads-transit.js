// /api/ads-transit: Admin → Transit reclame (portal-transit.js), the owner's yes before a new ad goes on Meta (the owner,
// 2.12). The rules and the shape of a proposal: api/_lib/ads-transit.js.
//   GET                                   { waiting, decided, count }: his page (what he sees there counts as told: no ring)
//   GET ?count=1                          { count }: the number on the menu
//   POST { action: 'approve', items: [{ id, fp }] }   his yes: the job of each runs at once (api/_lib/ads-once.js run, those
//                                         jobs only); the answer says what is on Meta and what is still being made (the minute
//                                         clock finishes it, api/ads-site-tick.js)
//   POST { action: 'reject', items }      never made
//   POST { action: 'change', items, note } not made as it is; the note is for Claude
//   POST { action: 'undo', items }        a rejected one, or a change he asked: back to waiting
// Who: the owner, an admin's own session (an account preview is never an admin). Claude reads it, GET only, with
// "Authorization: Bearer <CREATIVE_SSO_SECRET>" (as api/ads-publish.js): the changes he asked and their notes. Only he decides.

const crypto = require('crypto');
const { requireAdmin } = require('./_lib/auth');
const { readJSON } = require('./_lib/store');
const T = require('./_lib/ads-transit');

function fromClaude(req) {
  const secret = process.env.CREATIVE_SSO_SECRET || '';
  const header = String((req.headers && req.headers.authorization) || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!secret || !token) return false;
  return crypto.timingSafeEqual(crypto.createHash('sha256').update(token).digest(), crypto.createHash('sha256').update(secret).digest());
}
// the run after the answer, when his yes takes longer than the answer may wait (the Worker keeps it going: waitUntil)
function keepAlive(p) {
  try { const c = globalThis[Symbol.for('@vercel/request-context')]; const ctx = c && typeof c.get === 'function' ? c.get() : null; if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(p); } catch (e) { /* it runs on its own */ }
}
const sleep = (ms, v) => new Promise((ok) => setTimeout(() => ok(v), ms));
async function whoIs(session) {
  if (session.employeeId === 'admin') return { id: 'admin', name: 'Admin' };
  const e = ((await readJSON('data/employees.json', [])) || []).find((x) => x && x.id === session.employeeId);
  return { id: session.employeeId, name: (e && String(e.name || '').split(/\s+/)[0]) || '' };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET' && fromClaude(req)) { res.status(200).json(Object.assign({ ok: true }, await T.list({ tell: false }))); return; }
    const session = await requireAdmin(req, res);
    if (!session) return;
    if (req.method === 'GET') {
      if (req.query && req.query.count) { res.status(200).json({ ok: true, count: await T.count() }); return; }
      res.status(200).json(Object.assign({ ok: true }, await T.list({ silent: true })));
      return;
    }
    if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const action = String(b.action || ''), note = String(b.note || '').trim();
    if (action === 'change' && note.length < 2) { res.status(400).json({ error: 'missing_note' }); return; }
    const r = await T.decide(b.items, action, note, await whoIs(session));
    let ran = null;
    if (action === 'approve' && r.jobs.length) {
      // the clock running the jobs right then holds them a moment: asked again for half a minute, then the minute clock
      const AO = require('./_lib/ads-once');
      const p = (async () => {
        for (let i = 0; i < 8; i++) { const x = await AO.run({ only: r.jobs }); if (!x || x.skipped !== 'running') return x; await sleep(4000); }
        return { skipped: 'running' };
      })().catch((e) => { console.error('ads-transit run:', e.message); return { error: 'run_failed' }; });
      keepAlive(p);
      ran = await Promise.race([p, sleep(25e3, { later: true })]);
    }
    const brief = ran ? { changed: ran.changed || 0, failed: ran.failed || 0, skipped: ran.skipped || '', later: !!ran.later, error: ran.error || '' } : null;
    // stale: cards whose ad changed since he looked (not decided: he sees the new version)
    res.status(200).json(Object.assign({ ok: true, done: r.done, stale: r.changed, ran: brief }, await T.list({ silent: true })));
  } catch (err) {
    if (err && err.status) { res.status(err.status).json({ error: err.message }); return; }
    console.error('ads-transit:', err && err.message);
    res.status(500).json({ error: 'server_error' });
  }
};

module.exports.config = { maxDuration: 60 };
