// Google Ads, from zero (3.12 seara, George: „sunt foarte dezamăgit… le stingem pe toate și o luăm de la capăt… exact ca Lovely
// Skin”; every Google campaign paused by gads-all-off-2026-12-03; then „ar trebui să înaintăm”). The model is the best local
// search ad: a clear title with the treatment, the city and the price, the clinic's real Google rating, sitelinks, the call
// button. One new Search campaign per clinic, nothing of the old ones reused (they stay paused):
//  - where: a radius around the clinic itself (the geo of timisoara.html / arad.html), people who are there; Romanian; all day,
//    every day; Google Search only (no partners, no Display)
//  - money: BUDGET lei a day each (a proposal: the owner's „Aprobă” starts it at this), Maximize conversions on the site's two
//    conversions of the tag AW-18608794841 („Cumpărare online (site)”, „Programare pe site”: the booking is made a goal again
//    for these, measureOps had left it to watch; a paid booking counts twice, the price of learning faster from zero)
//  - ad groups by what sells and what she searches: HIFU gușă, epilare laser (Timișoara only), Liposonix, 40K Slim, HIFU facial;
//    phrase and exact keywords with the city, the 1.12 negatives (gads-plan.js: free, courses, jobs, devices, other cities, the
//    thyroid and the other meanings of the words) and a few more
//  - each group one responsive ad that stays (15 titles, 4 descriptions): title 1 pinned, the treatment and the city (one with
//    the price, „HIFU Gușă Timișoara: 190 Lei”); title 2 pinned, the price of the page it lands on, with the crossed one; the
//    rest the proof and the why. Only prices that are the same after the discount (the shop's, read when the job is built)
//  - the discount (shop.js BF, until Sunday 6.12 23:59, București): a second ad in the groups whose price drops now (Liposonix,
//    40K Slim, HIFU Full Face) with Google's countdown, and the promotion „Reduceri de Crăciun” ending that day, in a job of
//    their own (bfJob), paused an hour before the end (afterJob); gușă and the laser have no countdown (their price stays)
//  - next to the ads: sitelinks (Programează-te, Oferte, Rezultate, Prețuri, the clinic), callouts, the treatments list
//    („Servicii”: Google's own headers only, „Tratamente” is not one), the clinic's call button (the asset gads-call-2026-12-03
//    made, with the number of now; reused, not made again)
//  - left out, on purpose: pictures and our name with the logo next to search ads (Google refused both on 3.12: images can't be
//    linked to ad groups this way, and the account is not verified), price assets (RON and Romanian not supported, 2.12), the
//    location (Google shows it only from a linked Business Profile: the owner links it in Google Ads, see the report)
// Every new thing waits for the owner's „Aprobă” in Admin → Transit reclame (ads-once.js, transit: true): the campaign is made
// only then, already on. The texts follow gads-push.js lineRules (no „!”, no long dash, no shouting, no promise, the old names,
// the discount only in a line taken off at its end); check() holds all of it and gads-plan.js check() adds it.

const GP = require('./gads-plan');
const GX = require('./gads-push');
const { CITIES, fill } = GP;

const SITE = 'https://www.centrul360.com';
const DAY = '2026-12-03';
const R = (type, id) => 'customers/{cid}/' + type + '/' + id;
const uniq = (a) => [...new Set(a)];
const made = (job, n) => '{made:' + job + ':' + n + '}';

// ---------------------------------------------------------------- the settings (lei a day, km, the clinic's point)
const BUDGET = { tm: 50, ar: 50 };
const RADIUS_KM = { tm: 15, ar: 15 };
const CLINIC = { tm: { lat: 45.744386, lng: 21.244059 }, ar: { lat: 46.182332, lng: 21.330247 } }; // the site's clinic pages (geo)
// the clinic's street as the site writes it (whatsapp.js, the clinic pages), at most 25 characters (a callout)
const ADDR = { tm: 'Str. Bucegi 7, Timișoara', ar: 'Str. Ioan Alexandru 16-18' };
const START = 'ENABLED'; // made only after his „Aprobă”: the yes is the start
const NAME = (k) => 'C360 · ' + k.toUpperCase() + ' · Căutare locală';
const UTM = (k, g) => 'utm_source=google&utm_medium=cpc&utm_campaign=c360-' + k + '-local' + (g ? '&utm_content=' + g : '');
const JOB = (k) => 'gads-local-' + k + '-' + DAY;
const BF_JOB = (k) => 'gads-local-bf-' + k + '-' + DAY;
const AFTER_JOB = (k) => 'gads-local-bf-' + k + '-after-2026-12-06';
const LANG_RO = 'languageConstants/1032';
const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const BOOKING = GP.IDS.booking;
// a page of the site with the clinic (?oras=) and, where the page has zones, the zone she searched (?zona=)
const page = (path, k, zona) => SITE + '/' + path + '?' + (zona ? 'zona=' + zona + '&' : '') + 'oras=' + CITIES[k].slug;

// ---------------------------------------------------------------- the lines shared by the groups
const P = {
  rate: 'Nota {R} pe Google', noace: 'Fără Ace, Fără Operație', book: 'Programare Online în 1 Minut', card: 'Plată Online cu Cardul',
  price: 'Prețul Final, Afișat pe Site', cases: 'Rezultate Reale Înainte/După', norec: 'Fără Timp de Recuperare', effort: 'Fără Diete Stricte, Fără Efort',
  cd: 'Se Termină în {CD}', upto: 'Până la -50%, Doar Online', sunday: 'Reducerea Ține Până Duminică',
};
const DP = {
  proof: 'Nota {R} pe Google și rezultate reale pe site. Alegi ziua și ora online în 1 minut.',
  rate: 'Nota {R} pe Google. Alegi tratamentul, ziua și ora pe site, în 1 minut.',
  price: 'Prețul final e afișat pe site. Plătești online și alegi ziua și ora în 1 minut.',
  bf: 'Reducerile de Crăciun: până la -50% la plata online, până duminică la miezul nopții.',
};
// the corp package (shop.js scara-corp-2: 2 Liposonix and 4 40K Slim on one zone), the same price after the discount, on its page
const CORP_H2 = ['Pachet Corp: {$corp2} Lei, Nu {$corp2~}', '6 Ședințe: {$corp2/s} Lei/Ședință'];

// ---------------------------------------------------------------- the ad groups
// key: { name, p1 (the shown path), only (the clinics that do it), exact / phrase ({c} the city), neg (the group's own
// negatives), co (the group's own callouts), ad: the ad that stays (path, zona: its page; h1 / h2 pinned; h; d; laser / cases:
// what its lines may say), bf: the discount's ad (the same shape, its page), or none }
const GROUPS = {
  gusa: { name: 'HIFU gușă', p1: 'hifu-gusa',
    exact: ['hifu {c}', 'hifu gusa {c}', 'tratament gusa {c}', 'barbie dubla {c}', 'eliminare gusa {c}', 'hifu gusa', 'hifu barbie dubla', 'tratament barbie dubla'],
    phrase: ['hifu {c}', 'hifu gusa', 'gusa {c}', 'barbie dubla {c}', 'tratament gusa', 'tratament barbie dubla', 'gusa fara operatie', 'eliminare gusa', 'hifu pret {c}', 'hifu barbie'],
    ad: { path: 'tratament-hifu', zona: 'gusa', cases: true,
      h1: ['HIFU Gușă {C}: {$hg} Lei', 'Tratament Gușă {C}', 'Bărbie Dublă {C}'],
      h2: ['{$hg} Lei în Loc de {$hg~}', 'HIFU Gușă, -{$hg_pct}%: {$hg} Lei', 'Gușă sau Contur: {$hg} Lei'],
      h: ['Ultrasunete Focalizate HIFU', P.noace, 'Frecvent o Singură Ședință', 'Contur Definit al Bărbiei', 'Te Întorci la Treabă Imediat', P.rate, P.cases, P.book, P.price],
      d: ['HIFU pe gușă la {$hg} lei în loc de {$hg~}: bărbia se conturează fără ace și fără operație.', DP.proof,
        'Ultrasunete focalizate pe gușă și contur, frecvent o singură ședință, fără pauză după.', 'Clinica din {C}, {ADDR}. Alegi tratamentul, ziua și ora pe site.'] } },
  epil: { name: 'Epilare laser', p1: 'epilare-laser', only: ['tm'],
    exact: ['epilare laser {c}', 'epilare definitiva {c}', 'epilare laser full body {c}', 'epilare laser pret {c}', 'epilare laser', 'epilare definitiva laser'],
    phrase: ['epilare laser {c}', 'epilare definitiva {c}', 'epilare {c}', 'laser epilare {c}', 'epilare laser full body', 'epilare laser pret', 'epilare inghinal {c}',
      'epilare axile {c}', 'epilare picioare {c}', 'elysion pro'],
    neg: () => GX.NEW_GROUPS[0].neg,
    co: ['Laser Elysion Pro U', 'Aparat Certificat Medical', 'Garanție Scrisă la Laser'],
    ad: { path: 'tratament-epilare', laser: true,
      h1: ['Epilare Laser {C}', 'Laser Full Body {C}', 'Epilare Full Body {C}'],
      h2: ['Full Body: {$ep/8} Lei/Ședință', 'O Ședință: {$ep1} Lei, Nu {$ep1~}', '8 Ședințe: {$ep} Lei, Nu {$ep~}'],
      h: ['Laser Elysion Pro U', 'Aparat Certificat Medical', 'Garanție Scrisă la Epilare', 'Pentru Orice Fototip', '6 Ședințe: {$ep6} Lei, Nu {$ep6~}', P.rate, P.book, P.card, P.price],
      d: ['Full Body, 8 ședințe: {$ep} lei în loc de {$ep~} (-{$ep_pct}%), {$ep/8} lei/ședință.', 'O ședință Full Body: {$ep1} lei în loc de {$ep1~}. 6 ședințe: {$ep6} lei în loc de {$ep6~}.',
        'Garanție scrisă: dacă părul crește la loc după protocol, continuăm gratuit.', 'Elysion Pro U, aparat certificat medical, pentru orice fototip. Alegi ora online.'] } },
  lipo: { name: 'Liposonix', p1: 'liposonix',
    exact: ['liposonix {c}', 'liposonix', 'liposonix pret', 'grasime abdominala {c}', 'slabire burta {c}'],
    phrase: ['liposonix', 'grasime abdominala {c}', 'eliminare grasime abdominala', 'tratament grasime abdominala', 'slabire burta {c}', 'slabire localizata {c}',
      'reducere grasime localizata', 'liposuctie fara operatie', 'lipoliza ultrasunete', 'remodelare corporala {c}'],
    ad: { path: 'pachet-corp-2', cases: true,
      h1: ['Liposonix {C}', 'Grăsime Abdominală {C}', 'Slăbire Localizată {C}'],
      h2: ['Liposonix + 40K Slim: {$corp2} Lei'].concat(CORP_H2),
      h: ['Ultrasunete pe Grăsime', 'Burta și Talia, Fără Ace', P.effort, P.noace, 'Grăsimea Care Nu Pleacă', P.cases, P.rate, P.book, P.price],
      d: ['Pachet corp: 2 Liposonix și 4 40K Slim pe aceeași zonă, {$corp2} lei în loc de {$corp2~}.', 'Liposonix: ultrasunete focalizate pe grăsimea de pe burtă și talie, fără operație.',
        DP.proof, 'Fără diete stricte și fără efort. Prețul final e afișat pe site; plătești online.'] },
    bf: { path: 'tratament-liposonix', zona: 'abdomen', cases: true,
      h1: ['Liposonix {C}', 'Liposonix în {C}', 'Grăsime Abdominală {C}'],
      h2: ['Liposonix de la {$lipoMin} Lei', 'Abdomen Inferior: {$lipo} Lei'],
      h: [P.cd, P.upto, P.sunday, P.noace, P.effort, 'Ultrasunete pe Grăsime', P.cases, P.rate, P.book, P.price],
      d: ['Liposonix pe abdomenul inferior: {$lipo} lei în loc de {$lipo~}, doar online, până duminică.', DP.bf, DP.proof,
        'Ultrasunete focalizate pe grăsimea de pe burtă și talie, fără ace și fără operație.'] } },
  k40: { name: '40K Slim', p1: '40k-slim',
    exact: ['cavitatie {c}', 'cavitatie ultrasonica {c}', 'cavitatie pret {c}', '40k slim'],
    phrase: ['cavitatie {c}', 'cavitatie burta', 'cavitatie abdomen', 'cavitatie ultrasonica', 'cavitatie pret', 'lipocavitatie', '40k slim'],
    ad: { path: 'pachet-corp-2', cases: false,
      h1: ['40K Slim {C}', '40K Slim în {C}', 'Remodelare Corporală {C}'],
      h2: ['40K Slim + Liposonix: {$corp2} Lei'].concat(CORP_H2),
      h: ['Ultrasunete pe Grăsime', 'Talie Mai Subțire, Fără Ace', 'Burtă și Coapse Remodelate', 'Fără Durere, Fără Recuperare', P.effort, P.noace, P.rate, P.book, P.price],
      d: ['40K Slim: ultrasunete de joasă frecvență pentru grăsimea localizată de pe burtă și coapse.', 'Pachet corp: 4 ședințe 40K Slim și 2 Liposonix, {$corp2} lei în loc de {$corp2~}.',
        DP.rate, 'Fără ace, fără operație, fără pauză. Prețul final e afișat pe site.'] },
    bf: { path: 'tratament-cavitatie', zona: 'abdomen', cases: false,
      h1: ['40K Slim {C}', '40K Slim în {C}', 'Remodelare Corporală {C}'],
      h2: ['40K Slim: {$40k} Lei, Nu {$40k~}', '40K Slim, -50%: {$40k} Lei'],
      h: [P.cd, P.upto, P.sunday, 'Ultrasunete pe Grăsime', 'Talie Mai Subțire, Fără Ace', 'Fără Durere, Fără Recuperare', P.effort, P.rate, P.book, P.price],
      d: ['40K Slim: {$40k} lei în loc de {$40k~}, doar la plata online, până duminică.', DP.bf, DP.rate,
        'Ultrasunete de joasă frecvență pe grăsimea de pe burtă și coapse, fără ace, fără pauză.'] } },
  fata: { name: 'HIFU facial', p1: 'hifu-facial',
    exact: ['hifu facial {c}', 'hifu fata {c}', 'lifting facial {c}', 'lifting fara operatie {c}', 'hifu full face', 'hifu facial'],
    phrase: ['hifu facial', 'hifu fata', 'hifu full face', 'lifting fara operatie', 'lifting facial {c}', 'lifting nechirurgical', 'lifting non chirurgical',
      'lifting cu ultrasunete', 'smas lifting', 'lifting hifu'],
    ad: { path: 'tratament-hifu-full-face', cases: true,
      h1: ['HIFU Facial {C}', 'Lifting Facial {C}', 'HIFU Full Face {C}'],
      h2: ['Lifting Fără Operație', 'Fără Ace, Fără Bisturiu', 'Piele Mai Fermă, Fără Ace'],
      h: ['Ultrasunete Focalizate HIFU', 'Colagen Nou, Contur Ferm', 'Ten Lăsat? Lifting cu HIFU', P.norec, 'Gușă, Contur, Pomeți, Frunte', P.rate, P.cases, P.book, P.price],
      d: ['HIFU Full Face strânge pielea lăsată din interior, fără ace, fără bisturiu, fără pauză.', 'Full Face cuprinde gușa, conturul, pomeții, fruntea, ochii și gura.',
        DP.proof, DP.price] },
    bf: { path: 'tratament-hifu-full-face', cases: true,
      h1: ['HIFU Facial {C}', 'HIFU Full Face {C}', 'Lifting Facial {C}'],
      h2: ['Full Face: {$ff} Lei, Nu {$ff~}', 'HIFU Full Face, -50%: {$ff} Lei'],
      h: [P.cd, P.upto, P.sunday, 'Lifting Fără Operație', 'Piele Mai Fermă, Fără Ace', P.norec, P.cases, P.rate, P.book, P.price],
      d: ['HIFU Full Face: {$ff} lei în loc de {$ff~}, doar la plata online, până duminică.', DP.bf, DP.proof,
        'HIFU Full Face strânge pielea lăsată din interior, fără ace, fără bisturiu, fără pauză.'] } },
};
const groupsIn = (k) => Object.keys(GROUPS).filter((g) => !GROUPS[g].only || GROUPS[g].only.includes(k));

// ---------------------------------------------------------------- next to the ads
const SL = [
  { t: 'Programează-te Online', d1: 'Alegi ziua și ora în 1 minut', d2: 'Plătești online, cu cardul', path: 'programare' },
  { t: 'Toate Ofertele', d1: 'Tratamente și prețuri', d2: 'Prețul final, afișat pe site', path: 'oferte' },
  { t: 'Rezultate Înainte/După', d1: 'Cazuri reale, din clinică', d2: 'Nota {R} pe Google', path: 'rezultate' },
  { t: 'Prețuri', d1: 'Toate tratamentele, pe zone', d2: 'Prețul final, plata online', path: 'preturi' },
  { t: 'Clinica din {C}', d1: '{ADDR}', d2: 'Nota {R} pe Google', path: '{c}' },
];
const slUrl = (s, k) => (fill(s.path, k) === CITIES[k].slug ? SITE + '/' + CITIES[k].slug : page(s.path, k));
const CO = ['Fără Ace', 'Fără Operație', P.norec, 'Programare Online', P.card, P.rate, '{ADDR}'];
const SNIP = { tm: ['HIFU Gușă', 'HIFU Full Face', 'Liposonix', '40K Slim', 'Epilare Laser', 'Red Sculpt', 'BioLifting'], ar: ['HIFU Gușă', 'HIFU Full Face', 'Liposonix', '40K Slim', 'Red Sculpt', 'BioLifting'] };
const PROMO = { target: 'Reduceri de Crăciun', path: 'oferte' };
// the call button: the asset gads-call-2026-12-03 made for each clinic (its n-th operation is its n-th result)
function callRef(k) {
  const ops = GX.callOps(), at = ops.map((o, i) => (o.assetOperation && o.assetOperation.create && o.assetOperation.create.callAsset ? i : -1)).filter((i) => i >= 0);
  return made(GX.FIX_CALL, at[Object.keys(CITIES).indexOf(k)]);
}

// ---------------------------------------------------------------- the negatives
// the 1.12 campaign negatives as the launch left them (NEG_OFF out: they blocked „fără dietă”, „fără operație”), the other city,
// the 2.12 additions and a few for jobs and schools; „epilare” stays out only where there is no laser (Arad)
const NEG_MORE = ['joburi', 'angajari', 'diploma', 'franciza', 'inchiriere'];
const campNeg = (k) => uniq(GP.NEGATIVES.filter((w) => !GP.NEG_OFF.includes(w) && !(w === 'epilare' && groupsIn(k).includes('epil')))
  .concat([CITIES[k].other], CITIES[k].neg, GP.NEG_ADD, GX.NEG_MORE, NEG_MORE));

// ---------------------------------------------------------------- the operations
const kwOp = (adGroup, text, matchType) => ({ adGroupCriterionOperation: { create: { adGroup, status: 'ENABLED', keyword: { text, matchType } } } });
const negOp = (campaign, text) => ({ campaignCriterionOperation: { create: { campaign, negative: true, keyword: { text, matchType: 'PHRASE' } } } });
const agNegOp = (adGroup, text) => ({ adGroupCriterionOperation: { create: { adGroup, negative: true, keyword: { text, matchType: 'PHRASE' } } } });
const texts = (spec, k, at) => { const a = (l) => (l || []).map((s) => String(s).split('{ADDR}').join(ADDR[k])); return GX.rsaTexts(Object.assign({}, spec, { h1: a(spec.h1), h2: a(spec.h2), h: a(spec.h), d: a(spec.d) }), k, at); };
const rsaOp = (adGroup, spec, g, k, at) => {
  const t = texts(spec, k, at);
  return { adGroupAdOperation: { create: { adGroup, status: 'ENABLED', ad: { finalUrls: [page(spec.path, k, spec.zona)],
    responsiveSearchAd: { headlines: t.heads, descriptions: t.descs.map((text) => ({ text })), path1: GROUPS[g].p1, path2: CITIES[k].slug } } } } };
};
const kws = (g, k) => ({ exact: uniq(GROUPS[g].exact.map((w) => fill(w, k))), phrase: uniq(GROUPS[g].phrase.map((w) => fill(w, k))) });
const tx = (s, k, at) => GX.tx(String(s).split('{ADDR}').join(ADDR[k]), k, at);

// one clinic's campaign, all or nothing: the booking a goal again, the budget, the campaign (on: made after his yes), where,
// the language, all day, the negatives, each group with its keywords, its own negatives and callouts and its ad, then the
// sitelinks, callouts, the treatments list and the call button
function mainOps(k) {
  if (!CITIES[k]) throw new Error('gads-local: unknown city ' + k);
  let tmp = -1;
  const next = () => tmp--;
  const budget = R('campaignBudgets', next()), camp = R('campaigns', next());
  const ops = [
    { conversionActionOperation: { update: { resourceName: R('conversionActions', BOOKING), primaryForGoal: true }, updateMask: 'primaryForGoal' } },
    { campaignBudgetOperation: { create: { resourceName: budget, name: NAME(k) + ' · buget', amountMicros: String(BUDGET[k] * 1e6), deliveryMethod: 'STANDARD', explicitlyShared: false } } },
    { campaignOperation: { create: { resourceName: camp, name: NAME(k), status: START, advertisingChannelType: 'SEARCH', campaignBudget: budget, maximizeConversions: {},
      networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
      geoTargetTypeSetting: { positiveGeoTargetType: 'PRESENCE', negativeGeoTargetType: 'PRESENCE' }, finalUrlSuffix: UTM(k),
      assetAutomationSettings: [{ assetAutomationType: 'TEXT_ASSET_AUTOMATION', assetAutomationStatus: 'OPTED_OUT' }],
      containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING' } } },
    { campaignCriterionOperation: { create: { campaign: camp, proximity: { geoPoint: { latitudeInMicroDegrees: Math.round(CLINIC[k].lat * 1e6), longitudeInMicroDegrees: Math.round(CLINIC[k].lng * 1e6) },
      radius: RADIUS_KM[k], radiusUnits: 'KILOMETERS' } } } },
    { campaignCriterionOperation: { create: { campaign: camp, language: { languageConstant: LANG_RO } } } },
  ];
  DAYS.forEach((dayOfWeek) => ops.push({ campaignCriterionOperation: { create: { campaign: camp, adSchedule: { dayOfWeek, startHour: 0, startMinute: 'ZERO', endHour: 24, endMinute: 'ZERO' } } } }));
  campNeg(k).forEach((w) => ops.push(negOp(camp, w)));
  for (const g of groupsIn(k)) {
    const G = GROUPS[g], ag = R('adGroups', next()), w = kws(g, k);
    ops.push({ adGroupOperation: { create: { resourceName: ag, name: G.name, campaign: camp, status: 'ENABLED', type: 'SEARCH_STANDARD', finalUrlSuffix: UTM(k, G.p1) } } });
    w.exact.forEach((x) => ops.push(kwOp(ag, x, 'EXACT')));
    w.phrase.forEach((x) => ops.push(kwOp(ag, x, 'PHRASE')));
    (G.neg ? G.neg() : []).forEach((x) => ops.push(agNegOp(ag, x)));
    (G.co || []).forEach((t) => {
      const a = R('assets', next());
      ops.push({ assetOperation: { create: { resourceName: a, calloutAsset: { calloutText: tx(t, k) } } } }, { adGroupAssetOperation: { create: { adGroup: ag, asset: a, fieldType: 'CALLOUT' } } });
    });
    ops.push(rsaOp(ag, G.ad, g, k));
  }
  for (const s of SL) {
    const a = R('assets', next());
    ops.push({ assetOperation: { create: { resourceName: a, finalUrls: [slUrl(s, k)], sitelinkAsset: { linkText: tx(s.t, k), description1: tx(s.d1, k), description2: tx(s.d2, k) } } } },
      { campaignAssetOperation: { create: { campaign: camp, asset: a, fieldType: 'SITELINK' } } });
  }
  for (const t of CO) {
    const a = R('assets', next());
    ops.push({ assetOperation: { create: { resourceName: a, calloutAsset: { calloutText: tx(t, k) } } } }, { campaignAssetOperation: { create: { campaign: camp, asset: a, fieldType: 'CALLOUT' } } });
  }
  { const a = R('assets', next());
    ops.push({ assetOperation: { create: { resourceName: a, structuredSnippetAsset: { header: 'Servicii', values: SNIP[k] } } } }, { campaignAssetOperation: { create: { campaign: camp, asset: a, fieldType: 'STRUCTURED_SNIPPET' } } }); }
  ops.push({ campaignAssetOperation: { create: { campaign: camp, asset: callRef(k), fieldType: 'CALL' } } });
  return ops;
}
// where mainOps put the campaign and each group (op n = result n of the job)
function mainAt(k) {
  const ops = mainOps(k), at = { ag: {} };
  ops.forEach((o, i) => {
    if (o.campaignOperation && o.campaignOperation.create) at.camp = i;
    const ag = o.adGroupOperation && o.adGroupOperation.create;
    if (ag) at.ag[Object.keys(GROUPS).find((g) => GROUPS[g].name === ag.name)] = i;
  });
  return at;
}

// the discount's job: the second ad in the groups whose price drops now, and the promotion until the last day; built for a
// moment `at` while the discount is on (none after: the job is then closed with nothing made)
const bfOn = (at) => require('./shop').bfOn(at);
const bfEnd = () => Date.parse(require('./shop').BF.end);
const roDay = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(t));
function bfOps(k, at) {
  if (!bfOn(at)) return [];
  const m = mainAt(k), ops = [];
  groupsIn(k).filter((g) => GROUPS[g].bf).forEach((g) => ops.push(rsaOp(made(JOB(k), m.ag[g]), GROUPS[g].bf, g, k, at)));
  const a = R('assets', -1);
  ops.push({ assetOperation: { create: { resourceName: a, finalUrls: [page(PROMO.path, k)],
    promotionAsset: { promotionTarget: PROMO.target, discountModifier: 'UP_TO', percentOff: String(require('./shop').BF.pct * 1e4), languageCode: 'ro', endDate: roDay(bfEnd()) } } } },
  { campaignAssetOperation: { create: { campaign: made(JOB(k), m.camp), asset: a, fieldType: 'PROMOTION' } } });
  return ops;
}
// only the promotion of bfOps, again, for a discount moved after its first promotion was made (its end date is fixed when made;
// George 5.12: until Tuesday 8.12, 12:00): one per clinic, on the local campaign; none once the discount is over
function promoAgainOps(at) {
  if (!bfOn(at)) return [];
  let tmp = -1;
  return Object.keys(CITIES).flatMap((k) => {
    const m = mainAt(k), a = R('assets', tmp--);
    return [{ assetOperation: { create: { resourceName: a, finalUrls: [page(PROMO.path, k)],
      promotionAsset: { promotionTarget: PROMO.target, discountModifier: 'UP_TO', percentOff: String(require('./shop').BF.pct * 1e4), languageCode: 'ro', endDate: roDay(bfEnd()) } } } },
    { campaignAssetOperation: { create: { campaign: made(JOB(k), m.camp), asset: a, fieldType: 'PROMOTION' } } }];
  });
}
// an hour before the end: the discount's ads paused, by their place in the discount's job (built for a moment inside the
// discount, so the places never depend on when this runs); the promotion ends by itself
const bfSnap = () => bfEnd() - 2 * 3600e3;
const afterOps = (k) => bfOps(k, bfSnap()).map((o, i) => (o.adGroupAdOperation ? { adGroupAdOperation: { update: { resourceName: made(BF_JOB(k), i), status: 'PAUSED' }, updateMask: 'status' } } : null)).filter(Boolean);

// ---------------------------------------------------------------- what the owner reads on the card
const cityName = (k) => CITIES[k].name;
const count = (ops, f) => ops.filter(f).length;
const isKw = (o) => { const c = o.adGroupCriterionOperation && o.adGroupCriterionOperation.create; return !!(c && c.keyword && !c.negative); };
const isNeg = (o) => { const c = o.campaignCriterionOperation && o.campaignCriterionOperation.create; return !!(c && c.negative); };
function show(job) {
  for (const k of Object.keys(CITIES)) {
    if (job === JOB(k)) {
      const ops = mainOps(k), gs = groupsIn(k);
      return ['Campanie nouă de căutare „' + NAME(k) + '”: ' + BUDGET[k] + ' lei pe zi, pornește la „Aprobă”; Maximizare conversii (cumpărarea plătită și programarea pe site)',
        'Unde: ' + RADIUS_KM[k] + ' km în jurul clinicii din ' + cityName(k) + ' (' + ADDR[k].replace(/, .*$/, '') + '), doar cine e în zonă; toată ziua, în fiecare zi; doar Căutarea Google',
        'Grupuri: ' + gs.map((g) => GROUPS[g].name).join(', ') + '; ' + count(ops, isKw) + ' cuvinte cheie (frază și exacte), ' + count(ops, isNeg) + ' negative (gratis, curs, job, aparat, second hand, forum, tiroidă, alte orașe)',
        'În fiecare grup o reclamă cu 15 titluri și 4 descrieri: titlul 1 tratamentul și orașul („' + tx(GROUPS.gusa.ad.h1[0], k) + '”), titlul 2 prețul cu cel tăiat, cel de pe pagina pe care ajunge (' + [tx('gușă {$hg} lei, nu {$hg~}', k)].concat(gs.includes('epil') ? [tx('laser Full Body {$ep/8} lei/ședință', k)] : [], [tx('pachetul corp {$corp2} lei, nu {$corp2~}', k)]).join('; ') + '); la HIFU facial „Lifting Fără Operație” (prețul lui redus e în reclama reducerii); ' + tx('Nota {R} pe Google', k),
        'Lângă reclame: 5 linkuri (Programează-te, Oferte, Rezultate, Prețuri, Clinica), ' + CO.length + ' avantaje, lista tratamentelor, butonul de apel cu numărul clinicii' + (gs.includes('epil') ? '; la laser: Elysion Pro U, certificat medical, garanție scrisă' : ''),
        'Conversii: „Programare pe site” devine iar obiectiv, lângă cumpărare (o campanie nouă învață mai repede); o programare plătită se numără de două ori',
        'Fără poze și fără numele cu logo lângă reclame (Google nu le dă contului încă) și fără locația pe hartă (cere legarea profilului Google Business)'];
    }
    if (job === BF_JOB(k)) {
      const gs = groupsIn(k).filter((g) => GROUPS[g].bf);
      return [cityName(k) + ', doar până marți 8.12 la ora 12: a doua reclamă în ' + gs.map((g) => GROUPS[g].name).join(', ') + ', cu prețul redus de acum (' +
        [tx('Liposonix de la {$lipoMin} lei', k), tx('40K Slim {$40k} lei în loc de {$40k~}', k), tx('HIFU Full Face {$ff} lei în loc de {$ff~}', k)].join(', ') + ') și numărătoarea „Se termină în”',
      'Promoția „' + PROMO.target + '”, până la ' + require('./shop').BF.pct + '%, lângă reclame; se oprește singură pe 6.12',
      'Reclamele reducerii se opresc singure cu o oră înainte de final; rămân cele cu prețurile care țin și după (HIFU gușă ' + tx('{$hg}', k) + ' lei, pachetul corp ' + tx('{$corp2}', k) + ' lei)',
      'Așteaptă campania „' + NAME(k) + '” (se face după ea)'];
    }
  }
  return [];
}

// ---------------------------------------------------------------- the jobs (ads-once.js puts them in JOBS)
// the campaign of each clinic and its discount ad: in Transit (his yes); the pause at the discount's end: none (it only stops
// what he approved). The discount's job exists only while the discount is on (taken out of JOBS after: out of Transit too); its
// pause stays listed 3 days after the end, in case the script's run at its hour is late
function jobs(now) {
  const t = now == null ? Date.now() : now, out = [];
  for (const k of Object.keys(CITIES)) {
    out.push({ id: JOB(k), transit: true, why: 'Google Ads de la zero, ' + cityName(k) + ': căutare locală ca la cei mai buni din oraș (tratamentul, orașul și prețul în titlu), ' + BUDGET[k] + ' lei pe zi',
      gads: { ops: mainOps(k), show: show(JOB(k)) } });
    if (bfOn(t)) {
      out.push({ id: BF_JOB(k), transit: true, why: 'Google Ads, ' + cityName(k) + ': reducerea de Crăciun cu numărătoarea și promoția, până marți 8.12, ora 12:00',
        gads: { get ops() { return bfOps(k, Date.now()); }, show: show(BF_JOB(k)) } });
      out.push({ id: AFTER_JOB(k), notBefore: new Date(bfEnd() - 3599e3).toISOString(), why: 'Google Ads, ' + cityName(k) + ': reclamele reducerii oprite cu o oră înainte de final (căutare locală)',
        gads: { ops: afterOps(k) } });
    } else if (t < bfEnd() + 3 * 864e5) {
      out.push({ id: AFTER_JOB(k), notBefore: new Date(bfEnd() - 3599e3).toISOString(), why: 'Google Ads, ' + cityName(k) + ': reclamele reducerii oprite cu o oră înainte de final (căutare locală)',
        gads: { ops: afterOps(k) } });
    }
  }
  return out;
}

// ---------------------------------------------------------------- the preview's help (gads-preview.js): a group this file makes
// {made:<job>:<n>} → { name, k, kws } when it names an ad group of a campaign job here
function groupOfRef(ref) {
  const m = /^\{made:([\w.-]+):(\d+)\}$/.exec(String(ref || ''));
  const k = m && Object.keys(CITIES).find((c) => JOB(c) === m[1]);
  if (!k) return null;
  const ops = mainOps(k), n = Number(m[2]), ag = ops[n] && ops[n].adGroupOperation && ops[n].adGroupOperation.create;
  if (!ag) return null;
  return { name: ag.name, k, kws: ops.filter((o) => { const c = o.adGroupCriterionOperation && o.adGroupCriterionOperation.create; return c && c.adGroup === ag.resourceName && c.keyword && !c.negative; }).map((o) => o.adGroupCriterionOperation.create.keyword.text) };
}
// the city of a campaign this file makes, by its name
const cityOfName = (name) => Object.keys(CITIES).find((k) => name === NAME(k)) || '';

// ---------------------------------------------------------------- the checks (gads-plan.js check() adds them)
function check() {
  const bad = [];
  const rules = GX.lineRules(), copy = (where, s, max, ctx) => rules(where, s, max, ctx, bad);
  const words = (s) => ' ' + String(s).toLowerCase().trim().split(/\s+/).join(' ') + ' ';
  const S = require('./shop'), NOWT = bfOn(Date.now()) ? Date.now() : bfSnap(), AFTER = bfEnd() + 1000;
  const rateOk = (where, s, k) => { if ((k === 'tm' && /5,0/.test(s)) || (k === 'ar' && /4,9/.test(s))) bad.push(where + ': another clinic’s rating: ' + s); };
  const ad = (at, spec, k, bf) => {
    const t = texts(spec, k, NOWT), ctx = { laser: !!spec.laser, cases: !!spec.cases, bf: !!bf };
    if (t.heads.length !== 15 || t.descs.length !== 4) bad.push(at + ': ' + t.heads.length + ' titles, ' + t.descs.length + ' descriptions (15 and 4)');
    const p1 = t.heads.filter((h) => h.pinnedField === 'HEADLINE_1'), p2 = t.heads.filter((h) => h.pinnedField === 'HEADLINE_2');
    if (p1.length < 2 || p1.length > 3 || p2.length < 2 || p2.length > 3) bad.push(at + ': pins ' + p1.length + ' / ' + p2.length);
    if (!p1.every((h) => h.text.includes(CITIES[k].name))) bad.push(at + ': a title 1 without the city');
    const cds = t.heads.filter((h) => /COUNTDOWN/.test(h.text)).length;
    if (bf ? cds !== 1 : cds) bad.push(at + ': ' + cds + ' countdown titles');
    t.heads.forEach((h) => copy(at + ' title', h.text, 30, ctx));
    t.descs.forEach((d) => copy(at + ' description', d, 90, ctx));
    t.heads.map((h) => h.text).concat(t.descs).forEach((x) => { rateOk(at, x, k); if (/\{\$|black friday/i.test(x)) bad.push(at + ': ' + x); });
    if (uniq(spec.h1.concat(spec.h2, spec.h)).length !== 15 || spec.d.length !== 4) bad.push(at + ': written ' + uniq(spec.h1.concat(spec.h2, spec.h)).length + ' titles, ' + spec.d.length + ' descriptions');
    // a line that stays: the same after the discount; a line of the discount: in an ad paused before it ends
    if (!bf) spec.h1.concat(spec.h2, spec.h, spec.d).forEach((s) => { if (tx(s, k, NOWT) !== tx(s, k, AFTER)) bad.push(at + ': its price changes when the discount ends: ' + s); });
    [spec.path].forEach((p) => { if (!/^[a-z0-9-]+$/.test(p)) bad.push(at + ': page ' + p); });
    [GROUPS[spec.g || ''] ? GROUPS[spec.g].p1 : '', CITIES[k].slug].forEach((p) => { if ([...p].length > 15) bad.push(at + ': path ' + p); });
  };
  for (const k of Object.keys(CITIES)) {
    const ops = mainOps(k), negs = campNeg(k), at = mainAt(k);
    if (!(BUDGET[k] > 0 && BUDGET[k] <= 200) || !(RADIUS_KM[k] >= 5 && RADIUS_KM[k] <= 40)) bad.push(k + ': budget or radius');
    if (Math.abs(CLINIC[k].lat - CITIES[k].lat) > 0.05 || Math.abs(CLINIC[k].lng - CITIES[k].lng) > 0.05) bad.push(k + ': the clinic’s point is not in its city');
    if (at.camp !== 2 || Object.keys(at.ag).length !== groupsIn(k).length) bad.push(k + ': the campaign or a group is not where bfOps looks');
    if (ops.length > 1000) bad.push(k + ': ' + ops.length + ' operations');
    if ([NAME(k)].some((n) => /Căutare$/.test(n) || n === 'C360 · ' + k.toUpperCase() + ' · Căutare')) bad.push(k + ': the name of the 1.12 campaign');
    // where it leads: our site, the clinic's city on every link; the laser only in Timișoara (CLAUDE.md: epilarea doar TM)
    const urls = ops.flatMap((o) => { const c = (o.adGroupAdOperation && o.adGroupAdOperation.create) || (o.assetOperation && o.assetOperation.create); return c && c.ad ? c.ad.finalUrls : c && c.finalUrls ? c.finalUrls : []; });
    urls.forEach((u) => { if (!u.startsWith(SITE + '/') || !(u.includes('oras=' + CITIES[k].slug) || u === SITE + '/' + CITIES[k].slug)) bad.push(k + ': link ' + u); });
    if (k !== 'tm' && /epilare|laser/i.test(JSON.stringify(ops.filter((o) => !o.campaignCriterionOperation)))) bad.push(k + ': the laser outside Timișoara');
    if (/card-sarbatori|black friday/i.test(JSON.stringify(ops))) bad.push(k + ': the card or Black Friday');
    // keywords: by Google's rules, once each per match, never blocked by a negative of the campaign or of the group
    const seen = new Set();
    for (const g of groupsIn(k)) {
      const G = GROUPS[g], w = kws(g, k), own = G.neg ? G.neg() : [];
      [['EXACT', w.exact], ['PHRASE', w.phrase]].forEach(([m, list]) => list.forEach((x) => {
        if (!/^[a-z0-9 ]+$/.test(x) || x.length > 80 || x.split(' ').length > 10) bad.push(k + ' ' + g + ' keyword „' + x + '”');
        if (seen.has(x + '|' + m)) bad.push(k + ' keyword twice: ' + x + ' ' + m);
        seen.add(x + '|' + m);
        negs.concat(own).forEach((n) => { if (words(x).includes(words(n))) bad.push(k + ' ' + g + ': „' + x + '” blocked by the negative „' + n + '”'); });
      }));
      if (w.exact.length + w.phrase.length < 8) bad.push(k + ' ' + g + ': few keywords');
      ad(k + ' ' + g, Object.assign({ g }, G.ad), k, false);
      if (G.bf) ad(k + ' ' + g + ' (discount)', Object.assign({ g }, G.bf), k, true);
      (G.co || []).forEach((t) => copy(k + ' ' + g + ' callout', tx(t, k), 25, { laser: g === 'epil' }));
    }
    negs.forEach((n) => { if (!/^[a-z0-9ăâîșț ]+$/.test(n) || n.length > 80) bad.push(k + ' negative „' + n + '”'); });
    ['gratis', 'gratuit', 'curs', 'cursuri', 'job', 'angajare', 'aparat', 'vanzare', 'second hand', 'forum', 'tiroida', CITIES[k].other].forEach((n) => { if (!negs.includes(n)) bad.push(k + ': „' + n + '” not kept out'); });
    if (negs.includes('epilare') === groupsIn(k).includes('epil')) bad.push(k + ': the negative „epilare” where there is a laser, or none where there is not');
    GP.BUYERS.map((b) => fill(b, k)).forEach((b) => negs.forEach((n) => { if (words(b).includes(words(n))) bad.push(k + ': the buyer search „' + b + '” blocked by „' + n + '”'); }));
    // next to the ads
    SL.forEach((s) => { copy(k + ' sitelink', tx(s.t, k), 25, { cases: true }); [s.d1, s.d2].forEach((x) => copy(k + ' sitelink line', tx(x, k), 35, { cases: true })); });
    if (uniq(SL.map((s) => slUrl(s, k))).length !== SL.length) bad.push(k + ': two sitelinks to one page');
    CO.forEach((t) => copy(k + ' callout', tx(t, k), 25, {}));
    if (SNIP[k].length < 3 || SNIP[k].length > 10 || SNIP[k].some((x) => [...x].length > 25)) bad.push(k + ': snippet');
    if (k !== 'tm' && SNIP[k].some((x) => /epil|laser/i.test(x))) bad.push(k + ': the laser in the list');
    // the call button: the clinic's asset of gads-call-2026-12-03, its number
    { const ops0 = GX.callOps(), i = Number(/:(\d+)\}$/.exec(callRef(k))[1]), c = ops0[i] && ops0[i].assetOperation && ops0[i].assetOperation.create.callAsset;
      if (!c || !/^0\d{3} \d{3} \d{3}$/.test(c.phoneNumber) || ops0.filter((o) => o.assetOperation && o.assetOperation.create.callAsset).length !== Object.keys(CITIES).length) bad.push(k + ': the call asset'); }
    // the discount: its ads in the groups of the campaign job, paused at its end, all of them and nothing else; the promotion
    const b = bfOps(k, bfSnap()), a = afterOps(k), nAds = b.filter((o) => o.adGroupAdOperation).length;
    if (!nAds || a.length !== nAds) bad.push(k + ': ' + a.length + ' of ' + nAds + ' discount ads paused at its end');
    a.forEach((o) => { const i = Number(/:(\d+)\}$/.exec(o.adGroupAdOperation.update.resourceName)[1]); if (!b[i] || !b[i].adGroupAdOperation) bad.push(k + ': the end pauses what is not a discount ad'); });
    b.filter((o) => o.adGroupAdOperation).forEach((o) => { const r = /^\{made:([\w.-]+):(\d+)\}$/.exec(o.adGroupAdOperation.create.adGroup); if (!r || r[1] !== JOB(k) || !ops[Number(r[2])].adGroupOperation) bad.push(k + ': a discount ad not in a group of ' + JOB(k)); });
    if (bfOps(k, AFTER).length) bad.push(k + ': the discount job still makes something after the discount');
    const pr = b.map((o) => o.assetOperation && o.assetOperation.create.promotionAsset).find(Boolean);
    if (!pr || [...pr.promotionTarget].length > 20 || pr.endDate !== '2026-12-06' && roDay(bfEnd()) === '2026-12-06') bad.push(k + ': the promotion ' + JSON.stringify(pr || {}));
    if (pr) copy(k + ' promotion', pr.promotionTarget, 20, { bf: true });
    if (S.BF.pct !== 50) bad.push('the discount is not 50% any more: the discount lines say -50%');
    show(JOB(k)).concat(show(BF_JOB(k))).forEach((x) => { if (/[–—]/.test(x) || /\{/.test(x)) bad.push(k + ' card line: ' + x); });
  }
  return bad;
}

module.exports = { promoAgainOps, DAY, BUDGET, RADIUS_KM, CLINIC, NAME, JOB, BF_JOB, AFTER_JOB, GROUPS, SL, CO, SNIP, PROMO, groupsIn, campNeg, mainOps, mainAt, bfOps, afterOps, show, jobs, groupOfRef, cityOfName, callRef, check };
