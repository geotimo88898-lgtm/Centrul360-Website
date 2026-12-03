// The AI media keys (Integrări → ElevenLabs, Kling AI): pasted once by the owner, kept only here, encrypted at rest, never
// sent back to a browser or a tool (api/portal-ai-keys.js shows „Conectat”, the last 4 characters and the last test;
// api/ai-media.js uses them on the server's side).
//   data/ai-keys.json = { elevenlabs: { key: <sealed>, last4, savedAt, test }, kling: { key?, ak?, sk?: <sealed>, last4, akLast4, savedAt, test } }
// <sealed> = { iv, ct } in base64: AES-256-GCM with a key derived (HKDF-SHA256) from the Worker's PORTAL_SECRET, the
// provider and field bound as additional data (a sealed value moved to another field does not open). No PORTAL_SECRET:
// nothing is saved and nothing opens (fail closed). A new PORTAL_SECRET: the saved keys stop opening and the card asks for
// them again.
const crypto = require('crypto');
const { readJSON, writeJSON } = require('./store');

const DOC = 'data/ai-keys.json';
const ELEVEN = 'https://api.elevenlabs.io';
const KLING = 'https://api-singapore.klingai.com';
const PROVIDERS = ['elevenlabs', 'kling'];
const NAMES = { elevenlabs: 'ElevenLabs', kling: 'Kling AI' };

const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || crypto.webcrypto.subtle;
const enc = (s) => new TextEncoder().encode(String(s));
let master = null, masterOf = '';
async function aesKey() {
  const sec = process.env.PORTAL_SECRET || '';
  if (!sec) throw Object.assign(new Error('no_secret'), { code: 'no_secret' });
  if (master && masterOf === sec) return master;
  const S = subtle();
  const base = await S.importKey('raw', enc(sec), 'HKDF', false, ['deriveKey']);
  master = await S.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: enc('c360-ai-keys'), info: enc('ai-keys v1') }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  masterOf = sec;
  return master;
}
async function seal(value, aad) {
  const iv = crypto.randomBytes(12);
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, additionalData: enc(aad) }, await aesKey(), enc(value));
  return { iv: iv.toString('base64'), ct: Buffer.from(ct).toString('base64') };
}
async function open(box, aad) {
  if (!box || !box.iv || !box.ct) return '';
  try {
    const pt = await subtle().decrypt({ name: 'AES-GCM', iv: Buffer.from(box.iv, 'base64'), additionalData: enc(aad) }, await aesKey(), Buffer.from(box.ct, 'base64'));
    return new TextDecoder().decode(pt);
  } catch (e) { return ''; }
}

const last4 = (s) => String(s || '').slice(-4);
const clean = (s) => String(s == null ? '' : s).trim().replace(/^Bearer\s+/i, '').replace(/\s+/g, '');
const KEY_RE = /^[\w.\-]{16,300}$/;

// the secrets of one provider, opened (server only): { apiKey, accessKey, secretKey }
async function secrets(provider) {
  const doc = await readJSON(DOC, {});
  const p = doc[provider] || {};
  return { apiKey: await open(p.key, provider + ':key'), accessKey: await open(p.ak, provider + ':ak'), secretKey: await open(p.sk, provider + ':sk') };
}

// what the card may know: never a key
async function status() {
  const doc = await readJSON(DOC, {});
  const out = {};
  for (const id of PROVIDERS) {
    const p = doc[id] || {}, s = await secrets(id);
    const saved = !!(p.key || p.ak || p.sk);
    const usable = id === 'kling' ? !!(s.apiKey || (s.accessKey && s.secretKey)) : !!s.apiKey;
    out[id] = {
      name: NAMES[id], connected: usable, saved, unreadable: !!((p.key && !s.apiKey) || (p.ak && !s.accessKey) || (p.sk && !s.secretKey)),
      last4: p.key ? p.last4 || '' : '', savedAt: p.savedAt || '', test: p.test || null,
    };
    if (id === 'kling') Object.assign(out[id], { advanced: !!(p.ak || p.sk), akLast4: p.ak ? p.akLast4 || '' : '', hasSecret: !!p.sk, via: s.apiKey ? 'api_key' : s.accessKey && s.secretKey ? 'jwt' : '' });
  }
  return out;
}

// a save: an empty field keeps what is there; { apiKey, accessKey, secretKey }
async function save(provider, b, by) {
  if (!PROVIDERS.includes(provider)) return { error: 'invalid_provider' };
  const apiKey = clean(b.apiKey), ak = provider === 'kling' ? clean(b.accessKey) : '', sk = provider === 'kling' ? clean(b.secretKey) : '';
  if (apiKey && !KEY_RE.test(apiKey)) return { error: 'invalid_key' };
  if (ak && !KEY_RE.test(ak)) return { error: 'invalid_access_key' };
  if (sk && !KEY_RE.test(sk)) return { error: 'invalid_secret_key' };
  if (!apiKey && !ak && !sk) return { error: 'missing_key' };
  const doc = await readJSON(DOC, {});
  const p = Object.assign({}, doc[provider] || {});
  if (apiKey) { p.key = await seal(apiKey, provider + ':key'); p.last4 = last4(apiKey); }
  if (ak) { p.ak = await seal(ak, provider + ':ak'); p.akLast4 = last4(ak); }
  if (sk) p.sk = await seal(sk, provider + ':sk');
  p.savedAt = new Date().toISOString();
  p.by = by || '';
  p.test = null;
  doc[provider] = p;
  await writeJSON(DOC, doc);
  return { ok: true };
}

// „Șterge”: all of it, or only the advanced pair (part: 'advanced')
async function remove(provider, part) {
  if (!PROVIDERS.includes(provider)) return { error: 'invalid_provider' };
  const doc = await readJSON(DOC, {});
  if (part === 'advanced' && doc[provider]) { delete doc[provider].ak; delete doc[provider].sk; delete doc[provider].akLast4; doc[provider].test = null; }
  else delete doc[provider];
  await writeJSON(DOC, doc);
  return { ok: true };
}

// Kling's JWT (the old Access Key + Secret Key way): HS256, iss = AK, 30 minutes
const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
function klingJwt(ak, sk, now = Math.floor(Date.now() / 1000)) {
  const h = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' })), p = b64url(JSON.stringify({ iss: ak, exp: now + 1800, nbf: now - 5 }));
  return h + '.' + p + '.' + b64url(crypto.createHmac('sha256', sk).update(h + '.' + p).digest());
}
// the header a call carries: the API Key first (all models), else the JWT
async function authHeaders(provider) {
  const s = await secrets(provider);
  if (provider === 'elevenlabs') return s.apiKey ? { headers: { 'xi-api-key': s.apiKey }, secrets: [s.apiKey] } : null;
  if (s.apiKey) return { headers: { Authorization: 'Bearer ' + s.apiKey }, secrets: [s.apiKey], via: 'api_key' };
  if (s.accessKey && s.secretKey) { const jwt = klingJwt(s.accessKey, s.secretKey); return { headers: { Authorization: 'Bearer ' + jwt }, secrets: [s.accessKey, s.secretKey, jwt], via: 'jwt' }; }
  return null;
}
// whatever a provider answers, without our own secrets in it (a message that echoes a header, say)
function scrub(text, list) {
  let t = String(text == null ? '' : text);
  (list || []).filter((x) => x && x.length >= 6).forEach((x) => { t = t.split(x).join('***'); });
  return t;
}

async function getJSON(r) { const t = await r.text(); try { return JSON.parse(t); } catch (e) { return { _text: t.slice(0, 300) }; } }

// „Testează”: one free call. ElevenLabs: GET /v1/user. Kling: one task listed (POST /tasks { limit: 1 }, as tools/video/kling.mjs).
async function test(provider) {
  if (!PROVIDERS.includes(provider)) return { error: 'invalid_provider' };
  const auth = await authHeaders(provider);
  let t;
  if (!auth) t = { ok: false, msg: 'Nu e nicio cheie salvată.' };
  else {
    try {
      if (provider === 'elevenlabs') {
        const r = await fetch(ELEVEN + '/v1/user', { headers: auth.headers });
        const j = await getJSON(r);
        if (r.ok) {
          const sub = j.subscription || {};
          const left = sub.character_limit != null ? ' · ' + Math.max(0, (sub.character_limit || 0) - (sub.character_count || 0)).toLocaleString('ro-RO') + ' caractere rămase' : '';
          t = { ok: true, msg: 'Merge' + (sub.tier ? ' · plan ' + sub.tier : '') + left };
        } else {
          const d = j.detail || {}, why = (d && (d.status || d.message)) || j._text || '';
          // a key made only for voices (Text to Speech, Speech to Speech, Voices read) can't read the account: then the
          // voices list, free, says whether the key works
          const r2 = r.status === 401 && /permission/i.test(String(why)) ? await fetch(ELEVEN + '/v2/voices?page_size=1', { headers: auth.headers }) : null;
          if (r2 && r2.ok) t = { ok: true, msg: 'Merge' };
          else t = { ok: false, msg: r.status === 401 ? (r2 && r2.status === 401 ? 'Cheia are nevoie de permisiunea Voices (citire).' : 'ElevenLabs nu a acceptat cheia.') : 'ElevenLabs a răspuns ' + r.status + '.' };
        }
      } else {
        const r = await fetch(KLING + '/tasks', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth.headers), body: JSON.stringify({ limit: 1 }) });
        const j = await getJSON(r);
        if (r.ok && (j.code === 0 || j.code == null)) t = { ok: true, msg: 'Merge' + (auth.via === 'jwt' ? ' · cu Access Key' : '') };
        else t = { ok: false, msg: r.status === 401 || (j.code >= 1000 && j.code <= 1004) ? 'Kling nu a acceptat cheia.' : 'Kling a răspuns ' + r.status + (j.code ? ' (cod ' + j.code + ')' : '') + '.' };
      }
    } catch (e) { t = { ok: false, msg: 'Nu am putut ajunge la ' + NAMES[provider] + '.' }; }
    t.msg = scrub(t.msg, auth.secrets);
  }
  t.at = new Date().toISOString();
  const doc = await readJSON(DOC, {});
  if (doc[provider]) { doc[provider].test = t; await writeJSON(DOC, doc); }
  return { ok: true, test: t };
}

module.exports = { DOC, ELEVEN, KLING, PROVIDERS, NAMES, status, save, remove, test, authHeaders, scrub, klingJwt, _seal: seal, _open: open };
