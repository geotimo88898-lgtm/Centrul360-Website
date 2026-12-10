// The pay step's last resort and the fast recovery message (the owner, 4.12): the cart's hour booked to pay at the clinic
// (api/_lib/pay.js shopToClinic: the usual price, once, only her own free hour), her order's own link for the phone's browser
// (resumeLink), and the fast WhatsApp 15-30 minutes after (api/_lib/pay-recovery-fast.js: ON since the owner's OK 4.12, with the
// facial massage gift and its picture, one message a day per phone across both recovery messages, the quiet hours, every guard of
// the first one; the carts of the 7 days before his OK, once). In memory, no network, the clock by hand.
//   node qa/pay-fast.cjs      Exits 1 on a failure.
const path = require('path'), Module = require('module');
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
const wa = [];
fake(lib('whatsapp.js'), { loadConfig: async () => ({ numbers: { 'Timișoara': { wabaId: 'w1' }, Arad: { wabaId: 'w1' } } }), readyNumbers: () => ['Timișoara', 'Arad'], sendWhatsApp: async (o) => { wa.push(o); return { sent: true, id: 'wa' + wa.length, fromCity: o.from }; }, sendMedia: async () => ({ sent: true }), uploadMedia: async () => ({ id: 'm' }) });
fake(lib('push.js'), quiet({}));
fake(lib('meta-capi.js'), quiet({ soon: async () => {}, laterEvent: async () => {} }));
fake(lib('mypos.js'), quiet({ loadConn: async () => ({ clientId: 'c1', devices: [] }), connected: () => true, listTransactions: async () => [], listEvents: async () => [] }));
const STATUS = {};
fake(lib('mypos-requests.js'), quiet({ active: async () => ({ live: true }), findByOrder: async () => [], status: async (c, code) => STATUS[code] || { status: 'Seen' } }));
fake(lib('mypos-ipc.js'), quiet({ load: async () => ({}), ready: () => false, paymentStatus: async () => null }));
fake(lib('notify.js'), quiet({ adminIds: async () => ['owner'], deskIds: async () => ['desk'], notifyMany: async () => ({ ok: true }) }));
// the calendar: its free hours by hand; the booking: what it was asked
let FREE = ['12:00', '13:00'];
fake(lib('booking.js'), { CITIES: ['Timișoara', 'Arad'], settings: async () => ({ on: true }), freeOn: () => FREE.slice(), sourceOf: () => ({ from: 'Test' }) });
const placed = [];
const handler = async () => {};
handler.place = async (o) => { placed.push(o); const e = { id: 'appt-' + placed.length, date: o.date, time: o.time, clientPhone: o.phone, status: 'programata', createdAt: new Date().toISOString() }; mem.set('data/appointments.json', (mem.get('data/appointments.json') || []).concat(e)); return { entry: e }; };
fake(path.join(__dirname, '..', 'api', 'booking.js'), handler);

const RealDate = Date;
let NOW = RealDate.parse('2026-12-04T10:00:00Z'); // 12:00 in Romania
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC;
globalThis.Date = FakeDate;
const setNow = (iso) => { NOW = RealDate.parse(iso); };

let ok = 0; const fails = [];
const check = (name, cond, more) => { if (cond) { ok++; console.log('ok   ' + name); } else { fails.push(name); console.log('FAIL ' + name + (more ? ' → ' + JSON.stringify(more).slice(0, 600) : '')); } };

const P = require(lib('pay.js'));
// the old way, with the two ways off (api/_lib/pay-two.js, live since 4.12: its own checks in qa/pay-two.cjs)
require(lib('pay-two.js'))._test.setLive(false);
const H = require(lib('booking-holds.js'));
const F = require(lib('pay-recovery-fast.js'));
const R = require(lib('pay-recovery.js'));
const order = (id, o) => {
  const x = Object.assign({ id, key: 'k-' + id, kind: 'shop', status: 'open', provider: 'requests', city: 'Arad', title: 'Comandă online: Liposonix Abdomen inferior', name: 'Proba Test', amount: 320, full: 640, createdAt: new Date(NOW).toISOString() }, o);
  if (x.request !== null && !x.request) x.request = { code: 'RQ-' + id, url: 'https://mypos.com/pr/RQ-' + id, at: x.createdAt };
  if (x.request === null) delete x.request;
  if (x.request) STATUS[x.request.code] = STATUS[x.request.code] || { status: 'Seen', amount: x.amount, currency: 'RON', bookingText: id };
  mem.set('data/pay/' + id + '.json', x);
  if (x.status === 'open') mem.set('data/pay-open.json', (mem.get('data/pay-open.json') || []).concat({ id, at: x.createdAt }));
  return x;
};
const get = (id) => mem.get('data/pay/' + id + '.json');
const APPROVED = async () => ({ state: 'APPROVED', t: { name: 'plata_site_neterminata_masaj_facial_cadou_rapid', headerType: 'IMAGE', headerImagePath: 'wa-media/tpl-gift.jpg', map: ['prenume', 'locatie', 'serviciu', 'suma'], meta: { w1: { status: 'APPROVED', name: 'plata_site_neterminata_masaj_facial_cadou_rapid' } } } });

(async () => {
  // ---- the pay-at-clinic booking of a cart's hour
  const hold = (over) => H.add(Object.assign({ key: 'hk', city: 'Arad', svc: { id: 'custom', title: 'Prima ședință · comandă online: Liposonix Abdomen inferior', price: 320, old: 640, minutes: 45, cat: 'corporale', treatment: 'liposonix' },
    cart: { items: [{ id: 'liposonix', zone: 'Abdomen inferior', qty: 1 }], visit: 'first' }, order: ['Liposonix Abdomen inferior'], date: '2026-12-05', time: '12:00', endTime: '12:45', contact: { name: 'Ana Proba', phone: '0700000401' } }, over || {}));
  const h1 = await hold();
  const o1 = order('C360-fastclin1', { ref: h1.id, phone: '0700000401', name: 'Ana Proba' });
  const dry = await P.toClinic(o1.id, o1.key, { dry: true, why: 'refused' });
  check('clinic dry: the hour and the usual price, nothing booked', dry.ok && dry.dry && !dry.booked && dry.amount === 640 && dry.date === '2026-12-05' && dry.time === '12:00' && !placed.length, dry);
  check('clinic dry: the offer is on the trace', (get(o1.id).trace || []).some((t) => t.step === 'clinic' && t.code === 'shown-refused'));
  const bad = await P.toClinic(o1.id, 'wrong-key');
  check('clinic: a wrong key books nothing', bad.error === 'not_found' && !placed.length, bad);
  const b1 = await P.toClinic(o1.id, o1.key);
  check('clinic: booked, unpaid, at the clinic, at the usual price', b1.ok && b1.booked && b1.amount === 640 && placed.length === 1 && placed[0].pay === 'clinic' && placed[0].svc.price === 640 && !placed[0].payAmount && !placed[0].paid && placed[0].clinic && placed[0].clinic.online === 320, { b1, p: placed[0] && { pay: placed[0].pay, price: placed[0].svc.price } });
  check('clinic: the booking says so in its title', /plată la clinică/.test(placed[0].svc.title), placed[0].svc.title);
  check('clinic: the order ends „clinic”, off the open list, its step on the trace', get(o1.id).status === 'expired' && get(o1.id).failWhy === 'clinic' && !(mem.get('data/pay-open.json') || []).some((x) => x.id === o1.id) && get(o1.id).trace.some((t) => t.step === 'clinic' && t.code === 'done'));
  check('clinic: the hold carries the booking', (await H.get(h1.id)).bookingId === 'appt-1');
  const b2 = await P.toClinic(o1.id, o1.key);
  check('clinic: a second tap books nothing more', b2.ok && b2.booked && placed.length === 1, b2);
  check('clinic: the order is never opened again by a link', (await P.reopen(o1.id, 'winback')) && get(o1.id).status === 'expired');
  const rl = await P.resumeLink(o1.id, o1.key);
  check('resume: no link to an order booked at the clinic', rl.error === 'not_open', rl);
  // no phone: no booking; her hour taken meanwhile: no booking; her hour too close: no booking
  const h2 = await hold({ contact: null, date: '2026-12-05', time: '13:00' });
  const o2 = order('C360-fastclin2', { ref: h2.id, phone: '' });
  check('clinic: without her phone, nothing', (await P.toClinic(o2.id, o2.key)).error === 'missing_contact' && placed.length === 1);
  const h3 = await hold({ time: '13:00' });
  const o3 = order('C360-fastclin3', { ref: h3.id, phone: '0700000403' });
  FREE = ['12:00'];
  check('clinic: her hour taken by someone else: „taken”', (await P.toClinic(o3.id, o3.key, { dry: true })).error === 'taken' && placed.length === 1);
  FREE = ['12:00', '13:00'];
  setNow('2026-12-05T10:50:00Z');
  check('clinic: her hour in the next half hour: „expired”', (await P.toClinic(o3.id, o3.key)).error === 'expired' && placed.length === 1);
  setNow('2026-12-04T10:00:00Z');
  // the other kinds keep their own way (the slip's hold lets the hour go)
  const oh = order('C360-fasthold1', { kind: 'hold', ref: (await hold()).id, phone: '0700000404' });
  const rh = await P.toClinic(oh.id, oh.key);
  check('clinic: a slip\'s hold still only lets the hour go', rh.ok && !rh.booked && placed.length === 1 && get(oh.id).failWhy === 'clinic', rh);

  // ---- her order's own link (the phone's browser)
  const o5 = order('C360-fastres1', { ref: 'h-x', phone: '0700000405' });
  const r5 = await P.resumeLink(o5.id, o5.key);
  const W = require(lib('pay-winback.js'));
  check('resume: her saved checkout\'s signed link, marked as the browser\'s', r5.ok && r5.url === 'https://www.centrul360.com/api/pay-go?w=' + W.wOf(o5.id) + '&b=1' && W.fromW(W.wOf(o5.id)) === o5.id, r5);
  check('resume: a wrong key gets nothing', (await P.resumeLink(o5.id, 'nope')).error === 'not_found');
  const o6 = order('C360-fastres2', { ref: 'h-y', phone: '' });
  check('resume: without her phone, nothing (the page\'s „Plătesc” needs it)', (await P.resumeLink(o6.id, o6.key)).error === 'missing_contact');
  const o7 = order('C360-fastres3', { ref: 'h-z', phone: '0700000407', status: 'paid' });
  check('resume: a paid order: „already_paid”', (await P.resumeLink(o7.id, o7.key)).error === 'already_paid');

  // ---- the fast message: on since the owner's OK (4.12); a switch written after it is obeyed
  check('fast: on since the owner\'s OK (no switch file)', (await F.settings()).on === true);
  mem.set(F.SWITCH, { on: false, at: '2026-12-04T09:00:00.000Z' });
  check('fast: a switch written before his OK counts as on', (await F.settings()).on === true);
  check('fast: the switch keeps its quiet hours, an off after his OK is obeyed', (await F.setOn(false, { quietFrom: 22 })).quietFrom === 22 && (await F.setOn(false, { quietFrom: 21 })).on === false);
  const tpl = F.TPL;
  check('fast: the template is the owner\'s text with the gift, its picture, a marketing one with a link button', /Ți-am păstrat prețul de \{suma\} lei până diseară\. Și dacă finalizezi azi, îți facem cadou un masaj facial la prima vizită 🎁/.test(tpl.body) && tpl.purpose === 'pay-recovery-fast-gift' && tpl.headerType === 'IMAGE' && tpl.pic === '/brand_asset/wa-offers/cadou-masaj-facial.jpg' && require('fs').existsSync(path.join(__dirname, '..', tpl.pic)) && tpl.category === 'MARKETING' && tpl.button.type === 'URL' && /\{\{1\}\}$/.test(tpl.button.url) && tpl.button.text === 'Finalizez plata' && tpl.footer === 'Centrul360' && !/[\u2014\u2013]/.test(tpl.body));
  check('fast: the text-only one (if Meta refuses the picture) has the same words', F.TPL_TEXT.body === tpl.body && !F.TPL_TEXT.headerType && F.TPL_TEXT.purpose !== tpl.purpose && F.TPL_OLD.purpose === 'pay-recovery-fast');
  // her order at 12:00 Romania, her last sign 12:00
  mem.set('data/pay-open.json', []);
  const a = order('C360-fasta1', { phone: '0700000501', name: 'Maria Ionescu', city: 'Arad', amount: 320, ref: 'hh', activityAt: '2026-12-04T10:00:00.000Z' });
  setNow('2026-12-04T10:10:00Z');
  let r = await F.run(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('fast: not before 15 minutes', r.sent === 0 && !wa.length, r);
  setNow('2026-12-04T10:16:00Z');
  r = await F.run(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  const m = wa[0] || {};
  check('fast: sent at 15 minutes, from her clinic, with her words', r.sent === 1 && m.from === 'Arad' && JSON.stringify(m.params) === JSON.stringify(['Maria', 'Arad', 'Liposonix Abdomen inferior', '320']), { r, m });
  check('fast: its button is her saved checkout', m.buttonUrl && m.buttonUrl.index === 0 && m.buttonUrl.text === W.wOf(a.id), m.buttonUrl);
  check('fast: the gift\'s picture on top', m.headerImagePath === 'wa-media/tpl-gift.jpg', m);
  check('fast: the gift written in the win-back\'s list (her checkout shows it, a payment today gets it)', (await W.load()).sent.some((x) => x.id === a.id && x.p9 === '700000501' && x.by === 'rapid') && W.giftFor(await W.load(), '0700000501'));
  check('fast: her saved checkout shows the massage', (await W.checkoutOf(get(a.id))).giftOn === true);
  check('fast: the order marked, the shared log has it', get(a.id).recovery && get(a.id).recovery.state === 'sent' && get(a.id).recovery.fast && (mem.get(R.LOG).sent || []).some((x) => x.id === a.id && x.fast));
  check('fast: the chat shows what she got', ((mem.get('data/whatsapp-conversations.json') || [])[0] || { messages: [] }).messages.some((x) => /Ți-am păstrat prețul de 320 lei până diseară/.test(x.text) && /^\[Poză: Cadou, masaj facial\]/.test(x.text)));
  // a second order of hers the same day: nothing
  order('C360-fasta2', { phone: '0700000501', name: 'Maria Ionescu', ref: 'hh2', createdAt: '2026-12-04T10:20:00.000Z', activityAt: '2026-12-04T10:20:00.000Z' });
  setNow('2026-12-04T10:37:00Z');
  r = await F.run(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('fast: one message a day per phone', wa.length === 1 && r.items.some((x) => x.id === 'C360-fasta2' && x.skip === 'azi'), r);
  // the first recovery message for the same phone afterwards (a treatment of hers): never a second one that day
  await R.setOn(true);
  order('C360-fasta3', { kind: 'treatment', phone: '0700000501', ref: 'hifu', createdAt: '2026-12-04T10:30:00.000Z', activityAt: '2026-12-04T10:30:00.000Z' });
  setNow('2026-12-04T10:42:00Z');
  const r1 = await R.run(P, { deps: { template: APPROVED, transactions: async () => false } });
  check('first message: skips the phone the fast one wrote to', wa.length === 1 && r1.items.some((x) => x.id === 'C360-fasta3' && x.skip === '24h'), r1);
  // a phone the first message wrote to: the fast one stays quiet
  mem.set(R.LOG, Object.assign(mem.get(R.LOG) || {}, { sent: (mem.get(R.LOG).sent || []).concat({ p9: '700000502', at: '2026-12-04T09:00:00.000Z', id: 'x' }) }));
  order('C360-fastb1', { phone: '0700000502', ref: 'hb', createdAt: '2026-12-04T10:30:00.000Z', activityAt: '2026-12-04T10:30:00.000Z' });
  setNow('2026-12-04T10:47:00Z');
  r = await F.run(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('fast: skips a phone the first message wrote to', wa.length === 1 && r.items.some((x) => x.id === 'C360-fastb1' && x.skip === 'azi'), r);
  // the template not approved yet: it waits, nothing sent, nothing marked
  order('C360-fastc1', { phone: '0700000503', ref: 'hc', createdAt: '2026-12-04T10:40:00.000Z', activityAt: '2026-12-04T10:40:00.000Z' });
  setNow('2026-12-04T10:56:00Z');
  r = await F.run(P, { deps: { template: async () => ({ state: 'PENDING' }), settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('fast: waits for the template\'s approval', wa.length === 1 && r.items.some((x) => x.id === 'C360-fastc1' && x.wait === 'sablon_pending') && !get('C360-fastc1').recovery, r);
  // myPOS says paid: nothing
  const d = order('C360-fastd1', { phone: '0700000504', ref: 'hd', createdAt: '2026-12-04T10:40:00.000Z', activityAt: '2026-12-04T10:40:00.000Z' });
  STATUS[d.request.code] = { status: 'Paid', amount: 320, currency: 'RON', bookingText: d.id };
  r = await F.run(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('fast: never when myPOS says paid', !wa.some((x) => x.phone === '0700000504'), r);
  // too late (more than 30 minutes): never
  order('C360-faste1', { phone: '0700000505', ref: 'he', createdAt: '2026-12-04T10:00:00.000Z', activityAt: '2026-12-04T10:00:00.000Z' });
  setNow('2026-12-04T10:58:00Z');
  r = await F.run(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('fast: never after 30 minutes', !wa.some((x) => x.phone === '0700000505') && r.items.some((x) => x.id === 'C360-faste1' && x.skip === 'prea_tarziu'), r);
  // the night: at 23:20 Romania her try; nothing at 23:40; at 9:00 the next morning, yes
  order('C360-fastf1', { phone: '0700000506', name: 'Ioana', ref: 'hf', createdAt: '2026-12-04T21:20:00.000Z', activityAt: '2026-12-04T21:20:00.000Z' });
  setNow('2026-12-04T21:40:00Z');
  r = await F.run(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('fast: not in the quiet hours', !wa.some((x) => x.phone === '0700000506'), r);
  setNow('2026-12-05T07:05:00Z');
  r = await F.run(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('fast: at 9:00 after the quiet hours', wa.some((x) => x.phone === '0700000506'), r);
  // the dry run sends nothing
  order('C360-fastg1', { phone: '0700000507', ref: 'hg', createdAt: '2026-12-05T07:00:00.000Z', activityAt: '2026-12-05T07:00:00.000Z' });
  setNow('2026-12-05T07:20:00Z');
  const n0 = wa.length;
  r = await F.run(P, { dry: true, deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('fast: the dry run only says', wa.length === n0 && r.items.some((x) => x.id === 'C360-fastg1' && x.would === 'send') && !get('C360-fastg1').recovery, r);
  // the text as she reads it
  check('fast: the text', F.textOf({ prenume: 'Maria', locatie: 'Arad', serviciu: 'Liposonix Abdomen inferior', suma: '320' }) === 'Bună, Maria! Sunt de la Centrul360 Arad 😊 Am văzut că ai vrut să-ți rezervi Liposonix Abdomen inferior, dar plata nu s-a terminat.\n\nȚi-am păstrat prețul de 320 lei până diseară. Și dacă finalizezi azi, îți facem cadou un masaj facial la prima vizită 🎁\n\nPoți termina de aici, durează câteva secunde 👇\nDacă te-a încurcat ceva la plată, scrie-mi și te ajut.');
  // the gift on her payment the day of the message (the win-back's own onPaid)
  const ga = get(a.id); mem.set('data/pay/' + a.id + '.json', Object.assign(ga, { status: 'paid', paidAt: '2026-12-04T12:00:00.000Z' }));
  setNow('2026-12-04T12:00:00Z');
  const gp = await W.onPaid(a.id);
  check('fast: paid the day of the message → the massage on the order', gp && gp.gift && get(a.id).gift && get(a.id).gift.name === 'Masaj facial clasic', gp);
  // its window passed while it could not send (the template waiting for Meta): it goes once it can, within the day
  mem.set(F.SWITCH, { on: true, v: 2, at: '2026-12-05T07:00:00.000Z' });
  order('C360-fasth1', { phone: '0700000508', ref: 'hh8', createdAt: '2026-12-05T07:30:00.000Z', activityAt: '2026-12-05T07:30:00.000Z' });
  setNow('2026-12-05T08:30:00Z');
  r = await F.run(P, { deps: { template: async () => ({ state: 'PENDING' }), settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('catch-up: the template waiting, nothing marked too late', !get('C360-fasth1').recovery && r.items.some((x) => x.id === 'C360-fasth1' && x.wait === 'sablon_pending'), r);
  setNow('2026-12-05T10:00:00Z');
  r = await F.run(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('catch-up: approved → it goes, readyAt kept', wa.some((x) => x.phone === '0700000508') && (await F.settings()).readyAt === '2026-12-05T10:00:00.000Z', r);
  order('C360-fasti1', { phone: '0700000509', ref: 'hi9', createdAt: '2026-12-05T10:05:00.000Z', activityAt: '2026-12-05T10:05:00.000Z' });
  setNow('2026-12-05T11:00:00Z');
  r = await F.run(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('catch-up: after readyAt the 30 minutes rule again', !wa.some((x) => x.phone === '0700000509') && r.items.some((x) => x.id === 'C360-fasti1' && x.skip === 'prea_tarziu'), r);

  // ---- the carts of the 7 days before his OK, once
  const bo = (id, phone, o) => { const x = order(id, Object.assign({ phone, ref: 'b-' + id }, o)); mem.set('data/pay-index.json', (mem.get('data/pay-index.json') || []).concat({ id, at: x.createdAt, kind: x.kind })); return x; };
  bo('C360-bk1old', '0711000001', { createdAt: '2026-12-01T10:00:00.000Z', status: 'expired' });
  bo('C360-bk1new', '0711000001', { createdAt: '2026-12-02T10:00:00.000Z', status: 'expired', amount: 450 });
  bo('C360-bkx2xx', '0711000002', { createdAt: '2026-12-02T10:00:00.000Z', status: 'expired' });
  bo('C360-bk2paid', '0711000002', { createdAt: '2026-12-02T11:00:00.000Z', status: 'paid', paidAt: '2026-12-02T11:05:00.000Z' });
  bo('C360-bkx3xx', '0711000003', { createdAt: '2026-12-03T10:00:00.000Z', status: 'open' });
  mem.set('data/appointments.json', (mem.get('data/appointments.json') || []).concat({ id: 'ap-b3', clientPhone: '0711000003', date: '2026-12-09', status: 'programata', createdAt: '2026-11-20T10:00:00.000Z' }));
  bo('C360-bkx4xx', '0700000000', { createdAt: '2026-12-03T10:00:00.000Z', status: 'expired' });
  bo('C360-bkx5xx', '0711000005', { createdAt: '2026-11-20T10:00:00.000Z', status: 'expired' });
  bo('C360-bkx6xx', '0711000006', { createdAt: '2026-12-04T11:00:00.000Z', status: 'expired' });
  bo('C360-bkx7xx', '0711000007', { createdAt: '2026-12-03T12:00:00.000Z', status: 'expired' });
  const wd7 = await W.load(); wd7.sent.push({ p9: '711000007', id: 'x', at: '2026-12-05T09:00:00.000Z', by: 'toate' }); mem.set(W.KEY, wd7);
  bo('C360-bkx8xx', '0711000008', { createdAt: '2026-12-03T13:00:00.000Z', status: 'expired' });
  mem.set('data/sales.json', [{ clientPhone: '0711000008', createdAt: '2026-12-03T15:00:00.000Z', amount: 100 }]);
  setNow('2026-12-05T20:30:00Z'); // 22:30 Romania
  let bk = await F.backlog(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 }, transactions: async () => false } });
  check('backlog: not in the quiet hours', bk.wait === 'ora_9' && !wa.some((x) => /^07110/.test(x.phone)), bk);
  setNow('2026-12-06T08:00:00Z');
  bk = await F.backlog(P, { deps: { template: async () => ({ state: 'PENDING' }), settings: { on: true, quietFrom: 21, quietTo: 9 } } });
  check('backlog: waits for the template', bk.wait === 'sablon_pending', bk);
  bk = await F.backlog(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 }, transactions: async () => false } });
  const sentB = wa.filter((x) => /^07110/.test(x.phone));
  const res = (id) => ((mem.get(F.BACKLOG) || {}).items || {})[id] || {};
  check('backlog: one message to the phone with no payment, about her newest order', sentB.length === 1 && sentB[0].phone === '0711000001' && sentB[0].buttonUrl.text === W.wOf('C360-bk1new') && sentB[0].params[3] === '450' && res('C360-bk1new').r === 'trimis', { sentB, items: bk.items });
  check('backlog: skipped: paid since, a booking, the test number, before the 7 days, after the OK, a win-back in 24h, money in Încasări', res('C360-bkx2xx').r === 'a_platit' && res('C360-bkx3xx').r === 'programare' && res('C360-bkx4xx').r === 'numar_test' && !res('C360-bkx5xx').r && res('C360-bkx6xx').r === 'dupa_ok' && res('C360-bkx7xx').r === 'winback_24h' && res('C360-bkx8xx').r === 'incasare', mem.get(F.BACKLOG));
  check('backlog: the gift written, the shared log too', (await W.load()).sent.some((x) => x.id === 'C360-bk1new' && x.by === 'rapid') && (mem.get(R.LOG).sent || []).some((x) => x.id === 'C360-bk1new' && x.backlog));
  check('backlog: done once, ids and counts only', bk.done === true && (mem.get(F.BACKLOG) || {}).counts.trimis === 1 && !JSON.stringify(mem.get(F.BACKLOG)).includes('0711'), mem.get(F.BACKLOG));
  const n1 = wa.length;
  bk = await F.backlog(P, { deps: { template: APPROVED, settings: { on: true, quietFrom: 21, quietTo: 9 }, transactions: async () => false } });
  check('backlog: never again', bk.done && wa.length === n1, bk);
  // the video variant: never made without its video
  check('fast: no video template without a video', (await F.template(false, F.TPL_VIDEO)).state === 'fără video');

  // ---- the pay step's page (the owner, 4.12 evening): „Rezervă oferta” on the button, nothing extra under it but the trust block,
  // the phone's browser only inside „Nu merge plata?”, and only in Facebook's / Instagram's own browser
  const fs = require('fs');
  const SJ = fs.readFileSync(path.join(__dirname, '..', 'v2', 'shop.js'), 'utf8'), CP = fs.readFileSync(path.join(__dirname, '..', 'c360-pay.js'), 'utf8');
  check('page: the cart\'s pay button says „Rezervă oferta” (with the two ways, 4.12: „Plătesc online acum”), c360-pay.js takes payText', /payText: two \? \(xOn \? 'Plătesc online ' \+ lei\(xAmt\) \+ ' →' : 'Plătesc online acum →'\) : 'Rezervă oferta →'/.test(SJ) && /o\.payText \? String\(o\.payText\)/.test(CP));
  check('page: no browser row on the pay step', !/data-inapp|Nu merge plata aici|inAppHtml/.test(SJ));
  check('page: the pop-up\'s browser button, by phone, its two lines', />Încearcă din nou în ' \+ BROWSER/.test(SJ) && /Aceeași comandă, același preț\./.test(SJ) && /Îți păstrăm ora\./.test(SJ) && /Apasă <b>•••<\/b> sus, apoi <b>Deschide în Safari<\/b>\./.test(SJ) && /var BROWSER = ANDROID \? 'Chrome' : 'Safari'/.test(SJ));
  check('page: the browser button only in Facebook / Instagram', /var app = inAppOn\(\);/.test(SJ) && /IN_FBIG && \(IOS \|\| ANDROID\)/.test(SJ));
  check('page: no „sigur” in the pop-up\'s words, no long dash', !/'[^'\n]*sigur/i.test(SJ.slice(SJ.indexOf('function browserGo'), SJ.indexOf('function panePay'))) && !/[\u2013\u2014]/.test(SJ.slice(SJ.indexOf('function browserGo'), SJ.indexOf('function panePay'))));
  check('admin: the pop-up\'s steps are named in the order\'s trace', ['popup:browser-chrome', 'popup:browser-safari', 'popup:tap-android', 'popup:tap-ios'].every((k) => fs.readFileSync(path.join(LIB, 'pay-orders.js'), 'utf8').includes("'" + k + "'")));

  console.log('\n' + ok + ' ok, ' + fails.length + ' failed' + (fails.length ? ': ' + fails.join(' | ') : ''));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
