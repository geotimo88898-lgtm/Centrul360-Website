// /api/gads-bridge: the Google Ads script in the clinic's account talks to the admin here (api/_lib/gads-bridge.js).
// No session: the script carries the key Integrări gave with it (?k=). A wrong key gets 401 and nothing else.
//   GET  ?k=&a=<customer id>&v=   this run's work: the changes to make, the questions to answer
//   POST ?k=  { claim } | { results } | { account, reports, asks }

const B = require('./_lib/gads-bridge');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || {};
  if (!B.checkKey(q.k)) { res.status(401).json({ ok: false, error: 'key' }); return; }
  try {
    if (req.method === 'GET') { res.status(200).json(await B.plan(q.a, q.v)); return; }
    if (req.method !== 'POST') { res.status(405).json({ ok: false, error: 'method' }); return; }
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    res.status(200).json(await B.receive(body));
  } catch (e) {
    console.error('gads-bridge:', e && e.message);
    res.status(500).json({ ok: false, error: 'server' });
  }
};
