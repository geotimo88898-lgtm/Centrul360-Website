// Once (George, 3.12 evening: „dacă îi poți trimite tu mesajul de Lead nou”): one Facebook lead of 3.12 did not get the
// automatic new-lead message; he asked for it to go now. That lead is found among the leads of that day by a print of the
// start of her first name (never the name itself here: the repository is public), only when exactly one lead matches and
// no welcome reached her that day; she gets the same message her form sends (workflows.welcome: her offer's „Se trimite
// singur la lead nou” templates, from her clinic's number), under a lock of its own (a lock left by a cut request does
// not hold it back). Then its delivery is read back (Meta's status, written by the WhatsApp webhook). Anything else
// (none or several match, she had it already): nothing is sent, the state says why.
// Run by the minute clock (api/leads-tick.js); data/lead-resend-once.json: ids, offer, reasons and statuses only.
const crypto = require('crypto');
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/lead-resend-once.json';
const FROM = '2026-12-02T22:00:00Z', TO = '2026-12-03T22:00:00Z'; // 3.12, Romania's day
const PRINT = 'fbc835d2c63c85a2'; // sha256 of the folded first four letters, 16 characters
const fold = (x) => String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const printOf = (w) => crypto.createHash('sha256').update(fold(w).slice(0, 4)).digest('hex').slice(0, 16);
const inDay = (t) => { const s = String(t || ''); return s >= FROM && s < TO; };
const nowISO = () => new Date().toISOString();

// her moment that day: created then, or a form of hers sent then
const dayOf = (l) => (inDay(l.createdAt) ? l.createdAt : ((l.forms || []).map((f) => f.sentAt || f.at).filter(inDay).pop() || ''));
const welcomed = (l, since) => (l.activities || []).some((a) => a.author === 'WhatsApp automat' && /^WhatsApp de bun venit trimis/.test(a.text || '') && String(a.at || '') >= since);

async function find() {
  const leads = (await readJSON('data/leads.json', [])) || [];
  const day = leads.filter((l) => l && !/^aparate\b/i.test(String(l.interest || '')) && (l.source === 'facebook' || (l.forms || []).length) && dayOf(l));
  const words = (l) => String(l.name || '').trim().split(/\s+/).filter(Boolean);
  let hits = day.filter((l) => words(l).length && printOf(words(l)[0]) === PRINT);
  if (!hits.length) hits = day.filter((l) => words(l).some((w) => printOf(w) === PRINT));
  return { hits, day: day.length };
}

async function statusOf(ids) {
  if (!ids || !ids.length) return [];
  const convos = (await readJSON('data/whatsapp-conversations.json', [])) || [];
  const out = [];
  for (const c of convos) for (const m of c.messages || []) if (ids.includes(m.id)) out.push({ id: String(m.id).slice(-12), status: m.status || '', error: m.error ? String(m.error).slice(0, 160) : undefined, errorCode: m.errorCode || undefined, at: m.timestamp || '' });
  return out;
}

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.phase === 'done' || st.phase === 'stopped') return { skipped: true };
  if (st.phase === 'sent') {
    const s = await statusOf(st.ids);
    st.status = s;
    st.checkedAt = nowISO();
    const final = s.length && s.every((x) => ['delivered', 'read', 'failed'].includes(x.status));
    if (final || Date.now() - Date.parse(st.sentAt) > 60 * 60e3) st.phase = 'done';
    await writeJSON(KEY, st);
    return st;
  }
  const { hits, day } = await find();
  const base = { at: nowISO(), leadsThatDay: day };
  if (hits.length !== 1) { await writeJSON(KEY, Object.assign(base, { phase: 'stopped', why: hits.length ? 'mai multe leaduri se potrivesc' : 'niciun lead nu se potrivește', matches: hits.map((l) => String(l.id).slice(0, 8)) })); return { stopped: true }; }
  const l = hits[0];
  const since = dayOf(l);
  // why she had none: what the automatic messages wrote on her that day, and how she came in (no name, no phone)
  const before = (l.activities || []).filter((a) => String(a.at || '') >= since && (a.author === 'WhatsApp automat' || ['created', 'returned'].includes(a.type)))
    .map((a) => ({ at: a.at, type: a.type, author: a.author || '', text: String(a.text || '').replace(/\+?\d[\d\s.-]{6,}\d/g, '…').slice(0, 200) }));
  const form = (l.forms || []).slice(-1)[0] || {};
  Object.assign(base, { lead: String(l.id).slice(0, 8), source: l.source, createdAt: l.createdAt, formId: form.id || '', campaignId: form.campaignId || '', adId: form.adId || '', interest: l.interest || '', location: l.location || '', stage: l.stage, before });
  if (welcomed(l, since)) { await writeJSON(KEY, Object.assign(base, { phase: 'stopped', why: 'a primit deja mesajul în ziua aceea' })); return { stopped: true }; }
  const r = await require('./workflows').welcome(l, { source: 'facebook', lock: 'resend-0312' });
  await writeJSON(KEY, Object.assign(base, { phase: r.sent ? 'sent' : 'stopped', sentAt: nowISO(), sent: r.sent, ids: r.ids, notes: r.notes, why: r.sent ? '' : r.why || 'nu a plecat' }));
  return r;
}

module.exports = { run, KEY, printOf };
