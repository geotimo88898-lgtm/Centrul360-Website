// Google Ads, the push of 3.12-6.12 (George, 2.12 seara: Google Ads is the main channel for the next 3 days, the goal the
// most paid purchases on the site in Timișoara and Arad, „nu contează cât ar costa aceste reclame, doar trebuie să ne ajungem
// la obiectiv”; he read and accepted the plan). Everything here is made by the Google Ads script in the account (gads-bridge.js),
// one job of ads-once.js each; every new campaign and every new ad waits for his „Aprobă” in Admin → Transit reclame (transit).
// What the jobs make, in order:
//  - the pictures (gads-img-*): image assets uploaded once to the account's library, no campaign; the later jobs name them by
//    {made:<job>:<n>}. Clean pictures only (Google's image asset rules: no text, logo or button laid over a photo) and no
//    before/after (Google's clickbait policy: „before and after” images promoting significant alterations to the human body
//    are not allowed), so the approved cases stay on the site and on Meta. Files: brand_asset/ads/gads-*.jpg
//  - Search, in the two campaigns of 1.12 (gads-plan.js): the laser (its group, the 1.12 negative „epilare” off in Timișoara),
//    the other clinics' and salons' names as keywords only (never in a text), and a second responsive ad in the groups that sell,
//    with the real prices of the shop and a countdown to the end of the discount (Google's {COUNTDOWN}, the account's time,
//    București), new keywords, the facial and the gift groups. Budgets 300 / 100 lei a day, at most 5 lei a click (budgets are
//    Claude's: no transit), set again right after the launch, whose own budget step says 75 / 50
//  - Performance Max „Epilare TM” (800 lei a day) and „Corp, Gușă, Card” (TM 600, AR 300): Maximize conversion value with no
//    target, people in the area only (PRESENCE), no URL expansion and no texts written by Google, our name excluded (campaign
//    negatives: the brand searches stay with the Search campaign's „Centrul360” group), search themes as the signal
//  - Demand Gen „Epilare și Card TM” (600 lei a day): YouTube Shorts, Discover, Gmail; made paused, switched on by its start job
//    with its audience (women 18-54), so it never serves to everyone while the audience is missing
// Text rules (George and Google): Romanian with diacritics, no long dash, no „!”, no capitals shouting, no medical promise, no
// competitor named, no fixed date (the countdown only), prices read from the shop at the moment the job is built ({$id}), a
// price that changes when the discount ends only where a job takes it off at that moment (bf). check() holds all of it.

const GP = require('./gads-plan');
const { CITIES, IDS, url, fill } = GP;

const SITE = 'https://www.centrul360.com';
const DAY = '2026-12-03';
const R = (type, id) => 'customers/{cid}/' + type + '/' + id;
const uniq = (a) => [...new Set(a)];
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const made = (job, n) => '{made:' + job + ':' + n + '}';
const LIMITS = { h: 30, lh: 90, d: 90, bn: 25, path: 15, kw: 80, theme: 80 };

// ---------------------------------------------------------------- the prices, from the shop (never typed here)
// {$id} in a text: ep / epia the laser's two packages (ep~ their crossed price, ep/8 a session), gusa2 / fata2 / corp1-3 the
// ladder's packages, hg HIFU on the gușă (its zone's own price), lipo one Liposonix zone (the discount's price: bf only), card /
// card+ the Card de Sărbători (what she pays, then what she gets)
const PV = new Map();
function prices(k, at) {
  const key = k + '|' + at;
  if (PV.has(key)) return PV.get(key);
  const S = require('./shop'), T = require('./card-terms');
  const cat = S.catalog(CITIES[k].name, at), f = (id) => cat.find((q) => q.id === id) || {};
  const hz = (f('hifu').zp || {})['Gușă'] || {};
  const per = (p) => (p.price > 0 && p.ses > 0 && p.price % p.ses === 0 ? p.price / p.ses : undefined);
  const v = { ep: f('scara-epilare').price, 'ep~': f('scara-epilare').full, 'ep/8': per(f('scara-epilare')), epia: f('scara-epilare-ia').price, 'epia~': f('scara-epilare-ia').full,
    'epia/8': per(f('scara-epilare-ia')), gusa2: f('scara-gusa-2').price, fata2: f('scara-fata-2').price, corp1: f('scara-corp-1').price, corp2: f('scara-corp-2').price,
    corp3: f('scara-corp-3').price, lipo: f('liposonix').price, hg: hz.price, 'hg~': hz.full, card: 990, 'card+': T.CARD_TERMS.tiers[990] };
  PV.set(key, v);
  return v;
}
const NOW = () => Date.now();
const AFTER = () => Date.parse(require('./shop').BF.end) + 1000;
// the end of the discount as Google's countdown wants it (yyyy-MM-dd HH:mm:ss, the account's time: București)
function cdEnd() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date(Date.parse(require('./shop').BF.end))).map((x) => [x.type, x.value]));
  return p.year + '-' + p.month + '-' + p.day + ' ' + p.hour + ':' + p.minute + ':' + p.second;
}
const CD = () => '{COUNTDOWN(' + cdEnd() + ',5)}';
// the one countdown title of a responsive ad (Google counts it as up to 8 characters; Romanian may show „59 de minute”, 12)
const H_CD = 'Oferta Expiră în {CD}';
// the real Google rating of each clinic (3.12): Timișoara 4,9 from 210 reviews, Arad 5,0 from 153. {R} / {N} in a text; the
// clinic's lines of 1.12 (gads-plan.js H_ALL, „5,0”, „300”) are said with these in every ad made here
const RATING = { tm: { R: '4,9', N: '200' }, ar: { R: '5,0', N: '150' } };
const rated = (s) => String(s).split('Nota 5,0 pe Google').join('Nota {R} pe Google').split('Peste 300 de Recenzii').join('Peste {N} de Recenzii');
const tx = (s, k, at) => {
  const v = prices(k, at == null ? NOW() : at);
  return fill(rated(s), k).split('{R}').join(RATING[k].R).split('{N}').join(RATING[k].N).replace(/\{\$([\w~+/]+)\}/g, (m, id) => (v[id] > 0 ? thousands(v[id]) : m)).split('{CD}').join(CD());
};
const shown = (s) => String(s).replace(/\{COUNTDOWN\([^)]*\)\}/g, '59 de minute');

// ---------------------------------------------------------------- the pictures (gads-img jobs)
// each job's n-th operation is its n-th picture; the files are on the site (brand_asset/ads/), read by gads-bridge.js
// withMedia when the job is served ({img:<file>} → its bytes, base64), so nothing big sits in the code
const IMG = {
  'gads-img-epil-2026-12-03': ['gads-logo-1x1.jpg', 'gads-card-191.jpg', 'gads-card-1x1.jpg'].concat(...['fb-a', 'fb-b', 'ia-a', 'ia-b', 'ambele'].map((s) => ['191', '1x1', '4x5'].map((r) => 'gads-epil-' + s + '-' + r + '.jpg'))),
  'gads-img-corp-2026-12-03': ['gads-corp-a-191.jpg', 'gads-corp-a-1x1.jpg', 'gads-corp-b-1x1.jpg', 'gads-corp-b-4x5.jpg', 'gads-corp-c-4x5.jpg',
    'gads-gusa-a-191.jpg', 'gads-gusa-c-191.jpg', 'gads-gusa-a-1x1.jpg', 'gads-gusa-b-1x1.jpg', 'gads-gusa-a-4x5.jpg'],
};
const imgOps = (job) => IMG[job].map((f, i) => ({ assetOperation: { create: { resourceName: R('assets', -(i + 1)), name: 'C360 Google · ' + f.replace(/\.jpg$/, ''), imageAsset: { data: '{img:' + f + '}' } } } }));
function pic(f) {
  for (const [job, list] of Object.entries(IMG)) { const i = list.indexOf(f); if (i >= 0) return made(job, i); }
  throw new Error('gads-push: no picture ' + f);
}
const kindOf = (f) => (/-191\.jpg$/.test(f) ? 'MARKETING_IMAGE' : /-4x5\.jpg$/.test(f) ? 'PORTRAIT_MARKETING_IMAGE' : 'SQUARE_MARKETING_IMAGE');

// ---------------------------------------------------------------- Search: the new groups (their own jobs, never GROUPS)
// h / d: the first ad's lines; the second ad is the same with the countdown first (it stops by itself after the end, the
// first stays). hAll: the clinic's titles it takes (H_ALL by default, without results where cases: false). full: a landing
// with no city. neg: the group's own negatives
const H_RATE = ['Nota {R} pe Google', 'Peste {N} de Recenzii'];
const D_RATE = 'Nota {R} pe Google, din peste {N} de recenzii ale clientelor noastre.';
const NEW_GROUPS = [
  { key: 'epilare', name: 'Epilare laser', only: 'tm', path: 'tratament-epilare', p1: 'epilare-laser', job: 'gads-epil-tm-' + DAY,
    kw: ['epilare laser {c}', 'epilare definitiva {c}', 'epilare cu laser {c}', 'salon epilare {c}', 'epilare definitiva pret', 'epilare laser full body', 'epilare full body', 'epilare definitiva laser',
      'epilare laser inghinal', 'epilare inghinal', 'epilare laser axile', 'epilare axile', 'epilare inghinal si axile', 'pret epilare laser', 'epilare laser pret', 'pachet epilare laser', 'clinica epilare laser', 'elysion pro u', 'epilare elysion'],
    exact: ['epilare laser', 'epilare definitiva', 'epilare laser full body {c}', 'epilare inghinal axile {c}', 'epilare laser inghinal {c}', 'epilare laser axile {c}'],
    neg: ['ceara', 'ceară', 'epilator', 'epilatoare', 'ipl', 'philips', 'lumea', 'braun', 'zahar', 'zahăr', 'barbati', 'bărbați', 'barbat', 'bărbat', 'masculin',
      'fata', 'față', 'mustata', 'mustață', 'barba', 'barbă', 'cosmeticiana', 'cosmeticiană', 'franciza', 'inchiriere', 'închiriere', 'leasing'],
    h: ['Epilare Laser în {C}', 'Full Body 8 Ședințe: {$ep} Lei', 'Axile și Inghinal: {$epia} Lei', '{$ep/8} Lei Ședința la Full Body', 'Aparat Certificat Medical', 'Doar 30 de Pachete', 'Pachete de 8 Ședințe',
      'Epilare Laser Elysion Pro U'],
    hAll: ['Clinica Centrul360 {C}', 'Nota {R} pe Google', 'Peste {N} de Recenzii', 'Rezervi și Plătești Online', 'Reducere la Plata Online', 'Alegi Ziua și Ora pe Site'],
    d: ['Epilare laser Full Body, 8 ședințe: {$ep} lei în loc de {$ep~}. Doar la plata online.', 'Inghinal total și axile, 8 ședințe: {$epia} lei în loc de {$epia~}. Aparat certificat medical.',
      'Laserul Elysion Pro U, aparat certificat medical. Doar 30 de pachete la aceste prețuri.', D_RATE] },
  // the women of Timișoara who search another salon or clinic by its name: the names as keywords only (Google's trademark rules:
  // never in a text; check() holds it). The laser's salons to the laser's page, the clinics to the offers
  { key: 'alt-epilare', name: 'Concurenți epilare', only: 'tm', path: 'tratament-epilare', p1: 'epilare-laser', job: 'gads-alt-tm-' + DAY,
    kw: ['lovely skin', 'epilux', 'laserty', 'noelle beauty', 'eva salon', 'nomasvello', 'coquette epilare', 'coquette {c}'],
    exact: ['lovely skin {c}', 'epilux {c}', 'laserty {c}', 'noelle beauty {c}', 'eva salon {c}', 'nomasvello {c}'],
    neg: ['telefon', 'adresa', 'adresă', 'contact', 'cariere', 'angajari', 'angajări', 'login', 'cont', 'program'],
    h: ['Nota {R} pe Google', 'Peste {N} de Recenzii', 'Full Body 8 Ședințe: {$ep} Lei', '{$ep/8} Lei Ședința la Full Body', 'Axile și Inghinal: {$epia} Lei', 'Aparat Certificat Medical',
      'Doar 30 de Pachete', 'Rezervi și Plătești pe Site', 'Epilare Laser în {C}', 'Compară Înainte să Alegi', 'Epilare Laser Elysion Pro U'], hAll: [],
    d: ['Nota {R} pe Google, din peste {N} de recenzii. Laserul Elysion Pro U.', 'Full Body, 8 ședințe: {$ep} lei, adică {$ep/8} lei ședința. Doar 30 de pachete.',
      'Inghinal total și axile, 8 ședințe: {$epia} lei. Rezervi și plătești pe site.'] },
  { key: 'alt-clinici', name: 'Concurenți clinici', only: 'tm', path: 'oferte', p1: 'oferte', job: 'gads-alt-tm-' + DAY,
    kw: ['hera clinic', 'cronos med', 'dermasan', 'mirage clinic', 'keza clinique', 'abeauty clinique', 'salon evolution {c}'],
    exact: ['hera clinic {c}', 'cronos med {c}', 'dermasan {c}', 'mirage clinic {c}', 'keza clinique {c}', 'abeauty clinique {c}'],
    neg: ['telefon', 'adresa', 'adresă', 'contact', 'cariere', 'angajari', 'angajări', 'login', 'cont', 'program'],
    h: ['Clinică Estetică în {C}', 'Nota {R} pe Google', 'Peste {N} de Recenzii', 'Compară Înainte să Alegi', 'HIFU Gușă: {$hg} Lei', 'Zonă Mai Suplă: {$corp2} Lei',
      'Bărbie Definită: {$gusa2} Lei', 'Epilare Laser Full Body', 'Fără Ace, Fără Operație', 'Rezervi și Plătești pe Site'], hAll: [],
    d: ['Nota {R} pe Google, din peste {N} de recenzii. Estetică non-invazivă în {C}.', 'HIFU pe gușă: {$hg} lei în loc de {$hg~}. Zonă mai suplă în 4 săptămâni: {$corp2} lei.',
      'Epilare laser Full Body, 8 ședințe: {$ep} lei. Doar 30 de pachete, plata pe site.'] },
  { key: 'faciale', name: 'Tratamente faciale', only: 'tm', path: 'ten-lipsit-de-stralucire', p1: 'faciale', job: 'gads-more-tm-' + DAY,
    kw: ['curatare faciala {c}', 'curatare faciala', 'curatare ten {c}', 'tratament ten {c}', 'tratament ten', 'tratament facial {c}', 'tratamente faciale {c}', 'ten tern', 'ten fara stralucire'],
    h: ['Tratamente Faciale {C}', 'Curățăm, Exfoliem, Hidratăm', 'Ten Luminos și Ferm: {$fata2} Lei', 'Fără Timp de Recuperare', 'Restart, Hidratare, Sebum Off'],
    hAll: ['Clinica Centrul360 {C}', 'Nota {R} pe Google', 'Peste {N} de Recenzii', 'Rezervi și Plătești Online', 'Alegi Ziua și Ora pe Site'],
    d: ['Ten tern sau obosit: curățăm, exfoliem blând și hidratăm în profunzime. Fără recuperare.', 'Ten luminos și ferm în 4 săptămâni: HIFU Full Face, Restart, BioLifting, {$fata2} lei.', D_RATE] },
  // the Card de Sărbători as the gift she looks for (what she pays first, then what she gets: one line, never apart)
  { key: 'cadou', name: 'Card cadou', full: SITE + '/card-sarbatori', p1: 'card-cadou', job: { tm: 'gads-more-tm-' + DAY, ar: 'gads-more-ar-' + DAY },
    kw: ['voucher spa {c}', 'voucher cadou {c}', 'card cadou {c}', 'voucher masaj {c}', 'voucher salon {c}', 'cadou pentru ea {c}', 'cadou craciun pentru ea', 'cadou de sarbatori pentru ea',
      'voucher cosmetica', 'card cadou cosmetica'],
    h: ['Cardul de Sărbători', 'Plătești {$card}, Primești {$card+}', 'Card Cadou de Tratamente', 'Cadou pentru Ea de Sărbători', 'Orice Tratament din Listă', 'Pentru Tine sau Cadou'],
    hAll: ['Clinica Centrul360 {C}', 'Nota {R} pe Google', 'Peste {N} de Recenzii'],
    d: ['Plătești {$card} lei și primești {$card+} lei în tratamente la Centrul360, în {C}.', 'Pentru orice tratament din lista de prețuri. Cardul vine pe WhatsApp, cu numele ei.', D_RATE] },
];
const groupsIn = (k) => NEW_GROUPS.filter((g) => !g.only || g.only === k);
const jobOf = (g, k) => (typeof g.job === 'string' ? g.job : g.job[k]);
const landing = (g, k) => g.full || url(g.path, k);
// the two ads of a new group: its lines and the clinic's (the countdown first in the second)
function newTexts(g, k, at, cd) {
  return { heads: uniq((cd ? [H_CD] : []).concat(g.h, g.hAll || GP.H_ALL)).map((x) => tx(x, k, at)), descs: uniq(g.d).map((x) => tx(x, k, at)) };
}
// the second ad of a group made on 1.12 or by the launch: the prices first, the countdown, the group's own lines, the clinic's
// (15 titles at most: the last of the clinic's fall off), the prices' description, the group's, the rating
const PX = {
  'hifu-gusa': { h: ['HIFU Gușă: {$hg} Lei', 'Bărbie Definită: {$gusa2} Lei'], d: ['HIFU pe gușă: {$hg} lei în loc de {$hg~}. Bărbie definită în 45 de zile: {$gusa2} lei.'] },
  lifting: { h: ['Ten Luminos și Ferm: {$fata2} Lei'], d: ['Ten luminos și ferm în 4 săptămâni: HIFU Full Face, Restart, BioLifting, {$fata2} lei.'] },
  riduri: { h: ['Ten Luminos și Ferm: {$fata2} Lei'], d: ['Ten luminos și ferm în 4 săptămâni: HIFU Full Face, Restart, BioLifting, {$fata2} lei.'] },
  grasime: { h: ['Zonă Mai Suplă: {$corp2} Lei', 'Program 90 de Zile: {$corp3} Lei'], d: ['Zonă mai suplă în 4 săptămâni: 2 Liposonix și 4 40K Slim, {$corp2} lei.',
    'Grăsime, celulită și piele lăsată în 90 de zile, 32 de ședințe: {$corp3} lei.'] },
  liposonix: { h: ['Zonă Mai Suplă: {$corp2} Lei', 'Program 90 de Zile: {$corp3} Lei'], d: ['Zonă mai suplă în 4 săptămâni: 2 Liposonix și 4 40K Slim pe aceeași zonă, {$corp2} lei.'] },
  '40k-slim': { h: ['Zonă Mai Suplă: {$corp2} Lei'], d: ['Zonă mai suplă în 4 săptămâni: 2 Liposonix și 4 40K Slim pe aceeași zonă, {$corp2} lei.'] },
  'red-sculpt': { h: ['Primul Pas: {$corp1} Lei', 'Program 90 de Zile: {$corp3} Lei'], d: ['Primul pas spre o zonă mai suplă: Liposonix și Red Sculpt, {$corp1} lei.'] },
  celulita: { h: ['Program 90 de Zile: {$corp3} Lei'], d: ['Grăsime, celulită și piele lăsată în 90 de zile, 32 de ședințe: {$corp3} lei.'] },
  clinica: { h: ['HIFU Gușă: {$hg} Lei', 'Zonă Mai Suplă: {$corp2} Lei', 'Bărbie Definită: {$gusa2} Lei'],
    d: ['HIFU pe gușă: {$hg} lei în loc de {$hg~}. Zonă mai suplă în 4 săptămâni: {$corp2} lei.'] },
};
const PX_IN = { tm: ['hifu-gusa', 'lifting', 'riduri', 'grasime', 'liposonix', '40k-slim', 'red-sculpt', 'celulita', 'clinica'], ar: ['hifu-gusa', 'grasime', 'liposonix', 'clinica'] };
function pxTexts(key, k, at) {
  const g = GP.GROUPS.find((x) => x.key === key), p = PX[key], noCase = g.cases === false;
  const all = GP.H_ALL.filter((x) => !(noCase && /Rezultate/.test(x)));
  return { heads: uniq([H_CD].concat(p.h, g.h, all)).slice(0, 15).map((x) => tx(x, k, at)), descs: uniq(p.d.concat(g.d.slice(0, 1), [D_RATE])).slice(0, 4).map((x) => tx(x, k, at)) };
}
// the keywords added to the groups that exist (phrase): the other technologies she may search, the clinic's own words
const KW_ADD = {
  tm: { liposonix: ['criolipoliza', 'criolipoliza {c}', 'coolsculpting', 'coolsculpting {c}'], ems: ['ems sculpt'], clinica: ['cosmetica {c}', 'salon infrumusetare {c}', 'salon de infrumusetare {c}'] },
  ar: { liposonix: ['criolipoliza', 'criolipoliza {c}', 'coolsculpting'] },
};
// the campaign's negatives added (George's list, 2.12: the rest are in it since 1.12; „pret aparat” is held by „aparat”)
const NEG_MORE = ['scoala', 'școala', 'școală'];
// never in any text (Google's trademark rules; things we do not do)
const NOT_SAID = ['lovely skin', 'epilux', 'laserty', 'noelle', 'eva salon', 'coquette', 'nomasvello', 'hera', 'cronos', 'dermasan', 'mirage', 'keza', 'abeauty', 'evolution',
  'coolsculpting', 'emsculpt', 'criolipoliz', 'perfection beauty', 'olariu'];

const kwOp = (adGroup, text, matchType) => ({ adGroupCriterionOperation: { create: { adGroup, status: 'ENABLED', keyword: { text, matchType: matchType || 'PHRASE' } } } });
const negOp = (campaign, text, matchType) => ({ campaignCriterionOperation: { create: { campaign, negative: true, keyword: { text, matchType: matchType || 'PHRASE' } } } });
const rsa = (adGroup, t, finalUrl, p1, p2) => ({ adGroupAdOperation: { create: { adGroup, status: 'ENABLED', ad: { finalUrls: [finalUrl],
  responsiveSearchAd: { headlines: t.heads.map((text) => ({ text })), descriptions: t.descs.map((text) => ({ text })), path1: p1, path2: p2 } } } } });
// a new group: the group, its keywords (phrase, exact), its own negatives, its two ads
function newGroupOps(g, k, tmp) {
  const cr = R('campaigns', IDS[k].campaign), ag = R('adGroups', tmp);
  const ops = [{ adGroupOperation: { create: { resourceName: ag, name: g.name, campaign: cr, status: 'ENABLED', type: 'SEARCH_STANDARD' } } }];
  uniq(g.kw.map((w) => fill(w, k))).forEach((w) => ops.push(kwOp(ag, w)));
  uniq((g.exact || []).map((w) => fill(w, k))).forEach((w) => ops.push(kwOp(ag, w, 'EXACT')));
  uniq(g.neg || []).forEach((w) => ops.push({ adGroupCriterionOperation: { create: { adGroup: ag, negative: true, keyword: { text: w, matchType: 'PHRASE' } } } }));
  ops.push(rsa(ag, newTexts(g, k, null, false), landing(g, k), g.p1, CITIES[k].slug));
  ops.push(rsa(ag, newTexts(g, k, null, true), landing(g, k), g.p1, CITIES[k].slug));
  return ops;
}
// where the launch (gads-launch-2026-12-02, in Transit) puts the clinic's group and the budgets: {made:…} of its results
const LAUNCH = 'gads-launch-2026-12-02';
function launchAt(k) {
  const ops = GP.launchOps(), cr = R('campaigns', IDS[k].campaign), b = R('campaignBudgets', IDS[k].budget);
  return { clinica: ops.findIndex((o) => o.adGroupOperation && o.adGroupOperation.create && o.adGroupOperation.create.campaign === cr && o.adGroupOperation.create.name === 'Clinică estetică'),
    budget: ops.findIndex((o) => o.campaignBudgetOperation && o.campaignBudgetOperation.update && o.campaignBudgetOperation.update.resourceName === b) };
}
// the ad group of an existing group: 1.12's (gsearch) or the launch's (an `added` one)
function agOf(key, k) {
  const g = GP.GROUPS.find((x) => x.key === key);
  if (!g) throw new Error('gads-push: no group ' + key);
  return g.added ? made(LAUNCH, launchAt(k)[key]) : made(IDS[k].made, GP.madeAt(k).ag[key]);
}

// gads-epil-tm: the 1.12 negative „epilare” off in Timișoara (Arad keeps it: no laser there), the laser's group
const epilOps = () => [{ campaignCriterionOperation: { remove: made(IDS.tm.made, GP.madeAt('tm').neg['epilare|PHRASE']) } }].concat(newGroupOps(NEW_GROUPS[0], 'tm', -1));
// gads-alt-tm: the two groups on the other salons' and clinics' names
const altOps = () => newGroupOps(NEW_GROUPS[1], 'tm', -1).concat(newGroupOps(NEW_GROUPS[2], 'tm', -2));
// gads-more-<k>: after the launch (the clinic's group is its own): the campaign's new negatives, the second ad with the prices and
// the countdown in the groups that sell, the new keywords, the new groups of the job
function moreOps(k) {
  const cr = R('campaigns', IDS[k].campaign), ops = [];
  NEG_MORE.forEach((w) => ops.push(negOp(cr, w)));
  for (const key of PX_IN[k]) {
    const g = GP.GROUPS.find((x) => x.key === key);
    ops.push(rsa(agOf(key, k), pxTexts(key, k), url(g.path, k), g.p1, CITIES[k].slug));
  }
  for (const [key, list] of Object.entries(KW_ADD[k])) uniq(list.map((w) => fill(w, k))).forEach((w) => ops.push(kwOp(agOf(key, k), w)));
  let tmp = -1;
  for (const g of groupsIn(k).filter((x) => jobOf(x, k) === 'gads-more-' + k + '-' + DAY)) ops.push(...newGroupOps(g, k, tmp--));
  return ops;
}
// the budgets of the two search campaigns (lei a day) and the click ceiling (Maximize clicks, 5 lei), never a switch
const SEARCH_BUDGET = { tm: 300, ar: 100 }, CPC_MAX = 5;
const bidOps = () => Object.keys(CITIES).flatMap((k) => [
  { campaignBudgetOperation: { update: { resourceName: R('campaignBudgets', IDS[k].budget), amountMicros: String(SEARCH_BUDGET[k] * 1e6) }, updateMask: 'amountMicros' } },
  { campaignOperation: { update: { resourceName: R('campaigns', IDS[k].campaign), targetSpend: { cpcBidCeilingMicros: String(CPC_MAX * 1e6) } }, updateMask: 'targetSpend.cpcBidCeilingMicros' } }]);
// the same budgets again once the launch is made (its own budget step sets 75 / 50): named by the launch's results, so it waits for it
const budgetAfterLaunchOps = () => Object.keys(CITIES).map((k) => ({ campaignBudgetOperation: { update: { resourceName: made(LAUNCH, launchAt(k).budget), amountMicros: String(SEARCH_BUDGET[k] * 1e6) }, updateMask: 'amountMicros' } }));

// ---------------------------------------------------------------- Performance Max
const PNEG = ['centrul360', 'centrul 360', 'centru 360', 'curs', 'cursuri', 'aparat', 'aparate', 'angajare', 'job', 'gratuit', 'gratis', 'vand', 'vanzare', 'second hand', 'scoala', 'școală',
  'olx', 'emag'];
const PNEG_EPIL = ['ceara', 'ceară', 'epilator', 'epilatoare', 'ipl', 'philips', 'lumea', 'braun', 'barbati', 'bărbați', 'barbat', 'bărbat', 'masculin', 'fata', 'față'];
const AG = {
  epil: { name: 'Epilare laser', path: 'tratament-epilare',
    h: ['Epilare Laser', 'Epilare Laser în {C}', 'Full Body 8 Ședințe: {$ep} Lei', 'Axile și Inghinal: {$epia} Lei', '{$ep/8} Lei Ședința la Full Body', 'Doar 30 de Pachete', 'Aparat Certificat Medical',
      'Nota {R} pe Google', 'Peste {N} de Recenzii', 'Rezervi și Plătești pe Site', 'Pachete de 8 Ședințe', 'Tot Corpul, Fără Față', 'Inghinal Total și Axile', 'Epilare Laser Elysion Pro U'],
    lh: ['Epilare laser Full Body în {C}: 8 ședințe la {$ep} lei în loc de {$ep~} lei', 'Inghinal total și axile, 8 ședințe: {$epia} lei în loc de {$epia~} lei, în {C}',
      'Doar 30 de pachete la aceste prețuri. Rezervi și plătești pe site, la Centrul360', 'Laserul Elysion Pro U, aparat certificat medical. Nota {R} pe Google, {N}+ recenzii'],
    d: ['Full Body, 8 ședințe: {$ep} lei, adică {$ep/8} lei ședința.', 'Inghinal total și axile, 8 ședințe: {$epia} lei în loc de {$epia~}. Doar 30 de pachete.',
      'Laserul Elysion Pro U, aparat certificat medical. Nota {R} pe Google.', 'Alegi pachetul pe site, plătești online și îți rezervi prima ședință.'],
    themes: ['epilare laser {c}', 'epilare definitiva {c}', 'epilare laser full body', 'epilare full body pret', 'epilare laser inghinal', 'epilare inghinal si axile', 'epilare axile',
      'pret epilare laser', 'salon epilare {c}', 'epilare definitiva pret', 'lovely skin', 'eva salon', 'epilux', 'laserty', 'noelle beauty', 'nomasvello'],
    pics: ['fb-a', 'fb-b', 'ia-a', 'ia-b', 'ambele'].flatMap((s) => ['191', '1x1', '4x5'].map((r) => 'gads-epil-' + s + '-' + r + '.jpg')) },
  corp: { name: 'Corp', path: 'tratament-liposonix',
    h: ['Liposonix', 'Liposonix în {C}', 'Program 90 de Zile: {$corp3} Lei', 'Zonă Mai Suplă: {$corp2} Lei', 'Liposonix: {$lipo} Lei pe Zonă', 'Fără Ace, Fără Operație', 'Fără Diete Stricte',
      'Liposonix și 40K Slim', 'Nota {R} pe Google', 'Peste {N} de Recenzii', 'Rezervi și Plătești pe Site'],
    bf: ['Liposonix: {$lipo} Lei pe Zonă'],
    lh: ['Zonă mai suplă în 4 săptămâni: 2 Liposonix și 4 40K Slim pe aceeași zonă, {$corp2} lei', 'Programul de 90 de zile: 6 Liposonix, 12 40K Slim, 12 Red Sculpt și 2 HIFU, {$corp3} lei',
      'Liposonix în {C}, fără ace și fără operație. Nota {R} pe Google, {N}+ recenzii'],
    d: ['Grăsimea care nu pleacă cu dieta, tratată fără ace.', 'Zonă mai suplă în 4 săptămâni: 2 Liposonix și 4 40K Slim, {$corp2} lei.',
      'Grăsime, celulită și piele lăsată în 90 de zile, 32 de ședințe: {$corp3} lei.', 'Rezervi pe site și plătești online. Nota {R} pe Google, din peste {N} de recenzii.'],
    themes: ['liposonix {c}', 'slabire localizata {c}', 'grasime abdominala', 'slabire burta fara operatie', 'criolipoliza {c}', 'coolsculpting {c}', 'remodelare corporala {c}', 'cavitatie {c}',
      'liposuctie fara operatie', 'tratament slabire {c}'],
    pics: ['gads-corp-a-191.jpg', 'gads-corp-a-1x1.jpg', 'gads-corp-b-1x1.jpg', 'gads-corp-b-4x5.jpg', 'gads-corp-c-4x5.jpg'] },
  gusa: { name: 'Gușă', path: 'tratament-hifu',
    h: ['HIFU Gușă', 'HIFU Gușă: {$hg} Lei', 'HIFU Gușă în {C}', 'Bărbie Definită: {$gusa2} Lei', 'Bărbie Dublă Fără Operație', 'Contur Definit, Fără Ace', 'Frecvent o Singură Ședință',
      'Nota {R} pe Google', 'Peste {N} de Recenzii', 'Rezervi și Plătești pe Site'],
    lh: ['HIFU pe gușă în {C}: {$hg} lei în loc de {$hg~} lei, fără ace și fără operație', 'Bărbie definită în 45 de zile: 3 HIFU, 5 BioLifting și un Restart, {$gusa2} lei'],
    d: ['HIFU pentru gușă și bărbie dublă, fără ace.', 'Bărbie definită în 45 de zile: 3 HIFU, 5 BioLifting și un Restart, {$gusa2} lei.',
      'HIFU Gușă: {$hg} lei în loc de {$hg~}. Rezervi și plătești pe site.', D_RATE],
    themes: ['hifu gusa {c}', 'barbie dubla', 'tratament gusa', 'gusa fara operatie', 'hifu {c}', 'lipoliza barbie', 'hifu pret'],
    pics: ['gads-gusa-a-191.jpg', 'gads-gusa-c-191.jpg', 'gads-gusa-a-1x1.jpg', 'gads-gusa-b-1x1.jpg', 'gads-gusa-a-4x5.jpg'] },
  card: { name: 'Cardul de Sărbători', full: SITE + '/card-sarbatori',
    h: ['Card Cadou', 'Cardul de Sărbători', 'Plătești {$card}, Primești {$card+}', 'Card Cadou de Tratamente', 'Cadou pentru Ea de Sărbători', 'Orice Tratament din Listă', 'Pentru Tine sau Cadou',
      'Nota {R} pe Google'],
    lh: ['Plătești {$card} lei. Primești {$card+} lei în tratamente la Centrul360, în {C}', 'Cardul de Sărbători: un cadou de tratamente pentru ea, pe numele ei, pe WhatsApp'],
    d: ['Plătești {$card} lei și primești {$card+} lei în tratamente.', 'Pentru orice tratament din lista de prețuri, pentru tine sau cadou.',
      'Cardul vine pe WhatsApp, cu numele ei. Nota {R} pe Google, peste {N} de recenzii.'],
    themes: ['voucher spa {c}', 'card cadou {c}', 'voucher cadou {c}', 'cadou pentru ea', 'cadou craciun pentru ea', 'voucher masaj {c}'],
    pics: ['gads-card-191.jpg', 'gads-card-1x1.jpg'] },
};
const PMAX = {
  ['gads-pmax-epil-tm-' + DAY]: { k: 'tm', name: 'C360 · TM · PMax · Epilare', budget: 800, km: 25, groups: ['epil'], neg: PNEG.concat(PNEG_EPIL), utm: 'c360-tm-pmax-epilare' },
  ['gads-pmax-corp-tm-' + DAY]: { k: 'tm', name: 'C360 · TM · PMax · Corp, Gușă, Card', budget: 600, km: 25, groups: ['corp', 'gusa', 'card'], neg: PNEG, utm: 'c360-tm-pmax-corp' },
  ['gads-pmax-corp-ar-' + DAY]: { k: 'ar', name: 'C360 · AR · PMax · Corp, Gușă, Card', budget: 300, km: 25, groups: ['corp', 'gusa', 'card'], neg: PNEG, utm: 'c360-ar-pmax-corp' },
};
const BUSINESS = 'Centrul360', LOGO = 'gads-logo-1x1.jpg', LANG_RO = 'languageConstants/1032';
const suffix = (utm) => 'utm_source=google&utm_medium=cpc&utm_campaign=' + utm;
const geoPresence = { positiveGeoTargetType: 'PRESENCE', negativeGeoTargetType: 'PRESENCE' };
const proximity = (campaign, k, km) => ({ campaignCriterionOperation: { create: { campaign, proximity: { geoPoint: { latitudeInMicroDegrees: Math.round(CITIES[k].lat * 1e6),
  longitudeInMicroDegrees: Math.round(CITIES[k].lng * 1e6) }, radius: km, radiusUnits: 'KILOMETERS' } } } });
// one campaign, all or nothing (Google: the asset groups with their minimum assets and, with brand guidelines, the business
// name and the logo on the campaign, in the same request as the campaign): budget, campaign (on: it was approved), our name
// and logo, where (the radius, people who are there) and the language, the negatives, then each asset group with its texts (each
// text once in the request, linked to every group that has it: Google refuses the same asset twice in one request), its
// pictures and its search themes
function pmaxOps(job) {
  const P = PMAX[job], k = P.k;
  let tmp = -1;
  const next = () => tmp--;
  const budget = R('campaignBudgets', next()), camp = R('campaigns', next());
  const ops = [
    { campaignBudgetOperation: { create: { resourceName: budget, name: P.name + ' · buget', amountMicros: String(P.budget * 1e6), deliveryMethod: 'STANDARD', explicitlyShared: false } } },
    { campaignOperation: { create: { resourceName: camp, name: P.name, status: 'ENABLED', advertisingChannelType: 'PERFORMANCE_MAX', campaignBudget: budget, maximizeConversionValue: {},
      geoTargetTypeSetting: geoPresence, finalUrlSuffix: suffix(P.utm), brandGuidelinesEnabled: true,
      assetAutomationSettings: [{ assetAutomationType: 'FINAL_URL_EXPANSION_TEXT_ASSET_AUTOMATION', assetAutomationStatus: 'OPTED_OUT' },
        { assetAutomationType: 'TEXT_ASSET_AUTOMATION', assetAutomationStatus: 'OPTED_OUT' }, { assetAutomationType: 'GENERATE_IMAGE_ENHANCEMENT', assetAutomationStatus: 'OPTED_OUT' }],
      containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING' } } },
  ];
  const texts = new Map(), text = (t) => {
    if (!texts.has(t)) { const a = R('assets', next()); texts.set(t, a); ops.push({ assetOperation: { create: { resourceName: a, textAsset: { text: t } } } }); }
    return texts.get(t);
  };
  ops.push({ campaignAssetOperation: { create: { campaign: camp, asset: text(BUSINESS), fieldType: 'BUSINESS_NAME' } } });
  ops.push({ campaignAssetOperation: { create: { campaign: camp, asset: pic(LOGO), fieldType: 'LOGO' } } });
  ops.push(proximity(camp, k, P.km));
  ops.push({ campaignCriterionOperation: { create: { campaign: camp, language: { languageConstant: LANG_RO } } } });
  uniq(P.neg).forEach((w) => ops.push(negOp(camp, w)));
  for (const key of P.groups) {
    const A = AG[key], ag = R('assetGroups', next());
    const T = { HEADLINE: A.h, LONG_HEADLINE: A.lh, DESCRIPTION: A.d };
    Object.values(T).forEach((list) => list.forEach((s) => text(tx(s, k))));
    ops.push({ assetGroupOperation: { create: { resourceName: ag, campaign: camp, name: A.name, finalUrls: [A.full || url(A.path, k)], status: 'ENABLED' } } });
    for (const [fieldType, list] of Object.entries(T)) list.forEach((s) => ops.push({ assetGroupAssetOperation: { create: { assetGroup: ag, asset: text(tx(s, k)), fieldType } } }));
    A.pics.forEach((f) => ops.push({ assetGroupAssetOperation: { create: { assetGroup: ag, asset: pic(f), fieldType: kindOf(f) } } }));
    uniq(A.themes.map((s) => fill(s, k))).forEach((s) => ops.push({ assetGroupSignalOperation: { create: { assetGroup: ag, searchTheme: { text: s } } } }));
  }
  return ops;
}
// when the discount ends (BF.end): the titles with its price (bf) unlinked from every asset group of the job that made them
function pmaxAfterOps(job) {
  const P = PMAX[job], k = P.k, ops = pmaxOps(job), out = [];
  ops.forEach((o, i) => {
    const c = o.assetGroupAssetOperation && o.assetGroupAssetOperation.create;
    if (!c || c.fieldType !== 'HEADLINE') return;
    const a = ops.find((x) => x.assetOperation && x.assetOperation.create.resourceName === c.asset);
    const t = a && a.assetOperation.create.textAsset.text;
    if (P.groups.some((key) => (AG[key].bf || []).some((s) => tx(s, k) === t))) out.push({ assetGroupAssetOperation: { remove: made(job, i) } });
  });
  return out;
}

// ---------------------------------------------------------------- Demand Gen
// Timișoara and the places around it within about 25 km (Google's locations: a Demand Gen ad group takes locations, not a
// radius; geotargets of 2026-10-06): Timișoara, Dumbrăvița, Ghiroda, Moșnița Nouă, Giroc, Săcălaz, Sânmihaiu Român, Dudeștii Noi,
// Sânandrei, Remetea Mare, Giarmata, Șag, Pișchia, Bucovăț, Orțișoara, Recaș
const DG_GEO = ['1011845', '9249444', '9232233', '9226109', '9240266', '9231973', '9233298', '9239871', '9263608', '9237107', '9228958', '9262105', '9261268', '9246230', '9245709', '9236617'];
const DG_JOB = 'gads-dg-tm-' + DAY, DG_START = 'gads-dg-tm-start-' + DAY;
const DG = { k: 'tm', name: 'C360 · TM · Demand Gen · Epilare și Card', budget: 600, utm: 'c360-tm-dg',
  ads: [
    { name: 'Epilare Full Body', path: 'tratament-epilare', pics: ['fb-a', 'fb-b'],
      h: ['Epilare Laser Full Body', 'Full Body 8 Ședințe: {$ep} Lei', '{$ep/8} Lei Ședința', 'Doar 30 de Pachete', 'Epilare Laser în {C}'],
      d: ['Epilare laser Full Body, 8 ședințe: {$ep} lei în loc de {$ep~}. Doar 30 de pachete.', 'Laserul Elysion Pro U, aparat certificat medical. Nota {R} pe Google.',
        'Tot corpul, fără față. Rezervi și plătești pe site.'] },
    { name: 'Epilare inghinal și axile', path: 'tratament-epilare', pics: ['ia-a', 'ia-b', 'ambele'],
      h: ['Axile și Inghinal: {$epia} Lei', 'Epilare Inghinal și Axile', '{$epia/8} Lei Ședința', 'Doar 30 de Pachete', 'Epilare Laser în {C}'],
      d: ['Inghinal total și axile, 8 ședințe: {$epia} lei în loc de {$epia~}. Doar 30 de pachete.', 'Laserul Elysion Pro U, aparat certificat medical. Nota {R} pe Google.',
        'Ambele zone în aceeași vizită. Rezervi și plătești pe site.'] },
    { name: 'Cardul de Sărbători', full: SITE + '/card-sarbatori', card: true,
      h: ['Cardul de Sărbători', 'Plătești {$card}, Primești {$card+}', 'Card Cadou de Tratamente', 'Cadou pentru Ea de Sărbători', 'Orice Tratament din Listă'],
      d: ['Plătești {$card} lei și primești {$card+} lei în tratamente la Centrul360.', 'Pentru orice tratament din lista de prețuri, în {C}.',
        'Cardul vine pe WhatsApp, cu numele ei. Nota {R} pe Google.'] },
  ] };
const dgPics = (a) => (a.card ? ['gads-card-191.jpg', 'gads-card-1x1.jpg'] : a.pics.flatMap((s) => ['191', '1x1', '4x5'].map((r) => 'gads-epil-' + s + '-' + r + '.jpg')));
// the campaign (paused: its start job switches it on with its audience), one ad group on YouTube Shorts, Discover and Gmail
// (Display off at the ad group: Google, 1.12.2026), its places and Romanian (a Demand Gen ad group's own, upgraded targeting),
// three ads of pictures with their own lines
function dgOps() {
  const k = DG.k, budget = R('campaignBudgets', -1), camp = R('campaigns', -2), ag = R('adGroups', -3);
  const ops = [
    { campaignBudgetOperation: { create: { resourceName: budget, name: DG.name + ' · buget', amountMicros: String(DG.budget * 1e6), deliveryMethod: 'STANDARD', explicitlyShared: false } } },
    { campaignOperation: { create: { resourceName: camp, name: DG.name, status: 'PAUSED', advertisingChannelType: 'DEMAND_GEN', campaignBudget: budget, maximizeConversions: {},
      finalUrlSuffix: suffix(DG.utm), containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING' } } },
    { adGroupOperation: { create: { resourceName: ag, name: 'Femei · Timișoara 25 km', campaign: camp, status: 'ENABLED', audienceSetting: { useAudienceGrouped: true },
      demandGenAdGroupSettings: { channelControls: { selectedChannels: { gmail: true, discover: true, display: false, youtubeInFeed: false, youtubeInStream: false, youtubeShorts: true } } } } } },
  ];
  DG_GEO.forEach((id) => ops.push({ adGroupCriterionOperation: { create: { adGroup: ag, location: { geoTargetConstant: 'geoTargetConstants/' + id } } } }));
  ops.push({ adGroupCriterionOperation: { create: { adGroup: ag, language: { languageConstant: LANG_RO } } } });
  for (const a of DG.ads) {
    const ps = dgPics(a), of = (kind) => ps.filter((f) => kindOf(f) === kind).map((f) => ({ asset: pic(f) }));
    ops.push({ adGroupAdOperation: { create: { adGroup: ag, status: 'ENABLED', ad: { finalUrls: [a.full || url(a.path, k)], demandGenMultiAssetAd: {
      marketingImages: of('MARKETING_IMAGE'), squareMarketingImages: of('SQUARE_MARKETING_IMAGE'), portraitMarketingImages: of('PORTRAIT_MARKETING_IMAGE'), logoImages: [{ asset: pic(LOGO) }],
      headlines: a.h.map((s) => ({ text: tx(s, k) })), descriptions: a.d.map((s) => ({ text: tx(s, k) })), businessName: BUSINESS } } } } });
  }
  return ops;
}
// its start, once the campaign is made (it names what that job made): the audience (women 18-54, Google's age steps; the custom
// segment of the searches can't be made by the script: Google's mutate has no custom audience operation), the audience on the ad
// group, people in the area only (PRESENCE), then on. All or nothing: no audience, no start
function dgStartOps() {
  const camp = made(DG_JOB, 1), ag = made(DG_JOB, 2), aud = R('audiences', -1);
  return [
    { audienceOperation: { create: { resourceName: aud, name: 'C360 · Femei 18-54 · Demand Gen TM', description: 'Femei 18-54 (Demand Gen, Timișoara)',
      dimensions: [{ gender: { genders: ['FEMALE'], includeUndetermined: false } }, { age: { ageRanges: [{ minAge: 18, maxAge: 54 }], includeUndetermined: false } }] } } },
    { adGroupCriterionOperation: { create: { adGroup: ag, audience: { audience: aud } } } },
    { campaignOperation: { update: { resourceName: camp, status: 'ENABLED', geoTargetTypeSetting: geoPresence },
      updateMask: 'status,geoTargetTypeSetting.positiveGeoTargetType,geoTargetTypeSetting.negativeGeoTargetType' } },
  ];
}

// ---------------------------------------------------------------- the Transit cards (what each job does, in his words)
const de = (x) => x + (x % 100 === 0 || x % 100 >= 20 ? ' de ' : ' ');
const count = (ops, f) => ops.filter(f).length;
const isKw = (o) => { const c = o.adGroupCriterionOperation && o.adGroupCriterionOperation.create; return !!(c && c.keyword && !c.negative); };
const isNeg = (o) => { const a = o.adGroupCriterionOperation && o.adGroupCriterionOperation.create, c = o.campaignCriterionOperation && o.campaignCriterionOperation.create; return !!((a && a.negative) || (c && c.negative)); };
const isAd = (o) => !!(o.adGroupAdOperation && o.adGroupAdOperation.create);
const host = (u) => u.replace(/^https:\/\/www\./, '');
function show(job) {
  if (job === 'gads-epil-tm-' + DAY) {
    const o = epilOps();
    return ['Timișoara, căutări: grupul „Epilare laser” spre ' + host(landing(NEW_GROUPS[0], 'tm')) + ', ' + de(count(o, isKw)) + 'cuvinte cheie (frază și exacte), ' + de(count(o, isNeg)) + 'negative (ceară, epilatoare, bărbați, față)',
      'Două reclame cu prețurile pachetelor: Full Body ' + tx('{$ep}', 'tm') + ' lei (în loc de ' + tx('{$ep~}', 'tm') + '), axile și inghinal ' + tx('{$epia}', 'tm') + ' lei, doar 30 de pachete; a doua cu numărătoarea până duminică',
      'Scoate negativul „epilare” pus pe 1.12 în Timișoara; Aradul rămâne fără epilare', 'Merge odată cu campania (pornește cu lansarea căutărilor)'];
  }
  if (job === 'gads-alt-tm-' + DAY) {
    const kws = (g) => g.kw.concat(g.exact || []).map((w) => fill(w, 'tm'));
    return ['Timișoara, căutări: „Concurenți epilare” (' + uniq(kws(NEW_GROUPS[1])).join(', ') + ') spre pagina epilării',
      '„Concurenți clinici” (' + uniq(kws(NEW_GROUPS[2])).join(', ') + ') spre oferte', 'Numele lor sunt doar cuvinte cheie: nicio reclamă nu numește pe nimeni (regula Google)',
      'Câte două reclame pe grup, cu nota de pe Google, prețurile reale și numărătoarea până duminică'];
  }
  if (/^gads-more-(tm|ar)-/.test(job)) {
    const k = job.split('-')[2], o = moreOps(k), gs = groupsIn(k).filter((g) => jobOf(g, k) === job);
    return [(k === 'tm' ? 'Timișoara' : 'Arad') + ', căutări: a doua reclamă, cu prețurile reale și numărătoarea până duminică, în ' + PX_IN[k].length + ' grupuri (' + PX_IN[k].map((x) => GP.GROUPS.find((g) => g.key === x).name).join(', ') + ')',
      'Grupuri noi: ' + gs.map((g) => '„' + g.name + '” spre ' + host(landing(g, k))).join(', '),
      de(count(o, isKw)) + 'cuvinte cheie noi (' + Object.values(KW_ADD[k]).flat().map((w) => fill(w, k)).join(', ') + ' și ale grupurilor noi), negative noi: ' + NEG_MORE.join(', '),
      'Așteaptă lansarea căutărilor (grupul „Clinică estetică” e făcut de ea)'];
  }
  if (PMAX[job]) {
    const P = PMAX[job];
    return [P.name + ': ' + P.budget + ' lei pe zi, Maximizare valoare conversii (cumpărarea plătită, fără țintă), pornește la aprobare',
      (P.k === 'tm' ? 'Timișoara' : 'Arad') + ' ' + P.km + ' km, doar cine e în zonă; fără extinderea adreselor și fără texte scrise de Google; numele nostru exclus (rămâne la căutări)',
      ...P.groups.map((key) => 'Grupul „' + AG[key].name + '” spre ' + host(AG[key].full || url(AG[key].path, P.k)) + ': ' + AG[key].h.length + ' titluri, ' + AG[key].lh.length + ' lungi, ' + AG[key].d.length + ' descrieri, ' + AG[key].pics.length + ' poze'),
      'Fără înainte/după (Google nu le permite), poze curate, fără text pe ele'];
  }
  if (job === DG_JOB) {
    return [DG.name + ': ' + DG.budget + ' lei pe zi, Maximizare conversii (cumpărarea plătită)', 'YouTube Shorts, Discover și Gmail; Timișoara și localitățile din jur (25 km); femei 18-54',
      'Trei reclame cu poze: Full Body ' + tx('{$ep}', 'tm') + ' lei, axile și inghinal ' + tx('{$epia}', 'tm') + ' lei, Cardul de Sărbători (plătești 990 lei, primești 2.500 lei)',
      'Se face oprită; pornește singură imediat după, cu publicul de femei (dacă publicul nu trece, rămâne oprită)'];
  }
  return [];
}
// the pictures a card shows (the files of brand_asset/ads/ the job links)
function picsOf(job) {
  if (PMAX[job]) return uniq(PMAX[job].groups.flatMap((key) => AG[key].pics));
  if (job === DG_JOB) return uniq(DG.ads.flatMap(dgPics));
  return [];
}

// ---------------------------------------------------------------- the checks (gads-plan.js check() adds them)
function check() {
  const bad = [];
  const len = (s) => [...shown(s)].length;
  const fold = (x) => String(x).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const RULES = [[/!/, '„!”'], [/[\u2013\u2014]/, 'a long dash'], [/cavita[tț]i/i, 'the old name (40K Slim)'], [/radiofrecven[tț][aă] corporal/i, 'the old name (Red Sculpt)'],
    [/rezultat|înainte(\/| și )după|garan|definitiv|slăbire garantat|vindec/i, 'a promise or results'], [/\b[A-ZĂÂÎȘȚ]{4,}\b/, 'capitals shouting'],
    [/\b\d{1,2}[./]\d{1,2}([./]\d{2,4})?\b|decembrie|duminic/i, 'a fixed date'], [/\{\$/, 'a price the shop does not have'], [/(^|\s)(?<!frecvent )o singur[ăa] ședinț/i, '„o singură ședință” without „frecvent”'],
    [/avantajos|una c[âa]te una/i, 'a package claim'], [/\b[34]00\+? (de )?recenzii|\{[RN]\}/i, 'a review count that is not the clinic’s'], [/\b(burta|grăsimea|bărbia|corpul|pielea) ta\b|\bai (burtă|gușă|celulită)/i, 'the second person about a body trait']];
  // the clinic's own lines of 1.12 (H_ALL, D_ALL) keep their words: results named only where the page shows cases (gads-plan.js)
  const clinicLine = (s) => GP.H_ALL.concat(GP.D_ALL).includes(s);
  const copy = (where, s, max) => {
    const t = shown(s).replace(/\b\d{1,3}(\.\d{3})+\b/g, '0').replace(/\b(HIFU|EMS|RON)\b/g, 'x'); // a price's thousands dot is not a date; the names are not shouting
    if (!String(s || '').trim() || len(s) > max) bad.push(where + ' ' + len(s) + '/' + max + ': ' + s);
    RULES.forEach(([re, what]) => { if (!(what === 'a promise or results' && clinicLine(s)) && re.test(t)) bad.push(where + ' has ' + what + ': ' + s); });
    NOT_SAID.forEach((b) => { if (fold(s).includes(fold(b))) bad.push(where + ' names „' + b + '”: ' + s); });
    if (/Primești/.test(s) && !(s.indexOf('Plătești') >= 0 && s.indexOf('Plătești') < s.indexOf('Primești'))) bad.push(where + ': „Primești” without „Plătești” first: ' + s);
  };
  const words = (s) => ' ' + String(s).toLowerCase().trim().split(/\s+/).join(' ') + ' ';
  // a price that is not the same after the discount, outside a bf line (taken off at its end) and the countdown ads (stopped)
  const stable = (where, s, k, bfOk) => { if (!bfOk && tx(s, k, NOW()) !== tx(s, k, AFTER())) bad.push(where + ': its price changes when the discount ends: ' + s); };
  // each clinic its own rating: Timișoara never „5,0”, Arad never „4,9”
  const rateOk = (where, s, k) => { if ((k === 'tm' && /5,0/.test(s)) || (k === 'ar' && /4,9/.test(s))) bad.push(where + ': another clinic’s rating: ' + s); };
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(cdEnd())) bad.push('countdown end ' + cdEnd());
  if (!/,5\)\}$/.test(CD())) bad.push('countdown ' + CD());
  // Search
  for (const k of Object.keys(CITIES)) {
    const negs = uniq(GP.NEGATIVES.filter((w) => !GP.NEG_OFF.includes(w) && !(k === 'tm' && w === 'epilare')).concat([CITIES[k].other], GP.NEG_ADD, CITIES[k].neg, NEG_MORE));
    const live = [];
    for (const g of GP.GROUPS.filter((x) => !x.only || x.only.includes(k))) {
      (g.added ? g.kw : g.kw.filter((w) => !(g.kwOff || []).includes(w)).concat(g.kwAdd || [])).forEach((w) => live.push({ g: g.key, w: fill(w, k), m: 'PHRASE' }));
      (g.exact || []).forEach((w) => live.push({ g: g.key, w: fill(w, k), m: 'EXACT' }));
    }
    for (const [key, list] of Object.entries(KW_ADD[k])) list.forEach((w) => live.push({ g: key, w: fill(w, k), m: 'PHRASE', add: true }));
    for (const g of groupsIn(k)) {
      g.kw.forEach((w) => live.push({ g: g.key, w: fill(w, k), m: 'PHRASE', add: true, own: g.neg }));
      (g.exact || []).forEach((w) => live.push({ g: g.key, w: fill(w, k), m: 'EXACT', add: true, own: g.neg }));
      for (const cd of [false, true]) {
        const t = newTexts(g, k, NOW(), cd), at = k + ' ' + g.key + (cd ? ' (countdown ad)' : '');
        if (t.heads.length < 3 + (cd ? 1 : 0) || t.heads.length > 15) bad.push(at + ': ' + t.heads.length + ' titles');
        if (t.descs.length < 2 || t.descs.length > 4) bad.push(at + ': ' + t.descs.length + ' descriptions');
        t.heads.forEach((h) => copy(at + ' title', h, LIMITS.h));
        t.descs.forEach((d) => copy(at + ' description', d, LIMITS.d));
        t.heads.concat(t.descs).forEach((x) => rateOk(at, x, k));
        if (cd && t.heads.filter((h) => /COUNTDOWN/.test(h)).length !== 1) bad.push(at + ': one countdown title');
      }
      g.h.concat(g.d, g.hAll || []).forEach((s) => stable(k + ' ' + g.key, s, k));
      [g.p1, CITIES[k].slug].forEach((p) => { if ([...p].length > LIMITS.path) bad.push(k + ' ' + g.key + ' path ' + p); });
      (g.neg || []).forEach((w) => { if (!/^[a-zăâîșț ]+$/.test(w)) bad.push(g.key + ' negative „' + w + '”'); });
      if (GP.GROUPS.some((x) => x.key === g.key || x.name === g.name)) bad.push(g.key + ': a group that exists');
    }
    for (const key of PX_IN[k]) {
      const t = pxTexts(key, k, NOW()), at = k + ' ' + key + ' (prices ad)';
      if (t.heads.length < 4 || t.heads.length > 15 || t.descs.length < 2 || t.descs.length > 4) bad.push(at + ': ' + t.heads.length + ' titles, ' + t.descs.length + ' descriptions');
      if (t.heads[0].indexOf('COUNTDOWN') < 0) bad.push(at + ': no countdown');
      t.heads.forEach((h) => copy(at + ' title', h, LIMITS.h));
      t.descs.forEach((d) => copy(at + ' description', d, LIMITS.d));
      t.heads.concat(t.descs).forEach((x) => rateOk(at, x, k));
      PX[key].h.concat(PX[key].d).forEach((s) => stable(at, s, k));
      if (GP.GROUPS.find((x) => x.key === key).cases === false && t.heads.concat(t.descs).some((x) => /Rezultate/.test(x))) bad.push(at + ': results without cases');
    }
    const seen = new Set();
    live.forEach(({ g, w, m, add, own }) => {
      if (!/^[a-z0-9 ]+$/.test(w) || [...w].length > LIMITS.kw || w.split(' ').length > 10) bad.push(k + ' ' + g + ' keyword „' + w + '”');
      if (seen.has(w + '|' + m)) bad.push(k + ' keyword twice (' + g + '): ' + w);
      seen.add(w + '|' + m);
      if (add) negs.concat(own || []).forEach((n) => { if (words(w).includes(words(n))) bad.push(k + ' ' + g + ': „' + w + '” blocked by the negative „' + n + '”'); });
    });
    ['curs', 'cursuri', 'aparat', 'aparate', 'angajare', 'job', 'gratuit', 'vand', 'vanzare', 'second hand', 'scoala'].forEach((n) => { if (!negs.includes(n)) bad.push(k + ': „' + n + '” searches not kept out'); });
    NEG_MORE.forEach((w) => { if (GP.NEGATIVES.concat(GP.NEG_ADD).includes(w)) bad.push(k + ' negative made twice: ' + w); });
  }
  { const ops = GP.gsearch('tm'), i = GP.madeAt('tm').neg['epilare|PHRASE'];
    if (i == null || !(((ops[i] || {}).campaignCriterionOperation || {}).create || {}).negative) bad.push('epilare: the 1.12 negative „epilare” is not where 1.12 made it'); }
  for (const k of Object.keys(CITIES)) { const L = launchAt(k); if (!(L.clinica > 0) || !(L.budget > 0)) bad.push(k + ': the launch has no clinic group or budget step'); }
  // Performance Max
  for (const [job, P] of Object.entries(PMAX)) {
    const k = P.k, ops = pmaxOps(job), texts = ops.filter((o) => o.assetOperation && o.assetOperation.create.textAsset).map((o) => o.assetOperation.create.textAsset.text);
    if (uniq(texts).length !== texts.length) bad.push(job + ': a text asset twice in the request');
    copy(job + ' business name', BUSINESS, LIMITS.bn);
    for (const key of P.groups) {
      const A = AG[key], at = job + ' ' + key, H = A.h.map((s) => tx(s, k)), LH = A.lh.map((s) => tx(s, k)), D = A.d.map((s) => tx(s, k));
      if (H.length < 3 || H.length > 15 || uniq(H).length !== H.length) bad.push(at + ': titles ' + H.length);
      if (!H.some((h) => [...h].length <= 15)) bad.push(at + ': no title of 15 characters or less');
      if (LH.length < 1 || LH.length > 5 || D.length < 2 || D.length > 5) bad.push(at + ': long titles ' + LH.length + ', descriptions ' + D.length);
      if (!D.some((d) => [...d].length <= 60)) bad.push(at + ': no description of 60 characters or less');
      if (H.some((h) => LH.includes(h) || D.includes(h)) || LH.some((h) => D.includes(h))) bad.push(at + ': the same text in two kinds');
      H.concat(LH, D).forEach((s) => rateOk(at, s, k));
      H.forEach((s) => copy(at + ' title', s, LIMITS.h)); LH.forEach((s) => copy(at + ' long title', s, LIMITS.lh)); D.forEach((s) => copy(at + ' description', s, LIMITS.d));
      A.h.concat(A.lh, A.d).forEach((s) => stable(at, s, k, (A.bf || []).includes(s)));
      (A.bf || []).forEach((s) => { if (!A.h.includes(s)) bad.push(at + ': a bf line that is not a title: ' + s); });
      const kinds = A.pics.map(kindOf);
      if (!kinds.includes('MARKETING_IMAGE') || !kinds.includes('SQUARE_MARKETING_IMAGE')) bad.push(at + ': a landscape and a square picture at least');
      A.pics.forEach((f) => { try { pic(f); } catch (e) { bad.push(at + ': ' + e.message); } });
      const themes = uniq(A.themes.map((s) => fill(s, k)));
      if (themes.length > 25) bad.push(at + ': ' + themes.length + ' search themes');
      themes.forEach((s) => { if (!/^[a-z0-9 ]+$/.test(s) || s.length > LIMITS.theme) bad.push(at + ' theme „' + s + '”'); P.neg.forEach((n) => { if (words(s).includes(words(n))) bad.push(at + ' theme „' + s + '” blocked by „' + n + '”'); }); });
    }
    if (!P.neg.includes('centrul360')) bad.push(job + ': our name not excluded');
  }
  for (const job of Object.keys(PMAX)) {
    const n = pmaxAfterOps(job).length, bfs = PMAX[job].groups.reduce((s, key) => s + (AG[key].bf || []).length, 0);
    if (n !== bfs) bad.push(job + ': the discount lines taken off at its end: ' + n + ' of ' + bfs);
  }
  // Demand Gen
  DG.ads.forEach((a) => {
    const at = DG_JOB + ' ' + a.name, ps = dgPics(a).map(kindOf);
    if (a.h.length < 1 || a.h.length > 5 || a.d.length < 1 || a.d.length > 5) bad.push(at + ': titles ' + a.h.length + ', descriptions ' + a.d.length);
    a.h.concat(a.d).forEach((s) => rateOk(at, tx(s, DG.k), DG.k));
    a.h.forEach((s) => copy(at + ' title', tx(s, DG.k), 30)); a.d.forEach((s) => copy(at + ' description', tx(s, DG.k), LIMITS.d));
    a.h.concat(a.d).forEach((s) => stable(at, s, DG.k));
    if (!ps.includes('MARKETING_IMAGE') && !ps.includes('SQUARE_MARKETING_IMAGE')) bad.push(at + ': no picture');
    if (ps.length > 20) bad.push(at + ': more than 20 pictures');
  });
  if (uniq(DG_GEO).length !== DG_GEO.length) bad.push('dg: a place twice');
  // the pictures: every file named exists, once in a job
  const all = Object.values(IMG).flat();
  if (uniq(all).length !== all.length) bad.push('a picture in two jobs');
  try {
    const fs = require('fs'), path = require('path');
    all.forEach((f) => { if (!fs.existsSync(path.join(__dirname, '../../brand_asset/ads', f))) bad.push('picture missing: brand_asset/ads/' + f); });
  } catch (e) { /* no files where the Worker runs */ }
  return bad;
}

module.exports = { DAY, IMG, imgOps, NEW_GROUPS, PX, PX_IN, KW_ADD, NEG_MORE, AG, PMAX, DG, DG_JOB, DG_START, SEARCH_BUDGET, CPC_MAX, LAUNCH,
  epilOps, altOps, moreOps, bidOps, budgetAfterLaunchOps, pmaxOps, pmaxAfterOps, dgOps, dgStartOps, show, picsOf, newTexts, pxTexts, tx, cdEnd, prices, launchAt, check };
