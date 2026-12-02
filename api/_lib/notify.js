// Notifications for the team (the bell, top right), and the same line on their phones (Web Push,
// _lib/push.js) for everyone who turned them on: a new lead, an alert from the automations, every
// decision about them (a leave, an overtime day, a commission, overtime paid). Bonus reminders
// ("ai atins bonusul", "mai ai puțin") are worked out live (_lib/bonus.js), not stored here.
//
// data/notifications.json: [{ id, employeeId, at, kind, tone ('good'|'bad'|'info'), title, text, go, tag }]
// (go = the portal section it opens; tag = the same thing twice within minutes rings once).
// Kept to the newest 60 per person.

const crypto = require('crypto');
const { dedash } = require('./dedash');
const { sendPush } = require('./push');

const KEY = 'data/notifications.json';
const KEEP = 60;
const SAME_WITHIN = 10 * 60 * 1000;

// the owner's own login ('admin') gets only the alerts meant for it (new leads, a booking, money in, the day's
// report), not decisions about the team
const OWNER_KINDS = ['lead', 'alert', 'booking', 'money', 'report', 'approval', 'post']; // approval: a commission a cosmetician added; post: a reel to post from the app (content-app.js)
const wants = (id, n) => id && (id !== 'admin' || OWNER_KINDS.includes(n.kind));
// the owner: her own login and anyone with the admin role
async function adminIds(store) {
  const employees = await store.readJSON('data/employees.json', []);
  return ['admin'].concat(employees.filter((e) => e.active !== false && e.role === 'admin').map((e) => e.id));
}
// who hears about the ads (the guard, the one-off changes, the job ads): the admin account named George (the owner,
// 20.10: "doar mie, contului de admin numit george"), by username or by name; none found: the shared 'admin' login,
// said once in the log
async function ownerIds(store) {
  const emps = await store.readJSON('data/employees.json', []);
  const g = (emps || []).filter((e) => e.active !== false && e.role === 'admin' && (/^george$/i.test(String(e.username || '').trim()) || /^george(\s|$)/i.test(String(e.name || '').trim())));
  if (!g.length) console.warn('notify.ownerIds: no active admin named George, the ads alerts go to the admin login');
  return g.length ? g.map((e) => e.id) : ['admin'];
}
// who hears the clinic's day-to-day (the owner, 16.11: the team, reception and the leads are the manager's job, never his):
// reception (one desk for both clinics) and the active managers of each clinic; the owner only for a clinic that has no
// active manager (or when there is nobody else at all). `locs`: a clinic, a list, or '' (not tied to one).
// { reception: false } leaves reception out (what only the manager decides).
async function deskIds(store, locs, opts) {
  const o = opts || {};
  const emps = await store.readJSON('data/employees.json', []);
  const R = require('./roles');
  const list = (Array.isArray(locs) ? locs : [locs]).map((l) => require('./clinic').clinicOf(l) || '');
  const ids = o.reception === false ? [] : emps.filter((e) => e && e.active !== false && e.role === 'receptie').map((e) => e.id);
  let bare = false;
  (list.length ? list : ['']).forEach((loc) => { const m = R.managerIds(emps, loc); if (!m.length) bare = true; ids.push(...m); });
  if (bare || !ids.length) ids.push(...await adminIds(store));
  return [...new Set(ids)];
}
const isOwner = (session) => !!session && (session.employeeId === 'admin' || session.role === 'admin');
// a text that must fit: cut at a word, with a mark that there was more (a number cut in two would read as another number)
const cut = (s, n) => { if (s.length <= n) return s; const t = s.slice(0, n - 1); const i = t.lastIndexOf(' '); return (i > n * 0.6 ? t.slice(0, i) : t).replace(/[\s,;:·.-]+$/, '') + '…'; };
const leiTxt = (n) => (Math.round(Number(n) * 100) / 100).toLocaleString('ro-RO') + ' lei';
// a clinic, short, for the titles (ÎNCASARE TM, like LEAD NOU TM): ' TM' / ' AR', or nothing
const cityTag = (c) => (/arad/i.test(String(c || '')) ? ' AR' : /timi/i.test(String(c || '')) ? ' TM' : '');

// One payment, one notification. A card payment is seen twice: by the POS at once (api/mypos-webhook.js) and by
// the desk when it records it (portal-sale.js, with the client and the upsell). Each line carries a ref (who saw it
// + the sum); whichever comes second finds the first within 30 minutes: the desk's line takes the POS one's place
// (removed from the bell, replaced quietly on the phone by the same tag), a POS payment the desk already recorded
// doesn't ring again (the desk's line is marked as paired, so it pairs once).
const PAIR_WITHIN = 30 * 60 * 1000;
const payRef = (who, sum) => who + ':' + Math.round(Number(sum) * 100);
async function claim(store, ref, remove) {
  try {
    const list = await store.readJSON(KEY, []);
    const since = Date.now() - PAIR_WITHIN;
    const hit = list.filter((x) => x.ref === ref && !x.paired && Date.parse(x.at) > since).pop();
    if (!hit) return null;
    const same = (x) => x.ref === ref && x.tag === hit.tag && !x.paired;
    await store.writeJSON(KEY, remove ? list.filter((x) => !same(x)) : list.map((x) => (same(x) ? Object.assign(x, { paired: true }) : x)));
    return { tag: hit.tag };
  } catch (err) { console.error('notify claim error:', err.message); return null; }
}

// The same notification for one or several people (a new lead → admin + reception), with one read and
// one write, then on their phones. Returns how many devices got it. Never throws: a notification never
// blocks the decision or the lead that caused it.
async function notifyMany(store, employeeIds, n) {
  let ids = [...new Set(employeeIds)].filter((id) => wants(id, n));
  let recent = null;
  if (!ids.length) return 0;
  // someone who left (account off, _lib/left.js) gets nothing, in the bell or on her phone
  try { const off = new Set((await store.readJSON('data/employees.json', [])).filter((e) => e && e.active === false).map((e) => e.id)); ids = ids.filter((id) => !off.has(id)); }
  catch (e) { /* the list as given */ }
  if (!ids.length) return 0;
  const title = cut(dedash(String(n.title || '')), 80), text = cut(dedash(String(n.text || '')), 160);
  try {
    let list = await store.readJSON(KEY, []);
    const at = new Date().toISOString();
    // a count that changes („3 reclame de aprobat”, _lib/wait-push.js, n.replace): one line per tag, the new one in the
    // old one's place, in the bell and on the phone (the same tag), never held back
    if (n.tag && n.replace) list = list.filter((x) => !(x.tag === n.tag && ids.includes(x.employeeId)));
    // a lead alerted by the portal and again by an automation (same tag, minutes apart): once
    else if (n.tag) {
      const since = Date.now() - SAME_WITHIN;
      ids = ids.filter((id) => !list.some((x) => x.employeeId === id && x.tag === n.tag && Date.parse(x.at) > since));
      if (!ids.length) return 0;
    }
    ids.forEach((employeeId) => list.push(Object.assign({
      id: crypto.randomUUID(), employeeId, at, kind: n.kind || 'info', tone: n.tone || 'info', title, text, go: n.go || '', tag: n.tag || '', ref: n.ref || '',
    }, n.ownerPush === false ? { bellOnly: true } : {})));
    const drop = new Set();
    ids.forEach((employeeId) => {
      const mine = list.filter((x) => x.employeeId === employeeId);
      mine.slice(0, Math.max(0, mine.length - KEEP)).forEach((x) => drop.add(x.id));
    });
    await store.writeJSON(KEY, list.filter((x) => !drop.has(x.id)));
    recent = list;
  } catch (err) { console.error('notify error:', err.message); }
  const msg = { title, body: text, url: '/' + (n.go ? '#' + n.go : ''), tag: n.tag || '', quiet: !!n.quiet };
  // the owner's phone (the owner, 8.11: „doar cu sens, nimic inutil”): a notice marked ownerPush: false stays in his
  // bell only; several of the same kind within minutes come as one line that updates itself. Everyone else: as before.
  const owners = await ownerSet(store);
  const own = ids.filter((id) => owners.has(id)), rest = ids.filter((id) => !owners.has(id));
  let sent = rest.length ? await sendPush(store, rest, msg) : 0;
  if (own.length && n.ownerPush !== false) sent += await sendPush(store, own, n.replace ? msg : grouped(recent, own[0], n, msg));
  return sent;
}

// the owner: the shared admin login and the admin account named George
async function ownerSet(store) {
  try { return new Set(['admin'].concat(await ownerIds(store))); } catch (e) { return new Set(['admin']); }
}
// the second (third …) of a kind within 3 minutes: one line „3 LEADURI NOI 🔔” with the names, that replaces itself
const GROUP_MS = 3 * 60e3;
const GROUP_TITLE = { lead: 'LEADURI NOI 🔔', booking: 'PROGRAMĂRI 📅', money: 'ÎNCASĂRI 💵', alert: 'ALERTE ⚠️', approval: 'DE APROBAT 🧾' };
function grouped(list, ownerId, n, msg) {
  const kind = n.kind || 'info';
  if (!GROUP_TITLE[kind] || !Array.isArray(list)) return msg;
  const since = Date.now() - GROUP_MS;
  // a line that counts what waits for his yes („3 reclame de aprobat”, _lib/wait-push.js) is its own line, never one of these
  const same = list.filter((x) => x.employeeId === ownerId && x.kind === kind && !x.bellOnly && !/^wait-/.test(String(x.tag || '')) && Date.parse(x.at) > since);
  if (same.length < 2) return msg;
  // newest first: who (the first part of its text) and what (its title after the dash): „Maria, RF Gușă 119 · Ana, Lipo 640”
  const line = (x) => { const what = String(x.title || '').replace(/^[^-]*-\s*/, ''); const who = String(x.text || '').split(' · ')[0]; return who && what ? who + ', ' + what : what || who; };
  const body = same.slice().reverse().map(line).filter(Boolean).join(' · ');
  return Object.assign({}, msg, { title: same.length + ' ' + GROUP_TITLE[kind], body: cut(body, 200), tag: 'grp-' + kind }); // „3 LEADURI NOI 🔔” (the owner, 8.11)
}

const notify = (store, employeeId, n) => notifyMany(store, [employeeId], n);

// a count that reached 0 („0 reclame de aprobat” is no news, _lib/wait-push.js): its line goes from these people's bells
async function unlist(store, employeeIds, tag) {
  if (!tag) return 0;
  try {
    const ids = new Set(employeeIds), list = await store.readJSON(KEY, []);
    const left = list.filter((x) => !(x.tag === tag && ids.has(x.employeeId)));
    if (left.length !== list.length) await store.writeJSON(KEY, left);
    return list.length - left.length;
  } catch (err) { console.error('notify unlist error:', err.message); return 0; }
}

const mine = async (store, employeeId) => (await store.readJSON(KEY, [])).filter((x) => x.employeeId === employeeId).slice(-40).reverse();

module.exports = { notify, notifyMany, unlist, mine, KEY, adminIds, deskIds, ownerIds, isOwner, leiTxt, cityTag, payRef, claim, cut };
