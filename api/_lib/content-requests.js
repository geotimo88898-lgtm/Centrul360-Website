// Content → „Cere content” (the owner, 2.12: „să pot să cer mai mult content: un buton care generează content și să
// înceapă să facă, de exemplu videouri”): what he asks for (reel-uri, video, poze), how many and, if he wants, about
// what. Saved here for the producer (reels/PRODUCER.md: GET /api/content-intake?action=status → `requests`, made right
// after the items to redo, before anything else). What he sees on each (Content → Transit, under the queue):
//   cerut    saved, not picked up yet (he can still take it back)
//   lucru    the producer started it ({ action: 'request', id, state: 'lucru' }), an item made for it is a draft or
//            being redone, or a filming request answers it (content-shoots.js, requestId)
//   transit  an item made for it (create with requestId) is in Transit, waiting for his look
//   gata     as many items as he asked for were made and approved (or deleted), or the producer closed it
//            ({ action: 'request', id, state: 'gata', note })
// „video” is footage of ours when it lands better filmed: the producer may answer it with a filming request.
// data/content/requests.json: [{ id, kind: reel|video|poze, count, about, at, by, state: cerut|lucru|gata|anulat,
//   startedAt, doneAt, note }], the newest first, at most 100.

const crypto = require('crypto');
const { readJSON } = require('./store');
const { dedash } = require('./dedash');

const KEY = 'data/content/requests.json';
const KINDS = ['reel', 'video', 'poze'];
// the producer's own marks (the rest follows the items made for the request)
const MARKS = ['lucru', 'gata', 'anulat'];
const MAX = 10;
const KEEP = 100;
// a request done stays in his list a few days, then only the producer's history has it
const SHOW_DONE_MS = 3 * 864e5;
const isId = (x) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(String(x || ''));
const C = () => require('./content');
// no long dashes, ș and ț with the comma (as content.js cleans the producer's texts)
const clean = (s, n) => dedash(String(s == null ? '' : s)).replace(/\r/g, '').replace(/ş/g, 'ș').replace(/Ş/g, 'Ș').replace(/ţ/g, 'ț').replace(/Ţ/g, 'Ț').trim().slice(0, n);

async function list() { const l = await readJSON(KEY, []); return Array.isArray(l) ? l : []; }

// what the owner asked for: { kind, count, about } → the request saved
async function add(input, by) {
  const x = input || {};
  if (!KINDS.includes(x.kind)) throw C().fail('invalid_kind');
  const count = Math.round(Number(x.count));
  if (!(count >= 1 && count <= MAX)) throw C().fail('invalid_count');
  const r = { id: crypto.randomUUID(), kind: x.kind, count, about: clean(x.about, 300), at: new Date().toISOString(), by: String(by || '').slice(0, 60), state: 'cerut' };
  await C().updateKey(KEY, (l) => { l.unshift(r); l.splice(KEEP); });
  return r;
}

// the items made for a request (create with requestId) and the filming requests that answer it
function stateOf(r, items, shoots) {
  if (r.state === 'anulat') return { state: 'anulat', made: 0, waiting: 0 };
  const mine = (items || []).filter((it) => it && it.requestId === r.id && !it.removed);
  const rev = (it) => it.review || 'pending';
  const waiting = mine.filter((it) => !it.dropped && it.state === 'ready' && rev(it) === 'pending').length;
  const final = mine.filter((it) => it.dropped || (it.state === 'ready' && rev(it) === 'approved')).length;
  const busy = mine.some((it) => !it.dropped && (it.state === 'draft' || rev(it) === 'redo'));
  const filming = (shoots || []).some((s) => s && s.requestId === r.id && s.state !== 'anulat');
  const made = mine.filter((it) => !it.dropped && it.state === 'ready').length;
  if (waiting) return { state: 'transit', made, waiting };
  if (r.state === 'gata' || (final >= r.count && !busy)) return { state: 'gata', made, waiting: 0 };
  if (r.state === 'lucru' || busy || mine.length || filming) return { state: 'lucru', made, waiting: 0 };
  return { state: 'cerut', made: 0, waiting: 0 };
}

// the owner's list: the open ones and the ones done in the last days, the newest first
function view(reqs, items, shoots, nowMs) {
  const now = nowMs || Date.now();
  return (reqs || []).map((r) => Object.assign({ id: r.id, kind: r.kind, count: r.count, about: r.about || '', at: r.at, note: r.note || '' }, stateOf(r, items, shoots), { doneAt: r.doneAt || '' }))
    .filter((r) => r.state !== 'anulat' && !(r.state === 'gata' && now - (Date.parse(r.doneAt || r.at) || 0) > SHOW_DONE_MS))
    .slice(0, 12);
}
// the producer's list: what is still to make (cerut, lucru) and what is in Transit, with how many are left
function forProducer(reqs, items, shoots) {
  return (reqs || []).map((r) => Object.assign({ id: r.id, kind: r.kind, count: r.count, about: r.about || '', at: r.at, by: r.by || '' }, stateOf(r, items, shoots)))
    .filter((r) => r.state === 'cerut' || r.state === 'lucru' || r.state === 'transit')
    .map((r) => Object.assign(r, { left: Math.max(0, r.count - r.made) }))
    .reverse();
}

// he takes back one nobody started yet (no item made for it, no filming request answering it)
async function cancel(id, items, shoots) {
  const all = await list();
  const r = all.find((x) => x.id === id);
  if (!r) throw C().fail('not_found', 404);
  if (stateOf(r, items || [], shoots || []).state !== 'cerut') throw C().fail('already_started', 409);
  await C().updateKey(KEY, (l) => { const x = l.find((y) => y.id === id); if (!x || x.state !== 'cerut') return false; x.state = 'anulat'; x.doneAt = new Date().toISOString(); });
  return true;
}

// the producer's mark: 'lucru' (started), 'gata' (closed, with a note when fewer were made), 'anulat'
async function mark(id, state, note) {
  if (!isId(id)) throw C().fail('invalid_id');
  if (!MARKS.includes(state)) throw C().fail('invalid_state');
  const { out } = await C().updateKey(KEY, (l) => {
    const x = l.find((y) => y.id === id);
    if (!x) return false;
    const now = new Date().toISOString();
    x.state = state;
    if (state === 'lucru' && !x.startedAt) x.startedAt = now;
    if (state !== 'lucru') x.doneAt = now;
    if (note != null) x.note = clean(note, 300);
    return x;
  });
  if (!out) throw C().fail('not_found', 404);
  return out;
}

// an item or a filming request made for a request: the id must be one of them
async function exists(id) { return isId(id) && (await list()).some((x) => x.id === id && x.state !== 'anulat'); }

module.exports = { KEY, KINDS, MAX, list, add, stateOf, view, forProducer, cancel, mark, exists, isId, clean };
