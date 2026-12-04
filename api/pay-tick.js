// GET /api/pay-tick: every minute (cf/worker.js scheduled, minute clock): the site's checkout orders active in the last 15
// minutes whose myPOS page was made are asked at myPOS (api/_lib/pay.js sweep fresh), so a payment is marked within a
// minute (myPOS's payment request page has no return link and no notification); then the one recovery message of an order
// not paid 10 minutes after her last sign of life (api/_lib/pay-recovery.js), once switched on (POST lead-health
// ?payopen=recoveryon) and its template approved by Meta; then the fast one (15-30 minutes, ?payopen=faston, OFF by default). Only the Worker's own clock (or CRON_SECRET) may start it.
const { isCron } = require('./_lib/cron-auth');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isCron(req)) { res.status(401).json({ error: 'unauthorized' }); return; }
  try {
    const P = require('./_lib/pay'), R = require('./_lib/pay-recovery');
    const out = Object.assign({ ok: true }, await P.sweep({ fresh: true }));
    // its last round that asked myPOS something (lead-health ?payopen=1 shows it): proof the minute clock works
    if (out.asked || out.paid) await require('./_lib/store').writeJSON('data/pay-tick.json', { at: new Date().toISOString(), asked: out.asked, paid: out.paid }, { quiet: true }).catch(() => null);
    if (await R.on()) out.recovery = await R.run(P).catch((e) => ({ error: e.message }));
    else out.template = await R.template().then((t) => t.state, (e) => 'eroare: ' + e.message);
    // the fast message (api/_lib/pay-recovery-fast.js, 4.12): 15 to 30 minutes after, once the owner switches it on; until then
    // its template is made and sent to Meta, so it is approved by the time he says yes (after the first one: they share the
    // per-phone log, so never two the same day)
    // (on since the owner's OK, 4.12, with the facial massage gift: its template made and sent to Meta by itself, then the
    // minute flow and, once, the carts of the 7 days before his OK)
    const F = require('./_lib/pay-recovery-fast');
    out.fastTemplate = await F.active().then((t) => t.variant + ':' + t.state, (e) => 'eroare: ' + e.message);
    if ((await F.settings()).on) {
      out.fast = await F.run(P).catch((e) => ({ error: e.message }));
      out.fastBacklog = await F.backlog(P).then((b) => ({ done: b.done, wait: b.wait, sent: b.sent, counts: b.counts }), (e) => ({ error: e.message }));
    }
    res.status(200).json(out);
  } catch (err) {
    console.error('pay-tick', err.message);
    res.status(200).json({ ok: false, error: err.message });
  }
};
