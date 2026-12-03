// /api/portal-ai-keys, admin only (Integrări → ElevenLabs, Kling AI): the keys the server uses for voices and video
// (api/ai-media.js). Kept encrypted (api/_lib/ai-keys.js); no answer ever carries a key, only „Conectat”, the last 4
// characters, the last test and today's use.
//   GET                                                        { ok, elevenlabs: {...}, kling: {...}, usage }
//   POST { action: 'save', provider, apiKey, accessKey?, secretKey? }   saved (empty fields keep the saved ones), then tested
//   POST { action: 'test', provider }                          one free call (ElevenLabs /v1/user, Kling one task listed)
//   POST { action: 'delete', provider, part? }                 the keys dropped (part 'advanced': only Access Key + Secret Key)
const { requireAdmin } = require('./_lib/auth');
const AK = require('./_lib/ai-keys');

async function payload() {
  return Object.assign({ ok: true }, await AK.status(), { usage: await require('./ai-media').usageToday() });
}

module.exports = async (req, res) => {
  const session = await requireAdmin(req, res);
  if (!session) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') { res.status(200).json(await payload()); return; }
    if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }
    const b = req.body || {}, provider = String(b.provider || '');
    if (!AK.PROVIDERS.includes(provider)) { res.status(400).json({ error: 'invalid_provider' }); return; }
    let r;
    if (b.action === 'save') {
      r = await AK.save(provider, b, session.employeeId);
      if (r.error) { res.status(400).json({ error: r.error }); return; }
      r = await AK.test(provider);
    } else if (b.action === 'test') r = await AK.test(provider);
    else if (b.action === 'delete') r = await AK.remove(provider, b.part === 'advanced' ? 'advanced' : '');
    else { res.status(400).json({ error: 'invalid_action' }); return; }
    res.status(200).json(Object.assign(await payload(), { test: r.test || null }));
  } catch (err) {
    if (err && err.code === 'no_secret') { res.status(500).json({ error: 'no_secret' }); return; }
    console.error('portal-ai-keys:', err && err.message);
    res.status(500).json({ error: 'server_error' });
  }
};
