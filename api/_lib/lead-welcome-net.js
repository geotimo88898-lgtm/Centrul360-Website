// The safety net for the new-lead message (4.12 evening: a lead from the B3 iPad form came in at 21:39 and nothing was written
// on her at all, no message and no reason; 3.12 had the same). Every minute: a Facebook form lead of the last 24 hours, at
// least 3 minutes old, with no line at all from „WhatsApp automat” (neither sent nor a reason) gets the message her form
// sends now (workflows.welcome, the usual lock: if the first one did go, it is not sent twice), at most 3 tries per lead.
// A machine sale (Aparate) never. data/lead-welcome-net.json: lead ids (8 characters), tries and reasons only.
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/lead-welcome-net.json';
const DAY = 864e5, WAIT = 3 * 60e3;

// after the last try, a line on her says so (never silent): the desk sees it in her history and writes by hand
async function noteOn(id, why) {
  const leads = (await readJSON('data/leads.json', [])) || [];
  const l = leads.find((x) => x.id === id);
  if (!l) return;
  const text = 'Niciun mesaj automat de lead nou după 3 încercări: ' + (why || 'nu a plecat') + '. Scrie-i de mână.';
  if ((l.activities || []).some((a) => a.text === text)) return;
  (l.activities = l.activities || []).push({ id: 'net' + Date.now().toString(36), type: 'note', text, author: 'WhatsApp automat', at: new Date().toISOString() });
  await writeJSON('data/leads.json', leads);
}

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
  // v2 (5.12: a TM laba gâștei lead got nothing and no line in 3 tries: the lead's lock held each try back silently).
  // The leads left without a message get their 3 tries again once, now under the net's own lock.
  if (st.v !== 2) { for (const k of Object.keys(st.leads)) if (!st.leads[k].sent) delete st.leads[k]; st.v = 2; }
  let tried = 0;
  for (const l of open) {
    const k = String(l.id).slice(0, 8), s = st.leads[k] || {};
    if (s.sent || (s.tries || 0) >= 3) continue;
    tried++;
    try {
      // the first try under the usual lock; after that under the net's own lock, so a lock left behind with nothing sent
      // (no line on her) cannot hold her back again
      const r = await require('./workflows').welcome(l, s.tries ? { source: 'facebook', lock: 'net' } : { source: 'facebook' });
      st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, at: new Date().toISOString(), sent: r.sent || 0, why: r.sent ? '' : r.why || 'nu a plecat' });
      if (!r.sent && st.leads[k].tries >= 3) await noteOn(l.id, st.leads[k].why);
    } catch (e) { st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, error: String(e.message).slice(0, 160) }); }
  }
  if (!tried) return { skipped: true };
  st.checkedAt = new Date().toISOString();
  await writeJSON(KEY, st);
  return st;
}

module.exports = { run, KEY };
