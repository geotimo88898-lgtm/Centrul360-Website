// The pay step with two ways (George, 4.12 ~13:10: „pune în față rezervarea cu plata la clinică și dă ceva în plus pentru plata
// online, ca să avem mai multe rezervări”). On the cart's last step (v2/shop.js panePay), one under the other:
//   „Plătesc online acum →”, with „🎁 + masaj facial CADOU” under it: every shop order paid online while the site's offer runs
//      (api/_lib/shop.js BF) gets the facial massage as a gift, the win-back's own gift (api/_lib/pay-winback.js onPaid: on the
//      order, „CADOU” in her booking's note, the desk told „🎁 CADOU MASAJ FACIAL”, her saved checkout shows it „Gratuit”), once
//   „Rezerv acum, plătesc la clinică”: her hour booked now, unpaid (api/_lib/pay.js shopToClinic), at the OFFER price (the online
//      price), to pay at the clinic; before this, a clinic booking paid the usual price („reducerea doar online”)
// PREVIEW FIRST (George wants to see it on his phone): it works only on the /v2/ preview pages (the hold's and the order's page)
// until LIVE is true. Switching it on for everyone: LIVE = true below, then push (the pages read it from the shop's catalog, /api/shop terms.two; /api/pay?status=1 says two as well).
const LIVE = false;

const PREVIEW = /^\/v2\//;
const onFor = (page) => LIVE || PREVIEW.test(String(page || ''));
const p9 = (p) => String(p || '').replace(/\D/g, '').slice(-9);
const TEST_P9 = '700000000'; // 07 0000 0000, the site's tests: no gift, the desk is not rung

// a cart's held hour (api/_lib/booking-holds.js): the new pay step's, when its page is
const holdOn = (h) => !!(h && onFor(h.page));

// the clinic price of a cart's hour: the order's own (online) price while the offer runs and the new step is on for it; else
// null (the caller keeps the usual price)
function clinicPrice(o, h, at) {
  if (!holdOn(h) || !o || h.deposit) return null;
  if (!require('./shop').bfOn(at || Date.now())) return null;
  const a = Math.round(Number(o.amount) * 100) / 100;
  return a >= 1 ? a : null;
}

// the gift for paying online: a shop order (the cart), paid, made or paid while the offer runs, on the new step's page; never a
// test, the test number or an order with a gift already
async function giftOn(o) {
  if (!o || o.kind !== 'shop' || o.status !== 'paid' || o.test || o.gift || !o.ref) return false;
  if (p9(o.phone) === TEST_P9) return false;
  const S = require('./shop');
  if (!(S.bfOn(Date.parse(o.createdAt) || 0) || S.bfOn(Date.parse(o.paidAt) || 0))) return false;
  const h = await require('./booking-holds').get(o.ref).catch(() => null);
  return holdOn(h);
}
// the same, before it is paid (her saved checkout shows the massage „Gratuit” while the offer runs)
async function giftAhead(o) {
  if (!o || o.kind !== 'shop' || o.test || !o.ref || o.status === 'paid' || p9(o.phone) === TEST_P9) return false;
  if (!require('./shop').bfOn(Date.now())) return false;
  const h = await require('./booking-holds').get(o.ref).catch(() => null);
  return holdOn(h);
}

module.exports = { LIVE, onFor, holdOn, clinicPrice, giftOn, giftAhead, TEST_P9 };
