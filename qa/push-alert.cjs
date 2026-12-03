// A lead's alert reaches the phones (3.12: two leads, no notification; the owner's account had no device on the server
// while his phone said „pornite”). api/_lib/push.js: each send is written down (per person: devices tried, taken; the
// push service's answer), a device the push service dropped (404/410) is remembered, and when that phone shows up again
// it is told to make a fresh subscription; portal-notif.js re-sends its subscription at every opening; portal-leads.js
// alertIds: who hears of a lead in each clinic. In memory, web-push answered here, no network.
// Also (3.12, second round): each device's receipt (the worker answers every notification it shows), a lead's TTL and
// urgency, a passing error tried again, the same app's new subscription replacing its old one, the owner's WhatsApp for
// every lead (api/_lib/owner-alert.js) and the forms' verdict (api/_lib/lead-audit.js: a running form's lead gets its message).
//   node qa/push-alert.cjs   Exits 1 on a failure.
const path = require('path'), fs = require('fs'), Module = require('module');
const ROOT = path.join(__dirname, '..'), LIB = path.join(ROOT, 'api', '_lib');
const fake = (file, exports) => { const p = require.resolve(file); require.cache[p] = new Module(p); Object.assign(require.cache[p], { filename: p, loaded: true, exports }); };
const mem = new Map();
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const store = { async readJSON(p, d) { return mem.has(p) ? clone(mem.get(p)) : d; }, async writeJSON(p, d) { mem.set(p, clone(d)); return { ok: true }; } };
fake(path.join(LIB, 'store.js'), Object.assign({ async readRev() { return ''; }, async readJSONTagged(p, d) { return { data: await store.readJSON(p, d), etag: '' }; }, async writeJSONIf(p, d) { return store.writeJSON(p, d); } }, store));
const GONE = 'https://web.push.apple.com/gone', LIVE = 'https://web.push.apple.com/live', FCM = 'https://fcm.googleapis.com/fcm/send/x', FLAKY = 'https://web.push.apple.com/flaky';
const calls = [];
let flaky = 0;
fake('web-push', {
  generateVAPIDKeys: () => ({ publicKey: 'pub', privateKey: 'priv' }),
  async sendNotification(sub, payload, opts) {
    calls.push({ endpoint: sub.endpoint, payload: JSON.parse(payload), opts });
    if (sub.endpoint === GONE) { const e = new Error('Received unexpected response code'); e.statusCode = 410; e.body = 'Unregistered'; throw e; }
    if (sub.endpoint === FLAKY && flaky-- > 0) { const e = new Error('Received unexpected response code'); e.statusCode = 503; throw e; }
    return { statusCode: 201 };
  },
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

  // every device gets its own receipt and a lead lives 6 hours at the push service, urgent (3.12)
  calls.length = 0;
  await P.sendPush(store, ['owner', 'mgr'], { title: 'LEAD TM 🔥', body: 'x', tag: 'lead-abcd' });
  ok(calls.length === 3 && calls.every((c) => /^[0-9a-f]{16}$/.test(c.payload.r)) && new Set(calls.map((c) => c.payload.r)).size === 3, 'each device its own receipt in the payload');
  ok(calls.every((c) => c.opts.urgency === 'high' && c.opts.TTL === 6 * 3600), 'a lead: urgency high, TTL 6 hours');
  calls.length = 0;
  await P.sendPush(store, ['owner'], { title: 'x', tag: 'report-1' });
  ok(calls.every((c) => c.opts.TTL === 3600), 'anything else: TTL one hour');
  // the receipt: the device showed it (api/push-seen.js); an unknown print is ignored
  const r = P.receipt(LIVE);
  ok(await P.seen(store, r, 'lead-abcd') === true && await P.seen(store, 'ffffffffffffffff', 'x') === false, 'a receipt of ours is kept, an unknown one ignored');
  const ds = await P.deviceState(store, 'owner', LIVE);
  ok(ds.known && !!ds.lastShown, 'the device sees its own last notification shown (' + ds.lastShown + ')');
  // a passing error (503) is asked once more
  await P.subscribe(store, 'owner', sub(FLAKY), 'iPhone · Safari');
  flaky = 1; calls.length = 0;
  const n2 = await P.sendPush(store, ['owner'], { title: 'x', tag: 'lead-flaky', only: FLAKY });
  ok(n2 === 1 && calls.length === 2, 'a 503 is tried again once and passes (only: one device)');
  // the same app on the same phone with a new subscription replaces its old one (an orphan took the pushes, 3.12)
  await P.subscribe(store, 'admin', sub('https://web.push.apple.com/old-app'), 'iPhone · Safari', 'install-aaaa-1111');
  await P.subscribe(store, 'owner', sub('https://web.push.apple.com/new-app'), 'iPhone · Safari', 'install-aaaa-1111');
  const subsNow = mem.get(P.SUBS_KEY) || [];
  ok(!subsNow.some((x) => x.endpoint.endsWith('/old-app')) && subsNow.some((x) => x.endpoint.endsWith('/new-app') && x.employeeId === 'owner'), 'a new subscription of the same app replaces the old one');
  // the service worker shows every push and answers with the receipt
  const sw = fs.readFileSync(path.join(ROOT, 'portal-sw.js'), 'utf8');
  const onPush = (sw.split("addEventListener('push'")[1] || '').split("addEventListener('notificationclick'")[0];
  ok(/event\.waitUntil\(self\.registration\.showNotification\(/.test(onPush) && /\.then\(seen\)/.test(onPush) && /push-seen/.test(onPush) && !/\breturn;/.test(onPush), 'portal-sw.js shows every push (never returns silently), then sends its receipt');
  ok(fs.existsSync(path.join(ROOT, 'api', 'push-seen.js')), 'api/push-seen.js takes the receipts');

  // the owner's WhatsApp for every lead (api/_lib/owner-alert.js): to his number(s), once per lead, only with the template approved
  mem.set('data/admin-profile.json', { phone: '0700 111 222' });
  const emps = mem.get('data/employees.json');
  emps.push({ id: 'g1', role: 'admin', name: 'George', phone: '0700 333 444' });
  mem.set('data/employees.json', emps);
  const fakeLock = new Set();
  const WFp = require.resolve(path.join(LIB, 'workflows.js'));
  require.cache[WFp].exports = quiet({ async sendOnce(k, send) { if (fakeLock.has(k)) return { dup: true }; fakeLock.add(k); return send(); }, vars: (ctx) => ({ nume: ctx.lead.name, interes: ctx.lead.interest }), async loadDoc() { return { settings: {} }; } });
  const OA = require(path.join(LIB, 'owner-alert.js'));
  const wa = [];
  const deps = { template: { state: 'APPROVED', id: 'tpl' }, wa: {}, send: async (t, city, ph) => { wa.push(ph); return { sent: true }; } };
  const lead1 = { id: 'lead-0001', name: 'Test', phone: '0722', interest: 'HIFU · Gușă', location: 'Arad', createdAt: new Date().toISOString() };
  const a1 = await OA.leadAlert(lead1, false, deps);
  const a2 = await OA.leadAlert(lead1, false, deps);
  ok(a1.sent === 2 && a2.sent === 0 && wa.length === 2, 'the owner\'s two numbers get one WhatsApp each, once per lead');
  const a3 = await OA.leadAlert({ id: 'lead-0002', name: 'T', interest: 'x' }, false, Object.assign({}, deps, { template: { state: 'PENDING' } }));
  ok(a3.sent === 0 && /aprobat/.test(((mem.get(OA.LOG) || {}).log || [])[0].why || ''), 'not approved by Meta yet: nothing on WhatsApp, said in its log');
  ok(!JSON.stringify(mem.get(OA.LOG)).match(/0700|Test/), 'its log keeps no name and no phone');

  // the forms' verdict (api/_lib/lead-audit.js): what a lead of each running form gets
  const A = require(path.join(LIB, 'lead-audit.js'));
  const offers = [{ id: 'hg', key: 'hifu-gusa', title: 'HIFU · Gușă' }, { id: 'ep', key: 'epilare', title: 'Epilare laser Full Body' }];
  const cfg = { numbers: { 'Timișoara': { wabaId: 'W1' }, Arad: { wabaId: 'W2' } } };
  const tpls = [{ label: 'Lead nou HIFU', leadOffers: ['hifu-gusa'], meta: { W1: { status: 'APPROVED' }, W2: { status: 'APPROVED' } } }, { label: 'Lead nou laser', leadOffers: ['epilare'], meta: { W1: { status: 'PENDING' } } }];
  ok(!A.verdict({ name: 'HIFU Gușă 190 · Arad', offerId: 'hg', location: 'Arad' }, offers, tpls, cfg).problems.length, 'a gușă form: its offer, its message approved for Arad');
  ok(/aprobat/.test(A.verdict({ name: 'Epilare laser · TM', offerId: 'ep', location: 'Timișoara' }, offers, tpls, cfg).problems.join()), 'a form whose message waits for Meta is a problem');
  ok(/nelegat/.test(A.verdict({ name: 'Ceva', location: 'Arad' }, offers, tpls, cfg).problems.join()), 'a form tied to no offer is a problem');
  const b2b = A.verdict({ name: 'Elysion Pro U · vânzare · saloane', kind: 'b2b' }, offers, tpls, cfg);
  ok(/aparat/.test(b2b.route) && !b2b.problems.length && !b2b.offer, 'the machine\'s sale form: the owner\'s, no clinic message');

  console.log(bad ? bad + ' FAIL' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
