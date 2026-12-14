// GET /api/leads-tick: every minute (cf/worker.js scheduled, minute clock). The Facebook leads a cut request left behind
// (seen, not finished: _lib/fb-leads.js recoverPending) are taken again and the team told, within a minute or two
// (3.12: a lead came in, the webhook's request was cut after she was marked seen, and no phone rang). Nothing waiting:
// one small read and done. ?full=1 (every 5 minutes): the whole reading of the forms too, so a lead whose webhook Meta
// never delivered rings within 5 minutes, not at the hourly clock. Only the Worker's own clock (or CRON_SECRET) may start it.
const { isCron } = require('./_lib/cron-auth');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isCron(req)) { res.status(401).json({ error: 'unauthorized' }); return; }
  try {
    const FL = require('./_lib/fb-leads');
    let n;
    if (req.query && req.query.full) n = await FL.pollLeads();
    else {
      const { readJSON } = require('./_lib/store');
      const waiting = Object.keys((await readJSON(FL.PENDING_KEY, {})) || {}).length;
      n = waiting ? await FL.recoverPending(await require('./_lib/facebook').loadConnection(readJSON)) : 0;
    }
    // the once-only fixes of 3.12 (each one read and done once finished): the new forms tied to their own offers, and the
    // new-lead message George asked to send again by hand; 4.12: the HIFU laba gâștei forms' offer and new-lead message;
    // 5.12: the December offers' (Fața de sărbători, HIFU gât, BioLifting gușă, HIFU abdomen) offers, messages and forms
    const once = {};
    // (each module named in full: the Worker's bundle only holds what a plain require names)
    for (const [k, m] of [['forms', () => require('./_lib/form-offer-once')], ['payoff', () => require('./_lib/pay-msgs-off-once')], ['forms0712', () => require('./_lib/form-offer-0712-once')], ['resend', () => require('./_lib/lead-resend-once')], ['catchup', () => require('./_lib/lead-welcome-catchup-once')], ['o145', () => require('./_lib/o145-msg-once')], ['o179', () => require('./_lib/o179-msg-once')], ['sarb', () => require('./_lib/sarb-msg-once')], ['net', () => require('./_lib/lead-welcome-net')], ['siteconf', () => require('./_lib/site-confirm-catchup-once')], ['shoot0912', () => require('./_lib/shoot-0912-once')], ['shoot0912text', () => require('./_lib/shoot-0912-text-once')], ['shoot0912ref2', () => require('./_lib/shoot-0912-ref2-once')], ['shoot0912noname', () => require('./_lib/shoot-0912-noname-once')], ['adsalert1012', () => require('./_lib/ads-alert-1012-once')], ['pagesl', () => require('./_lib/page-summitlane-once')], ['slpixel', () => require('./_lib/sl-pixel-once')], ['pagesl2', () => require('./_lib/page-summitlane-once-2')], ['programs', () => ({ run: () => require('./_lib/commission').syncPrograms().then((n) => (n ? {} : { skipped: true })) })]]) {
      try { const r = await m().run(); if (r && !r.skipped) once[k] = true; } catch (e) { console.error('leads-tick ' + k, e.message); }
    }
    // the owner's WhatsApp for every lead (api/_lib/owner-alert.js): its template made and sent to Meta ahead of the leads
    if (req.query && req.query.full) await require('./_lib/owner-alert').template().catch((e) => console.error('owner-alert template', e.message));
    res.status(200).json({ ok: true, leads: n || 0, once });
  } catch (err) {
    console.error('leads-tick', err.message);
    res.status(200).json({ ok: false, error: err.message });
  }
};
