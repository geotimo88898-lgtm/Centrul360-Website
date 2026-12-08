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
// 3.12 night, the owner on the first version: „nu dau niciun motiv real să apeși”, no offer, generic lines, the rating is no
// difference (another clinic shows 800+ reviews), stock pictures with no link to the offer. Rewritten offer-first (T, D below).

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
// {$id} in a text, read from the shop at the moment the job is built:
//  - stable (the same after the discount): ep / epia the laser's two packages (~ crossed, /8 a session, _pct the cut), gusa2 /
//    fata2 / corp1-3 the ladder's packages (~ crossed: their sessions at the price list, _pct, corp2/s a session), hg HIFU on the
//    gușă (its zone's own price, ~ crossed), card / card+ the Card de Sărbători (what she pays, then what she gets)
//  - the discount's (bf: only in a line taken off an hour before it ends): lipoMin Liposonix on its cheapest zone (lipo~ crossed),
//    ff HIFU Full Face, 40k 40K Slim, rs Red Sculpt, restart Tratament Restart (each ~ crossed)
const PV = new Map();
const cut = (p, full) => (p > 0 && full > p ? Math.floor((full - p) * 100 / full + 1e-6) : undefined);
function prices(k, at) {
  const key = k + '|' + at;
  if (PV.has(key)) return PV.get(key);
  const S = require('./shop'), T = require('./card-terms');
  const cat = S.catalog(CITIES[k].name, at), f = (id) => cat.find((q) => q.id === id) || {};
  const hz = (f('hifu').zp || {})['Gușă'] || {};
  const per = (p) => (p.price > 0 && p.ses > 0 ? Math.round(p.price / p.ses) : undefined); // as the package pages: „în medie X lei / ședință”
  const zmin = (p) => { const z = Object.values(p.zp || {}).map((x) => Number(x.price)).filter((x) => x > 0); return z.length ? Math.min(...z) : p.price; };
  const v = { hg: hz.price, 'hg~': hz.full, hg_pct: cut(hz.price, hz.full), card: 990, 'card+': T.CARD_TERMS.tiers[990] };
  const pack = (n, id) => { const p = f(id); v[n] = p.price; v[n + '~'] = p.full; v[n + '_pct'] = cut(p.price, p.full); v[n + '/s'] = per(p); v[n + '~/s'] = per({ price: p.full, ses: p.ses }); };
  pack('ep', 'scara-epilare'); pack('epia', 'scara-epilare-ia'); v['ep/8'] = v['ep/s']; v['epia/8'] = v['epia/s'];
  ['gusa', 'fata', 'corp'].forEach((a) => [1, 2, 3].forEach((t) => pack(a + t, 'scara-' + a + '-' + t)));
  const one = (n, id) => { const p = f(id); v[n] = p.price; v[n + '~'] = p.full; };
  one('ff', 'hifu-full-face'); one('40k', 'cavitatie'); one('rs', 'radiofrecventa'); one('restart', 'restart');
  // the laser's single session and its 6 sessions (3.12 evening, sold on /tratament-epilare; the same after the discount)
  one('ep1', 'epilare-full-body'); one('ep6', 'epilare-full-body-x6'); v.ep1_pct = cut(v.ep1, v['ep1~']); v.ep6_pct = cut(v.ep6, v['ep6~']);
  v.lipoMin = zmin(f('liposonix')); v['lipo~'] = f('liposonix').full; v.lipo = f('liposonix').price;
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
// the real Google rating of each clinic (gads-plan.js CITIES rating / reviews, filled by fill()): {R} / {N} in a text
const rated = (s) => String(s).split('Nota 5,0 pe Google').join('Nota {R} pe Google').split('Peste 300 de Recenzii').join('Peste {N} de Recenzii');
const tx = (s, k, at) => {
  const v = prices(k, at == null ? NOW() : at);
  return fill(rated(s), k).replace(/\{\$([\w~+/]+)\}/g, (m, id) => (v[id] > 0 ? thousands(v[id]) : m)).split('{CD}').join(CD());
};
const shown = (s) => String(s).replace(/\{COUNTDOWN\([^)]*\)\}/g, '59 de minute');

// ---------------------------------------------------------------- the lines (the owner, 3.12: „nu dau niciun motiv real să apeși”)
// Every ad leads with the offer for THAT search (the price with the crossed one, the price of a session, the written guarantee),
// then the urgency that is true (the countdown to the discount's end, only where a price really ends then; the laser's 30
// packages), then why us over the 2-3 others (the final price shown on the site, real before/after on the site, booked and paid
// online in a minute, the guarantee). One message per ad. Never: the weekend, a free consultation, instalments or a deposit, a
// competitor's name, a date other than the countdown
const T = {
  all: '-50% la Toate Tratamentele', cd: 'Se Termină în {CD}', book: 'Programare Online în 1 Minut', proof: '{P}', noace: 'Fără Ace, Fără Operație', cases: 'Rezultate Reale Înainte/După',
  price: 'Prețul Final, Afișat pe Site', online: 'Reducere la Plata Online', rate: '{PR}',
  med: 'Aparat Certificat Medical', guar: 'Garanție Scrisă la Epilare', fb: 'Full Body: {$ep/8} Lei/Ședință', thirty: 'Doar 30 de Pachete', ely: 'Laser Elysion Pro U',
};
// a description: the offer in one sentence, the proof, the action ({PD}: the clinic's rating and reviews, gads-plan.js CITIES)
const D = {
  proof: '{PS} și rezultate reale pe site. Alegi ziua și ora în 1 minut.',
  noace: '{PS}. Fără ace, fără operație. Alegi ziua și ora în 1 minut.',
  rate: '{PS}. Alegi ziua și ora online și plătești în 1 minut.',
  all: 'Toate tratamentele, de 2 ori mai ieftine online: HIFU, Liposonix, Red Sculpt, 40K Slim.',
  bfCases: 'Rezultate reale pe site, {PR}. -50% la toate tratamentele online, până duminică.',
  bfNoace: 'Fără ace, fără operație, {PR}. -50% la toate tratamentele online, până duminică.',
  guar: 'Garanție scrisă: dacă părul crește la loc după protocol, continuăm gratuit.',
  guar30: 'Garanție scrisă: dacă părul crește la loc, continuăm gratuit. Doar 30 de pachete.',
  laser: 'Full Body costă {$ep/8} lei/ședință în pachetul de 8, cu aparat certificat medical.',
  laserProof: '{PS}. Elysion Pro U, certificat medical. Doar 30 de pachete.',
  price: 'Prețul final e afișat pe site. Plătești online și alegi ziua și ora în 1 minut.',
  // 5.12 audit: the discount's urgency once, the variety and the price shown once (no two descriptions saying the same)
  bf: '-50% la toate tratamentele, doar online, până duminică. Plătești sigur cu cardul.',
  variety: 'HIFU, Liposonix, Red Sculpt, 40K Slim: prețul pe ședință e afișat pe site.',
};
const H_CD = T.cd;
// the lines that only exist while the discount is on
// an ad's lines: h1 pinned to the first title (the offer, Google picks one), h2 to the second (the urgency or the proof), h free;
// d the descriptions; url its page (the one that shows the price it says: a package's own page, the treatment's), bf: an ad of the
// discount (its countdown and prices), paused an hour before the discount ends (searchAfterOps); laser / cases: the guarantee and
// „rezultate reale” allowed (the page holds them)
function rsaTexts(a, k, at) {
  const heads = [], add = (s, pin) => { const t = tx(s, k, at); if (!heads.some((x) => x.text === t)) heads.push(pin ? { text: t, pinnedField: pin } : { text: t }); };
  (a.h1 || []).forEach((s) => add(s, 'HEADLINE_1')); (a.h2 || []).forEach((s) => add(s, 'HEADLINE_2')); (a.h || []).forEach((s) => add(s));
  return { heads: heads.slice(0, 15), descs: uniq(a.d.map((s) => tx(s, k, at))).slice(0, 4) };
}

// ---------------------------------------------------------------- the pictures (gads-img jobs)
// each job's n-th operation is its n-th picture; the files are on the site (brand_asset/ads/), read by gads-bridge.js
// withMedia when the job is served ({img:<file>} → its bytes, base64), so nothing big sits in the code. The two jobs of 3.12 are
// made (the account holds them: the logo and the card are still used from there); v2 (3.12, the owner: „poze generice, fără
// legătură cu oferta”): real photos of the site, the laser in the clinic, the rooms of each clinic, the treatment photos of
// the site's pages, cropped (1.91:1, 1:1, 4:5), never upscaled, no text, logo or button laid over them, no before/after
const R3 = (s) => ['191', '1x1', '4x5'].map((r) => 'gads2-' + s + '-' + r + '.jpg');
const IMG_V2 = 'gads-img-v2-' + DAY, IMG_V3 = 'gads-img-v3-' + DAY, IMG_V5 = 'gads-img-v5-' + DAY, IMG_V6 = 'gads-img-v6-' + DAY,
  IMG_V7 = 'gads-img-v7-' + DAY,
  IMG_V8 = 'gads-img-v8-' + DAY;
const IMG = {
  'gads-img-epil-2026-12-03': ['gads-logo-1x1.jpg', 'gads-card-191.jpg', 'gads-card-1x1.jpg'].concat(...['fb-a', 'fb-b', 'ia-a', 'ia-b', 'ambele'].map((s) => ['191', '1x1', '4x5'].map((r) => 'gads-epil-' + s + '-' + r + '.jpg'))),
  'gads-img-corp-2026-12-03': ['gads-corp-a-191.jpg', 'gads-corp-a-1x1.jpg', 'gads-corp-b-1x1.jpg', 'gads-corp-b-4x5.jpg', 'gads-corp-c-4x5.jpg',
    'gads-gusa-a-191.jpg', 'gads-gusa-c-191.jpg', 'gads-gusa-a-1x1.jpg', 'gads-gusa-b-1x1.jpg', 'gads-gusa-a-4x5.jpg'],
  [IMG_V2]: [].concat(R3('laser-aparat'), R3('laser-brand'), R3('laser-810'), R3('laser-picior'), R3('epil-axila'), R3('tm-receptie'), R3('tm-sala'),
    ['gads2-ar-sala-191.jpg'], R3('ar-camera'), R3('corp-40k'), R3('corp-lipo'), ['gads2-corp-rs-1x1.jpg', 'gads2-corp-rs-4x5.jpg'], R3('gusa-hifu'), R3('gusa-ff'),
    ['gads2-gusa-bio-1x1.jpg', 'gads2-gusa-bio-4x5.jpg']),
  // 4.12 night (the owner: the laser must be seen, clean and beautiful; no device on the belly): the Elysion Pro U on white, the
  // site's photos of women (legs, body, contour)
  [IMG_V3]: ['gads3-elysion-1x1.jpg', 'gads3-elysion-4x5.jpg', 'gads3-elysion-191.jpg', 'gads3-elysion-fata-1x1.jpg', 'gads3-epil-picioare-191.jpg', 'gads3-epil-picioare-1x1.jpg',
    'gads3-epil-picioare-4x5.jpg', 'gads3-epil-fb-4x5.jpg', 'gads3-epil-fb-1x1.jpg', 'gads3-epil-ia-4x5.jpg', 'gads3-epil-ia-1x1.jpg', 'gads3-corp-femeie-4x5.jpg', 'gads3-corp-femeie-1x1.jpg',
    'gads3-corp-femeie2-4x5.jpg', 'gads3-corp-talie-191.jpg', 'gads3-corp-talie-1x1.jpg', 'gads3-corp-talie-4x5.jpg', 'gads3-corp-silueta-191.jpg', 'gads3-corp-silueta-1x1.jpg',
    'gads3-gusa-femeie-4x5.jpg', 'gads3-gusa-femeie-1x1.jpg', 'gads3-gusa-profil-4x5.jpg', 'gads3-gusa-profil-1x1.jpg',
    // the device as a hero shot on a soft light, the site's close photos a touch brighter
    'gads4-elysion-1x1.jpg', 'gads4-elysion-4x5.jpg', 'gads4-elysion-191.jpg', 'gads4-elysion-fata-1x1.jpg', 'gads4-gusa-1x1.jpg', 'gads4-gusa-191.jpg', 'gads4-talie-1x1.jpg', 'gads4-axila-1x1.jpg'],
  // 5.12 (the owner: white, the client and the treatment the subject, never the machine alone; the city in a red band, nothing
  // else written): real photos only, the client lying on the bed with the Elysion Pro U behind her (a frame of the site's
  // epilare-pas-cu-pas video), the site's cutouts on white (HIFU on the chin and on the jaw, 40K Slim and HIFU on the belly).
  // -tm- / -ar-: the poster with the city's band (a test: if Google refuses text on a picture, only those drop); the rest clean
  // (5.12 later: the video frame on the bed and the body cutouts out, too weak; those scenes are to be made with Kling)
  [IMG_V5]: ['gads5-epil-ochelari-1x1.jpg', 'gads5-epil-ochelari-4x5.jpg']
    .concat(...['gusa', 'fata'].map((g) => ['191', '1x1', '4x5'].flatMap((r) => ['gads5-' + g + '-' + r + '.jpg', 'gads5-' + g + '-tm-' + r + '.jpg', 'gads5-' + g + '-ar-' + r + '.jpg'])),
      ['gads5-fata2-191.jpg', 'gads5-fata2-1x1.jpg']),
  // 5.12, the owner: only three procedures in the pictures. The laser and Liposonix as the approved scenes (white room, the client
  // on the bed, the device beside her, the city's red band on top; never called 40K Slim), HIFU as the site's photos with the white
  // arrows on white with the band on top; each also clean
  [IMG_V6]: ['tm-1x1', 'tm-191', 'tm-4x5', '1x1', '191', '4x5'].map((r) => 'gads6-laser-' + r + '.jpg')
    .concat(...['liposonix', 'hifu-gusa', 'hifu-fata'].map((g) => ['tm', 'ar', ''].flatMap((c) => ['1x1', '191', '4x5'].map((r) => 'gads6-' + g + '-' + (c ? c + '-' : '') + r + '.jpg')))),
  // 5.12, the owner: HIFU in the same photo series as the approved laser and Liposonix scenes (not the site's cutouts): the white
  // room, the client on the bed, the specialist in the white tunic with our HIFU handpiece under the chin (gușă) and on the jaw
  // (față), our console with its screen behind; the city's red band on top, and clean
  [IMG_V7]: ['gusa', 'fata'].flatMap((g) => ['tm', 'ar', 'clean'].flatMap((c) => ['1x1', '191', '4x5'].map((r) => 'gads7-hifu-' + g + '-' + c + '-' + r + '.jpg'))),
  // the Liposonix posters with „Vezi rezultatele →” in the empty top right (George, 3.12; plain text, no button shape)
  [IMG_V8]: ['tm', 'ar'].flatMap((c) => ['1x1', '191', '4x5'].map((r) => 'gads8-liposonix-' + c + '-' + r + '.jpg')),
};
const imgOps = (job) => IMG[job].map((f, i) => ({ assetOperation: { create: { resourceName: R('assets', -(i + 1)), name: 'C360 Google · ' + f.replace(/\.jpg$/, ''), imageAsset: { data: '{img:' + f + '}' } } } }));
function pic(f) {
  for (const [job, list] of Object.entries(IMG)) { const i = list.indexOf(f); if (i >= 0) return made(job, i); }
  throw new Error('gads-push: no picture ' + f);
}
const kindOf = (f) => (/-191\.jpg$/.test(f) ? 'MARKETING_IMAGE' : /-4x5\.jpg$/.test(f) ? 'PORTRAIT_MARKETING_IMAGE' : 'SQUARE_MARKETING_IMAGE');
// the clinic's own rooms, per city
const ROOMS = { tm: ['gads2-tm-sala-1x1.jpg', 'gads2-tm-sala-191.jpg', 'gads2-tm-receptie-191.jpg'], ar: ['gads2-ar-sala-191.jpg', 'gads2-ar-camera-1x1.jpg'] };

// ---------------------------------------------------------------- Search: the new groups (their own jobs, never GROUPS)
// kw / exact / neg: the group's keywords and own negatives; ads: its responsive ads (rsaTexts), url a path of the site ({c}: the
// city) or full; full: the group's landing with no city
const LASER = { laser: true };
const LASER_H = [T.med, T.guar, T.thirty, T.fb, T.proof, T.ely, 'Full Body 8 Ședințe, -{$ep_pct}%', 'Inghinal și Axile, -{$epia_pct}%', 'Pentru Orice Fototip', 'Test pe Piele la Prima Ședință', T.book, T.proof];
const NEW_GROUPS = [
  { key: 'epilare', name: 'Epilare laser', only: 'tm', path: 'tratament-epilare', p1: 'epilare-laser', job: 'gads-epil-tm-' + DAY,
    kw: ['epilare laser {c}', 'epilare definitiva {c}', 'epilare cu laser {c}', 'salon epilare {c}', 'epilare definitiva pret', 'epilare laser full body', 'epilare full body', 'epilare definitiva laser',
      'epilare laser inghinal', 'epilare inghinal', 'epilare laser axile', 'epilare axile', 'epilare inghinal si axile', 'pret epilare laser', 'epilare laser pret', 'pachet epilare laser', 'clinica epilare laser', 'elysion pro u', 'epilare elysion'],
    exact: ['epilare laser', 'epilare definitiva', 'epilare laser full body {c}', 'epilare inghinal axile {c}', 'epilare laser inghinal {c}', 'epilare laser axile {c}'],
    neg: ['ceara', 'ceară', 'epilator', 'epilatoare', 'ipl', 'philips', 'lumea', 'braun', 'zahar', 'zahăr', 'barbati', 'bărbați', 'barbat', 'bărbat', 'masculin',
      'fata', 'față', 'mustata', 'mustață', 'barba', 'barbă', 'cosmeticiana', 'cosmeticiană', 'franciza', 'inchiriere', 'închiriere', 'leasing'],
    ads: [
      Object.assign({ h1: [T.fb], h2: [T.med, T.guar, T.thirty], h: LASER_H.concat(['Epilare Laser în {C}']),
        d: [D.laser, D.guar30, D.laserProof, 'Inghinal și axile, 8 ședințe: {$epia} lei în loc de {$epia~}, {$epia/8} lei/ședință.'] }, LASER),
      Object.assign({ h1: ['Laser cu Garanție Scrisă', 'Epilare cu Garanție Scrisă'], h2: [T.fb, T.thirty], h: LASER_H.concat(['Dacă Crește, Continuăm Gratuit']),
        d: [D.guar, D.laser, D.laserProof, 'Full Body, 8 ședințe: {$ep} lei în loc de {$ep~}. Doar 30 de pachete.'] }, LASER)] },
  // the women of Timișoara who search another salon or clinic by its name: the names as keywords only (Google's trademark rules:
  // never in a text; check() holds it). What makes her switch: the price of a session, the certified device, the written guarantee
  { key: 'alt-epilare', name: 'Concurenți epilare', only: 'tm', path: 'tratament-epilare', p1: 'epilare-laser', job: 'gads-alt-tm-' + DAY,
    kw: ['lovely skin', 'epilux', 'laserty', 'noelle beauty', 'eva salon', 'nomasvello', 'coquette epilare', 'coquette {c}'],
    exact: ['lovely skin {c}', 'epilux {c}', 'laserty {c}', 'noelle beauty {c}', 'eva salon {c}', 'nomasvello {c}'],
    neg: ['telefon', 'adresa', 'adresă', 'contact', 'cariere', 'angajari', 'angajări', 'login', 'cont', 'program'],
    ads: [
      Object.assign({ h1: [T.fb, 'Compară: {$ep/8} Lei/Ședință'], h2: [T.guar, T.med], h: LASER_H.concat(['Compară Înainte să Alegi', 'Prețul pe Ședință, Afișat']),
        d: ['Înainte să alegi: la noi Full Body e {$ep/8} lei/ședință, cu garanție scrisă.', D.laserProof, D.guar, 'Doar 30 de pachete la acest preț. Plătești online și alegi ora în 1 minut.'] }, LASER),
      Object.assign({ h1: ['Laser cu Garanție Scrisă', 'Epilare cu Garanție Scrisă'], h2: [T.fb], h: LASER_H.concat(['Compară Înainte să Alegi']),
        d: [D.guar, 'Înainte să alegi: la noi Full Body e {$ep/8} lei/ședință, cu garanție scrisă.', D.laserProof] }, LASER)] },
  { key: 'alt-clinici', name: 'Concurenți clinici', only: 'tm', path: 'oferte', p1: 'oferte', job: 'gads-alt-tm-' + DAY,
    kw: ['hera clinic', 'cronos med', 'dermasan', 'mirage clinic', 'keza clinique', 'abeauty clinique', 'salon evolution {c}'],
    exact: ['hera clinic {c}', 'cronos med {c}', 'dermasan {c}', 'mirage clinic {c}', 'keza clinique {c}', 'abeauty clinique {c}'],
    neg: ['telefon', 'adresa', 'adresă', 'contact', 'cariere', 'angajari', 'angajări', 'login', 'cont', 'program'],
    ads: [
      { url: 'tratament-hifu', cases: true, h1: ['HIFU Gușă: {$hg} Lei, Nu {$hg~}', 'HIFU Gușă, -{$hg_pct}%: {$hg} Lei'], h2: [T.proof, T.cases],
        h: ['Compară Înainte să Alegi', T.noace, T.book, 'Frecvent o Singură Ședință', T.price, 'Clinică Estetică în {C}'],
        d: ['HIFU pe gușă: {$hg} lei în loc de {$hg~}, frecvent o singură ședință, fără ace.', D.proof, 'Înainte să alegi: la noi prețul final e pe site, iar programarea durează un minut.'] },
      { bf: true, cases: true, h1: [T.all], h2: [T.cd],
        h: [T.proof, T.cases, T.noace, T.book, 'Compară Înainte să Alegi', 'Clinică Estetică în {C}', T.price],
        d: [D.bf, D.variety, D.proof, 'Înainte să alegi: la noi prețul final e pe site, iar programarea durează un minut.'] }] },
  { key: 'faciale', name: 'Tratamente faciale', only: 'tm', path: 'ten-lipsit-de-stralucire', p1: 'faciale', job: 'gads-more-tm-' + DAY,
    kw: ['curatare faciala {c}', 'curatare faciala', 'curatare ten {c}', 'tratament ten {c}', 'tratament ten', 'tratament facial {c}', 'tratamente faciale {c}', 'ten tern', 'ten fara stralucire'],
    ads: [
      { url: 'pachet-fata-2', h1: ['Ten Luminos: {$fata2/s} Lei/Ședință', '6 Ședințe, -{$fata2_pct}%: {$fata2} Lei'], h2: [T.proof, 'Fără Timp de Recuperare'],
        h: ['Tratamente Faciale {C}', T.noace, T.book, T.price],
        d: ['6 ședințe pentru ten luminos și ferm: {$fata2} lei în loc de {$fata2~}, {$fata2/s} lei/ședință.', D.noace, 'HIFU Full Face, Restart și BioLifting într-un singur pachet, -{$fata2_pct}%.'] },
      { bf: true, url: 'tratament-restart', h1: [T.all], h2: [T.cd],
        h: ['Restart: {$restart} Lei, Nu {$restart~}', 'Tratamente Faciale {C}', T.proof, 'Fără Timp de Recuperare', T.book],
        d: ['Restart: {$restart} lei în loc de {$restart~}. Exfoliem blând și rehidratăm, pentru un ten luminos.', D.bf, D.rate] }] },
  // (5.12, the owner: the Card de Sărbători out of every Google ad; its search group „Card cadou” is no longer made)
];
const groupsIn = (k) => NEW_GROUPS.filter((g) => !g.only || g.only === k);
const jobOf = (g, k) => (typeof g.job === 'string' ? g.job : g.job[k]);
const landing = (g, k) => g.full || url(g.path, k);
const adUrl = (a, g, k) => (a.url ? url(a.url, k) : g.full ? g.full : url(g.path, k));
// the second ad in the groups made on 1.12 or by the launch (gads-more), its own page; bf: the discount's (its countdown)
// the second ad in every group made on 1.12 or by the launch (gads-more): the discount's (4.12 night, the owner: „-50% la toate
// tratamentele”, then „Se termină în” and the countdown, pinned), the group's own price framed (a session, the cut), the proof
const bfAd = (url, cases, h, d0) => ({ bf: true, url, cases, h1: [T.all], h2: [T.cd], h: h.concat([T.proof], cases ? [T.cases] : [], [T.noace, T.book]),
  d: [d0, D.bf, cases ? D.proof : D.noace, D.variety] });
const PX = {
  'hifu-gusa': bfAd('tratament-hifu', true, ['HIFU Gușă: {$hg} Lei, Nu {$hg~}', 'Bărbie Definită Fără Operație', 'Pachet Gușă: {$gusa2/s} Lei/Ședință', 'Frecvent o Singură Ședință'],
    'HIFU pe gușă la {$hg} lei în loc de {$hg~}: bărbia se conturează fără ace și fără operație.'),
  lifting: bfAd('tratament-hifu-full-face', true, ['HIFU Full Face: {$ff} Lei, -50%', 'Lifting Fără Operație', 'Ten Luminos: {$fata2/s} Lei/Ședință', 'Fără Timp de Recuperare'],
    'HIFU Full Face la {$ff} lei în loc de {$ff~}: fața mai fermă, fără ace și fără bisturiu.'),
  riduri: bfAd('tratament-hifu-full-face', true, ['HIFU Full Face: {$ff} Lei, -50%', 'Riduri Fără Injecții', 'Ten Luminos: {$fata2/s} Lei/Ședință', 'Fără Timp de Recuperare'],
    'HIFU Full Face la {$ff} lei în loc de {$ff~}: ridurile tratate fără injecții și fără ace.'),
  grasime: bfAd('tratament-liposonix', true, ['Liposonix de la {$lipoMin} Lei', 'Corp: {$corp2/s} Lei/Ședință, -{$corp2_pct}%', 'Grăsimea Care Nu Pleacă', 'Fără Diete Stricte, Fără Efort'],
    'Liposonix de la {$lipoMin} lei pe zonă în loc de {$lipo~}: grăsimea tratată fără ace.'),
  liposonix: bfAd('tratament-liposonix', true, ['Liposonix de la {$lipoMin} Lei', 'Corp: {$corp2/s} Lei/Ședință, -{$corp2_pct}%', 'Burta și Talia, Fără Ace', 'Fără Diete Stricte, Fără Efort'],
    'Liposonix de la {$lipoMin} lei pe zonă în loc de {$lipo~}: grăsimea tratată fără ace.'),
  '40k-slim': bfAd('tratament-cavitatie', false, ['40K Slim: {$40k} Lei, Nu {$40k~}', '40K Slim în {C}', 'Talie Mai Subțire', 'Fără Durere, Fără Recuperare'],
    '40K Slim la {$40k} lei în loc de {$40k~}: ultrasunete pe grăsime, fără durere și fără pauză.'),
  'red-sculpt': bfAd('tratament-radiofrecventa', false, ['Red Sculpt: {$rs} Lei, Nu {$rs~}', 'Red Sculpt în {C}', 'Piele Fermă pe Burtă și Brațe', 'Fermitate Fără Ace'],
    'Red Sculpt la {$rs} lei în loc de {$rs~}: pielea lăsată se strânge, fără ace și fără pauză.'),
  celulita: bfAd('tratament-radiofrecventa', false, ['Red Sculpt: {$rs} Lei, Nu {$rs~}', 'Tratament Celulită {C}', 'Pentru Coaja de Portocală', 'Fără Efort'],
    'Red Sculpt pe celulită la {$rs} lei în loc de {$rs~}: piele mai netedă, fără ace.'),
  ems: bfAd('tratament-ems', false, ['EMS în {C}', 'Până la 20.000 de Contracții', 'Zero Efort, Mușchi Tonifiați'],
    'EMS: până la 20.000 de contracții într-o ședință. Tu stai întinsă, mușchii lucrează.'),
  brand: bfAd('oferte', false, ['Centrul360 {C}', 'Site Oficial Centrul360', 'Prețul Final, Afișat pe Site'], D.variety),
  clinica: bfAd('oferte', false, ['Clinică Estetică în {C}', 'HIFU, Liposonix, Red Sculpt', 'Prețul Final, Afișat pe Site'], D.variety),
};
const PX_IN = { tm: ['hifu-gusa', 'lifting', 'riduri', 'grasime', 'liposonix', '40k-slim', 'red-sculpt', 'celulita', 'ems', 'brand', 'clinica'], ar: ['hifu-gusa', 'lifting', 'riduri', 'grasime', 'liposonix', '40k-slim', 'red-sculpt', 'celulita', 'brand', 'clinica'] };
const pxTexts = (key, k, at) => rsaTexts(PX[key], k, at);
const newTexts = (g, k, at, i) => rsaTexts(g.ads[i || 0], k, at);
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
  responsiveSearchAd: { headlines: t.heads, descriptions: t.descs.map((text) => ({ text })), path1: p1, path2: p2 } } } } });
// a new group: the group, its keywords (phrase, exact), its own negatives, its ads
function newGroupOps(g, k, tmp) {
  const cr = R('campaigns', IDS[k].campaign), ag = R('adGroups', tmp);
  const ops = [{ adGroupOperation: { create: { resourceName: ag, name: g.name, campaign: cr, status: 'ENABLED', type: 'SEARCH_STANDARD' } } }];
  uniq(g.kw.map((w) => fill(w, k))).forEach((w) => ops.push(kwOp(ag, w)));
  uniq((g.exact || []).map((w) => fill(w, k))).forEach((w) => ops.push(kwOp(ag, w, 'EXACT')));
  uniq(g.neg || []).forEach((w) => ops.push({ adGroupCriterionOperation: { create: { adGroup: ag, negative: true, keyword: { text: w, matchType: 'PHRASE' } } } }));
  g.ads.forEach((a) => ops.push(rsa(ag, rsaTexts(a, k), adUrl(a, g, k), g.p1, CITIES[k].slug)));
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
// gads-more-<k>: after the launch (the clinic's group is its own): the campaign's new negatives, the second ad in the groups
// that sell (the discount's, with the countdown, where a price ends with it), the new keywords, the new groups of the job
function moreOps(k) {
  const cr = R('campaigns', IDS[k].campaign), ops = [];
  NEG_MORE.forEach((w) => ops.push(negOp(cr, w)));
  for (const key of PX_IN[k]) {
    const g = GP.GROUPS.find((x) => x.key === key);
    ops.push(rsa(agOf(key, k), pxTexts(key, k), PX[key].url ? url(PX[key].url, k) : url(g.path, k), g.p1, CITIES[k].slug));
  }
  for (const [key, list] of Object.entries(KW_ADD[k])) uniq(list.map((w) => fill(w, k))).forEach((w) => ops.push(kwOp(agOf(key, k), w)));
  let tmp = -1;
  for (const g of groupsIn(k).filter((x) => jobOf(x, k) === 'gads-more-' + k + '-' + DAY)) ops.push(...newGroupOps(g, k, tmp--));
  return ops;
}
// the jobs that make search ads, and the ads of the discount they make (a countdown title): paused an hour before the discount
// ends (a job of its own per job, so one he never approves holds nothing back), by their place in the job
const SEARCH_JOBS = () => ({ ['gads-epil-tm-' + DAY]: epilOps(), ['gads-alt-tm-' + DAY]: altOps(), ['gads-more-tm-' + DAY]: moreOps('tm'), ['gads-more-ar-' + DAY]: moreOps('ar'), [FIX_ADS]: fixAdsOps() });
const isBfAd = (o) => { const c = o.adGroupAdOperation && o.adGroupAdOperation.create; return !!(c && c.ad.responsiveSearchAd && c.ad.responsiveSearchAd.headlines.some((h) => /COUNTDOWN/.test(h.text))); };
function searchAfterOps(job) {
  const ops = SEARCH_JOBS()[job] || [];
  return ops.map((o, i) => (isBfAd(o) ? { adGroupAdOperation: { update: { resourceName: made(job, i), status: 'PAUSED' }, updateMask: 'status' } } : null)).filter(Boolean);
}

// the budgets of the two search campaigns (lei a day) and the click ceiling (Maximize clicks, 5 lei), never a switch
const SEARCH_BUDGET = { tm: 300, ar: 100 }, CPC_MAX = 5;
const bidOps = () => Object.keys(CITIES).flatMap((k) => [
  { campaignBudgetOperation: { update: { resourceName: R('campaignBudgets', IDS[k].budget), amountMicros: String(SEARCH_BUDGET[k] * 1e6) }, updateMask: 'amountMicros' } },
  { campaignOperation: { update: { resourceName: R('campaigns', IDS[k].campaign), targetSpend: { cpcBidCeilingMicros: String(CPC_MAX * 1e6) } }, updateMask: 'targetSpend.cpcBidCeilingMicros' } }]);
// the same budgets again once the launch is made (its own budget step sets 75 / 50): named by the launch's results, so it waits for it
const budgetAfterLaunchOps = () => Object.keys(CITIES).map((k) => ({ campaignBudgetOperation: { update: { resourceName: made(LAUNCH, launchAt(k).budget), amountMicros: String(SEARCH_BUDGET[k] * 1e6) }, updateMask: 'amountMicros' } }));

// ---------------------------------------------------------------- Performance Max
// One message per asset group, its page the one that shows its prices (Google may show any title with any picture, so every line
// stands alone and is true on that page). No countdown here (Google's countdown is for search ads); bf: a line of the discount,
// unlinked from the group an hour before it ends (pmaxAfterOps), and the group keeps Google's minimum without it (check())
const PNEG = ['centrul360', 'centrul 360', 'centru 360', 'curs', 'cursuri', 'aparat', 'aparate', 'angajare', 'job', 'gratuit', 'gratis', 'vand', 'vanzare', 'second hand', 'scoala', 'școală',
  'olx', 'emag'];
const PNEG_EPIL = ['ceara', 'ceară', 'epilator', 'epilatoare', 'ipl', 'philips', 'lumea', 'braun', 'barbati', 'bărbați', 'barbat', 'bărbat', 'masculin', 'fata', 'față'];
const AG = {
  epil: { name: 'Epilare laser', path: 'tratament-epilare', laser: true,
    h: ['Epilare Laser', T.fb, T.med, T.guar, T.thirty, T.ely, 'Full Body 8 Ședințe, -{$ep_pct}%', 'Inghinal și Axile, -{$epia_pct}%', 'Pentru Orice Fototip', 'Test pe Piele la Prima Ședință',
      'Dacă Crește, Continuăm Gratuit', T.book, T.proof, 'Epilare Laser în {C}'],
    lh: ['Full Body la {$ep/8} lei/ședință, cu aparat certificat medical și garanție scrisă', 'Elysion Pro U, aparat certificat medical. Doar 30 de pachete la acest preț',
      'Garanție scrisă: dacă părul crește la loc după protocolul complet, continuăm gratuit', 'Inghinal total și axile: {$epia/8} lei/ședință. {PD}'],
    d: ['Full Body: {$ep/8} lei/ședință. Garanție scrisă.', 'Full Body, 8 ședințe: {$ep} lei în loc de {$ep~}. Aparat certificat medical.', D.laserProof,
      'Doar 30 de pachete la acest preț. Alegi ora online, în 1 minut.'],
    themes: ['epilare laser {c}', 'epilare definitiva {c}', 'epilare laser full body', 'epilare full body pret', 'epilare laser inghinal', 'epilare inghinal si axile', 'epilare axile',
      'pret epilare laser', 'salon epilare {c}', 'epilare definitiva pret', 'lovely skin', 'eva salon', 'epilux', 'laserty', 'noelle beauty', 'nomasvello'],
    // the device first, clean, then the women, then the device in the clinic
    // 5.12, the owner: the client on the bed first (the laser behind her), the treatment on the skin; never the machine alone
    pics: ['gads6-laser-tm-1x1.jpg', 'gads6-laser-tm-191.jpg', 'gads6-laser-1x1.jpg', 'gads6-laser-191.jpg', 'gads6-laser-tm-4x5.jpg', 'gads6-laser-4x5.jpg', 'gads5-epil-ochelari-1x1.jpg', 'gads2-laser-picior-191.jpg', 'gads2-laser-picior-1x1.jpg', 'gads2-epil-axila-191.jpg', 'gads4-axila-1x1.jpg', 'gads5-epil-ochelari-4x5.jpg'], rooms: false },
  corp: { name: 'Corp', path: 'pachet-corp-2', cases: true,
    h: ['Zonă Mai Suplă', 'Corp: {$corp2/s} Lei/Ședință, -{$corp2_pct}%', '6 Ședințe: {$corp2} Lei, Nu {$corp2~}', 'Liposonix și 40K Slim', T.noace, 'Fără Diete Stricte', T.proof, T.cases, T.book,
      'Grăsimea Care Nu Pleacă', 'Liposonix în {C}', T.price, '-50% la Toate Tratamentele'],
    lh: ['Zonă mai suplă în 4 săptămâni: {$corp2/s} lei/ședință, 6 ședințe, -{$corp2_pct}%, fără ace', 'Liposonix și 40K Slim: {$corp2} lei în loc de {$corp2~}. {PD}',
      'Grăsimea care nu pleacă cu dieta, fără ace și fără operație. Rezultate reale pe site'],
    d: ['Corp: {$corp2/s} lei/ședință, fără ace.', '6 ședințe pe zona ta, {$corp2} lei în loc de {$corp2~}. Fără ace, fără operație.', D.proof, 'Prețul final e afișat pe site. Plătești online, în 1 minut.', D.bf],
    themes: ['liposonix {c}', 'slabire localizata {c}', 'grasime abdominala', 'slabire burta fara operatie', 'criolipoliza {c}', 'coolsculpting {c}', 'remodelare corporala {c}', 'cavitatie {c}',
      'liposuctie fara operatie', 'tratament slabire {c}'],
    pics: ['gads8-liposonix-{k}-1x1.jpg', 'gads8-liposonix-{k}-191.jpg', 'gads6-liposonix-1x1.jpg', 'gads6-liposonix-191.jpg', 'gads8-liposonix-{k}-4x5.jpg', 'gads6-liposonix-4x5.jpg', 'gads4-talie-1x1.jpg', 'gads3-corp-talie-191.jpg', 'gads3-corp-silueta-1x1.jpg'], rooms: true,
    bf: ['-50% la Toate Tratamentele', D.bf] },
  gusa: { name: 'Gușă', path: 'tratament-hifu', cases: true,
    h: ['HIFU Gușă', 'HIFU Gușă: {$hg} Lei, Nu {$hg~}', 'Pachet Gușă: {$gusa2/s} Lei/Ședință', 'Bărbie Dublă Fără Operație', 'Frecvent o Singură Ședință', T.noace, T.proof, T.cases, T.book, 'HIFU Gușă în {C}', T.price,
      '-50% la Toate Tratamentele'],
    lh: ['HIFU pe gușă: {$hg} lei în loc de {$hg~}, frecvent o singură ședință, fără ace', 'Bărbia dublă tratată cu HIFU, fără operație. {PD}'],
    d: ['HIFU Gușă: {$hg} lei în loc de {$hg~}, fără ace.', 'Frecvent o singură ședință HIFU, fără ace și fără operație.', D.proof, D.bf],
    themes: ['hifu gusa {c}', 'barbie dubla', 'tratament gusa', 'gusa fara operatie', 'hifu {c}', 'lipoliza barbie', 'hifu pret'],
    pics: ['gads7-hifu-gusa-{k}-1x1.jpg', 'gads7-hifu-gusa-{k}-191.jpg', 'gads7-hifu-gusa-clean-1x1.jpg', 'gads7-hifu-gusa-clean-191.jpg', 'gads7-hifu-gusa-{k}-4x5.jpg', 'gads7-hifu-gusa-clean-4x5.jpg', 'gads4-gusa-1x1.jpg', 'gads3-gusa-profil-1x1.jpg', 'gads3-gusa-femeie-4x5.jpg'], rooms: true,
    bf: ['-50% la Toate Tratamentele', D.bf] },
  // 5.12 audit (the Card de Sărbători failed: people did not understand it): the face in its place, HIFU Full Face with the
  // discount's price (bf, taken off at its end) and the Ten luminos package that stays (its page shows both)
  fata: { name: 'Față', path: 'tratament-hifu-full-face', cases: true,
    h: ['HIFU Full Face', 'Lifting Fără Operație', 'Ten Luminos: {$fata2/s} Lei/Ședință', '6 Ședințe: {$fata2} Lei, Nu {$fata2~}', 'Riduri Fără Injecții', T.noace, 'Fără Timp de Recuperare', T.proof,
      T.cases, T.book, 'HIFU Full Face în {C}', T.price, '-50% la Toate Tratamentele', 'HIFU Full Face: {$ff} Lei, -50%'],
    lh: ['Ten luminos și ferm în 4 săptămâni: {$fata2/s} lei/ședință, 6 ședințe, fără ace', 'Lifting pe toată fața cu HIFU, fără operație și fără ace. {PD}',
      'HIFU Full Face la {$ff} lei în loc de {$ff~}: -50% online, până duminică'],
    d: ['Ten luminos: {$fata2/s} lei/ședință, fără ace.', '6 ședințe: {$fata2} lei în loc de {$fata2~}. HIFU Full Face, Restart și BioLifting.', D.proof, D.bf],
    themes: ['hifu fata {c}', 'hifu full face', 'lifting fara operatie', 'lifting facial {c}', 'lifting non chirurgical', 'tratament riduri {c}', 'riduri fara injectii', 'tratament ten {c}'],
    pics: ['gads7-hifu-fata-{k}-1x1.jpg', 'gads7-hifu-fata-{k}-191.jpg', 'gads7-hifu-fata-clean-1x1.jpg', 'gads7-hifu-fata-clean-191.jpg', 'gads7-hifu-fata-{k}-4x5.jpg', 'gads7-hifu-fata-clean-4x5.jpg', 'gads5-fata2-1x1.jpg', 'gads5-fata2-191.jpg'], rooms: true,
    bf: ['-50% la Toate Tratamentele', 'HIFU Full Face: {$ff} Lei, -50%', 'HIFU Full Face la {$ff} lei în loc de {$ff~}: -50% online, până duminică', D.bf] },
};
const agPics = (A, k) => uniq(A.pics.map((f) => f.split('{k}').join(k)).concat(A.rooms ? ROOMS[k] : [])).slice(0, 20);
const PMAX = {
  ['gads-pmax-epil-tm-' + DAY]: { k: 'tm', name: 'C360 · TM · PMax · Epilare', budget: 500, km: 25, groups: ['epil'], neg: PNEG.concat(PNEG_EPIL), utm: 'c360-tm-pmax-epilare' },
  ['gads-pmax-corp-tm-' + DAY]: { k: 'tm', name: 'C360 · TM · PMax · Corp, Gușă, Față', budget: 400, km: 25, groups: ['corp', 'gusa', 'fata'], neg: PNEG, utm: 'c360-tm-pmax-corp' },
  ['gads-pmax-corp-ar-' + DAY]: { k: 'ar', name: 'C360 · AR · PMax · Corp, Gușă, Față', budget: 200, km: 25, groups: ['corp', 'gusa', 'fata'], neg: PNEG, utm: 'c360-ar-pmax-corp' },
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
    const TT = { HEADLINE: A.h, LONG_HEADLINE: A.lh, DESCRIPTION: A.d };
    Object.values(TT).forEach((list) => list.forEach((s) => text(tx(s, k))));
    ops.push({ assetGroupOperation: { create: { resourceName: ag, campaign: camp, name: A.name, finalUrls: [A.full || url(A.path, k)], status: 'ENABLED' } } });
    for (const [fieldType, list] of Object.entries(TT)) list.forEach((s) => ops.push({ assetGroupAssetOperation: { create: { assetGroup: ag, asset: text(tx(s, k)), fieldType } } }));
    agPics(A, k).forEach((f) => ops.push({ assetGroupAssetOperation: { create: { assetGroup: ag, asset: pic(f), fieldType: kindOf(f) } } }));
    uniq(A.themes.map((s) => fill(s, k))).forEach((s) => ops.push({ assetGroupSignalOperation: { create: { assetGroup: ag, searchTheme: { text: s } } } }));
  }
  return ops;
}
// when the discount ends (BF.end): every text of the discount (bf: a title, a long title or a description) unlinked from every
// asset group of the job that made them. None today (3.12: the groups lead with what stays true after it); kept for a bf line
function pmaxAfterOps(job) {
  const P = PMAX[job], k = P.k, ops = pmaxOps(job), out = [];
  const bfs = new Set(P.groups.flatMap((key) => (AG[key].bf || []).map((s) => tx(s, k))));
  ops.forEach((o, i) => {
    const c = o.assetGroupAssetOperation && o.assetGroupAssetOperation.create;
    if (!c || !/HEADLINE|DESCRIPTION/.test(c.fieldType)) return;
    const a = ops.find((x) => x.assetOperation && x.assetOperation.create.resourceName === c.asset);
    if (a && bfs.has(a.assetOperation.create.textAsset.text)) out.push({ assetGroupAssetOperation: { remove: made(job, i) } });
  });
  return out;
}
// the Card de Sărbători stops selling at card-sarbatori.js DEADLINE: an hour before, its search group, its asset group and its
// Demand Gen ad are paused (each by the job that made it, so one never approved holds nothing back)
function cardEndOps(job) {
  const ops = job === DG_JOB ? dgOps() : PMAX[job] ? pmaxOps(job) : (SEARCH_JOBS()[job] || []);
  const cardGroup = NEW_GROUPS.find((g) => g.card), cardAG = AG.card;
  return ops.map((o, i) => {
    const g = o.adGroupOperation && o.adGroupOperation.create, a = o.assetGroupOperation && o.assetGroupOperation.create, d = o.adGroupAdOperation && o.adGroupAdOperation.create;
    if (g && g.name === cardGroup.name) return { adGroupOperation: { update: { resourceName: made(job, i), status: 'PAUSED' }, updateMask: 'status' } };
    if (a && a.name === cardAG.name) return { assetGroupOperation: { update: { resourceName: made(job, i), status: 'PAUSED' }, updateMask: 'status' } };
    if (d && d.ad.demandGenMultiAssetAd && /card-sarbatori/.test(d.ad.finalUrls[0])) return { adGroupAdOperation: { update: { resourceName: made(job, i), status: 'PAUSED' }, updateMask: 'status' } };
    return null;
  }).filter(Boolean);
}
const CARD_END_JOBS = () => []; // 5.12: no Google ad sells the card any more
const cardEndAt = () => new Date(Date.parse(require('./card-sarbatori').DEADLINE) - 3599e3).toISOString();

// ---------------------------------------------------------------- Demand Gen
// Timișoara and the places around it within about 25 km (Google's locations: a Demand Gen ad group takes locations, not a
// radius; geotargets of 2026-10-06): Timișoara, Dumbrăvița, Ghiroda, Moșnița Nouă, Giroc, Săcălaz, Sânmihaiu Român, Dudeștii Noi,
// Sânandrei, Remetea Mare, Giarmata, Șag, Pișchia, Bucovăț, Orțișoara, Recaș
const DG_GEO = ['1011845', '9249444', '9232233', '9226109', '9240266', '9231973', '9233298', '9239871', '9263608', '9237107', '9228958', '9262105', '9261268', '9246230', '9245709', '9236617'];
const DG_JOB = 'gads-dg-tm-' + DAY, DG_START = 'gads-dg-tm-start-' + DAY;
// three ads, each one offer, its own pictures (the laser in the clinic, the treatment, the card itself); no line of the discount
// (an ad's lines can't be taken off one by one)
// 5.12 audit: the Card de Sărbători out (people did not understand it), the body in its place; the client and the treatment in
// every picture, never the machine alone (the owner, 5.12); the poster with the city's band first
const DG = { k: 'tm', name: 'C360 · TM · Demand Gen · Epilare și Corp', budget: 300, utm: 'c360-tm-dg',
  ads: [
    { name: 'Epilare Full Body', path: 'tratament-epilare', laser: true,
      pics: ['gads6-laser-tm-1x1.jpg', 'gads6-laser-tm-191.jpg', 'gads6-laser-tm-4x5.jpg', 'gads6-laser-1x1.jpg', 'gads6-laser-191.jpg', 'gads6-laser-4x5.jpg', 'gads2-laser-picior-1x1.jpg'],
      h: ['Full Body: {$ep/8} Lei/Ședință', 'Laser Full Body, -{$ep_pct}%. Doar 30 Locuri', 'Gata cu Ras și Ceară. Laser -{$ep_pct}%', 'Picioare Netede Fără Ras, -{$ep_pct}%', '{P}'],
      d: ['Aparat certificat medical: Full Body la {$ep/8} lei/ședință, în pachetul de 8.', D.guar, '{PD} Doar 30 de pachete la acest preț. Alegi ora online.'] },
    { name: 'Epilare inghinal și axile', path: 'tratament-epilare', laser: true,
      pics: ['gads6-laser-tm-1x1.jpg', 'gads6-laser-191.jpg', 'gads6-laser-4x5.jpg', 'gads5-epil-ochelari-1x1.jpg', 'gads2-epil-axila-191.jpg', 'gads4-axila-1x1.jpg', 'gads5-epil-ochelari-4x5.jpg'],
      h: ['Inghinal și Axile: {$epia/8} Lei/Ședință', 'Inghinal și Axile -{$epia_pct}%. Doar 30 Locuri', 'Gata cu Ras și Ceară. Laser -{$epia_pct}%', '{P}'],
      d: ['Aparat certificat medical: inghinal și axile la {$epia/8} lei/ședință, cu garanție scrisă.', D.guar, D.laserProof] },
    { name: 'Corp', path: 'pachet-corp-2', cases: true,
      pics: ['gads8-liposonix-tm-1x1.jpg', 'gads8-liposonix-tm-191.jpg', 'gads8-liposonix-tm-4x5.jpg', 'gads6-liposonix-1x1.jpg', 'gads6-liposonix-191.jpg', 'gads6-liposonix-4x5.jpg', 'gads4-talie-1x1.jpg'],
      h: ['Corp: {$corp2/s} Lei/Ședință, -{$corp2_pct}%', 'Zonă Mai Suplă, Fără Ace', 'Liposonix și 40K Slim', 'Fără Diete Stricte, Fără Efort', '{P}'],
      d: ['Zonă mai suplă în 4 săptămâni: 6 ședințe, {$corp2/s} lei/ședință, fără ace.', '6 ședințe pe zona ta: {$corp2} lei în loc de {$corp2~}. Fără diete stricte.', D.proof] },
  ] };
const dgPics = (a) => a.pics;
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

// ---------------------------------------------------------------- the laser video (Demand Gen and Performance Max)
// 3.12, the owner approved the laser video for Google (the clinic's real Elysion Pro U, a client's legs, 14 s, the red band
// „TIMIȘOARA!” then „Epilare laser · 390 lei/ședință”), in three shapes: 9:16 (Shorts), 1:1 and 16:9 (blurred fill). Google's
// video ads play a YouTube video: each is uploaded UNLISTED to the clinic's channel (/api/ai-media yt-upload, yt-ad-videos.js)
// under its key; {ytv:<key>} becomes its id when the job is served, so the job waits for the upload (and for YouTube to keep
// it unlisted, not private). The job: the three videos as YouTube video assets, a Demand Gen video ad in the Demand Gen ad
// group (the Full Body ad's titles and descriptions, the laser's long title of Performance Max, the logo, to the laser's page),
// and the same three videos in the Performance Max „Epilare laser” asset group. The thumbnails (brand_asset/ads/
// gads-video-*.jpg: the video's frame at 0,5 s) are only for the Transit card.
// the first run (gads-dg-video-tm-) was refused by Google at 09:49 UTC 3.12: a Demand Gen ad needs a name; nothing was made
const DG_VIDEO_JOB = 'gads-dg-video-tm-2-' + DAY;
const PMAX_EPIL = 'gads-pmax-epil-tm-' + DAY;
const VIDEOS = [
  { key: 'laser-tm-916', shape: '9:16', thumb: 'gads-video-laser-tm-916.jpg', slot: 'portrait' },
  { key: 'laser-tm-1x1', shape: '1:1', thumb: 'gads-video-laser-tm-1x1.jpg', slot: 'square' },
  { key: 'laser-tm-169', shape: '16:9', thumb: 'gads-video-laser-tm-169.jpg', slot: 'land' },
];
const ytv = (key) => '{ytv:' + key + '}';
const DG_VIDEO = { name: 'Video epilare laser', path: 'tratament-epilare', laser: true, h: DG.ads[0].h, lh: [AG.epil.lh[0]], d: DG.ads[0].d };
// where the jobs it names made the Demand Gen ad group and the laser's asset group ({made:…}: their n-th result)
const dgGroupAt = () => dgOps().findIndex((o) => o.adGroupOperation && o.adGroupOperation.create);
const epilGroupAt = () => pmaxOps(PMAX_EPIL).findIndex((o) => o.assetGroupOperation && o.assetGroupOperation.create && o.assetGroupOperation.create.name === AG.epil.name);
function dgVideoOps() {
  const k = DG.k, a = DG_VIDEO;
  const ops = VIDEOS.map((v, i) => ({ assetOperation: { create: { resourceName: R('assets', -(i + 1)), name: 'C360 Google · video epilare laser TM ' + v.shape,
    youtubeVideoAsset: { youtubeVideoId: ytv(v.key) } } } }));
  const vids = VIDEOS.map((v, i) => R('assets', -(i + 1)));
  ops.push({ adGroupAdOperation: { create: { adGroup: made(DG_JOB, dgGroupAt()), status: 'ENABLED', ad: { name: 'C360 · TM · Video epilare laser', finalUrls: [url(a.path, k)], demandGenVideoResponsiveAd: {
    headlines: a.h.map((s) => ({ text: tx(s, k) })), longHeadlines: a.lh.map((s) => ({ text: tx(s, k) })), descriptions: a.d.map((s) => ({ text: tx(s, k) })),
    videos: vids.map((asset) => ({ asset })), logoImages: [{ asset: pic(LOGO) }], businessName: { text: BUSINESS } } } } } });
  vids.forEach((asset) => ops.push({ assetGroupAssetOperation: { create: { assetGroup: made(PMAX_EPIL, epilGroupAt()), asset, fieldType: 'YOUTUBE_VIDEO' } } }));
  return ops;
}

// ---------------------------------------------------------------- the Transit cards (what each job does, in his words)
const de = (x) => x + (x % 100 === 0 || x % 100 >= 20 ? ' de ' : ' ');
const count = (ops, f) => ops.filter(f).length;
const isKw = (o) => { const c = o.adGroupCriterionOperation && o.adGroupCriterionOperation.create; return !!(c && c.keyword && !c.negative); };
const isNeg = (o) => { const a = o.adGroupCriterionOperation && o.adGroupCriterionOperation.create, c = o.campaignCriterionOperation && o.campaignCriterionOperation.create; return !!((a && a.negative) || (c && c.negative)); };
const host = (u) => u.replace(/^https:\/\/www\./, '');
function show(job) {
  if (job === FIX_ADS) {
    const n = (k, bf) => fixAds(k).filter((x) => !!x.spec.bf === bf).length;
    return ['Căutări: în fiecare din cele ' + de(Object.keys(FIX_AG.tm).length + Object.keys(FIX_AG.ar).length) + 'grupuri o reclamă nouă de 15 titluri și 4 descrieri (puterea era „Nesatisfăcător” la toate cele ' + de(FIX_OLD.length) + 'reclame): titlul 1 ce caută ea și orașul („Epilare Laser Timișoara”), titlul 2 oferta cu prețul tăiat („Full Body: ' + tx('{$ep} Lei, Nu {$ep~}', 'tm') + '”)',
      'Plus reclama reducerii (' + (n('tm', true) + n('ar', true)) + '): titlul 2 „-50% la Toate Tratamentele”, „Se Termină în” cu numărătoarea sau „Doar Online, Până Duminică”; se oprește singură cu o oră înainte de final',
      'Laserul: 8 ședințe ' + tx('{$ep}', 'tm') + ' lei în loc de ' + tx('{$ep~}', 'tm') + ' (-' + tx('{$ep_pct}', 'tm') + '%), o ședință ' + tx('{$ep1}', 'tm') + ' în loc de ' + tx('{$ep1~}', 'tm') + ', 6 ședințe ' + tx('{$ep6}', 'tm') + ' în loc de ' + tx('{$ep6~}', 'tm'),
      'Cele ' + de(FIX_OLD.length) + 'reclame de acum se opresc în același pas'];
  }
  if (job === 'gads-epil-tm-' + DAY) {
    const o = epilOps();
    return ['Timișoara, căutări: grupul „Epilare laser” spre ' + host(landing(NEW_GROUPS[0], 'tm')) + ', ' + de(count(o, isKw)) + 'cuvinte cheie (frază și exacte), ' + de(count(o, isNeg)) + 'negative (ceară, epilatoare, bărbați, față)',
      'Oferta în primul titlu: Full Body ' + tx('{$ep/8}', 'tm') + ' lei/ședință (' + tx('{$ep}', 'tm') + ' lei 8 ședințe, nu ' + tx('{$ep~}', 'tm') + '), apoi garanția scrisă și „Doar 30 de pachete”; a doua reclamă pornește de la garanție',
      'Fără numărătoare: prețul pachetelor rămâne și după duminică', 'Scoate negativul „epilare” pus pe 1.12 în Timișoara; Aradul rămâne fără epilare'];
  }
  if (job === 'gads-alt-tm-' + DAY) {
    const kws = (g) => g.kw.concat(g.exact || []).map((w) => fill(w, 'tm'));
    return ['Timișoara, căutări: „Concurenți epilare” (' + uniq(kws(NEW_GROUPS[1])).join(', ') + ') spre pagina epilării',
      '„Concurenți clinici” (' + uniq(kws(NEW_GROUPS[2])).join(', ') + ')', 'Numele lor sunt doar cuvinte cheie: nicio reclamă nu numește pe nimeni (regula Google)',
      'De ce noi: prețul pe ședință afișat, garanția scrisă la laser, prețul final pe site, plata online; reclama cu „-50%” și numărătoarea se oprește singură înainte de final'];
  }
  if (/^gads-more-(tm|ar)-/.test(job)) {
    const k = job.split('-')[2], o = moreOps(k), gs = groupsIn(k).filter((g) => jobOf(g, k) === job), bf = PX_IN[k].filter((x) => PX[x].bf);
    return [(k === 'tm' ? 'Timișoara' : 'Arad') + ', căutări: în fiecare grup (' + PX_IN[k].length + ') a doua reclamă: „-50% la Toate Tratamentele”, „Se Termină în” și numărătoarea, prețul grupului pe ședință și dovada (nota, rezultatele, fără ace); oprite singure cu o oră înainte de final',
      ...(gs.length ? ['Grupuri noi: ' + gs.map((g) => '„' + g.name + '” spre ' + host(landing(g, k))).join(', ')] : []),
      de(count(o, isKw)) + 'cuvinte cheie noi (' + Object.values(KW_ADD[k]).flat().map((w) => fill(w, k)).join(', ') + (gs.length ? ' și ale grupurilor noi' : '') + '), negative noi: ' + NEG_MORE.join(', '),
      'Așteaptă lansarea căutărilor (grupul „Clinică estetică” e făcut de ea)'];
  }
  if (PMAX[job]) {
    const P = PMAX[job];
    return [P.name + ': ' + P.budget + ' lei pe zi, Maximizare valoare conversii (cumpărarea plătită, fără țintă), pornește la aprobare',
      (P.k === 'tm' ? 'Timișoara' : 'Arad') + ' ' + P.km + ' km, doar cine e în zonă; fără extinderea adreselor și fără texte scrise de Google; numele nostru exclus (rămâne la căutări)',
      ...P.groups.map((key) => 'Grupul „' + AG[key].name + '” spre ' + host(AG[key].full || url(AG[key].path, P.k)) + ': ' + AG[key].h.length + ' titluri, ' + AG[key].lh.length + ' lungi, ' + AG[key].d.length + ' descrieri, ' + agPics(AG[key], P.k).length + ' poze'),
      'Poze pe alb, doar trei proceduri (epilarea laser, Liposonix, HIFU), clienta pe pat și tratamentul (HIFU cu aparatul nostru, sub bărbie și pe contur); primele cu banda roșie a orașului sus (un test: dacă Google refuză textul pe poză, cad doar acelea); fără înainte/după',
      ...(P.groups.some((key) => AG[key].bf) ? ['„-50% la Toate Tratamentele” (titlu și descriere) scos singur din grupuri cu o oră înainte de final'] : [])];
  }
  if (job === DG_VIDEO_JOB) {
    return ['Video-ul aprobat al epilării laser (14 s, banda roșie „TIMIȘOARA!”, apoi „Epilare laser · ' + tx('{$ep/8}', 'tm') + ' lei/ședință”), în trei formate: 9:16, 1:1 și 16:9',
      'Demand Gen TM: o reclamă video nouă în grupul „Femei · Timișoara 25 km” (YouTube Shorts, Discover, Gmail), cu titlurile și descrierile reclamei Full Body, spre ' + host(url(DG_VIDEO.path, 'tm')),
      'Performance Max „Epilare TM”: aceleași trei video-uri în grupul „' + AG.epil.name + '”',
      'Video-urile sunt pe canalul de YouTube al clinicii, nelistate (nu apar pe canal); bugetele nu se schimbă'];
  }
  if (job === DG_JOB) {
    return [DG.name + ': ' + DG.budget + ' lei pe zi, Maximizare conversii (cumpărarea plătită)', 'YouTube Shorts, Discover și Gmail; Timișoara și localitățile din jur (25 km); femei 18-54',
      'Trei reclame, câte o ofertă: Full Body ' + tx('{$ep/8}', 'tm') + ' lei/ședință, inghinal și axile ' + tx('{$epia/8}', 'tm') + ' lei/ședință, corp ' + tx('{$corp2/s}', 'tm') + ' lei/ședință (6 ședințe)',
      'Poze pe alb: epilarea laser și Liposonix, clienta pe pat, primele cu banda roșie „TIMIȘOARA” sus; se face oprită și pornește singură imediat după, cu publicul de femei'];
  }
  return [];
}
// the pictures a card shows (the files of brand_asset/ads/ the job links)
function picsOf(job) {
  if (PMAX[job]) return uniq(PMAX[job].groups.flatMap((key) => agPics(AG[key], PMAX[job].k)));
  if (job === DG_JOB) return uniq(DG.ads.flatMap(dgPics));
  if (job === DG_VIDEO_JOB) return VIDEOS.map((v) => v.thumb);
  return [];
}

// ---------------------------------------------------------------- the checks (gads-plan.js check() adds them)
// the owner's and Google's rules on every line; ctx: laser (the written guarantee may be named: its page holds it), cases (real
// before/after named: the page or the site holds them), bf (a line of the discount: its countdown, its prices, „-50%”)
function lineRules() {
  const fold = (x) => String(x).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const RULES = [[/!/, '„!”'], [/[–—]/, 'a long dash'], [/cavita[tț]i/i, 'the old name (40K Slim)'], [/radiofrecven[tț][aă] corporal/i, 'the old name (Red Sculpt)'],
    [/definitiv|slăbire garantat|vindec|garantat/i, 'a promise'], [/\b[A-ZĂÂÎȘȚ]{4,}\b/, 'capitals shouting'],
    [/\b\d{1,2}[./]\d{1,2}([./]\d{2,4})?\b|decembrie|sâmb[aă]t|weekend/i, 'a fixed date or the weekend'], [/\{(?!COUNTDOWN\()[^}]*\}/, 'a placeholder not filled'],
    [/(^|\s)(?<!frecvent )o singur[ăa] ședinț/i, '„o singură ședință” without „frecvent”'], [/avantajos|una c[âa]te una/i, 'a package claim'],
    [/\b[34]00\+? (de )?recenzii/i, 'a review count that is not the clinic’s'], [/\b(burta|grăsimea|bărbia|corpul|pielea) ta\b|\bai (burtă|gușă|celulită)/i, 'the second person about a body trait'],
    [/consulta[tț]i[ae]? gratuit|rate\b|în rate|avans|cel mai bun|cea mai bun|cel mai ieftin|cea mai ieftin|nr\.? ?1\b|număr(ul)? 1/i, 'a thing we do not say (free consultation, instalments, a deposit, a superlative)']];
  return (where, s, max, ctx, bad) => {
    const c = ctx || {}, t = shown(s).replace(/\b\d{1,3}(\.\d{3})+\b/g, '0').replace(/\b(HIFU|EMS|RON)\b/g, 'x');
    const len = [...shown(s)].length;
    if (!String(s || '').trim() || len > max) bad.push(where + ' ' + len + '/' + max + ': ' + s);
    RULES.forEach(([re, what]) => { if (re.test(t)) bad.push(where + ' has ' + what + ': ' + s); });
    if (/garan/i.test(s) && !c.laser) bad.push(where + ': the guarantee outside the laser: ' + s);
    if (/rezultat|înainte(\/| și )după/i.test(s) && !c.cases) bad.push(where + ': results named where no case is shown: ' + s);
    if ((/COUNTDOWN|50%|duminic|de 2 ori mai ieftin/i.test(s)) && !c.bf) bad.push(where + ': the discount (countdown or -50%) in a line that is not taken off at its end: ' + s);
    NOT_SAID.forEach((b) => { if (fold(s).includes(fold(b))) bad.push(where + ' names „' + b + '”: ' + s); });
    if (/Primești/i.test(s) && !(/Plătești/i.test(s) && s.search(/Plătești/i) < s.search(/Primești/i))) bad.push(where + ': „Primești” without „Plătești” first: ' + s);
  };
}
function check() {
  const bad = [];
  const copy0 = lineRules(), copy = (where, s, max, ctx) => copy0(where, s, max, ctx, bad);
  const words = (s) => ' ' + String(s).toLowerCase().trim().split(/\s+/).join(' ') + ' ';
  // a price that is not the same after the discount, outside a line of the discount
  const stable = (where, s, k, bfOk) => { if (!bfOk && tx(s, k, NOW()) !== tx(s, k, AFTER())) bad.push(where + ': its price changes when the discount ends: ' + s); };
  // each clinic its own rating: Timișoara never „5,0”, Arad never „4,9”; never „300”
  const rateOk = (where, s, k) => { if ((k === 'tm' && /5,0/.test(s)) || (k === 'ar' && /4,9/.test(s)) || /\b300\+? (de )?recenzii/i.test(s)) bad.push(where + ': another clinic’s rating: ' + s); };
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(cdEnd())) bad.push('countdown end ' + cdEnd());
  if (!/,5\)\}$/.test(CD())) bad.push('countdown ' + CD());
  // a responsive ad: 3-15 titles, 2-4 descriptions, at least one title pinned first (the offer), a countdown exactly in the
  // discount's ads (one title), every pin with a choice of at most 3, every line by the rules
  const ad = (at, spec, t, k, ctx) => {
    if (t.heads.length < 3 || t.heads.length > 15) bad.push(at + ': ' + t.heads.length + ' titles');
    if (t.descs.length < 2 || t.descs.length > 4) bad.push(at + ': ' + t.descs.length + ' descriptions');
    if (!t.heads.some((h) => h.pinnedField === 'HEADLINE_1')) bad.push(at + ': no offer pinned first');
    ['HEADLINE_1', 'HEADLINE_2'].forEach((p) => { if (t.heads.filter((h) => h.pinnedField === p).length > 3) bad.push(at + ': more than 3 titles pinned ' + p); });
    const cds = t.heads.filter((h) => /COUNTDOWN/.test(h.text)).length;
    if (spec.bf ? cds !== 1 : cds) bad.push(at + ': ' + cds + ' countdown titles' + (spec.bf ? ' (the discount’s ad has one)' : ''));
    t.heads.forEach((h) => copy(at + ' title', h.text, LIMITS.h, ctx));
    t.descs.forEach((d) => copy(at + ' description', d, LIMITS.d, ctx));
    t.heads.map((h) => h.text).concat(t.descs).forEach((x) => rateOk(at, x, k));
    (spec.h1 || []).concat(spec.h2 || [], spec.h || [], spec.d).forEach((s) => stable(at, s, k, spec.bf));
    if (uniq([...(spec.h1 || []), ...(spec.h2 || []), ...(spec.h || [])]).length > 15) bad.push(at + ': more than 15 titles written (some would fall off)');
    if (spec.d.length > 4) bad.push(at + ': more than 4 descriptions written');
  };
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
      g.ads.forEach((a, i) => ad(k + ' ' + g.key + ' ad ' + (i + 1), a, rsaTexts(a, k, NOW()), k, a));
      if (!g.ads.some((a) => !a.bf)) bad.push(k + ' ' + g.key + ': no ad that stays after the discount');
      [g.p1, CITIES[k].slug].forEach((p) => { if ([...p].length > LIMITS.path) bad.push(k + ' ' + g.key + ' path ' + p); });
      (g.neg || []).forEach((w) => { if (!/^[a-zăâîșț ]+$/.test(w)) bad.push(g.key + ' negative „' + w + '”'); });
      if (GP.GROUPS.some((x) => x.key === g.key || x.name === g.name)) bad.push(g.key + ': a group that exists');
    }
    for (const key of PX_IN[k]) {
      const at = k + ' ' + key + ' (second ad)';
      ad(at, PX[key], pxTexts(key, k, NOW()), k, PX[key]);
      if (GP.GROUPS.find((x) => x.key === key).cases === false && PX[key].cases) bad.push(at + ': results without cases');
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
  // the discount's search ads: every one paused by its job's after job, nothing else
  for (const [job, ops] of Object.entries(SEARCH_JOBS())) {
    const n = ops.filter(isBfAd).length, a = searchAfterOps(job);
    if (a.length !== n) bad.push(job + ': ' + a.length + ' of ' + n + ' discount ads paused at its end');
    a.forEach((o) => { const i = Number(/:(\d+)\}$/.exec(o.adGroupAdOperation.update.resourceName)[1]); if (!isBfAd(ops[i])) bad.push(job + ': the after job pauses an ad that is not the discount’s (' + i + ')'); });
  }
  // Performance Max: Google's minimum, with and without the discount's lines
  for (const [job, P] of Object.entries(PMAX)) {
    const k = P.k, ops = pmaxOps(job), texts = ops.filter((o) => o.assetOperation && o.assetOperation.create.textAsset).map((o) => o.assetOperation.create.textAsset.text);
    if (uniq(texts).length !== texts.length) bad.push(job + ': a text asset twice in the request');
    copy(job + ' business name', BUSINESS, LIMITS.bn);
    const allBf = new Set(P.groups.flatMap((key) => (AG[key].bf || []).map((s) => tx(s, k))));
    for (const key of P.groups) {
      const A = AG[key], at = job + ' ' + key, isBf = (s) => (A.bf || []).includes(s);
      const H = A.h.map((s) => tx(s, k)), LH = A.lh.map((s) => tx(s, k)), Dd = A.d.map((s) => tx(s, k));
      const ctx = { laser: A.laser, cases: A.cases };
      for (const [after, list] of [[false, [H, LH, Dd]], [true, [A.h, A.lh, A.d].map((l) => l.filter((s) => !isBf(s)).map((s) => tx(s, k)))]]) {
        const [h, lh, d] = list, w = at + (after ? ' (after the discount)' : '');
        if (h.length < 3 || h.length > 15 || uniq(h).length !== h.length) bad.push(w + ': titles ' + h.length);
        if (!h.some((x) => [...x].length <= 15)) bad.push(w + ': no title of 15 characters or less');
        if (lh.length < 1 || lh.length > 5 || d.length < 2 || d.length > 5) bad.push(w + ': long titles ' + lh.length + ', descriptions ' + d.length);
        if (!d.some((x) => [...x].length <= 60)) bad.push(w + ': no description of 60 characters or less');
      }
      if (H.some((h) => LH.includes(h) || Dd.includes(h)) || LH.some((h) => Dd.includes(h))) bad.push(at + ': the same text in two kinds');
      H.concat(LH, Dd).forEach((s) => rateOk(at, s, k));
      H.forEach((s, i) => copy(at + ' title', s, LIMITS.h, Object.assign({ bf: isBf(A.h[i]) }, ctx)));
      LH.forEach((s, i) => copy(at + ' long title', s, LIMITS.lh, Object.assign({ bf: isBf(A.lh[i]) }, ctx)));
      Dd.forEach((s, i) => copy(at + ' description', s, LIMITS.d, Object.assign({ bf: isBf(A.d[i]) }, ctx)));
      A.h.concat(A.lh, A.d).forEach((s) => stable(at, s, k, isBf(s)));
      // a discount's text shared with a line that stays would be unlinked with it
      P.groups.forEach((o) => AG[o].h.concat(AG[o].lh, AG[o].d).filter((s) => !(AG[o].bf || []).includes(s)).forEach((s) => { if (allBf.has(tx(s, k))) bad.push(at + ': a discount line is also a line that stays: ' + s); }));
      const ps = agPics(A, k), kinds = ps.map(kindOf);
      if (!kinds.includes('MARKETING_IMAGE') || !kinds.includes('SQUARE_MARKETING_IMAGE')) bad.push(at + ': a landscape and a square picture at least');
      if (ps.length > 20) bad.push(at + ': more than 20 pictures');
      ps.forEach((f) => { try { pic(f); } catch (e) { bad.push(at + ': ' + e.message); } });
      const themes = uniq(A.themes.map((s) => fill(s, k)));
      if (themes.length > 25) bad.push(at + ': ' + themes.length + ' search themes');
      themes.forEach((s) => { if (!/^[a-z0-9 ]+$/.test(s) || s.length > LIMITS.theme) bad.push(at + ' theme „' + s + '”'); P.neg.forEach((n) => { if (words(s).includes(words(n))) bad.push(at + ' theme „' + s + '” blocked by „' + n + '”'); }); });
    }
    if (!P.neg.includes('centrul360')) bad.push(job + ': our name not excluded');
    const n = pmaxAfterOps(job).length, bfs = P.groups.reduce((s, key) => s + (AG[key].bf || []).length, 0);
    if (n < bfs) bad.push(job + ': the discount lines taken off at its end: ' + n + ' of ' + bfs);
  }
  // Demand Gen: no line of the discount (its lines can't be taken off one by one)
  DG.ads.forEach((a) => {
    const at = DG_JOB + ' ' + a.name, ps = dgPics(a).map(kindOf);
    if (a.h.length < 1 || a.h.length > 5 || a.d.length < 1 || a.d.length > 5) bad.push(at + ': titles ' + a.h.length + ', descriptions ' + a.d.length);
    a.h.concat(a.d).forEach((s) => rateOk(at, tx(s, DG.k), DG.k));
    a.h.forEach((s) => copy(at + ' title', tx(s, DG.k), 40, a)); a.d.forEach((s) => copy(at + ' description', tx(s, DG.k), LIMITS.d, a));
    a.h.concat(a.d).forEach((s) => stable(at, s, DG.k));
    if (!ps.includes('MARKETING_IMAGE') && !ps.includes('SQUARE_MARKETING_IMAGE')) bad.push(at + ': no picture');
    if (ps.length > 20) bad.push(at + ': more than 20 pictures');
    dgPics(a).forEach((f) => { try { pic(f); } catch (e) { bad.push(at + ': ' + e.message); } });
  });
  if (uniq(DG_GEO).length !== DG_GEO.length) bad.push('dg: a place twice');
  // the laser video: Google's counts (titles 1-5 of 40, long titles 1 of 90, descriptions 1-5 of 90, videos 1-5), the lines by
  // the rules, it names the Demand Gen ad group and the laser's asset group where their jobs make them, its videos by key
  {
    const a = DG_VIDEO, at = DG_VIDEO_JOB, ops = dgVideoOps(), k = DG.k;
    if (a.h.length < 1 || a.h.length > 5 || a.lh.length !== 1 || a.d.length < 1 || a.d.length > 5) bad.push(at + ': titles ' + a.h.length + ', long titles ' + a.lh.length + ', descriptions ' + a.d.length);
    a.h.forEach((s) => copy(at + ' title', tx(s, k), 40, a)); a.lh.forEach((s) => copy(at + ' long title', tx(s, k), LIMITS.lh, a)); a.d.forEach((s) => copy(at + ' description', tx(s, k), LIMITS.d, a));
    a.h.concat(a.lh, a.d).forEach((s) => { rateOk(at, tx(s, k), k); stable(at, s, k); });
    const g = dgOps()[dgGroupAt()], e = pmaxOps(PMAX_EPIL)[epilGroupAt()];
    if (dgGroupAt() < 0 || !g.adGroupOperation.create.demandGenAdGroupSettings) bad.push(at + ': no Demand Gen ad group in ' + DG_JOB);
    if (epilGroupAt() < 0 || !e.assetGroupOperation.create.campaign) bad.push(at + ': no „' + AG.epil.name + '” asset group in ' + PMAX_EPIL);
    const ad = ops.map((o) => o.adGroupAdOperation && o.adGroupAdOperation.create).find(Boolean), v = ad && ad.ad.demandGenVideoResponsiveAd;
    if (!v || v.videos.length !== VIDEOS.length || VIDEOS.length > 5) bad.push(at + ': the ad plays ' + (v ? v.videos.length : 0) + ' videos');
    if (!ad || ad.adGroup !== made(DG_JOB, dgGroupAt()) || !/\/tratament-epilare\?oras=timisoara$/.test(ad.ad.finalUrls[0])) bad.push(at + ': the ad not in the Demand Gen group or not to the laser page');
    if (ops.filter((o) => o.assetGroupAssetOperation && o.assetGroupAssetOperation.create.fieldType === 'YOUTUBE_VIDEO' && o.assetGroupAssetOperation.create.assetGroup === made(PMAX_EPIL, epilGroupAt())).length !== VIDEOS.length) bad.push(at + ': the videos not all in the laser asset group');
    const YA = require('./yt-ad-videos');
    if (uniq(VIDEOS.map((x) => x.key)).length !== VIDEOS.length || !VIDEOS.every((x) => YA.KEY_RE.test(x.key))) bad.push(at + ': a video key twice or not a key');
    if (YA.keysIn(JSON.stringify(ops)).length !== VIDEOS.length) bad.push(at + ': its videos are not named by {ytv:<key>}');
    try {
      const fs = require('fs'), path = require('path');
      VIDEOS.forEach((x) => { if (!fs.existsSync(path.join(__dirname, '../../brand_asset/ads', x.thumb))) bad.push('thumbnail missing: brand_asset/ads/' + x.thumb); });
    } catch (e2) { /* no files where the Worker runs */ }
  }
  // the fix of 3.12 evening (the ads, the calls, the buttons, the laser keywords, the pictures)
  fixCheck(bad, copy, ad);
  // the card's end: each job that sells it pauses it
  CARD_END_JOBS().forEach((job) => { if (cardEndOps(job).length !== 1) bad.push(job + ': the card’s end pauses ' + cardEndOps(job).length + ' things (1)'); });
  // 5.12, the owner: no Google ad leads to the Card de Sărbători
  for (const [job, ops] of Object.entries(Object.assign(SEARCH_JOBS(), Object.fromEntries(Object.keys(PMAX).map((j) => [j, pmaxOps(j)])), { [DG_JOB]: dgOps(), [DG_VIDEO_JOB]: dgVideoOps() }))) {
    if (/card-sarbatori/.test(JSON.stringify(ops))) bad.push(job + ': a final URL or a text of the Card de Sărbători');
  }
  // the pictures: every file named exists, once in a job
  const all = Object.values(IMG).flat();
  if (uniq(all).length !== all.length) bad.push('a picture in two jobs');
  try {
    const fs = require('fs'), path = require('path');
    all.forEach((f) => { if (!fs.existsSync(path.join(__dirname, '../../brand_asset/ads', f))) bad.push('picture missing: brand_asset/ads/' + f); });
  } catch (e) { /* no files where the Worker runs */ }
  return bad;
}


// 3.12 ~17:00 UTC, why Google barely spends: every campaign is in learning since this morning; Performance Max has „slabă”
// (POOR) ad strength in all 7 asset groups (few long titles, no video except the laser) and Google hardly enters auctions with
// it; the Timișoara search loses 30% of its impressions to rank under the 5 lei a click ceiling. The fix: the asset groups get
// their 5 long titles and 5 descriptions (true without the discount), and the Timișoara search may pay up to 9 lei a click
const AGS = { epilTm: '6780657583', corpTm: '6780674050', fataTm: '6780674053', gusaTm: '6780692900', corpAr: '6780674059', gusaAr: '6780674062', fataAr: '6780674065' };
const MORE = {
  epil: { LONG_HEADLINE: ['Epilare laser Full Body în Timișoara, 8 ședințe, cu aparat certificat medical'],
    DESCRIPTION: ['Aparat certificat medical. Îți alegi ora online și plătești pe site.'] },
  corp: { LONG_HEADLINE: ['Grăsime localizată redusă fără ace și fără operație, la Centrul360', 'Rezultate reale, fotografiate în clinică: Liposonix, 40K Slim și Red Sculpt'] },
  gusa: { LONG_HEADLINE: ['Scapă de bărbia dublă fără operație: HIFU pe gușă la Centrul360', 'HIFU gușă: 10-15 minute, fără ace și fără pauză după ședință', 'Gușă redusă cu ultrasunete focalizate. Îți alegi ora online'],
    DESCRIPTION: ['Fără ace și fără operație. Îți alegi ora online și plătești pe site.'] },
  fata: { LONG_HEADLINE: ['HIFU Full Face: lifting fără operație și fără ace, la Centrul360', 'Piele mai fermă pe toată fața, cu ultrasunete focalizate. Îți alegi ora online'],
    DESCRIPTION: ['Fără ace și fără operație. Îți alegi ora online și plătești pe site.'] },
};
const STRENGTH_CPC_TM = 9;
function strengthOps() {
  const ops = [], texts = new Map();
  let tmp = -1;
  const text = (t) => { if (!texts.has(t)) { const a = R('assets', tmp--); texts.set(t, a); ops.push({ assetOperation: { create: { resourceName: a, textAsset: { text: t } } } }); } return texts.get(t); };
  const links = [];
  for (const [key, ag] of Object.entries(AGS)) {
    const M = MORE[key.replace(/(Tm|Ar)$/, '')];
    for (const [fieldType, list] of Object.entries(M || {})) list.forEach((s) => links.push({ assetGroupAssetOperation: { create: { assetGroup: R('assetGroups', ag), asset: text(s), fieldType } } }));
  }
  ops.push(...links);
  ops.push({ campaignOperation: { update: { resourceName: R('campaigns', IDS.tm.campaign), targetSpend: { cpcBidCeilingMicros: String(STRENGTH_CPC_TM * 1e6) } }, updateMask: 'targetSpend.cpcBidCeilingMicros' } });
  return ops;
}

// ---------------------------------------------------------------- 3.12 evening, the fix (George, in Google Ads: the Arad HIFU gușă
// ad shows „-50% la Toate Tratamentele - Se Termină în {COUNTDOWN(2026…” with strength „Nesatisfăcător”, „Apelează-ne” dials a
// number he no longer has, the laser ad says no discount, few buttons). What the account held (GAQL, 3.12 17:49 UTC):
//  - the countdown is right: Google's syntax is {COUNTDOWN(yyyy-MM-dd HH:mm:ss,daysBefore)} (developers.google.com „Customize
//    responsive search ads”, support.google.com/google-ads/answer/6193743), ours {COUNTDOWN(2026-12-06 23:59:59,5)}, Sunday 6.12,
//    every ad APPROVED. Google Ads lists a customizer as it is written; the searcher sees the time left („3 zile”)
//  - all 50 search ads POOR („Nesatisfăcător”): a title pinned alone (the countdown alone on title 2, the rating alone on title 2),
//    7-14 titles, 3-4 descriptions, few of the searched words in the titles. Now (FIX_ADS): in each of the 25 groups an ad of 15
//    titles and 4 descriptions that stays, only title 1 pinned, with 3 choices of the group's offer, the searched words in the
//    titles; in each group that had one, the discount's ad, title 1 pinned with 3 choices (-50%, the countdown, „Doar Online, Până
//    Duminică”), paused an hour before the end (searchAfterOps). The 50 ads of before paused in the same job
//  - the call: a single call asset, on the account, 0750 263 054 (an old number); none made by Google. Now (FIX_CALL): Timișoara's
//    number on the account and on the Timișoara search and Performance Max campaigns, Arad's on the two Arad ones (a campaign's own
//    wins over the account's; with ours on every level Google adds no call asset of its own)
//  - the promotion „până la 50%” (gads-promo-2026-12-02, made before the end moved) ends 4.12: gads-promo-2026-12-04 (ads-once.js)
//    links it again until 6.12 on Friday night, nothing to add here
//  - Performance Max had no sitelink, callout or call; the search no HIFU Full Face, Red Sculpt or 40K Slim sitelink (FIX_LINKS);
//    the treatments as a structured snippet („Servicii”, Google's Romanian header) on all five (FIX_SNIP, apart: a refused header
//    holds nothing else back)
const FIX_DAY = '2026-12-03';
const FIX_ADS = 'gads-ads-fix-' + FIX_DAY, FIX_CALL = 'gads-call-' + FIX_DAY, FIX_LINKS = 'gads-links-' + FIX_DAY, FIX_SNIP = 'gads-snippets-' + FIX_DAY;
// the search ad groups (GAQL 3.12) and the ads enabled in them then (adGroupId~adId), all POOR
const FIX_AG = {
  tm: { epilare: '203200495192', 'alt-epilare': '205485467431', 'alt-clinici': '205313817569', faciale: '202277231749', 'hifu-gusa': '208282481171', lifting: '209365137824',
    riduri: '209365138744', grasime: '209365076104', liposonix: '209365076824', '40k-slim': '209365078504', 'red-sculpt': '209365143824', celulita: '209365077104',
    ems: '209365145664', brand: '203266710395', clinica: '208303491571' },
  ar: { 'hifu-gusa': '209365160384', lifting: '203303476780', riduri: '201289744294', grasime: '209365162504', liposonix: '209365163424', '40k-slim': '209365166104',
    'red-sculpt': '209365165424', celulita: '209365164464', brand: '203303477660', clinica: '202250720123' },
};
const FIX_OLD = ['203200495192~833490222429', '203200495192~833490222432', '209365077104~833490223908', '209365077104~833549241772', '202277231749~833493553668',
  '202277231749~833493553671', '209365160384~833494140210', '209365160384~833545235962', '203303476780~833494140213', '203303476780~833545235968', '201289744294~833494140216',
  '201289744294~833545188649', '209365162504~833494140219', '209365162504~833625293477', '209365163424~833494140222', '209365163424~833625293480', '209365166104~833494140225',
  '209365166104~833625293645', '209365165424~833494140228', '209365165424~833625293642', '209365164464~833494140231', '209365164464~833625293507', '203303477660~833494140234',
  '203303477660~833625293648', '202250720123~833494140237', '202250720123~833625294644', '205485467431~833545235887', '205485467431~833625258683', '209365138744~833545235935',
  '209365138744~833549241757', '208282481171~833545250131', '208282481171~833549241751', '209365137824~833545250143', '209365137824~833549241754', '209365076104~833549241760',
  '209365076104~833625291101', '209365076824~833549241763', '209365076824~833625291104', '209365078504~833549241766', '209365078504~833625292790', '209365143824~833549241769',
  '209365143824~833625292787', '209365145664~833549241775', '209365145664~833625293189', '203266710395~833549241778', '203266710395~833625293192', '208303491571~833549241781',
  '208303491571~833625293204', '205313817569~833625276218', '205313817569~833625276221'];
// title 1, pinned: three choices of the group's offer (prices of the page it lands on, the same after the discount)
const FACE3 = ['Ten Luminos: {$fata2/s} Lei/Ședință', '6 Ședințe, -{$fata2_pct}%: {$fata2} Lei', 'Pachet Față: {$fata2} Lei, Nu {$fata2~}'];
const CORP2 = ['Corp: {$corp2/s} Lei/Ședință, -{$corp2_pct}%', '6 Ședințe, -{$corp2_pct}%: {$corp2} Lei', 'Pachet Corp: {$corp2} Lei, Nu {$corp2~}'];
const CORP1 = ['Primul Pas: {$corp1/s} Lei/Ședință', '3 Ședințe, -{$corp1_pct}%: {$corp1} Lei', 'Pachet Corp: {$corp1} Lei, Nu {$corp1~}'];
const HG3 = ['HIFU Gușă: {$hg} Lei, Nu {$hg~}', 'HIFU Gușă, -{$hg_pct}%: {$hg} Lei', 'Pachet Gușă: {$gusa2/s} Lei/Ședință'];
// the laser (George, 3.12: the ad must say the reduction): 8 sessions, one session, 6 sessions, each with its crossed price
const EPIL_LINES = ['Full Body: {$ep} Lei, Nu {$ep~}', 'O Ședință: {$ep1} Lei, Nu {$ep1~}', '6 Ședințe: {$ep6} Lei, Nu {$ep6~}'];
const EPIL_D = ['Full Body, 8 ședințe: {$ep} lei în loc de {$ep~} (-{$ep_pct}%), {$ep/8} lei/ședință.',
  'O ședință Full Body: {$ep1} lei în loc de {$ep1~}. 6 ședințe: {$ep6} lei în loc de {$ep6~}.'];
const FIX_H1 = {
  'hifu-gusa': HG3, lifting: FACE3, riduri: FACE3, faciale: FACE3, grasime: CORP2, liposonix: CORP2, '40k-slim': CORP2, celulita: CORP1, 'red-sculpt': CORP1,
  ems: ['EMS, Zero Efort', 'Până la 20.000 de Contracții', 'Zero Efort, Mușchi Tonifiați'], brand: ['Prețul Final, Afișat pe Site', 'Programare Online în 1 Minut', 'Ofertele Centrul360'],
  clinica: ['HIFU, Liposonix, Red Sculpt', 'Pachet Gușă: {$gusa2/s} Lei/Ședință', 'HIFU Gușă: {$hg} Lei, Nu {$hg~}'],
  epilare: ['Full Body: {$ep} Lei, Nu {$ep~}', 'Full Body 8 Ședințe, -{$ep_pct}%', T.fb], 'alt-epilare': ['Compară: {$ep/8} Lei/Ședință', 'Full Body: {$ep} Lei, Nu {$ep~}', T.fb],
  'alt-clinici': ['HIFU Gușă: {$hg} Lei, Nu {$hg~}', 'HIFU Gușă, -{$hg_pct}%: {$hg} Lei', 'Compară Înainte să Alegi'],
};
// the searched words in the titles (first in the pool, so they are never cut)
const FIX_ADD = {
  'hifu-gusa': ['Tratament Gușă {C}', 'HIFU pe Gușă, Fără Bisturiu'], lifting: ['Lifting Facial în {C}', 'HIFU Facial Fără Operație'],
  riduri: ['Tratament Riduri Fără Ace', 'Tratament Antirid {C}'], grasime: ['Grăsime Abdominală?', 'Slăbire Burtă Fără Operație'],
  liposonix: ['Liposonix, Fără Operație', 'Liposonix Preț {C}'], '40k-slim': ['40K Slim Preț {C}', 'Ultrasunete pe Burtă'],
  'red-sculpt': ['Piele Lăsată pe Abdomen?', 'Piele Lăsată pe Brațe'], celulita: ['Celulită pe Coapse și Fese', 'Anticelulitic Fără Ace'],
  ems: ['Electrostimulare {C}', 'Tonifiere Abdomen și Fese', 'Electrostimulare Musculară'], brand: ['Centrul 360 {C}', 'Prețurile Centrul360', 'Programare Centrul360', 'Clinica Centrul360', 'Centrul360, Clinică Estetică'],
  clinica: ['Centru Estetic {C}', 'Tratamente Estetice {C}', 'Medicină Estetică {C}'],
  epilare: ['Epilare Laser {C}', 'Epilare Full Body {C}'],
  'alt-epilare': ['Epilare Laser în {C}', 'O Ședință: {$ep1} Lei, Nu {$ep1~}', '6 Ședințe: {$ep6} Lei, Nu {$ep6~}'],
  'alt-clinici': ['HIFU Gușă în {C}', 'Bărbie Dublă Fără Operație', 'Tratamente Estetice {C}', 'Ultrasunete Focalizate HIFU', 'Medicină Estetică {C}'],
  faciale: ['Curățare Facială {C}', 'Tratament Ten {C}', 'Tratament Facial în {C}', 'Ten Tern? Ten Luminos', 'HIFU Full Face și Restart'],
};
const FIX_PROOF = (cases) => [T.proof].concat(cases ? [T.cases] : [], [T.noace, T.book, T.price, T.online]);
const FIX_D_PRICE = 'Fără ace, fără operație. Prețul final e pe site; alegi ziua și ora în 1 minut.';
const DISCOUNT_H1 = [T.all, T.cd, 'Doar Online, Până Duminică'];
// title 1 as the competitors' rich ads (George, 3.12: „Epilare Laser Timișoara | Full Body 390 Lei/Ședință”): what she searched and
// the city, three choices; title 2 the offer (FIX_H1, above) or, in the discount's ad, the discount (DISCOUNT_H1)
const FIX_KWH = {
  'hifu-gusa': ['HIFU Gușă {C}', 'Tratament Gușă {C}', 'Bărbie Dublă {C}'], lifting: ['HIFU Full Face {C}', 'Lifting Facial {C}', 'Lifting cu HIFU {C}'],
  riduri: ['Tratament Riduri {C}', 'Tratament Antirid {C}', 'Riduri Fără Injecții {C}'], grasime: ['Slăbire Localizată {C}', 'Grăsime Abdominală {C}', 'Slăbire Burtă {C}'],
  liposonix: ['Liposonix {C}', 'Liposonix Preț {C}', 'Liposonix Burtă {C}'], '40k-slim': ['40K Slim {C}', '40K Slim Preț {C}', 'Ultrasunete Burtă {C}'],
  'red-sculpt': ['Red Sculpt {C}', 'Piele Lăsată {C}', 'Fermitate Corp {C}'], celulita: ['Tratament Celulită {C}', 'Celulită Coapse {C}', 'Anticelulitic {C}'],
  ems: ['EMS {C}', 'Electrostimulare {C}', 'Tonifiere {C}'], brand: ['Centrul360 {C}', 'Centrul 360 {C}', 'Site Oficial Centrul360'],
  clinica: ['Clinică Estetică {C}', 'Centru Estetic {C}', 'Medicină Estetică {C}'], epilare: ['Epilare Laser {C}', 'Epilare Full Body {C}', 'Laser Elysion Pro U {C}'],
  'alt-epilare': ['Epilare Laser {C}', 'Epilare Full Body {C}', 'Laser Elysion Pro U {C}'], 'alt-clinici': ['Clinică Estetică {C}', 'HIFU Gușă {C}', 'Tratament Gușă {C}'],
  faciale: ['Tratament Facial {C}', 'Curățare Facială {C}', 'Tratament Ten {C}'],
};
// one ad: h1 (3, pinned) and the pool, cut to 15 titles as Google would show them (filled, no two the same)
function fixSpec(base, h1, h2, pool, d, k) {
  const seen = new Set(h1.concat(h2).map((s) => tx(s, k))), h = [];
  uniq(pool).forEach((s) => { const t = tx(s, k); if (!seen.has(t) && h.length < 15 - h1.length - h2.length) { seen.add(t); h.push(s); } });
  return Object.assign({}, base, { h1, h2, h, d: uniq(d).filter((x) => !!x).slice(0, 4) });
}
// the ads of a city: { key, ag, url, p1, spec } (spec: rsaTexts's shape; bf: the discount's)
function fixAds(k) {
  const out = [];
  for (const key of Object.keys(FIX_AG[k])) {
    const g = GP.GROUPS.find((x) => x.key === key), n = NEW_GROUPS.find((x) => x.key === key);
    const add = FIX_ADD[key] || [];
    let stay, page, p1, bfUrl, bfPool, bfD, ctx;
    if (g) {
      ctx = { cases: g.cases !== false };
      page = (g.o && g.o.url) || g.path; p1 = g.p1;
      const pool = add.concat(g.h, g.o ? g.o.h1 : [], FIX_PROOF(ctx.cases));
      stay = fixSpec(ctx, FIX_KWH[key], FIX_H1[key], pool, [g.o && g.o.d, g.d[0], ctx.cases ? D.proof : D.rate, FIX_D_PRICE, g.d[1]], k);
      if (PX_IN[k].includes(key) && PX[key].bf) { bfUrl = PX[key].url || g.path; bfPool = PX[key].h.concat(pool); bfD = PX[key].d; }
    } else {
      const a0 = n.ads.find((a) => !a.bf), b = n.ads.find((a) => a.bf);
      ctx = { cases: !!a0.cases, laser: !!a0.laser };
      page = a0.url || n.path; p1 = n.p1;
      const laser = key === 'epilare' || key === 'alt-epilare';
      const pool = add.concat(laser ? EPIL_LINES : [], a0.h1 || [], a0.h2 || [], a0.h || [], laser ? [] : FIX_PROOF(ctx.cases));
      const d = key === 'epilare' ? EPIL_D.concat([D.guar30, D.laserProof]) : key === 'alt-epilare' ? [a0.d[0], EPIL_D[1], D.guar, D.laserProof] : a0.d.concat([D.price, ctx.cases ? D.proof : D.rate]);
      stay = fixSpec(ctx, FIX_KWH[key], FIX_H1[key], pool, d, k);
      if (b) { bfUrl = b.url || n.path; bfPool = (b.h || []).concat(pool); bfD = b.d; }
    }
    out.push({ key, ag: FIX_AG[k][key], url: page, p1, spec: stay });
    if (bfUrl) out.push({ key, ag: FIX_AG[k][key], url: bfUrl, p1, spec: fixSpec(Object.assign({ bf: true }, ctx), FIX_KWH[key], DISCOUNT_H1, bfPool.concat(FIX_H1[key]), bfD.concat([ctx.cases ? D.proof : D.rate, D.price]), k) });
  }
  return out;
}
const fixAdsOps = () => Object.keys(CITIES).flatMap((k) => fixAds(k).map((a) => rsa(R('adGroups', a.ag), rsaTexts(a.spec, k), url(a.url, k), a.p1, CITIES[k].slug)))
  .concat(FIX_OLD.map((id) => ({ adGroupAdOperation: { update: { resourceName: R('adGroupAds', id), status: 'PAUSED' }, updateMask: 'status' } })));

// the calls: the clinics' numbers (as on the site), the old account-level one off
const PHONE = { tm: '0750 452 002', ar: '0750 277 394' };
const OLD_CALL = '445080465661'; // 0750 263 054, the account's call asset (GAQL 3.12), source ADVERTISER
const CAMPS = { tm: [IDS.tm.campaign, '24589047554', '24589165865'], ar: [IDS.ar.campaign, '24595363828'] }; // search, Performance Max (Demand Gen: the account's)
function callOps() {
  const ops = [{ customerAssetOperation: { remove: R('customerAssets', OLD_CALL + '~CALL') } }];
  let tmp = -1;
  for (const k of Object.keys(CITIES)) {
    const a = R('assets', tmp--);
    ops.push({ assetOperation: { create: { resourceName: a, callAsset: { countryCode: 'RO', phoneNumber: PHONE[k] } } } });
    if (k === 'tm') ops.push({ customerAssetOperation: { create: { asset: a, fieldType: 'CALL' } } });
    CAMPS[k].forEach((c) => ops.push({ campaignAssetOperation: { create: { campaign: R('campaigns', c), asset: a, fieldType: 'CALL' } } }));
  }
  return ops;
}
// the buttons: sitelinks and callouts on Performance Max, the treatments missing from the search sitelinks; every link a page of the
// site that answers 200 (checked 3.12), with the clinic (?oras=)
const SL = {
  offers: { t: 'Toate Ofertele', d1: 'Tratamente și prețuri', d2: 'Prețul final, afișat pe site', path: 'oferte' },
  book: { t: 'Programează-te Online', d1: 'Alegi ziua și ora în 1 minut', d2: 'Plătești online, cu cardul', path: 'programare' },
  cases: { t: 'Rezultate Reale', d1: 'Înainte și după, din clinică', d2: '{PR}', full: SITE + '/#rezultate' },
  clinic: { t: 'Clinica din {C}', d1: '{A}', d2: 'Nota {R} pe Google', path: '{c}' },
  laser: { t: 'Epilare Laser Full Body', d1: '8 ședințe: {$ep} lei, nu {$ep~}', d2: 'O ședință: {$ep1} lei, nu {$ep1~}', path: 'tratament-epilare' },
  gusa: { t: 'HIFU Gușă', d1: 'Frecvent o ședință, fără ace', d2: 'Contur definit al bărbiei', path: 'tratament-hifu' },
  face: { t: 'HIFU Full Face', d1: 'Lifting fără operație', d2: 'Piele mai fermă, fără ace', path: 'tratament-hifu-full-face' },
  lipo: { t: 'Liposonix', d1: 'Ultrasunete pe grăsime', d2: 'Burtă și talie, fără ace', path: 'tratament-liposonix' },
  rs: { t: 'Red Sculpt', d1: 'Piele lăsată și celulită', d2: 'Burtă, brațe și coapse', path: 'tratament-radiofrecventa' },
  k40: { t: '40K Slim', d1: 'Ultrasunete pe grăsime', d2: 'Fără durere, fără pauză', path: 'tratament-cavitatie' },
};
const CO = ['Fără Ace', 'Fără Operație', 'Rezervare Online', 'Plată Online cu Cardul', '{PN}', 'Nota {R} pe Google'];
// the address, until the Business Profile is linked (Google shows the location asset only from it)
const ADDR = '{A}, {C}';
const LINKS = [
  { k: 'tm', c: IDS.tm.campaign, sl: ['face', 'rs', 'k40'], co: [ADDR] },
  { k: 'ar', c: IDS.ar.campaign, sl: ['face', 'rs', 'k40'], co: [ADDR] },
  { k: 'tm', c: '24589047554', sl: ['laser', 'offers', 'book', 'cases', 'clinic'], co: CO.concat(['Aparat Certificat Medical', 'Garanție Scrisă la Laser', ADDR]), laser: true },
  { k: 'tm', c: '24589165865', sl: ['gusa', 'face', 'lipo', 'rs', 'k40', 'offers', 'book', 'cases'], co: CO.concat(['Rezultate Reale', ADDR]) },
  { k: 'ar', c: '24595363828', sl: ['gusa', 'face', 'lipo', 'rs', 'k40', 'offers', 'book', 'cases'], co: CO.concat(['Rezultate Reale', ADDR]) },
];
const slUrl = (s, k) => s.full || url(s.path, k);
function linksOps() {
  const ops = [];
  let tmp = -1;
  for (const L of LINKS) {
    for (const key of L.sl) {
      const s = SL[key], a = R('assets', tmp--);
      ops.push({ assetOperation: { create: { resourceName: a, finalUrls: [slUrl(s, L.k)], sitelinkAsset: { linkText: tx(s.t, L.k), description1: tx(s.d1, L.k), description2: tx(s.d2, L.k) } } } });
      ops.push({ campaignAssetOperation: { create: { campaign: R('campaigns', L.c), asset: a, fieldType: 'SITELINK' } } });
    }
    for (const t of L.co) {
      const a = R('assets', tmp--);
      ops.push({ assetOperation: { create: { resourceName: a, calloutAsset: { calloutText: tx(t, L.k) } } } });
      ops.push({ campaignAssetOperation: { create: { campaign: R('campaigns', L.c), asset: a, fieldType: 'CALLOUT' } } });
    }
  }
  return ops;
}
const SNIP = { tm: ['HIFU', 'Liposonix', 'Red Sculpt', '40K Slim', 'Epilare Laser', 'BioLifting', 'EMS'], ar: ['HIFU', 'Liposonix', 'Red Sculpt', '40K Slim', 'BioLifting'] };
function snippetOps() {
  const ops = [];
  let tmp = -1;
  for (const L of LINKS) {
    const a = R('assets', tmp--), values = L.laser ? ['Epilare Laser Full Body', 'Inghinal și Axile', 'Picioare', 'Brațe', 'Spate'] : SNIP[L.k];
    ops.push({ assetOperation: { create: { resourceName: a, structuredSnippetAsset: { header: 'Servicii', values } } } });
    ops.push({ campaignAssetOperation: { create: { campaign: R('campaigns', L.c), asset: a, fieldType: 'STRUCTURED_SNIPPET' } } });
  }
  return ops;
}
// the laser searches (George searched „epilare laser timișoara” and saw only a competitor): the same words exact, and phrases
// the group missed (phrase „epilare laser {c}” and „epilare definitiva {c}” were there; the TM ceiling went to 9 lei at 17:49)
const FIX_KW = 'gads-kw-laser-' + FIX_DAY;
const LASER_KW = { exact: ['epilare laser {c}', 'epilare definitiva {c}', 'epilare laser full body', 'epilare definitiva laser {c}', 'epilare laser definitiva {c}'],
  phrase: ['epilare {c}', 'epilare laser definitiva', 'laser epilare {c}', 'epilare laser pret {c}'] };
const kwLaserOps = () => [].concat(LASER_KW.exact.map((w) => kwOp(R('adGroups', FIX_AG.tm.epilare), fill(w, 'tm'), 'EXACT')), LASER_KW.phrase.map((w) => kwOp(R('adGroups', FIX_AG.tm.epilare), fill(w, 'tm'))));
// the pictures and the name with the logo next to the search ads, as in the competitors' (George, 3.12): the clean pictures already in
// the library (no text laid over, no before/after; Google's image rules), by group; the name and the logo on the two search
// campaigns. Apart from the rest: Google allows them only to accounts it finds eligible, a refusal holds nothing else back
const FIX_IMG = 'gads-search-img-' + FIX_DAY, FIX_BRAND = 'gads-search-brand-' + FIX_DAY;
const P_LASER = ['gads6-laser-1x1.jpg', 'gads6-laser-191.jpg', 'gads3-elysion-1x1.jpg', 'gads3-elysion-191.jpg'];
const P_GUSA = ['gads6-hifu-gusa-1x1.jpg', 'gads6-hifu-gusa-191.jpg', 'gads7-hifu-gusa-clean-1x1.jpg', 'gads7-hifu-gusa-clean-191.jpg'];
const P_FATA = ['gads6-hifu-fata-1x1.jpg', 'gads6-hifu-fata-191.jpg', 'gads7-hifu-fata-clean-1x1.jpg', 'gads7-hifu-fata-clean-191.jpg'];
const P_LIPO = ['gads6-liposonix-1x1.jpg', 'gads6-liposonix-191.jpg', 'gads3-corp-talie-1x1.jpg', 'gads3-corp-talie-191.jpg'];
const P_CORP = ['gads3-corp-talie-1x1.jpg', 'gads3-corp-talie-191.jpg'];
const P_ROOM = { tm: ['gads2-tm-sala-1x1.jpg', 'gads2-tm-sala-191.jpg', 'gads2-tm-receptie-1x1.jpg', 'gads2-tm-receptie-191.jpg'], ar: ['gads2-ar-camera-1x1.jpg', 'gads2-ar-camera-191.jpg', 'gads2-ar-sala-191.jpg'] };
const SEARCH_PICS = { epilare: P_LASER, 'alt-epilare': P_LASER, 'hifu-gusa': P_GUSA, 'alt-clinici': P_GUSA, clinica: P_GUSA, lifting: P_FATA, riduri: P_FATA, faciale: P_FATA,
  grasime: P_LIPO, liposonix: P_LIPO, '40k-slim': P_CORP, 'red-sculpt': P_CORP, celulita: P_CORP, ems: P_CORP, brand: null };
const searchPics = (key, k) => SEARCH_PICS[key] || P_ROOM[k];
const searchImgOps = () => Object.keys(CITIES).flatMap((k) => Object.entries(FIX_AG[k]).flatMap(([key, ag]) => searchPics(key, k).map((f) => ({ adGroupAssetOperation: { create: { adGroup: R('adGroups', ag), asset: pic(f), fieldType: 'AD_IMAGE' } } }))));
function searchBrandOps() {
  const ops = [{ assetOperation: { create: { resourceName: R('assets', -1), textAsset: { text: BUSINESS } } } }];
  Object.keys(CITIES).forEach((k) => ops.push({ campaignAssetOperation: { create: { campaign: R('campaigns', IDS[k].campaign), asset: R('assets', -1), fieldType: 'BUSINESS_NAME' } } },
    { campaignAssetOperation: { create: { campaign: R('campaigns', IDS[k].campaign), asset: pic(LOGO), fieldType: 'LOGO' } } }));
  return ops;
}
// the checks of the fix (check() adds them): Google's counts for a strong ad, the pins, no group left without an ad that stays,
// every old ad's group with a new one, the buttons by the rules
function fixCheck(bad, copy, ad) {
  const words = (x) => ' ' + String(x).toLowerCase().trim().split(/\s+/).join(' ') + ' ';
  const campNeg = GP.NEGATIVES.filter((w) => !GP.NEG_OFF.includes(w) && w !== 'epilare').concat([CITIES.tm.other], GP.NEG_ADD, CITIES.tm.neg);
  for (const k of Object.keys(CITIES)) {
    const list = fixAds(k);
    list.forEach((a) => {
      const at = 'fix ' + k + ' ' + a.key + (a.spec.bf ? ' (discount)' : ''), t = rsaTexts(a.spec, k);
      ad(at, a.spec, t, k, a.spec);
      if (t.heads.length !== 15 || t.descs.length !== 4) bad.push(at + ': ' + t.heads.length + ' titles, ' + t.descs.length + ' descriptions (15 and 4 for a strong ad)');
      const p1 = t.heads.filter((h) => h.pinnedField === 'HEADLINE_1').length, p2 = t.heads.filter((h) => h.pinnedField === 'HEADLINE_2').length;
      if (p1 !== 3 || p2 !== 3 || t.heads.some((h) => h.pinnedField && !/^HEADLINE_[12]$/.test(h.pinnedField))) bad.push(at + ': pins ' + p1 + ' on title 1, ' + p2 + ' on title 2 (3 and 3)');
      if (!t.heads.filter((h) => h.pinnedField === 'HEADLINE_1').every((h) => h.text.includes(CITIES[k].name) || /Centrul360/.test(h.text))) bad.push(at + ': a title 1 without the city');
      if (/\{\$/.test(JSON.stringify(t))) bad.push(at + ': a price not filled');
    });
    Object.keys(FIX_AG[k]).forEach((key) => { if (!list.some((a) => a.key === key && !a.spec.bf)) bad.push('fix ' + k + ' ' + key + ': no ad that stays'); });
  }
  const ags = new Set(Object.values(FIX_AG).flatMap((m) => Object.values(m)));
  FIX_OLD.forEach((id) => { if (!ags.has(id.split('~')[0])) bad.push('fix: the old ad ' + id + ' is in a group with no new ad'); });
  if (uniq(FIX_OLD).length !== FIX_OLD.length) bad.push('fix: an old ad twice');
  if (Object.values(PHONE).some((p) => !/^0\d{3} \d{3} \d{3}$/.test(p)) || PHONE.tm === PHONE.ar) bad.push('fix: the phone numbers');
  if (/263 ?054/.test(JSON.stringify(callOps().filter((o) => o.assetOperation)))) bad.push('fix: the old number made again');
  for (const L of LINKS) {
    const urls = L.sl.map((key) => slUrl(SL[key], L.k));
    if (uniq(urls).length !== urls.length) bad.push('fix links ' + L.c + ': two sitelinks to the same page');
    L.sl.forEach((key) => { const s = SL[key]; copy('fix sitelink', tx(s.t, L.k), 25, { cases: true, laser: true }); [s.d1, s.d2].forEach((x) => copy('fix sitelink line', tx(x, L.k), 35, { cases: true, laser: true })); });
    L.co.forEach((t) => copy('fix callout', tx(t, L.k), 25, { cases: true, laser: !!L.laser }));
    if (!L.laser && L.co.some((t) => /garan/i.test(t))) bad.push('fix: the guarantee outside the laser');
  }
  // the laser keywords: new (not made by gads-epil-tm), by the rules, not blocked by the group's or the campaign's negatives
  const ep = NEW_GROUPS[0], had = new Set(ep.kw.map((w) => fill(w, 'tm') + '|PHRASE').concat((ep.exact || []).map((w) => fill(w, 'tm') + '|EXACT')));
  kwLaserOps().forEach((o) => { const c = o.adGroupCriterionOperation.create, w = c.keyword.text, m = c.keyword.matchType;
    if (had.has(w + '|' + m)) bad.push('fix laser keyword made already: ' + w + ' ' + m); had.add(w + '|' + m);
    if (!/^[a-z0-9 ]+$/.test(w)) bad.push('fix laser keyword „' + w + '”');
    ep.neg.concat(NEG_MORE, campNeg).forEach((n) => { if (words(w).includes(words(n))) bad.push('fix laser keyword „' + w + '” blocked by „' + n + '”'); }); });
  // the pictures: each one in the library (pic throws), a square and a landscape per group, at most 20
  for (const k of Object.keys(CITIES)) Object.keys(FIX_AG[k]).forEach((key) => { const ps = searchPics(key, k), kinds = ps.map(kindOf);
    ps.forEach((f) => { try { pic(f); } catch (e) { bad.push('fix pictures ' + key + ': ' + e.message); } if (/^gads[5-7]-.*-(tm|ar)-|^gads8-/.test(f)) bad.push('fix pictures ' + key + ': text laid over ' + f); });
    if (!kinds.includes('MARKETING_IMAGE') || !kinds.includes('SQUARE_MARKETING_IMAGE')) bad.push('fix pictures ' + k + ' ' + key + ': a square and a landscape'); });
  try { pic(LOGO); } catch (e) { bad.push('fix brand: ' + e.message); }
  snippetOps().filter((o) => o.assetOperation).forEach((o) => { const v = o.assetOperation.create.structuredSnippetAsset.values; if (v.length < 3 || v.length > 10 || v.some((x) => [...x].length > 25)) bad.push('fix snippet ' + v.join(', ')); });
}
module.exports = { picRef: (f) => pic(f), FIX_KW, FIX_IMG, FIX_BRAND, kwLaserOps, searchImgOps, searchBrandOps, FIX_ADS, FIX_CALL, FIX_LINKS, FIX_SNIP, fixAds, fixAdsOps, callOps, linksOps, snippetOps, strengthOps, DAY, IMG, IMG_V2, IMG_V3, IMG_V5, IMG_V6, IMG_V7, IMG_V8, imgOps, NEW_GROUPS, PX, PX_IN, KW_ADD, NEG_MORE, AG, PMAX, DG, DG_JOB, DG_START, SEARCH_BUDGET, CPC_MAX, LAUNCH, T, D, rsaTexts, lineRules,
  epilOps, altOps, moreOps, bidOps, budgetAfterLaunchOps, pmaxOps, pmaxAfterOps, searchAfterOps, cardEndOps, CARD_END_JOBS, cardEndAt, dgOps, dgStartOps, DG_VIDEO_JOB, DG_VIDEO, VIDEOS, dgVideoOps, show, picsOf, newTexts, pxTexts, tx, cdEnd, prices, launchAt, check };
