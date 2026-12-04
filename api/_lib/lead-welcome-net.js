// The safety net for the new-lead message (4.12 evening: a lead from the B3 iPad form came in at 21:39 and nothing was written
// on her at all, no message and no reason; 3.12 had the same). Every minute: a Facebook form lead of the last 24 hours, at
// least 3 minutes old, with no line at all from „WhatsApp automat” (neither sent nor a reason) gets the message her form
// sends now (workflows.welcome, the usual lock: if the first one did go, it is not sent twice), at most 3 tries per lead.
// A machine sale (Aparate) never. data/lead-welcome-net.json: lead ids (8 characters), tries and reasons only.
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/lead-welcome-net.json';
const DAY = 864e5, WAIT = 3 * 60e3;

async function run() {
  const now = Date.now();
  const leads = (await readJSON('data/leads.json', [])) || [];
  const open = leads.filter((l) => {
    if (!l || l.source !== 'facebook' || /^aparate\b/i.test(String(l.interest || ''))) return false;
    const at = Date.parse(l.createdAt || '');
    if (!at || now - at < WAIT || now - at > DAY) return false;
    return !(l.activities || []).some((a) => a.author === 'WhatsApp automat');
  });
  if (!open.length) return { skipped: true };
  const st = (await readJSON(KEY, {})) || {};
  st.leads = st.leads || {};
  let tried = 0;
  for (const l of open) {
    const k = String(l.id).slice(0, 8), s = st.leads[k] || {};
    if (s.sent || (s.tries || 0) >= 3) continue;
    tried++;
    try {
      const r = await require('./workflows').welcome(l, { source: 'facebook' });
      st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, at: new Date().toISOString(), sent: r.sent || 0, why: r.sent ? '' : r.why || 'nu a plecat' });
    } catch (e) { st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, error: String(e.message).slice(0, 160) }); }
  }
  if (!tried) return { skipped: true };
  st.checkedAt = new Date().toISOString();
  await writeJSON(KEY, st);
  return st;
}

module.exports = { run, KEY };
