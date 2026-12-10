// Black Friday of the Card de Sărbători (the owner, 24.11; api/_lib/card-terms.js): checked on an in-memory store, no network,
// the clock set by hand. Exits 1 on a failure.   node qa/card-bf.cjs   (OUT=folder: the pictures are written there too)
const path = require('path'), fs = require('fs'), Module = require('module');
const LIB = path.join(__dirname, '..', 'api', '_lib');

// ---- the store, in memory (every module that asks for ./store gets this one)
const mem = new Map(), bin = new Map();
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
const store = {
  async readJSON(p, d) { return mem.has(p) ? clone(mem.get(p)) : d; },
  async writeJSON(p, d) { mem.set(p, clone(d)); return { ok: true }; },
  async readJSONTagged(p, d) { return { data: mem.has(p) ? clone(mem.get(p)) : d, etag: '' }; },
  async writeJSONIf(p, d) { mem.set(p, clone(d)); return { ok: true }; },
  async readRev() { return ''; },
  async writeBinary(p, b) { bin.set(p, b); },
  async readBinary(p) { return bin.get(p) || null; },
  async removeBinary(p) { bin.delete(p); },
  async createOnce(p, v) { if (mem.has(p)) return false; mem.set(p, v); return true; },
  async writeLog() {},
  merge3: (a, b) => b,
};
const storePath = require.resolve(path.join(LIB, 'store.js'));
require.cache[storePath] = new Module(storePath); Object.assign(require.cache[storePath], { filename: storePath, loaded: true, exports: store });
// no network
globalThis.fetch = async () => { throw new Error('no network in this test'); };
// WhatsApp, kept here: every message she would get (text, template) is in `wa`
const wa = [];
const waPath = require.resolve(path.join(LIB, 'whatsapp.js'));
const waOk = async (o) => { wa.push(o); return { sent: true, id: 'wa-' + wa.length, fromCity: o.from }; };
require.cache[waPath] = new Module(waPath); Object.assign(require.cache[waPath], { filename: waPath, loaded: true, exports: {
  loadConfig: async () => ({ numbers: { 'Timișoara': { wabaId: 'w1' }, Arad: { wabaId: 'w1' } } }), readyNumbers: () => ['Timișoara', 'Arad'],
  sendWhatsApp: waOk, sendMedia: waOk, uploadMedia: async () => ({ id: 'm1' }) } });
// myPOS: connected, no payments in its list (the recovery's checks read it)
const myPath = require.resolve(path.join(LIB, 'mypos.js'));
require.cache[myPath] = new Module(myPath); Object.assign(require.cache[myPath], { filename: myPath, loaded: true, exports: {
  loadConn: async () => ({ devices: [] }), connected: () => true, listTransactions: async () => [], listEvents: async () => [] } });
// web push: nothing leaves (the bell's phones)
const pushPath = require.resolve(path.join(LIB, 'push.js'));
require.cache[pushPath] = new Module(pushPath); Object.assign(require.cache[pushPath], { filename: pushPath, loaded: true, exports: new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : async () => ({})) }) });

// ---- the clock, set by hand
const RealDate = Date;
let NOW = RealDate.parse('2026-11-25T10:00:00Z');
class FakeDate extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } }
FakeDate.parse = RealDate.parse; FakeDate.UTC = RealDate.UTC;
globalThis.Date = FakeDate;
const setNow = (iso) => { NOW = RealDate.parse(iso); };

let ok = 0; const fails = [];
const check = (name, cond, more) => { if (cond) { ok++; console.log('ok   ' + name); } else { fails.push(name); console.log('FAIL ' + name + (more ? ' → ' + JSON.stringify(more) : '')); } };

const S = require(path.join(LIB, 'shop.js'));
// (9.12: paying online on the two ways' page takes 10% more off, qa/pay-two.cjs; the payments here check the offer price itself)
require(path.join(LIB, 'pay-two.js'))._test.setLive(false);
// (10.12: no extra for more zones on the site; the rule's checks below run with its old steps switched on, the rule kept)
const EXTRA_LIVE = S.EXTRA.steps.length;
S.EXTRA.steps.push([2, 10], [3, 15], [4, 20]);
const P = require(path.join(LIB, 'pay.js'));
const H = require(path.join(LIB, 'booking-holds.js'));

(async () => {
  // ---- the catalog and the prices
  const tm = S.catalog('Timișoara'), ar = S.catalog('Arad');
  // laser epilation: off from 25.11, sold again from 2.12 (the owner: „pornește”), only in Timișoara, only in its two packages (the
  // owner, 2.12: „nu vreau să mai vindem ședințe singulare pe site… doar pachete. Pachete la full body și la înghinar plus axilă”):
  // Full Body × 8 at 3.120 and inghinal total and axile × 8 at 1.520 (the old TEST / COMPLET ones with „rezultat garantat” are
  // gone); its sessions stay in the catalog (the packages are priced and named from them), never sold or offered; no guarantee
  const tmE = tm.filter((p) => p.need === 'epilare'), epB = tmE.filter((p) => p.bundle);
  check('catalog: laser epilation only in Timișoara, two packages and 1 or 6 Full Body sessions sold (its other sessions and the price list\'s Full Body × 6 kept for the prices, never sold), no old package, no guarantee',
    !ar.some((p) => p.need === 'epilare' || /epil/.test(p.id)) && tmE.length > 30 && (tm.find((p) => p.id === 'epilare-full-body') || {}).full === 920 &&
    epB.map((p) => p.id).join() === 'scara-epilare,scara-epilare-ia' && tmE.every((p) => S.sold(p) === (!!p.ladder || S.EPI_ONE.has(p.id)) && S.offered(p) === (!!p.ladder || S.EPI_ONE.has(p.id))) &&
    !tm.some((p) => /^pachet-epil/.test(p.id) || p.guarantee || /garant/i.test(p.name + ' ' + (p.b || []).join(' '))), { n: tmE.length, b: epB.map((p) => p.id), sold: tmE.filter((p) => S.sold(p)).map((p) => p.id) });
  check('catalog: Timișoara has EMS and împachetare; Arad has none of them', tm.some((p) => p.id === 'ems') && !ar.some((p) => p.need === 'epilare' || /^ems|impachetare/.test(p.id)), ar.map((p) => p.id));
  const lipo = tm.find((p) => p.id === 'liposonix');
  check('Liposonix, one session, one zone: 640 → 397 during Black Friday (the owner, 2.12: „mărești prețul la Liposonix de la 320 la 397”)', lipo && lipo.full === 640 && lipo.price === 397, lipo);
  check('one session only: no packages, no combined offers (no EMS 2 zones, no „Gușă + Contur” name)', tm.every((p) => p.full > 0 && !/\+|2 zone/.test(p.name)) && !tm.some((p) => /2-zone/.test(p.ref)), tm.map((p) => p.name));
  check('short names, a zone where it has one, two short lines', tm.concat(ar).every((p) => p.name.length <= (p.bundle ? 62 : p.need === "epilare" || p.pack ? 40 : p.base ? 30 : 26) && p.b.length >= 2 && p.b.every((x) => x.length <= (p.bundle ? 90 : 36))), tm.filter((p) => p.name.length > (p.need === "epilare" ? 40 : 26) || p.b.some((x) => x.length > 36)).map((p) => p.name));
  // „Toate zonele” (the owner, 25.11): the twin of a body treatment with zones, one session on every zone, the sum of the zones
  const lt = tm.find((p) => p.id === 'liposonix-toate');
  check('Liposonix Full Body: 7 zones (the abdomen and the thighs are 2 each, 27.11), 4.480 → 2.100 (its own price, the owner 3.12, under its zones\' 2.629), no zones of its own, opens the Liposonix page', lt && lt.base === 'liposonix' && lt.full === 4480 && lt.price === 2100 && !lt.zones.length && lt.minutes <= 90, lt);
  // one zone of Liposonix and HIFU corporal is half of the abdomen or of the thighs (the owner, 27.11: „la 320 nu e tot abdomenul”)
  const lz = tm.find((p) => p.id === 'liposonix'), hz = tm.find((p) => p.id === 'hifu-corp'), ez = tm.find((p) => p.id === 'ems');
  check('zones: Liposonix and HIFU corporal by halves (abdomen inferior / superior, coapse interior / exterior), EMS and the others whole', lz.zones.join() === 'Abdomen inferior,Abdomen superior,Flancuri,Coapse interior,Coapse exterior,Brațe,Zona lombară' && hz.zones.join() === 'Abdomen inferior,Abdomen superior,Brațe,Coapse interior,Coapse exterior,Gambe,Zona lombară' && ez.zones.join() === 'Abdomen,Coapse,Brațe', [lz.zones, hz.zones, ez.zones]);
  check('a package of Liposonix with EMS: offered on the halves of the abdomen', (tm.find((p) => p.id === 'pachet-tonifiere') || {}).zones.join() === 'Abdomen inferior,Abdomen superior');
  const qo = await S.quote('Timișoara', [{ id: 'liposonix', zone: 'Abdomen' }]);
  check('a cart or a link of before (Liposonix „Abdomen”): its first half, at the price of one zone', qo.lines[0].zone === 'Abdomen inferior' && qo.amount === 397, qo.lines);
  const qt = await S.quote('Timișoara', [{ id: 'liposonix-toate', qty: 2 }]);
  // (its 7 zones count for the extra, 3.12: -20%, never past half its list price: 2 × 4.480 / 2)
  check('the twin in the cart: priced by the server, 2 × 2.100; its 7 zones count -20% (3.12), nothing more: already past half its list price', !qt.error && qt.sub === 4200 && qt.extra.n === 7 && qt.extra.pct === 20 && qt.extra.off === 0 && qt.amount === 4200 && qt.lines[0].name === 'Liposonix Full Body', qt);
  check('no twin for the face or for a treatment with one zone', !tm.some((p) => p.allOf && p.need !== 'corp'));
  // the price list's packages (the owner, 25.11: „-50% și la pachete”), sold from the cart under the session they contain
  const rf6 = tm.find((p) => p.id === 'radiofrecventa-x6'), lp2 = tm.find((p) => p.id === 'liposonix-x2');
  check('packages: Red Sculpt 6 ședințe = 6 × 280 = 1.680 → 840 (never more than -50%, 26.11), on its zones, its own row', rf6 && rf6.pack === 6 && rf6.base === 'radiofrecventa' && rf6.full === 1680 && rf6.price === 840 && rf6.zones.length === 3 && rf6.ref === 'radiofrecventa-o-zona-corporala-6-sedinte', rf6);
  check('packages: Liposonix 2 ședințe 1.280 → 640, never 490 (26.11); no RF Sculpt, no EMS 2 zones; EMS only in Timișoara', lp2 && lp2.price === 640 && lp2.full === 1280 && !tm.concat(ar).some((p) => /rfsculpt|ems-2-zone/.test(p.ref)) && tm.some((p) => p.id === 'ems-x6') && !ar.some((p) => p.id === 'ems-x6'));
  // never more than 50% off (the owner, 26.11: „nu vreau să fie reduceri mai mari de 50%”): every product, package and problem
  // package costs at least half of its sessions one by one at the full price
  const ALL = tm.concat(ar), base = (id) => ALL.find((x) => x.id === id);
  const listOf = (p) => (p.bundle ? p.parts.reduce((s, x) => { const q = base(x.id); return s + (q ? (x.z && q.zp && q.zp[x.z] ? q.zp[x.z].full : listOf(q)) * x.n : 1e9); }, 0) : p.pack ? (base(p.base) || { full: 1e9 }).full * p.pack : p.full);
  // the posters' packages (the owner, 2.12: „la pachete nu trebuie să fie 50% reducere fix… să împingem spre cel de 990”) have
  // their own price: never above their sessions one by one; everything else never more than 50% off
  // (the owner's own Full Body price, 3.12: Liposonix and HIFU corporal 2.100, -53% and -51%: his word, said in the report)
  const ownAll = (p) => p.allOf && S.BFZ[p.base] && p.price === S.BFZ[p.base]['Full Body'];
  const deep = ALL.filter((p) => !p.ladder && !ownAll(p) && p.price * 2 < listOf(p) - 1);
  check('no session or price list package is more than 50% off its sessions one by one', !deep.length, deep.map((p) => p.id + ' ' + p.price + '/' + listOf(p)));
  const lad = ALL.filter((p) => p.ladder);
  // each its own price, by its value (the owner, 2.12: „să nu fie toate 990, să fie și 960 și 920”): Start, Recomandat, Complet
  const LAD = { gusa: '560,920,4760', fata: '490,990,4870', corp: '530,960,4990' };
  check('the posters: three per area in each clinic, gușă 560 / 920 / 4.760, față 490 / 990 / 4.870, corp 530 / 960 / 4.990, each under its sessions one by one', Object.keys(LAD).every((a) => ['Timișoara', 'Arad'].every((c) => S.catalog(c).filter((p) => p.ladder === a).sort((x, y) => x.tier - y.tier).map((p) => p.price).join() === LAD[a])) && lad.every((p) => p.price < listOf(p)), lad.map((p) => p.id + ' ' + p.price + '/' + listOf(p)));
  // the recommended one (tier 2) is the best deal of its area, its discount said as it really is (never rounded up)
  check('the recommended poster has the best discount of its area', Object.keys(LAD).every((a) => { const ks = lad.filter((p) => p.ladder === a), r = ks.find((p) => p.tier === 2); return r && ks.every((p) => p.tier === 2 || S.pctOf(p.full, p.price) < S.pctOf(r.full, r.price)); }), lad.map((p) => p.id + ' -' + S.pctOf(p.full, p.price) + '%'));
  // ---- every poster makes sense (the owner, 2.12: „fă toate pachetele să aibă sens”): now (-50% on) and after it ends, its price is
  // under the least its contents cost bought in the cart (the cart's own pricing: a zone's price, the price list's packages, any
  // mix; on the cheapest zone the poster allows, api/_lib/shop.js cartFloor, the catalog's own guard) and under its list value; the
  // recommended one (tier 2) has the biggest discount of its area. The table is printed on every run.
  const ladRows = [], ladBad = [];
  for (const city of ['Timișoara', 'Arad']) {
    const cn = S.ladderCart(city), ca = S.ladderCart(city, Date.parse('2026-12-09T10:00:00Z'));
    for (const k of cn) {
      const ka = ca.find((p) => p.id === k.id) || {};
      const row = { city, id: k.id, tier: k.tier, price: k.price, now: k.cost, after: ka.cost, value: k.full, pct: S.pctOf(k.full, k.price) };
      ladRows.push(row);
      // (the laser's packages, 2.12: their sessions are not sold alone, so no cart is cheaper; under their list value)
      const alone = /^scara-epilare/.test(k.id);
      if (!((alone || (k.price < k.cost && ka.price < ka.cost)) && k.price < k.full && ka.price === k.price)) ladBad.push(row);
    }
  }
  // (3 areas × 3 posters in both clinics, and the laser's two in Timișoara: 20)
  check('every poster, both clinics: cheaper than its contents bought in the cart (packages of the price list included) now and after Black Friday (the laser\'s: no session of it sold alone), and than its list value', !ladBad.length && ladRows.length === 20, ladBad);
  check('every area: the recommended poster (tier 2) has the biggest discount', ['gusa', 'fata', 'corp'].every((a) => { const rs = ladRows.filter((r) => r.id.indexOf('scara-' + a) === 0), r2 = rs.filter((r) => r.tier === 2); return r2.length && r2.every((r) => rs.every((x) => x.tier === 2 || x.pct < r.pct)); }), ladRows.map((r) => r.id + ' -' + r.pct + '%'));
  console.table(ladRows.filter((r) => r.city === 'Timișoara').map((r) => ({ pachet: r.id, pret: r.price, 'cos acum': r.now, 'cos dupa': r.after, valoare: r.value, reducere: '-' + r.pct + '%' })));
  check('the two clinics have the same table', ['now', 'after', 'price', 'value'].every((f) => ladRows.filter((r) => r.city === 'Arad').every((r) => r[f] === ladRows.find((x) => x.city === 'Timișoara' && x.id === r.id)[f])));
  // ---- the laser's package (the owner, 2.12: „390 de lei ședința, 8 ședințe, care vine 3120 de lei tot pachetul de epilare laser full
  // body. Aici e valabil doar la plata pe site”): Full Body × 8, 3.120, crossed 7.360 (8 × 920, the price list), Timișoara only,
  // offered (a poster of its own area), under its contents in the cart now (8 × 460 = 3.680) and after Friday (6 + 2 = 6.127)
  const ep = tm.find((p) => p.id === 'scara-epilare'), epR = ladRows.find((r) => r.id === 'scara-epilare') || {};
  check('the laser package: Full Body × 8, 3.120 lei, crossed 7.360, -57%, no zone, Timișoara only, offered, booked as a Full Body session (90 min)',
    ep && ep.ladder === 'epilare' && ep.tier === 2 && ep.price === 3120 && ep.full === 7360 && S.pctOf(ep.full, ep.price) === 57 && ep.parts.map((x) => x.id + ':' + x.n).join() === 'epilare-full-body:8' &&
    !ep.zones.length && ep.cities.join() === 'Timișoara' && S.offered(ep) && ep.ref === 'epilare-full-body-1-sedinta' && ep.minutes === 90 && ep.ses === 8 && ep.name === 'Epilare laser Full Body · 8 ședințe' &&
    epR.now === 3870 && epR.after === 3870 && !ladRows.some((r) => r.city === 'Arad' && r.id === 'scara-epilare'), { ep: ep && { price: ep.price, full: ep.full, z: ep.zones, c: ep.cities, ref: ep.ref }, epR });
  const qe = await S.quote('Timișoara', [{ id: 'scara-epilare' }]), qeA = await S.quote('Arad', [{ id: 'scara-epilare' }]), qeAfter = await S.quote('Timișoara', [{ id: 'scara-epilare' }], Date.parse('2026-12-09T10:00:00Z'));
  check('the laser package in the cart: one line, 3.120 lei (full 7.360), the first visit a Full Body session of 90 min; the same 3.120 after Friday; never in Arad',
    qe.amount === 3120 && qe.full === 7360 && qe.lines.length === 1 && qe.lines[0].name === 'Epilare laser Full Body · 8 ședințe' && qe.main.id === 'epilare-full-body-1-sedinta' && qe.main.minutes === 90 &&
    qeAfter.amount === 3120 && qeAfter.full === 7360 && qeA.error === 'not_in_city', { qe: [qe.amount, qe.full, qe.main], after: qeAfter.amount, arad: qeA.error });
  const he = await H.add({ key: 'ke', city: 'Timișoara', svc: { id: 'custom', title: 'Prima ședință · comandă online: Epilare laser Full Body · 8 ședințe', price: 3120, old: 7360, minutes: 90, cat: 'epilare', treatment: 'epilare-full-body-1-sedinta' },
    cart: { items: [{ id: 'scara-epilare', zone: '', qty: 1 }], visit: 'first' }, date: '2026-11-26', time: '12:00', endTime: '13:30' });
  const pe = await P.KINDS.shop.quote({ ref: he.id, input: {} });
  check('the laser package paid on the site: the whole 3.120 lei in one payment (full 7.360), the title names it', pe.amount === 3120 && pe.full === 7360 && /Epilare laser Full Body · 8 ședințe/.test(pe.title) && !pe.deposit, pe);
  // ---- the laser's second package (the owner, 2.12: „un pachet cu 190 de lei per ședință la inghinal plus axile, 8 ședințe”):
  // inghinal total and axile in the same visit, 8 visits, 1.520 lei (S.EPI_IA), crossed 2.720 (8 × (220 + 120), the price list's
  // women's rows), -44%; Timișoara only; its first visit both zones (30 min); the same price after Black Friday
  const ia = tm.find((p) => p.id === 'scara-epilare-ia');
  check('the second laser package: inghinal total × 8 and axile × 8, 1.520 lei (190 lei a visit), crossed 2.720, -44%, 8 visits of 30 min, no zone, Timișoara only, offered',
    ia && S.EPI_IA === 1520 && ia.ladder === 'epilare' && ia.tier === 1 && ia.price === 1520 && ia.full === 2720 && S.pctOf(ia.full, ia.price) === 44 && ia.parts.map((x) => x.id + ':' + x.n).join() === 'epilare-inghinal-total:8,epilare-axile:8' &&
    ia.ses === 8 && ia.minutes === 30 && !ia.zones.length && ia.cities.join() === 'Timișoara' && S.offered(ia) && ia.ref === 'epilare-inghinal-total-f' && ia.name === 'Epilare laser inghinal total și axile · 8 ședințe' && ia.b[1] === '8 ședințe în total',
    ia && { price: ia.price, full: ia.full, ses: ia.ses, min: ia.minutes, ref: ia.ref, b: ia.b });
  const AFTER = Date.parse('2026-12-11T21:59:59Z') + 1000;
  const qi = await S.quote('Timișoara', [{ id: 'scara-epilare-ia' }]), qiAfter = await S.quote('Timișoara', [{ id: 'scara-epilare-ia' }], AFTER), qiA = await S.quote('Arad', [{ id: 'scara-epilare-ia' }]);
  const q2 = await S.quote('Timișoara', [{ id: 'scara-epilare' }, { id: 'scara-epilare-ia' }]), q2After = await S.quote('Timișoara', [{ id: 'scara-epilare' }, { id: 'scara-epilare-ia' }], AFTER);
  check('the laser\'s packages in the cart, before and after the discount ends (Tuesday 8.12, 11:59:59): 1.520 (full 2.720), both 4.640 (full 10.080), the same one second after the end; never in Arad; the first visit a Full Body (90 min) when both',
    S.BF.end === '2026-12-11T21:59:59.000Z' && qi.amount === 1520 && qi.full === 2720 && qi.main.minutes === 30 && qi.main.id === 'epilare-inghinal-total-f' && qiAfter.amount === 1520 && qiAfter.full === 2720 && !qiAfter.bf && qi.bf &&
    q2.amount === 4640 && q2.full === 10080 && q2After.amount === 4640 && q2.main.minutes === 90 && qiA.error === 'not_in_city',
    { qi: [qi.amount, qi.full, qi.main], after: [qiAfter.amount, qiAfter.bf], q2: [q2.amount, q2.full, q2.main], q2After: q2After.amount, arad: qiA.error });
  // no laser session alone, anywhere (the owner, 2.12): the server's quote refuses one (and the price list's Full Body × 6, and N
  // sessions that are it), in the cart with a package too; the cart's small add-on and the first screen's slider have none
  // (3.12, the owner: one Full Body session can be bought on its own, 490 lei crossed 920; the 390 lei a session only in the package
  // of 8, 3.120 crossed 7.360; Timișoara only; its own price, so no extra for more zones on it, before and after Black Friday)
  const o1 = await S.quote('Timișoara', [{ id: 'epilare-full-body' }]), o2 = await S.quote('Timișoara', [{ id: 'epilare-full-body', qty: 2 }]), o1After = await S.quote('Timișoara', [{ id: 'epilare-full-body' }], AFTER);
  const o1A = await S.quote('Arad', [{ id: 'epilare-full-body' }]), oPk = await S.quote('Timișoara', [{ id: 'scara-epilare' }]), oMix = await S.quote('Timișoara', [{ id: 'epilare-full-body' }, { id: 'liposonix', zone: 'Brațe' }]);
  const lipoB = await S.quote('Timișoara', [{ id: 'liposonix', zone: 'Brațe' }]);
  const o6 = await S.quote('Timișoara', [{ id: 'epilare-full-body-x6' }]), o6After = await S.quote('Timișoara', [{ id: 'epilare-full-body-x6' }], AFTER), o6A = await S.quote('Arad', [{ id: 'epilare-full-body-x6' }]);
  const x6 = tm.find((p) => p.id === 'epilare-full-body-x6') || {};
  const h1 = await H.add({ key: 'k1', city: 'Timișoara', svc: { id: 'custom', title: 'Prima ședință · comandă online: Epilare Full Body', price: 490, old: 920, minutes: 90, cat: 'epilare', treatment: 'epilare-full-body-1-sedinta' },
    cart: { items: [{ id: 'epilare-full-body', zone: '', qty: 1 }], visit: 'first' }, date: '2026-11-26', time: '16:00', endTime: '17:30' });
  const p1 = await P.KINDS.shop.quote({ ref: h1.id, input: {} });
  check('the laser page\'s three Full Body choices: 6 sessions 2.890 (crossed 5.520, also after Black Friday, never in Arad); one session 490 lei (crossed 920), 2 sessions 980, the same after Black Friday, never in Arad, no extra on it next to another zone; the package of 8 stays 3.120 (crossed 7.360); paid on the site: exactly 490',
    o1.amount === 490 && o1.full === 920 && o1.lines.length === 1 && o2.amount === 980 && o2.full === 1840 && o1After.amount === 490 && o1After.full === 920 && o1A.error === 'not_in_city' &&
    oPk.amount === 3120 && oPk.full === 7360 && oMix.amount === 490 + lipoB.amount && p1.amount === 490 && p1.full === 920 && !p1.deposit &&
    o6.amount === 2890 && o6.full === 5520 && o6After.amount === 2890 && o6A.error === 'not_in_city' && x6.pack === 6 && x6.price === 2890 && S.offered(x6),
    { o1: [o1.amount, o1.full, o1.error], o2: o2.amount, after: o1After.amount, arad: o1A.error, pk: [oPk.amount, oPk.full], mix: [oMix.amount, lipoB.amount], pay: [p1.amount, p1.full, p1.error], six: [o6.amount, o6.full, o6After.amount, o6A.error] });
  const solo = await Promise.all([[{ id: 'epilare-axile' }], [{ id: 'epilare-picior-lung' }], [{ id: 'scara-epilare-ia' }, { id: 'epilare-inghinal-total' }]].map((it) => S.quote('Timișoara', it)));
  const tt = await S.terms();
  check('no other laser session sold alone: the quote refuses one (another zone, or next to a package); no laser in the cart\'s add-on or the slider',
    solo.every((r) => r.error === 'not_found') && tt.impulse['Timișoara'] === 'masaj-facial' && !tt.show.some((id) => /epil/.test(id)), { solo: solo.map((r) => r.error || r.amount), impulse: tt.impulse, show: tt.show });
  // the shop's answer to the pages (api/shop.js GET): no laser session among the products any page lists, the two packages among
  // the packages, the sessions apart (held: the packages name them)
  const shopApi = require(path.join(__dirname, '..', 'api', 'shop.js'));
  const gr = await new Promise((ok) => { const res = { h: {}, setHeader() {}, status(c) { this.c = c; return this; }, json(o) { ok(o); return this; } }; shopApi({ method: 'GET', query: {}, headers: {} }, res); });
  check('/api/shop: only the Full Body session among the laser products, the two laser packages and the 6 Full Body sessions among the packages, its other sessions held',
    gr.ok && gr.products.filter((p) => p.need === 'epilare').map((p) => p.id + ':' + p.price + '/' + p.full).join() === 'epilare-full-body:490/920' && gr.packs.filter((p) => p.need === 'epilare').map((p) => p.id).sort().join() === 'epilare-full-body-x6,scara-epilare,scara-epilare-ia' && gr.held.some((p) => p.id === 'epilare-axile') && gr.packs.some((p) => p.id === 'epilare-full-body-x6' && p.price === 2890 && p.full === 5520),
    { products: gr.products && gr.products.filter((p) => p.need === 'epilare').map((p) => p.id), packs: gr.packs && gr.packs.filter((p) => p.need === 'epilare').map((p) => p.id) });
  const hi = await H.add({ key: 'ki', city: 'Timișoara', svc: { id: 'custom', title: 'Prima ședință · comandă online: Epilare laser inghinal total și axile · 8 ședințe', price: 1520, old: 2720, minutes: 30, cat: 'epilare', treatment: 'epilare-inghinal-total-f' },
    cart: { items: [{ id: 'scara-epilare-ia', zone: '', qty: 1 }], visit: 'first' }, date: '2026-11-26', time: '14:00', endTime: '14:30' });
  const pi = await P.KINDS.shop.quote({ ref: hi.id, input: {} });
  check('the second laser package paid on the site: the whole 1.520 lei in one payment (full 2.720), the title names it', pi.amount === 1520 && pi.full === 2720 && /Epilare laser inghinal total și axile · 8 ședințe/.test(pi.title) && !pi.deposit, pi);
  // ---- the laser's packages, a true stock (the owner, 2.12: „doar 30 de pachete la prețurile astea”, both packages together): the
  // packages paid count (once per order, when its payment is handled); 29 sold: one more can be bought, not two; 30: the quote, the
  // hold and the payment refuse them, the pages say „S-au terminat” (terms().epiStock: what the banners read). No document: counted
  // again from the paid orders (their titles)
  const SK = S.EPI_STOCK.key, keepEp = ['data/appointments.json', 'data/sales.json', 'data/pay-index.json'].map((k) => [k, mem.has(k) ? clone(mem.get(k)) : undefined]);
  mem.delete(SK);
  await store.writeJSON('data/pay-index.json', [{ id: 'C360-ep-old', at: '2026-12-02T10:00:00.000Z', kind: 'shop' }, { id: 'C360-ep-a', at: '2026-12-02T20:10:00.000Z', kind: 'shop' }, { id: 'C360-ep-b', at: '2026-12-02T20:20:00.000Z', kind: 'shop' }, { id: 'C360-ep-c', at: '2026-12-02T20:30:00.000Z', kind: 'shop' }]);
  await store.writeJSON('data/pay/C360-ep-old.json', { id: 'C360-ep-old', kind: 'shop', status: 'paid', title: 'Comandă online: Epilare laser Full Body · 8 ședințe' });
  await store.writeJSON('data/pay/C360-ep-a.json', { id: 'C360-ep-a', kind: 'shop', status: 'paid', title: 'Comandă online: Epilare laser Full Body · 8 ședințe × 2 + Epilare laser inghinal total și axile · 8 ședințe' });
  await store.writeJSON('data/pay/C360-ep-b.json', { id: 'C360-ep-b', kind: 'shop', status: 'open', title: 'Comandă online: Epilare laser inghinal total și axile · 8 ședințe' });
  await store.writeJSON('data/pay/C360-ep-c.json', { id: 'C360-ep-c', kind: 'shop', status: 'paid', title: 'Comandă online: Liposonix Abdomen inferior' });
  const st0 = await S.epiStock(), doc0 = await store.readJSON(SK, null);
  check('the laser stock with no document: counted from the paid orders since the launch (2 × Full Body and 1 inghinal and axile; not an open one, not one before, not another treatment), kept',
    st0.max === 30 && st0.sold === 3 && st0.left === 27 && doc0 && doc0.orders && doc0.orders['C360-ep-a'] === 3 && Object.keys(doc0.orders).length === 1, { st0, doc0 });
  const o28 = {}; for (let i = 1; i <= 28; i++) o28['C360-ep-x' + i] = 1;
  await store.writeJSON(SK, { orders: o28 });
  await S.epiMark('C360-ep-29', [{ id: 'scara-epilare-ia', qty: 1 }, { id: 'liposonix', zone: 'Brațe', qty: 1 }]);
  await S.epiMark('C360-ep-29', [{ id: 'scara-epilare-ia', qty: 1 }]);
  await S.epiMark('C360-ep-lipo', [{ id: 'liposonix', qty: 2 }]);
  const st29 = await S.epiStock(), q29 = await S.quote('Timișoara', [{ id: 'scara-epilare' }]), q29b = await S.quote('Timișoara', [{ id: 'scara-epilare' }, { id: 'scara-epilare-ia' }]), t29 = await S.terms();
  check('29 sold (the same order counted once, an order without them not at all): one more package can be bought (3.120), two cannot (sold_out); the pages read „1 left of 30”',
    st29.sold === 29 && st29.left === 1 && q29.amount === 3120 && q29b.error === 'sold_out' && t29.epiStock.left === 1 && t29.epiStock.max === 30, { st29, q29: q29.amount || q29.error, q29b: q29b.error, t: t29.epiStock });
  // the 30th, paid on the site: the payment's handler counts it
  const h30 = await H.add({ key: 'k30', city: 'Timișoara', svc: { id: 'custom', title: 'Prima ședință · comandă online: Epilare laser Full Body · 8 ședințe', price: 3120, old: 7360, minutes: 90, cat: 'epilare', treatment: 'epilare-full-body-1-sedinta' },
    cart: { items: [{ id: 'scara-epilare', zone: '', qty: 1 }], visit: 'first' }, date: '2026-12-04', time: '10:00', endTime: '11:30' });
  const p30 = await P.KINDS.shop.quote({ ref: h30.id, input: {} });
  const o30 = { id: 'C360-ep-30', kind: 'shop', ref: h30.id, amount: p30.amount, full: p30.full, bonus: p30.bonus, title: p30.title, city: 'Timișoara', name: 'Proba Laser', phone: '0700000130', mypos: { ref: 'R30', at: new RealDate(NOW).toISOString() }, paidAt: new RealDate(NOW).toISOString() };
  const r30 = await P.KINDS.shop.paid(o30).catch((e) => ({ err: e.message }));
  const st30 = await S.epiStock(), t30 = await S.terms();
  const q30 = await S.quote('Timișoara', [{ id: 'scara-epilare-ia' }]), q30a = await S.quote('Timișoara', [{ id: 'scara-epilare' }], Date.parse('2026-12-09T10:00:00Z'));
  const h31 = await H.add({ key: 'k31', city: 'Timișoara', svc: { id: 'custom', title: 'Prima ședință · comandă online: Epilare laser inghinal total și axile · 8 ședințe', price: 1520, old: 2720, minutes: 30, cat: 'epilare', treatment: 'epilare-inghinal-total-f' },
    cart: { items: [{ id: 'scara-epilare-ia', zone: '', qty: 1 }], visit: 'first' }, date: '2026-12-04', time: '12:00', endTime: '12:30' });
  const p31 = await P.KINDS.shop.quote({ ref: h31.id, input: {} }), ql = await S.quote('Timișoara', [{ id: 'liposonix', zone: 'Brațe' }]);
  check('30 sold (the 30th counted by its payment): the quote refuses both packages (also after Black Friday), the payment of a new order too, the pages read 0 left („S-au terminat”); the other treatments are sold as before',
    p30.amount === 3120 && !r30.err && st30.sold === 30 && st30.left === 0 && t30.epiStock.left === 0 && q30.error === 'sold_out' && q30a.error === 'sold_out' && p31.error === 'sold_out' && ql.amount > 0,
    { p30: p30.amount || p30.error, r30: r30.err || 'ok', st30, q30: q30.error, q30a: q30a.error, p31: p31.error || p31.amount, ql: ql.amount || ql.error });
  // what the banners and the laser page say, from the same numbers (v2/shop.js, v2/pp.js)
  const SJ = fs.readFileSync(path.join(__dirname, '..', 'v2', 'shop.js'), 'utf8'), PJ = fs.readFileSync(path.join(__dirname, '..', 'v2', 'pp.js'), 'utf8');
  check('the banners and the laser page: „Mai sunt N din 30” from the server\'s count while some are left, „S-au terminat” on a button that does nothing when none',
    SJ.includes("'Mai sunt ' + s.left + ' din ' + s.max") && SJ.includes('<button type="button" class="pst-go out" disabled>S-au terminat</button>') && SJ.includes('D.terms.epiStock') &&
    PJ.includes("'Mai sunt ' + st.left + ' din ' + st.max") && PJ.includes("st === 'gone' ? 'S-au terminat'") && PJ.includes('d.terms.epiStock'));
  // (what these checks wrote goes: the checks below count the bookings and the sales)
  mem.delete(SK); keepEp.forEach(([k, v]) => { if (v === undefined) mem.delete(k); else mem.set(k, v); });
  // (the guard catches what the cart's check found: Start Față with 1 BioLifting Full Face costs 440 in the cart, Primul contur with 4
  // BioLifting 485, both under their prices)
  const cnow = S.catalog('');
  const oldF = S.cartFloor({ zones: [], parts: [{ id: 'restart', n: 2 }, { id: 'biolifting-full-face', n: 1 }] }, cnow), oldG = S.cartFloor({ zones: ['Gușă', 'Gât', 'Contur mandibular', 'Pomeți', 'Frunte'], parts: [{ id: 'hifu', n: 1 }, { id: 'biolifting', n: 4 }] }, cnow);
  check('the guard: the old Start Față (440 in the cart) and Primul contur (485 on Pomeți) would not be sold at 490 and 560', oldF.cost === 440 && oldG.cost === 485 && oldG.zone === 'Pomeți', [oldF, oldG]);
  const g3 = ALL.find((p) => p.id === 'scara-gusa-3'), c1 = ALL.find((p) => p.id === 'scara-corp-1') || S.catalog('Timișoara', AFTER).find((p) => p.id === 'scara-corp-1'), f1 = ALL.find((p) => p.id === 'scara-fata-1');
  check('Complet Gușă: 3 HIFU Full Face, 12 BioLifting Full Face, 3 antirid, 3 HIFU Gât, 3 HIFU Decolteu; value 9.780 (the zones at their own crossed prices), 4.760 = -51%, no zone to choose, its contents name the neck and the décolleté',
    g3.parts.map((x) => x.id + ':' + x.n + (x.z ? ':' + x.z : '')).join() === 'hifu-full-face:3,biolifting-full-face:12,antirid:3,hifu:3:Gât,hifu:3:Decolteu' && g3.full === 9780 && g3.price === 4760 && S.pctOf(g3.full, g3.price) === 51 && !g3.zones.length && /HIFU Gât, 3 ședințe \+ HIFU Decolteu, 3 ședințe$/.test(g3.inc) && g3.ses === 24, { parts: g3.parts, full: g3.full, inc: g3.inc });
  const g1 = ALL.find((p) => p.id === 'scara-gusa-1'), f3 = ALL.find((p) => p.id === 'scara-fata-3');
  check('Start Corp: a Liposonix and 2 Red Sculpt, 530 (value 1.200); Start Față: 2 Restart and 2 BioLifting Full Face, 490 (value 1.160, -57%); Primul contur: a HIFU on her zone and 5 BioLifting, 560 (value 1.140, -50%); Față mai fermă: its 2 HIFU on Gușă',
    c1.parts.map((x) => x.id + ':' + x.n).join() === 'liposonix:1,radiofrecventa:2' && c1.price === 530 && c1.full === 1200 && c1.b[0] === 'Liposonix și 2 Red Sculpt, pe zona ta' &&
    f1.parts.map((x) => x.id + ':' + x.n).join() === 'restart:2,biolifting-full-face:2' && f1.price === 490 && f1.full === 1160 && S.pctOf(f1.full, f1.price) === 57 &&
    g1.parts.map((x) => x.id + ':' + x.n).join() === 'hifu:1,biolifting:5' && g1.price === 560 && g1.full === 1140 && S.pctOf(g1.full, g1.price) === 50 && g1.zones.length === 5 &&
    f3.parts.slice(-1).map((x) => x.id + ':' + x.n + ':' + x.z).join() === 'hifu:2:Gușă' && f3.full === 10000, [f1.parts, f1.full, g1.parts, g1.full, f3.parts]);
  const qg3 = await S.quote('Arad', [{ id: 'scara-gusa-3', zone: 'Gușă' }]);
  check('Complet Gușă in the cart: one line, 4.760 (full 9.780), no zone, the desk reads what it holds', qg3.amount === 4760 && qg3.full === 9780 && qg3.lines[0].zone === '' && qg3.lines[0].name === 'Contur nou în 90 de zile' && /HIFU Decolteu, 3 ședințe/.test(qg3.lines[0].inc), qg3.lines);
  const tmOf = (id) => tm.find((p) => p.id === id) || {};
  check('Liposonix 397 / 640 and Red Sculpt 180 / 280 (one zone, one session, while -50% is on); their Full Body 2.100 (the owner\'s, 3.12) and 540, never dearer than the zones; their packages keep -50% (Liposonix × 2 640, Red Sculpt × 6 840)',
    tmOf('liposonix').price === 397 && tmOf('liposonix').full === 640 && tmOf('radiofrecventa').price === 180 && tmOf('radiofrecventa').full === 280 && tmOf('liposonix-toate').price === 2100 && tmOf('radiofrecventa-toate').price === 3 * 180 && tmOf('liposonix-x2').price === 640 && tmOf('radiofrecventa-x6').price === 840);
  check('only the posters are offered (the older problem packages stay priced for a cart that has one)', ALL.filter((p) => p.bundle && S.offered(p)).every((p) => p.ladder) && ALL.some((p) => p.bundle && !p.ladder && !S.offered(p)));
  check('the full price shown is the sessions one by one, so the crossed price is real', ALL.every((p) => p.full === listOf(p)), ALL.filter((p) => p.full !== listOf(p)).map((p) => p.id + ' ' + p.full + '/' + listOf(p)));
  const after = S.catalog('Timișoara', Date.parse('2026-12-09T10:00:00Z')).concat(S.catalog('Arad', Date.parse('2026-12-09T10:00:00Z')));
  const aBy = (id) => after.find((x) => x.id === id);
  const aList = (p) => (p.bundle ? p.parts.reduce((s, x) => { const q = aBy(x.id); return s + (q ? (x.z && q.zp && q.zp[x.z] ? q.zp[x.z].full : aList(q)) * x.n : 1e9); }, 0) : p.pack ? (aBy(p.base) || { full: 1e9 }).full * p.pack : p.full);
  const aDeep = after.filter((p) => !p.ladder && p.price * 2 < aList(p) - 1);
  check('after Black Friday too, no price is more than 50% off its sessions one by one', !aDeep.length, aDeep.map((p) => p.id + ' ' + p.price + '/' + aList(p)));
  check('after Black Friday every package sold costs less than its sessions one by one', after.filter((p) => p.pack && S.sold(p)).every((p) => { const b = after.find((x) => x.id === p.base); return b && p.price < b.price * p.pack; }));
  // the problem packages (the owner, 25.11): their treatments at the price list (its packages), the sum at -50%
  const bg = tm.find((p) => p.id === 'pachet-gusa'), bt = ar.find((p) => p.id === 'pachet-tonifiere');
  check('problem package: Gușă și contur = HIFU 290 + BioLifting × 4 680 = 970 → 485, on the zones its name fits (gușă, contur, gât; 25.11), booked as HIFU', bg && bg.bundle && bg.full === 970 && bg.price === 485 && bg.zones.join() === 'Gușă,Gât,Contur mandibular' && bg.ref === 'hifu-o-zona-mica-faciala-1-sedinta' && bg.ses === 5, bg);
  check('problem package: none in a city without one of its treatments (EMS in Arad)', !bt && tm.some((p) => p.id === 'pachet-tonifiere'));
  const qb = await S.quote('Timișoara', [{ id: 'pachet-grasime', zone: 'Coapse interior' }]);
  check('a problem package in the cart: „Zonă mai suplă în 8 săptămâni, Coapse interior” 2.400 → 1.200', !qb.error && qb.amount === 1200 && qb.full === 2400 && qb.lines[0].name === 'Zonă mai suplă în 8 săptămâni, Coapse interior', qb);
  const qp = await S.quote('Arad', [{ id: 'biolifting-x4', zone: 'Gușă' }]);
  check('a package in the cart: BioLifting Gușă · 4 ședințe = 4 × 170 = 680 → 340, its first session booked on the package', !qp.error && qp.amount === 340 && qp.full === 680 && qp.lines[0].name === 'BioLifting Gușă · 4 ședințe' && qp.main.id === 'radiofrecventa-o-zona-mica-faciala-4-sedinte', qp);
  check('pairs only of the same city', ar.every((p) => p.pairs.every((id) => ar.some((x) => x.id === id))));
  let q = await S.quote('Timișoara', [{ id: 'liposonix', zone: 'Abdomen inferior', qty: 2 }, { id: 'ems', zone: 'Coapse' }]);
  // 2 sessions of Liposonix are its 2-session package, at half of 2 sessions (640, full 1.280), never 490 (the owner, 26.11)
  // (2 zones, 3.12: -10%, the package already at half its list price, EMS 17 lei off)
  check('cart: Liposonix Abdomen × 2 is its 2-session package (640) + EMS Coapse (170, its own price, 2.12) = 810, full 1.530, -47%; 2 zones -10%: the package already at half its list price, EMS -17 → 793', q.sub === 810 && q.extra.off === 17 && q.amount === 793 && q.full === 1530 && q.saved === 737 && q.pct === 47, q);
  // prices of their own (the owner, 2.12: „la acesta nu o să mai fie 50% reducere”): the session, never its packages
  const own = (id) => (tm.find((p) => p.id === id) || {});
  check('own prices: BioLifting 119/170, hidratare 250/350, Restart 190/300, Sebum Off 350/420, antirid 270/370, EMS 170/250', own('biolifting').price === 119 && own('biolifting').full === 170 && own('hidratare').price === 250 && own('restart').price === 190 && own('sebum-off').price === 350 && own('antirid').price === 270 && own('ems').price === 170 && own('ems').full === 250);
  check('own prices: the packages keep -50% (BioLifting × 4 = 340, EMS × 6 = 750), BioLifting Full Face stays 140, EMS Full Body = 3 × 170', own('biolifting-x4').price === 340 && own('ems-x6').price === 750 && own('biolifting-full-face').price === 140 && own('ems-toate').price === 510);
  check('own prices: a problem package with one of them keeps -50% (Ten luminos din prima zi: Restart + masaj = 460 → 230)', own('pachet-ten-start').price === 230 && own('pachet-ten-start').full === 460, own('pachet-ten-start'));
  check('own prices: a cart with only -50% says -50%', (await S.quote('Timișoara', [{ id: 'hifu', zone: 'Pomeți' }])).pct === 50);
  // ---- HIFU on the face, each zone its own price (the owner, 2.12: „HIFU gușă să nu mai fie redus la 145 lei, să rămână 190 lei redus
  // de la 290 lei”, „gât 249 redus de la 350 și decolteu 249 redus de la 400”, „contur tot 190 lei redus de la 290 lei”; Pomeți and
  // Frunte as before) and HIFU Full Face holds gușa, conturul, pomeții și fruntea, never the neck or the décolleté (2.12)
  const HZ = { 'Gușă': [190, 290], 'Contur mandibular': [190, 290], 'Gât': [249, 350], 'Decolteu': [249, 400], 'Pomeți': [145, 290], 'Frunte': [145, 290] };
  const hf = own('hifu'), ffp = own('hifu-full-face');
  check('HIFU: eight zones (Decolteu, the eyes and the mouth new: 145 / 290, 3.12), the zones\' own prices in the catalog (zp), its own price 145 / 290 for the others; BioLifting and the gușă posters Start and Recomandat keep their 5 zones (Complet has none: its HIFU is on fixed zones)',
    hf.zones.join() === 'Gușă,Gât,Contur mandibular,Pomeți,Frunte,Zona ochilor (laba gâștei),Zona gurii (riduri cod de bare),Decolteu' && hf.zp['Zona ochilor (laba gâștei)'].price === 145 && hf.zp['Zona gurii (riduri cod de bare)'].full === 290 && hf.price === 145 && hf.full === 290 && hf.zp && hf.zp['Gușă'].price === 190 && hf.zp['Decolteu'].full === 400 && !hf.zp['Pomeți'] && !hf.zp['Frunte'] &&
    own('biolifting').zones.join() === 'Gușă,Gât,Contur mandibular,Pomeți,Frunte' && !own('biolifting').zp && ALL.filter((p) => p.ladder === 'gusa').every((p) => p.zones.join() === (p.tier === 3 ? '' : 'Gușă,Gât,Contur mandibular,Pomeți,Frunte')), { z: hf.zones, zp: hf.zp });
  const zoneBad = [];
  for (const city of ['Timișoara', 'Arad']) {
    for (const [z, [pay, full]] of Object.entries(HZ)) {
      const zq = await S.quote(city, [{ id: 'hifu', zone: z }]);
      const zh = await H.add({ key: 'kz', city, svc: { id: 'custom', title: 'Prima ședință · comandă online: HIFU ' + z, price: 1, old: 1, minutes: 15, cat: 'faciale', treatment: 'hifu-o-zona-mica-faciala-1-sedinta' }, cart: { items: [{ id: 'hifu', zone: z }], visit: 'first' }, date: '2026-11-26', time: '09:00', endTime: '09:15' });
      const zpq = await P.KINDS.shop.quote({ ref: zh.id, input: { amount: 1 } });
      if (zq.amount !== pay || zq.full !== full || zq.lines[0].name !== 'HIFU ' + z || zpq.amount !== pay || zpq.full !== full) zoneBad.push({ city, z, q: [zq.amount, zq.full, zq.lines[0].name], pay: [zpq.amount, zpq.full] });
    }
  }
  check('HIFU, each zone in both clinics: the quote and the payment at its price (Gușă and Contur 190 / 290, Gât 249 / 350, Decolteu 249 / 400, Pomeți and Frunte 145 / 290)', !zoneBad.length, zoneBad);
  const gg = await S.quote('Timișoara', [{ id: 'hifu', zone: 'Gușă', qty: 1 }, { id: 'hifu', zone: 'Gât', qty: 3 }]);
  const ggh = await H.add({ key: 'kgg', city: 'Timișoara', svc: { id: 'custom', title: 'x', price: 1, old: 1, minutes: 30, cat: 'faciale', treatment: 'hifu-o-zona-mica-faciala-1-sedinta' }, cart: { items: [{ id: 'hifu', zone: 'Gușă', qty: 1 }, { id: 'hifu', zone: 'Gât', qty: 3 }], visit: 'first' }, date: '2026-11-26', time: '09:30', endTime: '10:00' });
  const ggp = await P.KINDS.shop.quote({ ref: ggh.id, input: {} });
  check('HIFU Gușă × 1 + Gât × 3: 190 + 3 × 249 = 937 lei (full 290 + 3 × 350 = 1.340), 2 zones -10% (3.12) = 844, the payment the same', gg.sub === 937 && gg.extra.off === 93 && gg.amount === 844 && gg.full === 1340 && gg.lines[1].price === 747 && gg.lines[1].qty === 3 && ggp.amount === 844 && ggp.full === 1340, { q: [gg.amount, gg.full], p: [ggp.amount, ggp.full] });
  const fg = await S.quote('Arad', [{ id: 'hifu-full-face' }, { id: 'hifu', zone: 'Gât' }]);
  const fgh = await H.add({ key: 'kfg', city: 'Arad', svc: { id: 'custom', title: 'x', price: 1, old: 1, minutes: 90, cat: 'faciale', treatment: 'hifu-full-face-1-sedinta' }, cart: { items: [{ id: 'hifu-full-face', zone: '' }, { id: 'hifu', zone: 'Gât' }], visit: 'first' }, date: '2026-11-26', time: '11:00', endTime: '12:30' });
  const fgp = await P.KINDS.shop.quote({ ref: fgh.id, input: {} });
  // (Full Face counts its four zones, 3.12: 5 zones, -20%; Full Face already at half its list price, Gât -49)
  check('HIFU Full Face + Gât: 510 + 249 = 759 lei (full 1.020 + 350 = 1.370), two lines; 5 zones -20% (Full Face at half its list price already, Gât -49) = 710, the payment the same', fg.sub === 759 && fg.extra.n === 5 && fg.extra.off === 49 && fg.amount === 710 && fg.full === 1370 && S.summary(fg) === 'HIFU Full Face + HIFU Gât' && fgp.amount === 710 && fgp.full === 1370, { q: [fg.amount, fg.full, S.summary(fg)], p: [fgp.amount, fgp.full] });
  check('HIFU Full Face holds gușa, conturul, pomeții și fruntea, never Gât or Decolteu (its 2-session package too); its price as it was, 510 / 1.020, under its own zones (190 + 190 + 145 + 145 = 670)',
    ffp.covers.join() === 'Gușă,Contur mandibular,Pomeți,Frunte' && ffp.coverText === 'gușa, conturul, pomeții și fruntea' && !ffp.covers.includes('Gât') && !ffp.covers.includes('Decolteu') && (own('hifu-full-face-x2').covers || []).join() === ffp.covers.join() &&
    ffp.price === 510 && ffp.full === 1020 && ffp.price < ffp.covers.reduce((s, z) => s + HZ[z][0], 0), { c: ffp.covers, p: ffp.price });
  check('no other product has zone prices or a cover but HIFU, Liposonix and HIFU corporal (3.12) (BioLifting Full Face holds every BioLifting zone, as before)', ALL.filter((p) => p.zp).every((p) => /^(hifu|liposonix|hifu-corp)$/.test(p.id)) && ALL.filter((p) => p.covers).every((p) => /^hifu-full-face/.test(p.id)) && !own('biolifting-full-face').covers);
  check('the names carry the zone', q.lines[0].name === 'Liposonix Abdomen inferior · 2 ședințe' && q.lines[1].name === 'EMS Coapse' && S.summary(q) === 'Liposonix Abdomen inferior · 2 ședințe + EMS Coapse', S.summary(q));
  check('a zone that is not the product’s: its first zone', (await S.quote('Timișoara', [{ id: 'liposonix', zone: 'Nas' }])).lines[0].zone === 'Abdomen inferior');
  check('at most 10 sessions of one', (await S.quote('Timișoara', [{ id: 'liposonix', qty: 99 }])).lines[0].qty === 10);
  check('no volume bonuses for now', q.reached.length === 0 && !q.next, q.reached);
  check('the main treatment is the dearest line (the Liposonix package, a session of 45 min)', q.main.minutes === 45 && q.main.id === 'liposonix-o-zona-corporala-2-sedinte', q.main);
  // her first visit holds the zones of its procedure (2.12: one HIFU card with its zones in the cart, v2/shop.js firstVisit)
  const qz = await S.quote('Timișoara', [{ id: 'hifu', zone: 'Gușă' }, { id: 'hifu', zone: 'Gât' }, { id: 'ems', zone: 'Coapse' }, { id: 'hifu', zone: 'Contur mandibular' }]);
  check('the first visit: HIFU on 3 zones is one visit of 3 × 15 = 45 min (EMS apart), not one zone of 15', qz.main.minutes === 45 && qz.main.id === 'hifu-o-zona-mica-faciala-1-sedinta', qz.main);
  const qx = await S.quote('Timișoara', ['Abdomen inferior', 'Abdomen superior', 'Flancuri'].map((z) => ({ id: 'liposonix', zone: z, qty: 2 })));
  check('the first visit: at most 90 min, like a Full Body (Liposonix on 3 zones × 2: the desk plans the rest)', qx.main.minutes === 90, qx.main);
  check('EMS in Arad: not in the city', (await S.quote('Arad', [{ id: 'ems' }])).error === 'not_in_city');
  check('an empty cart', (await S.quote('Timișoara', [])).error === 'empty');
  check('the massage is in the list: 160 → 80 (the owner, 25.11)', (tm.find((p) => p.id === 'masaj-facial') || {}).price === 80);
  // ---- after Black Friday: the list price minus the usual online bonus
  setNow('2026-12-11T22:00:01Z');
  q = await S.quote('Timișoara', [{ id: 'liposonix' }]);
  check('after 8.12 11:59:59 (prelungit de la 27.11, 29.11, 1.12, 4.12, apoi de la 6.12): 640 minus 10% = 576, not -50%', q.amount === 576 && !q.bf, q);
  check('after Black Friday the prices of their own stop too: BioLifting 170 minus 10% = 153', (S.catalog('Arad').find((p) => p.id === 'biolifting') || {}).price === 153);
  // HIFU's zones keep their own prices after it (the owner, 2.12); Pomeți and Frunte the usual online price (290 minus 10% = 261)
  const aHZ = Object.assign({}, HZ, { 'Pomeți': [261, 290], 'Frunte': [261, 290] }), aBad = [];
  for (const [z, [pay, full]] of Object.entries(aHZ)) { const x = await S.quote('Arad', [{ id: 'hifu', zone: z }]); if (x.amount !== pay || x.full !== full) aBad.push([z, x.amount, x.full]); }
  check('after Black Friday HIFU Gușă and Contur stay 190 / 290, Gât and Decolteu 249 / 350 and 400; Pomeți and Frunte 261 / 290', !aBad.length, aBad);
  const aff = await S.quote('Arad', [{ id: 'hifu-full-face' }, { id: 'hifu', zone: 'Decolteu', qty: 2 }]);
  check('after Black Friday: HIFU Full Face 902, never dearer than its four zones (Gușă 190 + Contur 190 + Pomeți 261 + Frunte 261; its own 1.020 minus 10% would be 918) + Decolteu × 2 498 = 1.400; 5 zones -20% (3.12): 902 -180, Decolteu -98 (half its 800) = 1.122', aff.sub === 1400 && aff.extra.n === 5 && aff.extra.off === 278 && aff.amount === 1122 && aff.lines[0].price === 902 && aff.lines[1].price === 498, aff.lines.map((l) => l.name + ' ' + l.price));
  const ffA = S.catalog('Arad').find((p) => p.id === 'hifu-full-face'), ff2A = S.catalog('Arad').find((p) => p.id === 'hifu-full-face-x2'), qff2 = await S.quote('Arad', [{ id: 'hifu-full-face', qty: 2 }]);
  check('after Black Friday: Full Face 902 on its page (the catalog) and in a direct cart line; its 2 sessions the price list package 1.611, under 2 × 902 (in the cart its four zones -20%, 3.12: 1.289)', ffA.price === 902 && ffA.full === 1020 && ff2A.price === 1611 && ff2A.price <= 2 * 902 && qff2.sub === 1611 && qff2.amount === 1289 && qff2.lines[0].id === 'hifu-full-face-x2', [ffA.price, ff2A.price, qff2.amount]);
  setNow('2026-12-11T21:59:58Z');
  check('one second before the end: still -50% (HIFU Pomeți 145)', (await S.quote('Timișoara', [{ id: 'hifu', zone: 'Pomeți' }])).amount === 145);
  setNow('2026-11-25T10:00:00Z');
  await store.writeJSON('data/shop-bonus.json', { tiers: [{ at: 600, title: 'Test' }] });
  check('data/shop-bonus.json brings the steps back', (await S.tiers()).length === 1 && (await S.tiers())[0].at === 600);
  await store.writeJSON('data/shop-bonus.json', null);
  // ---- the payment's sum comes from the hold's cart, never the page
  const h = await H.add({ key: 'k', city: 'Timișoara', svc: { id: 'custom', title: 'Prima ședință · comandă online: Liposonix Abdomen · 2 ședințe + EMS Coapse', price: 793, old: 1530, minutes: 45, cat: 'corporale', treatment: lipo.ref },
    cart: { items: [{ id: 'liposonix', zone: 'Abdomen', qty: 2 }, { id: 'ems', zone: 'Coapse' }], visit: 'first' }, date: '2026-11-26', time: '10:00', endTime: '10:45' });
  const pq = await P.KINDS.shop.quote({ ref: h.id, input: { amount: 1 } });
  check('pay quote: 793 lei, full 1.530, -47% Reduceri de Crăciun (EMS has its own price) and -17 lei for 2 zones, said', pq.amount === 793 && pq.full === 1530 && pq.bonus.type === 'pct' && pq.bonus.pct === 47 && pq.bonus.line === '-47% Reduceri de Crăciun, -17 lei pentru 2 zone' && pq.bonusText === '-47% Reduceri de Crăciun, -17 lei pentru 2 zone', pq);
  setNow('2026-11-25T10:20:00Z');
  check('the hold ran out (15 min): nothing to pay', (await P.KINDS.shop.quote({ ref: h.id })).error === 'expired');
  // ---- paid (myPOS's signed word, pay.js markPaid → the handler): the booking made from the hold, paid, in Încasări
  setNow('2026-11-25T10:05:00Z');
  await H.patch(h.id, (x) => { x.contact = { name: 'Proba Test', phone: '0700000123', consent: true }; });
  const o = { id: 'C360-test1', kind: 'shop', ref: h.id, amount: 793, full: 1530, bonus: pq.bonus, title: pq.title, city: 'Timișoara', name: 'Proba Test', phone: '0700000123', mypos: { ref: 'R1', at: new RealDate(NOW).toISOString() }, paidAt: new RealDate(NOW).toISOString() };
  const r = await P.KINDS.shop.paid(o).catch((e) => ({ err: e.message, stack: e.stack }));
  const appts = await store.readJSON('data/appointments.json', []);
  const a = appts.find((x) => x.id === r.appt);
  check('paid: the booking is made, confirmed and paid online (793 lei)', a && a.pay === 'online-paid' && a.paidOnline.amount === 793 && a.status === 'confirmata' && a.date === '2026-11-26' && a.time === '10:00', r);
  check('the booking says what was bought', a && /comandă online/.test(a.treatment) && /Plată online 793 lei/.test(a.note), a && { t: a.treatment, n: a.note });
  const sale = (await store.readJSON('data/sales.json', [])).find((x) => x.id === r.sale);
  check('a row in Încasări, 793 lei, card, online', sale && sale.amount === 793 && sale.method === 'card', sale);
  check('the hold knows its booking', (await H.get(h.id)).bookingId === a.id);
  const r2 = await P.KINDS.shop.paid(o);
  check('the handler twice: one booking, one sale', r2.appt === a.id && (await store.readJSON('data/appointments.json', [])).length === 1 && (await store.readJSON('data/sales.json', [])).length === 1, r2);
  // ---- „Rezerv cu avans” (the owner, 26.11): 49 lei online, the price of the cart kept on the booking, the rest at the clinic
  // the deposit is off (the owner, 26.11 evening: „vreau înapoi cu plata integral”): no new hold takes one; a hold made with one still pays it
  check('the deposit is off: no new hold takes one (the whole sum is paid)', S.DEPOSIT_ON === false && S.depositOf(640, false) === 0 && S.depositOf(640, true) === 0);
  const hd = await H.add({ key: 'k2', city: 'Timișoara', deposit: 49, svc: { id: 'custom', title: 'Prima ședință · comandă online: Liposonix Abdomen · 2 ședințe', price: 640, old: 1280, minutes: 45, cat: 'corporale', treatment: lipo.ref },
    cart: { items: [{ id: 'liposonix', zone: 'Abdomen', qty: 2 }], visit: 'first' }, order: ['Liposonix Abdomen · 2 ședințe'], multi: true, date: '2026-11-27', time: '11:00', endTime: '11:45' });
  const dq = await P.KINDS.shop.quote({ ref: hd.id, input: { amount: 1 } });
  check('deposit quote: 49 lei now, the rest (591) said, the title says „Avans”', dq.amount === 49 && dq.full === 49 && /^Avans · /.test(dq.title) && /591 lei la clinică/.test(dq.bonusText) && dq.deposit.rest === 591, dq);
  await H.patch(hd.id, (x) => { x.contact = { name: 'Proba Avans', phone: '0700000124', consent: true }; });
  const od = { id: 'C360-test2', kind: 'shop', ref: hd.id, amount: 49, full: 49, bonus: dq.bonus, title: dq.title, city: 'Timișoara', name: 'Proba Avans', phone: '0700000124', mypos: { ref: 'R2', at: new RealDate(NOW).toISOString() }, paidAt: new RealDate(NOW).toISOString() };
  const rd = await P.KINDS.shop.paid(od).catch((e) => ({ err: e.message, stack: e.stack }));
  const ad = (await store.readJSON('data/appointments.json', [])).find((x) => x.id === rd.appt);
  check('deposit paid: the booking is confirmed, 640 lei, 49 paid online, 591 to cash at the clinic', ad && ad.status === 'confirmata' && ad.amount === 640 && ad.paidOnline.amount === 49 && ad.deposit && ad.deposit.rest === 591 && /AVANS ONLINE 49 lei\. DE ÎNCASAT LA CLINICĂ: 591 lei/.test(ad.note) && !/Plată online 49/.test(ad.note), ad && { n: ad.note, d: ad.deposit, s: ad.status, amt: ad.amount });
  const sd = (await store.readJSON('data/sales.json', [])).find((x) => x.id === rd.sale);
  check('deposit in Încasări: 49 lei, „Avans online programare”, the rest said', sd && sd.amount === 49 && sd.label === 'Avans online programare' && /restul de 591 lei la clinică/.test(sd.treatment), sd);
  // ---- above 990 lei (George 29.11: „lasă așa o plată, dacă nu merge zicem să lase un avans de 990”): paid whole, one payment;
  // refused, her page asks for the 990 lei deposit (input.deposit), the rest at the clinic; never at 990 or less
  const hb = await H.add({ key: 'k4', city: 'Timișoara', svc: { id: 'custom', title: 'Prima ședință · comandă online: Liposonix Full Body', price: 2100, old: 4480, minutes: 90, cat: 'corporale', treatment: lipo.ref },
    cart: { items: [{ id: 'liposonix-toate', qty: 1 }], visit: 'first' }, order: ['Liposonix Full Body'], multi: false, date: '2026-11-27', time: '14:00', endTime: '15:30' });
  const bw = await P.KINDS.shop.quote({ ref: hb.id, input: {} });
  check('above 990: the whole 2.100 lei in one payment (Full Body, the owner\'s price, 3.12), the deposit only offered (canDeposit), the hold untouched', bw.amount === 2100 && bw.canDeposit === true && !bw.deposit && !(await H.get(hb.id)).deposit, bw);
  const bq = await P.KINDS.shop.quote({ ref: hb.id, input: { deposit: true } });
  check('refused, she asks for the deposit: 990 now, the rest (1.110) said, the hold keeps it', bq.amount === 990 && bq.deposit && bq.deposit.total === 2100 && bq.deposit.rest === 1110 && /^Avans · /.test(bq.title) && /1\.110 lei la clinică/.test(bq.bonusText) && (await H.get(hb.id)).deposit === 990, bq);
  await H.patch(hb.id, (x) => { x.contact = { name: 'Proba Mare', phone: '0700000126', consent: true }; });
  const ob = { id: 'C360-test3', kind: 'shop', ref: hb.id, amount: 990, full: 990, bonus: bq.bonus, title: bq.title, city: 'Timișoara', name: 'Proba Mare', phone: '0700000126', mypos: { ref: 'R3', at: new RealDate(NOW).toISOString() }, paidAt: new RealDate(NOW).toISOString() };
  const rb = await P.KINDS.shop.paid(ob).catch((e) => ({ err: e.message, stack: e.stack }));
  const ab = (await store.readJSON('data/appointments.json', [])).find((x) => x.id === rb.appt);
  check('the deposit paid: the booking is confirmed, 2.100 lei, 990 paid online, 1.110 to cash at the clinic', ab && ab.status === 'confirmata' && ab.amount === 2100 && ab.paidOnline.amount === 990 && ab.deposit && ab.deposit.rest === 1110 && /AVANS ONLINE 990 lei\. DE ÎNCASAT LA CLINICĂ: 1110 lei/.test(ab.note), ab ? { n: ab.note, d: ab.deposit, amt: ab.amount } : rb);
  const sb = (await store.readJSON('data/sales.json', [])).find((x) => x.id === rb.sale);
  check('the deposit in Încasări: 990 lei, „Avans online programare”, the rest said', sb && sb.amount === 990 && sb.label === 'Avans online programare' && /restul de 1110 lei la clinică/.test(sb.treatment), sb);
  const hs = await H.add({ key: 'k5', city: 'Timișoara', svc: { id: 'custom', title: 'Prima ședință · comandă online: Liposonix Abdomen', price: 320, old: 640, minutes: 45, cat: 'corporale', treatment: lipo.ref },
    cart: { items: [{ id: 'liposonix', zone: 'Abdomen', qty: 1 }], visit: 'first' }, date: '2026-11-27', time: '16:00', endTime: '16:45' });
  const sq = await P.KINDS.shop.quote({ ref: hs.id, input: { deposit: true } });
  check('990 or less: always the whole sum, no deposit even if asked', sq.amount === 397 && !sq.deposit && !sq.canDeposit && !(await H.get(hs.id)).deposit, sq);
  // ---- HIFU corporal at Liposonix's price (the owner, 3.12: „HIFU-ul corporal fă la același preț ca Liposonix”): 397 a zone while
  // the discount lasts, crossed its own list price (620, the price list), its Full Body the zones' sum, its 2-session package as it
  // was (half of its sessions, 620); after the discount ends the usual online price, like Liposonix (620 minus 10% = 558)
  const NOW0 = NOW;
  setNow('2026-12-03T10:00:00Z');
  const hcT = S.catalog('Timișoara'), hcA = S.catalog('Arad'), hcAfter = S.catalog('Arad', AFTER);
  const hcOf = (l, id) => l.find((p) => p.id === id) || {};
  const qhc = await S.quote('Arad', [{ id: 'hifu-corp', zone: 'Brațe' }]), qhg = await S.quote('Arad', [{ id: 'hifu-corp', zone: 'Gambe' }]);
  // (then, 3.12: a price per zone, the same table as Liposonix, Full Body 2.100; Gambe, not in his table, the treatment's 397)
  const LZ = { 'Abdomen inferior': 397, 'Abdomen superior': 367, 'Flancuri': 419, 'Coapse interior': 359, 'Coapse exterior': 409, 'Brațe': 329, 'Zona lombară': 349 };
  check('HIFU corporal and Liposonix: the owner\'s table per zone (Abdomen inferior 397, superior 367, Flancuri 419, Coapse interior 359, exterior 409, Brațe 329, Zona lombară 349), crossed their list price (620, 640), Gambe 397; Full Body 2.100 both (crossed 4.340, 4.480); HIFU 2 sessions 620; the cart Brațe 329, Gambe 397; after the end 558 and 576 (list minus 10%), no zone prices',
    [hcT, hcA].every((l) => hcOf(l, 'hifu-corp').price === 397 && hcOf(l, 'hifu-corp').full === 620 && ['hifu-corp', 'liposonix'].every((id) => hcOf(l, id).zones.every((z) => z === 'Gambe' ? !hcOf(l, id).zp[z] : hcOf(l, id).zp[z].price === LZ[z] && hcOf(l, id).zp[z].full === hcOf(l, id).full)) && hcOf(l, 'liposonix-toate').price === 2100 && hcOf(l, 'hifu-corp-toate').price === 2100 && hcOf(l, 'hifu-corp-toate').full === 4340 && hcOf(l, 'hifu-corp-x2').price === 620 && hcOf(l, 'hifu-corp-x2').full === 1240) &&
    qhc.amount === 329 && qhc.full === 620 && qhg.amount === 397 && hcOf(hcAfter, 'hifu-corp').price === 558 && hcOf(hcAfter, 'liposonix').price === 576 && !hcOf(hcAfter, 'liposonix').zp && hcOf(hcAfter, 'liposonix-toate').price === 4032, { t: hcOf(hcT, 'hifu-corp'), q: [qhc.amount, qhc.full], after: hcOf(hcAfter, 'hifu-corp').price });
  // (the package with 2 HIFU corporal, Corpul tău nou în 90 de zile: still under its contents in the cart, now and after)
  const c3r = ladRows.filter((r) => r.id === 'scara-corp-3');
  check('Corpul tău nou în 90 de zile (2 HIFU corporal in it): 4.990, under its contents in the cart with the extra (5.900 now, 7.121 after), both clinics',
    c3r.length === 2 && c3r.every((r) => r.price === 4990 && r.now === 5900 && r.after === 7121), c3r);
  // ---- the extra for more in the cart (the owner, 3.12: „să se mai adauge reduceri dacă adaugă mai multe chestii… nu cu mult, dar
  // să se vadă”): each zone of each treatment counts once, 2 → -10%, 3 → -15%, 4 or more → -20%, never past half a line's list price
  const ZL = ['Abdomen inferior', 'Abdomen superior', 'Flancuri', 'Brațe', 'Zona lombară'];
  const lipoN = await Promise.all([1, 2, 3, 4, 5].map((n) => S.quote('Timișoara', ZL.slice(0, n).map((z) => ({ id: 'liposonix', zone: z })))));
  check('Liposonix on 1 to 5 zones (Abdomen inferior 397, superior 367, Flancuri 419, Brațe 329, Zona lombară 349): 397; 764 -10% = 688 (-76, crossed 1.280); 1.183 -15% = 1.014; 1.512 -20% = 1.296 and 1.861 = 1.616, each line stopped at half its list price (320)',
    lipoN.map((q) => [q.extra.n, q.extra.pct, q.sub, q.extra.off, q.amount, q.full].join('/')).join() === '1/0/397/0/397/640,2/10/764/76/688/1280,3/15/1183/169/1014/1920,4/20/1512/216/1296/2560,5/20/1861/245/1616/3200' &&
    lipoN[1].extra.word === '2 zone' && S.extraLine(lipoN[1]) === 'Reducere pentru 2 zone: -76 lei' && lipoN[1].saved === 592 && lipoN[1].pct === 40,
    lipoN.map((q) => [q.extra.n, q.extra.pct, q.sub, q.extra.off, q.amount, q.full].join('/')));
  check('the next step said to the page: 1 → 2 (-10%), 2 → 3 (-15%), 3 → 4 (-20%), none from 4', JSON.stringify(lipoN.map((q) => q.extra.next)) === '[{"n":2,"pct":10},{"n":3,"pct":15},{"n":4,"pct":20},null,null]', lipoN.map((q) => q.extra.next));
  // (the sessions do not multiply the count: Liposonix Abdomen inferior × 3 is one zone; with HIFU Gușă two)
  const qs3 = await S.quote('Timișoara', [{ id: 'liposonix', zone: 'Abdomen inferior', qty: 3 }]), qs3b = await S.quote('Timișoara', [{ id: 'liposonix', zone: 'Abdomen inferior', qty: 3 }, { id: 'hifu', zone: 'Gușă' }]);
  check('sessions do not count: Liposonix Abdomen inferior × 3 alone is one zone (1.191, no extra); with HIFU Gușă two zones, -10% on both (1.381 → 1.243)',
    qs3.extra.n === 1 && qs3.amount === 1191 && qs3b.extra.n === 2 && qs3b.extra.pct === 10 && qs3b.sub === 1381 && qs3b.amount === 1243, [qs3.extra, qs3b.extra, qs3b.amount]);
  // (three treatments, one without zones: „3 tratamente”)
  const qmix = await S.quote('Arad', [{ id: 'hifu', zone: 'Gușă' }, { id: 'biolifting', zone: 'Gușă' }, { id: 'restart' }]);
  check('HIFU Gușă + BioLifting Gușă + Restart: 3 tratamente, -15% = 499 → 425', qmix.extra.n === 3 && qmix.extra.pct === 15 && qmix.sub === 499 && qmix.amount === 425 && qmix.extra.word === '3 tratamente', qmix.extra);
  // (never past half a line's list price: a line at half already gets nothing; every cart above, the lines' list halves)
  const capC = [[{ id: 'liposonix', zone: 'Brațe', qty: 2 }, { id: 'radiofrecventa', zone: 'Brațe', qty: 6 }], [{ id: 'hifu', zone: 'Pomeți' }, { id: 'hifu', zone: 'Frunte' }, { id: 'masaj-facial' }], ZL.map((z) => ({ id: 'liposonix', zone: z, qty: 2 }))];
  const capQ = await Promise.all(capC.map((it) => S.quote('Timișoara', it))), capA = await Promise.all(capC.map((it) => S.quote('Timișoara', it, AFTER)));
  const halfOf = (q) => q.lines.reduce((s, l) => s + l.full / 2, 0);
  check('the 50% cap: lines already at half their list price get nothing more (Liposonix × 2 and Red Sculpt × 6, HIFU Pomeți and Frunte and the massage, 5 zones of Liposonix × 2), now; after the end they get it, never under half',
    capQ.every((q) => q.extra.n >= 2 && q.extra.off === 0 && q.amount === q.sub) && capA.every((q) => q.extra.off > 0 && q.amount >= halfOf(q)) && lipoN.concat(capQ, capA).every((q) => q.amount >= halfOf(q)),
    { now: capQ.map((q) => [q.extra.n, q.extra.off, q.amount]), after: capA.map((q) => [q.extra.n, q.extra.off, q.amount, halfOf(q)]) });
  // (the packages and the Card de Sărbători: neither counted nor reduced)
  const qpk = await S.quote('Timișoara', [{ id: 'scara-corp-2', zone: 'Brațe' }, { id: 'scara-gusa-2', zone: 'Gușă' }, { id: 'pachet-grasime', zone: 'Coapse interior' }]), qpk1 = await S.quote('Timișoara', [{ id: 'scara-corp-2', zone: 'Brațe' }, { id: 'liposonix', zone: 'Brațe' }]);
  check('packages neither count nor get the extra: three packages 960 + 920 + 1.200 = 3.080; a package and one Liposonix zone 960 + 329 (Brațe) = 1.289',
    qpk.extra.n === 0 && qpk.extra.off === 0 && qpk.amount === 3080 && qpk1.extra.n === 1 && qpk1.amount === 1289, [qpk.extra, qpk.amount, qpk1.extra, qpk1.amount]);
  // ---- what she pays is what the cart shows: the payment's quote from the hold's cart, now and after the end; the card on top at its own price
  const hx = await H.add({ key: 'kx', city: 'Timișoara', svc: { id: 'custom', title: 'Prima ședință · comandă online: Liposonix Abdomen inferior + Liposonix Abdomen superior', price: 715, old: 1280, minutes: 90, cat: 'corporale', treatment: lipo.ref },
    cart: { items: [{ id: 'liposonix', zone: 'Abdomen inferior' }, { id: 'liposonix', zone: 'Abdomen superior' }], visit: 'first' }, date: '2026-12-04', time: '10:00', endTime: '11:30' });
  const px2 = await P.KINDS.shop.quote({ ref: hx.id, input: {} });
  check('paid: Liposonix Abdomen inferior + superior (397 + 367), 688 lei in one payment (full 1.280), „-40% Reduceri de Crăciun, -76 lei pentru 2 zone”',
    px2.amount === 688 && px2.full === 1280 && px2.bonusText === '-40% Reduceri de Crăciun, -76 lei pentru 2 zone' && px2.bonus.line === px2.bonusText && /Liposonix Abdomen inferior \+ Liposonix Abdomen superior/.test(px2.title), px2);
  const hxc = await H.add({ key: 'kxc', city: 'Timișoara', svc: { id: 'custom', title: 'Prima ședință · comandă online: Liposonix', price: 715, old: 1280, minutes: 90, cat: 'corporale', treatment: lipo.ref },
    cart: { items: [{ id: 'liposonix', zone: 'Abdomen inferior' }, { id: 'liposonix', zone: 'Abdomen superior' }], visit: 'first', card: { tier: 490, qty: 1 } }, date: '2026-12-04', time: '12:00', endTime: '13:30' });
  const pxc = await P.KINDS.shop.quote({ ref: hxc.id, input: {} }).catch((e) => ({ error: e.message }));
  check('with the Card de Sărbători in the cart: the treatments 688 (their extra), the card at its own price on top, never reduced', !pxc.error && pxc.amount - 688 > 0 && pxc.full - 1280 === pxc.amount - 688 && /Liposonix/.test(pxc.title), pxc);
  setNow('2026-12-09T08:00:00Z');
  const hxa = await H.add({ key: 'kxa', city: 'Arad', svc: { id: 'custom', title: 'Prima ședință · comandă online: HIFU Brațe + HIFU Gambe + Liposonix Flancuri', price: 1439, old: 1880, minutes: 90, cat: 'corporale', treatment: 'hifu-o-zona-corporala-1-sedinta' },
    cart: { items: [{ id: 'hifu-corp', zone: 'Brațe' }, { id: 'hifu-corp', zone: 'Gambe' }, { id: 'liposonix', zone: 'Flancuri' }], visit: 'first' }, date: '2026-12-10', time: '10:00', endTime: '11:30' });
  const pxa = await P.KINDS.shop.quote({ ref: hxa.id, input: {} }), qxa = await S.quote('Arad', [{ id: 'hifu-corp', zone: 'Brațe' }, { id: 'hifu-corp', zone: 'Gambe' }, { id: 'liposonix', zone: 'Flancuri' }]);
  check('after the end (7.12): HIFU Brațe + Gambe + Liposonix Flancuri = 558 + 558 + 576 = 1.692, 3 zones -15% = 1.439; the payment the same, „-10% la plata online, -253 lei pentru 3 zone”',
    !qxa.bf && qxa.sub === 1692 && qxa.extra.pct === 15 && qxa.amount === 1439 && pxa.amount === 1439 && pxa.full === 1880 && pxa.bonusText === '-10% la plata online, -253 lei pentru 3 zone', { q: [qxa.sub, qxa.extra, qxa.amount], p: [pxa.amount, pxa.full, pxa.bonusText] });
  setNow('2026-12-03T10:00:00Z');
  // the guard counts the extra: Start Corp's contents (a Liposonix and a Red Sculpt, one zone) cost 577 - 57 = 520 in the cart now
  const c1d = S.catalog('Timișoara', AFTER).find((p) => p.id === 'scara-corp-1');
  check('the packages\' guard counts the extra: Start Corp\'s contents (Liposonix + 2 Red Sculpt on one zone) cost 644 in the cart now on Brațe, 972 after the end, both above its 530',
    S.cartFloor(c1d, S.catalog('Timișoara')).cost === 644 && S.cartFloor(c1d, S.catalog('Timișoara', AFTER)).cost === 972, [S.cartFloor(c1d, S.catalog('Timișoara')), S.cartFloor(c1d, S.catalog('Timișoara', AFTER))]);
  // the rule to the pages (the steps, the cap); the cart and the product page show it from there, the server decides
  const tx = await S.terms();
  check('/api/shop terms: the extra\'s steps and its cap for the pages; the cart says „Reducere pentru 2 zone: -10%” and „Adaugă încă o zonă sau un tratament și primești … la toate”, the product page takes the same sum, the order\'s line for the desk',
    JSON.stringify(tx.extra) === '{"steps":[[2,10],[3,15],[4,20]],"cap":50}' && SJ.includes('D.terms.extra') && SJ.includes("'Reducere pentru ' + x.word + ': -' + x.pct + '%'") && SJ.includes("'Adaugă încă o zonă sau un tratament și primești -' + x.next.pct + '% la toate'") && PJ.includes('C360Shop.extra') &&
    fs.readFileSync(path.join(__dirname, '..', 'api', 'shop.js'), 'utf8').includes('S.extraLine(q)'), tx.extra);
  // the laser says its device is certified under its name (the owner, 3.12), the Oferte tiles say „de la” the lowest zone
  check('the laser packages carry „Aparat certificat medical” (the banners and the cart show it under the name); the Oferte tiles „de la” their lowest zone',
    ['scara-epilare', 'scara-epilare-ia'].every((id) => (tm.find((p) => p.id === id) || {}).cert === 'Aparat certificat medical') && SJ.includes('pst-cert') && SJ.includes('certOf(g.bp)') && SJ.includes("(t.from ? 'de la ' : '')"));
  // the whole ladder on each package's page (the owner, 3.12): its area's three packages as rows in the buy box, the page's own
  // ticked, the middle one „Recomandat”, each at its catalog price; a tap makes the page that package's (v2/pk.js, old pages too)
  const PKJ = fs.readFileSync(path.join(__dirname, '..', 'v2', 'pk.js'), 'utf8'), pkLad = S.catalog('').filter((p) => p.ladder && S.offered(p) && !/^scara-epilare/.test(p.id));
  const pkRows = pkLad.map((k) => {
    const f = path.join(__dirname, '..', 'v2', 'src', 'pachet-' + k.id.replace(/^scara-/, '') + '.html'), h = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
    const rows = [...h.matchAll(/<button type="button" role="radio"( class="rec")? data-tp-zone="([^"]+)" data-pk-pick="[^"]+" aria-pressed="(true|false)"[^>]*>.*?data-pk-zp>([^<]+)</g)].map((m) => ({ id: m[2], rec: !!m[1], on: m[3] === 'true', pr: m[4] }));
    const mates = pkLad.filter((x) => x.ladder === k.ladder).sort((a, b) => a.tier - b.tier);
    return { id: k.id, ok: rows.length === mates.length && rows.every((r, i) => r.id === mates[i].id && r.on === (r.id === k.id) && r.rec === (mates[i].tier === 2) && r.pr.replace(/\D/g, '') === String(mates[i].price)) && /class="tp-tot pk-tot"/.test(h) &&
      // (George, 3.12, variant A: a short name and one small line „6 ședințe · 160 lei/ședință”, no „în medie”)
      h.includes('class="tp-zl">Primul pas<small>') && h.includes('class="tp-zl">90 de zile<small>') && !/class="tp-zl">[^<]*<small>[^<]*în medie/.test(h), rows };
  });
  check('every package page offers its area\'s whole ladder (cheapest, recommended, biggest) at the catalog prices, its own ticked, with a Total; v2/pk.js switches the page and its address, and draws the rows on a page without them',
    pkRows.length === 9 && pkRows.every((r) => r.ok) && PKJ.includes('[data-pk-pick]') && PKJ.includes('history.replaceState(null, \'\', urlOf(P.id)') && PKJ.includes("s.addMany([{ id: P.id, zone: zone, qty: 1 }]"), pkRows.filter((r) => !r.ok));
  NOW = NOW0;
  // ---- the orders started and not paid → the Pipeline's Site tab (the owner, 26.11), once, after 20 minutes, no message to her
  const hu = await H.add({ key: 'k3', city: 'Arad', svc: { id: 'custom', title: 'Prima ședință · comandă online: HIFU Gușă', price: 145, old: 290, minutes: 15, cat: 'faciale', treatment: 'hifu-o-zona-mica-faciala-1-sedinta' },
    cart: { items: [{ id: 'hifu', zone: 'Gușă' }], visit: 'first' }, date: '2026-11-27', time: '12:00', endTime: '12:15' });
  const ou = { id: 'C360-testunpaid1', kind: 'shop', ref: hu.id, amount: 145, full: 290, title: 'Comandă online: HIFU Gușă', city: 'Arad', name: 'Proba Neplătit', phone: '+40700000125', status: 'open', createdAt: new RealDate(NOW).toISOString(), request: { code: 'X1', at: new RealDate(NOW).toISOString() }, src: { from: 'Reclamă Facebook/Instagram' } };
  await store.writeJSON('data/pay/' + ou.id + '.json', ou);
  await store.writeJSON('data/pay-open.json', [{ id: ou.id, at: ou.createdAt }]);
  const early = await P.checkoutLeads();
  setNow(new RealDate(NOW + 25 * 60e3).toISOString());
  const made = await P.checkoutLeads(), again = await P.checkoutLeads();
  const ul = (await store.readJSON('data/leads.json', [])).find((l) => l.phone && /700000125$/.test(l.phone));
  check('an unpaid order with her phone: a Site lead after 20 minutes, once, with what she chose, the sum and the hour', early.made === 0 && made.made === 1 && again.made === 0 && ul && ul.source === 'site' && ul.createdBy === 'site-checkout' && ul.location === 'Arad' && /Comandă neplătită: HIFU Gușă/.test(ul.interest) && (ul.activities || []).some((x) => /145 lei\. Alesese 27\.11\.2026 12:00/.test(x.text || '')), { early, made, again, ul: ul && { i: ul.interest, s: ul.source, a: (ul.activities || []).map((x) => x.text) } });
  check('the order knows its lead', (await store.readJSON('data/pay/' + ou.id + '.json', {})).leadId === (ul && ul.id));
  check('10.12: no extra for more zones live (Teo, via George: „să nu mai dea extra 10% la 2 zone”)', EXTRA_LIVE === 0);
  console.log('\n' + ok + ' ok, ' + fails.length + ' failed');
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
