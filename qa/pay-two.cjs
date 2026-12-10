// The pay step with two ways (George, 4.12 ~13:10; api/_lib/pay-two.js): „Plătesc online acum →” with the facial massage gift,
// and „Rezerv acum, plătesc la clinică”, both at the offer price. PREVIEW FIRST: on the /v2/ pages only until LIVE is true, so a
// live page keeps the usual price at the clinic and no gift for paying online. In memory, no network, the clock by hand.
//   node qa/pay-two.cjs      Exits 1 on a failure.
const path = require('path'), fs = require('fs'), Module = require('module');
const LIB = path.join(__dirname, '..', 'api', '_lib');
const fake = (file, exports) => { const p = require.resolve(file); require.cache[p] = new Module(p); Object.assign(require.cache[p], { filename: p, loaded: true, exports }); };
const lib = (name) => path.join(LIB, name);
const quiet = (o) => new Proxy(o, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : async () => ({})) });
process.env.PORTAL_SECRET = process.env.PORTAL_SECRET || 'test-secret';

const mem = new Map();
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
fake(lib('store.js'), {
  async readJSON(p, d) { return mem.has(p) ? clone(mem.get(p)) : d; },
  async writeJSON(p, d) { if (d === null) mem.delete(p); else mem.set(p, clone(d)); return { ok: true }; },
  async readJSONTagged(p, d) { return { data: mem.has(p) ? clone(mem.get(p)) : d, etag: '' }; },
  async writeJSONIf(p, d) { mem.set(p, clone(d)); return { ok: true }; },
  async readRev() { return ''; }, async writeBinary() {}, async readBinary() { return null; }, async removeBinary() {},
  async createOnce(p, v) { if (mem.has(p)) return false; mem.set(p, v); return true; }, async writeLog() {}, merge3: (a, b) => b,
});
globalThis.fetch = async () => { throw new Error('no network in this test'); };
fake(lib('whatsapp.js'), { loadConfig: async () => ({ numbers: {} }), readyNumbers: () => [], sendWhatsApp: async () => ({ sent: true }), sendMedia: async () => ({ sent: true }), uploadMedia: async () => ({ id: 'm' }) });
fake(lib('push.js'), quiet({}));
fake(lib('meta-capi.js'), quiet({ soon: async () => {}, laterEvent: async () => {} }));
fake(lib('mypos.js'), quiet({ loadConn: async () => ({ devices: [] }), connected: () => true, listTransactions: async () => [], listEvents: async () => [] }));
fake(lib('mypos-requests.js'), quiet({ active: async () => ({ live: true }), findByOrder: async () => [], status: async () => ({ status: 'Seen' }) }));
fake(lib('mypos-ipc.js'), quiet({ load: async () => ({}), ready: () => false, paymentStatus: async () => null }));
const rung = [];
fake(lib('notify.js'), quiet({ adminIds: async () => ['owner'], deskIds: async () => ['desk'], notifyMany: async (s, ids, n) => { rung.push(n); return { ok: true }; } }));
fake(lib('booking.js'), { CITIES: ['Timișoara', 'Arad'], settings: async () => ({ on: true }), freeOn: () => ['12:00', '13:00', '14:00', '15:00'], sourceOf: () => ({ from: 'Test' }), sourceAgain: () => null });
const placed = [];
const handler = async () => {};
handler.place = async (o) => { placed.push(o); const e = { id: 'appt-' + placed.length, date: o.date, time: o.time, clientPhone: o.phone, status: 'programata', note: '', createdAt: new Date().toISOString() }; mem.set('data/appointments.json', (mem.get('data/appointments.json') || []).concat(e)); return { entry: e }; };
fake(path.join(__dirname, '..', 'api', 'booking.js'), handler);

const RealDate = Date;
let NOW = RealDate.parse('2026-12-04T11:00:00Z'); // 13:00 in Romania, Friday 4.12 (the offer runs until Sunday 6.12 23:59)
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC;
globalThis.Date = FakeDate;
const setNow = (iso) => { NOW = RealDate.parse(iso); };

let ok = 0; const fails = [];
const check = (name, cond, more) => { if (cond) { ok++; console.log('ok   ' + name); } else { fails.push(name); console.log('FAIL ' + name + (more ? ' → ' + JSON.stringify(more).slice(0, 600) : '')); } };

const T = require(lib('pay-two.js'));
const P = require(lib('pay.js'));
const H = require(lib('booking-holds.js'));
const W = require(lib('pay-winback.js'));
const order = (id, o) => {
  const x = Object.assign({ id, key: 'k-' + id, kind: 'shop', status: 'open', provider: 'requests', city: 'Arad', title: 'Comandă online: HIFU Gușă', name: 'Proba Test', phone: '0700000601', amount: 95, full: 190, createdAt: new Date(NOW).toISOString(), request: { code: 'RQ-' + id, at: new Date(NOW).toISOString() } }, o);
  mem.set('data/pay/' + id + '.json', x);
  if (x.status === 'open') mem.set('data/pay-open.json', (mem.get('data/pay-open.json') || []).concat({ id, at: x.createdAt }));
  return x;
};
const get = (id) => mem.get('data/pay/' + id + '.json');
const hold = (over) => H.add(Object.assign({ key: 'hk', city: 'Arad', svc: { id: 'custom', title: 'Prima ședință · comandă online: HIFU Gușă', price: 95, old: 190, minutes: 45, cat: 'faciale', treatment: 'hifu' },
  cart: { items: [{ id: 'hifu', zone: 'Gușă', qty: 1 }], visit: 'first' }, order: ['HIFU Gușă'], date: '2026-12-05', time: '12:00', endTime: '12:45', contact: { name: 'Ana Proba', phone: '0700000601' }, page: '/oferte' }, over || {}));

(async () => {
  // ---- the switch: off for the live pages, on for the /v2/ preview
  // live for everyone since George's „da” (4.12 ~18:05); the checks below run first with it off (the preview's way), then on
  check('switch: LIVE is on (George, 4.12)', T.LIVE === true && T.onFor('/oferte') && T.onFor('/tratament-hifu'));
  // the gifts for paying online are off since 9.12 (George: „extra 10% reducere… fără tratamente cadou”): no gift on its own
  check('gifts off (9.12): no gift for paying online', T.GIFT_ON === false && (await T.giftOn({ kind: 'shop', status: 'paid', ref: 'x', phone: '0700000999', createdAt: new Date(NOW).toISOString() })) === null);
  // the gifts' code is kept: the checks below run it switched on
  T._test.setGift(true);
  T._test.setLive(false);
  check('switch off: only on the /v2/ preview pages', T.LIVE === false && T.onFor('/v2/oferte') && T.onFor('/v2/tratament-hifu') && !T.onFor('/oferte') && !T.onFor('/') && !T.onFor('') && !T.onFor('/v2x'));
  const PJ = fs.readFileSync(lib('pay.js'), 'utf8');
  check('switch: /api/pay?status=1 says two only when LIVE', /require\('\.\/pay-two'\)\.LIVE \? \{ two: true \} : \{\}/.test(PJ));

  // ---- the clinic's price: a live page keeps the usual price
  let n = 0;
  const live = await hold({ time: '12:00' });
  const oL = order('C360-twolive' + (++n), { ref: live.id });
  const dL = await P.toClinic(oL.id, oL.key, { dry: true });
  check('live page: at the clinic the usual price, no offer flag', dL.ok && dL.amount === 190 && !dL.offer, dL);
  const bL = await P.toClinic(oL.id, oL.key, { chosen: true });
  check('live page: booked at the usual price, the note\'s old words', bL.ok && placed.length === 1 && placed[0].svc.price === 190 && placed[0].clinic.full === 190 && !placed[0].clinic.offer, placed[0] && placed[0].clinic);

  // ---- the preview: the offer price at the clinic, chosen there
  const pv = await hold({ time: '13:00', page: '/v2/oferte' });
  const oP = order('C360-twoprev' + (++n), { ref: pv.id });
  const dP = await P.toClinic(oP.id, oP.key, { dry: true, why: 'time' });
  check('preview: at the clinic the offer price (the order\'s), said with the list price', dP.ok && dP.dry && dP.amount === 95 && dP.offer === true && dP.full === 190 && placed.length === 1, dP);
  const bP = await P.toClinic(oP.id, oP.key, { chosen: true });
  const pl = placed[1] || {};
  check('preview: booked unpaid, to pay at the clinic, at the offer price', bP.ok && bP.booked && bP.amount === 95 && bP.offer && pl.pay === 'clinic' && pl.svc.price === 95 && !pl.payAmount && !pl.paid, { bP, pl: pl.svc });
  check('preview: the booking knows it is the offer price, chosen on the site', pl.clinic && pl.clinic.offer === true && pl.clinic.chosen === true && pl.clinic.full === 95, pl.clinic);
  check('preview: the order ends „clinic” (Admin: a booking, not an unfinished payment)', get(oP.id).failWhy === 'clinic' && get(oP.id).status === 'expired' && get(oP.id).clinicAppt === 'appt-2');
  const PO = require(lib('pay-orders.js'));
  check('admin: its state is the clinic\'s', PO.stateOf(get(oP.id), false) === 'clinic' && PO.STATE.clinic === 'Rezervată, plătește la clinică');
  // after the „Nu merge plata?” pop-up (not chosen): the same price, the note says why
  const pv2 = await hold({ time: '14:00', page: '/v2/tratament-hifu' });
  const oP2 = order('C360-twoprev' + (++n), { ref: pv2.id });
  await P.toClinic(oP2.id, oP2.key);
  check('preview: from the pop-up, the offer price too, not „chosen”', placed[2] && placed[2].svc.price === 95 && placed[2].clinic.offer && !placed[2].clinic.chosen, placed[2] && placed[2].clinic);
  // the offer over (Monday 7.12): the usual price again, even on the preview
  setNow('2026-12-06T23:00:00Z');
  const pv3 = await hold({ date: '2026-12-08', time: '12:00', page: '/v2/oferte' });
  const oP3 = order('C360-twoprev' + (++n), { ref: pv3.id });
  const dP3 = await P.toClinic(oP3.id, oP3.key, { dry: true });
  check('preview: after the offer ended, the usual price at the clinic', dP3.ok && dP3.amount === 190 && !dP3.offer, dP3);
  setNow('2026-12-04T11:00:00Z');
  // the deposit's hold (off since 26.11): never the offer's way
  check('clinicPrice: never on a deposit\'s hold', T.clinicPrice({ amount: 95 }, { page: '/v2/oferte', deposit: 49 }) === null && T.clinicPrice({ amount: 95 }, { page: '/v2/oferte' }) === 95);

  // ---- the booking's note at the desk
  const BJ = fs.readFileSync(path.join(__dirname, '..', 'api', 'booking.js'), 'utf8');
  check('desk: the note says the offer price is kept at the clinic', /prețul ofertei de pe site, păstrat/.test(BJ) && /a ales pe site plata la clinică/.test(BJ));

  // ---- the gift for paying online: a paid cart of the preview, while the offer runs
  const paid = async (id, h, o) => {
    await H.patch(h.id, (x) => { x.bookingId = 'appt-g-' + id; });
    mem.set('data/appointments.json', (mem.get('data/appointments.json') || []).concat({ id: 'appt-g-' + id, date: h.date, time: h.time, note: 'Comandă online plătită: HIFU Gușă', status: 'programata' }));
    return order(id, Object.assign({ ref: h.id, status: 'paid', paidAt: new Date(NOW).toISOString() }, o || {}));
  };
  const appt = (id) => (mem.get('data/appointments.json') || []).find((a) => a.id === 'appt-g-' + id) || {};
  const g1h = await hold({ time: '15:00', page: '/v2/oferte' });
  const g1 = await paid('C360-twogift1', g1h, { phone: '0700000611' });
  rung.length = 0;
  const r1 = await W.onPaid(g1.id);
  check('gift: a preview cart paid online gets the facial massage', r1 && r1.gift && r1.online && get(g1.id).gift && get(g1.id).gift.name === 'Masaj facial clasic' && /^online-2026-12-04$/.test(get(g1.id).gift.why), { r1, g: get(g1.id).gift });
  check('gift: written in her booking\'s note', /CADOU: Masaj facial clasic \(plata online pe site, valoare 160 lei, 04\.12\)/.test(appt(g1.id).note), appt(g1.id).note);
  check('gift: the desk hears „🎁 CADOU MASAJ FACIAL”', rung.length === 1 && /^🎁 CADOU MASAJ FACIAL/.test(rung[0].title) && /online, pe site/.test(rung[0].text), rung);
  check('gift: counted with the others, marked online', (await W.load()).gifts.some((x) => x.id === g1.id && x.by === 'online'));
  rung.length = 0;
  check('gift: never twice', (await W.onPaid(g1.id)) === null && rung.length === 0 && (await W.load()).gifts.filter((x) => x.id === g1.id).length === 1);
  // a live page's cart: no gift (inert until LIVE)
  const g2h = await hold({ time: '15:00', date: '2026-12-07', page: '/oferte' });
  const g2 = await paid('C360-twogift2', g2h, { phone: '0700000612' });
  check('gift: a live page\'s cart paid online gets nothing (until LIVE)', (await W.onPaid(g2.id)) === null && !get(g2.id).gift);
  // the test number, a treatment's own order, an order made after the offer: nothing
  const g3h = await hold({ time: '16:00', page: '/v2/oferte' });
  const g3 = await paid('C360-twogift3', g3h, { phone: '0700000000' });
  check('gift: never on the test number', (await W.onPaid(g3.id)) === null && !get(g3.id).gift);
  const g4h = await hold({ time: '16:00', date: '2026-12-07', page: '/v2/oferte' });
  const g4 = await paid('C360-twogift4', g4h, { phone: '0700000614', kind: 'treatment' });
  check('gift: only the cart\'s orders (shop)', (await W.onPaid(g4.id)) === null && !get(g4.id).gift);
  setNow('2026-12-07T09:00:00Z');
  const g5h = await hold({ time: '17:00', date: '2026-12-08', page: '/v2/oferte' });
  const g5 = await paid('C360-twogift5', g5h, { phone: '0700000615' });
  check('gift: not after the offer ended', (await W.onPaid(g5.id)) === null && !get(g5.id).gift);
  setNow('2026-12-04T11:00:00Z');
  // the recovery message's gift and the online one: one massage (the message's reason)
  const g6h = await hold({ time: '17:00', page: '/v2/oferte' });
  const g6 = await paid('C360-twogift6', g6h, { phone: '0700000616' });
  const doc = await W.load(); doc.sent.push({ p9: '700000616', id: g6.id, at: new Date(NOW - 3600e3).toISOString(), by: 'rapid' }); mem.set(W.KEY, doc);
  rung.length = 0;
  const r6 = await W.onPaid(g6.id);
  check('gift: with the recovery message too, one massage, the message\'s', r6 && r6.gift && !r6.online && /^winback-/.test(get(g6.id).gift.why) && rung.length === 1 && (await W.onPaid(g6.id)) === null, { r6, g: get(g6.id).gift });
  // her saved checkout (the recovery message's page): the massage „Gratuit” on a preview cart not paid yet
  const g7h = await hold({ time: '18:00', page: '/v2/oferte' });
  const g7 = order('C360-twogift7', { ref: g7h.id, phone: '0700000617' });
  const c7 = await W.checkoutOf(g7);
  check('her saved checkout: the massage shown on a preview cart, its own words', c7.giftOn === true && c7.giftBy === 'online' && /Masaj facial clasic: cadou la plata online/.test(W.pageHtml(c7, 'w', 'Ana')) && /Gratuit/.test(W.pageHtml(c7, 'w', 'Ana')), c7);
  const g8h = await hold({ time: '18:00', date: '2026-12-07', page: '/oferte' });
  const c8 = await W.checkoutOf(order('C360-twogift8', { ref: g8h.id, phone: '0700000618' }));
  check('her saved checkout: nothing on a live page\'s cart (until LIVE)', c8.giftOn === false, c8);

  // ---- the gift by the cart's sum (George 4.12): the massage, „BioLifting, o zonă” from 300 lei, Tratament intensiv antirid from
  // 900 lei; its value the site's own list price; one gift, the higher one
  const gf = (n) => T.giftFor(n, 'Arad');
  check('tiers: under 300 the massage (160), 300+ BioLifting one zone (170), 900+ the anti-wrinkle treatment (370), list prices', gf(190).id === 'masaj-facial' && gf(190).full === 160 && gf(299.99).id === 'masaj-facial' && gf(300).id === 'biolifting' && gf(300).name === 'BioLifting, o zonă' && gf(397).full === 170 && gf(899).id === 'biolifting' && gf(900).id === 'antirid' && gf(1020).name === 'Tratament intensiv antirid' && gf(1020).full === 370, [gf(190), gf(397), gf(1020)]);
  const tier = async (id, price, time, phone) => { const h = await hold({ time, date: '2026-12-09', page: '/v2/oferte', svc: { id: 'custom', title: 'Prima ședință · comandă online: X', price, old: price * 2, minutes: 45, cat: 'faciale', treatment: 'hifu' } }); return paid(id, h, { phone, amount: price, full: price * 2 }); };
  const t1 = await tier('C360-twotier1', 397, '10:00', '0700000621');
  rung.length = 0;
  const rt1 = await W.onPaid(t1.id);
  check('tiers: a 397 lei cart gets „BioLifting, o zonă”, valued 170, on the order, the note and at the desk', rt1 && rt1.online && get(t1.id).gift.name === 'BioLifting, o zonă' && get(t1.id).gift.id === 'biolifting' && get(t1.id).gift.full === 170 &&
    /CADOU: BioLifting, o zonă \(plata online pe site, valoare 170 lei, 04\.12\)/.test(appt(t1.id).note) && rung.length === 1 && /^🎁 CADOU BIOLIFTING, O ZONĂ/.test(rung[0].title) && /BioLifting, o zonă, valoare 170 lei/.test(rung[0].text), { g: get(t1.id).gift, note: appt(t1.id).note, r: rung[0] });
  const t2 = await tier('C360-twotier2', 1020, '11:00', '0700000622');
  await W.onPaid(t2.id);
  check('tiers: a 1.020 lei cart gets the anti-wrinkle treatment, valued 370', get(t2.id).gift.name === 'Tratament intensiv antirid (1 ședință, 60 min)' && get(t2.id).gift.full === 370 && /CADOU: Tratament intensiv antirid \(1 ședință, 60 min\) \(plata online pe site, valoare 370 lei/.test(appt(t2.id).note), { g: get(t2.id).gift, n: appt(t2.id).note });
  // the recovery message's massage and a 397 lei cart: one gift, the higher (BioLifting)
  const t3 = await tier('C360-twotier3', 397, '12:00', '0700000623');
  const d3 = await W.load(); d3.sent.push({ p9: '700000623', id: t3.id, at: new Date(NOW - 3600e3).toISOString(), by: 'rapid' }); mem.set(W.KEY, d3);
  await W.onPaid(t3.id);
  check('tiers: with the recovery message\'s massage too, only the higher gift', get(t3.id).gift.name === 'BioLifting, o zonă' && /^online-/.test(get(t3.id).gift.why) && (await W.onPaid(t3.id)) === null && (await W.load()).gifts.filter((x) => x.id === t3.id).length === 1, get(t3.id).gift);
  const tA = await tier('C360-twotier4', 1020, '13:00', '0700000624');
  const D2 = await PO.detail(tA.id).catch(() => null);
  await W.onPaid(tA.id);
  const D3 = await PO.detail(tA.id);
  check('tiers: the admin order shows the gift „Gratuit” with its value', D3.lines.some((l) => l.gift && l.price === 0 && l.full === 370 && /Tratament intensiv antirid/.test(l.name)), D3.lines);
  // her saved checkout before paying: the gift of her sum
  const t5h = await hold({ time: '14:00', date: '2026-12-09', page: '/v2/oferte', svc: { id: 'custom', title: 'X', price: 397, old: 794, minutes: 45 } });
  const c5 = await W.checkoutOf(order('C360-twotier5', { ref: t5h.id, phone: '0700000625', amount: 397 }));
  check('tiers: her saved checkout shows „BioLifting, o zonă” Gratuit, valued 170', c5.giftOn && c5.giftBy === 'online' && c5.gift.name === 'BioLifting, o zonă' && c5.gift.full === 170 && /BioLifting, o zonă/.test(W.pageHtml(c5, 'w', 'Ana')), c5.gift);
  // the page: the same steps as the server, the badge, the nudge
  const SJ0 = fs.readFileSync(path.join(__dirname, '..', 'v2', 'shop.js'), 'utf8');
  check('page (9.12): the gold tag says the extra -10% and its price, the cart\'s line the same, no gift', /var EXTRA = 10;/.test(SJ0) && /'EXTRA -' \+ EXTRA \+ '% ONLINE · ÎNCĂ ' \+ lei\(a - lessX\(a\)\) \+ ' ÎN MINUS'/.test(SJ0) && /prices: xOn \? \{ clinic: t\.amount, full: t\.full \} : null/.test(SJ0) && /La plata online: încă -' \+ EXTRA \+ '%, plătești '/.test(SJ0) && /payGift: xOn \? xBadge\(t\.amount\) : ''/.test(SJ0) && /gift: null \}/.test(SJ0) && T.EXTRA === 10 && /linear-gradient\(120deg,#d9a441,#f3d27a 50%,#b8862b\)/.test(fs.readFileSync(path.join(__dirname, '..', 'c360-pay.js'), 'utf8')));

  // ---- Admin → Site: the bookings at the clinic apart, the gifts online counted
  mem.set(P.INDEX, [oL, oP, oP2, g1].map((o) => ({ id: o.id, at: o.createdAt, kind: o.kind })));
  const L = await PO.list({ days: 3 });
  check('admin: the clinic bookings counted with their sum, never as unfinished', L.totals.clinic === 3 && L.totals.clinicLei === 190 + 95 + 95 && L.rows.filter((r) => r.state === 'clinic').every((r) => r.stateLabel === 'Rezervată, plătește la clinică') && L.totals.lost === 0, L.totals);
  check('admin: the online gift counted', L.totals.giftsOnline === 1 && L.rows.find((r) => r.id === g1.id).giftBy === 'online', L.totals);
  const D = await PO.detail(g1.id);
  check('admin: the order shows the massage „Gratuit” (a line of its own)', D.lines.some((l) => l.gift && l.price === 0 && /Masaj facial clasic/.test(l.name)) && D.steps.some((s) => /Cadou: Masaj facial clasic \(plata online\)/.test(s.t)), D.lines);
  const PS = fs.readFileSync(path.join(__dirname, '..', 'portal-site-orders.js'), 'utf8');
  check('admin: a tile and a filter for the clinic bookings', /'Rezervate la clinică'/.test(PS) && /\['clinic', 'La clinică'\]/.test(PS) && /l\.gift \? 'Gratuit'/.test(PS));

  // ---- the page (v2/shop.js, c360-pay.js): the two ways only where TWO is on
  const SJ = fs.readFileSync(path.join(__dirname, '..', 'v2', 'shop.js'), 'utf8'), CP = fs.readFileSync(path.join(__dirname, '..', 'c360-pay.js'), 'utf8');
  check('page: the two ways on the preview, or by the server\'s word with the catalog', /var TWO0 = BASE === '\/v2\/';/.test(SJ) && /TWO0 \|\| !!\(D && D\.terms && D\.terms\.two\)/.test(SJ) && /require\('\.\/pay-two'\)\.LIVE \? \{ two: true \} : \{\}/.test(fs.readFileSync(lib('shop.js'), 'utf8')));
  check('page: the online button, its gift, the clinic\'s way', /payText: two \? \(xOn \? 'Plătesc online ' \+ lei\(xAmt\) \+ ' →' : 'Plătesc online acum →'\)/.test(SJ) && /payGift: xOn \? xBadge\(t\.amount\) : ''/.test(SJ) && /text: 'Rezerv acum, plătesc la clinică'/.test(SJ) && /action: 'clinic', orderId: c\.orderId, key: c\.key, chosen: true/.test(SJ));
  check('page: not with the deposit or the card paid together', /var two = twoOn\(\) && !dep && !mix;/.test(SJ));
  check('c360-pay: the gift and the second way only when given', /o\.payGift \?/.test(CP) && /o\.alt && o\.alt\.text \?/.test(CP) && /data-cp-alt/.test(CP));
  check('page: no long dash in the new words', ![SJ, CP, fs.readFileSync(lib('pay-two.js'), 'utf8')].some((x) => /[–—]/.test(x)));

  // ---- LIVE on (4.12): a live page's cart has the offer price at the clinic and the gift for paying online
  T._test.setLive(true);
  const lv = await hold({ time: '15:00', date: '2026-12-10', page: '/tratament-hifu' });
  const oV = order('C360-twolive' + (++n), { ref: lv.id });
  const dV = await P.toClinic(oV.id, oV.key, { dry: true });
  check('LIVE: a live page\'s clinic reservation at the offer price', dV.ok && dV.amount === 95 && dV.offer === true, dV);
  const gvh = await hold({ time: '16:00', date: '2026-12-10', page: '/oferte' });
  const gv = await paid('C360-twolivegift', gvh, { phone: '0700000631' });
  const rv = await W.onPaid(gv.id);
  check('LIVE: a live page\'s cart paid online gets its gift', rv && rv.online && get(gv.id).gift && get(gv.id).gift.name === 'Masaj facial clasic', get(gv.id).gift);
  check('LIVE: the catalog and the payment status say two', /require\('\.\/pay-two'\)\.LIVE \? \{ two: true \} : \{\}/.test(fs.readFileSync(lib('shop.js'), 'utf8')));

  // ---- 9.12 (George: „la plata online primești extra 10% reducere din prețul deja redus, fără tratamente cadou”)
  T._test.setGift(false);
  check('extra: -10% online while the offer runs, whole lei', T.lessExtra(190) === 171 && T.lessExtra(397) === 357 && T.lessExtra(95) === 86);
  check('extra: only on the two ways\' hold, never on a deposit', T.extraOn({ page: '/oferte' }) === true && T.extraOn({ page: '/oferte', deposit: 49 }) === false);
  check('extra: the clinic keeps the offer price (the order\'s clinic sum)', T.clinicPrice({ amount: 171, clinic: 190 }, { page: '/oferte' }) === 190 && T.clinicPrice({ amount: 95 }, { page: '/oferte' }) === 95);
  const SH = fs.readFileSync(lib('shop.js'), 'utf8'), PY = fs.readFileSync(lib('pay.js'), 'utf8');
  check('extra: the quote pays the offer less 10% and keeps the clinic sum, the order stores it', /if \(!card && q\.bf && PT\.extraOn\(h\)\)/.test(SH) && /amount: amt, full: q\.full, clinic: q\.amount/.test(SH) && /\.\.\.\(q\.clinic > 0 \? \{ clinic: r2\(q\.clinic\) \} : \{\}\)/.test(PY));
  const ex = await hold({ time: '14:00', date: '2026-12-11', page: '/oferte' });
  const oX = order('C360-twoextra', { ref: ex.id, amount: 86, clinic: 95 });
  const dX = await P.toClinic(oX.id, oX.key, { dry: true });
  check('extra: her order paid online at 86, at the clinic the offer price 95', dX.ok && dX.amount === 95 && dX.offer === true, dX);
  const gx = await paid('C360-twoextrapaid', await hold({ time: '18:00', date: '2026-12-10', page: '/oferte' }), { phone: '0700000641' });
  check('extra: paid online, no gift', (await W.onPaid(gx.id)) === null && !get(gx.id).gift);

  console.log('\n' + ok + ' ok, ' + fails.length + ' failed' + (fails.length ? ': ' + fails.join('; ') : ''));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
