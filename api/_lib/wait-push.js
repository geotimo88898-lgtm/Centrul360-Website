// What waits for the owner's yes, on his phone (the owner, 2.12: „să primesc notificări când trebuie să aprob vreun reel
// sau vreo reclamă”): one line per kind that counts what waits, „3 reclame de aprobat” (Admin → Transit reclame,
// _lib/ads-transit.js) and „2 reel-uri de aprobat” (Content → Transit, _lib/content.js), a tap opens that Transit.
//   - something new waits: his bell gets the line (the earlier one of that kind goes, _lib/notify.js replace) and his phone
//     too, on the same tag, so the phone shows one notification that updates itself
//   - it rings once per round: when nothing he was told about still waits (he went through them), or 2 hours after the
//     last ring; what comes in between updates the line without a sound
//   - nothing new: the bell's line follows the count as it is (he went through some: quietly, bell only; none left: the
//     line goes). No push for that: it would be noise (he did it himself) and a push can't take a line back; his Transit
//     page on screen takes the ads line off that device's notifications (portal-transit.js)
//   - his Transit page on screen (seen: the keys he has in front of him, sent by the page itself): told, nothing rings. A
//     look at the list from anywhere else tells nothing
//   - two callers at once never ring twice: the store is changed with a compare-and-set, and only the caller whose change
//     was written rings
//   - who: his account and the shared admin login (_lib/notify.js ownerIds), only on the devices where he turned the
//     notifications on (the bell → „Pornește pe acest dispozitiv”), the same rules as every notice of his
// data/wait-push.json: { ads: { told: { <key>: <when> }, rungAt, n (the count on the line) }, reels: { ... } } (a key: the
// thing and its version, so a redone one is news again)

const crypto = require('crypto');
const { readJSON, writeJSON, readJSONTagged, writeJSONIf } = require('./store');

const KEY = 'data/wait-push.json';
// the night (2.12): between 22:00 and 07:30, Romania's time, nothing rings on his phone; what came in the night is told in the
// morning, at the first clock after 07:30 (api/ads-site-tick.js every 5 minutes: morning()). The bell's line waits with it.
const NIGHT_FROM = 22 * 60, NIGHT_TO = 7 * 60 + 30;
function minuteRO(ms) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const v = (t) => Number((p.find((x) => x.type === t) || {}).value || 0);
  return v('hour') * 60 + v('minute');
}
// C360_NIGHT=off|on: only the QA harness sets it (its checks run at any hour); unset in production
const isNight = (ms) => { const q = process.env.C360_NIGHT; if (q === 'off') return false; if (q === 'on') return true; const m = minuteRO(ms); return m >= NIGHT_FROM || m < NIGHT_TO; };
const RING_GAP = 2 * 3600e3;
const KEEP_MS = 30 * 864e5;
const KINDS = {
  ads: { go: 'transit', words: ['reclamă', 'reclame'] },
  reels: { go: 'continut/transit', words: ['reel', 'reel-uri'] },
};
// 1 reclamă, 3 reclame, 20 de reclame
const plural = (n, one, many) => (n === 1 ? '1 ' + one : n + ((n % 100 >= 20 || (n % 100 === 0 && n > 0)) ? ' de ' : ' ') + many);

// a change of data/wait-push.json that never overwrites another one made meanwhile: fn(doc) → { write, ... }
async function update(fn) {
  for (let i = 0; i < 8; i++) {
    const { data, etag } = await readJSONTagged(KEY, null);
    const doc = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    const out = fn(doc) || {};
    if (!out.write) return out;
    if (await writeJSONIf(KEY, doc, etag, { quiet: true })) return out;
    await new Promise((r) => setTimeout(r, 30 + Math.random() * 120));
  }
  throw new Error('wait-push: busy');
}

// list: what waits now, [{ key, label }] (oldest first); opts.seen: the keys he has on his screen (told, nothing rings);
// opts.words: [one, many]
async function tell(kind, list, opts) {
  const o = opts || {}, K = KINDS[kind];
  if (!K || !Array.isArray(list)) return { sent: 0 };
  const seen = o.seen ? new Set(o.seen) : null, n = list.length;
  const now = Date.now(), iso = new Date(now).toISOString();
  const plan = await update((doc) => {
    const s = doc[kind] = Object.assign({ told: {}, rungAt: '' }, doc[kind]);
    const keys = new Set(list.map((x) => x.key));
    let write = false;
    // what no longer waits is forgotten after a month (a thing put back in the meantime is not news)
    Object.keys(s.told).forEach((k) => { if (!keys.has(k) && now - Date.parse(s.told[k]) > KEEP_MS) { delete s.told[k]; write = true; } });
    if (seen) list.forEach((x) => { if (x.key && seen.has(x.key) && !s.told[x.key]) { s.told[x.key] = iso; write = true; } });
    const fresh = seen ? [] : list.filter((x) => x.key && !s.told[x.key]);
    // the night: not told yet (so the morning finds it new and rings once), only remembered for morning()
    if (fresh.length && isNight(o.now || now)) { if (!s.night) { s.night = iso; write = true; } return { write, night: fresh.length }; }
    // (each change of the line carries its own mark: two callers at once never write the same bytes, so only one is taken)
    const mark = () => { s.by = crypto.randomBytes(4).toString('hex'); };
    if (!fresh.length) {
      // nothing to tell: the line says the count as it is now, without a sound (none left: it goes)
      if (s.n === n) return { write };
      s.n = n; mark();
      return { write: true, line: n ? 'quiet' : 'off' };
    }
    // a new round: nothing told before still waits (he went through it), or the last ring was a while ago
    const ring = fresh.length === n || !s.rungAt || now - Date.parse(s.rungAt) >= RING_GAP;
    fresh.forEach((x) => { s.told[x.key] = iso; });
    if (ring) s.rungAt = iso;
    s.n = n; mark();
    return { write: true, line: ring ? 'ring' : 'update', fresh: fresh.length };
  });
  if (!plan.line) return { sent: 0, night: plan.night || undefined };
  const N = require('./notify'), store = { readJSON, writeJSON };
  const ids = [...new Set(['admin'].concat(await N.ownerIds(store)))];
  if (plan.line === 'off') { await N.unlist(store, ids, 'wait-' + kind); return { sent: 0, off: true }; }
  const [one, many] = o.words || K.words;
  const text = list.slice().reverse().map((x) => String(x.label || '').trim()).filter(Boolean).join(' · ');
  // 'quiet': the count moved without anything new, the bell only; 'update': something new within the round, no sound
  const sent = await N.notifyMany(store, ids, Object.assign({ kind: 'approval', tone: 'info', go: K.go, tag: 'wait-' + kind, replace: true, quiet: plan.line !== 'ring',
    title: plural(n, one, many) + ' de aprobat', text }, plan.line === 'quiet' ? { ownerPush: false } : {}));
  return { sent, rung: plan.line === 'ring', fresh: plan.fresh || 0 };
}

// Content → Transit: the items ready and not looked at yet (the same queue portal-continut.js shows), „reel-uri” when they
// are all reels, „materiale” when carousels or stories are among them
async function reels(opts) {
  const C = require('./content');
  const list = (await C.items()).filter((it) => it && it.state === 'ready' && (it.review || 'pending') === 'pending' && !it.removed && !it.dropped)
    .sort((a, b) => String(a.readyAt || a.createdAt || '').localeCompare(String(b.readyAt || b.createdAt || '')));
  const words = list.every((it) => it.kind === 'reel') ? KINDS.reels.words : ['material', 'materiale'];
  return tell('reels', list.map((it) => ({ key: it.id + '@' + (it.replacedAt || it.readyAt || ''), label: it.topic || it.rubric || '' })), Object.assign({ words }, opts));
}

// The 5-minute clock (api/ads-site-tick.js): after the night, each kind that waited is told now (the ads by
// api/_lib/ads-transit.js sync on the same clock; the reels have no clock of their own, so they are asked here), and while
// a reels line is up its count follows what he approved meanwhile in Content. Cheap when nothing waits: one small read.
async function morning(opts) {
  const o = opts || {}, now = o.now || Date.now();
  const night = isNight(now);
  const r = await update((doc) => {
    const kinds = night ? [] : Object.keys(KINDS).filter((k) => doc[k] && doc[k].night);
    kinds.forEach((k) => { delete doc[k].night; });
    return { write: kinds.length > 0, kinds, reelsUp: !!(doc.reels && doc.reels.n > 0) };
  });
  const kinds = r.kinds || [];
  if (kinds.includes('reels') || (!night && r.reelsUp)) await reels({ now }).catch((e) => console.error('wait push morning:', e.message));
  if (night) return { night: true };
  return { told: kinds };
}

module.exports = { KEY, KINDS, tell, reels, morning, isNight, plural };
