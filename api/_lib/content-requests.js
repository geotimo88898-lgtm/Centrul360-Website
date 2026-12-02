// Content → „Cere content” (the owner, 2.12: „să pot să cer mai mult content: un buton care generează content și să
// înceapă să facă, de exemplu videouri”): what he asks for (reel-uri, video, poze), how many and, if he wants, about
// what. Saved here for the producer (reels/PRODUCER.md: GET /api/content-intake?action=status → `requests`, made right
// after the items to redo, before anything else). What he sees on each (Content → Transit, under the queue):
//   cerut    saved, not picked up yet (he can still take it back)
//   lucru    the producer started it ({ action: 'request', id, state: 'lucru' }), an item made for it is a draft or
//            being redone, or a filming request answers it (content-shoots.js, requestId)
//   transit  an item made for it (create with requestId) is in Transit, waiting for his look
//   gata     as many items as he asked for were made and approved (or deleted: a deleted one counts as done, it is
//            not made again, so `left` counts it too), or the producer closed it ({ action: 'request', id, state:
//            'gata', note }: with fewer than he asked for it reads „Închisă”, with the note); a done one stays in his
//            list a few days from when it got done
//   anulat   he took it back: it stays so, whatever the producer sends after (409 cancelled)
// „video” is footage of ours when it lands better filmed: the producer may answer it with a filming request.
// The admin asks too, by itself (content.js stockWatch, 2.12): when the approved reels cover fewer than 4 days on a
// network, one request marked `daily` („Pentru reel-ul zilnic …”, by „Automat”), once per gap; the producer makes it
// right after the redos, like the owner's.
// data/content/requests.json: [{ id, kind: reel|video|poze, count, about, at, by, state: cerut|lucru|gata|anulat,
//   startedAt, doneAt, note, daily? }], the newest first, at most 100.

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

// what the owner asked for: { kind, count, about } → the request saved (daily: the stock warning's, content.js)
async function add(input, by) {
  const x = input || {};
  if (!KINDS.includes(x.kind)) throw C().fail('invalid_kind');
  const count = Math.round(Number(x.count));
  if (!(count >= 1 && count <= MAX)) throw C().fail('invalid_count');
  const r = { id: crypto.randomUUID(), kind: x.kind, count, about: clean(x.about, 300), at: new Date().toISOString(), by: String(by || '').slice(0, 60), state: 'cerut' };
  if (x.daily === true) r.daily = true;
  await C().updateKey(KEY, (l) => { l.unshift(r); l.splice(KEEP); });
  return r;
}

// the items made for a request (create with requestId) and the filming requests that answer it; left: how many the
// producer still makes (every item made for it counts: ready, deleted or in the works)
function stateOf(r, items, shoots) {
  if (r.state === 'anulat') return { state: 'anulat', made: 0, waiting: 0, left: 0 };
  const mine = (items || []).filter((it) => it && it.requestId === r.id && !it.removed);
  const rev = (it) => it.review || 'pending';
  const waiting = mine.filter((it) => !it.dropped && it.state === 'ready' && rev(it) === 'pending').length;
  const final = mine.filter((it) => it.dropped || (it.state === 'ready' && rev(it) === 'approved'));
  const busy = mine.some((it) => !it.dropped && (it.state === 'draft' || rev(it) === 'redo'));
  const filming = (shoots || []).some((s) => s && s.requestId === r.id && s.state !== 'anulat');
  const made = mine.filter((it) => !it.dropped && it.state === 'ready').length;
  const left = Math.max(0, r.count - mine.length);
  if (waiting) return { state: 'transit', made, waiting, left };
  if (r.state === 'gata' || (final.length >= r.count && !busy)) {
    // done when its last item was approved or deleted (or when the producer closed it); short: closed with fewer
    const doneAt = [r.state === 'gata' ? r.doneAt : ''].concat(final.map((it) => it.droppedAt || it.approvedAt || it.reviewedAt)).filter(Boolean).sort().pop() || '';
    return { state: 'gata', made, waiting: 0, left: 0, doneAt, short: final.length < r.count };
  }
  if (r.state === 'lucru' || busy || mine.length || filming) return { state: 'lucru', made, waiting: 0, left };
  return { state: 'cerut', made: 0, waiting: 0, left };
}

// the owner's list: the open ones and the ones done in the last days, the newest first
function view(reqs, items, shoots, nowMs) {
  const now = nowMs || Date.now();
  return (reqs || []).map((r) => Object.assign({ id: r.id, kind: r.kind, count: r.count, about: r.about || '', at: r.at, note: r.note || '', doneAt: '' }, r.daily ? { daily: true } : {}, stateOf(r, items, shoots)))
    .filter((r) => r.state !== 'anulat' && !(r.state === 'gata' && now - (Date.parse(r.doneAt || r.at) || 0) > SHOW_DONE_MS))
    .slice(0, 12);
}
// the producer's list: what is still to make (cerut, lucru) and what is in Transit, with how many are left
function forProducer(reqs, items, shoots) {
  return (reqs || []).map((r) => Object.assign({ id: r.id, kind: r.kind, count: r.count, about: r.about || '', at: r.at, by: r.by || '' }, r.daily ? { daily: true } : {}, stateOf(r, items, shoots)))
    .filter((r) => r.state === 'cerut' || r.state === 'lucru' || r.state === 'transit')
    .reverse();
}

// he takes back one nobody started yet (no item made for it, no filming request answering it)
async function cancel(id, items, shoots) {
  const all = await list();
  const r = all.find((x) => x.id === id);
  if (!r) throw C().fail('not_found', 404);
  if (stateOf(r, items || [], shoots || []).state !== 'cerut') throw C().fail('already_started', 409);
  // the producer started it meanwhile: not taken back, and he is told so
  const { out } = await C().updateKey(KEY, (l) => { const x = l.find((y) => y.id === id); if (!x || x.state !== 'cerut') return false; x.state = 'anulat'; x.doneAt = new Date().toISOString(); });
  if (out === false) throw C().fail('already_started', 409);
  return true;
}

// the producer's mark: 'lucru' (started), 'gata' (closed, with a note when fewer were made), 'anulat'; one he took
// back stays so (409 cancelled: the producer leaves it)
async function mark(id, state, note) {
  if (!isId(id)) throw C().fail('invalid_id');
  if (!MARKS.includes(state)) throw C().fail('invalid_state');
  let was = null;
  const { out } = await C().updateKey(KEY, (l) => {
    const x = l.find((y) => y.id === id);
    if (!x) return false;
    if (x.state === 'anulat') { if (state !== 'anulat') throw C().fail('cancelled', 409); was = x; return false; }
    const now = new Date().toISOString();
    x.state = state;
    if (state === 'lucru' && !x.startedAt) x.startedAt = now;
    if (state !== 'lucru') x.doneAt = now;
    if (note != null) x.note = clean(note, 300);
    return x;
  });
  if (was) return was;
  if (!out) throw C().fail('not_found', 404);
  return out;
}

// an item or a filming request made for a request: the id must be one of them
async function exists(id) { return isId(id) && (await list()).some((x) => x.id === id && x.state !== 'anulat'); }

module.exports = { KEY, KINDS, MAX, list, add, stateOf, view, forProducer, cancel, mark, exists, isId, clean };
