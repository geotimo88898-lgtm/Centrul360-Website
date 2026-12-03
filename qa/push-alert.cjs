// A lead's alert reaches the phones (3.12: two leads, no notification; the owner's account had no device on the server
// while his phone said „pornite”). api/_lib/push.js: each send is written down (per person: devices tried, taken; the
// push service's answer), a device the push service dropped (404/410) is remembered, and when that phone shows up again
// it is told to make a fresh subscription; portal-notif.js re-sends its subscription at every opening; portal-leads.js
// alertIds: who hears of a lead in each clinic. In memory, web-push answered here, no network.
//   node qa/push-alert.cjs   Exits 1 on a failure.
const path = require('path'), fs = require('fs'), Module = require('module');
const ROOT = path.join(__dirname, '..'), LIB = path.join(ROOT, 'api', '_lib');
const fake = (file, exports) => { const p = require.resolve(file); require.cache[p] = new Module(p); Object.assign(require.cache[p], { filename: p, loaded: true, exports }); };
const mem = new Map();
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const store = { async readJSON(p, d) { return mem.has(p) ? clone(mem.get(p)) : d; }, async writeJSON(p, d) { mem.set(p, clone(d)); return { ok: true }; } };
fake(path.join(LIB, 'store.js'), Object.assign({ async readRev() { return ''; }, async readJSONTagged(p, d) { return { data: await store.readJSON(p, d), etag: '' }; }, async writeJSONIf(p, d) { return store.writeJSON(p, d); } }, store));
const GONE = 'https://web.push.apple.com/gone', LIVE = 'https://web.push.apple.com/live', FCM = 'https://fcm.googleapis.com/fcm/send/x';
fake('web-push', {
  generateVAPIDKeys: () => ({ publicKey: 'pub', privateKey: 'priv' }),
  async sendNotification(sub) { if (sub.endpoint === GONE) { const e = new Error('Received unexpected response code'); e.statusCode = 410; e.body = 'Unregistered'; throw e; } return { statusCode: 201 }; },
});
const P = require(path.join(LIB, 'push.js'));
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const sub = (endpoint) => ({ endpoint, keys: { p256dh: 'p', auth: 'a' } });

(async () => {
  // the owner's phone (gone at Apple), his Mac (live) and the manager's Android
  await P.subscribe(store, 'owner', sub(GONE), 'iPhone · Safari');
  await P.subscribe(store, 'owner', sub(LIVE), 'Mac · Safari');
  await P.subscribe(store, 'mgr', sub(FCM), 'Android · Chrome');
  const sent = await P.sendPush(store, ['admin', 'owner', 'mgr'], { title: 'LEAD TM 🔥', body: 'x', tag: 'lead-1234' });
  ok(sent === 2, 'two devices took it, the dropped one did not (' + sent + ')');
  const log = mem.get(P.LOG_KEY) || [];
  ok(log.length === 1 && log[0].tag === 'lead-1234', 'the send is written down');
  ok(log[0].to.owner.devices === 2 && log[0].to.owner.sent === 1 && log[0].to.mgr.sent === 1 && log[0].to.admin.devices === 0, 'per person: devices tried and taken (the shared login: none)');
  ok(log[0].errors.length === 1 && log[0].errors[0].code === 410 && !JSON.stringify(log[0]).includes('/gone'), 'the push service\'s answer kept, never the address');
  ok(!(mem.get(P.SUBS_KEY) || []).some((x) => x.endpoint === GONE), 'the dropped device is off the list');
  // the phone opens the portal again, still holding the dropped subscription: told to make a fresh one
  ok((await P.subscribe(store, 'owner', sub(GONE), 'iPhone · Safari')) === 'dead', 'the dropped subscription is refused as „dead”');
  ok((await P.subscribe(store, 'owner', sub('https://web.push.apple.com/fresh'), 'iPhone · Safari')) === true, 'its fresh one is taken');
  ok(await P.devicesOf(store, 'owner') === 2, 'the owner has two devices again');
  // nobody with a device: still written down
  await P.sendPush(store, ['nobody'], { title: 't', tag: 'lead-9' });
  ok((mem.get(P.LOG_KEY) || [])[0].to.nobody.devices === 0, 'a send to nobody\'s device is written down too');

  // the portal re-sends its subscription at every opening and handles „dead”
  const notif = fs.readFileSync(path.join(ROOT, 'portal-notif.js'), 'utf8');
  ok(/K\.on\('data', \(\) => \{[^}]*healPush\(\)/.test(notif), 'portal-notif.js heals the subscription on opening');
  ok(/r && r\.dead/.test(notif) && /action === 'push_on'[\s\S]{0,400}dead: true/.test(fs.readFileSync(path.join(ROOT, 'api', 'portal-account.js'), 'utf8')), 'a „dead” answer makes the phone subscribe afresh');

  // who hears of a lead (portal-leads.js alertIds): the shared login, the admins, reception, the clinic's managers
  mem.set('data/employees.json', [
    { id: 'own1', role: 'admin', name: 'Owner' }, { id: 'rec1', role: 'receptie' }, { id: 'mtm', role: 'manager', manages: ['Timișoara'] },
    { id: 'mar', role: 'manager', manages: ['Arad'] }, { id: 'cos', role: 'cosmetician', location: 'Arad' }, { id: 'old', role: 'admin', active: false },
  ]);
  const quiet = (o) => new Proxy(o, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : async () => ({})) });
  fake(path.join(LIB, 'workflows.js'), quiet({}));
  fake(path.join(LIB, 'meta-capi.js'), quiet({}));
  const L = require(path.join(ROOT, 'api', 'portal-leads.js'));
  const ar = await L.alertIds({ location: 'Arad', interest: 'HIFU · Gușă' });
  const tm = await L.alertIds({ location: 'Timișoara', interest: 'HIFU · Gușă' });
  ok(['admin', 'own1', 'rec1', 'mar'].every((x) => ar.includes(x)) && !ar.includes('mtm') && !ar.includes('cos') && !ar.includes('old'), 'Arad: shared login, owner, reception, Arad\'s manager (' + ar.join(',') + ')');
  ok(['admin', 'own1', 'rec1', 'mtm'].every((x) => tm.includes(x)) && !tm.includes('mar'), 'Timișoara: shared login, owner, reception, Timișoara\'s manager (' + tm.join(',') + ')');
  const dev = await L.alertIds({ location: 'Arad', interest: 'Aparate · vânzare laser' });
  ok(dev.length === 2 && dev.includes('admin') && dev.includes('own1'), 'a machine\'s buyer: the admins only');

  console.log(bad ? bad + ' FAIL' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
