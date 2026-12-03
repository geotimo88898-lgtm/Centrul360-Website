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
const crypto = require('crypto');
const print = (endpoint) => crypto.createHash('sha256').update(String(endpoint || '')).digest('hex').slice(0, 32);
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
async function subscribe(store, employeeId, sub, device) {
  const s = cleanSub(sub);
  if (!s) return false;
  const dead = await store.readJSON(DEAD_KEY, []).catch(() => []);
  if ((dead || []).some((x) => x && x.h === print(s.endpoint))) return 'dead';
  const list = (await store.readJSON(SUBS_KEY, [])).filter((x) => x.endpoint !== s.endpoint);
  list.push(Object.assign(s, { employeeId, device: String(device || '').slice(0, 80), at: new Date().toISOString() }));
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
// (the person turned notifications off or reinstalled) are dropped.
async function sendPush(store, employeeIds, msg) {
  try {
    const ids = new Set(employeeIds);
    const list = await store.readJSON(SUBS_KEY, []);
    const mine = list.filter((x) => ids.has(x.employeeId));
    const per = {};
    employeeIds.forEach((id) => { per[id] = { devices: 0, sent: 0 }; });
    mine.forEach((x) => { per[x.employeeId].devices++; });
    if (!mine.length) { await note(store, msg, per, []); return 0; }
    const v = await vapid(store);
    const payload = JSON.stringify({ title: String(msg.title || 'Centrul360').slice(0, 80), body: String(msg.body || '').slice(0, 200), url: msg.url || '/', tag: msg.tag || '', quiet: !!msg.quiet });
    const dead = new Set(), errors = [];
    let sent = 0;
    await Promise.all(mine.map(async (s) => {
      const host = (() => { try { return new URL(s.endpoint).host; } catch (e) { return '?'; } })();
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, payload, {
          TTL: 3600, urgency: 'high', vapidDetails: { subject: SUBJECT, publicKey: v.publicKey, privateKey: v.privateKey },
        });
        sent++;
        per[s.employeeId].sent++;
      } catch (err) {
        const code = err && err.statusCode;
        errors.push({ id: s.employeeId, host, device: s.device || '', code: code || 0, why: String((err && (err.body || err.message)) || '').slice(0, 120) });
        if (code === 404 || code === 410) dead.add(s.endpoint);
        else console.error('push error:', code || (err && err.message));
      }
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

// one line per send, the newest 100 (never throws)
async function note(store, msg, per, errors) {
  try {
    const list = await store.readJSON(LOG_KEY, []);
    list.unshift({ at: new Date().toISOString(), tag: String(msg.tag || '').slice(0, 60), to: per, errors });
    await store.writeJSON(LOG_KEY, list.slice(0, 100));
  } catch (err) { console.error('push log:', err.message); }
}

module.exports = { publicKey, subscribe, unsubscribe, devicesOf, deviceCounts, sendPush, SUBS_KEY, LOG_KEY, DEAD_KEY };
