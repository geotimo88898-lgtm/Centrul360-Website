// Content → „Filmări” (the owner, 2.12: „când crezi că ar prinde mai bine ceva filmat de noi, trimite-ne o notificare,
// scriptul și cum să fie regizat, foarte simplu de citit; noi filmăm și încărcăm toate videourile needitate, tu le
// editezi după ideea ta și le dai înapoi la aprobat, apoi le postezi”).
//  - Claude (the producer, reels/PRODUCER.md „Filmările”) makes a filming request: the idea in one line, a tip for the
//    whole shoot (optional), the shots: what to film in plain words, how long, vertical or horizontal, what is said (if
//    anything) and an optional reference picture (PUT ?action=shoot_ref). Every admin hears it once; the notification
//    opens its card (#continut/filmari~<id>).
//  - The team films and uploads from the phone, shot by shot (Admin → Content → Filmări, „Încarcă” under each shot): the
//    raw videos or photos, up to 500 MB each (as the Academy's videos), in parts, straight to the store at
//    content/shoots/<id>/<shot>-<random>.<ext> (POST /api/portal-content?upload=1, then { action: 'shoot_file' }); a
//    bigger one by link (Drive, WeTransfer, iCloud).
//  - Every shot with at least one upload: „Gata de montat”. The producer lists the files (GET /api/content-intake
//    ?action=shoots, each file's url fetched with the same key from api/content-file.js ?s=<id>&f=<file>), edits them
//    and hands the reel in with shootId; the card then follows its item: „Se montează” (the producer's mark 'montaj',
//    or the item is a draft), „În Transit” (waiting for the owner's look), „Gata” (approved, deleted by him in Transit
//    like a request's item, or the mark 'gata'), shown a week from when it got done.
//  - An upload starts only for a shot of an open filming request with room left (20 files); a file refused when saved
//    (the filming gone, the shot full) is deleted unless its shot already lists it, and so are the files of a filming
//    request no longer kept (past 60).
// data/content/shoots.json: [{ id, idea, tip, at, by, state: deschis|montaj|gata|anulat, toldAt, requestId?, shots: [{ id
//   (s1, s2 …), what, secs, orient: v|h, say, ref: { n, mime, v } | null, files: [{ n, name, size, mime, at, by }],
//   links: [{ url, at, by }] }] }], the newest first, at most 60.

const crypto = require('crypto');
const { readJSON, writeJSON } = require('./store');
const R = require('./content-requests');

const KEY = 'data/content/shoots.json';
const KEEP = 60;
const SHOTS_MAX = 60, FILES_MAX = 20, LINKS_MAX = 10; // (60: George 9.12, the shoot on pieces, every line its own shot)
const FILE_MAX = 500 * 1024 * 1024;
const REF_MAX = 10 * 1024 * 1024;
const MARKS = ['deschis', 'montaj', 'gata', 'anulat'];
// what a phone gives: iPhone .mov (HEVC or H.264), Android .mp4, photos as HEIC, JPG, PNG
const TYPES = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', '3gp': 'video/3gpp',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', heif: 'image/heif', webp: 'image/webp' };
const REF_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
// a card done stays a week on the page
const SHOW_DONE_MS = 7 * 864e5;
const C = () => require('./content');
const fail = (code, status) => C().fail(code, status);
const isId = R.isId;
const clean = R.clean;
const isShot = (x) => /^s\d{1,2}$/.test(String(x || ''));
const isFile = (n) => /^s\d{1,2}-[a-z0-9]{8,32}\.(mp4|mov|m4v|webm|3gp|jpe?g|png|heic|heif|webp)$/.test(String(n || ''));
const isRef = (n) => /^ref-s\d{1,2}\.(jpg|png|webp)$/.test(String(n || ''));
const pathOf = (id, n) => 'content/shoots/' + id + '/' + n;
// an upload's path, when it belongs to that shoot and shot: its file name, else ''
function fileOf(path, id, shot) {
  const m = /^content\/shoots\/([0-9a-f-]{36})\/([^/]+)$/.exec(String(path || ''));
  return m && m[1] === id && isFile(m[2]) && m[2].split('-')[0] === shot ? m[2] : '';
}
const kindOf = (n) => (TYPES[String(n).split('.').pop().toLowerCase()] || '').split('/')[0] || 'file';
const url = (id, n, v) => C().ORIGIN() + '/api/content-file?s=' + encodeURIComponent(id) + '&f=' + encodeURIComponent(n) + (v ? '&v=' + encodeURIComponent(v) : '');
const has = (s) => !!((s.files || []).length || (s.links || []).length);
const plural = (n, one, many) => (n === 1 ? '1 ' + one : n + (n % 100 >= 20 ? ' de ' : ' ') + many);

async function list() { const l = await readJSON(KEY, []); return Array.isArray(l) ? l : []; }
const update = (fn) => C().updateKey(KEY, fn);
// a change to one shot of one shoot: fn(shot, shoot) → false leaves it as it was
async function onShot(id, shot, fn) {
  if (!isId(id)) throw fail('invalid_id');
  if (!isShot(shot)) throw fail('invalid_shot');
  const { out } = await update((l) => {
    const s = l.find((x) => x.id === id);
    if (!s || s.state === 'anulat') throw fail('not_found', 404);
    const x = (s.shots || []).find((y) => y.id === shot);
    if (!x) throw fail('not_found', 404);
    const r = fn(x, s);
    return r === false ? false : r === undefined ? true : r;
  });
  return out;
}

// ---------------------------------------------------------------- the producer: a filming request
async function create(input, by) {
  const x = input || {};
  const idea = clean(x.idea, 160);
  if (idea.length < 3) throw fail('invalid_idea');
  const raw = Array.isArray(x.shots) ? x.shots : [];
  if (!raw.length || raw.length > SHOTS_MAX) throw fail('invalid_shots');
  const shots = raw.map((s, i) => {
    const what = clean(s && s.what, 300);
    if (what.length < 3) throw fail('invalid_shot');
    const secs = Math.round(Number(s.secs));
    return { id: 's' + (i + 1), what, secs: secs >= 1 && secs <= 600 ? secs : 0, orient: s.orient === 'h' ? 'h' : 'v', say: clean(s.say, 300), ref: null, files: [], links: [] };
  });
  if (x.requestId && !(await R.exists(x.requestId))) throw fail('invalid_request');
  const sh = { id: crypto.randomUUID(), idea, tip: clean(x.tip, 200), at: new Date().toISOString(), by: clean(by, 60) || 'Claude', state: 'deschis', shots };
  if (x.requestId) sh.requestId = x.requestId;
  let gone = [];
  await update((l) => { l.unshift(sh); gone = l.splice(KEEP).map((y) => y.id); });
  await forget(gone);
  await tell(sh);
  return sh;
}
// the files of filming requests no longer kept (the oldest, past 60): nothing lists them any more, so they go
async function forget(ids) {
  if (!ids.length) return;
  try {
    const blob = require('@vercel/blob');
    for (const id of ids.filter(isId)) {
      const r = await blob.list({ prefix: 'content/shoots/' + id + '/' });
      const paths = ((r && r.blobs) || []).map((b) => b.pathname).filter((p) => p.startsWith('content/shoots/' + id + '/'));
      if (paths.length) await blob.del(paths);
    }
  } catch (e) { console.error('content shoots forget:', e.message); }
}
// the team hears it once: every admin, the bell and the phone; the notification opens the card
async function tell(sh) {
  try {
    const N = require('./notify'), store = { readJSON, writeJSON };
    await N.notifyMany(store, await N.adminIds(store), { kind: 'post', tone: 'info', go: 'continut/filmari~' + sh.id, tag: 'ct-shoot-' + sh.id,
      title: 'FILMARE NOUĂ 🎬', text: sh.idea + ' · ' + plural(sh.shots.length, 'cadru', 'cadre') + ' de filmat' });
    await update((l) => { const s = l.find((y) => y.id === sh.id); if (!s || s.toldAt) return false; s.toldAt = new Date().toISOString(); });
  } catch (e) { console.error('content shoot notify:', e.message); }
}
// a shot's reference picture (the producer's, JPG / PNG / WEBP up to 10 MB): content/shoots/<id>/ref-<shot>.<ext>
async function setRef(id, shot, mime, buf) {
  const m = String(mime || '').split(';')[0].trim().toLowerCase().replace('image/jpg', 'image/jpeg');
  const ext = REF_TYPES[m];
  if (!ext) throw fail('invalid_mime');
  if (!Buffer.isBuffer(buf) || !buf.length) throw fail('empty_body');
  if (buf.length > REF_MAX) throw fail('too_large', 413);
  const s0 = isId(id) && (await list()).find((x) => x.id === id && x.state !== 'anulat');
  if (!s0 || !(s0.shots || []).some((y) => y.id === shot)) throw fail('not_found', 404);
  const n = 'ref-' + shot + '.' + ext;
  const store = require('./store');
  await store.writeBinary(pathOf(id, n), buf, m);
  const old = await onShot(id, shot, (x) => { const prev = x.ref && x.ref.n !== n ? x.ref.n : ''; x.ref = { n, mime: m, v: Date.now().toString(36) }; return { prev }; });
  if (old && old.prev && store.removeBinary) await store.removeBinary(pathOf(id, old.prev)).catch(() => null);
  return { n };
}
// the producer's mark: 'montaj' (editing), 'gata' (done), 'anulat' (no longer needed), 'deschis' (open again)
async function mark(id, state) {
  if (!isId(id)) throw fail('invalid_id');
  if (!MARKS.includes(state)) throw fail('invalid_state');
  const { out } = await update((l) => {
    const s = l.find((x) => x.id === id);
    if (!s) return false;
    s.state = state;
    if (state === 'gata' || state === 'anulat') s.doneAt = new Date().toISOString(); else delete s.doneAt;
    return true;
  });
  if (!out) throw fail('not_found', 404);
  return true;
}
async function exists(id) { return isId(id) && (await list()).some((x) => x.id === id && x.state !== 'anulat'); }
// an upload may start (and go on, part after part: api/portal-content.js ?upload=1): its filming request open, its shot
// there and not full, so a clip is never uploaded whole only to be refused at the save
async function canUpload(id, n) {
  if (!isId(id) || !isFile(n)) return false;
  const s = (await list()).find((x) => x.id === id && x.state !== 'anulat');
  const x = s && (s.shots || []).find((y) => y.id === n.split('-')[0]);
  return !!(x && (x.files || []).length < FILES_MAX);
}

// ---------------------------------------------------------------- the team: the uploads
// a file uploaded to the store (its size read there by the caller: api/portal-content.js)
async function addFile(id, shot, path, name, size, by) {
  const n = fileOf(path, id, shot);
  if (!n) throw fail('invalid_path');
  if (!(size > 0)) throw fail('not_uploaded', 409);
  const ext = n.split('.').pop();
  try {
    // the 500 MB counted on the file as stored (the upload's own checks trust the browser's word for its size)
    if (size > FILE_MAX) throw fail('too_large', 413);
    await onShot(id, shot, (x) => {
      x.files = x.files || [];
      if (x.files.some((f) => f.n === n)) return false;
      if (x.files.length >= FILES_MAX) throw fail('too_many_files', 409);
      x.files.push({ n, name: clean(name, 80).replace(/[\\/]/g, '-') || n, size: Math.round(size), mime: TYPES[ext] || '', at: new Date().toISOString(), by: clean(by, 60) });
    });
  } catch (e) {
    // refused (too big, the filming gone or closed, the shot full): its file would stay in the store, listed nowhere.
    // Never one the shot already lists (its save sent again after a lost answer, the filming cancelled since: it may
    // open again), nor while that can't be read
    if (e && (e.status === 404 || e.status === 409 || e.status === 413) && !(await listed(id, shot, n).catch(() => true))) {
      const store = require('./store'); if (store.removeBinary) await store.removeBinary(pathOf(id, n)).catch(() => null);
    }
    throw e;
  }
  return true;
}
// a file the shot lists, whatever its filming's state
async function listed(id, shot, n) {
  const s = (await list()).find((x) => x.id === id);
  const x = s && (s.shots || []).find((y) => y.id === shot);
  return !!(x && (x.files || []).some((f) => f.n === n));
}
// a link instead of a file too big for the phone's upload (Drive, WeTransfer, iCloud)
async function addLink(id, shot, link, by) {
  let u;
  try { u = new URL(String(link || '').trim()); } catch (e) { throw fail('invalid_link'); }
  if (u.protocol !== 'https:' || !u.hostname.includes('.')) throw fail('invalid_link');
  const href = u.toString().slice(0, 600);
  await onShot(id, shot, (x) => {
    x.links = x.links || [];
    if (x.links.some((l) => l.url === href)) return false;
    if (x.links.length >= LINKS_MAX) throw fail('too_many_links', 409);
    x.links.push({ url: href, at: new Date().toISOString(), by: clean(by, 60) });
  });
  return true;
}
// a wrong upload taken off (its file deleted from the store too), or a link
async function removeFile(id, shot, n) {
  if (!isFile(n) && !/^https:\/\//.test(String(n || ''))) throw fail('invalid_file');
  const gone = await onShot(id, shot, (x) => {
    const before = (x.files || []).length + (x.links || []).length;
    x.files = (x.files || []).filter((f) => f.n !== n);
    x.links = (x.links || []).filter((l) => l.url !== n);
    return before === x.files.length + x.links.length ? false : { file: isFile(n) ? n : '' };
  });
  if (gone && gone.file) { const store = require('./store'); if (store.removeBinary) await store.removeBinary(pathOf(id, gone.file)).catch(() => null); }
  return !!gone;
}

// ---------------------------------------------------------------- the state, as the page and the producer read it
// filmare (shots still to film), de_montat (every shot has an upload), montaj (the producer edits: his mark, or the item is
// a draft or being redone), transit (the item waits for the owner's look), gata (approved, every item made from it
// deleted by him, or the producer's mark; doneAt: when)
function stateOf(s, items) {
  const shots = s.shots || [];
  const base = { total: shots.length, done: shots.filter(has).length };
  if (s.state === 'anulat') return Object.assign(base, { state: 'anulat' });
  const all = (items || []).filter((it) => it && it.shootId === s.id && !it.removed), mine = all.filter((it) => !it.dropped);
  const rev = (it) => it.review || 'pending';
  if (mine.some((it) => it.state === 'ready' && rev(it) === 'pending')) return Object.assign(base, { state: 'transit' });
  const ok = mine.filter((it) => it.state === 'ready' && rev(it) === 'approved');
  if (s.state === 'gata' || ok.length || (all.length && !mine.length)) {
    const doneAt = [s.state === 'gata' ? s.doneAt : ''].concat(ok.map((it) => it.approvedAt || it.reviewedAt), mine.length ? [] : all.map((it) => it.droppedAt)).filter(Boolean).sort().pop() || '';
    return Object.assign(base, { state: 'gata', doneAt });
  }
  if (s.state === 'montaj' || mine.length) return Object.assign(base, { state: 'montaj' });
  return Object.assign(base, { state: base.done === base.total ? 'de_montat' : 'filmare' });
}
const fileView = (id, f) => ({ n: f.n, name: f.name, size: f.size, mime: f.mime, kind: kindOf(f.n), at: f.at, by: f.by || '', url: url(id, f.n) });
function shotsView(s) {
  return (s.shots || []).map((x) => ({ id: x.id, what: x.what, secs: x.secs || 0, orient: x.orient === 'h' ? 'h' : 'v', say: x.say || '',
    ref: x.ref ? url(s.id, x.ref.n, x.ref.v) : '', files: (x.files || []).map((f) => fileView(s.id, f)), links: (x.links || []).map((l) => ({ url: l.url, at: l.at, by: l.by || '' })) }));
}
// the page: the open ones and the ones done in the last week (from when they got done), the newest first
function view(shoots, items, nowMs) {
  const now = nowMs || Date.now();
  return (shoots || []).map((s) => Object.assign({ id: s.id, idea: s.idea, tip: s.tip || '', at: s.at, by: s.by || '', requestId: s.requestId || '', doneAt: '' }, stateOf(s, items), { shots: shotsView(s) }))
    .filter((s) => s.state !== 'anulat' && !(s.state === 'gata' && now - (Date.parse(s.doneAt || s.at) || 0) > SHOW_DONE_MS))
    .slice(0, 20);
}
// the producer: every shoot not cancelled nor done, with its files (each url fetched with the producer's key)
function forProducer(shoots, items, all) {
  return (shoots || []).map((s) => Object.assign({ id: s.id, idea: s.idea, tip: s.tip || '', at: s.at, requestId: s.requestId || '', mark: s.state }, stateOf(s, items), { shots: shotsView(s) }))
    .filter((s) => all || (s.state !== 'anulat' && s.state !== 'gata'));
}

module.exports = { KEY, TYPES, FILE_MAX, FILES_MAX, REF_MAX, MARKS, list, create, setRef, mark, exists, canUpload, addFile, addLink, removeFile, stateOf, view, forProducer, fileOf, isFile, isRef, isShot, pathOf, url };
