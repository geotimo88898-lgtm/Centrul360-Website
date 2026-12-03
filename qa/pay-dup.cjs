// The same cart paid twice, and the day's booking (2.12, George: „dacă sunt buguri rezolvă-le”): api/_lib/pay.js bookedBefore,
// asked by contact() and link(). An in-memory store, no network.   node qa/pay-dup.cjs   Exits 1 on a failure.
const path = require('path'), Module = require('module');
const LIB = path.join(__dirname, '..', 'api', '_lib');
const fake = (name, exports) => { const p = require.resolve(path.join(LIB, name)); require.cache[p] = new Module(p); Object.assign(require.cache[p], { filename: p, loaded: true, exports }); };
const quiet = (o) => new Proxy(o, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : async () => ({})) });
const mem = new Map();
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
fake('store.js', {
  async readJSON(p, d) { return mem.has(p) ? clone(mem.get(p)) : d; },
  async writeJSON(p, d) { mem.set(p, clone(d)); return { ok: true }; },
  async readJSONTagged(p, d) { return { data: mem.has(p) ? clone(mem.get(p)) : d, etag: '' }; },
  async writeJSONIf(p, d) { mem.set(p, clone(d)); return { ok: true }; },
  async readRev() { return ''; }, async writeBinary() {}, async readBinary() { return null; }, async removeBinary() {},
  async createOnce(p, v) { if (mem.has(p)) return false; mem.set(p, v); return true; }, async writeLog() {}, merge3: (a, b) => b,
});
globalThis.fetch = async () => { throw new Error('no network in this test'); };
const HOLDS = {};
fake('booking-holds.js', quiet({ get: async (id) => HOLDS[id] || null, patch: async () => ({}) }));
fake('push.js', quiet({}));
fake('meta-capi.js', quiet({}));
const P = require(path.join(LIB, 'pay.js'));
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const now = Date.now(), iso = (ms) => new Date(ms).toISOString();
HOLDS.h2 = { id: 'h2', date: '2026-12-09', time: '12:00', svc: { title: 'EMS Coapse + EMS Abdomen' } };
const order = { kind: 'shop', ref: 'h2' };
(async () => {
  mem.set('data/appointments.json', []);
  ok(!(await P.bookedBefore(order, '0722000111')).error, 'nothing before: the payment opens');
  // the first cart, paid an hour ago, on another day
  mem.set('data/appointments.json', [{ id: 'a1', clientPhone: '+40722000111', date: '2026-12-07', time: '10:00', status: 'programata', holdId: 'h1', treatment: 'EMS Coapse + EMS Abdomen', paidOnline: { orderId: 'C360-x1' }, createdAt: iso(now - 3600e3) }]);
  let r = await P.bookedBefore(order, '0722000111');
  ok(r.error === 'paid_before', 'the same cart paid an hour ago on another hold: paid_before (' + r.error + ')');
  ok(!(await P.bookedBefore(order, '0733000222')).error, 'another phone: opens');
  ok(!(await P.bookedBefore(Object.assign({}, order, { kind: 'card' }), '0722000111')), 'a card order: not asked here');
  // another treatment: opens
  HOLDS.h3 = { id: 'h3', date: '2026-12-09', time: '12:00', svc: { title: 'HIFU Gușă' } };
  ok(!(await P.bookedBefore({ kind: 'shop', ref: 'h3' }, '0722000111')).error, 'another treatment: opens');
  // paid more than a day ago: opens (a second series, on purpose)
  mem.set('data/appointments.json', [{ id: 'a1', clientPhone: '0722000111', date: '2026-12-07', time: '10:00', status: 'programata', holdId: 'h1', treatment: 'EMS Coapse + EMS Abdomen', paidOnline: { orderId: 'C360-x1' }, createdAt: iso(now - 30 * 3600e3) }]);
  ok(!(await P.bookedBefore(order, '0722000111')).error, 'paid 30 hours ago: opens');
  // not paid online (booked at the clinic): opens
  mem.set('data/appointments.json', [{ id: 'a1', clientPhone: '0722000111', date: '2026-12-07', time: '10:00', status: 'programata', treatment: 'EMS Coapse + EMS Abdomen', createdAt: iso(now - 3600e3) }]);
  ok(!(await P.bookedBefore(order, '0722000111')).error, 'the same treatment, not paid online: opens');
  // cancelled: opens
  mem.set('data/appointments.json', [{ id: 'a1', clientPhone: '0722000111', date: '2026-12-07', status: 'anulata', holdId: 'h1', treatment: 'EMS Coapse + EMS Abdomen', paidOnline: { orderId: 'C360-x1' }, createdAt: iso(now - 3600e3) }]);
  ok(!(await P.bookedBefore(order, '0722000111')).error, 'the paid one cancelled: opens');
  // the same day: has_booking (the form's rule)
  mem.set('data/appointments.json', [{ id: 'a9', clientPhone: '0722000111', date: '2026-12-09', time: '09:00', status: 'programata', treatment: 'Altceva', createdAt: iso(now - 9 * 86400e3) }]);
  r = await P.bookedBefore(order, '0722000111');
  ok(!r.error, 'another treatment that day: opens (3.12: a sale, the desk fits it in)');
  mem.set('data/appointments.json', [{ id: 'a9', clientPhone: '0722000111', date: '2026-12-09', time: '09:00', status: 'programata', treatment: 'EMS Coapse + EMS Abdomen', createdAt: iso(now - 9 * 86400e3) }]);
  r = await P.bookedBefore(order, '0722000111');
  ok(r.error === 'has_booking' && r.at && r.at.date === '2026-12-09', 'the same treatment that day: has_booking');
  // her own hold's booking (a sum paid in parts books at its first part): never counts
  mem.set('data/appointments.json', [{ id: 'a2', clientPhone: '0722000111', date: '2026-12-09', time: '12:00', status: 'programata', holdId: 'h2', treatment: 'EMS Coapse + EMS Abdomen', paidOnline: { orderId: 'C360-x2' }, createdAt: iso(now - 600e3) }]);
  ok(!(await P.bookedBefore(order, '0722000111')).error, 'her own hold\'s booking: opens (the next part)');
  HOLDS.h2.bookingId = 'a3';
  mem.set('data/appointments.json', [{ id: 'a3', clientPhone: '0722000111', date: '2026-12-09', time: '12:00', status: 'programata', treatment: 'EMS Coapse + EMS Abdomen', paidOnline: { orderId: 'C360-x2' }, createdAt: iso(now - 600e3) }]);
  ok(!(await P.bookedBefore(order, '0722000111')).error, 'her hold\'s booking by bookingId: opens');
  // the words exist where she sees them
  const fs = require('fs');
  ok(/paid_before:/.test(fs.readFileSync(path.join(__dirname, '..', 'api', 'pay-go.js'), 'utf8')), 'pay-go has the words for paid_before');
  ok(/paid_before:/.test(fs.readFileSync(path.join(__dirname, '..', 'c360-pay.js'), 'utf8')), 'the payment screen has the words for paid_before');
  console.log(bad ? bad + ' FAILED' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
