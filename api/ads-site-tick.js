// GET /api/ads-site-tick: every 5 minutes (cf/worker.js scheduled, minute clock), only while a site ads job of
// api/_lib/ads-once.js is not finished (26.11 ~01:00: the Black Friday site campaigns, 24 ads with 2 pictures each, were made one
// ad per hourly run, so Arad would have started the next afternoon). Nothing to make: it returns at once. Only the Worker's
// own clock (or CRON_SECRET) may start it.
// Transit reclame (2.12): first the new ads proposed in the code go to the owner (api/_lib/ads-transit.js sync: Transit and
// his phone, within 5 minutes of the push); a job that waits for his yes is left alone (held); one he approved that is not
// made yet (the run at his yes found the clock busy, or Meta still processes its video) is made here.
const { isCron } = require('./_lib/cron-auth');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isCron(req)) { res.status(401).json({ error: 'unauthorized' }); return; }
  try {
    const AO = require('./_lib/ads-once'), T = require('./_lib/ads-transit');
    const transit = AO.JOBS.some((j) => j.transit);
    if (transit) await T.sync().catch((e) => console.error('ads-site-tick transit:', e.message));
    // what waited for the morning (the night is quiet on his phone, _lib/wait-push.js): told at the first clock after 07:30
    await require('./_lib/wait-push').morning().catch((e) => console.error('ads-site-tick morning:', e.message));
    const sum = await AO.siteSummary();
    const pending = Object.keys(sum).filter((id) => !sum[id].done && !sum[id].held);
    const due = transit ? await T.due().catch(() => []) : [];
    if (!pending.length && !due.length) { res.status(200).json({ ok: true, pending: 0 }); return; }
    const out = await AO.run();
    res.status(200).json({ ok: true, pending: pending.length, due: due.length || undefined, out });
  } catch (err) {
    console.error('ads-site-tick', err.message);
    res.status(200).json({ ok: false, error: err.message });
  }
};
