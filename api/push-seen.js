// POST /api/push-seen?r=<16 hex>&t=<tag>: the receipt of a notification a device put on its screen (portal-sw.js, on every
// push). No login: the service worker of a phone whose portal session ran out must answer too, and the receipt only says
// „this subscription showed a notification” (api/_lib/push.js seen; an unknown print is ignored). No name, no text.
const { readJSON, writeJSON } = require('./_lib/store');
const { seen } = require('./_lib/push');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.method !== 'POST' && req.method !== 'GET') { res.status(405).json({ error: 'method' }); return; }
  const q = req.query || {};
  const ok = await seen({ readJSON, writeJSON }, String(q.r || '').slice(0, 16), String(q.t || '').replace(/[^\w:.-]/g, '').slice(0, 60));
  res.status(200).json({ ok });
};
