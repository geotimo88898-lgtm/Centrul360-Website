// /api/gads-oauth, admin only (Integrări → Google Ads): the clinic's Google Ads account (api/_lib/google-ads.js).
//   GET                         the card: the Google OAuth client in use (this card's own, or YouTube's), the redirect URI
//                               to register for an own client, the accounts the login reaches, the chosen one, the last
//                               check; never a token or the secret
//   GET ?start=1                to Google's consent screen
//   GET ?cb=1&code=&state=      Google's answer for an own client (YouTube's client answers at /api/yt-oauth, which hands
//                               it here): back to Integrări (/?ga=connected|choose|noaccess|noaccounts|denied|expired|
//                               norefresh|noscope|error|notconfigured#integrari)
//   POST { action: 'app', clientId, clientSecret }   this card's own OAuth client (an empty secret keeps the saved one)
//   POST { action: 'choose', customerId }            the clinic's account, if it wasn't picked on its own
//   POST { action: 'check' }                         ask Google again (after Explorer access, the API switched on...)
//   POST { action: 'disconnect' }                    the connection dropped (revoked at Google for an own client)
// Each answer also carries `bridge`: the Google Ads script to paste (no Google Cloud needed) and its last run.

const { requireAdmin } = require('./_lib/auth');
const GA = require('./_lib/google-ads');
const B = require('./_lib/gads-bridge');
// the card: the API connection and the script (api/_lib/gads-bridge.js: its text with the key, its last run)
const card = async () => Object.assign(await GA.status(), { bridge: await B.card() });

const back = (res, flag) => { res.setHeader('Cache-Control', 'no-store'); res.writeHead(302, { Location: '/?ga=' + flag + '#integrari' }); res.end(); };
// Google's answer to the login, through either address (here for an own client, /api/yt-oauth for YouTube's)
async function answer(req, res, session, via) {
  const q = req.query || {};
  if (!GA.isState(q.state)) return back(res, 'expired');
  if (q.error || !q.code) return back(res, q.error === 'access_denied' ? 'denied' : 'error');
  const r = await GA.connect(String(q.code), session.employeeId, via).catch((e) => { console.error('gads connect:', e && e.message); return { error: 'error' }; });
  return back(res, r.ok ? 'connected' : r.error || 'error');
}

async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  const q = req.query || {};
  try {
    if (req.method === 'GET') {
      if (q.cb || q.code || q.error) return answer(req, res, session, 'own');
      if (q.start) {
        let to;
        try { to = await GA.authUrl(); } catch (e) { return back(res, 'notconfigured'); }
        res.setHeader('Cache-Control', 'no-store');
        res.writeHead(302, { Location: to });
        res.end();
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.status(200).json(await card());
      return;
    }
    if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }
    const b = req.body || {};
    res.setHeader('Cache-Control', 'no-store');
    if (b.action === 'app') await GA.saveApp(b, session.employeeId);
    else if (b.action === 'choose') await GA.choose(b.customerId);
    else if (b.action === 'check') await GA.check();
    else if (b.action === 'disconnect') await GA.disconnect();
    else { res.status(400).json({ error: 'invalid_action' }); return; }
    res.status(200).json(await card());
  } catch (err) {
    if (err && err.status) { res.status(err.status).json({ error: err.message }); return; }
    console.error('gads-oauth:', err && err.message);
    if (req.method === 'GET' && (q.cb || q.code)) return back(res, 'error');
    res.status(500).json({ error: 'server_error' });
  }
}
handler.answer = answer;
module.exports = handler;
