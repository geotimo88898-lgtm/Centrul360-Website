// Phone / desktop notifications (Web Push), for alerts that can't wait until someone opens the
// portal: a new lead must be called in minutes. Each person turns them on per device from the
// bell (Notificări → "Primește pe acest dispozitiv"); the browser asks for permission and gives a
// subscription, kept in data/push-subs.json. portal-sw.js shows what arrives.
//
// The VAPID key pair (the portal's identity towards the browsers' push services) is made the
// first time it's needed and kept in data/vapid.json, private like the other secrets, so there is
// nothing to set up in Vercel. On iPhone, Web Push works once the portal is added to the Home
// Screen (iOS 16.4+).

const webpush = require('web-push');

const SUBS_KEY = 'data/push-subs.json';
const VAPID_KEY = 'data/vapid.json';
// the devices the push service said are gone (404/410), as a print of their address: a phone that still holds such a
// subscription (the portal said „pornite” while nothing reached it, 3.12) is told to make a fresh one (subscribe → 'dead')
const DEAD_KEY = 'data/push-dead.json';
// what each send did (3.12: „nu mi-a venit notificarea” and nothing said whether it left): when, its tag, per person how
// many devices were tried and how many took it, the push services' answers when not 201. No text of the message.
const LOG_KEY = 'data/push-log.json';
// what each device really showed (3.12: Apple took the lead's push with 201 and the owner's phone showed nothing): the
// service worker (portal-sw.js) answers every notification it shows with its receipt (/api/push-seen?r=…), the print of
// its subscription; { r: { at, tag } }. A device that takes pushes and never answers is a phone that no longer holds
// that subscription (a Home Screen app removed and added again): the report and the device's own panel say so.
const SEEN_KEY = 'data/push-seen.json';
const crypto = require('crypto');
const print = (endpoint) => crypto.createHash('sha256').update(String(endpoint || '')).digest('hex').slice(0, 32);
const receipt = (endpoint) => print(endpoint).slice(0, 16);
const SUBJECT = 'https://admin.centrul360.com';

async function vapid(store) {
  let v = await store.readJSON(VAPID_KEY, null);
  if (!v || !v.publicKey || !v.privateKey) {
    v = Object.assign(webpush.generateVAPIDKeys(), { createdAt: new Date().toISOString() });
    await store.writeJSON(VAPID_KEY, v);
  }
  return v;
}
const publicKey = async (store) => (await vapid(store)).publicKey;

function cleanSub(s) {
  const ok = s && typeof s.endpoint === 'string' && /^https:\/\//.test(s.endpoint) && s.keys && typeof s.keys.p256dh === 'string' && typeof s.keys.auth === 'string';
  return ok ? { endpoint: s.endpoint.slice(0, 1000), keys: { p256dh: s.keys.p256dh.slice(0, 200), auth: s.keys.auth.slice(0, 100) } } : null;
}

// true, false (not a subscription) or 'dead' (the push service dropped this one: the device must make a new one)
// install: the id this app keeps on the device (portal-notif.js, localStorage): a phone whose subscription changed (the Home
// Screen app added again, iOS made a new one) replaces its old one instead of leaving it behind, taking pushes nobody sees
async function subscribe(store, employeeId, sub, device, install) {
  const s = cleanSub(sub);
  if (!s) return false;
  const dead = await store.readJSON(DEAD_KEY, []).catch(() => []);
  if ((dead || []).some((x) => x && x.h === print(s.endpoint))) return 'dead';
  const inst = /^[\w-]{8,64}$/.test(String(install || '')) ? String(install) : '';
  const list = (await store.readJSON(SUBS_KEY, [])).filter((x) => x.endpoint !== s.endpoint && !(inst && x.install === inst));
  list.push(Object.assign(s, { employeeId, device: String(device || '').slice(0, 80), at: new Date().toISOString() }, inst ? { install: inst } : {}));
  await store.writeJSON(SUBS_KEY, list.slice(-300));
  return true;
}
async function unsubscribe(store, endpoint, employeeId) {
  const list = await store.readJSON(SUBS_KEY, []);
  const next = list.filter((x) => !(x.endpoint === endpoint && x.employeeId === employeeId));
  if (next.length !== list.length) await store.writeJSON(SUBS_KEY, next);
}
const devicesOf = async (store, employeeId) => (await store.readJSON(SUBS_KEY, [])).filter((x) => x.employeeId === employeeId).length;
// { employeeId: number of devices with notifications on }, for Echipa
async function deviceCounts(store) {
  const out = {};
  (await store.readJSON(SUBS_KEY, [])).forEach((x) => { out[x.employeeId] = (out[x.employeeId] || 0) + 1; });
  return out;
}

// { title, body, url } to every device of these people. Never throws; dead subscriptions
// (the person turned notifications off or reinstalled) are dropped. msg.ttl: how long the push service keeps it for a
// phone that is off (a lead: 6 hours, it is still worth a call); msg.only: one device (its endpoint), the panel's test.
// A push service that answers with a passing error (429, 5xx, the network) is asked once more, a second later.
const TTL = 3600, LEAD_TTL = 6 * 3600;
const passing = (code) => !code || code === 429 || code >= 500;
async function sendPush(store, employeeIds, msg) {
  try {
    const ids = new Set(employeeIds);
    const list = await store.readJSON(SUBS_KEY, []);
    const mine = list.filter((x) => ids.has(x.employeeId) && (!msg.only || x.endpoint === msg.only));
    const per = {};
    employeeIds.forEach((id) => { per[id] = { devices: 0, sent: 0 }; });
    mine.forEach((x) => { per[x.employeeId].devices++; });
    if (!mine.length) { await note(store, msg, per, []); return 0; }
    const v = await vapid(store);
    const ttl = Number(msg.ttl) > 0 ? Math.min(Number(msg.ttl), 24 * 3600) : /^(lead|grp-lead)/.test(String(msg.tag || '')) ? LEAD_TTL : TTL;
    const base = { title: String(msg.title || 'Centrul360').slice(0, 80), body: String(msg.body || '').slice(0, 200), url: msg.url || '/', tag: msg.tag || '', quiet: !!msg.quiet };
    const dead = new Set(), errors = [];
    let sent = 0;
    await Promise.all(mine.map(async (s) => {
      const host = (() => { try { return new URL(s.endpoint).host; } catch (e) { return '?'; } })();
      // each device its own receipt (r): the worker answers with it once the notification is on the screen
      const payload = JSON.stringify(Object.assign({ r: receipt(s.endpoint) }, base));
      const opts = { TTL: ttl, urgency: 'high', vapidDetails: { subject: SUBJECT, publicKey: v.publicKey, privateKey: v.privateKey } };
      let err = null;
      for (let k = 0; k < 2; k++) {
        try { await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, opts); err = null; break; }
        catch (e) { err = e; if (!passing(e && e.statusCode) || k) break; await new Promise((r) => setTimeout(r, 1000)); }
      }
      if (!err) { sent++; per[s.employeeId].sent++; return; }
      const code = err && err.statusCode;
      errors.push({ id: s.employeeId, host, device: s.device || '', code: code || 0, why: String((err && (err.body || err.message)) || '').slice(0, 120) });
      // 404/410: the subscription is gone; 403 „do not correspond” (Google): made with another key, it can never work. A 403
      // from Apple (a token it refuses) is ours to fix, not the phone's: kept, and in the log
      if (code === 404 || code === 410 || (code === 403 && /do not correspond/i.test(String(err.body || '')))) dead.add(s.endpoint);
      else console.error('push error:', code || (err && err.message));
    }));
    if (dead.size) {
      // the subscriptions read again just before the write, so a phone that turned them on meanwhile is not lost
      const now = await store.readJSON(SUBS_KEY, []);
      await store.writeJSON(SUBS_KEY, now.filter((x) => !dead.has(x.endpoint)));
      const d = await store.readJSON(DEAD_KEY, []).catch(() => []);
      await store.writeJSON(DEAD_KEY, (d || []).concat([...dead].map((e) => ({ h: print(e), at: new Date().toISOString() }))).slice(-200));
    }
    await note(store, msg, per, errors);
    return sent;
  } catch (err) {
    console.error('sendPush error:', err.message);
    return 0;
  }
}

// the receipt of a notification shown on a device (api/push-seen.js); r: a print of 16 hex characters. Never throws.
async function seen(store, r, tag) {
  try {
    if (!/^[0-9a-f]{16}$/.test(String(r || ''))) return false;
    const list = await store.readJSON(SUBS_KEY, []);
    if (!(list || []).some((x) => receipt(x.endpoint) === r)) return false; // not one of ours (any more)
    const d = (await store.readJSON(SEEN_KEY, {})) || {};
    d[r] = { at: new Date().toISOString(), tag: String(tag || '').slice(0, 60) };
    const keys = Object.keys(d);
    if (keys.length > 400) keys.sort((a, b) => String(d[a].at).localeCompare(String(d[b].at))).slice(0, keys.length - 400).forEach((k) => delete d[k]);
    await store.writeJSON(SEEN_KEY, d, { quiet: true });
    return true;
  } catch (err) { console.error('push seen:', err.message); return false; }
}
// one device of this person, by its endpoint: { known, lastShown } (the panel on the device itself)
async function deviceState(store, employeeId, endpoint) {
  const list = await store.readJSON(SUBS_KEY, []);
  const s = (list || []).find((x) => x.endpoint === endpoint);
  const d = (await store.readJSON(SEEN_KEY, {})) || {};
  return { known: !!s && s.employeeId === employeeId, other: !!s && s.employeeId !== employeeId, lastShown: s ? (d[receipt(s.endpoint)] || {}).at || '' : '' };
}

// one line per send, the newest 100 (never throws)
async function note(store, msg, per, errors) {
  try {
    const list = await store.readJSON(LOG_KEY, []);
    list.unshift({ at: new Date().toISOString(), tag: String(msg.tag || '').slice(0, 60), to: per, errors });
    await store.writeJSON(LOG_KEY, list.slice(0, 100));
  } catch (err) { console.error('push log:', err.message); }
}

module.exports = { publicKey, subscribe, unsubscribe, devicesOf, deviceCounts, sendPush, seen, deviceState, receipt, SUBS_KEY, LOG_KEY, DEAD_KEY, SEEN_KEY };
