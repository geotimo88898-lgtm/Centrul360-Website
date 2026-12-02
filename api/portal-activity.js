// GET /api/portal-activity?since=&until= (or ?period=max, or the old ?days=7) - Admin → Activitate: every change the team made
// in the portal in those days (newest first), in words, with who, where and what changed (see _lib/activity.js).

const { requireAdmin } = require('./_lib/auth');
const A = require('./_lib/activity');

module.exports = async (req, res) => {
  if (req.method !== 'GET') { res.status(405).json({ error: 'method_not_allowed' }); return; }
  const session = await requireAdmin(req, res);
  if (!session) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const q = req.query || {};
    // a period (?since=&until=, ?period=max, portal-range.js) or the old ?days=N
    const asked = q.since || q.from || q.period;
    const lines = await A.lines(asked ? { since: q.since, until: q.until, from: q.from, to: q.to, period: q.period } : q.days || 1);
    const info = lines.info || null;
    res.status(200).json(Object.assign({ ok: true, lines }, info ? { since: info.since, until: info.until, cut: info.cut || '', more: !!info.more } : {}));
  } catch (err) {
    console.error('portal-activity error:', err.message);
    res.status(500).json({ error: 'activity_failed' });
  }
};
