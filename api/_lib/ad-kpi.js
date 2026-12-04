// The site's own results per ad, from every visitor (4.12, the owner: „KPI-uri corecte pentru noi, de la toate vizitele, legal”).
// Meta's pixel counts only who pressed „Accept” on the cookie bar (a few of the clicks), so its visits, carts, checkouts and
// purchases undercount. The site counts them itself, first-party, without a cookie and without anything that names her:
//   visits     the landings with the ad's id (api/_lib/ad-landings.js: the page served or read, one visitor once a day)
//   carts      she put something in the cart (api/_lib/site-carts.js byAd, one visitor once a day)
//   checkouts  she reached the payment: the payment sheet, or an order the payment page made (api/_lib/site-sources.js chk),
//              one per woman (her phone once she gave it, else the order), never twice for the same order
//   paid, lei  the orders and cards paid online with the ad's tags (site-sources: the order keeps the ad's id from the link she
//              landed with, c360-book.js SRC in this tab's sessionStorage, functional, no cookie)
// Per Meta ad (c360_ad = Meta's ad id) and per Google Ads campaign (utm_campaign of a Google click).
// Only from FIRST on (the day the landings and the carts began to be counted): a period that starts before it is not
// `covered`, and the pages show Meta's numbers there, said as Meta's.
const AL = require('./ad-landings');

const FIRST = AL.FIRST;
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

// the checkouts of one ad: the carts' (payment reached) and the orders', each woman once. orders: [[orderId, key]]
function checkouts(cartKeys, orders) {
  const keyOf = new Map((orders || []).map(([id, k]) => [id, k]));
  const seen = new Set();
  (cartKeys || []).forEach((k) => seen.add(k.startsWith('o:') && keyOf.has(k.slice(2)) ? keyOf.get(k.slice(2)) : k));
  (orders || []).forEach(([, k]) => seen.add(k));
  return seen.size;
}

// days: { since, until } (Bucharest days, both in) or null (every day). ss: site-sources byAd(days) when the caller has it.
// → { covered, from, ads: { <ad>: { visits, carts, checkouts } }, google: { <utm_campaign>: { visits, carts, checkouts, paid, lei } } }
async function ours(days, ss) {
  const SC = require('./site-carts');
  const [landed, carts, src] = await Promise.all([
    AL.byAd(days).catch((e) => { console.error('ad-kpi landings:', e.message); return null; }),
    SC.byAd(days, FIRST).catch((e) => { console.error('ad-kpi carts:', e.message); return null; }),
    ss ? Promise.resolve(ss) : require('./site-sources').byAd(days).catch((e) => { console.error('ad-kpi orders:', e.message); return null; }),
  ]);
  const out = { covered: !!days && days.since >= FIRST, from: FIRST, ads: {}, google: {}, read: { landings: !!landed, carts: !!carts, orders: !!src } };
  const chk = (src && src.chk) || { ads: {}, google: {} };
  const ids = new Set([].concat(Object.keys((landed && landed.ads) || {}), Object.keys((carts && carts.ads) || {}), Object.keys(chk.ads || {})));
  ids.forEach((id) => {
    const l = (landed && landed.ads[id]) || {}, c = (carts && carts.ads[id]) || {};
    out.ads[id] = { visits: l.visits || 0, carts: c.carts || 0, checkouts: checkouts(c.checkouts, chk.ads[id]) };
  });
  const gs = new Set([].concat(Object.keys((landed && landed.google) || {}), Object.keys((carts && carts.google) || {}), Object.keys(chk.google || {}), Object.keys((src && src.google) || {})));
  gs.forEach((k) => {
    const l = (landed && landed.google[k]) || {}, c = (carts && carts.google[k]) || {}, p = (src && src.google && src.google[k]) || {};
    out.google[k] = { visits: l.visits || 0, carts: c.carts || 0, checkouts: checkouts(c.checkouts, chk.google[k]),
      paid: (p.pay || 0) + (p.cardPaid || 0), lei: r2((p.payLei || 0) + (p.cardPaidLei || 0)) };
  });
  return out;
}

// the numbers a row shows first (Reclame's tiles, Clasament, Claude's report): ours when the period is counted by the site,
// else Meta's (pixel), with `by` saying whose. x: a row with Meta's (lpv, carts, checkouts, purchases, purchaseValue, spend)
// and ours (siteVisits, siteCarts, siteCheckouts, siteSales, siteLei)
function main(x, covered) {
  const n = (v) => Number(v) || 0;
  const by = covered ? 'site' : 'meta';
  const k = covered
    ? { visits: n(x.siteVisits), carts: n(x.siteCarts), checkouts: n(x.siteCheckouts), sales: n(x.siteSales), lei: r2(x.siteLei) }
    : { visits: n(x.lpv != null ? x.lpv : x.visits), carts: n(x.carts), checkouts: n(x.checkouts), sales: n(x.purchases), lei: r2(x.purchaseValue) };
  const sp = n(x.spend);
  return Object.assign({ by }, k, {
    costVisit: k.visits ? r2(sp / k.visits) : null, costSale: k.sales ? r2(sp / k.sales) : null, roas: sp > 0 && k.lei > 0 ? r2(k.lei / sp) : null,
  });
}

module.exports = { ours, main, checkouts, FIRST };
