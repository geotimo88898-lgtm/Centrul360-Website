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

const startOf = (l) => Math.max(Date.parse(l.createdAt || '') || 0, ...(l.forms || []).map((f) => Date.parse(f.sentAt || f.at || '') || 0));

async function run() {
  const now = Date.now();
  const leads = (await readJSON('data/leads.json', [])) || [];
  const open = leads.filter((l) => {
    if (!l || l.source !== 'facebook' || /^aparate\b/i.test(String(l.interest || ''))) return false;
    // her newest form (5.12: a lead already in the Pipeline who filled a form again had an old createdAt and was never
    // looked at): the clock starts at that form; only the lines written since count
    const at = startOf(l);
    if (!at || now - at < WAIT || now - at > DAY) return false;
    // a line since then (sent, or why not) is final, except „the offer is only in the other city”, which the form's city
    // can now settle (workflows.welcome): tried again under the 3 tries
    return !(l.activities || []).some((a) => a.author === 'WhatsApp automat' && Date.parse(a.at || '') >= at - 60e3 && !/oferta e doar în/.test(a.text || ''));
  });
  if (!open.length) return { skipped: true };
  const st = (await readJSON(KEY, {})) || {};
  st.leads = st.leads || {};
  // v2 (5.12: a TM laba gâștei lead got nothing and no line in 3 tries: the lead's lock held each try back silently).
  // The leads left without a message get their 3 tries again once, now under the net's own lock.
  if (st.v !== 2) { for (const k of Object.keys(st.leads)) if (!st.leads[k].sent) delete st.leads[k]; st.v = 2; }
  // v3 (5.12 evening: a new lead whose first try met a lock left behind was taken as „sent before” and dropped): those again
  if (st.v !== 3) { for (const k of Object.keys(st.leads)) if (st.leads[k].sent === 'înainte') delete st.leads[k]; st.v = 3; }
  let tried = 0;
  for (const l of open) {
    // a form filled again is its own entry (the id and when, in base 36), so a lead done on an earlier day is looked at again
    const at = startOf(l), k = String(l.id).slice(0, 8) + (at > (Date.parse(l.createdAt || '') || 0) + 60e3 ? '@' + at.toString(36) : ''), s = st.leads[k] || {};
    if (s.sent || (s.tries || 0) >= 3) continue;
    tried++;
    try {
      // the first try under the usual lock; after that under the net's own lock, so a lock left behind with nothing sent
      // (no line on her) cannot hold her back again
      const r = await require('./workflows').welcome(l, s.tries ? { source: 'facebook', lock: 'net' } : { source: 'facebook' });
      // nothing sent and no reason: every template of her offer had gone to her before (a returning lead, the lock per lead
      // and template): done, not a failure
      // (only for a returning lead: a new one with nothing sent and no reason is a lock left behind, tried again under the net's lock)
      const before = !r.sent && (r.already > 0 || (!r.why && at > (Date.parse(l.createdAt || '') || 0) + 60e3));
      st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, at: new Date().toISOString(), sent: r.sent || (before ? 'înainte' : 0), why: r.sent || before ? '' : r.why || 'nu a plecat' });
      if (!st.leads[k].sent && st.leads[k].tries >= 3) await noteOn(l.id, st.leads[k].why);
    } catch (e) { st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, error: String(e.message).slice(0, 160) }); }
  }
  if (!tried) return { skipped: true };
  st.checkedAt = new Date().toISOString();
  await writeJSON(KEY, st);
  return st;
}

module.exports = { run, KEY };
