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
    res.status(200).json({ ok: true, leads: n || 0 });
  } catch (err) {
    console.error('leads-tick', err.message);
    res.status(200).json({ ok: false, error: err.message });
  }
};
