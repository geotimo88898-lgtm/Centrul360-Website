// The site's online payments (the owner, 23.11: „toate prețurile din site, cu un bonus la plata cu cardul, fără redirecturi”).
// One shared checkout for everything sold on the site: a booking (an offer or a treatment of the price list, booked and paid),
// an offer or a treatment paid now and booked later, and the Card de Sărbători (its own module plugs in, below).
//
// The price is ALWAYS the server's: the offers from Admin → Oferte, the treatments from the price list (price-list.gen.json,
// made from the Prețuri page), a booking from what api/booking.js saved, a card from the card module. The browser only says
// what (kind + ref). Paid online: BONUS_PCT off (offers and treatments; the card keeps its own bonuses).
//
// An order is paid only on myPOS's own signed word: its notification (api/pay-notify.js) or its answer to „what about this
// order” (IPCGetPaymentStatus, signed too), checked with myPOS's certificate, for this order id, this sum, in lei. Never by
// matching sums. Each order is paid once (the second notification of the same payment changes nothing) and its handler runs
// once (a failed handler is tried again on the clock, so handlers must be safe to call twice).
//
//   data/pay/<orderId>.json  { id, key, kind, ref, amount, full, bonusPct, currency, title, city, name, phone, status:
//                              'open' | 'paid' | 'failed' | 'mismatch' | 'expired', createdAt, paidAt, mypos: { ref, method,
//                              src: 'notify' | 'status', at }, handled, handledAt, result, sandbox, test, src (where she came from, booking.js sourceOf) }
//   data/pay-open.json       [{ id, at }]  the orders still waiting (the clock asks myPOS about them)
//   data/pay-index.json      [{ id, at, kind }]  every order (the last 2000), for the reports (api/lead-health.js ?sources=1)
const crypto = require('crypto');
const store = require('./store');
const { readJSON, writeJSON } = store;
const IPC = require('./mypos-ipc');
const RQ = require('./mypos-requests');

// Which myPOS way pays: the online store's embedded form (mypos-ipc.js) when its keys are saved, else the Partners app's
// payment requests (mypos-requests.js) when those are; none: the online payment is off.
// work after the answer (the card's contact on its list, a trace): the Worker keeps it running (waitUntil), never awaited
function later(p) {
  const q = Promise.resolve(p).catch((e) => console.error('pay later:', e && e.message));
  try { const c = globalThis[Symbol.for('@vercel/request-context')]; const ctx = c && typeof c.get === 'function' ? c.get() : null; if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(q); } catch (e) { /* runs on its own */ }
  return q;
}
// the way in use, kept 20 s per instance (two reads of the store each time made every step a second slower, 23.11)
let PV = { at: 0, v: null };
async function provider() {
  if (PV.at && Date.now() - PV.at < 20e3) return PV.v;
  const v = await provider1();
  PV = { at: Date.now(), v };
  return v;
}
async function provider1() {
  const [c, r] = await Promise.all([IPC.load(S), RQ.active(S)]);
  const em = IPC.ready(c) && !c.error ? { name: 'embedded', c, sandbox: !!c.sandbox, live: !!c.live && !c.sandbox } : null;
  const rq = r && !r.error ? { name: 'requests', c: r, sandbox: !!r.demo, live: !!r.live && !r.demo } : null;
  // the online store's form pays as soon as it is on for the site. While its keys are new (saved, before its 1 leu test and
  // its switch on) the site keeps the way that is on (28.11: in between, the site said „Plata online nu e pornită”), and the
  // store waits as `next`: its 1 leu test is made on it and the admin shows it as the way being set up
  // the store on for the whole site (George 28.11: „aș vrea totul să fie pe domeniul propriu”): the payment requests stay
  // beside it as `alt`, for a big sum the store refuses (her „Plătesc în tranșe”)
  if (em && em.live) return rq && rq.live ? Object.assign({}, em, { alt: rq }) : em;
  if (rq && rq.live) return em ? Object.assign({}, rq, { next: em }) : rq;
  return em || rq || null;
}
// a sum above PART_MAX on the online store, while the payment requests are the site's way: its test passed, a live store.
// OFF (George 29.11: „lăsăm pe sistemul vechi… fă ca aia să funcționeze pe orice sumă”): the myPOS pages pay every sum,
// above PART_MAX in parts, while the store waits on myPOS (Mastercard refused there with 83, Apple Pay refused).
// C360_BIG_STORE=1 sends the big sums to the store again (read on each order, so a test can switch it)
const bigStoreOn = () => process.env.C360_BIG_STORE === '1';
const bigReady = (pv) => bigStoreOn() && !!(pv && pv.name === 'requests' && pv.next && pv.next.c && pv.next.c.testPassedAt && !pv.next.sandbox);
const bigToStore = (pv, amount, kind, input) => kind !== 'test' && Number(amount) > PART_MAX && !(input && input.split) && bigReady(pv);
// a refusal of the Partners keys stops that way at once (myPOS locks the clinic's keys after three refused sessions)
async function rqFail(e) {
  if (e && (e.code === 'req_merchant' || e.code === 'req_partner')) { PV = { at: 0, v: null }; await RQ.note(S, { error: e.code, errorAt: nowISO() }).catch(() => {}); }
}
const TEST = 'data/pay-test.json';
const PAID = 'data/pay-paid.json'; // [{ id, amount, at, refs }]: the checkout's recent payments, for the old sum matchers to leave alone // { orderRef, at, by }: the 1 leu test the admin started

const BONUS_PCT = 10; // percent off when paid online by card, where nothing else is set (Admin → Oferte). One number.
const bonusPrice = (full, pct) => Math.floor((Number(full) || 0) * (100 - (pct == null ? BONUS_PCT : pct)) / 100); // whole lei
// The online bonus of what is sold (23.11, the owner: „la unele 10%, la altele tratamente gratis”): an offer's own (Admin →
// Oferte: payBonus 'pct' with payPct, or 'gift' with payGift), the price list's default for the treatments (data/pay-settings.json
// { treatment: { type, pct, gift } }), else BONUS_PCT. → { type: 'pct', pct, line } | { type: 'gift', gift, line }
const SETTINGS = 'data/pay-settings.json';
function bonusLine(b) { return b.type === 'gift' ? '+ ' + b.gift + ' cadou la plata online' : '-' + b.pct + '% la plata online'; }
function bonusOfRaw(type, pct, gift) {
  const b = type === 'gift' && String(gift || '').trim() ? { type: 'gift', gift: String(gift).trim().slice(0, 80) } : { type: 'pct', pct: Number(pct) > 0 && Number(pct) <= 50 ? Math.round(Number(pct)) : BONUS_PCT };
  b.line = bonusLine(b);
  return b;
}
const bonusOfOffer = (o) => bonusOfRaw(o && o.payBonus, o && o.payPct, o && o.payGift);
async function bonusOfTreatment() { const t = ((await readJSON(SETTINGS, null)) || {}).treatment || {}; return bonusOfRaw(t.type, t.pct, t.gift); }
// a service of the booking (an offer by its key, a treatment of the price list by its id) → its bonus and what she pays online
async function bonusFor(svc, offers) {
  if (!svc || svc.id === 'consult' || !(Number(svc.price) > 0)) return null;
  let b;
  if (svc.id === 'custom') b = await bonusOfTreatment();
  else { const list = offers || await require('./offers').loadOffers(readJSON, null); b = bonusOfOffer(list.find((x) => x && x.key === svc.id)); }
  return Object.assign(b, { amount: b.type === 'pct' ? bonusPrice(svc.price, b.pct) : Number(svc.price) });
}
async function saveSettings(input, by) {
  const t = input && input.treatment || {};
  const b = bonusOfRaw(t.type, t.pct, t.gift);
  const doc = { treatment: { type: b.type, pct: b.pct || 0, gift: b.gift || '' }, savedAt: nowISO(), by: by || '' };
  await writeJSON(SETTINGS, doc);
  return { ok: true, treatment: Object.assign(doc.treatment, { line: b.line }) };
}
const OPEN = 'data/pay-open.json';
const docOf = (id) => 'data/pay/' + id + '.json';
const INDEX = 'data/pay-index.json'; // [{ id, at, kind }]: every order of the site, newest last (the reports read the orders from it)
const sourceOf = (raw, cookie, ua) => require('./booking').sourceOf(raw, cookie, ua);
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const nowISO = () => new Date().toISOString();
const roDay = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(ms));
const CITIES = ['Timișoara', 'Arad'];
const CITY_KEY = { 'Timișoara': 'timisoara', Arad: 'arad' };
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const cityOf = (v) => CITIES.find((c) => fold(c) === fold(v)) || '';
const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
const validId = (id) => /^C360-[a-z0-9]{6,30}$/.test(String(id || ''));
// myPOS takes an order id once: the card form pays the order under its own id, Apple Pay / Google Pay under id + '-w' (their
// session reserves the id it is made with). Either way it is the same order.
const WALLET = '-w';
// Apple Pay on the online store: ON again (George 29.11: „încearcă să pui și Apple Pay-ul”), after his card test passed.
// On 28.11 myPOS took our domain and opened Apple Pay, then refused the payment step (IPCApplePayProcess: Status 5,
// E_INVALID_PARAMS); that step now also sends AppleMerchantID (vendor/mypos-embedded-sdk-20261129.js). Shown on the 1 leu
// test first; to clients only once one payment with it has passed on this store (walletAt). C360_APPLE_PAY=0 turns it off.
const APPLE_PAY = process.env.C360_APPLE_PAY !== '0';
// what a wallets' session says of the store, without its first field (the store's identifier): the card schemes it takes
// (V Visa, M Mastercard), Apple Pay and Google Pay on or off, the currency, the sum, the country. The test orders keep it
// (29.11: a Mastercard refused with 83 on the store, a Visa passed)
const walletInfoOf = (token) => { try { return String(JSON.parse(Buffer.from(String(token), 'base64').toString('utf8')).info || '').split('-').slice(1).join('-').slice(0, 80); } catch (e) { return ''; } };
const baseOf = (id) => String(id || '').replace(/-(w|t\d{1,2})$/, '');
// A sum above PART_MAX is paid now, online, in parts (George, 28.11: „la plata în myPOS vreau totul acum, 1000+”): myPOS takes
// no single online payment above ~1.000 lei on this account (every paid one ≤ 990 lei, every one above refused on its page),
// so the order's sum is split in equal parts of at most PART_MAX lei (whole lei, the first ones a leu more, the bani on the
// last), paid one after another; each part its own payment request (its booking text <order>-t<n>), made when she opens it.
// The order is paid when the last part is (its whole sum: the booking, the desk, the reports as before); a part paid and the
// rest not is never lost (the desk hears it, the admin shows it). Only the Partners way (payment requests): the embedded
// form has no such split.
const PART_MAX = 990;
const r2p = (v) => Math.round(Number(v) * 100) / 100;
function splitParts(amount) {
  const total = Math.round(Number(amount) * 100), n = Math.max(1, Math.ceil(total / (PART_MAX * 100)));
  const whole = Math.floor(total / 100), cents = total - whole * 100, base = Math.floor(whole / n), extra = whole - base * n;
  return Array.from({ length: n }, (_, i) => ({ n: i + 1, amount: r2p(base + (i < extra ? 1 : 0) + (i === n - 1 ? cents / 100 : 0)) }));
}
// (an order whose myPOS page was made for its whole sum before the parts existed keeps that page, as before: a payment made
// on it is still found by its code)
// (an order marked whole, George's own test link of a sum above 990 lei, 29.11, keeps one page for its whole sum)
// OFF since 29.11 (George: „nu vreau în tranșe… vreau totul într-una”; his test link of 1.200 lei passed on the myPOS page, so
// the ~1.000 lei limit was not myPOS's: of the bigger carts, the clients opened the page and did not pay, one card was refused):
// every sum is one payment again. An order with a part already paid keeps its parts to the end. C360_SPLIT=1 turns them back on
const splitOn = () => process.env.C360_SPLIT === '1';
const splitOf = (o) => !!o && !o.whole && o.provider === 'requests' && Number(o.amount) > PART_MAX
  && (splitOn() || (Array.isArray(o.parts) && o.parts.some((x) => x && x.paidAt)))
  && !(o.request && o.request.code && !o.request.part && !(Array.isArray(o.parts) && o.parts.length));
// the order's parts (kept on it from its first page) and where she is: cur = the part to pay now (none: all paid)
function partsOf(o) {
  if (!splitOf(o)) return null;
  const parts = Array.isArray(o.parts) && o.parts.length ? o.parts : splitParts(o.amount);
  const i = parts.findIndex((x) => !x.paidAt), paid = parts.filter((x) => x.paidAt);
  const paidLei = r2p(paid.reduce((t, x) => t + Number(x.amount), 0));
  return { parts, i, cur: i < 0 ? null : parts[i], count: parts.length, paid: paid.length, paidLei, left: r2p(Number(o.amount) - paidLei) };
}
// what her page hears of the parts: the one to pay now (n of count, its sum), what is paid and what is left, every part's sum
const partWord = (P) => (P ? { n: P.cur ? P.cur.n : P.count, count: P.count, amount: P.cur ? P.cur.amount : 0, paid: P.paid, paidLei: P.paidLei, left: P.left, amounts: P.parts.map((x) => x.amount) } : undefined);
// the sum of the request asked now (its part's, else the order's)
const partAmount = (o, n) => { const P = partsOf(o); const x = P && P.parts[n - 1]; return x ? Number(x.amount) : NaN; };
// said to the desk with a part paid: what came in online and what is left
const partNote = (o) => { const P = partsOf(o); return P && P.paid ? ' A plătit deja online ' + P.paidLei + ' lei din ' + Number(o.amount) + ' (' + P.paid + ' din ' + P.count + ' tranșe), mai are ' + P.left + ' lei.' : ''; };
const S = { readJSON, writeJSON };
RQ.useStore(S); // myPOS's token and session kept in the store with their expiry (every instance)

// ------------------------------------------------------------------ the price list (treatments)
let PL = null;
function priceList() { if (!PL) PL = (require('./price-list.gen.json').items || []); return PL; }
const treatment = (id, city) => { const t = priceList().find((x) => x.id === id); return t && (!city || t.cities.includes(city)) ? t : null; };

// ------------------------------------------------------------------ the kinds
// quote({ ref, input, req }) → { amount, full, title, city, name, phone, bonusPct } | { error }
// paid(order) → anything (kept on the order as result); called once per paid order, again only if it threw
const KINDS = {
  booking: {
    async quote({ ref }) {
      const a = (await readJSON('data/appointments.json', [])).find((x) => x && x.id === ref);
      if (!a || a.createdBy !== 'site') return { error: 'not_found' };
      if (a.pay === 'online-paid' || a.paidOnline) return { error: 'already_paid' };
      if (a.pay !== 'online-pending' || a.payVia !== 'checkout' || !(Number(a.payAmount) > 0)) return { error: 'not_payable' };
      if (['anulata', 'concediu', 'finalizata'].includes(a.status)) return { error: 'cancelled' };
      return { amount: Number(a.payAmount), full: Number(a.amount) || 0, bonusPct: Number(a.payBonus) || 0, title: a.treatment || 'Programare', city: a.location || '', name: a.clientName || '', phone: a.clientPhone || '' };
    },
    async paid(o) {
      const BP = require('./booking-pay');
      const x = await BP.markPaid(o.ref, { amount: o.amount, ref: o.mypos.ref || o.id, at: o.mypos.at || o.paidAt, src: 'mypos-checkout', orderId: o.id }, 'myPOS');
      if (x) return { appt: o.ref, sale: x.sale && x.sale.id, msg: x.msg && (x.msg.sent || x.msg.dup) ? 'sent' : 'no' };
      // the booking didn't wait any more (cancelled meanwhile, or paid by another order): the money is in, the desk sees it
      const sale = await recordSale(o, 'Plată online, programarea nu mai aștepta plata');
      await ring(o, 'PLATĂ ONLINE DE VERIFICAT 💳', 'Programarea nu mai aștepta plata (anulată sau plătită deja). Vezi în myPOS și sun-o.');
      return { appt: o.ref, sale: sale.id, orphan: true };
    },
  },
  // the slip's online payment (23.11): the hour is held (booking-holds.js), she gives her name and phone on the payment
  // screen; paid → the booking is made from the hold, then paid like any booking (Încasări, WhatsApp, Purchase)
  hold: {
    async quote({ ref }) {
      const H = require('./booking-holds');
      const h = await H.get(ref);
      if (!h) return { error: 'not_found' };
      if (h.bookingId) return { error: 'already_paid' };
      if (!H.live(h)) return { error: 'expired' };
      const full = Number(h.svc && h.svc.price) || 0;
      if (!(full > 0)) return { error: 'not_payable' };
      const b = await bonusFor(h.svc);
      return { amount: b.amount, full, bonus: b, title: h.svc.title, city: h.city, name: (h.contact || {}).name || '', phone: (h.contact || {}).phone || '', src: h.src, cookie: h.cookie, app: h.app };
    },
    async paid(o) {
      const H = require('./booking-holds');
      const h = await H.get(o.ref);
      const c = (h && h.contact) || { name: o.name, phone: o.phone };
      if (!h || !c.phone) {
        const sale = await recordSale(o, 'fără programare');
        await ring(o, 'PLATĂ ONLINE DE VERIFICAT 💳', 'Plătit pe site, dar fără ' + (h ? 'telefon' : 'ora ținută') + '. Vezi în myPOS cine a plătit (comanda ' + o.id + ') și sun-o.');
        return { sale: sale.id, orphan: true };
      }
      let apptId = h.bookingId || ((await readJSON('data/appointments.json', [])).find((a) => a && a.holdId === h.id) || {}).id;
      // her hour passed before she paid (an order opened again from its message, 27.11): no booking in the past; the money in
      // Încasări and the desk calls her to choose the hour
      const startMs = h.date && h.time ? Date.parse(h.date + 'T' + h.time + ':00+02:00') : 0;
      if (!apptId && startMs && startMs < Date.now() + 60 * 60e3) {
        const sale = await recordSale(o, 'ora de ales');
        await ring(o, 'PLĂTIT ONLINE, ORA E DE ALES 💳', (c.name || 'O clientă') + ' a plătit ' + String(o.title || '').replace(/^Comandă online\s*[·:]\s*/, '') + ', ' + Math.round(o.amount) + ' lei. Ora aleasă (' + h.date.split('-').reverse().join('.') + ' ' + h.time + ') a trecut: sun-o să-și aleagă alta.');
        return { sale: sale.id, hourPassed: true };
      }
      if (!apptId) {
        const B = require('./booking');
        const r = await require('../booking').place({ cfg: await B.settings({ team: true }), city: h.city, svc: h.svc, date: h.date, time: h.time, name: c.name || 'Clientă site', phone: c.phone,
          page: h.page, src: h.src, cookie: h.cookie, ua: h.app, track: h.track, pay: 'online-pending', payAmount: o.amount, viaCheckout: true, paid: true, holdId: h.id, bonus: o.bonus,
          order: h.order, multi: h.multi, deposit: Number(h.deposit) > 0 && h.svc && Number(h.svc.price) > o.amount ? { paid: o.amount, total: Number(h.svc.price), rest: r2(Number(h.svc.price) - o.amount) } : null });
        if (!r || !r.entry) throw new Error('hold_booking_failed');
        apptId = r.entry.id;
        if (r.entry.overbooked) await ring(o, 'PLĂTITĂ ONLINE, ORA S-A OCUPAT ⚠️', (c.name || '') + ' a plătit ' + h.date + ' ' + h.time + ', dar ora s-a ocupat între timp. Sun-o să mutați ora.');
      }
      await H.patch(h.id, (x) => { if (x.bookingId === apptId) return false; x.bookingId = apptId; });
      const BP = require('./booking-pay');
      const x = await BP.markPaid(apptId, { amount: o.amount, ref: o.mypos.ref || o.id, at: o.mypos.at || o.paidAt, src: 'mypos-checkout', orderId: o.id }, 'myPOS');
      if (!x) {
        // not put on the booking (it doesn't wait for a payment any more, or the calendar kept changing): unless this order paid it already, the desk is told
        const a = (await readJSON('data/appointments.json', [])).find((y) => y && y.id === apptId);
        if (!(a && a.paidOnline && a.paidOnline.orderId === o.id)) await ring(o, 'PLATĂ ONLINE DE VERIFICAT 💳', (c.name || '') + ' a plătit ' + o.amount + ' lei pentru ' + h.date + ' ' + h.time + ', dar plata nu s-a trecut pe programare (comanda ' + o.id + '). Trece-o în Încasări și verifică programarea.');
      }
      return { appt: apptId, sale: x && x.sale && x.sale.id, msg: x && x.msg && (x.msg.sent || x.msg.dup) ? 'sent' : 'no' };
    },
  },
  offer: {
    async quote({ ref, input }) {
      const city = cityOf(input.city);
      if (!city) return { error: 'missing_city' };
      const offers = await require('./offers').loadOffers(readJSON, null);
      const o = offers.find((x) => x && x.key === ref && x.active && x.site !== false);
      if (!o || !(Number(o.priceNew) > 0)) return { error: 'not_found' };
      if (Array.isArray(o.locations) && o.locations.length && !o.locations.includes(CITY_KEY[city])) return { error: 'not_in_city' };
      const full = Number(o.priceNew), b = bonusOfOffer(o);
      return { amount: b.type === 'pct' ? bonusPrice(full, b.pct) : full, full, bonus: b, title: String(o.title || '').replace(/\s+/g, ' ').slice(0, 120), city };
    },
    async paid(o) { return prepaid(o); },
  },
  treatment: {
    async quote({ ref, input }) {
      const city = cityOf(input.city);
      if (!city) return { error: 'missing_city' };
      const t = treatment(ref, city);
      if (!t) return { error: treatment(ref) ? 'not_in_city' : 'not_found' };
      const b = await bonusOfTreatment();
      return { amount: b.type === 'pct' ? bonusPrice(t.price, b.pct) : t.price, full: t.price, bonus: b, title: t.title, city };
    },
    async paid(o) { return prepaid(o); },
  },
  // the site's shop (api/_lib/shop.js, 24.11): the cart the hold carries, priced there (Black Friday -50%, the gifts of its
  // steps); paid → the booking is made from the hold, then paid, exactly like 'hold'
  shop: {
    async quote({ ref, input }) { return require('./shop').payQuote({ ref, input }); },
    // with the Card de Sărbători in the cart (h.cart.cardOrder, api/_lib/shop.js payQuote): the card's share goes to the card
    // (payPaid: issued, her WhatsApp, its own row in Încasări), the rest to the booking (its row in Încasări), so the money is
    // counted once; both are safe to run again when one of them threw
    async paid(o) {
      const h = await require('./booking-holds').get(o.ref);
      // (the laser's packages, a stock of 30, 2.12: this order's counted, once)
      try { await require('./shop').epiMark(o.id, h && h.cart && h.cart.items); } catch (e) { console.error('shop epil stock:', o.id, e.message); }
      const cid = h && h.cart && h.cart.cardOrder;
      if (!cid) return KINDS.hold.paid(o);
      const C = cardModule();
      if (!C || typeof C.payPaid !== 'function') throw new Error('card_hook_missing');
      const r = C.byId(await readJSON(C.KEY, []), cid);
      if (!r) throw new Error('card_order_missing');
      const share = r2(r.amount);
      const a = await KINDS.hold.paid(Object.assign({}, o, { amount: r2(o.amount - share) }));
      const c = (h.contact || {});
      const x = await C.payPaid({ orderId: o.id, ref: cid, amount: share, currency: o.currency, myposRef: o.mypos.ref, method: o.mypos.method, at: o.mypos.at || o.paidAt, sandbox: !!o.sandbox, name: c.name || o.name || '', phone: c.phone || o.phone || '' });
      if (x && x.error) throw new Error('card_' + x.error);
      return Object.assign({}, a, { card: cid, cards: (x && x.cards) || [] });
    },
  },
  // the Card de Sărbători: its module (api/_lib/card-sarbatori.js, owned by the card's work) exports
  //   payQuote({ ref, input }) → { amount, title, city?, name?, phone? } | null     its own price and bonuses
  //   payPaid({ orderId, ref, amount, currency, myposRef, method, at, sandbox })     once per order, safe to call twice
  card: {
    async quote({ ref, input }) {
      const C = cardModule();
      if (!C || typeof C.payQuote !== 'function') return { error: 'card_not_ready' };
      const q = await C.payQuote({ ref, input: input || {} });
      if (!q || !(Number(q.amount) > 0)) return { error: (q && q.error) || 'not_found' };
      return { amount: r2(q.amount), full: r2(q.full || q.amount), bonusPct: 0, title: clip(q.title || 'Card de Sărbători', 120), city: cityOf(q.city), name: clip(q.name, 100), phone: clip(q.phone, 30), bonusText: clip(q.bonusText, 80) };
    },
    async paid(o) {
      const C = cardModule();
      if (!C || typeof C.payPaid !== 'function') throw new Error('card_hook_missing');
      return (await C.payPaid({ orderId: o.id, ref: o.ref, amount: o.amount, currency: o.currency, myposRef: o.mypos.ref, method: o.mypos.method, at: o.mypos.at || o.paidAt, sandbox: !!o.sandbox, name: o.name || '', phone: o.phone || '' })) || { ok: true };
    },
  },
  // a payment link of a set sum (the owner, 25.11: „vreau doar linkul de plată pentru 290 lei, trimite-mi tu”): made by Claude
  // on his word (api/lead-health.js ?paylink=), never from the site (it is not in api/pay.js KINDS); its sum and words are kept in
  // data/pay/custom.json. Paid: a row in Încasări and the desk is told, like a prepaid offer
  custom: {
    async quote({ ref }) {
      const l = (await readJSON('data/pay/custom.json', [])) || [];
      const c = l.find((x) => x && x.ref === ref);
      if (!c || !(Number(c.amount) >= 1)) return { error: 'not_found' };
      return { amount: r2(c.amount), full: r2(c.amount), bonusPct: 0, title: clip(c.title || 'Plată Centrul360', 120), city: cityOf(c.city) || '', ...(c.whole ? { whole: true } : {}) };
    },
    async paid(o) {
      // George's test of myPOS's limit (29.11, a link of 1.200 lei, ref test-…): his own money, not a sale; he hears it passed
      if (/^test-/.test(String(o.ref || ''))) {
        await ring(o, 'TEST LIMITĂ myPOS: PLATA A TRECUT 💳', 'Plata de test de ' + Math.round(o.amount) + ' lei a trecut pe pagina myPOS (comanda ' + o.id + '). Nu e trecută în Încasări.', true);
        return { test: true };
      }
      const sale = await recordSale(o, 'link de plată');
      await ring(o, 'PLĂTIT ONLINE PRIN LINK 💳', (o.name || 'O clientă') + ' a plătit ' + Math.round(o.amount) + ' lei prin linkul de plată (' + o.title + '). E în Încasări; trece-o la clienta potrivită.');
      return { sale: sale.id };
    },
  },
  // the package after the payment (the owner, 3.12): she paid one treatment in the shop and moves to its area's recommended
  // package, paying only the difference (api/_lib/shop.js upOffer: her own paid order, by its id and key, within 7 days, once).
  // ref = the paid order. Paid → the credit is taken on the paid order (once: a second upgrade paid for the same credit is a
  // double, the desk gives it back), a row in Încasări for the difference, the booking says „trecută la pachet” (its sum the
  // package's, its online payment the whole), the desk hears it, Meta the Purchase of the difference
  upgrade: {
    async quote({ ref, input }) { return require('./shop').upQuote({ ref, input: input || {} }); },
    async paid(o) {
      const u = o.upgrade || {}, from = u.from || o.ref;
      const x = await update(from, (y) => {
        if (y.upgrade && y.upgrade.orderId) return false;
        y.upgrade = { orderId: o.id, pack: u.pack || '', name: u.name || '', price: Number(u.price) || 0, credit: Number(u.credit) || 0, diff: r2(o.amount), paidAt: o.paidAt || nowISO() };
      });
      const sale = await recordSale(o, 'trecere la pachet, comanda plătită ' + from);
      if (!x || !x.upgrade || x.upgrade.orderId !== o.id) {
        await ring(o, 'TRECERE LA PACHET PLĂTITĂ DE DOUĂ ORI 💳', (o.name || 'O clientă') + ' a plătit diferența pentru pachet, dar creditul comenzii ' + from + ' era deja folosit (comanda ' + o.id + '). Verifică în myPOS și returnează-i ' + Math.round(o.amount) + ' lei.');
        return { sale: sale.id, double: true, from };
      }
      const h = await require('./booking-holds').get(x.ref);
      const apptId = (h && h.bookingId) || (x.result && x.result.appt) || '';
      const a = apptId ? await upgradeBooking(apptId, o, u, sale.id) : null;
      // (the laser's package: its stock counts it, once)
      try { await require('./shop').epiMark(o.id, [{ id: u.pack, qty: 1 }]); } catch (e) { console.error('upgrade epil stock:', o.id, e.message); }
      await ring(o, 'TRECUTĂ LA PACHET ' + ({ 'Timișoara': 'TM', Arad: 'AR' }[o.city] || '') + ' 💳', (o.name || 'O clientă') + ' a trecut la „' + (u.name || 'pachet') + '” (' + Math.round(Number(u.price) || 0) + ' lei): a plătit online încă ' + Math.round(o.amount) + ' lei, peste cei ' + Math.round(Number(u.credit) || 0) + ' plătiți deja.' + (a ? ' Programarea din ' + a.date + ' ' + (a.time || '') + ' rămâne; restul ședințelor le programezi tu.' : ' Nu am găsit programarea: sun-o să le programați.'));
      try {
        const capi = require('./meta-capi');
        await capi.soon(() => capi.laterEvent({ name: 'Purchase', eventId: 'purchase.upgrade.' + o.id, phone: o.phone, url: ((a && a.track) || {}).url, custom: { value: r2(o.amount) } }, (a && a.track) || {}));
      } catch (e) { console.error('upgrade capi:', e.message); }
      return { appt: apptId, sale: sale.id, from, pack: u.pack };
    },
  },
  // Integrări → myPOS → „Test 1 leu”: the first real payment before the site may use it
  test: {
    async quote({ ref }) {
      const t = (await readJSON(TEST, null)) || {};
      if (!t.orderRef || t.orderRef !== ref) return { error: 'not_found' };
      return { amount: 1, full: 1, bonusPct: 0, title: 'Test plată online Centrul360', city: '' };
    },
    async paid(o) {
      await (o.provider === 'requests' ? RQ : IPC).note(S, { testPassedAt: nowISO(), testOrder: o.id });
      await ring(o, 'TEST PLATĂ ONLINE REUȘIT 💳', 'Plata de 1 leu a trecut. Poți porni plata online pe site din Integrări → myPOS.', true);
      return { ok: true };
    },
  },
};
let CARD;
function cardModule() {
  if (CARD !== undefined) return CARD;
  try { CARD = require('./card-sarbatori'); } catch (e) { CARD = null; }
  return CARD;
}
// another module may add a kind the same way ({ quote, paid })
function registerKind(name, def) { if (/^[a-z]{3,20}$/.test(name) && def && def.quote && def.paid) KINDS[name] = def; }

// ------------------------------------------------------------------ what a paid offer / treatment leaves behind
async function recordSale(o, note) {
  const sales = await readJSON('data/sales.json', []);
  const had = sales.find((s) => s && s.payOrderId === o.id);
  if (had) return had;
  const entry = {
    id: crypto.randomUUID(), source: 'incasare', onlinePay: true, payOrderId: o.id, label: 'Plată online pe site', online: true,
    employeeId: 'site-pay', performedBy: '', clientId: '', client: o.name || '', clientPhone: o.phone || '',
    date: roDay(Date.parse(o.paidAt) || Date.now()), location: o.city || '', categories: [], category: '',
    treatment: o.title + (o.bonus && o.bonus.type === 'gift' ? ' · plătit online · cadou: ' + o.bonus.gift : o.bonusPct ? ' · plătit online, cu ' + o.bonusPct + '% reducere' : ' · plătit online'), amount: r2(o.amount), bookedAmount: 0, upsell: 0,
    ...(o.bonus && o.bonus.type === 'gift' ? { gift: o.bonus.gift } : {}),
    method: 'card', split: null, status: 'recorded', commission: 0, note: 'Online (myPOS) · comanda ' + o.id + (note ? ' · ' + note : ''),
    createdAt: nowISO(), decidedAt: null,
  };
  sales.push(entry);
  await writeJSON('data/sales.json', sales);
  return entry;
}
async function ring(o, title, text, ownerOnly, look) {
  try {
    const N = require('./notify');
    const ids = ownerOnly ? await N.adminIds(S) : await N.deskIds(S, o.city || '');
    await N.notifyMany(S, ids, Object.assign({ kind: 'money', tone: 'good', go: 'incasari', tag: 'pay-' + o.id, title: title + ' - ' + Math.round(o.amount) + ' lei', text: clip(text, 300) }, look || {}));
  } catch (e) { console.error('pay ring:', e.message); }
}
// an offer or a treatment paid before it is booked: Încasări, the desk calls her to pick the hour, Meta hears the Purchase
async function prepaid(o) {
  const sale = await recordSale(o, o.phone ? '' : 'fără telefon');
  await ring(o, 'PLĂTIT ONLINE ' + ({ 'Timișoara': 'TM', Arad: 'AR' }[o.city] || '') + ' 💳', (o.name || '') + ' · ' + o.title + ' · sun-o să-și aleagă ora');
  try {
    const capi = require('./meta-capi');
    await capi.soon(() => capi.laterEvent({ name: 'Purchase', eventId: 'purchase.pay.' + o.id, phone: o.phone, url: (o.track || {}).url, custom: { value: r2(o.amount) } }, o.track || {}));
  } catch (e) { console.error('pay capi:', e.message); }
  return { sale: sale.id };
}

// the booking of a paid shop order moved to a package (KINDS.upgrade): written only over the calendar as it was read, once
async function upgradeBooking(apptId, o, u, saleId) {
  for (let round = 0; round < 5; round++) {
    const { data: appts, etag } = await store.readJSONTagged('data/appointments.json', []);
    const a = (Array.isArray(appts) ? appts : []).find((x) => x && x.id === apptId);
    if (!a) return null;
    if (a.upgrade && a.upgrade.orderId === o.id) return a;
    const diff = r2(o.amount);
    a.upgrade = { orderId: o.id, pack: u.pack || '', name: u.name || '', inc: u.inc || '', price: Number(u.price) || 0, credit: Number(u.credit) || 0, diff, saleId, at: nowISO() };
    a.package = true;
    if (Number(u.price) > 0) a.amount = Number(u.price);
    a.treatment = clip((a.treatment || 'Programare') + ' · trecută la pachet: ' + (u.name || ''), 300);
    if (a.paidOnline) a.paidOnline = Object.assign({}, a.paidOnline, { amount: r2(Number(a.paidOnline.amount || 0) + diff), upgrade: { orderId: o.id, amount: diff, saleId } });
    a.note = clip('TRECUTĂ LA PACHET: ' + (u.name || '') + (u.inc ? ' (' + u.inc + ')' : '') + ', ' + (Number(u.price) || 0) + ' lei. Plătit online tot: ' + (Number(u.credit) || 0) + ' lei la comandă + ' + diff + ' lei diferența. Restul ședințelor le programează recepția' + (a.note ? ' · ' + a.note : ''), 900);
    a.updatedAt = nowISO();
    if (await store.writeJSONIf('data/appointments.json', appts, etag)) return a;
  }
  return null;
}

// ------------------------------------------------------------------ orders
async function readOrder(id) { return validId(id) ? store.readJSONTagged(docOf(id), null) : { data: null, etag: '' }; }
async function listEdit(path, fn, max) {
  for (let round = 0; round < 5; round++) {
    const { data, etag } = await store.readJSONTagged(path, []);
    const list = fn(Array.isArray(data) ? data : []);
    if (!list) return;
    if (await store.writeJSONIf(path, list.slice(-(max || 400)), etag, { quiet: true })) return;
  }
}
const openList = (fn) => listEdit(OPEN, fn);
const RETRY = 'data/pay-retry.json';
// change an order only over the version read; fn returns false to leave it
// (pre: the order as just read, { data, etag }: its first round needs no read; the order's file is ours alone, no live sync)
async function update(id, fn, pre) {
  for (let round = 0; round < 6; round++) {
    const { data, etag } = round === 0 && pre && pre.data && pre.etag ? { data: JSON.parse(JSON.stringify(pre.data)), etag: pre.etag } : await readOrder(id);
    if (!data) return null;
    if (fn(data) === false) return data;
    if (await store.writeJSONIf(docOf(id), data, etag, { quiet: true })) return data;
  }
  throw new Error('pay_order_busy');
}

// a new order: the real price from its kind; the params the embedded form and the wallets need
async function createOrder({ kind, ref, input, host, track }) {
  const K = KINDS[kind];
  if (!K) return { error: 'bad_kind' };
  ref = clip(ref, 120);
  if (!ref) return { error: 'missing_ref' };
  let [pv, q] = await Promise.all([provider(), K.quote({ ref, input: input || {} })]);
  // the admin's 1 leu test runs on the way being set up (the online store, before it is on for the site)
  if (kind === 'test' && pv && pv.next) pv = pv.next;
  if (!pv) return { error: 'off' };
  if (!q || q.error) return { error: (q && q.error) || 'not_found' };
  const amount = r2(q.amount);
  if (!(amount >= 1) || amount > 50000) return { error: 'bad_amount' };
  // a sum above PART_MAX goes through the online store, in one payment (George, 28.11: „cu integrarea ecom ar trebui să
  // meargă și peste 990”), once the store's 1 leu test has passed; the payment requests (the quick myPOS page) keep the
  // rest. The store refusing it (a limit of its own, not known yet): her page offers the same sum in tranches (input.split)
  if (bigToStore(pv, amount, kind, input)) pv = pv.next;
  // the store is the site's way and refused this sum: the same sum on the payment requests, in tranches
  else if (input && input.split && pv.name === 'embedded' && pv.alt && amount > PART_MAX) pv = pv.alt;
  // the card form did not load on her phone (myPOS slow or refusing, a blocker, a bad network): the myPOS page (28.11)
  else if (input && input.via === 'page' && pv.name === 'embedded' && pv.alt) pv = pv.alt;
  const c = pv.c;
  const name = clip(q.name || (input && input.name), 100).replace(/[<>]/g, ''), phone = clip(q.phone || (input && input.phone), 30);
  const id = 'C360-' + Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
  // the online store's way: the wallets' session and the lei account asked at once, while where she came from is looked up and the
  // order's files are written (17.12, George: „formularul de plată se încarcă foarte greu”): before, all of it one after another
  // (the order written, then the session, then two more writes of the order) before her card form could start loading
  const emb = pv.name === 'embedded' ? embeddedPrep(c, { id, kind, amount, title: clip(q.title, 120), host }) : null;
  const o = {
    id, key: crypto.randomBytes(16).toString('hex'), kind, ref, amount, full: r2(q.full || amount), bonusPct: q.bonus && q.bonus.type === 'pct' ? q.bonus.pct : q.bonusPct || 0,
    bonus: q.bonus ? { type: q.bonus.type, pct: q.bonus.pct || 0, gift: q.bonus.gift || '', line: q.bonus.line } : null, currency: 'RON',
    bonusText: clip(q.bonusText || (q.bonus && q.bonus.line) || '', 80),
    title: clip(q.title, 120), city: q.city || '', name, phone, status: 'open', ...(q.clinic > 0 ? { clinic: r2(q.clinic) } : {}),
    ...(input && input.notice && name && phone ? { consent: true, notice: { kind: clip(input.notice, 40), text: 'Îți trimitem confirmarea pe WhatsApp.', at: nowISO() } } : {}), createdAt: nowISO(), paidAt: '', mypos: {}, handled: false,
    sandbox: pv.sandbox, test: kind === 'test', track: track || null, provider: pv.name, ...(q.whole ? { whole: true } : {}),
    // the package after the payment (api/_lib/shop.js upQuote): what it moves to and the credit it takes, kept for its handler
    ...(kind === 'upgrade' && q.upgrade ? { upgrade: q.upgrade } : {}),
    // where she came from (the page's first touch of the visit, c360-pay.js): saved for the reports, never shown
    ...(kind === 'test' ? {} : { src: input && input.srcKeep && typeof input.srcKeep === 'object' ? input.srcKeep : await require('./booking').sourceSure(input && input.src && typeof input.src === 'object' ? input.src : q.src, (input && input.cookie) || q.cookie, (input && input.ua) || q.app, phone, readJSON) }),
  };
  // (the order's file once, with what the session and the account said)
  await Promise.all([
    emb ? emb.then((e) => { if (e.session.token) { o.wallet = true; if (e.info) o.walletInfo = e.info; } o.settle = e.settleMark; return writeJSON(docOf(id), o, { quiet: true }); }) : writeJSON(docOf(id), o, { quiet: true }),
    openList((l) => l.concat(Object.assign({ id, at: o.createdAt, amount }, kind === 'card' ? { ref } : {}))),
    kind === 'test' ? null : listEdit(INDEX, (l) => l.concat({ id, at: o.createdAt, kind }), 2000),
    kind === 'booking' ? noteBooking(ref, id) : null,
    // the 1 leu tests' orders, the last ten (Claude's sealed report, what=store, reads what myPOS says of each)
    kind === 'test' ? readJSON(TEST, null).then((t) => writeJSON(TEST, Object.assign({}, t || {}, { orders: ((t && t.orders) || []).concat(id).slice(-10) }), { quiet: true })).catch(() => {}) : null,
    kind === 'hold' || kind === 'shop' ? require('./booking-holds').patch(ref, (h) => { h.orderIds = (h.orderIds || []).concat(id).slice(-10); }) : null,
  ]);
  // the Partners way: the payment request is made once her name is known (action 'link'); its page opens in a new tab
  // canDeposit: a cart above 990 lei paid whole; refused, her page offers the 990 lei deposit (api/_lib/shop.js, George 29.11)
  if (pv.name === 'requests') return { ok: true, provider: 'requests', orderId: id, key: o.key, amount, full: o.full, bonusPct: o.bonusPct, bonus: o.bonus, bonusText: o.bonusText, title: o.title, sandbox: pv.sandbox, ...(splitOf(o) ? { parts: splitParts(amount).map((x) => x.amount) } : {}), ...(q.canDeposit ? { canDeposit: true } : {}) };
  const { session, walletsOn, settle, settleOk, notify } = await emb;
  // PaymentMethod 1: card only (myPOS, 23.12): no Click to Pay email and phone, no Mastercard script, so the card form loads
  // at once; Apple Pay and Google Pay are not touched by it
  return {
    ok: true, provider: 'embedded', orderId: id, key: o.key, amount, full: o.full, bonusPct: o.bonusPct, bonus: o.bonus, bonusText: o.bonusText, title: o.title, sandbox: !!c.sandbox,
    sessionToken: session.token, wallets: walletsOn && !!session.token,
    params: { sid: c.sid, ipcLanguage: 'ro', walletNumber: c.walletNumber, amount, currency: 'RON', orderID: id, urlNotify: notify,
      keyIndex: Number(c.keyIndex) || 1, PaymentMethod: 1, cartItems: [{ article: o.title, quantity: 1, price: amount, currency: 'RON' }], ...(settleOk ? { AccountSettlement: settle } : {}) },
  };
}
// what the online store's card form and wallets need from myPOS for a new order, asked together (createOrder):
// - the wallets' session (Apple Pay / Google Pay): signed, the sum fixed here. Without it the card form still works. Made only
//   when its button can show (APPLE_PAY on: the 1 leu test always, clients once one payment with it has passed on this store,
//   walletAt); otherwise one call to myPOS less (28.11)
// - the lei account the payment lands in, said outright (AccountSettlement): myPOS refused the store's payments with 83 „No
//   accounts” (28.11). Only an 11 digit number is sent (myPOS: N(11)); what was done is kept on the order (settleMark)
// Never throws: a failure of either leaves it out, as before
function embeddedPrep(c, { id, kind, amount, title, host }) {
  const notify = process.env.PAY_NOTIFY_URL || 'https://' + (host || 'www.centrul360.com') + '/api/pay-notify';
  const walletsOn = APPLE_PAY && (kind === 'test' || !!c.walletAt);
  const sessionP = walletsOn
    ? IPC.sessionCreate(c, { orderId: id + WALLET, amount, title, notify }).catch((e) => { console.error('pay session:', e.code, e.message); return { token: '', expires: '' }; })
    : Promise.resolve({ token: '', expires: '' });
  const settleP = Promise.resolve().then(() => require('./mypos').settleAccount(S)).then((v) => (typeof v === 'string' ? v : ''), (e) => { console.error('pay settle:', e.code || 'failed', e.status || ''); return ''; });
  return Promise.all([sessionP, settleP]).then(([session, settle]) => {
    const settleOk = /^\d{11}$/.test(settle);
    return { session, walletsOn, settle, settleOk, notify, info: session.token && kind === 'test' ? walletInfoOf(session.token) : '', settleMark: settleOk ? 'sent' : settle ? 'len' + settle.length : 'none' };
  });
}
// the booking remembers its orders (the Calendar can show them; a second paid order is a double payment)
async function noteBooking(apptId, orderId) {
  for (let round = 0; round < 4; round++) {
    const { data: appts, etag } = await store.readJSONTagged('data/appointments.json', []);
    const a = appts.find((x) => x && x.id === apptId);
    if (!a) return;
    a.payOrders = (a.payOrders || []).concat(orderId).slice(-10);
    if (await store.writeJSONIf('data/appointments.json', appts, etag)) return;
  }
}

// myPOS's signed word that an order is paid. info: { amount, currency, ref, method, at }, src: 'notify' | 'status'.
// → { ok, dup } | { unknown } | { mismatch } | { double }
async function markPaid(orderId, info, src, opts) {
  const first = (await readOrder(orderId)).data;
  if (!first) return { unknown: true };
  const same = Math.abs(Number(info.amount) - Number(first.amount)) < 0.005 && String(info.currency || 'RON').toUpperCase() === 'RON';
  if (!same) {
    // a sum that isn't the order's (the embedded form's sum was changed in the browser): never paid; the desk looks
    if (first.status === 'open') {
      await update(orderId, (o) => { if (o.status !== 'open') return false; Object.assign(o, { status: 'mismatch', mypos: { ref: clip(info.ref, 80), method: clip(info.method, 20), src, at: clip(info.at, 40), amount: Number(info.amount) || 0, currency: clip(info.currency, 3) } }); });
      await openList((l) => l.filter((x) => x.id !== orderId));
      await ring(first, 'PLATĂ ONLINE CU ALTĂ SUMĂ ⚠️', 'myPOS a încasat ' + info.amount + ' ' + (info.currency || '') + ' în loc de ' + first.amount + ' lei (comanda ' + orderId + '). Nu e trecută ca plătită; vezi în myPOS.', true);
    }
    return { mismatch: true };
  }
  // a booking already paid by another order: this second payment is a double (the notify answers so that myPOS reverses it)
  if (first.status === 'open' && (first.kind === 'booking' || first.kind === 'hold' || first.kind === 'shop')) {
    let apptRef = first.ref;
    if (first.kind === 'hold' || first.kind === 'shop') { const h = await require('./booking-holds').get(first.ref); apptRef = h && h.bookingId; }
    const a = apptRef && (await readJSON('data/appointments.json', [])).find((x) => x && x.id === apptRef);
    if (a && a.paidOnline && a.paidOnline.orderId && a.paidOnline.orderId !== orderId) {
      await update(orderId, (o) => { if (o.status !== 'open') return false; Object.assign(o, { status: 'failed', failWhy: 'double', mypos: { ref: clip(info.ref, 80), src, at: clip(info.at, 40) } }); });
      await openList((l) => l.filter((x) => x.id !== orderId));
      // the desk is told (25.11, the audit): on the request way nothing sends the money back by itself
      try { await ring(first, 'PLATĂ DUBLĂ DE VERIFICAT 💳', (first.name || 'O clientă') + ' a plătit de două ori aceeași programare (' + first.amount + ' lei, comanda ' + orderId + '). Verifică în myPOS și returnează a doua plată.'); } catch (e) { /* told on the next sweep */ }
      return { double: true };
    }
  }
  let mine = false;
  // paid with Apple Pay: the wallets' session pays under id + '-w' (createOrder; the notification says it in info.wallet)
  const viaWallet = !!info.wallet || String(info.orderId || '').endsWith(WALLET);
  const o = await update(orderId, (x) => {
    if (x.status === 'paid') return false;
    if (!['open', 'expired', 'failed'].includes(x.status) || x.failWhy === 'double') return false;
    Object.assign(x, { status: 'paid', paidAt: nowISO(), mypos: { ref: clip(info.ref, 80), payRef: clip(info.payRef, 80), method: clip(info.method, 20), src, at: clip(info.at, 40), ...(viaWallet ? { wallet: true } : {}) } });
    mine = true;
  });
  if (!o || o.status !== 'paid') return { ok: false, status: o && o.status };
  // the store's first Apple Pay payment: from now on its clients see the button too
  if (mine && viaWallet && o.provider === 'embedded') { try { const c = await IPC.load(S); if (IPC.ready(c) && !c.walletAt) await IPC.note(S, { walletAt: nowISO(), walletOrder: o.id }); } catch (e) { console.error('pay walletAt:', e.message); } }
  if (mine) {
    await openList((l) => l.filter((x) => x.id !== orderId));
    await listEdit(PAID, (l) => l.concat({ id: orderId, amount: o.amount, at: o.paidAt, refs: [o.mypos.ref, o.mypos.payRef, o.request && o.request.code].filter(Boolean) }).slice(-300));
  }
  if (o.handled) return { ok: true, dup: !mine };
  // the handler, once: the one who marked it paid runs it; a later call only when it failed before (handled stays false)
  const lock = mine ? await store.createOnce('data/pay/run-' + orderId + '-1', nowISO()) : false;
  if (!lock && !(await retryLock(o))) return { ok: true, dup: true };
  const run = async () => {
    await runHandler(orderId);
    // the gift promised by the win-back message (api/_lib/pay-winback.js, 27.11): her booking's note, the desk told
    await require('./pay-winback').onPaid(orderId).catch((e) => console.error('pay winback gift:', e.message));
  };
  // myPOS's notification waits for our „OK” and gives the payment back without it (28.11): it hears „paid” as soon as the
  // order is; the booking, the desk's ring and the gift follow at once (a failed run is run again by the clock: retryLock)
  if (opts && opts.quick) { later(run()); return { ok: true, dup: !mine }; }
  await run();
  return { ok: true, dup: !mine };
}
async function retryLock(o) {
  if (o.handled || !o.paidAt || Date.now() - Date.parse(o.paidAt) < 90e3) return false; // the first run may still be on its way
  const n = (Number(o.tries) || 1) + 1;
  if (n > 8) return false;
  return store.createOnce('data/pay/run-' + o.id + '-' + n, nowISO());
}
async function runHandler(orderId) {
  const o = (await readOrder(orderId)).data;
  if (!o || o.status !== 'paid' || o.handled) return;
  let result, err = '';
  try { result = await KINDS[o.kind].paid(o); } catch (e) { err = String(e.message || e).slice(0, 200); console.error('pay handler', o.kind, orderId, err); }
  await update(orderId, (x) => {
    x.tries = (Number(x.tries) || 1) + (err ? 1 : 0);
    if (err) { x.handlerError = err; return; }
    Object.assign(x, { handled: true, handledAt: nowISO(), result: result && typeof result === 'object' ? result : { ok: true } });
    delete x.handlerError;
  });
  await listEdit(RETRY, (l) => (err ? (l.includes(orderId) ? null : l.concat(orderId)) : l.includes(orderId) ? l.filter((x) => x !== orderId) : null));
  // paid, but what follows the payment failed (25.11, the audit): said the first time, and when the retries end
  if (err) {
    const n = (Number(o.tries) || 1) + 1;
    if (n === 2 || n >= 8) try { await ring(o, n >= 8 ? 'PLATĂ ONLINE NEPROCESATĂ ⚠️' : 'PLATĂ ONLINE, DE VERIFICAT ⚠️', (o.name || 'O clientă') + ' a plătit ' + o.amount + ' lei online (' + (o.title || o.kind) + ', comanda ' + orderId + '), dar ' + (n >= 8 ? 'programarea sau încasarea nu s-a putut face. Fă-le de mână și sun-o.' : 'pasul de după plată a dat eroare (' + err + '). Reîncerc singur; verifică în Calendar.')); } catch (e) { /* the next run says it */ }
  }
}

// one part of a split order paid (its request: Paid, for its part's sum): kept on the order, its money on the paid list (the
// card's own matching and the „probable” scan never take it for something else), the next part's page made when she opens it.
// The last part pays the order, for its whole sum (markPaid). → { last, order } | { none }
async function partPaid(orderId, st) {
  let mine = false, last = false;
  const o = await update(orderId, (x) => {
    if (x.status !== 'open' || !x.request || Number(x.request.part) !== Number(st.part)) return false;
    const P = partsOf(x);
    if (!P) return false;
    x.parts = P.parts;
    const p = x.parts[st.part - 1];
    if (!p || p.paidAt) return false;
    Object.assign(p, { paidAt: nowISO(), ref: clip(st.ref, 80), code: p.code || x.request.code });
    x.partsPaid = x.parts.filter((q) => q.paidAt).length;
    last = x.partsPaid === x.parts.length;
    // the next part gets its own page when she opens it (the last keeps its request: markPaid notes it)
    if (!last) { delete x.request; delete x.requestTried; delete x.refusedAt; delete x.refusedTold; }
    x.activityAt = nowISO();
    mine = true;
  });
  if (!mine) {
    const P = partsOf(o);
    return P && !P.cur ? { last: true, order: o } : { none: true, order: o };
  }
  // every part's money on the paid list under its own sum (the last one too: the order's entry markPaid adds carries the whole
  // sum, which no single payment in myPOS has), so the sum matchers never take a part for another order's payment
  const p = o.parts[st.part - 1];
  await listEdit(PAID, (l) => l.concat({ id: orderId + '-t' + st.part, amount: Number(p.amount), at: p.paidAt, refs: [p.ref, p.code].filter(Boolean) }).slice(-300));
  return { last, order: o };
}
// a request's word about a split order's part → the order's own word: a part paid and more left („part”), or the whole sum
async function settlePart(orderId, st) {
  const pp = await partPaid(orderId, st);
  if (pp.last) return { st: Object.assign({}, st, { amount: Number(pp.order.amount), orderId }) };
  return { part: partWord(partsOf(pp.order)) };
}

// she says the payment went through (the form's onSuccess): myPOS is asked (signed answer), never believed on her word
async function check(orderId, key) {
  const { data: o } = await readOrder(orderId);
  if (!o || !key || !safeEq(o.key, key)) return { error: 'not_found' };
  if (o.status === 'paid') return { paid: true, status: 'paid', handled: !!o.handled, kind: o.kind };
  if (o.status !== 'open') return { paid: false, status: o.status };
  // a card sent to its own PayLink: paid when the card's record says so (its payment is matched there)
  if (o.kind === 'card' && o.fallback) { const C = cardModule(); const r = C && C.KEY && C.byId ? C.byId(await readJSON(C.KEY, []), String(o.ref || '')) : null; if (r && r.status === 'platit') return { paid: true, status: 'paid', via: 'paylink', kind: o.kind }; }
  let st = null;
  try {
    if (o.provider === 'requests') { const r = await rqActive(); if (!r) return { paid: false, status: 'open' }; st = await askRequest(r, await recoverRequest(r, o)); }
    else { const c = await IPC.load(S); if (!IPC.ready(c)) return { paid: false, status: 'open' }; st = await askBoth(c, o); }
  } catch (e) { await rqFail(e); return { paid: false, status: 'open', error: e.code || 'mypos_failed' }; }
  if (st && st.status === 1 && fits(o, st)) {
    if (st.part) { const sp = await settlePart(orderId, st); if (sp.part) return { paid: false, status: 'open', part: sp.part, partPaid: true }; st = sp.st; }
    const r = await markPaid(orderId, st, 'status'); return { paid: !!r.ok, status: r.ok ? 'paid' : r.double ? 'double' : 'open', kind: o.kind };
  }
  if (st && (st.status === 3 || st.status === 4) && baseOf(st.orderId) === o.id) return { paid: false, status: 'failed' };
  // the payment did not pass on myPOS's page (the bank, or a limit: only the myPOS app says which; she can try again there):
  // her page tells her, and what to do
  const part = partWord(partsOf(o));
  if (st && st.raw === 'Failed') { later(refused(o)); return { paid: false, status: 'open', refused: true, part }; }
  // the money is in the account already, myPOS's word about the order not yet: her page says it is being confirmed
  if (o.probable) return { paid: false, status: 'open', confirming: true, part };
  return { paid: false, status: 'open', part };
}
// myPOS's answer about an order is about this order, for its sum, in lei (else it is not taken: a made-up answer of the test
// environment, or a sum changed in the browser, which its notification reports and reverses)
const fits = (o, st) => baseOf(st.orderId) === o.id && Math.abs(Number(st.amount) - (st.part ? partAmount(o, st.part) : Number(o.amount))) < 0.005 && String(st.currency).toUpperCase() === 'RON';
// the card's id first, then the wallets' one: the answer that is a payment of this order, else the card's answer
async function askBoth(c, o) {
  const a = await IPC.paymentStatus(c, o.id);
  if (a && a.status === 1 && fits(o, a)) return a;
  if (!o.wallet) return a; // no Apple Pay session was made for it (createOrder marks the order wallet): one question to myPOS, not two
  const w = await IPC.paymentStatus(c, o.id + WALLET).catch(() => null);
  return w && w.status === 1 && fits(o, w) ? w : a;
}
const safeEq = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// the payment screen's name and phone (and the WhatsApp consent), saved on the order (and its held hour) before she pays
const normalizePhone = (p) => require('./clients').normalizePhone(p);
async function contact(orderId, key, input) {
  const pre = await readOrder(orderId), o = pre.data;
  if (!o || !key || !safeEq(o.key, key)) return { error: 'not_found' };
  if (o.status !== 'open') return { error: 'not_open' };
  const name = clip(String(input.name || '').replace(/[<>]/g, ''), 100);
  let phone = normalizePhone(clip(input.phone, 30));
  if (/^7\d{8}$/.test(phone)) phone = '0' + phone;
  if (name.length < 2) return { error: 'missing_name' };
  if (!/^07\d{8}$/.test(phone) && !/^[1-9]\d{10,14}$/.test(phone)) return { error: 'bad_phone' };
  // the WhatsApp confirmation and reminders serve the booking or purchase itself (transactional, 23.11): she is told so on the
  // payment screen („Îți trimitem confirmarea pe WhatsApp.”); the notice she saw is kept on the order
  if (!(input.consent === true || input.consent === 'true' || input.notice)) return { error: 'missing_consent' };
  const notice = { kind: clip(input.notice || 'consent', 40), text: input.notice ? 'Îți trimitem confirmarea pe WhatsApp.' : 'acord bifat', at: nowISO() };
  // already booked that day (the same rule as the form), or the same treatment already paid online (bookedBefore)
  let holdPatch = null;
  const bb = await bookedBefore(o, phone);
  if (bb && bb.error) return { error: bb.error, at: bb.at };
  if (bb && bb.h) holdPatch = require('./booking-holds').patch(bb.h.id, (x) => { x.contact = { name, phone, consent: true, notice, at: nowISO() }; });
  // (the same name and phone already on the order, from its making: nothing to write). A card's order hands them to the
  // card once per phone (cardContact): two calls at once (the screen and the tap's tab) never make two leads
  const card = o.kind === 'card';
  const same = o.name === name && o.phone === phone && o.consent === true && (!card || o.cardContact === phone);
  let fire = false;
  const [saved] = await Promise.all([same ? o : update(orderId, (x) => {
    fire = false;
    if (x.status !== 'open') return false;
    if (card && x.cardContact !== phone) { x.cardContact = phone; fire = true; } else if (x.name === name && x.phone === phone && x.consent === true) return false;
    Object.assign(x, { name, phone, consent: true, notice, activityAt: nowISO() });
  }, pre), holdPatch]);
  // the card's order gets them too (it was made without them: the card block asks nothing, 24.11): after the answer, off
  // the tap's way (its list, the lead, the desk's notice)
  if (fire) later((async () => { const C = cardModule(); if (C && typeof C.payContact === 'function') await C.payContact({ ref: o.ref, name, phone }); })());
  return { ok: true, _order: saved };
}
// a booking or payment she already has, for an order of the online store or a held hour (2.12, George: „dacă sunt buguri
// rezolvă-le”): 29.11 one cart was paid twice from one phone, the second checkout a new hold that markPaid's „double” check
// never sees, and a device that remembered her name skipped contact()'s same-day rule (pay-go goes straight to link()).
// So contact() AND link() (the one place that makes a myPOS page: the payment screen, pay-go, the win-back) ask here:
//   has_booking: another booking of hers that day (the form's rule)
//   paid_before: the same treatment paid online in the last 24 hours on another hold
// Her own hold's booking never counts (a sum paid in parts books at its first part). → null | { h } | { error, at, h }
// 3.12, George: „hai să nu mai blocăm plăți”: nothing stops a payment any more (BLOCK false); the checks stay for when he wants them
const BLOCK = false;
async function bookedBefore(o, phone) {
  if (!o || !(o.kind === 'hold' || o.kind === 'shop') || !phone) return null;
  if (!BLOCK) return { h: await require('./booking-holds').get(o.ref) };
  const [h, appts] = await Promise.all([require('./booking-holds').get(o.ref), readJSON('data/appointments.json', [])]);
  if (!h) return null;
  const d9 = (p) => String(p || '').replace(/\D/g, '').slice(-9);
  const k = d9(phone);
  const hers = (a) => a && d9(a.clientPhone) === k && !['anulata', 'concediu'].includes(a.status) && a.holdId !== h.id && a.id !== h.bookingId;
  const at = (a) => ({ date: a.date, time: a.time, location: a.location });
  const title = h.svc && h.svc.title;
  // the same treatment that day only (3.12: a client with a booking that day tried 6 times to pay another treatment, Hidratare,
  // and was stopped each time; another treatment the same day is a sale, the desk fits it in)
  const same = (appts || []).find((a) => hers(a) && a.date === h.date && (!title || !a.treatment || a.treatment === title));
  if (same) return { error: 'has_booking', at: at(same), h };
  const dup = title && (appts || []).find((a) => hers(a) && (a.paidOnline || a.pay === 'online-paid') && a.treatment === title && Date.now() - Date.parse(a.createdAt || 0) < 24 * 3600e3);
  if (dup) return { error: 'paid_before', at: at(dup), h };
  return { h };
}
// the name and phone, then at once the order's myPOS page (one call from the payment screen: the page is ready ~1 s after)
async function contactLink(orderId, key, input) {
  const c = await contact(orderId, key, input);
  if (c.error) return c;
  const o = c._order;
  if (!o || o.provider !== 'requests' || o.status !== 'open') return { ok: true };
  const l = await link(orderId, key, { data: o });
  return l.ok ? { ok: true, url: l.url } : { ok: true, linkError: l.error, status: l.status || 0 };
}

// the Partners way: the order's payment request (made once, kept), with the name she gave → { url }
// An open order of the online store whose payment is asked for by its link (the win-back message's page, api/_lib/pay-winback.js
// go): the link is a myPOS page of the payment requests, so the order takes that way from here (28.11). Null: not possible.
async function toRequests(orderId) {
  const r = await rqActive().catch(() => null);
  if (!r || r.error) return null;
  return update(orderId, (x) => { if (x.status !== 'open' || x.provider !== 'embedded') return false; x.provider = 'requests'; x.viaLink = nowISO(); });
}
async function link(orderId, key, pre) {
  if (!pre || !pre.data) pre = await readOrder(orderId);
  const o = pre.data;
  if (!o || !key || !safeEq(o.key, key)) return { error: 'not_found' };
  if (o.provider !== 'requests') return { error: 'bad_provider' };
  if (o.status === 'paid') return { error: 'already_paid' };
  if (o.status !== 'open') return { error: 'not_open' };
  if (o.phone) { const bb = await bookedBefore(o, o.phone); if (bb && bb.error) return { error: bb.error, at: bb.at }; }
  if (o.request && o.request.code && o.request.url) return { ok: true, url: o.request.url, part: partWord(partsOf(o)) };
  if (['hold', 'shop', 'offer', 'treatment'].includes(o.kind) && !o.phone) return { error: 'missing_contact' };
  const r = await rqActive();
  if (!r || r.error) return { error: 'off' };
  // a sum above PART_MAX: the request of the part to pay now (its own booking text and sum)
  const P = partsOf(o);
  if (P && !P.cur) return { error: 'already_paid' };
  const bt = P ? o.id + '-t' + P.cur.n : o.id, due = P ? Number(P.cur.amount) : Number(o.amount);
  // one request per order, saved before its page is given out: a request made before for this order (its answer lost, a
  // second tap) is found by the order id in its booking text and used again; a new one only when there is none
  let req = null;
  try {
    if (o.requestTried) req = (await RQ.findByOrder(r, bt)).find((x) => !['Expired', 'Cancelled'].includes(x.status) && Math.abs(x.amount - due) < 0.005) || null;
    if (!req) {
      // „tried” noted while myPOS makes it (a lost answer is then looked for by the order id, never made twice)
      const tried = update(orderId, (x) => { x.requestTried = nowISO(); if (P && !x.parts) x.parts = P.parts; }, pre.etag ? pre : null).catch((e) => console.error('pay tried:', e.message));
      try { req = await RQ.create(r, { orderId: bt, amount: due, title: P ? 'Tranșa ' + P.cur.n + ' din ' + P.count + ' · ' + o.title : o.title, clientName: o.name }); } finally { await tried; }
    }
  } catch (e) {
    console.error('pay link:', e.code, e.status, e.message);
    // what myPOS answered, kept on the order (the diagnostics read it): the code, the HTTP status, myPOS's words
    later(Promise.all([rqFail(e), update(orderId, (x) => { x.linkError = { code: e.code || 'mypos_failed', status: e.status || 0, message: String(e.message || '').slice(0, 300), at: nowISO() }; })]));
    return { error: e.code || 'mypos_failed', status: e.status || 0, message: e.message || '' };
  }
  const saved = await update(orderId, (x) => {
    delete x.linkError;
    if (x.request && x.request.code) return;
    x.request = Object.assign({ code: req.code, url: req.url, at: nowISO() }, P ? { part: P.cur.n } : {});
    if (P) { if (!x.parts) x.parts = P.parts; x.parts[P.cur.n - 1] = Object.assign({}, x.parts[P.cur.n - 1], { code: req.code, at: nowISO() }); }
  });
  if (!saved || !saved.request || !saved.request.code || !saved.request.url) return { error: 'mypos_failed', message: 'cererea nu s-a putut salva' };
  return { ok: true, url: saved.request.url, part: partWord(partsOf(saved)) };
}
const rqActive = async () => { const pv = await provider(); return pv && pv.name === 'requests' ? pv.c : await RQ.active(S); };
// a card whose myPOS page could not be made: the card's own PayLink (made by the owner in myPOS, one per card), only when
// it asks the very sum of the order; the card's record is told (its payment is then matched by the sum, as before)
async function cardFallback(orderId, key) {
  const { data: o } = await readOrder(orderId);
  if (!o || !key || !safeEq(o.key, key) || o.kind !== 'card' || o.status !== 'open') return null;
  const C = cardModule();
  if (!C || typeof C.onlinePay !== 'function' || typeof C.byId !== 'function' || !C.KEY) return null;
  try {
    const list = await readJSON(C.KEY, []);
    const r = C.byId(list, String(o.ref || ''));
    if (!r || r.status === 'platit') return null;
    const op = await C.onlinePay(r.tier);
    if (!op || !op.link || !/^https:\/\//.test(op.link) || Math.abs(Number(op.amount) - Number(o.amount)) >= 0.01) return null;
    if (r.checkout && !r.checkout.paylink) { r.checkout.paylink = nowISO(); await writeJSON(C.KEY, list); }
    await update(o.id, (x) => { x.fallback = { at: nowISO(), kind: 'paylink' }; }).catch(() => {});
    return op.link;
  } catch (e) { console.error('pay card fallback:', e.message); return null; }
}
// what the page saw (the tap, the tab, an error code), kept on the order for the diagnostics: no names, no phones
// where she heard of us, asked on her done screen after the booking (George 13.12: „da, pune întrebarea după programare”; a Google
// search can follow an ad seen on Instagram, so the source the site sees is only the last step): one tap, kept on her order beside
// that source (the reports read both); tapped again, the last answer stays
const HEARD = ['instagram', 'facebook', 'google', 'prietena', 'altceva'];
async function heard(orderId, key, answer) {
  const a = String(answer || '');
  if (!HEARD.includes(a)) return { error: 'bad_answer' };
  const { data: o } = await readOrder(orderId);
  if (!o || !key || !safeEq(o.key, key)) return { error: 'not_found' };
  await update(orderId, (x) => { x.heard = { answer: a, at: nowISO() }; });
  return { ok: true };
}
async function trace(orderId, key, step, code) {
  const { data: o } = await readOrder(orderId);
  if (!o || !key || !safeEq(o.key, key)) return { error: 'not_found' };
  await update(orderId, (x) => { x.activityAt = nowISO(); x.trace = (x.trace || []).concat({ at: nowISO(), step: clip(step, 30).replace(/[^\w:-]/g, ''), code: clip(code, 40).replace(/[^\w:.-]/g, '') }).slice(-25); });
  return { ok: true };
}
// an open order of the Partners way without a saved code (its request made, the answer lost): found again at myPOS
async function recoverRequest(r, o) {
  if (o.request && o.request.code) return o;
  const P = partsOf(o);
  if (P && !P.cur) return o;
  const bt = P ? o.id + '-t' + P.cur.n : o.id, due = P ? Number(P.cur.amount) : Number(o.amount);
  const found = (await RQ.findByOrder(r, bt)).find((x) => Math.abs(x.amount - due) < 0.005) || null;
  if (!found) return o;
  const saved = await update(o.id, (x) => { if (x.request && x.request.code) return false; x.request = Object.assign({ code: found.code, url: found.url, at: nowISO(), recovered: true }, P ? { part: P.cur.n } : {}); if (P && !x.parts) x.parts = P.parts; });
  return saved || o;
}
// what myPOS says of the order's payment request, as the embedded way's answer (status 1 paid, 3 failed, 4 gone)
async function askRequest(r, o) {
  if (!o.request || !o.request.code) return null;
  const st = await RQ.status(r, o.request.code);
  const map = { Paid: 1, Pending: 2, Seen: 2, Failed: 2, Expired: 4, Cancelled: 4 }; // a failed try can be tried again on the same page
  const part = Number(o.request.part) || 0, bt = part ? o.id + '-t' + part : o.id;
  return { orderId: st.bookingText === bt ? o.id : st.bookingText, status: map[st.status] || 0, amount: st.amount, currency: st.currency, ref: o.request.code, method: 'request', at: nowISO(), raw: st.status, part };
}

// what myPOS says now of one order's payment request (read only; the diagnostics): { status, amount, currency } or null
async function requestState(orderId) {
  const { data: o } = await readOrder(orderId);
  if (!o || !o.request || !o.request.code) return null;
  const r = await RQ.active(S);
  if (!r || r.error) return { error: 'off' };
  const st = await RQ.status(r, o.request.code);
  return { status: st.status, amount: st.amount, currency: st.currency, booking: st.bookingText === o.id };
}

// she gives up paying online: the booking goes back to „plătesc în clinică” at the full price (only while nothing was paid)
async function toClinic(orderId, key, opts) {
  const { data: o } = await readOrder(orderId);
  if (!o || !key || !safeEq(o.key, key) || !['booking', 'hold', 'shop'].includes(o.kind)) return { error: 'not_found' };
  if (o.status === 'paid') return { error: 'paid' };
  if (Number(o.partsPaid) > 0) return { error: 'paid' }; // a part of it paid online already: the desk settles the rest
  if (o.kind === 'shop') return shopToClinic(o, opts);
  if (o.kind === 'hold') {
    // nothing was booked yet: the held hour is let go (the slip books it at the clinic with her name and phone)
    await require('./booking-holds').release(o.ref);
    await update(orderId, (x) => { if (x.status !== 'open') return false; x.status = 'expired'; x.failWhy = 'clinic'; });
    await openList((l) => l.filter((x) => x.id !== orderId));
    return { ok: true };
  }
  for (let round = 0; round < 5; round++) {
    const { data: appts, etag } = await store.readJSONTagged('data/appointments.json', []);
    const a = appts.find((x) => x && x.id === o.ref);
    if (!a) return { error: 'not_found' };
    if (a.paidOnline || a.pay === 'online-paid') return { error: 'paid' };
    Object.assign(a, { pay: 'clinic', updatedAt: nowISO() });
    delete a.payAmount; delete a.payVia; delete a.payBonus;
    a.note = String(a.note || '').replace(/\s*·\s*Plată online [^·]*/g, '');
    if (await store.writeJSONIf('data/appointments.json', appts, etag)) break;
  }
  await update(orderId, (x) => { if (x.status !== 'open') return false; x.status = 'expired'; x.failWhy = 'clinic'; });
  await openList((l) => l.filter((x) => x.id !== orderId));
  return { ok: true };
}
// The cart's last resort (the owner, 4.12: „Rezerv acum, plătesc la clinică”, never shown by default: only after her card was
// refused or failed, or she sat 3 minutes on the payment she started; v2/shop.js): the hour she held becomes a booking now,
// unpaid, to pay at the clinic. At the clinic she pays the usual price (the cart's full price, as the slip's „plătesc în
// clinică” and toClinic above: the online price is for paying online); with the pay step with two ways (George 4.12 ~13:10,
// api/_lib/pay-two.js: the clinic option shown next to the online one, opts.chosen) the offer's price, while the offer runs.
// Once per hold (two taps: one books); her name and phone
// are the ones the payment screen saved; dry: the same checks, nothing booked. → { ok, booked, date, time, city, amount } | { error: 'missing_contact' | 'taken' |
// 'expired' | 'not_found' | 'paid' | 'busy' }
async function shopToClinic(o, opts) {
  if (!['open', 'expired'].includes(o.status) || (o.failWhy && !['clinic', 'no_request'].includes(o.failWhy))) return { error: 'not_found' };
  const H = require('./booking-holds');
  const h = await H.get(o.ref);
  if (!h || !h.cart || !h.svc) return { error: 'not_found' };
  // the pay step with two ways (George, 4.12 ~13:10; api/_lib/pay-two.js): while the offer runs, at the clinic she pays the offer
  // price too (the order's own). Only where it is on (the /v2/ preview until it goes live); elsewhere the usual price
  const offer = require('./pay-two').clinicPrice(o, h);
  const amount = offer != null ? offer : r2(Number(h.svc.old) > 0 ? h.svc.old : h.svc.price);
  const said = { ok: true, booked: true, date: h.date, time: h.time, city: h.city, amount, ...(offer != null ? { offer: true, full: r2(Number(h.svc.old) > 0 ? h.svc.old : amount) } : {}) };
  if (h.bookingId) return h.clinic ? said : { error: 'paid' };
  const c = h.contact && h.contact.phone ? h.contact : { name: o.name, phone: o.phone };
  if (!c.phone) return { error: 'missing_contact' };
  // her hour still ahead (not in the next half hour), still free for her (her own held hour does not count against it)
  const startMs = h.date && h.time ? Date.parse(h.date + 'T' + h.time + ':00+02:00') : 0;
  if (!startMs || startMs < Date.now() + 30 * 60e3) return { error: 'expired' };
  const B = require('./booking');
  const cfg = await B.settings({ team: true });
  const [appts, holds] = await Promise.all([readJSON('data/appointments.json', []), H.all()]);
  const others = H.asAppts((holds || []).filter((x) => x && x.id !== h.id));
  if (!B.freeOn(cfg, h.city, h.date, Number(h.svc.minutes) || 60, (appts || []).concat(others)).includes(h.time)) return { error: 'taken' };
  // dry: only what it would be (her page shows the hour and the price before she says yes); the offer is noted on the trace
  if (opts && opts.dry) { if (opts.why) await trace(o.id, o.key, 'clinic', 'shown-' + String(opts.why).replace(/[^a-z]/g, '').slice(0, 10)).catch(() => null); return Object.assign({}, said, { booked: false, dry: true }); }
  // one booking per hold (two taps, two tabs: one books, the other finds it)
  const lockKey = 'locks/pay-clinic/' + h.id + '.txt';
  let mine = true;
  try { mine = await store.createOnce(lockKey, o.id); } catch (e) { mine = false; }
  if (!mine) { const again = await H.get(h.id); return again && again.bookingId && again.clinic ? said : { error: 'busy' }; }
  const svc = Object.assign({}, h.svc, { price: amount, title: clip(String(h.svc.title || 'Programare').replace(/comandă online:/, 'rezervat online, plată la clinică:'), 200) });
  let r;
  try {
    r = await require('../booking').place({ cfg, city: h.city, svc, date: h.date, time: h.time, name: c.name || o.name || 'Clientă site', phone: c.phone,
      page: h.page, src: h.src, cookie: h.cookie, ua: h.app, track: h.track, pay: 'clinic', holdId: h.id, order: h.order, multi: h.multi, clinic: { full: amount, online: r2(o.amount), ...(offer != null ? { offer: true, chosen: !!(opts && opts.chosen) } : {}) } });
  } catch (e) { await store.writeJSON(lockKey, null).catch(() => {}); throw e; }
  if (!r || !r.entry) { await store.writeJSON(lockKey, null).catch(() => {}); return { error: (r && r.error) || 'taken' }; }
  await H.patch(h.id, (x) => { if (x.bookingId) return false; x.bookingId = r.entry.id; x.clinic = nowISO(); });
  await update(o.id, (x) => { if (x.status === 'paid') return false; x.status = 'expired'; x.failWhy = 'clinic'; x.clinicAt = nowISO(); x.clinicAppt = r.entry.id; x.clinicLei = amount; x.activityAt = nowISO(); x.trace = (x.trace || []).concat({ at: nowISO(), step: 'clinic', code: 'done' }).slice(-25); });
  await openList((l) => l.filter((x) => x.id !== o.id));
  return said;
}
// her order's own link, to open it again in another browser (v2/shop.js: in an app's own browser the payment often stalls,
// so the same order opens in the phone's browser): her saved checkout (/api/pay-go?w=, api/_lib/pay-winback.js), with b=1 so its
// page notes on the order's trace that it came this way. Only with her phone saved (the page's „Plătesc” needs it).
async function resumeLink(orderId, key) {
  const { data: o } = await readOrder(orderId);
  if (!o || !key || !safeEq(o.key, key)) return { error: 'not_found' };
  if (o.status === 'paid') return { error: 'already_paid' };
  if (!['open', 'expired'].includes(o.status) || o.failWhy === 'clinic' || o.failWhy === 'double') return { error: 'not_open' };
  if (!['shop', 'hold', 'offer', 'treatment'].includes(o.kind)) return { error: 'not_found' };
  if (!o.phone) return { error: 'missing_contact' };
  return { ok: true, url: 'https://www.centrul360.com/api/pay-go?w=' + require('./pay-winback').wOf(o.id) + '&b=1' };
}

// on the clock (every 5 minutes): the orders still open are asked about once they are 2 minutes old (a lost notification
// still ends paid), forgotten after 48 hours; a paid order whose handler failed is tried again
// fresh (every minute, api/pay-tick.js): only the orders active in the last 15 minutes whose myPOS page was made, newest first, at
// most 12 asked (myPOS has no return or notification for these pages: a payment is seen within a minute, 23.11); the full
// round (every 5 minutes) asks the older ones and finds lost codes again
async function sweep(opts) {
  const fresh = !!(opts && opts.fresh);
  const c = await IPC.load(S), r = await RQ.active(S);
  if (!IPC.ready(c) && !r) return { open: 0 };
  const list = await readJSON(OPEN, []);
  const now = Date.now();
  const out = { open: list.length, paid: 0, gone: 0, retried: 0, asked: 0 };
  // the 5-minute round asks the newest first (25.11: with 25 orders of two days ago at the front, a link paid this morning was
  // never asked and stayed „open”), then the oldest, so they still expire: up to 40 a round
  const byNew = list.slice().sort((a, b) => (a.at < b.at ? 1 : -1));
  // (25.11, the audit: every visit to the shop's pay step makes an order, so the list grows with the ads; an order that never got
  // its myPOS request can't be paid: it is let go after 2 hours without asking anyone, so every real request is asked)
  const items = fresh ? byNew.filter((it) => { const a = now - Date.parse(it.at); return a >= 20e3 && a < 3 * 3600e3; }).slice(0, 25)
    : byNew.slice(0, 150);
  if (fresh && items.length) out.probable = await probableScan(items).catch((e) => ({ error: e.message }));
  for (const it of items) {
    const age = now - Date.parse(it.at);
    if (!fresh && age < 120e3) continue;
    if (fresh && out.asked >= 12) break;
    const { data: o } = await readOrder(it.id);
    if (!o || o.status !== 'open') { if (!fresh) { await openList((l) => l.filter((x) => x.id !== it.id)); out.gone++; } continue; }
    if (fresh && o.provider === 'requests' && !(o.request && o.request.code)) continue;
    if (!fresh && o.provider === 'requests' && !(o.request && o.request.code)) {
      if (age > 2 * 3600e3 && partsOf(o) && partsOf(o).paid) { if (await partialEnd(o)) out.partial = (out.partial || 0) + 1; await openList((l) => l.filter((x) => x.id !== it.id)); continue; }
      if (age > 2 * 3600e3) { await update(o.id, (x) => { if (x.status !== 'open' || (x.request && x.request.code)) return false; x.status = 'expired'; x.failWhy = 'no_request'; }); await openList((l) => l.filter((x) => x.id !== it.id)); out.gone++; }
      continue;
    }
    // (every minute only for the 15 minutes after her last sign of life: then the 5-minute round, George 23.11; an order whose
    // money is already in the account (probable, below) is asked every minute until myPOS says so of the order)
    if (fresh && now - lastActivity(o) > 15 * 60e3 && !o.probable) continue;
    out.asked++;
    let st = null;
    try {
      if (o.provider === 'requests') { if (!r || r.error) continue; st = await askRequest(r, fresh ? o : await recoverRequest(r, o)); }
      else { if (!IPC.ready(c)) continue; st = await askBoth(c, o); }
    } catch (e) { await rqFail(e); continue; }
    if (st && st.status === 1 && fits(o, st)) {
      if (st.part) { const sp = await settlePart(o.id, st); if (sp.part) { out.parts = (out.parts || 0) + 1; continue; } st = sp.st; }
      const r = await markPaid(o.id, st, fresh ? 'status-1min' : 'status'); if (r.ok) out.paid++; continue;
    }
    if ((st && st.raw === 'Failed') || (o.refusedAt && !o.refusedTold)) { if (await refused(o)) out.refused = (out.refused || 0) + 1; }
    if (o.probable && !o.probable.told && now - Date.parse(o.probable.seenAt) > 90 * 60e3) { if (await probableTold(o)) out.unconfirmed = (out.unconfirmed || 0) + 1; }
    if (fresh) continue;
    if (age > 48 * 3600e3 || (st && baseOf(st.orderId) === o.id && (st.status === 3 || st.status === 4) && age > 30 * 60e3)) {
      if (partsOf(o) && partsOf(o).paid) { if (await partialEnd(o)) out.partial = (out.partial || 0) + 1; await openList((l) => l.filter((x) => x.id !== it.id)); out.gone++; continue; }
      await update(o.id, (x) => { if (x.status !== 'open') return false; x.status = st && st.status === 4 ? 'failed' : 'expired'; });
      await openList((l) => l.filter((x) => x.id !== it.id)); out.gone++;
    }
  }
  if (fresh) return out;
  out.leads = await checkoutLeads().catch((e) => ({ error: e.message }));
  // the paid ones whose handler failed (kept in a short list by the handler's error)
  const failed = (await readJSON(RETRY, [])).filter(Boolean);
  for (const id of failed.slice(0, 10)) {
    const { data: o } = await readOrder(id);
    if (o && o.status === 'paid' && !o.handled && (await retryLock(o))) { await runHandler(id); out.retried++; }
  }
  return out;
}

// a split order with a part paid and the rest not, given up (no page for the next part 2 hours on, or 48 hours): the money
// that came in is never lost: the order ends „partial” (the admin shows what came and what is left) and the desk and the
// owner hear it once, to call her for the rest (online or at the clinic). → true when told now
async function partialEnd(o) {
  const P = partsOf(o);
  if (!P || !P.paid) return false;
  let mine = false;
  await update(o.id, (x) => { if (x.status !== 'open') return false; x.status = 'expired'; x.failWhy = 'partial'; x.partialAt = nowISO(); mine = true; });
  if (!mine) return false;
  const what = String(o.title || '').replace(/^(Comandă online|Avans) · |^Comandă online: /, '');
  await ring(o, 'PLATĂ ONLINE PE JUMĂTATE 💳', (o.name || 'O clientă') + ' a plătit pe site doar o parte din ' + what + ': ' + P.paidLei + ' lei din ' + Number(o.amount) + ' (' + P.paid + ' din ' + P.count + ' tranșe). Mai are ' + P.left + ' lei. Sun-o pentru rest (online sau la clinică); comanda ' + o.id + '.' + (o.phone ? ' Telefon: ' + o.phone + '.' : ''));
  return true;
}

// The site's orders started and not paid (the owner, 26.11: „în pipeline o secțiune cu site, acolo toate leadurile din site”):
// a shop or hold order with her name and phone (she tapped „Plătesc”), still open 20 minutes later, becomes a lead of the
// Pipeline's Site tab (source 'site', createdBy 'site-checkout'): what she chose, the sum and the hour she had picked, for
// the desk to call. No message to her (no welcome; the only flow on a site lead is the team's alert), once per order;
// paid later, her booking moves the same lead on (api/booking.js place). Not the tests, not older than 2 days.
async function checkoutLeads() {
  const list = await readJSON(OPEN, []);
  const now = Date.now(), out = { made: 0 };
  for (const it of list.slice(-150)) {
    const age = now - Date.parse(it.at);
    if (!(age >= 20 * 60e3 && age < 48 * 3600e3)) continue;
    const { data: o } = await readOrder(it.id);
    // money already in the account for it (probable): not a client to call about an unpaid order, until 90 minutes pass
    // without myPOS's word (then her lead says to look in myPOS first)
    if (!o || o.status !== 'open' || (o.probable && !o.probable.told)) continue;
    const r = await checkoutLead(o, o.probable ? 'check' : '');
    if (r && r.error) out.error = r.error; else if (r && r.made) out.made++;
  }
  return out;
}
// one order's lead in the Pipeline's Site tab (once per order): the unpaid one after 20 minutes (a shop or hold order); a
// payment that did not pass, at once (mode 'refused': any order with her phone, the desk calls her while she still wants it);
// a payment seen in myPOS that myPOS never confirmed for the order (mode 'check': the desk looks in myPOS first)
async function checkoutLead(o, mode) {
  if (!o || o.status !== 'open' || o.test || o.leadId || !o.phone) return null;
  const refusedNow = mode === 'refused', toCheck = mode === 'check' && !!o.probable;
  if (!refusedNow && !['shop', 'hold'].includes(o.kind)) return null;
  if (String(o.phone).replace(/\D/g, '').slice(-9) === '700000000') return null;
  const h = o.ref ? await require('./booking-holds').get(o.ref).catch(() => null) : null;
  const when = h && h.date ? h.date.split('-').reverse().join('.') + ' ' + (h.time || '') : '';
  const what = String(o.title || '').replace(/^(Comandă online|Avans) · |^Comandă online: /, '');
  const sum = Math.round(Number(o.amount) || 0) + ' lei';
  const r = await require('../portal-leads').createLead({
    name: o.name || 'Clientă site', phone: o.phone, source: 'site', location: cityOf(o.city) || 'Timișoara', createdBy: 'site-checkout', welcome: false,
    interest: clip((refusedNow ? 'Plata nu a trecut: ' : toCheck ? 'Plată de verificat: ' : 'Comandă neplătită: ') + what, 120), value: Math.round(Number(o.amount) || 0),
    note: refusedNow
      ? 'A încercat să plătească pe site ' + what + ', ' + sum + ', și plata nu a trecut' + (when ? '. Alesese ' + when + ' la ' + (cityOf(o.city) || '') : '') + '. De sunat acum: alt card, limita de plăți online din aplicația băncii (la sume mari) sau plata în clinică.'
      : toCheck
        ? 'În myPOS a intrat la ' + hm(o.probable.at) + ' o plată online de ' + sum + ', poate a ei, dar myPOS nu a confirmat-o pentru comanda ei de pe site (' + what + (when ? ', ' + when + ' la ' + (cityOf(o.city) || '') : '') + '). Uită-te în myPOS cine a plătit înainte să o suni: dacă e ea, nu-i cere încă o dată banii.'
        : 'A început plata pe site și nu a plătit: ' + what + ', ' + sum + (when ? '. Alesese ' + when + ' la ' + (cityOf(o.city) || '') + ' (ora nu mai e ținută)' : '') + '.' + partNote(o) + ' De sunat.',
    authorLabel: refusedNow ? 'Site · plata nu a trecut' : toCheck ? 'Site · plată de verificat' : 'Site · plată neterminată', src: o.src && typeof o.src === 'object' ? o.src : null,
  }).catch((e) => ({ error: e.message }));
  if (!r || r.error || !r.lead) return { error: (r && r.error) || 'no_lead' };
  await update(o.id, (x) => { if (x.leadId) return false; x.leadId = r.lead.id; x.leadAt = nowISO(); });
  return { made: true };
}

// A payment that did not pass (myPOS: „Failed”; 26.11: a large payment refused, nobody knew): noted the first time; if she
// has not paid 3 minutes later (a new try on the same page often passes), the desk hears it at once and her lead is made at
// once (not after the 20 minutes of an unpaid order), so someone calls her while she still wants it. → true when told now
async function refused(o) {
  if (o.test || o.status !== 'open') return false;
  // (a try of hours ago, her last sign of life more than 3 hours old: the desk has her as an unpaid order already)
  if (!o.refusedAt && Date.now() - lastActivity(o) > 3 * 3600e3) return false;
  if (!o.refusedAt) { await update(o.id, (x) => { if (x.refusedAt || x.status !== 'open') return false; x.refusedAt = nowISO(); }); return false; }
  if (o.refusedTold || Date.now() - Date.parse(o.refusedAt) < 3 * 60e3) return false;
  // (update() gives the order back even when the change is declined: the claim is ours only when our own stamp is on it;
  // two clocks in the same minute: one tells)
  const stamp = nowISO() + '#' + crypto.randomBytes(3).toString('hex');
  const claimed = await update(o.id, (x) => { if (x.refusedTold || x.status !== 'open') return false; x.refusedTold = stamp; });
  if (!claimed || claimed.refusedTold !== stamp) return false;
  const what = String(o.title || '').replace(/^(Comandă online|Avans) · |^Comandă online: /, '');
  const lead = await checkoutLead(o, 'refused').catch((e) => ({ error: e.message }));
  if (lead && lead.error) console.error('pay refused lead:', lead.error);
  const inPipe = !!(lead && lead.made) || !!o.leadId;
  await ring(o, 'PLATA NU A TRECUT', (o.name || 'O clientă') + ' a încercat să plătească pe site ' + what + ' și plata nu a trecut (banca sau limita myPOS, motivul e în aplicația myPOS).' + partNote(o) + ' Sun-o acum: alt card, limita de plăți online din aplicația băncii sau plata în clinică.' + (inPipe ? ' E în Pipeline, la Site.' : ''), false, inPipe ? { tone: 'bad', go: 'pipeline' } : { tone: 'bad' });
  return true;
}

// myPOS's own word on a payment request sometimes comes 25 to 60 minutes after the money (27.11: paid at 07:07, the request
// still „Seen” at 07:17, „Paid” at 07:36; 25.11: an hour). The account's transactions show the payment at once, without the
// order: an online payment (type 035) of exactly an open order's sum, made after that order's page and within 3 hours of it,
// that no paid order of that sum explains, when no other open order waits for that sum, marks the order „probable”. Never
// paid on it (only myPOS's word about the order pays it): it is asked every minute until that word comes, no „unpaid” lead
// and no recovery message go to a client who paid, and after 90 minutes without the word the owner hears it (probableTold).
// At most every 2 minutes, only while an order with a myPOS page waits; a payment the card's or the booking's matcher took
// is theirs, a payment more than an hour after her last sign of life is not taken for hers.
const PROBE = 'data/pay-tx-scan.json';
const hm = (iso) => { try { return new Date(iso).toLocaleTimeString('ro-RO', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
async function probableScan(items) {
  const now = Date.now();
  const orders = [];
  for (const it of items) { const { data: o } = await readOrder(it.id); if (o && o.status === 'open' && !o.test && o.provider === 'requests' && o.request && o.request.code && !splitOf(o)) orders.push(o); }
  const waiting = orders.filter((o) => !o.probable);
  if (!waiting.length) return { orders: orders.length, scanned: false };
  const last = await readJSON(PROBE, {}).catch(() => ({}));
  if (last && last.at && now - Date.parse(last.at) < 110e3) return { orders: orders.length, scanned: false };
  await writeJSON(PROBE, { at: nowISO() }, { quiet: true }).catch(() => {});
  const M = require('./mypos');
  const conn = await M.loadConn(readJSON).catch(() => null);
  if (!conn || !conn.clientId) return { orders: orders.length, scanned: false, why: 'no_connection' };
  const from = Math.min(...waiting.map((o) => Date.parse(o.request.at) || now)) - 60e3;
  const txs = (await M.listTransactions(conn, from, now)).filter((t) => String(t.transaction_type || '').padStart(3, '0') === '035' && String(t.sign || 'C') === 'C');
  if (!txs.length) return { orders: orders.length, scanned: true, txs: 0 };
  const amt = (t) => Math.round(Number(String(t.original_amount != null && t.original_amount !== '' ? t.original_amount : t.transaction_amount).replace(',', '.')) * 100) / 100;
  const same = (a, b) => Math.abs(Number(a) - Number(b)) < 0.01;
  // the paid checkout orders of the last hours explain their own payments (the word may have come before or after the money)
  const paid = ((await readJSON(PAID, [])) || []).filter((x) => x && now - Date.parse(x.at) < 6 * 3600e3);
  // the payments the card's PayLinks or the booking links took already are theirs
  const taken = await claimedRefs();
  const used = new Set(), out = { orders: orders.length, scanned: true, txs: txs.length, marked: 0 };
  for (const t of txs.sort((a, b) => (a.date < b.date ? -1 : 1))) {
    const at = Date.parse(t.date), sum = amt(t), ref = String(t.payment_reference || t.id || '');
    if (!ref || !Number.isFinite(at) || taken.has(ref) || taken.has('mypos-' + ref)) continue;
    const ex = paid.find((x) => !used.has(x.id) && same(x.amount, sum) && Date.parse(x.at) > at - 10 * 60e3 && Date.parse(x.at) < at + 3 * 3600e3);
    if (ex) { used.add(ex.id); continue; }
    if (orders.some((o) => o.probable && o.probable.ref === ref)) continue;
    // (her page made before the payment, the payment within an hour of her last sign of life and 3 hours of the page)
    const cands = orders.filter((o) => same(o.amount, sum) && Date.parse(o.request.at) <= at + 60e3 && at - Date.parse(o.request.at) < 3 * 3600e3 && at - lastActivity(o) < 60 * 60e3);
    if (cands.length !== 1 || cands[0].probable) continue;
    const o = cands[0];
    const mk = await update(o.id, (x) => { if (x.probable || x.status !== 'open') return false; x.probable = { ref, at: new Date(at).toISOString(), seenAt: nowISO() }; });
    if (mk && mk.probable && mk.probable.ref === ref) { o.probable = { ref }; out.marked++; }
  }
  return out;
}

// an order the clock let go (expired / failed), opened again by her own tap (api/_lib/pay-winback.js: her saved checkout): open,
// on the clock's list again (the sweep asks it every minute while she is on it), its old myPOS page left for link() to judge
async function reopen(orderId, why) {
  const stamp = nowISO();
  const o = await update(orderId, (x) => {
    if (!['expired', 'failed'].includes(x.status) || x.failWhy === 'double' || x.failWhy === 'clinic' || x.test) return false;
    x.reopened = (x.reopened || []).concat({ at: stamp, from: x.status, why: clip(why, 40) }).slice(-5);
    x.status = 'open'; delete x.failWhy; x.activityAt = stamp;
  });
  if (!o || o.status !== 'open') return o || null;
  await openList((l) => l.filter((y) => y.id !== orderId).concat({ id: orderId, at: stamp, amount: o.amount }));
  return o;
}
// a myPOS page that myPOS let expire: put aside (requestsOld), so link() makes a new one → the order, or null
async function dropRequest(orderId) {
  const o = await update(orderId, (x) => { if (x.status !== 'open' || !x.request || !x.request.code) return false; x.requestsOld = (x.requestsOld || []).concat(x.request).slice(-5); delete x.request; delete x.requestTried; });
  return o && !o.request ? o : null;
}
// a gift given with a paid order (once) → the order when set now, else null
async function setGift(orderId, gift) {
  const o = await update(orderId, (x) => { if (x.gift || x.status !== 'paid') return false; x.gift = gift; });
  return o && o.gift && o.gift.at === gift.at ? o : null;
}
const ringDesk = (o, title, text, look) => ring(o, title, text, false, look);

// the payment references the old matchers took (the card's orders and checks, the booking links)
async function claimedRefs() {
  const out = new Set();
  const card = await readJSON('data/card-sarbatori.json', []).catch(() => []);
  (Array.isArray(card) ? card : []).forEach((r) => { if (r && r.match && r.match.ref) out.add(String(r.match.ref)); if (r && r.checkout && r.checkout.scan) out.add(String(r.checkout.scan)); });
  const checks = await readJSON('data/card-sarbatori-check.json', []).catch(() => []);
  (Array.isArray(checks) ? checks : []).forEach((c) => { if (c && c.ref && c.state !== 'none') out.add(String(c.ref)); });
  const bp = await readJSON('data/booking-paid-refs.json', []).catch(() => []);
  (Array.isArray(bp) ? bp : []).forEach((c) => { if (c && c.ref && c.state !== 'none') out.add(String(c.ref)); });
  return out;
}
// a probable one without myPOS's word 90 minutes on (25.11: the word came after an hour): the owner hears it, to look in the
// myPOS app; from then her lead is made as an unpaid order's, saying to look in myPOS first. → true when told now
async function probableTold(o) {
  const stamp = nowISO() + '#' + crypto.randomBytes(3).toString('hex');
  const c = await update(o.id, (x) => { if (!x.probable || x.probable.told || x.status !== 'open') return false; x.probable.told = stamp; });
  if (!c || !c.probable || c.probable.told !== stamp) return false;
  await ring(o, 'PLATĂ ÎN MYPOS NECONFIRMATĂ', 'În myPOS a intrat la ' + hm(o.probable.at) + ' o plată online de ' + Math.round(o.amount) + ' lei care pare a comenzii ' + (o.title || o.id) + (o.name ? ' (' + o.name + ')' : '') + ', dar myPOS nu a confirmat-o pentru comandă de 90 de minute. Uită-te în aplicația myPOS cine a plătit.', true, { tone: 'bad' });
  return true;
}

// Is this myPOS payment (seen in the account's transactions by an old matcher: the card's PayLinks, booking-pay's links) one of
// the checkout's? p: { ref ('mypos-<payment_reference>' or the bare reference), amount, at }. True when its reference is a
// checkout payment's, or when a checkout order of the same sum still waits (made up to 48 h before it) or was paid within
// 30 minutes of it: then it is left alone (asked again on the next scan, when the checkout has settled).
async function isCheckoutPayment(p) {
  const ref = String((p && p.ref) || '').replace(/^mypos-/, '');
  const amt = Number(p && p.amount), t = Date.parse(p && p.at) || Date.now();
  const same = (x) => Math.abs(Number(x) - amt) < 0.01;
  const paid = await readJSON(PAID, []).catch(() => []);
  if (ref && paid.some((x) => (x.refs || []).includes(ref))) return true;
  if (paid.some((x) => same(x.amount) && Math.abs(t - (Date.parse(x.at) || 0)) < 30 * 60e3)) return true;
  const open = await readJSON(OPEN, []).catch(() => []);
  // an open order of that sum holds the payment only while the checkout can still settle it (30 min); after that the
  // card's own matching (or „De verificat”) takes it: a PayLink payment made next to an open order is never lost (23.11)
  if (Date.now() - t > 30 * 60e3) return false;
  return open.some((x) => same(x.amount) && Date.parse(x.at) <= t + 5 * 60e3 && t - Date.parse(x.at) <= 48 * 3600e3);
}

// what the browser may know (the embedded form's public fields, whether it is on, the bonus)
async function status() {
  const pv = await provider();
  if (!pv) return { on: false, bonusPct: BONUS_PCT };
  return Object.assign(pv.name === 'embedded' ? IPC.publicOf(pv.c) : { on: true, live: pv.live, sandbox: pv.sandbox }, { provider: pv.name, bonusPct: BONUS_PCT }, bigReady(pv) ? { big: 'embedded', bigFrom: PART_MAX } : pv.name === 'embedded' && pv.alt ? { bigFrom: PART_MAX } : {},
    // the pay step with two ways (George, 4.12), on for every page (api/_lib/pay-two.js LIVE); the /v2/ preview has it anyway
    require('./pay-two').LIVE ? { two: true } : {});
}

// her last sign of life on the order (the screen's contact, a tap, the tab of the tap): the recovery message waits 10
// minutes from it (api/_lib/pay-recovery.js)
async function touch(orderId) { return update(orderId, (x) => { if (x.status !== 'open') return false; x.activityAt = nowISO(); }); }
const lastActivity = (o) => Math.max(Date.parse(o.createdAt) || 0, Date.parse(o.activityAt) || 0, Date.parse(o.notice && o.notice.at) || 0, Date.parse(o.request && o.request.at) || 0,
  ...(o.trace || []).map((t) => Date.parse(t.at) || 0));
// the recovery mark on the order; claim: only when it has none yet (two clocks at once: one gets it) → true when set
async function markRecovery(orderId, patch, claim) {
  let mine = false;
  await update(orderId, (x) => {
    mine = false;
    if (claim && (x.recovery || x.status !== 'open')) return false;
    x.recovery = Object.assign({}, claim ? {} : x.recovery || {}, patch);
    mine = true;
  });
  return mine;
}
// what myPOS says of the order's payment request, word for word ('Pending' | 'Seen' | 'Expired' | 'Paid' | …); none made:
// what myPOS has under the order's id (a request whose answer was lost); throws on any error of myPOS
async function requestWords(o) {
  const r = await rqActive();
  if (!r) throw new Error('requests_off');
  if (o.request && o.request.code) { const st = await RQ.status(r, o.request.code); return { words: [String(st.status || '')], amount: st.amount }; }
  if (!o.requestTried) return { words: [], none: true };
  const found = await RQ.findByOrder(r, o.id);
  return { words: found.map((x) => x.status), found: found.length };
}

// ---- the card's one-tap link (24.11): WhatsApp „Plătesc online” → straight to the myPOS page of her card
// cardLink(cardId) → 'https://www.centrul360.com/api/pay-go?c=<cardId>&t=<token>' (signed: no link can be made up or guessed)
const cardToken = (id) => {
  const k = String(process.env.PORTAL_SECRET || '');
  if (!k) throw new Error('no_secret');
  return crypto.createHmac('sha256', k + '|card-pay-go').update(String(id)).digest('base64url').slice(0, 22);
};
function cardLink(cardId) {
  const id = String(cardId || '').toLowerCase();
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error('bad_card_id');
  return 'https://www.centrul360.com/api/pay-go?c=' + id + '&t=' + cardToken(id);
}
const cardTokenOk = (id, t) => { try { const a = Buffer.from(cardToken(String(id || '').toLowerCase())), b = Buffer.from(String(t || '')); return a.length === b.length && crypto.timingSafeEqual(a, b); } catch (e) { return false; } };
// where her card came from: the site's own record of it, else the ad form's (Meta lead form: ad, ad set, campaign, form,
// lead), else only that it is a card's; always marked inherited (the tap in WhatsApp is not where she came from)
function cardSource(r) {
  const T = ['adId', 'adsetId', 'campaignId', 'formId', 'leadId'], U = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term'];
  const t = r.track && typeof r.track === 'object' ? r.track : {};
  const ad = {}; T.forEach((k) => { if (t[k]) ad[k] = clip(t[k], 80); });
  const tag = {}; U.forEach((k) => { if (t[k]) tag[k.replace('utm_', '')] = clip(t[k], 80); });
  const base = r.src && typeof r.src === 'object' && r.src.from ? JSON.parse(JSON.stringify(r.src))
    : Object.keys(ad).length || r.via === 'meta-form' ? { from: 'Reclamă Facebook/Instagram', form: true }
    : { from: 'Card de Sărbători' };
  if (Object.keys(ad).length) base.ad = ad;
  if (Object.keys(tag).length && !base.tag) base.tag = tag;
  return Object.assign(base, { inherited: 'card', card: r.id, via: clip(r.via || '', 30) || undefined });
}
// the tap: her card's checkout order (the open one again while her card is held, else made now: the card module holds it
// again when one is left) and its myPOS page → { url } | { error: 'already_paid' | 'sold_out' | 'closed' | 'not_found' | …, page }
async function cardGo(cardId) {
  const C = cardModule();
  if (!C || typeof C.byId !== 'function') return { error: 'card_not_ready' };
  const id = String(cardId || '').toLowerCase();
  const page = typeof C.checkoutUrl === 'function' ? C.checkoutUrl({ id }) : 'https://www.centrul360.com/card-sarbatori';
  // (two taps at once: one makes the order, the other finds it)
  for (let round = 0; round < 8; round++) {
    const r = C.byId((await readJSON(C.KEY, [])) || [], id);
    if (!r) return { error: 'not_found', page };
    if (r.status === 'platit') return { error: 'already_paid', page };
    // an order of this card paid already (its card not marked yet): never a second payment
    if (round === 0) {
      const paid = ((await readJSON(PAID, [])) || []).filter((x) => Math.abs(Number(x.amount) - Number(r.amount)) < 0.01 && Date.now() - Date.parse(x.at) < 14 * 864e5).slice(-20);
      for (const it of paid) { const { data } = await readOrder(it.id); if (data && data.kind === 'card' && data.ref === r.id && data.status === 'paid') return { error: 'already_paid', page }; }
    }
    let o = null;
    if (r.status === 'asteptare' && typeof C.live === 'function' && C.live(r)) {
      const open = (await readJSON(OPEN, [])) || [];
      const mine = open.filter((x) => x.ref === r.id || (!x.ref && Math.abs(Number(x.amount) - Number(r.amount)) < 0.01 && Date.now() - Date.parse(x.at) < 48 * 3600e3)).slice(-12).reverse();
      for (const it of mine) {
        const { data } = await readOrder(it.id);
        if (data && data.kind === 'card' && data.ref === r.id && data.status === 'open' && !data.test && Math.abs(Number(data.amount) - Number(r.amount)) < 0.01) { o = data; break; }
      }
    }
    if (!o) {
      let mineLock = true;
      // (per card, per minute and per hold: a card held again later makes its own)
      const hk = crypto.createHash('sha1').update(String(r.held || r.created || '') + '|' + r.status).digest('hex').slice(0, 8);
      try { mineLock = await store.createOnce('locks/card-go/' + r.id + '-' + Math.floor(Date.now() / 60e3) + '-' + hk + '.txt', '1'); } catch (e) { mineLock = true; }
      if (!mineLock) { await new Promise((w) => setTimeout(w, 1200)); continue; }
      // her card's first touch, inherited (a WhatsApp link has no utm: never „Direct”); ref = the card's id joins the reports
      const c = await createOrder({ kind: 'card', ref: r.id, input: { srcKeep: cardSource(r) }, host: 'www.centrul360.com' });
      if (c.error) return { error: c.error, page };
      if (c.provider !== 'requests') return { error: 'not_requests', page };
      o = (await readOrder(c.orderId)).data;
      if (!o) return { error: 'order_lost', page };
    }
    if (o.provider !== 'requests') return { error: 'not_requests', page };
    later(touch(o.id));
    const l = await link(o.id, o.key, { data: o });
    return l.ok ? { url: l.url, orderId: o.id } : { error: l.error || 'mypos_failed', status: l.status || 0, page, orderId: o.id };
  }
  return { error: 'busy', page };
}

module.exports = { heard, HEARD, safeEq, upgradeBooking, bookedBefore, PART_MAX, splitOn, splitParts, partsOf, toRequests, reopen, dropRequest, setGift, ringDesk, checkoutLeads, requestState, cardLink, cardTokenOk, cardGo, INDEX, touch, lastActivity, markRecovery, requestWords, later, contactLink, cardFallback, trace, recoverRequest, bonusFor, bonusOfOffer, bonusOfTreatment, saveSettings, SETTINGS, isCheckoutPayment, link, provider, TEST, contact, baseOf, BONUS_PCT, bonusPrice, KINDS, registerKind, createOrder, markPaid, check, toClinic, resumeLink, sweep, status, treatment, priceList, readOrder, validId, runHandler };
