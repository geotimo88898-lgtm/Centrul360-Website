// Once (George 7.12: „nu mai trimite mesaje de astea fără să-ți zic eu”): the automatic WhatsApp messages to a site checkout
// not paid (the first recovery message, api/_lib/pay-recovery.js, and the fast one with the facial massage gift,
// api/_lib/pay-recovery-fast.js) switched OFF. They go again only after his word (the same switches, on). The win-back
// (api/_lib/pay-winback.js) sends only by hand. Run by the minute clock (api/leads-tick.js) and the hourly one until done.
const { readJSON, writeJSON } = require('./store');
const KEY = 'data/pay-msgs-off-once.json';

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  const R = require('./pay-recovery'), F = require('./pay-recovery-fast');
  const recovery = await R.setOn(false);
  const fast = (await F.setOn(false)).on;
  await writeJSON(KEY, { done: true, at: new Date().toISOString(), recovery, fast });
  return { done: true, recovery, fast };
}

module.exports = { run, KEY };
