// The pay step with two ways (George, 4.12 ~13:10: „pune în față rezervarea cu plata la clinică și dă ceva în plus pentru plata
// online, ca să avem mai multe rezervări”). On the cart's last step (v2/shop.js panePay), one under the other:
//   „Plătesc online acum →”, with its gift on it: every shop order paid online while the site's offer runs (api/_lib/shop.js BF)
//      gets a gift by its sum (GIFTS below: the facial massage, BioLifting from 300 lei, the intensive anti-wrinkle treatment from 900), the win-back's
//      own way (api/_lib/pay-winback.js onPaid: on the
//      order, „CADOU” in her booking's note, the desk told „🎁 CADOU MASAJ FACIAL”, her saved checkout shows it „Gratuit”), once
//   „Rezerv acum, plătesc la clinică”: her hour booked now, unpaid (api/_lib/pay.js shopToClinic), at the OFFER price (the online
//      price), to pay at the clinic; before this, a clinic booking paid the usual price („reducerea doar online”)
// PREVIEW FIRST (George wants to see it on his phone): it works only on the /v2/ preview pages (the hold's and the order's page)
// until LIVE is true. Switching it on for everyone: LIVE = true below, then push (the pages read it from the shop's catalog, /api/shop terms.two; /api/pay?status=1 says two as well).
const LIVE = true; // George, 4.12 ~18:05: „da”, the two ways for everyone
let live = LIVE; // (the tests switch it: _test.setLive)

const PREVIEW = /^\/v2\//;
const onFor = (page) => live || PREVIEW.test(String(page || ''));
const p9 = (p) => String(p || '').replace(/\D/g, '').slice(-9);
const TEST_P9 = '700000000'; // 07 0000 0000, the site's tests: no gift, the desk is not rung

// a cart's held hour (api/_lib/booking-holds.js): the new pay step's, when its page is
const holdOn = (h) => !!(h && onFor(h.page));
// paying online while the offer runs (George 9.12, 23:4x: „la plata online primești extra 10% reducere din prețul deja redus,
// fără tratamente cadou… simplu de înțeles și mult mai scurt”): the cart's offer price less EXTRA %, whole lei; at the clinic the
// offer price. The gifts by steps below are off (GIFT_ON)
const EXTRA = 10;
let GIFT_ON = false; // (the tests switch it: _test.setGift; the gifts' code is kept)
const extraOn = (h, at) => !!(holdOn(h) && !(h && h.deposit) && require('./shop').bfOn(at || Date.now()));
const lessExtra = (a) => Math.round(Number(a) * (100 - EXTRA) / 100);

// the clinic price of a cart's hour: the order's own (online) price while the offer runs and the new step is on for it; else
// null (the caller keeps the usual price)
function clinicPrice(o, h, at) {
  if (!holdOn(h) || !o || h.deposit) return null;
  if (!require('./shop').bfOn(at || Date.now())) return null;
  const a = Math.round(Number(o.clinic > 0 ? o.clinic : o.amount) * 100) / 100;
  return a >= 1 ? a : null;
}

// the gift for paying online, by what the cart's treatments cost (George, 4.12: „un cadou mai puternic, pe trepte”): the highest
// step reached, one gift per order. Its value is the site's own list price (the price list, api/_lib/shop.js catalog full / the
// zone's full), never made up: Masaj facial clasic 160, BioLifting (one facial zone) 170, Tratament intensiv antirid 370 (4.12;
// its campaign price 270 is not its value)
//   short: the words on the pay button's badge
const GIFTS = [
  { at: 900, id: 'antirid', zone: '', name: 'Tratament intensiv antirid', short: 'Tratament antirid', note: '1 ședință, 60 min' },
  { at: 300, id: 'biolifting', zone: '', name: 'BioLifting, o zonă', short: 'BioLifting, o zonă' }, // one session, one facial zone (George 4.12)
  { at: 0, id: 'masaj-facial', zone: '', name: 'Masaj facial clasic', short: 'masaj facial' },
];
// the gift of a sum (lei, the treatments' online price) in a clinic → { id, zone, name, short, full, at, note? }
function giftFor(sum, city) {
  const g = GIFTS.find((x) => Number(sum) >= x.at) || GIFTS[GIFTS.length - 1];
  let full = 0;
  try {
    const p = require('./shop').catalog(city || 'Timișoara').find((x) => x.id === g.id);
    full = p ? Number(g.zone ? p.zp && p.zp[g.zone] && p.zp[g.zone].full : p.full) || 0 : 0;
  } catch (e) { full = 0; }
  return Object.assign({}, g, { full });
}
// what her cart's treatments cost (the hold's: the order without a Card de Sărbători paid with it), else the order's sum
const cartSum = (o, h) => Number(h && h.svc && h.svc.price) > 0 ? Number(h.svc.price) : Number(o && o.amount) || 0;

// the gift for paying online: a shop order (the cart), paid, made or paid while the offer runs, on the new step's page; never a
// test, the test number or an order with a gift already → the gift, or null
async function giftOn(o) {
  if (!GIFT_ON || !o || o.kind !== 'shop' || o.status !== 'paid' || o.test || o.gift || !o.ref) return null;
  if (p9(o.phone) === TEST_P9) return null;
  const S = require('./shop');
  if (!(S.bfOn(Date.parse(o.createdAt) || 0) || S.bfOn(Date.parse(o.paidAt) || 0))) return null;
  const h = await require('./booking-holds').get(o.ref).catch(() => null);
  return holdOn(h) ? giftFor(cartSum(o, h), o.city || h.city) : null;
}
// the same, before it is paid (her saved checkout shows the gift „Gratuit” while the offer runs) → the gift, or null
async function giftAhead(o) {
  if (!GIFT_ON || !o || o.kind !== 'shop' || o.test || !o.ref || o.status === 'paid' || p9(o.phone) === TEST_P9) return null;
  if (!require('./shop').bfOn(Date.now())) return null;
  const h = await require('./booking-holds').get(o.ref).catch(() => null);
  return holdOn(h) ? giftFor(cartSum(o, h), o.city || h.city) : null;
}

module.exports = { get LIVE() { return live; }, _test: { setLive: (v) => { live = !!v; }, setGift: (v) => { GIFT_ON = !!v; } }, get GIFT_ON() { return GIFT_ON; }, onFor, holdOn, clinicPrice, GIFTS, EXTRA, extraOn, lessExtra, giftFor, giftOn, giftAhead, TEST_P9 };
