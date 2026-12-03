// /api/ai-media: voices (ElevenLabs) and video (Kling AI) with the keys saved in Integrări, for the owner's session and for
// Claude's tools, which never see a key (api/_lib/ai-keys.js keeps them encrypted; every answer here is without them).
//
// Who may call: the owner's admin session (cookie), or a tool with a ticket. A ticket is asked like /api/claude-report:
//   GET /api/ai-media?ticket=1   → { v, at, k, iv, data } sealed to Claude's public key (api/claude-report.js), so only the
//                                  private key of Claude's session opens it (node /root/.c360-claude/get.cjs '<url>' prints
//                                  { ticket, exp }); then each call carries the header  X-C360-Ticket: <ticket>.
//   A ticket lives 6 hours; at most 10 live at once and 40 are given a day. The server keeps only their SHA-256.
//
// POST { action, ... } (JSON):
//   tts   { text (≤ 5000), voice_id, model_id = eleven_multilingual_v2, voice_settings?, language_code?, seed?,
//           output_format = mp3_44100_128, as = url|base64|raw }
//         → { ok, file, url, bytes, seconds, chars, contentType, audio_b64? }   (as: raw → the audio itself, audio/mpeg)
//   sts   { audio_b64 | audio_url (https) | audio_file (a file of an earlier answer), voice_id, model_id =
//           eleven_multilingual_sts_v2, voice_settings?, remove_background_noise?, output_format, as }   → as tts
//   voices {}                       → { ok, voices: [{ voice_id, name, category, labels, preview_url }] }
//   kling-create { path, body }     path: /text-to-video/<model>, /image-to-video/<model>, /omni-video/<model>,
//                                   /v1/videos/avatar/image2video, /v1/videos/lip-sync, /v1/videos/text2video,
//                                   /v1/videos/image2video, images: /image-generation/<model> (kling-4.0, kling-3.0,
//                                   kling-3.0-omni), /v1/images/generations, /v1/images/omni-image
//                                   → { ok, status, code, message, task_id, kling }
//   kling-status { task_id, kind = tasks|avatar|text2video|image2video|lip-sync|images|omni-image } → { ok, state:
//                                   pending|done|failed, video_url?, image_url?, image_urls?, error?, kling }
//                                   (new paths, images too: kind tasks; v1 images: kind images or omni-image)
//   usage {}                        → { ok, usage }   (today's calls against the caps, and the last calls)
//   yt-upload  an ad video to the clinic's YouTube channel (Integrări → YouTube, its stored OAuth: content-yt.js), ALWAYS
//              unlisted, never public (Google Ads plays it; nobody finds it on the channel). The MP4 itself is the body
//              (Content-Type: video/mp4, ≤ 50 MB), the rest in the query: POST /api/ai-media?action=yt-upload&key=<key>
//              [&title=…&description=…] (title: „Centrul360 · Epilare laser Timișoara”). key: [a-z0-9-], e.g. laser-tm-916,
//              the name a Google Ads job gives it ({ytv:<key>}, yt-ad-videos.js). The same bytes under the same key again:
//              the video already up, not uploaded twice. → { ok, key, id, url, privacy, usable, reused?, note? }
//              (privacy other than unlisted: YouTube keeps an unverified app's uploads private; usable false, the jobs wait)
//   yt-status {}                    → { ok, youtube: { connected, channel, lost, missing }, videos: { <key>: { id, url, privacy,
//                                   usable, title, at } } }   (the privacy read again from YouTube and kept)
// GET ?file=<day>/<id>.mp3          the audio of an earlier answer (the same session or ticket)
// Errors: 401 unauthorized, 400 invalid_*, 409 not_connected (no key saved, YouTube not connected) or youtube_access (a permission, the login, the quota), 429 cap_reached, 502 provider error
// ({ error: 'provider', status, message }). Caps a day (Bucharest time): tts 60, sts 30, kling-create 40, yt-upload 6. Each call is
// written in data/ai-media.json (action, characters or seconds, an estimate of the cost), never a key, a text or audio.
const crypto = require('crypto');
const store = require('./_lib/store');
const AK = require('./_lib/ai-keys');

const DOC = 'data/ai-media.json';
const TICKETS = 'data/ai-media-tickets.json';
const CAPS = { tts: 60, sts: 30, kling: 40, yt: 9 }; // yt 9 (3.12): three re-uploads of the same keys in a day (a fixed cut)
const TICKET_TTL = 6 * 3600e3, TICKETS_LIVE = 10, TICKETS_DAY = 40;
const MAX_AUDIO = 20 * 1024 * 1024;
const FORMATS = { mp3_22050_32: 32, mp3_44100_64: 64, mp3_44100_96: 96, mp3_44100_128: 128, mp3_44100_192: 192 };
const ID_RE = /^[A-Za-z0-9]{8,40}$/, MODEL_RE = /^[\w.\-]{1,60}$/;
const FILE_RE = /^(\d{4}-\d{2}-\d{2})\/([0-9a-f-]{36})\.mp3$/;
const KPATH = /^\/(?:(?:text-to-video|image-to-video|omni-video|image-generation)\/kling-[a-z0-9.\-]{1,30}|v1\/videos\/(?:avatar\/image2video|lip-sync|text2video|image2video)|v1\/images\/(?:generations|omni-image))$/;
const KSTATUS = { tasks: (id) => '/tasks?task_ids=' + encodeURIComponent(id), avatar: (id) => '/v1/videos/avatar/image2video/' + id,
  text2video: (id) => '/v1/videos/text2video/' + id, image2video: (id) => '/v1/videos/image2video/' + id, 'lip-sync': (id) => '/v1/videos/lip-sync/' + id,
  images: (id) => '/v1/images/generations/' + id, 'omni-image': (id) => '/v1/images/omni-image/' + id };
// Kling, $ a second (knowledge/video-models.md of the creative machine, 12.2026): [720p, 1080p, 4k]
const KPRICE = { 'kling-4.0': [0.157, 0.235, 0.549], 'kling-4.0-flash': [0.094], 'kling-3.0-turbo': [0.112, 0.14], 'kling-3.0': [0.084, 0.112, 0.42], 'kling-3.0-omni': [0.084, 0.112, 0.42], 'kling-2.6': [0.042, 0.07], avatar: [0.11, 0.11, 0.11] };
// Kling images, $ an image (https://kling.ai/document-api/pricing/base/image, 12.2026): [1k/2k, 4k, 8k]; 4.0 adds 0.003 $ a reference
const KIMG = { 'kling-4.0': [0.063, 0.094, 0.157], 'kling-3.0': [0.028, 0.028], 'kling-3.0-omni': [0.028, 0.056], v1: [0.028, 0.028] };
const USD_PER_CREDIT = 0.00022; // ElevenLabs Creator: 22 $ for 100.000 credits (an estimate)

const day = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(t || new Date());
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const fail = (res, code, error, extra) => res.status(code).json(Object.assign({ error }, extra || {}));

// ---- who is asking ----
async function giveTicket() {
  const doc = await store.readJSON(TICKETS, {});
  const now = Date.now(), today = day();
  const live = (doc.live || []).filter((x) => x.exp > now);
  const given = doc.day === today ? doc.given || 0 : 0;
  if (given >= TICKETS_DAY) return null;
  const ticket = 'c360t_' + crypto.randomBytes(24).toString('base64url');
  live.push({ h: sha(ticket), exp: now + TICKET_TTL });
  await store.writeJSON(TICKETS, { live: live.slice(-TICKETS_LIVE), day: today, given: given + 1 }, { quiet: true });
  return { ticket, exp: new Date(now + TICKET_TTL).toISOString() };
}
async function caller(req) {
  const h = req.headers || {};
  const t = String(h['x-c360-ticket'] || '').trim();
  if (t) {
    if (!/^c360t_[\w-]{20,60}$/.test(t)) return null;
    const doc = await store.readJSON(TICKETS, {});
    const hh = sha(t);
    return (doc.live || []).some((x) => x.h === hh && x.exp > Date.now()) ? 'claude' : null;
  }
  const s = await require('./_lib/auth').adminSession(req);
  return s && !s.viewer ? 'owner' : null;
}

// ---- caps and the log ----
async function usageToday() {
  const doc = await store.readJSON(DOC, {});
  const d = (doc.days || {})[day()] || {};
  const out = {};
  Object.keys(CAPS).forEach((k) => { out[k] = { used: d[k] || 0, cap: CAPS[k] }; });
  return Object.assign(out, { day: day(), last: (doc.log || []).slice(-10).reverse() });
}
async function reserve(kind) {
  const doc = await store.readJSON(DOC, {});
  const today = day();
  doc.days = doc.days || {};
  Object.keys(doc.days).filter((k) => k < day(Date.now() - 14 * 864e5)).forEach((k) => delete doc.days[k]);
  const d = doc.days[today] = doc.days[today] || {};
  if ((d[kind] || 0) >= CAPS[kind]) return false;
  d[kind] = (d[kind] || 0) + 1;
  await store.writeJSON(DOC, doc, { quiet: true });
  return true;
}
async function note(entry) {
  try {
    const doc = await store.readJSON(DOC, {});
    doc.log = (doc.log || []).concat([Object.assign({ at: new Date().toISOString() }, entry)]).slice(-500);
    await store.writeJSON(DOC, doc, { quiet: true });
  } catch (e) { console.error('ai-media log:', e.message); }
}

// ---- helpers ----
function voiceSettings(v) {
  if (!v || typeof v !== 'object') return undefined;
  const o = {};
  ['stability', 'similarity_boost', 'style', 'speed'].forEach((k) => { if (Number.isFinite(Number(v[k])) && v[k] !== '' && v[k] != null) o[k] = Number(v[k]); });
  if (v.use_speaker_boost != null) o.use_speaker_boost = !!v.use_speaker_boost;
  return Object.keys(o).length ? o : undefined;
}
async function providerError(r, secrets) {
  let msg = '';
  try { const t = await r.text(); try { const j = JSON.parse(t); const d = j.detail; msg = (d && (d.message || d.status || (typeof d === 'string' ? d : ''))) || j.message || t; } catch (e) { msg = t; } } catch (e) { msg = ''; }
  return { error: 'provider', status: r.status, message: AK.scrub(String(msg).slice(0, 300), secrets) };
}
async function saveAudio(buf) {
  const file = day() + '/' + crypto.randomUUID() + '.mp3';
  await store.writeBinary('ai-media/' + file, buf, 'audio/mpeg');
  return file;
}
function answerAudio(res, buf, file, as, extra) {
  if (as === 'raw') { res.statusCode = 200; res.setHeader('Content-Type', 'audio/mpeg'); res.setHeader('X-C360-File', file); res.end(buf); return; }
  const out = Object.assign({ ok: true, file, url: '/api/ai-media?file=' + encodeURIComponent(file), bytes: buf.length, contentType: 'audio/mpeg' }, extra);
  if (as === 'base64') out.audio_b64 = buf.toString('base64');
  res.status(200).json(out);
}
const secs = (bytes, fmt) => Math.round((bytes * 8) / ((FORMATS[fmt] || 128) * 1000) * 10) / 10;
async function inputAudio(b) {
  if (b.audio_b64) {
    const buf = Buffer.from(String(b.audio_b64).replace(/^data:[^,]*,/, ''), 'base64');
    return buf.length && buf.length <= MAX_AUDIO ? buf : null;
  }
  if (b.audio_file) {
    const m = FILE_RE.exec(String(b.audio_file));
    return m ? await store.readBinary('ai-media/' + m[0]) : null;
  }
  if (b.audio_url) {
    let u;
    try { u = new URL(String(b.audio_url)); } catch (e) { return null; }
    if (u.protocol !== 'https:' || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|\[)/i.test(u.hostname) || /^\d+\.\d+\.\d+\.\d+$/.test(u.hostname)) return null;
    const r = await fetch(u.toString());
    if (!r.ok || Number(r.headers.get('content-length') || 0) > MAX_AUDIO) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    return buf.length && buf.length <= MAX_AUDIO ? buf : null;
  }
  return null;
}
function klingCost(path, body) {
  if (/^\/(image-generation\/|v1\/images\/)/.test(path)) {
    const m = (path.match(/\/(kling-[\w.\-]+)$/) || [])[1] || 'v1', s = (body && body.settings) || body || {};
    const n = Math.max(1, Math.min(10, Number(s.result_type === 'series' ? s.series_amount : s.n) || (s.result_type === 'series' ? 4 : 1)));
    const p = KIMG[m] || KIMG.v1, i = /8k/i.test(s.resolution) ? 2 : /4k/i.test(s.resolution) ? 1 : 0;
    const refs = m === 'kling-4.0' ? ((body && body.contents) || []).filter((c) => c && c.type !== 'prompt').length : 0;
    return { model: m, images: n, usd: Math.round((p[Math.min(i, p.length - 1)] * n + refs * 0.003) * 1000) / 1000 };
  }
  const model = path.indexOf('avatar') >= 0 ? 'avatar' : (path.match(/\/(kling-[\w.\-]+)$/) || [])[1] || (body && body.model_name) || '';
  const s = (body && body.settings) || body || {};
  const dur = Number(s.duration) || 5, res = String(s.resolution || s.mode || '');
  const p = KPRICE[model];
  if (!p) return { model, seconds: dur, usd: null };
  const i = /4k/i.test(res) ? 2 : /1080|pro/i.test(res) ? 1 : 0;
  return { model, seconds: dur, usd: Math.round((p[Math.min(i, p.length - 1)] * dur) * 1000) / 1000 };
}
function klingState(json) {
  const d = Array.isArray(json && json.data) ? json.data[0] : json && json.data;
  if (!d) return { state: 'pending' };
  const s = d.status || d.task_status;
  if (s === 'succeeded' || s === 'succeed') {
    const vid = (d.outputs || []).find((o) => o.type === 'video') || ((d.task_result && d.task_result.videos) || [])[0];
    const imgs = (d.outputs || []).filter((o) => o.type === 'image').concat((d.task_result && d.task_result.images) || []).map((o) => o && o.url).filter(Boolean);
    if (!vid && imgs.length) return { state: 'done', image_url: imgs[0], image_urls: imgs };
    return { state: 'done', video_url: vid && vid.url };
  }
  if (s === 'failed') return { state: 'failed', error: d.message || d.task_status_msg || 'failed' };
  return { state: 'pending', status: s || '' };
}
const scrubJSON = (j, secrets) => { try { return JSON.parse(AK.scrub(JSON.stringify(j), secrets)); } catch (e) { return null; } };

// ---- the actions ----
async function tts(b, res, by) {
  const text = String(b.text || '').trim(), voice = String(b.voice_id || ''), model = String(b.model_id || 'eleven_multilingual_v2');
  const fmt = FORMATS[b.output_format] ? b.output_format : 'mp3_44100_128';
  if (!text || text.length > 5000) return fail(res, 400, 'invalid_text');
  if (!ID_RE.test(voice)) return fail(res, 400, 'invalid_voice');
  if (!MODEL_RE.test(model)) return fail(res, 400, 'invalid_model');
  const auth = await AK.authHeaders('elevenlabs');
  if (!auth) return fail(res, 409, 'not_connected');
  if (!(await reserve('tts'))) return fail(res, 429, 'cap_reached', { cap: CAPS.tts });
  const body = { text, model_id: model };
  const vs = voiceSettings(b.voice_settings); if (vs) body.voice_settings = vs;
  if (/^[a-z]{2}$/.test(String(b.language_code || ''))) body.language_code = b.language_code;
  if (Number.isInteger(b.seed)) body.seed = b.seed;
  const r = await fetch(AK.ELEVEN + '/v1/text-to-speech/' + voice + '?output_format=' + fmt, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', Accept: 'audio/mpeg' }, auth.headers), body: JSON.stringify(body) });
  const credits = Math.ceil(text.length * (/flash|turbo/.test(model) ? 0.5 : 1));
  if (!r.ok) { const e = await providerError(r, auth.secrets); await note({ by, action: 'tts', ok: false, status: r.status, chars: text.length, model, voice }); return fail(res, 502, 'provider', e); }
  const buf = Buffer.from(await r.arrayBuffer());
  const file = await saveAudio(buf), seconds = secs(buf.length, fmt);
  await note({ by, action: 'tts', ok: true, chars: text.length, seconds, bytes: buf.length, model, voice, credits, usd: Math.round(credits * USD_PER_CREDIT * 1000) / 1000 });
  answerAudio(res, buf, file, b.as, { chars: text.length, seconds });
}
async function sts(b, res, by) {
  const voice = String(b.voice_id || ''), model = String(b.model_id || 'eleven_multilingual_sts_v2');
  const fmt = FORMATS[b.output_format] ? b.output_format : 'mp3_44100_128';
  if (!ID_RE.test(voice)) return fail(res, 400, 'invalid_voice');
  if (!MODEL_RE.test(model)) return fail(res, 400, 'invalid_model');
  const auth = await AK.authHeaders('elevenlabs');
  if (!auth) return fail(res, 409, 'not_connected');
  let input;
  try { input = await inputAudio(b); } catch (e) { input = null; }
  if (!input) return fail(res, 400, 'invalid_audio');
  if (!(await reserve('sts'))) return fail(res, 429, 'cap_reached', { cap: CAPS.sts });
  const fd = new FormData();
  fd.append('audio', new Blob([input], { type: 'audio/mpeg' }), 'input.mp3');
  fd.append('model_id', model);
  const vs = voiceSettings(b.voice_settings); if (vs) fd.append('voice_settings', JSON.stringify(vs));
  if (b.remove_background_noise != null) fd.append('remove_background_noise', b.remove_background_noise ? 'true' : 'false');
  const r = await fetch(AK.ELEVEN + '/v1/speech-to-speech/' + voice + '?output_format=' + fmt, { method: 'POST', headers: Object.assign({ Accept: 'audio/mpeg' }, auth.headers), body: fd });
  if (!r.ok) { const e = await providerError(r, auth.secrets); await note({ by, action: 'sts', ok: false, status: r.status, inBytes: input.length, model, voice }); return fail(res, 502, 'provider', e); }
  const buf = Buffer.from(await r.arrayBuffer());
  const file = await saveAudio(buf), seconds = secs(buf.length, fmt), credits = Math.ceil((seconds / 60) * 1000);
  await note({ by, action: 'sts', ok: true, seconds, bytes: buf.length, inBytes: input.length, model, voice, credits, usd: Math.round(credits * USD_PER_CREDIT * 1000) / 1000 });
  answerAudio(res, buf, file, b.as, { seconds });
}
async function voices(b, res, by) {
  const auth = await AK.authHeaders('elevenlabs');
  if (!auth) return fail(res, 409, 'not_connected');
  const r = await fetch(AK.ELEVEN + '/v1/voices', { headers: auth.headers });
  if (!r.ok) return fail(res, 502, 'provider', await providerError(r, auth.secrets));
  const j = await r.json();
  await note({ by, action: 'voices', ok: true });
  res.status(200).json({ ok: true, voices: (j.voices || []).map((v) => ({ voice_id: v.voice_id, name: v.name, category: v.category, labels: v.labels || {}, preview_url: v.preview_url || '' })) });
}
async function klingCreate(b, res, by) {
  const path = String(b.path || '');
  if (!KPATH.test(path)) return fail(res, 400, 'invalid_path');
  if (!b.body || typeof b.body !== 'object' || Array.isArray(b.body)) return fail(res, 400, 'invalid_body');
  const raw = JSON.stringify(b.body);
  if (raw.length > 15 * 1024 * 1024) return fail(res, 400, 'invalid_body');
  const auth = await AK.authHeaders('kling');
  if (!auth) return fail(res, 409, 'not_connected');
  if (!(await reserve('kling'))) return fail(res, 429, 'cap_reached', { cap: CAPS.kling });
  const cost = klingCost(path, b.body);
  const r = await fetch(AK.KLING + path, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, auth.headers), body: raw });
  let j = null;
  try { j = await r.json(); } catch (e) { j = null; }
  const id = j && j.data && (j.data.id || j.data.task_id);
  const ok = r.ok && j && j.code === 0 && !!id;
  await note({ by, action: 'kling-create', ok, status: r.status, code: j ? j.code : null, path, task: id || '', model: cost.model, seconds: cost.seconds, images: cost.images, usd: ok ? cost.usd : 0 });
  res.status(ok ? 200 : 502).json(Object.assign({ ok, status: r.status, code: j ? j.code : null, message: AK.scrub((j && j.message) || '', auth.secrets).slice(0, 300), task_id: id || '', kling: scrubJSON(j, auth.secrets) }, ok ? {} : { error: 'provider' }));
}
async function klingStatus(b, res, by) {
  const id = String(b.task_id || ''), kind = KSTATUS[b.kind] ? b.kind : 'tasks';
  if (!/^[\w-]{1,80}$/.test(id)) return fail(res, 400, 'invalid_task');
  const auth = await AK.authHeaders('kling');
  if (!auth) return fail(res, 409, 'not_connected');
  const r = await fetch(AK.KLING + KSTATUS[kind](id), { headers: auth.headers });
  let j = null;
  try { j = await r.json(); } catch (e) { j = null; }
  if (!r.ok || !j || (j.code != null && j.code !== 0)) return fail(res, 502, 'provider', { status: r.status, code: j ? j.code : null, message: AK.scrub((j && j.message) || '', auth.secrets).slice(0, 300) });
  res.status(200).json(Object.assign({ ok: true }, klingState(j), { kling: scrubJSON(j, auth.secrets) }));
}

// ---- YouTube: the ad videos (unlisted only) ----
const YT_TITLE = 'Centrul360 · Epilare laser Timișoara';
const YT_DESC = 'Centrul360 Timișoara: epilare laser. www.centrul360.com/tratament-epilare';
const MAX_VIDEO = 50 * 1024 * 1024;
const isMp4 = (b) => b.length > 12 && b.toString('latin1', 4, 8) === 'ftyp';
const oneLine = (x, n) => String(x == null ? '' : x).replace(/[<>\r]/g, '').trim().slice(0, n);
const ytUrl = (id) => 'https://www.youtube.com/watch?v=' + id;
const ytNote = (privacy) => (privacy && privacy !== 'unlisted' ? 'YouTube l-a pus ' + privacy + ' (aplicația Google neverificată): în YouTube Studio pune-l Nelistat, apoi yt-status; până atunci reclama așteaptă' : '');
// an error of content-yt.js as an answer: access (the login, a permission, the day's quota: content-yt.js stop()) → 409, the
// rest (YouTube refused the video) → 502
function ytFail(res, e) {
  const msg = String((e && e.message) || 'YouTube').slice(0, 300);
  return e && e.access ? fail(res, 409, 'youtube_access', { message: msg }) : fail(res, 502, 'provider', { message: msg });
}
async function ytUpload(buf, q, res, by) {
  const key = String(q.key || '');
  const YA = require('./_lib/yt-ad-videos');
  if (!YA.KEY_RE.test(key)) return fail(res, 400, 'invalid_key');
  if (!Buffer.isBuffer(buf) || buf.length > MAX_VIDEO || !isMp4(buf)) return fail(res, 400, 'invalid_video');
  const title = oneLine(q.title, 100) || YT_TITLE, description = oneLine(q.description, 1000) || YT_DESC;
  const YT = require('./_lib/content-yt');
  const acc = await YT.access();
  if (!acc.connected) return fail(res, 409, 'not_connected', { message: acc.lost ? 'YouTube s-a deconectat: ' + acc.lost : 'YouTube nu e conectat (Integrări → YouTube)' });
  if (acc.missing.length) return fail(res, 409, 'youtube_access', { message: 'Lipsește permisiunea ' + acc.missing.join(', ') + ' (Integrări → YouTube → Conectează)' });
  const sha256 = sha(buf), doc = await YA.read(), had = doc.videos[key];
  if (had && had.sha === sha256 && YA.ID_RE.test(String(had.id || ''))) {
    return res.status(200).json({ ok: true, key, id: had.id, url: ytUrl(had.id), privacy: had.privacy, usable: YA.usable(had), reused: true, note: ytNote(had.privacy) });
  }
  if (!(await reserve('yt'))) return fail(res, 429, 'cap_reached', { cap: CAPS.yt });
  let up;
  try { up = await YT.uploadAd(buf, { title, description }); } catch (e) {
    await note({ by, action: 'yt-upload', ok: false, key, bytes: buf.length });
    return ytFail(res, e);
  }
  const v = { id: up.id, title, privacy: up.privacy || '', sha: sha256, bytes: buf.length, at: new Date().toISOString(), by };
  const fresh = await YA.read();
  if (fresh.videos[key]) fresh.history.push(Object.assign({ key, replacedAt: v.at }, fresh.videos[key]));
  fresh.videos[key] = v;
  await YA.write(fresh);
  await note({ by, action: 'yt-upload', ok: true, key, video: up.id, privacy: v.privacy, bytes: buf.length });
  res.status(200).json({ ok: true, key, id: up.id, url: ytUrl(up.id), privacy: v.privacy, usable: YA.usable(v), note: ytNote(v.privacy) });
}
async function ytStatus(b, res) {
  const YA = require('./_lib/yt-ad-videos'), YT = require('./_lib/content-yt');
  const acc = await YT.access();
  const doc = await YA.read(), keys = Object.keys(doc.videos);
  if (acc.connected && keys.length) {
    let now;
    try { now = await YT.privacyOf(keys.map((k) => doc.videos[k].id)); } catch (e) { return ytFail(res, e); }
    const at = new Date().toISOString();
    // a video YouTube no longer lists (deleted): not playable
    keys.forEach((k) => { const v = doc.videos[k]; v.privacy = now[v.id] || 'missing'; v.checkedAt = at; });
    await YA.write(doc);
  }
  const videos = Object.fromEntries(keys.map((k) => { const v = doc.videos[k]; return [k, { id: v.id, url: ytUrl(v.id), privacy: v.privacy, usable: YA.usable(v), title: v.title, at: v.at, checkedAt: v.checkedAt || '' }]; }));
  res.status(200).json({ ok: true, youtube: { connected: acc.connected, channel: acc.channel, lost: acc.lost, missing: acc.missing }, videos });
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const q = req.query || {};
  try {
    if (req.method === 'GET' && q.ticket) {
      const t = await giveTicket();
      if (!t) return fail(res, 429, 'too_many_tickets');
      res.status(200).json(await require('./claude-report').seal({ what: 'ai-media-ticket', answer: t }));
      return;
    }
    const by = await caller(req);
    if (!by) return fail(res, 401, 'unauthorized');
    if (req.method === 'GET' && q.file) {
      const m = FILE_RE.exec(String(q.file));
      if (!m) return fail(res, 400, 'invalid_file');
      const buf = await store.readBinary('ai-media/' + m[0]);
      if (!buf) return fail(res, 404, 'not_found');
      res.statusCode = 200;
      res.setHeader('Content-Type', 'audio/mpeg');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.end(buf);
      return;
    }
    if (req.method !== 'POST') return fail(res, 405, 'method_not_allowed');
    // the one action whose body is a file (the MP4 as it is), its fields in the query
    if (q.action === 'yt-upload') return await ytUpload(req.body, q, res, by);
    const b = req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) ? req.body : {};
    const fn = { tts, sts, voices, 'kling-create': klingCreate, 'kling-status': klingStatus, 'yt-status': ytStatus }[b.action];
    if (b.action === 'usage') { res.status(200).json({ ok: true, usage: await usageToday() }); return; }
    if (!fn) return fail(res, 400, 'invalid_action');
    await fn(b, res, by);
  } catch (err) {
    if (err && err.code === 'no_secret') return fail(res, 500, 'no_secret');
    console.error('ai-media:', err && err.message);
    if (!res.headersSent) fail(res, 500, 'server_error');
  }
};
module.exports.usageToday = usageToday;
module.exports.CAPS = CAPS;
