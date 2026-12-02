// /api/ads-transit: Admin → Transit reclame (portal-transit.js), the owner's yes before a new ad goes on Meta (the owner,
// 2.12). The rules and the shape of a proposal: api/_lib/ads-transit.js.
//   GET                                   { waiting, decided, count }: his page (a look tells nobody anything)
//   GET ?count=1                          { count }: the number on the menu
//   POST { action: 'approve', items: [{ id, fp }] }   his yes: written down; nothing is made in this request, the
//                                         5-minute clock makes it (api/ads-site-tick.js, inside the Worker's scheduled event)
//   POST { action: 'reject', items }      never made
//   POST { action: 'change', items, note } not made as it is; the note is for Claude
//   POST { action: 'undo', items }        a rejected one, or a change he asked: back to waiting (409 job_done: its job is
//                                         already done, nothing of it comes back)
//   POST { action: 'seen', items }        his page on screen (sent by the page itself, from this site): the cards he has in
//                                         front of him count as told, his phone doesn't ring for them (his own session only)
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
// a request of this site's own page (a link or a form elsewhere can't make one): the browser says same-origin, or (an
// older browser, no Sec-Fetch-Site) its Origin is this host
function sameOrigin(req) {
  const h = req.headers || {};
  const site = String(h['sec-fetch-site'] || '');
  if (site) return site === 'same-origin';
  try { return !!h.origin && new URL(String(h.origin)).host === String(h['x-forwarded-host'] || h.host || ''); } catch (e) { return false; }
}
async function whoIs(session) {
  if (session.employeeId === 'admin') return { id: 'admin', name: 'Admin' };
  const e = ((await readJSON('data/employees.json', [])) || []).find((x) => x && x.id === session.employeeId);
  return { id: session.employeeId, name: (e && String(e.name || '').split(/\s+/)[0]) || '' };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET' && fromClaude(req)) { res.status(200).json(Object.assign({ ok: true }, await T.list())); return; }
    const session = await requireAdmin(req, res);
    if (!session) return;
    if (req.method === 'GET') {
      if (req.query && req.query.count) { res.status(200).json({ ok: true, count: await T.count() }); return; }
      res.status(200).json(Object.assign({ ok: true }, await T.list()));
      return;
    }
    if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const action = String(b.action || ''), note = String(b.note || '').trim();
    if (action === 'seen') {
      if (!sameOrigin(req)) { res.status(403).json({ error: 'forbidden' }); return; }
      // the people his phone rings for (_lib/wait-push.js): another admin looking at the page tells him nothing
      const owners = new Set(['admin'].concat(await require('./_lib/notify').ownerIds({ readJSON })));
      const r = owners.has(session.employeeId) ? await T.seen(b.items) : null;
      res.status(200).json({ ok: true, seen: !!r });
      return;
    }
    if (action === 'change' && note.length < 2) { res.status(400).json({ error: 'missing_note' }); return; }
    const r = await T.decide(b.items, action, note, await whoIs(session));
    // stale: cards whose ad changed since he looked (not decided: he sees the new version); what he approved is made by
    // the 5-minute clock (its cards say „Se publică” until then)
    res.status(200).json(Object.assign({ ok: true, done: r.done, stale: r.changed }, await T.list()));
  } catch (err) {
    if (err && err.status) { res.status(err.status).json({ error: err.message }); return; }
    console.error('ads-transit:', err && err.message);
    res.status(500).json({ error: 'server_error' });
  }
};

module.exports.config = { maxDuration: 60 };
