// What waits for the owner's yes, on his phone (the owner, 2.12: „să primesc notificări când trebuie să aprob vreun reel
// sau vreo reclamă”): one line per kind that counts what waits, „3 reclame de aprobat” (Admin → Transit reclame,
// _lib/ads-transit.js) and „2 reel-uri de aprobat” (Content → Transit, _lib/content.js), a tap opens that Transit.
//   - something new waits: his bell gets the line (the earlier one of that kind goes, _lib/notify.js replace) and his phone
//     too, on the same tag, so the phone shows one notification that updates itself
//   - it rings once per round: when nothing he was told about still waits (he went through them), or 2 hours after the
//     last ring; what comes in between updates the line without a sound
//   - his own Transit page open: what he sees there counts as told (silent), nothing rings
//   - who: his account and the shared admin login (_lib/notify.js ownerIds), only on the devices where he turned the
//     notifications on (the bell → „Pornește pe acest dispozitiv”), the same rules as every notice of his
// data/wait-push.json: { ads: { told: { <key>: <when> }, rungAt }, reels: { ... } } (a key: the thing and its version, so a
// redone one is news again)

const { readJSON, writeJSON } = require('./store');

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

// list: what waits now, [{ key, label }] (oldest first); opts.silent: only mark them as told; opts.words: [one, many]
async function tell(kind, list, opts) {
  const o = opts || {}, K = KINDS[kind];
  if (!K || !Array.isArray(list)) return { sent: 0 };
  const doc = (await readJSON(KEY, {})) || {};
  const s = doc[kind] = Object.assign({ told: {}, rungAt: '' }, doc[kind]);
  const now = Date.now(), iso = new Date(now).toISOString();
  const keys = new Set(list.map((x) => x.key));
  const fresh = list.filter((x) => x.key && !s.told[x.key]);
  // what no longer waits is forgotten after a month (a thing put back in the meantime is not news)
  let pruned = false;
  Object.keys(s.told).forEach((k) => { if (!keys.has(k) && now - Date.parse(s.told[k]) > KEEP_MS) { delete s.told[k]; pruned = true; } });
  if (!fresh.length) { if (pruned) await writeJSON(KEY, doc, { quiet: true }); return { sent: 0 }; }
  fresh.forEach((x) => { s.told[x.key] = iso; });
  if (o.silent) { await writeJSON(KEY, doc, { quiet: true }); return { sent: 0, silent: fresh.length }; }
  // the night: not told yet (so the morning finds it new and rings once), only remembered for morning()
  if (isNight(o.now || now)) { fresh.forEach((x) => { delete s.told[x.key]; }); s.night = iso; await writeJSON(KEY, doc, { quiet: true }); return { sent: 0, night: fresh.length }; }
  // a new round: nothing told before still waits (he went through it), or the last ring was a while ago
  const ring = fresh.length === list.length || !s.rungAt || now - Date.parse(s.rungAt) >= RING_GAP;
  if (ring) s.rungAt = iso;
  await writeJSON(KEY, doc, { quiet: true });
  const [one, many] = o.words || K.words;
  const N = require('./notify'), store = { readJSON, writeJSON };
  const ids = [...new Set(['admin'].concat(await N.ownerIds(store)))];
  const text = list.slice().reverse().map((x) => String(x.label || '').trim()).filter(Boolean).join(' · ');
  const sent = await N.notifyMany(store, ids, { kind: 'approval', tone: 'info', go: K.go, tag: 'wait-' + kind, replace: true, quiet: !ring,
    title: plural(list.length, one, many) + ' de aprobat', text });
  return { sent, rung: ring, fresh: fresh.length };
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

// after the night: each kind that waited is told now (the ads by api/_lib/ads-transit.js sync on the same clock; the reels have
// no clock of their own, so they are asked here). Cheap when nothing waited: one small read.
async function morning(opts) {
  const o = opts || {}, now = o.now || Date.now();
  if (isNight(now)) return { night: true };
  const doc = (await readJSON(KEY, {})) || {};
  const kinds = Object.keys(KINDS).filter((k) => doc[k] && doc[k].night);
  if (!kinds.length) return { told: [] };
  kinds.forEach((k) => { delete doc[k].night; });
  await writeJSON(KEY, doc, { quiet: true });
  // the ads: the same clock's sync (api/ads-site-tick.js, just before) already told them; the reels are asked here
  if (kinds.includes('reels')) await reels({ now }).catch((e) => console.error('wait push morning:', e.message));
  return { told: kinds };
}

module.exports = { KEY, KINDS, tell, reels, morning, isNight, plural };
