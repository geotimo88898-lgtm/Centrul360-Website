// Conținut (the owner, 12.11: „infrastructura să funcționeze la infinit, content infinit”): the organic reels and
// carousels a Claude session renders (reels/engine) and hands in here a week at a time (reels/PRODUCER.md); the admin
// cross-shuffles each week on the networks (api/_lib/content-plan.js), the owner approves the week on Sunday in
// Admin → Conținut (or sends an item back to be redone), and the clock posts only what is approved
// (content-post.js) and reads its numbers (content-stats.js).
//
// data/content/items.json: [{ id, kind: reel|carousel|slideshow|story, rubric, topic, keyword, caption, captions: { tt, yt,
//   ig, fb } (a text per network, `caption` when one is missing), week: 'YYYY-MM-DD' (its Monday), review: pending|
//   approved|redo, redoNote, reviewedAt, redoAt, replacedAt, files: [{ name, path, mime, size, w, h, dur, v, role }],
//   cover, state: draft|ready, createdAt, readyAt, plan: [{ net: tt|yt|ig|fb, kind: reel|carousel|slideshow, slot:
//   0|1|'p', at, state: planned|todo|posting|posted|error|waiting_access|skipped|missed, postId, url, error, tries,
//   container, startedAt, hold, and for a network posted from the app (content-app.js): todoAt, toldAt, snoozeUntil,
//   manual, markedAt, match, skips }], stats: { <net>: { at, views, reach, likes, comments, shares, saves, watch } },
//   hook (the first words said), hookType (intrebare, cifra, contra, pov, socant, poveste …), topicTag (the topic family,
//   hifu-gusa), ideaId (the owner's idea it makes, data/content/ideas.json), variantOf (the evergreen winner it makes
//   again with a new hook), firstComment (the account's first comment under the post, content-post.js), boosts
//   (content-boost.js), promo ('card-sarbatori': see PROMOS), seq { id, i, n } and evergreen (stories, content-plan.js),
//   requestId (made for the owner's „Cere content”, content-requests.js), shootId (edited from the team's footage,
//   content-shoots.js), dropped / droppedAt (deleted from Transit or taken out with Scoate: never posts; a story's frame
//   takes its whole sequence with it), reposts (a reel's older posts on a network it went to again, content-plan.js) }]
// A reel or a carousel is planned continuously (content-plan.js plan(), the owner, 2.12: „să avem tot timpul reeluri
//   zilnice”): every change below re-plans in the same write, `week` only names the producer's batch. An entry may carry
//   `run` (the spread it belongs to) and `repost` (an old reel posted again, the last resort).
// A story (the owner, 21.11): one 9:16 picture (JPG), or one 9:16 MP4 up to 60 s (a JPG cover may come with it, only
//   for the board); no text under it (Instagram and Facebook stories have none), so no captions are needed.
// A promo item (the owner, 21.11: „putem face și hard marketing organic cu cardul cadou”): the organic posts for one sale
//   of ours (PROMOS) may name its prices, the offer and the link in bio, which the organic rules otherwise refuse; every
//   other rule (Meta's words, promises, defects, diacritics, dashes) still holds.
// A reel has two videos (the owner, 14.11): the preview with his music, only to approve it (it never goes out: the
//   track isn't licensed for the networks), and the clean one, voice and sound effects only (role 'clean'), the one
//   that goes out: shared from the phone, where he puts a licensed sound on inside TikTok / Instagram (content-app.js),
//   or posted by the API for a network in 'auto' mode. media() keeps them apart.
// data/content/settings.json: { on, nets, modes: { tt, yt, ig, fb: app|auto }, startWeek, warmWeeks, quotas: { warm,
//   full }, times, photoTime, competitors }
// data/content/state.json: the clock's marks (the day's stats, the week's top, the permission notice, the notices
//   about the weekly batch, the safety net: Saturday evening a week still incomplete, Monday 11:00 nothing going out)
// data/content/ideas.json: the owner's ideas for the next weeks [{ id, text, rubric, state: new|used, at, usedAt,
//   itemId, source? ('comentarii': a question people ask again and again, content-insights.js) }]; the producer makes
//   the owner's first, then the ones from the comments (reels/PRODUCER.md)
// The insights (content-insights.js): the status gives the producer the latest week's analysis (`analysis`), the
//   first thing read after the items to redo.
// The texts are checked before they go (qa): each network's limits, the words Meta and the owner refuse, the long
//   dashes, the diacritics. A problem stops 'ready' (and the posting, content-post.js); a warning shows on the board.
// The files: content/<id>/<name> (private in the store), served publicly by api/content-file.js, because Instagram
// and Facebook fetch them by URL; the ids are random UUIDs, `v` makes a replaced file a new URL.

const crypto = require('crypto');
const { readJSON, writeJSON, readJSONTagged, writeJSONIf } = require('./store');
const P = require('./content-plan');
const { dedash } = require('./dedash');

const KEY = 'data/content/items.json';
const SET_KEY = 'data/content/settings.json';
const STATE_KEY = 'data/content/state.json';
const IDEAS_KEY = 'data/content/ideas.json';
// the stock warning's marks (stockWatch): { open, since, req, pushDay }, a file of its own written with a compare-and-set
const STOCK_KEY = 'data/content/stock.json';
const KINDS = P.KINDS;
// never the word „mit” nor a „Mit sau adevăr?” format (the owner, 13.11)
const RUBRICS = ['Cazuri', 'Ce nu-ți spune nimeni', 'Unde se duce, de fapt', 'Experimentul', 'Ce se întâmplă de fapt', 'Întrebarea zilei', 'Nuki', 'Top 3'];
const HOOK_TYPES = ['intrebare', 'cifra', 'contra', 'pov', 'socant', 'poveste'];
// what the producer may send per text (each network's own limit is checked by qa, so a text too long is refused, not cut)
const IN_MAX = 6000;
// the sales the organic posts may sell openly (the owner, 21.11), until when (the plan never puts one after it)
const PROMOS = P.PROMOS;
const MIMES = { 'video/mp4': 'mp4', 'image/jpeg': 'jpg', 'image/png': 'png' };
const MAX_BYTES = 60 * 1024 * 1024;
const CAP_MAX = { tt: 2200, yt: 100, ig: 2200, fb: 5000 };
const NET_NAME = { tt: 'TikTok', yt: 'YouTube', ig: 'Instagram', fb: 'Facebook' };
const ORIGIN = () => String(process.env.CONTENT_PUBLIC_ORIGIN || 'https://admin.centrul360.com').replace(/\/+$/, '');
const fileUrl = (id, name, v) => ORIGIN() + '/api/content-file?i=' + encodeURIComponent(id) + '&n=' + encodeURIComponent(name) + (v ? '&v=' + encodeURIComponent(v) : '');
const isId = (x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(x || ''));
const isName = (x) => /^[\w-]{1,60}\.(mp4|jpe?g|png)$/i.test(String(x || ''));
const pathOf = (id, name) => 'content/' + id + '/' + name;
// no long dashes, ș and ț with the comma (never the cedilla)
const clean = (s, n) => dedash(String(s == null ? '' : s)).replace(/\r/g, '').replace(/ş/g, 'ș').replace(/Ş/g, 'Ș').replace(/ţ/g, 'ț').replace(/Ţ/g, 'Ț').trim().slice(0, n);
const fold = (s) => String(s == null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const slug = (s, n) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, n || 40);
function fail(code, status, extra) { const e = new Error(code); e.status = status || 400; if (extra) e.extra = extra; return e; }
const findItem = (list, id) => list.find((x) => x.id === id);
// the link a story leads to (the owner, 21.11: the CTA is always a link straight to the site, a link sticker posted from the
// phone): links { ig, fb } given with the item, else the sale's own link with utm per network
const SALE_LINK = { 'card-sarbatori': 'https://www.centrul360.com/card-sarbatori?utm_source={src}&utm_medium=story&utm_campaign=card' };
const SRC = { ig: 'instagram', fb: 'facebook' };
function linksOf(x) {
  const out = {};
  ['ig', 'fb'].forEach((n) => { try { const u = new URL(String((x || {})[n] || '')); if (u.protocol === 'https:' && /(^|\.)centrul360\.com$/.test(u.hostname)) out[n] = u.href; } catch (e) { /* not a link */ } });
  return out;
}
const linkFor = (it, net) => (it && it.links && it.links[net]) || (it && it.promo && SALE_LINK[it.promo] ? SALE_LINK[it.promo].replace('{src}', SRC[net] || net) : '');
// a promo still on (its last day in Bucharest not past)
const promoOn = (it, now) => !!(it && it.promo && PROMOS[it.promo] && P.roDay(now || Date.now()) <= PROMOS[it.promo]);

// a change to the items that never overwrites one made meanwhile (the clock posting while the producer uploads)
async function updateKey(key, fn) {
  for (let i = 0; i < 8; i++) {
    const { data, etag } = await readJSONTagged(key, []);
    const list = Array.isArray(data) ? data : [];
    const out = await fn(list);
    if (out === false) return { list, out };
    if (await writeJSONIf(key, list, etag)) return { list, out };
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
  }
  throw new Error('content: ' + key + ' busy');
}
const update = (fn) => updateKey(KEY, fn);

// The weekly model came on 12.11: an item from before it (no week) belongs to the week after the one it was made in,
// waits for the owner's look, and its entries not started yet are planned again in the new model.
const unweeked = (it) => !it.week;
function migrate(list, st, now) {
  const weeks = new Set();
  list.forEach((it) => {
    if (!unweeked(it)) return;
    it.week = P.addDays(P.mondayOf(P.roDay(Date.parse(it.createdAt) || now)), 7);
    if (!it.review) it.review = 'pending';
    if (!it.captions) it.captions = {};
    it.plan = (it.plan || []).filter((e) => !((e.state === 'planned' || e.state === 'waiting_access') && !(e.tries > 0)));
    if (it.state === 'ready' && !it.removed) weeks.add(it.week);
  });
  [...weeks].sort().forEach((w) => P.replanWeek(list, w, st, now));
  P.plan(list, st, now);
  return weeks.size;
}

// The one-time changes of the saved settings, each made once (its id in settings.applied, with when), at the first read
// after it ships, so what he sets later in Setări wins:
//  - max-2026-12-02 (the owner, 2.12: „eu zic să postăm maximum, să facem reel-uri și așa avem cele mai mari șanse să
//    prindă un video”, then „încă nu face reel-urile, doar infrastructura, să o avem ready”): the most each network takes,
//    TikTok and YouTube 3 reels a day, Instagram and Facebook 2, at their times (the first stays the daily one), and the
//    producer's new reels paused (Setări, „Producția de reel-uri”).
const ONCE = [{
  id: 'max-2026-12-02',
  apply(s) {
    const Q = { tt: 21, yt: 21, ig: 14, fb: 14 };
    const T = { tt: ['20:30', '13:00', '08:30'], yt: ['18:30', '12:30', '08:00'], ig: ['20:00', '13:00'], fb: ['20:00', '13:30'] };
    P.NETS.forEach((n) => { s.quotas.full[n] = Object.assign({}, s.quotas.full[n], { reel: Q[n] }); s.times[n] = T[n].slice(); });
    // a carousel never at a reel's time: one that would be keeps its default
    P.PHOTO_NETS.forEach((n) => { if (T[n].includes(s.photoTime[n]) && !T[n].includes(P.DEFAULTS.photoTime[n])) s.photoTime[n] = P.DEFAULTS.photoTime[n]; });
    s.produce = false;
  },
}];
const pendingOnce = (raw) => ONCE.filter((m) => !((raw && raw.applied) || {})[m.id]);
// the changes not made yet, made and written (only by the read whose write lands: two at once make them once)
async function applyOnce() {
  for (let i = 0; i < 6; i++) {
    const { data, etag } = await readJSONTagged(SET_KEY, null);
    const todo = pendingOnce(data);
    if (!todo.length) return data;
    const s = P.settingsOf(data), at = new Date().toISOString();
    todo.forEach((m) => { m.apply(s); s.applied[m.id] = at; });
    const next = P.settingsOf(s);
    if (await writeJSONIf(SET_KEY, next, etag)) { console.log('content settings once:', todo.map((m) => m.id).join(', ')); return next; }
    await new Promise((r) => setTimeout(r, 40 + Math.random() * 120));
  }
  return readJSON(SET_KEY, null);
}
// the competitors' names (Setări), kept for qa() called without them (the poster)
let COMPETITORS = [];
const settings = async () => {
  let raw = await readJSON(SET_KEY, null);
  if (pendingOnce(raw).length) raw = await applyOnce();
  const st = P.settingsOf(raw); COMPETITORS = st.competitors; return st;
};
async function items() {
  const l = await readJSON(KEY, []);
  const list = Array.isArray(l) ? l : [];
  if (!list.some(unweeked)) return list;
  const st = await settings();
  const { list: done } = await update((x) => (x.some(unweeked) ? (migrate(x, st, Date.now()), undefined) : false));
  return done;
}
// a partial change of the settings: the networks, times, photo times and quotas merge with what is there
async function saveSettings(patch) {
  // (the one-time changes first: a save never undoes one, nor is undone by it)
  let raw = await readJSON(SET_KEY, null);
  if (pendingOnce(raw).length) raw = await applyOnce();
  const cur = P.settingsOf(raw);
  const p = patch || {};
  const next = Object.assign({}, cur, p);
  next.nets = Object.assign({}, cur.nets, p.nets || {});
  next.modes = Object.assign({}, cur.modes);
  P.NETS.forEach((n) => { if (p.modes && P.MODES.includes(p.modes[n])) next.modes[n] = p.modes[n]; });
  next.times = Object.assign({}, cur.times, p.times || {});
  next.photoTime = Object.assign({}, cur.photoTime, p.photoTime || {});
  next.storyTimes = Object.assign({}, cur.storyTimes, p.storyTimes || {});
  if (typeof p.storyGuard === 'boolean') next.storyGuard = p.storyGuard;
  if (typeof p.repost === 'boolean') next.repost = p.repost;
  if (typeof p.produce === 'boolean') next.produce = p.produce;
  // the one-time changes made stay made (never from a patch)
  next.applied = cur.applied;
  if (p.storyMode === 'app' || p.storyMode === 'auto') next.storyMode = p.storyMode;
  next.quotas = { warm: {}, full: {} };
  ['warm', 'full'].forEach((w) => P.NETS.forEach((n) => { next.quotas[w][n] = Object.assign({}, cur.quotas[w][n], (p.quotas && p.quotas[w] && p.quotas[w][n]) || {}); }));
  const st = P.settingsOf(next);
  await writeJSON(SET_KEY, st);
  COMPETITORS = st.competitors;
  return st;
}

// the week an item goes in: the Monday of the date given (none: next week); never a week that has ended
function weekFor(x, now) {
  const cur = P.weekOf(now);
  if (x == null || x === '') return P.addDays(cur, 7);
  if (!P.isDay(x)) throw fail('invalid_week');
  const w = P.mondayOf(String(x));
  if (w < cur) throw fail('past_week');
  return w;
}
// the producer's texts per network (kept whole: qa() refuses one over its network's limit instead of cutting it)
function captionsOf(x) {
  const out = {};
  if (x && typeof x === 'object') P.NETS.forEach((n) => { const c = clean(x[n], IN_MAX); if (c) out[n] = c; });
  return out;
}
// the text an item goes out with on a network
const captionFor = (it, net) => String((it.captions && it.captions[net]) || it.caption || '');
// the hook's style: a short word (intrebare, cifra, contra, pov, socant, poveste …)
const hookTypeOf = (x) => slug(x, 20);
// the first comment under the post (content-post.js writes it from the account): one line
const oneLine = (x, n) => clean(String(x == null ? '' : x).replace(/\s+/g, ' '), n);

// a new item (no files yet, not planned); an idea of the owner's it makes is marked used
async function create(input) {
  const x = input || {};
  if (!KINDS.includes(x.kind)) throw fail('invalid_kind');
  const now = Date.now();
  const it = { id: crypto.randomUUID(), kind: x.kind, rubric: clean(x.rubric, 60), topic: clean(x.topic, 160), keyword: clean(x.keyword, 40).toUpperCase(),
    caption: clean(x.caption, IN_MAX), captions: captionsOf(x.captions), week: weekFor(x.week, now), review: 'pending', redoNote: '',
    files: [], cover: '', state: 'draft', createdAt: new Date(now).toISOString(), plan: [], stats: {} };
  if (x.hook) it.hook = clean(x.hook, 200);
  if (x.hookType) it.hookType = hookTypeOf(x.hookType);
  if (x.topicTag) it.topicTag = slug(x.topicTag);
  if (x.firstComment) it.firstComment = oneLine(x.firstComment, 280);
  // the look and the ending (reels v2), so the producer never makes two alike in a row
  if (x.theme) it.theme = slug(x.theme, 30);
  if (x.endType) it.endType = slug(x.endType, 12);
  if (x.promo != null && x.promo !== '') { if (!PROMOS[x.promo]) throw fail('invalid_promo'); it.promo = x.promo; }
  // a story of a sequence (content-plan.js): { id, i (from 0), n (2-10) }; an evergreen story (the coverage guard's reserve)
  if (x.seq) {
    const id = slug(x.seq.id, 40), i = Number(x.seq.i), n = Number(x.seq.n);
    if (x.kind !== 'story' || !id || !Number.isInteger(i) || !Number.isInteger(n) || n < 2 || n > 10 || i < 0 || i >= n) throw fail('invalid_seq');
    it.seq = { id, i, n };
  }
  if (x.evergreen) { if (x.kind !== 'story') throw fail('invalid_evergreen'); it.evergreen = true; }
  if (x.links) it.links = linksOf(x.links);
  if (x.variantOf) {
    if (!isId(x.variantOf) || !findItem(await items(), x.variantOf)) throw fail('invalid_variant');
    it.variantOf = x.variantOf;
  }
  if (x.ideaId) {
    const idea = (await ideas()).find((d) => d.id === String(x.ideaId));
    if (!idea) throw fail('invalid_idea');
    it.ideaId = idea.id;
  }
  // made for the owner's „Cere content” (content-requests.js) or edited from the team's footage (content-shoots.js):
  // the request's and the filming card's state follow the item
  if (x.requestId) { if (!(await require('./content-requests').exists(String(x.requestId)))) throw fail('invalid_request'); it.requestId = String(x.requestId); }
  if (x.shootId) { if (!(await require('./content-shoots').exists(String(x.shootId)))) throw fail('invalid_shoot'); it.shootId = String(x.shootId); }
  await update((list) => { list.push(it); });
  if (it.ideaId) await useIdea(it.ideaId, it.id).catch((e) => console.error('content idea:', e.message));
  return it;
}

// a file's role: '' (the preview, or a photo) or 'clean' (a reel's video without music, for the owner to post from the
// phone with a licensed sound)
const ROLES = ['', 'clean'];
const isClean = (f) => !!f && f.role === 'clean';
// one file of a draft: stored at content/<id>/<name>, its size and length read from it; hint.role 'clean' marks a
// reel's video without music (a second clean one, under another name, takes the first one's place)
async function addFile(id, name, mime, buf, hint) {
  if (!isId(id)) throw fail('invalid_id');
  if (!isName(name)) throw fail('invalid_name');
  mime = String(mime || '').split(';')[0].trim().toLowerCase();
  if (mime === 'image/jpg') mime = 'image/jpeg';
  if (!MIMES[mime]) throw fail('invalid_mime');
  const ext = name.split('.').pop().toLowerCase().replace('jpeg', 'jpg');
  if (ext !== MIMES[mime]) throw fail('name_mime_mismatch');
  const h = hint || {};
  const role = String(h.role == null ? '' : h.role).trim().toLowerCase();
  if (!ROLES.includes(role)) throw fail('invalid_role');
  if (role === 'clean' && mime !== 'video/mp4') throw fail('clean_not_mp4');
  if (!Buffer.isBuffer(buf) || !buf.length) throw fail('empty_body');
  if (buf.length > MAX_BYTES) throw fail('too_large', 413);
  const cur = findItem(await items(), id);
  if (!cur) throw fail('not_found', 404);
  if (cur.state !== 'draft') throw fail('already_ready', 409);
  if (role === 'clean' && cur.kind !== 'reel') throw fail('clean_only_reel');
  const got = require('./content-media').probe(buf, mime) || {};
  const f = { name, path: pathOf(id, name), mime, size: buf.length, w: got.w || Number(h.w) || 0, h: got.h || Number(h.h) || 0, dur: got.dur || Number(h.dur) || 0, read: !!(got.w || got.dur),
    v: Date.now().toString(36) + crypto.randomBytes(2).toString('hex') };
  if (role) f.role = role;
  const store = require('./store');
  await store.writeBinary(f.path, buf, mime);
  const { out: gone } = await update((list) => {
    const it = findItem(list, id);
    if (!it) return false;
    const old = (it.files || []).filter((x) => x.name !== name && role === 'clean' && isClean(x));
    it.files = (it.files || []).filter((x) => x.name !== name && !old.includes(x)).concat(f);
    return old.map((x) => x.path);
  });
  if (Array.isArray(gone) && gone.length && store.removeBinary) await Promise.all(gone.map((p) => store.removeBinary(p).catch(() => null)));
  return f;
}

// does the item hold what its kind needs? [] when it does, else the reasons (Romanian, for the producer's log)
const ratio = (f) => (f.w && f.h ? f.w / f.h : 0);
const near = (r, want) => r && Math.abs(r - want) / want <= 0.02;
function problems(it) {
  const files = it.files || [], out = [];
  const all = files.filter((f) => f.mime === 'video/mp4'), jpgs = files.filter((f) => f.mime === 'image/jpeg'), imgs = files.filter((f) => /^image\//.test(f.mime));
  const vids = all.filter((f) => !isClean(f)), clean = all.filter(isClean);
  const lacking = it.kind === 'story' ? [] : P.netsFor(it.kind).filter((n) => !captionFor(it, n).trim());
  if (lacking.length) out.push('lipsește textul de sub postare pentru ' + lacking.map((n) => NET_NAME[n]).join(', ') + ' (caption sau captions)');
  if (it.kind === 'reel') {
    if (vids.length !== 1) out.push('un reel are exact un MP4 cu muzică (are ' + vids.length + ')' + (vids.length > 1 && !clean.length ? '; varianta fără muzică se urcă cu role=clean' : ''));
    else {
      const v = vids[0];
      if (!near(ratio(v), 9 / 16)) out.push('MP4-ul nu e 9:16 (' + v.w + 'x' + v.h + ')');
      if (!v.dur || v.dur > 90) out.push('MP4-ul are ' + (v.dur || '?') + ' s (maxim 90)');
      if (v.dur && v.dur < 3) out.push('MP4-ul are sub 3 s');
    }
    // the clean one: the same video, without the music
    if (clean.length > 1) out.push('un reel are cel mult un MP4 fără muzică (are ' + clean.length + ')');
    else if (clean.length) {
      const c = clean[0], v = vids.length === 1 ? vids[0] : null;
      if (!near(ratio(c), 9 / 16)) out.push('MP4-ul fără muzică nu e 9:16 (' + c.w + 'x' + c.h + ')');
      if (v && v.dur && c.dur && Math.abs(c.dur - v.dur) > 1) out.push('MP4-ul fără muzică are ' + c.dur + ' s, cel cu muzică ' + v.dur + ' s (aceeași durată)');
      if (!c.dur) out.push('MP4-ul fără muzică nu se poate citi');
    }
    if (jpgs.length !== 1) out.push('un reel are exact o copertă JPG (are ' + jpgs.length + ')');
    if (files.length !== all.length + jpgs.length) out.push('un reel are doar MP4 și JPG');
  } else if (it.kind === 'carousel' || it.kind === 'slideshow') {
    const what = it.kind === 'carousel' ? 'caruselului' : 'slideshow-ului';
    if (all.length) out.push('un ' + (it.kind === 'carousel' ? 'carusel' : 'slideshow') + ' are doar poze');
    if (imgs.length < 2 || imgs.length > 10) out.push('un ' + (it.kind === 'carousel' ? 'carusel' : 'slideshow') + ' are 2-10 poze (are ' + imgs.length + ')');
    if (imgs.some((f) => f.mime !== 'image/jpeg')) out.push('pozele ' + what + ' sunt JPG (Instagram nu primește PNG)');
    const rs = imgs.map(ratio);
    if (rs.some((r) => !(near(r, 4 / 5) || near(r, 1)))) out.push('pozele ' + what + ' sunt 4:5 sau 1:1');
    if (rs.length && !rs.every((r) => Math.abs(r - rs[0]) / rs[0] <= 0.02)) out.push('pozele ' + what + ' au același format');
  } else if (it.kind === 'story') {
    // one picture, or one video (a JPG with it only as its cover on the board)
    if (vids.length > 1 || clean.length) out.push('un story are cel mult un MP4 (are ' + all.length + ')');
    if (imgs.some((f) => f.mime !== 'image/jpeg')) out.push('pozele unui story sunt JPG');
    if (!vids.length && jpgs.length !== 1) out.push('un story are o poză JPG sau un MP4 (are ' + jpgs.length + ' poze)');
    if (vids.length && jpgs.length > 1) out.push('un story video are cel mult o copertă JPG');
    const main = vids[0] || jpgs[0];
    if (main && !near(ratio(main), 9 / 16)) out.push((vids.length ? 'MP4-ul' : 'poza') + ' nu e 9:16 (' + main.w + 'x' + main.h + ')');
    if (vids.length === 1 && (!vids[0].dur || vids[0].dur > 60)) out.push('MP4-ul are ' + (vids[0].dur || '?') + ' s (maxim 60 într-un story)');
    if (vids.length === 1 && vids[0].dur && vids[0].dur < 3) out.push('MP4-ul are sub 3 s');
  }
  return out;
}
// what doesn't stop an item but the owner should know: a reel without its clean video (until it comes, the one with
// the music is what goes out, from the phone and through the API)
function fileWarnings(it) {
  const out = [];
  if (it && it.kind === 'reel' && (it.files || []).some((f) => f.mime === 'video/mp4') && !(it.files || []).some(isClean)) out.push('lipsește MP4-ul fără muzică (role=clean), pentru postarea din aplicație');
  return out;
}
// the files in the order they go out (carousel: by name, 01.jpg, 02.jpg …). A reel: `video` is the one that goes out on
// the networks (the clean one, without the music; the preview while a reel has no clean one), `preview` the one with
// the owner's music (his look, never posted), `clean` the one without (null when it hasn't come)
const natural = (a, b) => a.name.localeCompare(b.name, 'en', { numeric: true });
function media(it) {
  const files = (it.files || []).slice().sort(natural);
  const preview = files.find((f) => f.mime === 'video/mp4' && !isClean(f)) || null;
  const clean = files.find((f) => f.mime === 'video/mp4' && isClean(f)) || null;
  const video = clean || preview;
  const images = files.filter((f) => /^image\//.test(f.mime));
  const photos = it.kind === 'carousel' || it.kind === 'slideshow';
  const cover = !photos && video ? (images.find((f) => f.mime === 'image/jpeg') || null) : null;
  return { video, preview, clean, images: photos ? images : video ? [] : images.slice(0, 1), cover };
}

// ---------------------------------------------------------------- the texts' check before they go (qa)
// On the folded text (no diacritics, lower case). A problem: Meta refuses it, it promises, it sells, or the owner's
// rules forbid it (reels/README.md): the item is not 'ready' and the poster holds it. A warning: shown on the board.
const RISKS = [
  [/\bgarant/, '„garantat”: rezultatele nu se garantează'],
  [/\b(slab\w*|pierz\w*|pierd\w*|scap\w*( de)?|da\w* jos|topes\w*|minus)\s+(de\s+|pana la\s+|cel putin\s+)?\d+([.,]\d+)?\s*(kg|kilo\w*|cm|centimetr\w*|marimi|numere)\b|(^|\s)-\s?\d+([.,]\d+)?\s?(kg|cm)\b|\b\d+([.,]\d+)?\s?(kg|kilograme|cm|centimetri)\s+(mai putin|in minus|jos|pierdut\w*|topit\w*)/, 'kilograme sau centimetri promiși („slăbești X kg”)'],
  [/\bvindec/, '„vindecă”: nu e tratament pentru boli'],
  [/\b(fara|zero|0)\s+(nici\s?un\s+)?risc/, '„fără riscuri”: riscurile nu se neagă'],
  [/\b100\s?%|\bsuta la suta\b/, '„100%”: fără promisiuni absolute'],
  [/\b(recomandat|aprobat|validat|avizat|testat|verificat)\w*\s+de\s+(medic|doct|dermatolog|specialist)|\b(testat|dovedit|demonstrat)\w*\s+clinic|\bclinic\s+(testat|dovedit|demonstrat)|\b(medicul|doctorul|dermatologul|medicii|doctorii)\s+(nostru|nostri|noastre)\b|\bdr\.\s?[a-z]/, 'pretinde medici sau dovezi clinice'],
  [/\bai\s+(o\s+|un\s+)?(burt\w*|gus[ai]\w*|barbie dubla|celulit\w*|riduri|pete|vergetur\w*|grasime\w*|kilograme|colac\w*)\b|\b(esti|sunteti)\s+(gras[ae]?|plinut\w*|urat\w*|batran\w*)\b|\bte deranjeaza\s+(burt\w*|gus\w*|celulit\w*|riduril\w*|petele|kilogramele|colac\w*)|\burasti ce vezi\b/, 'vorbește despre defectul celui care citește („Ai gușă?”)'],
  [/\d[\d.,]*\s*(lei|ron|euro|eur)\b|€/, 'are un preț'],
  [/\b(pret|pretul|preturi\w*|ofert\w*|promoti\w*|discount\w*|reduceri\w*)\b|\breducere\s+(de\s+)?\d|\d+\s?%\s+reducere|\b(evaluar\w*|sedint\w*)\s+gratuit\w*/, 'vorbește despre preț, ofertă sau reducere'], // „consultația gratuită” is allowed (the owner, 15.11)
  [/\bprogrameaza(-|\s)?te\b|\bprogramar\w*|\bfa(-|\s)?ti\s+(o\s+)?programare|\bsuna(-|\s)?ne\b|\bwhatsapp\b/, 'cheamă la programare („programează-te”)'],
  [/https?:\/\/|\bwww\.|\b[a-z0-9-]+\.(ro|com|net|eu)\b|\blink\w*\b/, 'are un link'],
];
// the RISKS a promo post may say: the price, the offer, the call to buy, the link
const PROMO_FREE = [7, 8, 9, 10];
// [the words, the warning, the problem that says it already]
const SOFT = [
  [/\bslab\w*/, '„slăbit”: mai sigur „conturare”, „grăsime localizată”', 1],
  [/\b(definitiv\w*|permanent\w*|pentru totdeauna)\b/, '„definitiv”: rezultatele diferă de la o persoană la alta'],
  [/\b(miracol\w*|minun(e|i|ea|ile)|magic\w*|instant\w*)\b/, 'promisiune prea mare („miracol”, „instant”)'],
  [/\b(medic\w*|doctor\w*|dermatolog\w*)\b/, '„medic”: fără pretenții medicale', 5],
];
const RO_WORDS = new Set(['si', 'sa', 'in', 'este', 'pentru', 'care', 'nu', 'cu', 'pe', 'mai', 'sau', 'dupa', 'fara', 'ce', 'cum', 'iti', 'te', 'ne', 'din', 'la', 'de']);
const hashtags = (t) => (String(t).match(/#[\p{L}\p{N}_]+/gu) || []).length;
// a long Romanian text with no ă, â, î, ș, ț at all (the hashtags and links left out)
function noDiacritics(t) {
  const s = String(t).replace(/#[\p{L}\p{N}_]+/gu, ' ').replace(/@[\w.]+/g, ' ').replace(/https?:\/\/\S+/g, ' ');
  if ((s.match(/\p{L}/gu) || []).length < 80 || /[ăâîșțşţ]/i.test(s)) return false;
  return fold(s).split(/[^a-z]+/).filter((w) => RO_WORDS.has(w)).length >= 3;
}
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// one network's text: { problems, warnings } (Romanian, without the network's name)
function qaText(text, net, it, competitors) {
  const t = String(text || ''), f = fold(t), problems = [], warnings = [];
  if (!t.trim()) return { problems, warnings };
  if (net === 'yt') {
    // YouTube (content-yt.js): the first line is the title, with #shorts; the rest the description
    const lines = t.split('\n'), k = lines.findIndex((l) => l.trim());
    const first = (k >= 0 ? lines[k] : '').replace(/#shorts\b/ig, '').replace(/\s+/g, ' ').trim();
    const title = first + ' #shorts', desc = k >= 0 ? lines.slice(k + 1).join('\n').trim() : '';
    if (title.length > 100) problems.push('titlul are ' + title.length + ' de caractere cu #shorts (maxim 100)');
    if (desc.length > 5000) problems.push('descrierea are ' + desc.length + ' de caractere (maxim 5000)');
    if (/[<>]/.test(t)) warnings.push('YouTube scoate semnele < și >');
  } else {
    const max = { tt: 2200, ig: 2200, fb: 5000 }[net] || 2200;
    if (t.length > max) problems.push('are ' + t.length + ' de caractere (maxim ' + max + ')');
  }
  const h = hashtags(t);
  if (net === 'ig' && h > 30) problems.push('are ' + h + ' de hashtag-uri (maxim 30)');
  if (net === 'tt' && h > 6) warnings.push(h + ' hashtag-uri (pe TikTok 3-5)');
  if (net === 'fb' && h > 3) warnings.push(h + ' hashtag-uri (pe Facebook 1-2)');
  if (net === 'tt' && t.length > 400) warnings.push('text lung pentru TikTok (o frază, două)');
  if (/[—–]/.test(t)) problems.push('are liniuțe lungi');
  if (noDiacritics(t)) problems.push('e scris fără diacritice (ă, â, î, ș, ț)');
  // a promo of ours (PROMOS): its prices, the offer, the link in bio and how to buy may be said
  const free = promoOn(it) ? PROMO_FREE : null;
  const hit = RISKS.map(([re, msg], i) => { const y = re.test(f); if (y && !(free && free.includes(i))) problems.push(msg); return y; });
  (competitors || []).forEach((c) => { const n = fold(c).trim(); if (n.length >= 3 && new RegExp('(^|[^a-z0-9])' + escRe(n) + '($|[^a-z0-9])').test(f)) problems.push('numește un concurent („' + c + '”)'); });
  SOFT.forEach(([re, msg, said]) => { if (re.test(f) && !(said != null && hit[said])) warnings.push(msg); });
  if (it && net === 'tt' && it.rubric === 'Cazuri' && !/rezultatele difera/.test(f)) warnings.push('caz înainte/după fără „Rezultatele diferă de la o persoană la alta”');
  return { problems, warnings };
}
// The check of an item's texts, on one network or (none given) on every network it goes to:
// { ok, problems: ['Instagram: are „100%”' …], warnings: […] }. content-post.js calls it before posting.
function qa(it, net, opts) {
  const o = opts || {};
  const competitors = o.competitors || COMPETITORS;
  const nets = net ? [net] : P.netsFor((it && it.kind) || 'reel');
  const problems = [], warnings = [];
  nets.forEach((n) => {
    const r = qaText(captionFor(it || {}, n), n, it, competitors);
    r.problems.forEach((x) => problems.push(NET_NAME[n] + ': ' + x));
    r.warnings.forEach((x) => warnings.push(NET_NAME[n] + ': ' + x));
  });
  if (!net && it) {
    // the same text on three networks or more: each network gets its own (reels/PRODUCER.md)
    const texts = nets.map((n) => captionFor(it, n).trim()).filter(Boolean);
    const same = texts.length - new Set(texts).size;
    if (texts.length >= 3 && same >= 2) warnings.push('același text pe ' + (same + 1) + ' rețele');
  }
  return { ok: !problems.length, problems, warnings };
}

// the item is complete: checked and planned in its week (a redone item: back to the owner, in the same slots)
async function ready(id) {
  if (!isId(id)) throw fail('invalid_id');
  await items();
  const [st, now] = [await settings(), Date.now()];
  let warnings = [];
  const { out } = await update((list) => {
    const it = findItem(list, id);
    if (!it) throw fail('not_found', 404);
    if (it.state !== 'draft') return { already: true, plan: it.plan, week: it.week };
    const q = qa(it, null, { competitors: st.competitors });
    const bad = problems(it).concat(q.problems);
    if (bad.length) throw fail('invalid_item', 422, { problems: bad, warnings: fileWarnings(it).concat(q.warnings) });
    warnings = fileWarnings(it).concat(q.warnings);
    const m = media(it);
    it.cover = m.cover ? m.cover.name : m.images[0] ? m.images[0].name : '';
    it.state = 'ready'; it.readyAt = new Date(now).toISOString();
    if (it.review === 'redo') { it.review = 'pending'; it.replacedAt = it.readyAt; delete it.replacedTold; if (it.redo) it.redo.doneAt = it.readyAt; }
    delete it.undo;
    if (it.kind === 'story') P.replanWeek(list, it.week, st, now);
    P.plan(list, st, now);
    return { plan: it.plan, week: it.week };
  });
  return Object.assign(out, { info: P.weekInfo(await items(), st, out.week) }, warnings.length ? { warnings } : {});
}

// Refă: the producer makes an item again (its files are uploaded again with the same names, or `clear` drops them
// first; the texts may come too), then 'ready'. The item keeps its slots meanwhile and posts nothing.
async function replace(id, input) {
  if (!isId(id)) throw fail('invalid_id');
  const x = input || {};
  await items();
  const st = await settings();
  const { out } = await update((list) => {
    const it = findItem(list, id);
    if (!it || it.removed) throw fail('not_found', 404);
    // a redo he asked for, or (15.11) a change he asked for in chat on one still waiting for his look: nothing posted yet
    const waiting = it.review === 'pending' && it.state === 'ready' && !(it.plan || []).some((e) => ['posted', 'posting'].includes(e.state));
    if (it.review !== 'redo' && !waiting) throw fail('not_redo', 409);
    it.state = 'draft';
    delete it.undo;
    if (x.caption != null) it.caption = clean(x.caption, 2200);
    if (x.captions) it.captions = Object.assign({}, it.captions || {}, captionsOf(x.captions));
    if (x.topic) it.topic = clean(x.topic, 160);
    if (x.hook) it.hook = clean(x.hook, 200);
    if (x.hookType) it.hookType = hookTypeOf(x.hookType);
    if (x.topicTag) it.topicTag = slug(x.topicTag);
    if (x.firstComment) it.firstComment = oneLine(x.firstComment, 280);
    if (x.theme) it.theme = slug(x.theme, 30);
    if (x.endType) it.endType = slug(x.endType, 12);
    if (x.keyword != null) it.keyword = oneLine(x.keyword, 30);
    if (x.links) it.links = linksOf(x.links);
    // a sale of ours on a redone item (22.11: the Card's end card and caption line on the educative reels until 24.12);
    // '' takes it off again
    if (x.promo != null) { if (x.promo === '') delete it.promo; else if (!PROMOS[x.promo]) throw fail('invalid_promo'); else it.promo = x.promo; }
    // another week (the check after a wave of approvals moves a post that doesn't sit well; 15.11)
    if (x.week) it.week = weekFor(x.week, Date.now());
    let dropped = [];
    if (x.clear) { dropped = (it.files || []).map((f) => f.path); it.files = []; it.cover = ''; }
    // a reel or a carousel being made again gives its days to the others until it is back
    P.plan(list, st, Date.now());
    return { files: (it.files || []).map((f) => f.name), dropped };
  });
  if (out.dropped.length) {
    const store = require('./store');
    await Promise.all(out.dropped.map((p) => (store.removeBinary ? store.removeBinary(p).catch(() => null) : null)));
  }
  return { id, files: out.files };
}

// ---------------------------------------------------------------- the owner's look (Admin → Content → Transit)
// A change request (the owner, 15.11: „să pot zice complet ce aș vrea editat”): the note, the areas it touches (more
// than one), links and files of reference (photos, videos, music) uploaded from his phone to
// content/<id>/notes/<file> (private: served by api/content-file.js only to an admin and to the producer's key).
// it.redo is the open request the producer reads (status().redo); it.notes keeps every note, also the ones he left on
// an approved item („aprobat, dar data viitoare…”), which the producer reads as lessons (status().notes).
const AREAS = ['video', 'muzica', 'text', 'caption', 'descriere', 'hashtag', 'altceva'];
const AREA_NAME = { video: 'Video', muzica: 'Muzică', text: 'Text pe ecran', caption: 'Caption', descriere: 'Descriere', hashtag: 'Hashtag-uri', altceva: 'Altceva' };
const NOTE_MAX = 2000;
const NOTE_FILES = 10, NOTE_LINKS = 10;
// what a reference file may be (the type is read from its name; the phone's picker gives these)
const ATT_TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif',
  mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', m4v: 'video/x-m4v', mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg', opus: 'audio/ogg' };
const ATT_MAX = 200 * 1024 * 1024;
const isAtt = (x) => /^[a-z0-9]{8,32}\.(jpe?g|png|webp|gif|heic|heif|mp4|mov|webm|m4v|mp3|m4a|aac|wav|ogg|opus)$/.test(String(x || ''));
const attPath = (id, n) => 'content/' + id + '/notes/' + n;
const attOf = (path, id) => { const m = /^content\/([0-9a-f-]{36})\/notes\/([^/]+)$/.exec(String(path || '')); return m && m[1] === id && isAtt(m[2]) ? m[2] : ''; };
const attUrl = (id, n) => ORIGIN() + '/api/content-file?i=' + encodeURIComponent(id) + '&att=' + encodeURIComponent(n);
const attKind = (n) => { const t = ATT_TYPES[String(n).split('.').pop().toLowerCase()] || ''; return t.split('/')[0] || 'file'; };
// a link of reference: http(s) only, short
function linkOf(x) {
  const v = String(x == null ? '' : x).trim().slice(0, 600);
  try { const u = new URL(v); return /^https?:$/.test(u.protocol) && u.hostname.includes('.') ? u.toString() : ''; } catch (e) { return ''; }
}
// the request as the page sent it, cleaned: { note, areas, links, files: [{ n, name, mime, size, kind }] } (the files
// checked against the store by the caller: api/portal-content.js gives their sizes)
function noteOf(id, x, sizes) {
  const o = x || {};
  const areas = [...new Set((Array.isArray(o.areas) ? o.areas : []).map(String).filter((a) => AREAS.includes(a)))];
  const links = [...new Set((Array.isArray(o.links) ? o.links : []).map(linkOf).filter(Boolean))].slice(0, NOTE_LINKS);
  const files = [];
  (Array.isArray(o.files) ? o.files : []).forEach((f) => {
    const n = attOf(f && f.path, id);
    if (!n || files.some((y) => y.n === n) || files.length >= NOTE_FILES) return;
    if (sizes && !(sizes[n] > 0)) return;
    files.push({ n, name: clean(f.name, 80).replace(/[\\/]/g, '-') || n, mime: ATT_TYPES[n.split('.').pop()] || '', size: (sizes && sizes[n]) || Number(f.size) || 0, kind: attKind(n) });
  });
  return { note: clean(o.note, NOTE_MAX), areas, links, files };
}
// the files of a request as the producer and the page read them (fetchable with the producer's key or an admin's session)
const notesView = (id, r) => (r ? { at: r.at || '', kind: r.kind || 'redo', note: r.note || '', areas: r.areas || [], areaNames: (r.areas || []).map((a) => AREA_NAME[a] || a), links: r.links || [],
  files: (r.files || []).map((f) => ({ name: f.name, file: f.n, mime: f.mime, size: f.size, kind: f.kind, url: attUrl(id, f.n) })) } : null);

// the owner's look (Admin → Content): approve (with an optional note, kept as a lesson), send back to be redone (the
// note, the areas, the references). `undo` keeps what the item was before, so „Anulează” brings it back.
async function setReview(id, decision, note, extra) {
  if (!['approved', 'redo'].includes(decision)) throw fail('invalid_review');
  const now = new Date().toISOString();
  const req = noteOf(id, Object.assign({}, extra || {}, { note }), extra && extra.sizes);
  const st = await settings();
  const { out } = await update((list) => {
    const it = findItem(list, id);
    if (!it || it.removed || it.dropped) throw fail('not_found', 404);
    if (it.state !== 'ready') throw fail('not_ready', 409);
    const before = { review: P.review(it), redoNote: it.redoNote || '', redoAt: it.redoAt || '', reviewedAt: it.reviewedAt || '', approvedAt: it.approvedAt || '', redo: it.redo || null, notes: (it.notes || []).length };
    if (decision === 'redo') {
      if ((it.plan || []).length && (it.plan || []).every((e) => e.state === 'posted' || !P.holds(e))) throw fail('already_posted', 409);
      const r = Object.assign({ at: now, kind: 'redo' }, req);
      Object.assign(it, { review: 'redo', redoNote: req.note.slice(0, 1000), redoAt: now, reviewedAt: now, redo: r });
      it.notes = (it.notes || []).concat(r).slice(-20);
    } else {
      Object.assign(it, { review: 'approved', reviewedAt: now, approvedAt: now });
      if (req.note || req.areas.length) it.notes = (it.notes || []).concat({ at: now, kind: 'approve', note: req.note, areas: req.areas, links: req.links, files: [] }).slice(-20);
    }
    it.undo = before;
    // the calendar follows at once: an approved reel takes its days, one sent back gives its days to the others
    P.plan(list, st, Date.parse(now));
    return true;
  });
  return out;
}
// „Anulează” the last look: back to what it was (only while nothing went out and the producer hasn't started the
// redo); the files of an undone request are deleted
async function unreview(id) {
  const st = await settings();
  const { out } = await update((list) => {
    const it = findItem(list, id);
    if (!it || it.removed || it.dropped) throw fail('not_found', 404);
    const u = it.undo;
    if (!u || P.review(it) === 'pending') throw fail('nothing_to_undo', 409);
    if (it.state !== 'ready') throw fail('already_redoing', 409);
    if ((it.plan || []).some((e) => e.state === 'posted' || e.state === 'posting')) throw fail('already_posted', 409);
    const gone = P.review(it) === 'redo' && it.redo ? (it.redo.files || []).map((f) => attPath(id, f.n)) : [];
    it.review = u.review || 'pending';
    // reviewedAt stays: he has seen its slots, so a re-plan leaves them where the card showed them
    ['redoNote', 'redoAt', 'approvedAt'].forEach((k) => { if (u[k]) it[k] = u[k]; else delete it[k]; });
    if (u.redo) it.redo = u.redo; else delete it.redo;
    it.notes = (it.notes || []).slice(0, u.notes || 0);
    // a De postat card made meanwhile waits again for the approval
    (it.plan || []).forEach((e) => { if (e.state === 'todo' && it.review !== 'approved') { e.state = 'planned'; delete e.todoAt; } });
    delete it.undo;
    P.plan(list, st, Date.now());
    return gone;
  });
  if (Array.isArray(out) && out.length) { const store = require('./store'); await Promise.all(out.map((p) => store.removeBinary(p).catch(() => null))); }
  return true;
}
// Aprobă toată săptămâna: every item of the week still waiting for a look
async function approveWeek(week) {
  if (!P.isDay(week)) throw fail('invalid_week');
  const now = new Date().toISOString();
  const st = await settings();
  const { out } = await update((list) => {
    let n = 0;
    list.forEach((it) => { if (it.week === week && !it.removed && !it.dropped && it.state === 'ready' && P.review(it) === 'pending') { Object.assign(it, { review: 'approved', reviewedAt: now, approvedAt: now }); n++; } });
    if (n) P.plan(list, st, Date.parse(now));
    return n || false;
  });
  return out || 0;
}
// „Aprobă tot” in Transit (the owner, 15.11: the number on the button is the Transit count): every item ready and
// still waiting for a look, whatever its week; `ids` (the ones the page showed) keeps it to what he confirmed
async function approveAll(ids) {
  const only = Array.isArray(ids) ? new Set(ids.map(String).filter(isId).slice(0, 500)) : null;
  const now = new Date().toISOString();
  const st = await settings();
  const { out } = await update((list) => {
    let n = 0;
    list.forEach((it) => {
      if (only && !only.has(it.id)) return;
      if (!it.removed && !it.dropped && it.state === 'ready' && P.review(it) === 'pending') { Object.assign(it, { review: 'approved', reviewedAt: now, approvedAt: now }); n++; }
    });
    if (n) P.plan(list, st, Date.parse(now));
    return n || false;
  });
  return out || 0;
}
// a favourite (the owner, 15.11: „să pot să pun la favorite cele care îmi plac cel mai mult”): any item, waiting,
// approved or posted; the Galerie shows them under „Favorite”
async function setFav(id, on) {
  const { out } = await update((list) => {
    const it = findItem(list, id);
    if (!it || it.removed) throw fail('not_found', 404);
    if (!!it.fav === !!on) return false;
    if (on) { it.fav = true; it.favAt = new Date().toISOString(); } else { delete it.fav; delete it.favAt; }
    return true;
  });
  return out;
}
// the owner's edit of a network's text
async function setCaptions(id, captions) {
  const c = {};
  if (captions && typeof captions === 'object') P.NETS.forEach((n) => { if (typeof captions[n] === 'string') c[n] = clean(captions[n], CAP_MAX[n]); });
  const { out } = await update((list) => {
    const it = findItem(list, id);
    if (!it || it.removed) throw fail('not_found', 404);
    it.captions = Object.assign({}, it.captions || {}, c);
    return it.captions;
  });
  return out;
}

// the producer's key (a Claude session, server to server): "Authorization: Bearer <CREATIVE_SSO_SECRET>"
function fromProducer(req) {
  const secret = process.env.CREATIVE_SSO_SECRET || '';
  const header = String((req && req.headers && req.headers.authorization) || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!secret || !token) return false;
  const a = crypto.createHash('sha256').update(token).digest();
  const b = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}

// what the producer reads (api/content-intake.js GET) and the health page
async function status() {
  const [list, st] = await Promise.all([items(), settings()]);
  const now = Date.now(), cur = P.weekOf(now), next = P.addDays(cur, 7);
  // what the producer already made (so a session with no memory never repeats a topic), the newest first
  const made = list.filter((x) => !x.removed).slice(-120).reverse().map((x) => ({ topic: x.topic || '', rubric: x.rubric || '', kind: x.kind, theme: x.theme || '', endType: x.endType || '', week: x.week || '', at: x.createdAt || '' }));
  // the items to redo: the owner's note, the areas he named, his links and files of reference (each file's `url` is
  // fetched with the same key), the texts as they are now, the earlier notes on the same item
  const redo = list.filter((x) => !x.removed && !x.dropped && x.review === 'redo').map((x) => {
    const r = x.redo || { note: x.redoNote || '', areas: [], links: [], files: [] };
    return { id: x.id, kind: x.kind, topic: x.topic || '', rubric: x.rubric || '', week: x.week, redoNote: x.redoNote || '', replacing: x.state === 'draft',
      at: x.redoAt || '', areas: r.areas || [], areaNames: (r.areas || []).map((a) => AREA_NAME[a] || a), links: r.links || [], files: notesView(x.id, r).files,
      captions: Object.assign({}, x.caption ? { all: x.caption } : {}, x.captions || {}), hook: x.hook || '',
      earlier: (x.notes || []).filter((n) => n !== x.redo && n.at !== (x.redo && x.redo.at)).slice(-5).map((n) => ({ at: n.at, kind: n.kind, note: n.note, areaNames: (n.areas || []).map((a) => AREA_NAME[a] || a) })) };
  });
  // the owner's notes on what he approved, the last 45 days: lessons for every next item
  const notes = [];
  list.forEach((x) => (x.notes || []).forEach((n) => { if (n.kind === 'approve' && now - (Date.parse(n.at) || 0) < 45 * 864e5) notes.push({ id: x.id, topic: x.topic || '', rubric: x.rubric || '', at: n.at, note: n.note, areaNames: (n.areas || []).map((a) => AREA_NAME[a] || a) }); }));
  notes.sort((a, b) => String(b.at).localeCompare(String(a.at)));
  // what works (learn), the owner's ideas not made yet (none about laser epilation, not sold any more since 25.11), the
  // moments of next week, the evergreen winners to make again
  const L = require('./content-learn'), lr = L.learn(list, now);
  const fresh = (await ideas()).filter((d) => d.state !== 'used' && !L.epil(d.text)).map((d) => Object.assign({ id: d.id, text: d.text, rubric: d.rubric || '', at: d.at }, d.source ? { source: d.source } : {}));
  // the week's analysis: its changes are what the producer follows first (after the items to redo)
  const analysis = await require('./content-insights').forProducer().catch(() => null);
  // the daily reel: how many days each network is covered by approved reels, at one a day (under 4: a request marked
  // daily, none while his production is paused)
  const cov = P.coverage(list, st, now), mark = (await readJSON(STOCK_KEY, null)) || {};
  const daily = { min: cov.min, gap: cov.gap, pending: cov.pending, nets: Object.fromEntries(Object.entries(cov.nets).map(([n, x]) => [n, { days: x.days, gap: x.gap }])), request: st.produce && mark.open ? mark.req || '' : '' };
  // produce: the producer makes new reels and carousels (Setări, „Producția de reel-uri”); false: only the redos and
  // what the owner asks with „Cere content” (next.missing 0 and 0)
  return { on: st.on, produce: st.produce, nets: st.nets, modes: st.modes, times: st.times, photoTime: st.photoTime, storyTimes: st.storyTimes, startWeek: st.startWeek, today: P.roDay(now), daily,
    next: P.weekInfo(list, st, next), current: P.weekInfo(list, st, cur), redo, counts: P.counts(list),
    drafts: list.filter((x) => x.state === 'draft' && !x.removed).map((x) => ({ id: x.id, kind: x.kind, topic: x.topic || '', week: x.week, files: (x.files || []).map((f) => f.name) })), made,
    analysis, notes: notes.slice(0, 30), ideas: fresh, season: L.season(next), recycle: L.recycle(list, now, next, lr), learn: L.compact(lr) };
}

// ---------------------------------------------------------------- the owner's ideas (Admin → Conținut)
async function ideas() { const l = await readJSON(IDEAS_KEY, []); return Array.isArray(l) ? l : []; }
async function addIdea(text, rubric, source) {
  const t = clean(text, 400);
  if (t.length < 3) throw fail('idea_too_short');
  const d = { id: crypto.randomUUID(), text: t, rubric: RUBRICS.includes(rubric) ? rubric : '', state: 'new', at: new Date().toISOString() };
  if (source === 'comentarii') d.source = source;
  await updateKey(IDEAS_KEY, (l) => { l.unshift(d); l.splice(300); });
  return d;
}
async function delIdea(id) {
  const { out } = await updateKey(IDEAS_KEY, (l) => { const i = l.findIndex((d) => d.id === id); if (i < 0) return false; l.splice(i, 1); return true; });
  if (!out) throw fail('not_found', 404);
  return true;
}
// made by an item (the producer's create with ideaId), or back to new (that draft was dropped)
async function useIdea(id, itemId) {
  await updateKey(IDEAS_KEY, (l) => { const d = l.find((x) => x.id === id); if (!d) return false; Object.assign(d, { state: 'used', usedAt: new Date().toISOString(), itemId }); });
}
async function unuseIdea(itemId) {
  await updateKey(IDEAS_KEY, (l) => { const d = l.find((x) => x.itemId === itemId && x.state === 'used'); if (!d) return false; d.state = 'new'; delete d.usedAt; delete d.itemId; });
}

// An item out of its week (Scoate, Șterge): its entries not out yet skipped, the item dropped (a draft goes altogether);
// what it posted stays, with its numbers → what its idea needs ({ id, idea, posted })
function takeOut(it, now) {
  const posted = (it.plan || []).some((e) => e.state === 'posted');
  (it.plan || []).forEach((e) => { if (!['posted', 'posting', 'skipped'].includes(e.state)) { e.state = 'skipped'; e.skippedAt = now; } });
  if (!it.dropped) it.droppedAt = now;
  it.dropped = true;
  if (it.state === 'draft') { it.state = 'ready'; it.plan = []; it.removed = true; }
  return { id: it.id, idea: it.ideaId || '', posted };
}
// a story sequence goes out only whole (content-plan.js due, appDue): the other frames of one taken out would wait for
// a post that never comes, so they go with it, whatever their look (the week then misses the story: the producer makes
// another)
const framesOf = (list, out) => {
  const seqs = new Set(out.map((it) => P.seqOf(it)).filter(Boolean).map((q) => q.id));
  return seqs.size ? list.filter((it) => !it.removed && !it.dropped && P.seqOf(it) && seqs.has(P.seqOf(it).id)) : [];
};
// the owner's ideas the items were making wait for other items, unless an item already went out with it
const freeIdeas = (done) => Promise.all(done.filter((x) => x.idea && !x.posted).map((x) => unuseIdea(x.id).catch(() => {})));

// Scoate: the entries not posted yet are skipped (a net: just that one)
// „Șterge (N)” in Transit (the owner, 2.12: „să le șterg dacă nu-mi plac”): the items he picked that still wait for his
// look never post (dropped, like Scoate; what the producer made stays in its history, so the topic isn't made again),
// with the rest of their story sequence → the number dropped
async function dropAll(ids) {
  const only = new Set((Array.isArray(ids) ? ids : []).map(String).filter(isId).slice(0, 500));
  if (!only.size) return 0;
  const now = new Date().toISOString();
  const st = await settings();
  const { out } = await update((list) => {
    const picked = list.filter((it) => only.has(it.id) && !it.removed && !it.dropped && it.state === 'ready' && P.review(it) === 'pending');
    const done = picked.map((it) => takeOut(it, now)).concat(framesOf(list, picked).map((it) => takeOut(it, now)));
    if (done.length) P.plan(list, st, Date.parse(now));
    return done.length ? done : false;
  });
  const done = Array.isArray(out) ? out : [];
  await freeIdeas(done);
  return done.length;
}

// alone: a story's frame without the rest of its sequence (the producer's skip, api/content-intake.js: it hands in another
// frame with the same seq in its place, else the rest never posts)
async function skip(id, net, alone) {
  const now = new Date().toISOString();
  const st = await settings();
  let done = [];
  const { out } = await update((list) => {
    const it = findItem(list, id);
    if (!it) throw fail('not_found', 404);
    let n = 0;
    done = [];
    if (net) (it.plan || []).forEach((e) => { if (e.net === net && !['posted', 'posting', 'skipped'].includes(e.state)) { e.state = 'skipped'; e.skippedAt = now; n++; } });
    // the whole item: out of its week, with the rest of its story sequence (unless alone)
    else {
      const mates = alone ? [] : framesOf(list, [it]).filter((x) => x !== it);
      n = [it].concat(mates).reduce((t, x) => t + (x.plan || []).filter((e) => !['posted', 'posting', 'skipped'].includes(e.state)).length + 1, 0);
      done = [takeOut(it, now)].concat(mates.map((x) => takeOut(x, now)));
    }
    // the days it leaves go to the others at once
    P.plan(list, st, Date.parse(now));
    return n;
  });
  await freeIdeas(done);
  return out;
}

// Another week for an item nothing posted yet (21.11: a week's lighter slots make room for a sale's posts): its entries
// not posted go, it keeps its review, both weeks are planned again (it takes the free slots of its new week).
// A story may get its own day (day: 'YYYY-MM-DD', not past): its week is that day's, the re-plan puts it on that day
// (content-plan.js); a move without a day drops the one it had.
async function move(id, week, day) {
  if (!isId(id)) throw fail('invalid_id');
  const [st, now] = [await settings(), Date.now()];
  if (day != null && day !== '' && (!P.isDay(day) || day < P.roDay(now))) throw fail('invalid_day');
  const to = weekFor(day ? P.mondayOf(String(day)) : week, now);
  const { out } = await update((list) => {
    const it = findItem(list, id);
    if (!it || it.removed || it.dropped) throw fail('not_found', 404);
    if ((it.plan || []).some((e) => e.state === 'posted' || e.state === 'posting')) throw fail('already_posted', 409);
    if (day && it.kind !== 'story') throw fail('invalid_day');
    const from = it.week;
    it.plan = [];
    it.week = to;
    if (day) it.day = String(day); else delete it.day;
    if (it.kind === 'story') { if (from && from !== to) P.replanWeek(list, from, st, now); P.replanWeek(list, to, st, now); }
    // a reel or a carousel: its week only names the batch, the plan gives it the first free days
    P.plan(list, st, now);
    return { from, week: to, day: it.day || '', plan: it.plan };
  });
  return out;
}

const readState = async () => Object.assign({ statsDay: '', topWeek: '', holdNote: '', readyWeek: '', remindWeek: '', missWeek: '', monWeek: '' }, (await readJSON(STATE_KEY, null)) || {});
const writeState = (s) => writeJSON(STATE_KEY, s, { quiet: true });

// The owner hears about the weekly batch (the bell and his phone, Admin → Conținut):
//  - next week's batch is complete (all it needs handed in): once a week, „SĂPTĂMÂNA E GATA DE VERIFICAT 🎬”;
//  - Sunday from 12:00, items of next week still waiting for his look: once;
//  - items sent back to redo are made again: once per round, when the producer has finished (none in the works,
//    the last one 10 minutes ago).
// The week ready and the redone ones stay in his bell only (2.12): what enters Transit rings his phone once per round as
// „N reel-uri de aprobat” (_lib/wait-push.js reels, at each item ready), one push for the same news, not two.
const roHour = (ms) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', hour: '2-digit', hour12: false }).format(new Date(ms)));
const plural = (n, one, many) => (n === 1 ? '1 ' + one : n + ((n % 100 >= 20 || (n % 100 === 0 && n > 0)) ? ' de ' : ' ') + many);
// a week as the owner reads it: 16-22.11, 30.11-6.12
const range = (w) => { const e = P.addDays(w, 6); return Number(w.slice(8, 10)) + (w.slice(5, 7) === e.slice(5, 7) ? '' : '.' + w.slice(5, 7)) + '-' + Number(e.slice(8, 10)) + '.' + e.slice(5, 7); };
async function notices(nowMs) {
  const now = nowMs || Date.now();
  const [list, st, s] = await Promise.all([items(), settings(), readState()]);
  const next = P.addDays(P.weekOf(now), 7), info = P.weekInfo(list, st, next);
  const out = [];
  const tell = async (tag, title, text, tone, bellOnly) => {
    try {
      const N = require('./notify'), store = { readJSON, writeJSON };
      // the batch's notices open Content → Transit (the queue to approve; „continut/program” still opens it)
      await N.notifyMany(store, await N.ownerIds(store), Object.assign({ kind: 'alert', tone: tone || 'info', go: 'continut/transit', tag, title, text }, bellOnly ? { ownerPush: false } : {}));
    } catch (e) { console.error('content notify:', e.message); }
    out.push(tag);
  };
  let save = false;
  if (info.complete && s.readyWeek !== next) {
    const what = [plural(info.have.reel, 'reel', 'reels'), info.have.carousel ? plural(info.have.carousel, 'carusel', 'carusele') : ''].filter(Boolean).join(' și ');
    s.readyWeek = next; save = true;
    await tell('ct-ready-' + next, 'SĂPTĂMÂNA E GATA DE VERIFICAT 🎬', what + ' pentru ' + range(next) + '.' + (info.redo ? ' ' + plural(info.redo, 'material', 'materiale') + ' de refăcut.' : ''), '', true);
  }
  if (P.dow(P.roDay(now)) === 0 && roHour(now) >= 12 && s.remindWeek !== next && info.pending > 0) {
    s.remindWeek = next; save = true;
    await tell('ct-remind-' + next, 'CONTENT DE APROBAT 🎬', 'Ai ' + plural(info.pending, 'material', 'materiale') + ' de aprobat pentru săptămâna care vine.');
  }
  const redone = list.filter((it) => it.replacedAt && !it.replacedTold && it.state === 'ready' && !it.removed && !it.dropped);
  const busy = list.some((it) => it.review === 'redo' && it.state === 'draft' && !it.removed);
  const last = redone.reduce((m, it) => Math.max(m, Date.parse(it.replacedAt) || 0), 0);
  if (redone.length && !busy && now - last >= 10 * 60e3) {
    const ids = new Set(redone.map((it) => it.id));
    await update((l) => { l.forEach((it) => { if (ids.has(it.id)) it.replacedTold = true; }); });
    await tell('ct-redone-' + last, 'CONTENT REFĂCUT 🎬', 'Am refăcut ' + plural(redone.length, 'material', 'materiale') + '.', '', true);
  }
  // the safety net: Saturday from 20:00 (or Sunday, if the clock missed it) next week still incomplete, once a week
  const d = P.dow(P.roDay(now)), miss = info.missing.reel + info.missing.carousel;
  if (st.on && ((d === 6 && roHour(now) >= 20) || d === 0) && s.missWeek !== next && miss > 0) {
    s.missWeek = next; save = true;
    const what = [info.missing.reel ? plural(info.missing.reel, 'reel', 'reels') : '', info.missing.carousel ? plural(info.missing.carousel, 'carusel', 'carusele') : ''].filter(Boolean).join(' și ');
    await tell('ct-miss-' + next, 'SĂPTĂMÂNA NU E GATA ⚠️', (miss === 1 ? 'Lipsește 1 material' : 'Lipsesc ' + plural(miss, 'material', 'materiale')) + ' pentru săptămâna care vine (' + what + ').', 'bad');
  }
  // Monday from 11:00: an approved week with nothing going out today (a hold, the switch, a permission), once a week
  const cur = P.weekOf(now);
  if (d === 1 && roHour(now) >= 11 && s.monWeek !== cur) {
    s.monWeek = cur; save = true;
    const why = await mondayHold(list, st, now).catch((e) => { console.error('content monday:', e.message); return ''; });
    if (why) await tell('ct-monday-' + cur, 'AZI NU SE POSTEAZĂ NIMIC ⚠️', why, 'bad');
  }
  if (save) await writeState(s);
  return out;
}
// why nothing of today's (Monday's) entries will go out ('' when something does or nothing was planned)
async function mondayHold(list, st, now) {
  const today = P.roDay(now);
  const live = list.filter((it) => !it.removed && !it.dropped && it.state === 'ready');
  // (an approved reel of any week: the plan is continuous)
  if (!live.some((it) => P.review(it) === 'approved' && (it.plan || []).some((e) => P.holds(e) && P.roDay(Date.parse(e.at)) === today))) return '';
  const todays = [];
  live.forEach((it) => (it.plan || []).forEach((e) => { if (P.holds(e) && P.live(st, e.net) && P.roDay(Date.parse(e.at)) === today) todays.push({ it, e }); }));
  if (!todays.length) return '';
  if (todays.some(({ e }) => e.state === 'posted' || e.state === 'posting' || e.state === 'todo')) return '';
  if (!st.on) return 'Programul e oprit (Content): azi nu pleacă nimic din săptămâna aprobată.';
  const why = new Set();
  let can = 0, POST = null;
  try { POST = require('./content-post'); } catch (e) { POST = null; }
  const a = POST && typeof POST.access === 'function' ? await POST.access(true).catch(() => null) : null;
  todays.forEach(({ it, e }) => {
    if (P.review(it) !== 'approved') { why.add('nimic aprobat pentru azi'); return; }
    // the owner posts it himself (De postat): no connection, permission or check of the API stops it
    if (P.isApp(st, e.net)) { if (e.state === 'planned') can++; return; }
    const block = (a && POST && typeof POST.blocked === 'function' ? POST.blocked(a, e.net) : '') || (e.state === 'planned' ? e.hold || '' : '');
    const bad = qa(it, e.net, { competitors: st.competitors }).problems[0];
    if (block) why.add(block); else if (bad) why.add(bad); else if (e.state === 'planned') can++;
  });
  return can ? '' : [...why].join(' · ') || 'Nimic de postat azi.';
}

// The stock warning (the owner, 2.12: „să fie tot timpul ceva de postat”), on the clock (content-post.js run): when a
// network that posts reels has approved reels for fewer than 4 days at one a day, once per gap (until every network is
// back to 4 days) the producer gets a „Cere content” request marked daily, for what 14 days need minus what waits for
// the owner's yes. When that request is done (its reels approved or deleted, or closed short) or taken back and the
// stock is still low, he is asked again, at most once a day. Only when what waits for his yes would cover the gap, the
// owner gets one push a day at most, never 22:00-07:30 (_lib/wait-push.js isNight): „N reel-uri așteaptă aprobarea ta.
// Fără ele, de <zi> nu mai avem reel zilnic.”, <zi> the first day the calendar has a network without an approved reel.
// Nothing while his production is paused (settings.produce off, the default: „încă nu face reel-urile”).
const DAILY_MIN = 4;
const WEEKDAY = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];
// a day as he reads it: azi, mâine, joi 4.12
const dayWord = (d, now) => { const t = P.roDay(now); return d === t ? 'azi' : d === P.addDays(t, 1) ? 'mâine' : WEEKDAY[P.dow(d)] + ' ' + Number(d.slice(8, 10)) + '.' + d.slice(5, 7); };
// the marks, changed with a compare-and-set: only the caller whose change was written acts (two clocks at once ask once)
async function stockMark(fn) {
  const { readJSONTagged: rt, writeJSONIf: wi } = require('./store');
  for (let i = 0; i < 6; i++) {
    const { data, etag } = await rt(STOCK_KEY, null);
    const m = Object.assign({ open: false, since: '', req: '', pushDay: '', askedDay: '', askedAt: '' }, data && typeof data === 'object' && !Array.isArray(data) ? data : {});
    const out = fn(m);
    if (!out) return false;
    if (await wi(STOCK_KEY, m, etag, { quiet: true })) return out;
  }
  return false;
}
async function stockWatch(nowMs) {
  const now = nowMs || Date.now();
  const [list, st] = await Promise.all([items(), settings()]);
  if (!st.on) return { off: true };
  // his production paused (Setări, „Producția de reel-uri”): no request, no push; the plan still posts what is approved
  if (!st.produce) return { paused: true };
  const cov = P.coverage(list, st, now), nets = Object.keys(cov.nets);
  if (!nets.length) return { nets: 0 };
  const low = nets.filter((n) => cov.nets[n].days < DAILY_MIN);
  const out = { min: cov.min, gap: cov.gap, low };
  if (!low.length) { await stockMark((m) => (m.open ? Object.assign(m, { open: false, since: '', req: '' }) : false)); return out; }
  const today = P.roDay(now), names = low.map((n) => NET_NAME[n]).join(', ');
  // the producer: once per gap (a daily request still open counts); its request done or taken back while the stock is
  // still low: once more, at most once a day; an ask that never got saved (the run stopped) is let go after 10 minutes
  const need = Math.min(10, P.HORIZON - cov.min - cov.pending);
  const R = require('./content-requests');
  const reqs = need > 0 ? await R.list() : [];
  const open = reqs.find((r) => r.daily && ['cerut', 'lucru', 'transit'].includes(R.stateOf(r, list, []).state)) || null;
  const over = (id) => { const r = reqs.find((x) => x.id === id); return !r || ['gata', 'anulat'].includes(R.stateOf(r, list, []).state); };
  const claim = await stockMark((m) => {
    const fresh = !m.open;
    if (fresh) Object.assign(m, { open: true, since: new Date(now).toISOString(), req: '' });
    if (m.req === 'asking' && !(now - (Date.parse(m.askedAt) || 0) < 10 * 60e3)) m.req = '';
    else if (m.req && m.req !== 'asking' && need > 0 && over(m.req) && m.askedDay !== today) m.req = '';
    if (m.req || need <= 0) return fresh ? { fresh } : false;
    m.req = open ? open.id : 'asking';
    if (!open) Object.assign(m, { askedDay: today, askedAt: new Date(now).toISOString() });
    return { fresh, ask: !open };
  });
  if (claim && claim.ask) {
    // the last day the network with the fewest has an approved reel planned (the calendar, not one a day)
    const about = cov.min && cov.until ? 'Pentru reel-ul zilnic: reel-urile aprobate ajung până ' + dayWord(cov.until, now) + ' (' + names + ').' : 'Pentru reel-ul zilnic: ' + names + ' nu mai ' + (low.length > 1 ? 'au' : 'are') + ' reel-uri aprobate.';
    const r = await R.add({ kind: 'reel', count: need, about, daily: true }, 'Automat').catch((e) => { console.error('content stock request:', e.message); return null; });
    // not saved: the next clock asks again
    await stockMark((m) => (m.req === 'asking' ? Object.assign(m, { req: r ? r.id : '' }) : false));
    if (r) out.asked = need;
  }
  // the owner: only when what waits for him would cover the gap, once a day, never at night
  if (cov.pending > 0 && cov.min + cov.pending >= DAILY_MIN && !require('./wait-push').isNight(now)) {
    const go = await stockMark((m) => (m.pushDay === today ? false : Object.assign(m, { pushDay: today })));
    if (go) {
      try {
        const N = require('./notify'), store = { readJSON, writeJSON };
        await N.notifyMany(store, await N.ownerIds(store), { kind: 'approval', tone: 'bad', go: 'continut/transit', tag: 'ct-daily-' + today, title: 'REEL ZILNIC ⚠️',
          text: plural(cov.pending, 'reel', 'reel-uri') + ' așteaptă aprobarea ta. Fără ' + (cov.pending === 1 ? 'el' : 'ele') + ', de ' + dayWord(cov.gap, now) + ' nu mai avem reel zilnic.' });
        out.pushed = true;
      } catch (e) { console.error('content stock push:', e.message); }
    }
  }
  return out;
}

module.exports = { PROMOS, promoOn, KEY, SET_KEY, STATE_KEY, IDEAS_KEY, STOCK_KEY, DAILY_MIN, stockWatch, dayWord, KINDS, MIMES, MAX_BYTES, CAP_MAX, IN_MAX, RUBRICS, HOOK_TYPES, NET_NAME, ROLES, ORIGIN, fileUrl, isId, isName, isClean, pathOf, items,
  settings, saveSettings, update, updateKey, migrate, create, addFile, problems, fileWarnings, media, qa, qaText, ready, replace, setReview, unreview, approveWeek, approveAll, setFav, setCaptions, captionFor, status, skip, readState,
  AREAS, AREA_NAME, ATT_TYPES, ATT_MAX, isAtt, attPath, attOf, attUrl, noteOf, notesView, fromProducer,
  writeState, notices, mondayHold, move, dropAll, linkFor, linksOf, ideas, addIdea, delIdea, useIdea, unuseIdea, findItem, fail, weekFor, plural, range, fold };
