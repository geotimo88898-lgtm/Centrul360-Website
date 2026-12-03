// Integrări → ElevenLabs and Kling AI, and the proxy the tools use (api/portal-ai-keys.js, api/ai-media.js,
// api/_lib/ai-keys.js): save, test, delete; the key never in an answer, never in the store as text, never in the log;
// the owner's session or a ticket, nothing else; the caps of a day. The ad videos on YouTube (yt-upload, yt-status:
// unlisted only, never public, through the channel's stored OAuth; {ytv:<key>} in a Google Ads job made the id only when
// playable). An in-memory store, a fake fetch: no network.
//   node qa/ai-media.cjs        Exits 1 on a failure.
const path = require('path'), crypto = require('crypto'), Module = require('module');
const API = path.join(__dirname, '..', 'api'), LIB = path.join(API, '_lib');
const fake = (file, exports) => { const p = require.resolve(file); require.cache[p] = new Module(p); Object.assign(require.cache[p], { filename: p, loaded: true, exports }); };
process.env.PORTAL_SECRET = 'qa-secret-ai-media';
const mem = new Map(), bin = new Map();
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
fake(path.join(LIB, 'store.js'), {
  async readJSON(p, d) { return mem.has(p) ? clone(mem.get(p)) : d; },
  async writeJSON(p, d) { mem.set(p, clone(d)); return { ok: true }; },
  async writeBinary(p, b) { bin.set(p, Buffer.from(b)); }, async readBinary(p) { return bin.has(p) ? Buffer.from(bin.get(p)) : null; },
  async removeBinary(p) { bin.delete(p); },
});
// who is signed in: null, the owner, or the owner looking at someone's account
let SESSION = null;
fake(path.join(LIB, 'auth.js'), {
  async adminSession() { return SESSION; },
  async requireAdmin(req, res) { if (!SESSION) { res.status(401).json({ error: 'not_authenticated' }); return null; } if (SESSION.viewer) { res.status(403).json({ error: 'forbidden' }); return null; } return SESSION; },
});
// the sealed ticket: opened here as the tool would (the private key is not in this repository)
fake(path.join(API, 'claude-report.js'), { seal: async (o) => ({ v: 1, sealedForTest: o }) });

// the providers, faked: each call written down
const calls = [];
let NEXT = null; // a one-time answer for the next call: (url, opts) => Response
globalThis.fetch = async (u, o) => {
  const url = String(u), opts = o || {}, h = opts.headers || {};
  calls.push({ url, method: opts.method || 'GET', headers: h, body: opts.body });
  if (NEXT) { const f = NEXT; NEXT = null; return f(url, opts); }
  if (url === 'https://api.elevenlabs.io/v1/user') return h['xi-api-key'] === KEY_EL ? Response.json({ subscription: { tier: 'creator', character_count: 1000, character_limit: 100000 } }) : Response.json({ detail: { status: 'invalid_api_key' } }, { status: 401 });
  if (url.startsWith('https://api.elevenlabs.io/v1/text-to-speech/')) return new Response(Buffer.alloc(32000, 7), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
  if (url.startsWith('https://api.elevenlabs.io/v1/speech-to-speech/')) return new Response(Buffer.alloc(16000, 9), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
  if (url === 'https://api.elevenlabs.io/v1/voices') return Response.json({ voices: [{ voice_id: 'Voice1234567', name: 'Ana', category: 'premade', labels: { accent: 'ro' }, preview_url: 'https://x/p.mp3', extra: 'dropped' }] });
  if (url === 'https://api-singapore.klingai.com/tasks') return Response.json({ code: 0, data: [] });
  if (/^https:\/\/api-singapore\.klingai\.com\/(image-generation)\//.test(url)) return Response.json({ code: 0, message: 'SUCCEED', data: { id: 'img-123' } });
  if (url === 'https://api-singapore.klingai.com/tasks?task_ids=img-123') return Response.json({ code: 0, data: [{ id: 'img-123', status: 'succeeded', outputs: [{ type: 'image', url: 'https://cdn.kling/a.png' }, { type: 'image', url: 'https://cdn.kling/b.png' }] }] });
  if (url === 'https://api-singapore.klingai.com/v1/images/omni-image/omni-1') return Response.json({ code: 0, data: { task_id: 'omni-1', task_status: 'succeed', task_result: { images: [{ index: 0, url: 'https://cdn.kling/o.png' }] } } });
  if (/^https:\/\/api-singapore\.klingai\.com\/(text-to-video|omni-video)\//.test(url)) return Response.json({ code: 0, message: 'SUCCEED', data: { id: 'task-123' } });
  if (url.startsWith('https://api-singapore.klingai.com/tasks?task_ids=')) return Response.json({ code: 0, data: [{ id: 'task-123', status: 'succeeded', outputs: [{ type: 'video', url: 'https://cdn.kling/v.mp4' }] }] });
  if (url === 'https://media.example.com/in.mp3') return new Response(Buffer.alloc(5000, 3), { status: 200 });
  // YouTube: the resumable session, its pieces, the videos' status (the fake keeps what it got)
  if (url === 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status' && opts.method === 'POST') {
    const n = ++YT.sessions;
    YT.meta.push(JSON.parse(opts.body));
    return new Response('', { status: 200, headers: { Location: 'https://upload.youtube.test/s' + n } });
  }
  const sm = /^https:\/\/upload\.youtube\.test\/s(\d+)$/.exec(url);
  if (sm && opts.method === 'PUT') {
    const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(h['Content-Range'] || ''), got = Buffer.from(opts.body);
    YT.pieces.push({ s: sm[1], from: Number(m[1]), to: Number(m[2]), size: Number(m[3]), bytes: got.length });
    if (Number(m[2]) + 1 < Number(m[3])) return new Response('', { status: 308, headers: { Range: 'bytes=0-' + m[2] } });
    const id = 'vid' + sm[1] + 'abcdefgh';
    YT.privacy[id] = YT.answerPrivacy;
    return Response.json({ id, status: { privacyStatus: YT.answerPrivacy } });
  }
  if (url.startsWith('https://www.googleapis.com/youtube/v3/videos?')) {
    const q = new URL(url).searchParams;
    return Response.json({ items: q.get('id').split(',').filter((id) => YT.privacy[id]).map((id) => ({ id, status: { privacyStatus: YT.privacy[id] } })) });
  }
  throw new Error('no network in this test: ' + url);
};

const YT = { sessions: 0, meta: [], pieces: [], privacy: {}, answerPrivacy: 'unlisted' };
const YT_TOKEN = 'ya29.' + crypto.randomBytes(20).toString('hex'), YT_REFRESH = '1//' + crypto.randomBytes(20).toString('hex');
const KEY_EL = 'sk_' + crypto.randomBytes(24).toString('hex');
const KEY_KL = 'kl-' + crypto.randomBytes(20).toString('hex');
const AK_KL = 'ak' + crypto.randomBytes(12).toString('hex'), SK_KL = 'sk' + crypto.randomBytes(16).toString('hex');
const SECRETS = [KEY_EL, KEY_KL, AK_KL, SK_KL, YT_TOKEN, YT_REFRESH];

const keys = require(path.join(API, 'portal-ai-keys.js'));
const media = require(path.join(API, 'ai-media.js'));
const AKL = require(path.join(LIB, 'ai-keys.js'));
const answers = [];
function call(h, { method = 'POST', body, query = {}, headers = {} } = {}) {
  return new Promise((done) => {
    const res = { statusCode: 200, headers: {}, headersSent: false, body: null,
      setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, getHeader(k) { return this.headers[k.toLowerCase()]; },
      status(c) { this.statusCode = c; return this; },
      json(o) { this.body = o; this.headersSent = true; answers.push(JSON.stringify(o)); done(this); return this; },
      end(b) { this.raw = b; this.headersSent = true; if (b) answers.push(Buffer.from(b).toString('latin1')); done(this); return this; } };
    Promise.resolve(h({ method, body, query, headers, url: '/api/x' }, res)).then(() => { if (!res.headersSent) done(res); });
  });
}
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const OWNER = { employeeId: 'admin', role: 'admin' };

(async () => {
  // ---- who may ----
  SESSION = null;
  ok((await call(keys, { method: 'GET' })).statusCode === 401, 'the cards: no session, 401');
  ok((await call(media, { body: { action: 'voices' } })).statusCode === 401, 'the proxy: no session, no ticket, 401');
  ok((await call(media, { body: { action: 'voices' }, headers: { 'x-c360-ticket': 'c360t_' + 'a'.repeat(32) } })).statusCode === 401, 'the proxy: a made-up ticket, 401');
  SESSION = { employeeId: 'admin', role: 'admin', viewer: 'x' };
  ok((await call(media, { body: { action: 'voices' } })).statusCode === 401, 'the proxy: the owner looking at an account, 401');
  ok((await call(keys, { body: { action: 'save', provider: 'elevenlabs', apiKey: KEY_EL } })).statusCode === 403, 'the cards: a preview cannot save');
  SESSION = OWNER;

  // ---- ElevenLabs: save, test ----
  let r = await call(keys, { method: 'GET' });
  ok(r.statusCode === 200 && r.body.elevenlabs.connected === false && r.body.kling.connected === false, 'nothing saved: both Neconectat');
  ok((await call(keys, { body: { action: 'save', provider: 'elevenlabs', apiKey: 'x y' } })).body.error === 'invalid_key', 'a key that does not look like one: invalid_key');
  ok((await call(media, { body: { action: 'tts', text: 'Bună', voice_id: 'Voice1234567' } })).statusCode === 409, 'tts before a key: 409 not_connected');
  r = await call(keys, { body: { action: 'save', provider: 'elevenlabs', apiKey: '  ' + KEY_EL + '\n' } });
  ok(r.statusCode === 200 && r.body.elevenlabs.connected && r.body.elevenlabs.last4 === KEY_EL.slice(-4), 'saved: Conectat, the last 4 (' + r.body.elevenlabs.last4 + ')');
  ok(r.body.test && r.body.test.ok && /creator/.test(r.body.test.msg), 'saved and tested at once: ' + (r.body.test && r.body.test.msg));
  const userCall = calls.filter((c) => c.url.endsWith('/v1/user')).pop();
  ok(userCall && userCall.headers['xi-api-key'] === KEY_EL, 'the test is GET /v1/user with xi-api-key');
  const stored = JSON.stringify(mem.get(AKL.DOC));
  ok(!stored.includes(KEY_EL) && /"ct"/.test(stored) && /"iv"/.test(stored), 'the store has only the sealed key (AES-GCM), not the text');
  // a wrong key: the test says so
  NEXT = () => Response.json({ detail: { status: 'invalid_api_key', message: 'bad key ' + KEY_EL } }, { status: 401 });
  r = await call(keys, { body: { action: 'test', provider: 'elevenlabs' } });
  ok(r.body.test && r.body.test.ok === false && /nu a acceptat/.test(r.body.test.msg), 'a refused key: the test says ElevenLabs did not accept it');

  // ---- the proxy, with the owner's session ----
  r = await call(media, { body: { action: 'tts', text: 'Bună ziua, doamnelor din Arad.', voice_id: 'Voice1234567', model_id: 'eleven_multilingual_v2', voice_settings: { stability: 0.4, similarity_boost: '0.8', junk: 1 } } });
  ok(r.statusCode === 200 && r.body.file && /^\/api\/ai-media\?file=/.test(r.body.url) && r.body.bytes === 32000 && r.body.seconds === 2, 'tts: the audio kept, its url, bytes and seconds');
  const tc = calls.filter((c) => /text-to-speech/.test(c.url)).pop();
  const tb = JSON.parse(tc.body);
  ok(tc.headers['xi-api-key'] === KEY_EL && /\/v1\/text-to-speech\/Voice1234567\?output_format=mp3_44100_128$/.test(tc.url) && tb.voice_settings.similarity_boost === 0.8 && !('junk' in tb.voice_settings), 'tts: the call to ElevenLabs (voice, format, settings cleaned)');
  const file = r.body.file;
  r = await call(media, { method: 'GET', query: { file } });
  ok(r.statusCode === 200 && r.headers['content-type'] === 'audio/mpeg' && r.raw.length === 32000, 'the audio by its url');
  SESSION = null;
  ok((await call(media, { method: 'GET', query: { file } })).statusCode === 401, 'the audio: no session, 401');
  SESSION = OWNER;
  r = await call(media, { body: { action: 'tts', text: 'Salut', voice_id: 'Voice1234567', as: 'base64' } });
  ok(r.body.audio_b64 && Buffer.from(r.body.audio_b64, 'base64').length === 32000, 'tts as base64');
  r = await call(media, { body: { action: 'tts', text: 'Salut', voice_id: 'Voice1234567', as: 'raw' } });
  ok(r.headers['content-type'] === 'audio/mpeg' && r.raw.length === 32000 && r.headers['x-c360-file'], 'tts as raw bytes');
  ok((await call(media, { body: { action: 'tts', text: '', voice_id: 'Voice1234567' } })).body.error === 'invalid_text', 'tts without text: invalid_text');
  ok((await call(media, { body: { action: 'tts', text: 'x'.repeat(5001), voice_id: 'Voice1234567' } })).body.error === 'invalid_text', 'tts over 5000 characters: invalid_text');
  ok((await call(media, { body: { action: 'tts', text: 'x', voice_id: '../v1/user' } })).body.error === 'invalid_voice', 'a voice id with a path in it: invalid_voice');
  // a provider error that echoes the key: the answer has it scrubbed
  NEXT = () => Response.json({ detail: { message: 'quota for ' + KEY_EL + ' exceeded' } }, { status: 400 });
  r = await call(media, { body: { action: 'tts', text: 'Salut', voice_id: 'Voice1234567' } });
  ok(r.statusCode === 502 && r.body.error === 'provider' && /\*\*\*/.test(r.body.message) && !r.body.message.includes(KEY_EL), 'ElevenLabs echoing the key: 502, the key scrubbed (' + r.body.message + ')');
  r = await call(media, { body: { action: 'sts', voice_id: 'Voice1234567', audio_b64: Buffer.alloc(4000, 1).toString('base64'), remove_background_noise: true } });
  const sc = calls.filter((c) => /speech-to-speech/.test(c.url)).pop();
  ok(r.statusCode === 200 && r.body.seconds === 1 && sc.body instanceof FormData && sc.body.get('model_id') === 'eleven_multilingual_sts_v2' && sc.body.get('audio').size === 4000 && sc.body.get('remove_background_noise') === 'true', 'sts from base64: multipart to ElevenLabs, audio back');
  r = await call(media, { body: { action: 'sts', voice_id: 'Voice1234567', audio_file: file } });
  ok(r.statusCode === 200, 'sts from an earlier answer\'s file');
  r = await call(media, { body: { action: 'sts', voice_id: 'Voice1234567', audio_url: 'https://media.example.com/in.mp3' } });
  ok(r.statusCode === 200, 'sts from an https url');
  ok((await call(media, { body: { action: 'sts', voice_id: 'Voice1234567', audio_url: 'http://127.0.0.1/x.mp3' } })).body.error === 'invalid_audio', 'sts from a local or plain http url: invalid_audio');
  r = await call(media, { body: { action: 'voices' } });
  ok(r.statusCode === 200 && r.body.voices.length === 1 && r.body.voices[0].voice_id === 'Voice1234567' && !('extra' in r.body.voices[0]), 'voices: the list, trimmed');

  // ---- a ticket for the tools ----
  SESSION = null;
  r = await call(media, { method: 'GET', query: { ticket: '1' } });
  const tk = r.body.sealedForTest && r.body.sealedForTest.answer;
  ok(r.statusCode === 200 && tk && /^c360t_/.test(tk.ticket) && Date.parse(tk.exp) > Date.now(), 'a ticket, sealed like /api/claude-report');
  ok(!JSON.stringify(mem.get('data/ai-media-tickets.json')).includes(tk.ticket), 'the server keeps only the ticket\'s hash');
  r = await call(media, { body: { action: 'voices' }, headers: { 'x-c360-ticket': tk.ticket } });
  ok(r.statusCode === 200 && r.body.voices.length === 1, 'with the ticket: voices');
  const tdoc = mem.get('data/ai-media-tickets.json'); tdoc.live.forEach((x) => { x.exp = Date.now() - 1; }); mem.set('data/ai-media-tickets.json', tdoc);
  ok((await call(media, { body: { action: 'voices' }, headers: { 'x-c360-ticket': tk.ticket } })).statusCode === 401, 'an expired ticket: 401');
  r = await call(media, { method: 'GET', query: { ticket: '1' } });
  const t2 = mem.get('data/ai-media-tickets.json'); t2.given = 40; mem.set('data/ai-media-tickets.json', t2);
  ok((await call(media, { method: 'GET', query: { ticket: '1' } })).statusCode === 429, '40 tickets a day, then 429');
  SESSION = OWNER;

  // ---- Kling: the API key, then the old Access Key + Secret Key ----
  r = await call(keys, { body: { action: 'save', provider: 'kling', accessKey: AK_KL } });
  ok(r.body.kling.connected === false && r.body.kling.saved && r.body.kling.advanced, 'Kling with only the Access Key: saved, not connected yet');
  r = await call(keys, { body: { action: 'save', provider: 'kling', secretKey: SK_KL } });
  const kt = calls.filter((c) => c.url === 'https://api-singapore.klingai.com/tasks').pop();
  const jwt = String(kt.headers.Authorization || '').replace(/^Bearer /, '').split('.');
  const sig = Buffer.from(crypto.createHmac('sha256', SK_KL).update(jwt[0] + '.' + jwt[1]).digest()).toString('base64url');
  ok(r.body.kling.connected && r.body.kling.via === 'jwt' && r.body.test.ok && jwt.length === 3 && jwt[2] === sig && JSON.parse(Buffer.from(jwt[1], 'base64url')).iss === AK_KL, 'Kling with Access Key + Secret Key: a JWT (HS256, iss = AK), tested');
  r = await call(keys, { body: { action: 'save', provider: 'kling', apiKey: KEY_KL } });
  const kt2 = calls.filter((c) => c.url === 'https://api-singapore.klingai.com/tasks').pop();
  ok(r.body.kling.via === 'api_key' && kt2.headers.Authorization === 'Bearer ' + KEY_KL && JSON.parse(kt2.body).limit === 1 && r.body.kling.last4 === KEY_KL.slice(-4), 'Kling API key: the test is one task listed, Bearer <key>');
  ok((await call(media, { body: { action: 'kling-create', path: '/v1/account/costs', body: {} } })).body.error === 'invalid_path', 'kling-create on a path outside the list: invalid_path');
  ok((await call(media, { body: { action: 'kling-create', path: '/text-to-video/kling-4.0/../x', body: {} } })).body.error === 'invalid_path', 'kling-create with .. in the path: invalid_path');
  r = await call(media, { body: { action: 'kling-create', path: '/text-to-video/kling-4.0', body: { prompt: 'o clinică', settings: { duration: 5, resolution: '1080p' } } } });
  ok(r.statusCode === 200 && r.body.task_id === 'task-123' && r.body.kling.data.id === 'task-123', 'kling-create: the task id');
  r = await call(media, { body: { action: 'kling-status', task_id: 'task-123' } });
  ok(r.statusCode === 200 && r.body.state === 'done' && r.body.video_url === 'https://cdn.kling/v.mp4', 'kling-status: done, the video url');
  r = await call(media, { body: { action: 'kling-create', path: '/image-generation/kling-3.0-omni', body: { contents: [{ type: 'prompt', text: 'o clinică albă' }], settings: { n: 2, resolution: '2k', aspect_ratio: '1:1' } } } });
  ok(r.statusCode === 200 && r.body.task_id === 'img-123', 'kling-create on /image-generation/<model>: the task id');
  ok((await call(media, { body: { action: 'kling-create', path: '/image-generation/kling-4.0/../x', body: {} } })).body.error === 'invalid_path', 'kling-create image with .. in the path: invalid_path');
  r = await call(media, { body: { action: 'kling-status', task_id: 'img-123' } });
  ok(r.statusCode === 200 && r.body.state === 'done' && r.body.image_url === 'https://cdn.kling/a.png' && r.body.image_urls.length === 2 && !r.body.video_url, 'kling-status on an image task: done, the image urls');
  r = await call(media, { body: { action: 'kling-status', task_id: 'omni-1', kind: 'omni-image' } });
  ok(r.statusCode === 200 && r.body.state === 'done' && r.body.image_url === 'https://cdn.kling/o.png', 'kling-status kind omni-image (v1): done, the image url');
  r = await call(keys, { body: { action: 'delete', provider: 'kling', part: 'advanced' } });
  ok(r.body.kling.connected && !r.body.kling.advanced && r.body.kling.via === 'api_key', '„Șterge” under Avansat: the API key stays');

  // ---- caps ----
  const doc = mem.get('data/ai-media.json');
  const today = Object.keys(doc.days)[0];
  doc.days[today].tts = 60; doc.days[today].kling = 40; mem.set('data/ai-media.json', doc);
  r = await call(media, { body: { action: 'tts', text: 'Salut', voice_id: 'Voice1234567' } });
  ok(r.statusCode === 429 && r.body.error === 'cap_reached' && r.body.cap === 60, 'tts: 60 a day, then 429');
  ok((await call(media, { body: { action: 'kling-create', path: '/omni-video/kling-4.0', body: { contents: [] } } })).statusCode === 429, 'kling-create: 40 a day, then 429');
  ok((await call(media, { body: { action: 'sts', voice_id: 'Voice1234567', audio_file: file } })).statusCode === 200, 'sts has its own cap (30)');
  r = await call(keys, { method: 'GET' });
  ok(r.body.usage.tts.used === 60 && r.body.usage.tts.cap === 60 && r.body.usage.kling.used === 40, 'the card shows today\'s use');
  const log = mem.get('data/ai-media.json').log;
  const kl = log.find((x) => x.action === 'kling-create' && x.ok);
  ok(kl && kl.usd === 1.175 && kl.seconds === 5 && log.some((x) => x.action === 'tts' && x.chars > 0 && x.credits > 0), 'the log: chars, seconds and the cost estimate (' + (kl && kl.usd) + ' $)');
  ok(!JSON.stringify(log).includes('doamnelor') && !JSON.stringify(log).includes('o clinică'), 'the log has no text and no prompt');

  // ---- a new PORTAL_SECRET: the saved keys no longer open ----
  process.env.PORTAL_SECRET = 'another-secret';
  r = await call(keys, { method: 'GET' });
  ok(r.body.elevenlabs.unreadable && !r.body.elevenlabs.connected, 'another PORTAL_SECRET: the key does not open, the card asks for it again');
  process.env.PORTAL_SECRET = 'qa-secret-ai-media';
  delete process.env.PORTAL_SECRET;
  ok((await call(keys, { body: { action: 'save', provider: 'elevenlabs', apiKey: KEY_EL } })).body.error === 'no_secret', 'no PORTAL_SECRET: nothing saved (no_secret)');
  process.env.PORTAL_SECRET = 'qa-secret-ai-media';

  // ---- delete ----
  r = await call(keys, { body: { action: 'delete', provider: 'elevenlabs' } });
  ok(r.body.elevenlabs.connected === false && !r.body.elevenlabs.saved && !mem.get(AKL.DOC).elevenlabs, '„Șterge”: the key gone');
  ok((await call(media, { body: { action: 'voices' } })).statusCode === 409, 'after „Șterge”: 409 not_connected');

  // ---- YouTube: the ad videos, unlisted only ----
  const mp4 = (n, fill) => Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom', 'latin1'), Buffer.alloc(n, fill)]);
  const up = (buf, query, headers) => call(media, { body: buf, query: Object.assign({ action: 'yt-upload' }, query), headers: headers || {} });
  const YA = require(path.join(LIB, 'yt-ad-videos.js')), BR = require(path.join(LIB, 'gads-bridge.js'));
  const job = [{ assetOperation: { create: { youtubeVideoAsset: { youtubeVideoId: '{ytv:laser-tm-916}' } } } }, { assetOperation: { create: { youtubeVideoAsset: { youtubeVideoId: '{ytv:laser-tm-1x1}' } } } }];
  r = await up(mp4(1000, 1), { key: 'laser-tm-916' });
  ok(r.statusCode === 409 && r.body.error === 'not_connected' && YT.sessions === 0, 'yt-upload before YouTube is connected: 409, nothing sent');
  mem.set('data/yt-app.json', { clientId: 'qa-client.apps.googleusercontent.com', clientSecret: 'qa-client-secret-123' });
  mem.set('data/yt-connection.json', { refreshToken: YT_REFRESH, accessToken: YT_TOKEN, expiresAt: Date.now() + 3600e3, channelId: 'UCqa', channelTitle: 'Centrul360',
    scopes: ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.readonly', 'https://www.googleapis.com/auth/youtube.force-ssl'] });
  ok((await up(mp4(1000, 1), { key: 'Laser TM' })).body.error === 'invalid_key', 'a key with capitals or spaces: invalid_key');
  ok((await up(Buffer.alloc(2000, 5), { key: 'laser-tm-916' })).body.error === 'invalid_video', 'bytes that are not an MP4: invalid_video');
  ok((await up({ action: 'yt-upload', key: 'laser-tm-916' }, { key: 'laser-tm-916' })).body.error === 'invalid_video', 'a JSON body in place of the file: invalid_video');
  ok((await call(media, { body: { action: 'yt-upload', key: 'laser-tm-916' } })).body.error === 'invalid_action' && YT.sessions === 0, 'yt-upload only with the file as the body (the action in the query)');
  ok((await BR.withMedia(job)) === null, 'a Google Ads job naming a video not uploaded yet waits (withMedia null)');
  const v916 = mp4(3000, 2);
  r = await up(v916, { key: 'laser-tm-916' });
  const meta1 = YT.meta[0] || {};
  ok(r.statusCode === 200 && r.body.ok && r.body.id === 'vid1abcdefgh' && r.body.privacy === 'unlisted' && r.body.usable === true && r.body.url === 'https://www.youtube.com/watch?v=vid1abcdefgh',
    'yt-upload: the video up, its id and address, unlisted, playable by Google Ads');
  ok(meta1.status && meta1.status.privacyStatus === 'unlisted' && meta1.status.selfDeclaredMadeForKids === false && meta1.status.embeddable === true && meta1.snippet.title === 'Centrul360 · Epilare laser Timișoara',
    'the session asks for unlisted, not for kids, embeddable, the title „Centrul360 · Epilare laser Timișoara”');
  const s1 = calls.filter((c) => /googleapis\.com\/upload|upload\.youtube\.test/.test(c.url));
  ok(s1.length === 2 && s1.every((c) => c.headers.Authorization === 'Bearer ' + YT_TOKEN) && YT.pieces[0].from === 0 && YT.pieces[0].bytes === v916.length && s1[0].headers['X-Upload-Content-Length'] === String(v916.length),
    'the upload: one session, the whole file in one piece, the stored access token');
  ok(mem.get(YA.DOC).videos['laser-tm-916'].id === 'vid1abcdefgh' && mem.get(YA.DOC).videos['laser-tm-916'].sha.length === 64, 'the video written in data/yt-ad-videos.json under its key');
  r = await up(v916, { key: 'laser-tm-916' });
  ok(r.statusCode === 200 && r.body.reused === true && r.body.id === 'vid1abcdefgh' && YT.sessions === 1, 'the same bytes again under the same key: the video already up, not uploaded twice');
  ok((await BR.withMedia(job)) === null, 'the job still waits while one of its videos is missing');
  // a bigger file in pieces (the piece made small here), and a title of our own, cleaned
  const YTL = require(path.join(LIB, 'content-yt.js')), chunk0 = YTL.CHUNK;
  YTL.CHUNK = 256 * 1024;
  YT.answerPrivacy = 'private';
  const v1x1 = mp4(600 * 1024, 3);
  r = await up(v1x1, { key: 'laser-tm-1x1', title: '<b>Epilare</b> laser\n1:1', description: 'Text' });
  YTL.CHUNK = chunk0;
  const p2 = YT.pieces.filter((x) => x.s === '2');
  ok(r.statusCode === 200 && p2.length === 3 && p2[0].to === 256 * 1024 - 1 && p2[2].to === v1x1.length - 1 && p2.reduce((a, x) => a + x.bytes, 0) === v1x1.length, 'a bigger file: sent in 3 pieces, each from where YouTube says it is');
  ok(YT.meta[1].snippet.title === 'bEpilare/b laser 1:1' && YT.meta[1].snippet.description === 'Text', 'a title of our own: one line, no < or > (' + YT.meta[1].snippet.title + ')');
  ok(YT.meta[1].status.privacyStatus === 'unlisted', 'any title, still unlisted');
  ok(r.body.privacy === 'private' && r.body.usable === false && /Nelistat/.test(r.body.note), 'YouTube keeps it private (an unverified app): said, not playable');
  ok((await BR.withMedia(job)) === null, 'a job naming a private video waits');
  // the owner sets it to Nelistat in YouTube Studio: yt-status reads it again
  YT.privacy['vid2abcdefgh'] = 'unlisted';
  r = await call(media, { body: { action: 'yt-status' } });
  ok(r.statusCode === 200 && r.body.youtube.connected && r.body.videos['laser-tm-1x1'].privacy === 'unlisted' && r.body.videos['laser-tm-1x1'].usable && r.body.videos['laser-tm-916'].usable, 'yt-status: the privacy read again from YouTube and kept');
  const filled = await BR.withMedia(job);
  ok(filled && filled[0].assetOperation.create.youtubeVideoAsset.youtubeVideoId === 'vid1abcdefgh' && filled[1].assetOperation.create.youtubeVideoAsset.youtubeVideoId === 'vid2abcdefgh', 'once both are playable, the job gets the two ids');
  // the same key, new bytes: a new video, the old one in the history
  YT.answerPrivacy = 'unlisted';
  r = await up(mp4(3000, 9), { key: 'laser-tm-916' });
  ok(r.body.id === 'vid3abcdefgh' && mem.get(YA.DOC).history.some((x) => x.key === 'laser-tm-916' && x.id === 'vid1abcdefgh'), 'new bytes under a key: a new video, the old one kept in the history');
  // a ticket may upload; the caps
  SESSION = null;
  const tk2 = (await call(media, { method: 'GET', query: { ticket: '1' } })).body;
  ok(tk2.error === 'too_many_tickets', 'the day\'s tickets are spent (the test above): no ticket');
  const t3 = mem.get('data/ai-media-tickets.json'); t3.given = 0; mem.set('data/ai-media-tickets.json', t3);
  const tk3 = (await call(media, { method: 'GET', query: { ticket: '1' } })).body.sealedForTest.answer.ticket;
  r = await up(mp4(3000, 11), { key: 'laser-tm-169' }, { 'x-c360-ticket': tk3 });
  ok(r.statusCode === 200 && r.body.id === 'vid4abcdefgh' && mem.get(YA.DOC).videos['laser-tm-169'].by === 'claude', 'with a ticket: the upload, written as Claude\'s');
  ok((await up(mp4(3000, 12), { key: 'laser-tm-169' })).statusCode === 401, 'no session, no ticket: 401');
  SESSION = OWNER;
  const d2 = mem.get('data/ai-media.json'); d2.days[Object.keys(d2.days)[0]].yt = media.CAPS.yt; mem.set('data/ai-media.json', d2);
  r = await up(mp4(3000, 13), { key: 'laser-tm-x' });
  ok(r.statusCode === 429 && r.body.cap === media.CAPS.yt && YT.sessions === 4, 'yt-upload: the day\'s cap, then 429');
  ok(YT.meta.every((m) => m.status.privacyStatus === 'unlisted') && !calls.some((c) => /"privacyStatus":"public"/.test(String(c.body || ''))), 'never public: every session asked for unlisted');
  ok(!JSON.stringify(mem.get('data/ai-media.json').log.filter((x) => x.action === 'yt-upload')).includes(YT_TOKEN), 'the log of the uploads: no token');
  // a refused session (the quota): 409, said
  NEXT = () => Response.json({ error: { code: 403, message: 'quota', errors: [{ reason: 'quotaExceeded' }] } }, { status: 403 });
  d2.days[Object.keys(d2.days)[0]].yt = 0; mem.set('data/ai-media.json', d2);
  r = await up(mp4(3000, 14), { key: 'laser-tm-y' });
  ok(r.statusCode === 409 && r.body.error === 'youtube_access' && /quota/.test(r.body.message), 'YouTube refusing (the day\'s quota): 409 youtube_access, said');

  // ---- no key, anywhere ----
  const all = answers.join('\n');
  ok(SECRETS.every((s) => !all.includes(s)), 'no answer carried a key (' + answers.length + ' answers)');
  // (the YouTube connection keeps its own tokens, server-only, as content-yt.js does: not one of these documents)
  ok(SECRETS.every((s) => !JSON.stringify([...mem.entries()].filter(([k]) => k !== 'data/yt-connection.json')).includes(s)), 'no document in the store has a key as text');
  console.log(bad ? bad + ' FAILED' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
