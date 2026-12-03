// Once (George, 3.12 seara: „dacă mai există leaduri care nu au primit mesajul de lead nou, trimite-le”): every Facebook
// form lead of 3.12 (Romania's day) that got no new-lead message that day gets it now, the same one her form sends
// (workflows.welcome: her offer's templates, from her clinic's number), under a lock of its own; a machine sale (Aparate)
// never. Run by the minute clock and the hourly ads clock; data/lead-welcome-catchup.json: lead ids, results, reasons only.
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/lead-welcome-catchup.json';
const FROM = '2026-12-02T22:00:00Z', TO = '2026-12-03T22:00:00Z';
const inDay = (t) => { const s = String(t || ''); return s >= FROM && s < TO; };
const welcomed = (l) => (l.activities || []).some((a) => a.author === 'WhatsApp automat' && /^WhatsApp de bun venit trimis/.test(a.text || '') && inDay(a.at));

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  st.leads = st.leads || {};
  const leads = (await readJSON('data/leads.json', [])) || [];
  const day = leads.filter((l) => l && l.source === 'facebook' && inDay(l.createdAt) && !/^aparate\b/i.test(String(l.interest || '')));
  let open = 0;
  for (const l of day) {
    const k = String(l.id).slice(0, 8), s = st.leads[k] || {};
    if (s.sent || (s.tries || 0) >= 3) continue;
    if (welcomed(l)) { st.leads[k] = Object.assign(s, { had: true }); continue; }
    open++;
    try {
      const r = await require('./workflows').welcome(l, { source: 'facebook', lock: 'catchup-0312' });
      st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, at: new Date().toISOString(), sent: r.sent || 0, ids: r.ids || [], why: r.sent ? '' : r.why || 'nu a plecat' });
    } catch (e) { st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, error: String(e.message).slice(0, 160) }); }
    await writeJSON(KEY, st);
  }
  st.checkedAt = new Date().toISOString();
  if (!open || Date.now() > Date.parse('2026-12-05T00:00:00Z')) st.done = st.checkedAt;
  await writeJSON(KEY, st);
  return st;
}

module.exports = { run, KEY };
