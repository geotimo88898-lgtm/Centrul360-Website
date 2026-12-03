// The package after the payment (the owner, 3.12: „da”): her page after paying one treatment offers its area's recommended
// package for the difference (api/_lib/shop.js upOffer / upQuote, api/_lib/pay.js kind 'upgrade'). In memory, no network, the
// clock by hand. Checks: the price (the difference, each area), the credit used once (also two orders paid for the same credit),
// an unpaid original refused, a foreign order refused (another order's key), 7 days, a cart that is not one treatment, and the
// booking that says „trecută la pachet”.
//   node qa/pay-upgrade.cjs      Exits 1 on a failure.
const path = require('path'), fs = require('fs'), Module = require('module');
const LIB = path.join(__dirname, '..', 'api', '_lib');
const fake = (name, exports) => { const p = require.resolve(path.join(LIB, name)); require.cache[p] = new Module(p); Object.assign(require.cache[p], { filename: p, loaded: true, exports }); };
const quiet = (o) => new Proxy(o, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : async () => ({})) });
process.env.PORTAL_SECRET = process.env.PORTAL_SECRET || 'test-secret';

const mem = new Map();
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
fake('store.js', {
  async readJSON(p, d) { return mem.has(p) ? clone(mem.get(p)) : d; },
  async writeJSON(p, d) { if (d === null) mem.delete(p); else mem.set(p, clone(d)); return { ok: true }; },
  async readJSONTagged(p, d) { return { data: mem.has(p) ? clone(mem.get(p)) : d, etag: '' }; },
  async writeJSONIf(p, d) { mem.set(p, clone(d)); return { ok: true }; },
  async readRev() { return ''; }, async writeBinary() {}, async readBinary() { return null; }, async removeBinary() {},
  async createOnce(p, v) { if (mem.has(p)) return false; mem.set(p, v); return true; }, async writeLog() {}, merge3: (a, b) => b,
});
globalThis.fetch = async () => { throw new Error('no network in this test'); };
fake('whatsapp.js', { loadConfig: async () => ({ numbers: {} }), readyNumbers: () => [], sendWhatsApp: async () => ({ sent: true }), sendMedia: async () => ({ sent: true }), uploadMedia: async () => ({ id: 'm' }) });
fake('push.js', quiet({}));
const capiEv = [];
fake('meta-capi.js', quiet({ soon: async (f) => f(), laterEvent: async (e) => { capiEv.push(e); }, fromRequest: () => null }));
fake('mypos.js', quiet({ loadConn: async () => ({ devices: [] }), connected: () => true, listTransactions: async () => [], listEvents: async () => [] }));
fake('mypos-requests.js', quiet({ active: async () => ({ live: true }), findByOrder: async () => [], status: async () => ({ status: 'Seen' }), create: async (c, x) => ({ code: 'RQ' + x.orderId, url: 'https://mypos.com/pr/' + x.orderId }) }));
fake('mypos-ipc.js', quiet({ load: async () => ({}), ready: () => false, paymentStatus: async () => null }));
const rings = [];
fake('notify.js', quiet({ adminIds: async () => ['owner'], deskIds: async () => ['desk'], ownerIds: async () => ['owner'], notifyMany: async (s, ids, n) => { rings.push(Object.assign({ to: ids.join(',') }, n)); return { ok: true }; } }));

const RealDate = Date;
let NOW = RealDate.parse('2026-12-03T10:00:00Z');
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC;
globalThis.Date = FakeDate;
const setNow = (iso) => { NOW = RealDate.parse(iso); };

let ok = 0; const fails = [];
const check = (name, cond, more) => { if (cond) { ok++; console.log('ok   ' + name); } else { fails.push(name); console.log('FAIL ' + name + (more ? ' → ' + JSON.stringify(more).slice(0, 700) : '')); } };

const S = require(path.join(LIB, 'shop.js'));
const P = require(path.join(LIB, 'pay.js'));
const H = require(path.join(LIB, 'booking-holds.js'));
const get = (id) => mem.get('data/pay/' + id + '.json');
const appts = () => mem.get('data/appointments.json') || [];
const sales = () => mem.get('data/sales.json') || [];
const ringsOf = (t) => rings.filter((r) => String(r.title).startsWith(t));

// a cart paid in the shop, the real way: the hold, its order (createOrder), myPOS's word (markPaid → the handler: the booking)
let nPhone = 100;
async function paidCart(city, items, time) {
  const q = await S.quote(city, items);
  const phone = '07001' + String(nPhone++).padStart(5, '0');
  const h = await H.add({ key: 'k' + nPhone, city, svc: { id: 'custom', title: 'Prima ședință · comandă online: ' + S.summary(q), price: q.amount, old: q.full, minutes: 30, cat: 'corporale', treatment: q.main.id },
    cart: { items: q.lines.map((l) => ({ id: l.id, zone: l.zone, qty: l.qty })), visit: 'first' }, date: '2026-12-10', time, endTime: time.replace(/:00$/, ':30') });
  await H.patch(h.id, (x) => { x.contact = { name: 'Proba Pachet', phone, consent: true }; });
  const c = await P.createOrder({ kind: 'shop', ref: h.id, input: {} });
  if (c.error) throw new Error('shop order: ' + c.error);
  await P.markPaid(c.orderId, { amount: c.amount, currency: 'RON', ref: 'MP-' + c.orderId, at: new RealDate(NOW).toISOString() }, 'notify');
  return { id: c.orderId, key: c.key, amount: c.amount, hold: h.id, q };
}

(async () => {
  // ---- one treatment paid: HIFU Gușă, 190 lei → its area's recommended package (Bărbie definită în 45 de zile, 920)
  const A = await paidCart('Timișoara', [{ id: 'hifu', zone: 'Gușă' }], '10:00');
  const oA = get(A.id);
  check('the original: a shop order of 190 lei, paid, its booking made', oA && oA.status === 'paid' && oA.handled && A.amount === 190 && appts().some((a) => a.holdId === A.hold && a.paidOnline && a.paidOnline.amount === 190), { st: oA && oA.status, h: oA && oA.result });
  const off = await S.upOffer(A.id, A.key);
  check('the offer: gușă → the recommended gușă package (tier 2, scara-gusa-2), 920 lei, credit 190 (what she paid), the difference 730, on her zone, valid 7 days',
    off.ok && off.offer.id === 'scara-gusa-2' && off.offer.pic === 'gusa-2' && off.offer.price === 920 && off.offer.credit === 190 && off.offer.diff === 730 && off.offer.zone === 'Gușă' && off.offer.name === 'Bărbie definită în 45 de zile' && /HIFU/.test(off.offer.inc) &&
    off.offer.until === new RealDate(Date.parse(oA.paidAt) + 7 * 86400e3).toISOString(), off.offer || off);
  // ---- refused: a foreign order, a wrong key, an unpaid original
  const B = await paidCart('Arad', [{ id: 'restart' }], '11:00');
  check('a foreign order: her key on another client\'s order → not_found; no key → not_found; a made-up id → not_found',
    (await S.upOffer(B.id, A.key)).error === 'not_found' && (await S.upOffer(A.id, '')).error === 'not_found' && (await S.upOffer('C360-nothere123', A.key)).error === 'not_found');
  const cF = await P.createOrder({ kind: 'upgrade', ref: B.id, input: { upKey: A.key } });
  check('a foreign order: the payment is not even made (createOrder refuses it)', cF.error === 'not_found', cF);
  const hU = await H.add({ key: 'kU', city: 'Timișoara', svc: { id: 'custom', title: 'x', price: 190, old: 290, minutes: 15, cat: 'faciale', treatment: 'hifu-o-zona-mica-faciala-1-sedinta' }, cart: { items: [{ id: 'hifu', zone: 'Gușă', qty: 1 }], visit: 'first' }, date: '2026-12-11', time: '10:00', endTime: '10:15' });
  await H.patch(hU.id, (x) => { x.contact = { name: 'Proba Neplatit', phone: '0700299999', consent: true }; });
  const U = await P.createOrder({ kind: 'shop', ref: hU.id, input: {} });
  const cU = await P.createOrder({ kind: 'upgrade', ref: U.orderId, input: { upKey: U.key } });
  check('an unpaid original: no offer (up_not_paid), no payment made', (await S.upOffer(U.orderId, U.key)).error === 'up_not_paid' && cU.error === 'up_not_paid', cU);
  // ---- the payment of the difference: the server's sum, never the page's
  const c1 = await P.createOrder({ kind: 'upgrade', ref: A.id, input: { upKey: A.key, amount: 1 } });
  const o1 = c1.orderId && get(c1.orderId);
  check('the upgrade order: 730 lei (the server\'s, the page\'s 1 ignored), its title, the credit said, what it moves to kept on it, her name and phone from the paid order',
    !c1.error && c1.amount === 730 && o1.kind === 'upgrade' && o1.ref === A.id && o1.amount === 730 && o1.title === 'Trecere la pachet: Bărbie definită în 45 de zile, Gușă' && o1.bonusText === 'Ai plătit deja 190 lei' &&
    o1.upgrade && o1.upgrade.pack === 'scara-gusa-2' && o1.upgrade.credit === 190 && o1.upgrade.price === 920 && o1.name === 'Proba Pachet' && o1.phone === oA.phone, o1 || c1);
  // a second order for the same credit, made before the first is paid (two tabs): both open, only one may take the credit
  const c2 = await P.createOrder({ kind: 'upgrade', ref: A.id, input: { upKey: A.key } });
  check('a second order for the same credit while the first is unpaid: made (nothing is paid yet)', !c2.error && c2.amount === 730, c2);
  const salesBefore = sales().length;
  await P.markPaid(c1.orderId, { amount: 730, currency: 'RON', ref: 'MP-U1', at: new RealDate(NOW).toISOString() }, 'notify');
  const p1 = get(c1.orderId), oA2 = get(A.id), a = appts().find((x) => x.holdId === A.hold);
  check('paid: the credit is taken on the original order (once, by this upgrade)', p1.status === 'paid' && p1.handled && oA2.upgrade && oA2.upgrade.orderId === c1.orderId && oA2.upgrade.diff === 730 && oA2.upgrade.pack === 'scara-gusa-2', { p1: p1.result, up: oA2.upgrade });
  check('the booking says „trecută la pachet”: the package\'s name and sum (920), paid online in all 190 + 730, the note for the desk, a package (the desk plans the rest)',
    a && a.upgrade && a.upgrade.orderId === c1.orderId && /trecută la pachet: Bărbie definită în 45 de zile$/.test(a.treatment) && a.amount === 920 && a.paidOnline.amount === 920 && a.paidOnline.upgrade.amount === 730 && a.package === true &&
    /^TRECUTĂ LA PACHET: Bărbie definită în 45 de zile/.test(a.note) && /190 lei la comandă \+ 730 lei diferența/.test(a.note), a && { t: a.treatment, amt: a.amount, po: a.paidOnline, n: a.note });
  const s1 = sales().filter((x) => x.payOrderId === c1.orderId);
  check('Încasări: one row of 730 lei for the difference, online, card', s1.length === 1 && s1[0].amount === 730 && s1[0].method === 'card' && sales().length === salesBefore + 1 && /Trecere la pachet/.test(s1[0].treatment), s1);
  check('the desk hears it („TRECUTĂ LA PACHET TM”) and Meta the Purchase of the difference', ringsOf('TRECUTĂ LA PACHET TM').length === 1 && /730 lei/.test(ringsOf('TRECUTĂ LA PACHET TM')[0].text) && capiEv.some((e) => e.eventId === 'purchase.upgrade.' + c1.orderId && e.custom.value === 730), ringsOf('TRECUTĂ'));
  // ---- the credit, once
  await P.runHandler(c1.orderId); await P.KINDS.upgrade.paid(p1);
  const a1 = appts().find((x) => x.holdId === A.hold);
  check('the handler again: nothing twice (one sale, the booking\'s sum and online payment the same)', sales().filter((x) => x.payOrderId === c1.orderId).length === 1 && a1.paidOnline.amount === 920 && a1.amount === 920 && (a1.note.match(/TRECUTĂ LA PACHET/g) || []).length === 1);
  const c3 = await P.createOrder({ kind: 'upgrade', ref: A.id, input: { upKey: A.key } });
  check('the credit used: no new offer (up_used), no new payment', (await S.upOffer(A.id, A.key)).error === 'up_used' && c3.error === 'up_used', c3);
  await P.markPaid(c2.orderId, { amount: 730, currency: 'RON', ref: 'MP-U2', at: new RealDate(NOW).toISOString() }, 'notify');
  const p2 = get(c2.orderId), a2 = appts().find((x) => x.holdId === A.hold);
  check('the second order paid anyway (made before): a double, the credit stays with the first, the booking untouched, the desk told to give it back',
    p2.status === 'paid' && p2.result && p2.result.double === true && get(A.id).upgrade.orderId === c1.orderId && a2.paidOnline.amount === 920 && a2.upgrade.orderId === c1.orderId && ringsOf('TRECERE LA PACHET PLĂTITĂ DE DOUĂ ORI').length === 1, { r: p2.result, up: get(A.id).upgrade });
  // ---- the price, each area (and the laser's own): what she paid is the credit
  const C = await paidCart('Timișoara', [{ id: 'liposonix', zone: 'Brațe' }], '12:00');
  const F = await paidCart('Arad', [{ id: 'hifu-full-face' }], '13:00');
  const oC = await S.upOffer(C.id, C.key), oB = await S.upOffer(B.id, B.key), oF = await S.upOffer(F.id, F.key);
  check('corp: Liposonix Brațe 329 → Zonă mai suplă în 4 săptămâni, 960, on Brațe: 631; față: Restart 190 → Ten luminos și ferm în 4 săptămâni, 990: 800; HIFU Full Face 510 (față) → the same 990: 480',
    oC.offer && oC.offer.id === 'scara-corp-2' && oC.offer.zone === 'Brațe' && oC.offer.credit === 329 && oC.offer.diff === 631 && oB.offer && oB.offer.id === 'scara-fata-2' && oB.offer.credit === 190 && oB.offer.diff === 800 &&
    oF.offer && oF.offer.id === 'scara-fata-2' && oF.offer.credit === 510 && oF.offer.diff === 480, [oC.offer || oC, oB.offer || oB, oF.offer || oF]);
  check('the laser has its own recommended package (Full Body × 8); each area its tier 2', S.upPackOf('epilare').id === 'scara-epilare' && ['gusa', 'fata', 'corp'].every((x) => S.upPackOf(x).id === 'scara-' + x + '-2'));
  const G = await paidCart('Timișoara', [{ id: 'hifu', zone: 'Gușă' }, { id: 'hifu', zone: 'Gât', qty: 2 }], '14:00');
  const oG = await S.upOffer(G.id, G.key);
  check('one treatment on two zones (HIFU Gușă + Gât × 2 = 688, the cart\'s 2 zones -10%: 620 paid): still one treatment, the credit what she paid (620), the difference 300', G.amount === 620 && oG.offer && oG.offer.id === 'scara-gusa-2' && oG.offer.credit === 620 && oG.offer.diff === 300, oG.offer || oG);
  // ---- not offered: two treatments, nothing left to pay, after 7 days
  const M = await paidCart('Timișoara', [{ id: 'hifu', zone: 'Gușă' }, { id: 'restart' }], '15:00');
  const L = await paidCart('Timișoara', [{ id: 'liposonix-toate' }], '16:00');
  check('two treatments (HIFU + Restart): no offer; a Full Body of 2.100 (more than the 960 package): no offer, never a negative difference',
    (await S.upOffer(M.id, M.key)).error === 'up_none' && (await S.upOffer(L.id, L.key)).error === 'up_none' && (await P.createOrder({ kind: 'upgrade', ref: L.id, input: { upKey: L.key } })).error === 'up_none');
  setNow(new RealDate(Date.parse(get(C.id).paidAt) + 7 * 86400e3 - 60e3).toISOString());
  const inTime = await S.upOffer(C.id, C.key);
  setNow(new RealDate(Date.parse(get(C.id).paidAt) + 7 * 86400e3 + 60e3).toISOString());
  const late = await S.upOffer(C.id, C.key), lateO = await P.createOrder({ kind: 'upgrade', ref: C.id, input: { upKey: C.key } });
  check('7 days: a minute before, offered; a minute after, up_expired (no offer, no payment)', inTime.ok && late.error === 'up_expired' && lateO.error === 'up_expired', [inTime.error, late, lateO]);
  // ---- the pages: /api/pay takes the kind and the key, /api/shop gives the offer, the done screen shows it
  const API = fs.readFileSync(path.join(__dirname, '..', 'api', 'pay.js'), 'utf8'), SHOPAPI = fs.readFileSync(path.join(__dirname, '..', 'api', 'shop.js'), 'utf8');
  const SJ = fs.readFileSync(path.join(__dirname, '..', 'v2', 'shop.js'), 'utf8'), CP = fs.readFileSync(path.join(__dirname, '..', 'c360-pay.js'), 'utf8');
  check('/api/pay: kind upgrade with its key; /api/shop: action upgrade; c360-pay sends upKey and gives back the order\'s key; the done screen: „Ai plătit deja … Plătești doar diferența: …”',
    /'upgrade'\]/.test(API) && API.includes('upKey') && SHOPAPI.includes("b.action === 'upgrade'") && CP.includes('upKey: o.upKey') && CP.includes('key: order.key, amount: order.amount, confirmed') &&
    SJ.includes("Ai plătit deja ' + lei(f.credit) + '. Plătești doar diferența: <b>' + lei(f.diff)") && SJ.includes("kind: 'upgrade', ref: p.orderId, upKey: p.key"));
  // (the way back from myPOS's page, ?plata= in any tab: the „Plătit” sheet of a shop order asks for the same offer and pays it in place)
  check('the return path (c360-pay.js resume): a paid shop order shows the same offer under „Plătit”, the same words, the difference paid in place',
    CP.includes("if (kd === 'shop') upsell(box, p)") && CP.includes("action: 'upgrade', orderId: p.orderId, key: p.key") && CP.includes("Ai plătit deja ' + lei(f.credit) + '. Plătești doar diferența: <b>' + lei(f.diff)") && CP.includes("open({ kind: 'upgrade', ref: p.orderId, upKey: p.key"));
  console.log('\n' + ok + ' ok, ' + fails.length + ' failed');
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
