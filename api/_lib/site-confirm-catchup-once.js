// Once (5.12, George: „primesc mesaje clientele? că nu găsesc”): the site bookings with payment at the clinic got no WhatsApp
// at all since the pay step (the reminders flow took every online booking of several procedures for a package session).
// The flow is fixed (workflows.js, cond „package”); this sends the confirmation the flow should have sent, once, to each such
// booking still ahead: unpaid, online, made since 4.12, not cancelled, with no message of ours tied to it yet. The same
// template the flow picks (the site's „Confirm” version where Meta approved it), from her clinic's number, under the
// flow's own lock, so it never goes twice. data/site-confirm-catchup-once.json: booking ids (8 characters) and results only.
const { readJSON, writeJSON } = require('./store');
const KEY = 'data/site-confirm-catchup-once-v2.json';
const FROM = '2026-12-04T00:00:00Z';

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done || (st.tries || 0) >= 5) return { skipped: true };
  try { return await go(); } catch (e) { await writeJSON(KEY, { tries: (st.tries || 0) + 1, error: String(e && e.stack || e).slice(0, 600), at: new Date().toISOString() }); return { error: e.message }; }
}

async function go() {
  const WF = require('./workflows'), WT = require('./wa-templates'), WA = require('./whatsapp');
  const [appts, convos, tdoc, cfg, doc] = await Promise.all([readJSON('data/appointments.json', []), readJSON('data/whatsapp-conversations.json', []), WT.load(), WA.loadConfig(), WF.loadDoc()]);
  const wa = { tpls: tdoc.templates || [], cfg };
  const tied = new Set();
  for (const c of convos || []) for (const m of c.messages || []) if (m.appt && m.direction === 'out') tied.add(m.appt);
  const now = Date.now();
  const todo = (appts || []).filter((a) => a && a.online && !a.paidOnSite && a.status === 'programata' && String(a.createdAt || '') >= FROM && WF.apptStart(a) > now && !tied.has(a.id));
  const settings = doc.settings || {};
  const out = [];
  for (const a of todo) {
    const city = a.location;
    const base = (wa.tpls || []).find((t) => t.label === 'Reamintiri · Confirmare · ' + city);
    if (!base) { out.push({ id: String(a.id).slice(0, 8), why: 'fără șablonul de confirmare pentru ' + city }); continue; }
    const tid = WF.siteSwap(wa, base.id, { appointment: a }, city);
    const v = WF.vars({ appointment: a, lead: null, clients: [] }, settings);
    const key = WF.apptKey(a);
    const r = await WF.sendOnce('appt|' + a.id + '|' + key + '|' + base.id, () => WF.sendTemplate(wa, tid, city, a.clientPhone, v, { appt: a.id, akey: key }));
    out.push({ id: String(a.id).slice(0, 8), sent: !!r.sent, dup: !!r.dup, why: r.sent ? '' : (r.why || '') });
  }
  await writeJSON(KEY, { done: new Date().toISOString(), found: todo.length, out });
  return { found: todo.length, out };
}
module.exports = { run };
