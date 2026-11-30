// Google Ads, the search campaigns (the owner, 30.11: „acoperi și partea de proceduri… și partea de probleme efective,
// slăbit / piele lăsată / riduri… și desigur și numele nostru… cu titluri care să te facă să apeși pe link și cu pagina
// corectă pentru cel mai mare conversion rate”). One campaign per clinic (TM and AR apart, his rule), Google Search only,
// people in or near the city, created PAUSED: they start with his „da” on the budget and the card in the account.
//  - Ad groups by what she searches: the problem (fat that stays, a double chin, loose skin, wrinkles, cellulite) lands on
//    the problem's page; the procedure (HIFU, Liposonix, Red Sculpt, 40K Slim, EMS) on its product page with the buy card;
//    our name on the home page. ?oras= picks the clinic on the site.
//  - The words: what the treatments do, „fără ace”, „fără operație”, the clinic, the real Google rating (5,0, 300+). No
//    prices (they move with Admin → Oferte and the online discount), no promised kilos, no capitals shouting, no „!” in
//    titles (Google's rules). New copy says Red Sculpt and 40K Slim (the owner's names), never the old ones; the old ones
//    stay only as searched words.
//  - Bidding: Maximize clicks with a 3 lei ceiling while the account has no conversions; Maximize conversions once it has.
// gsearch(city) → the job's mutate operations (customers/{cid}/… with temporary ids; the script or the API fills {cid}).

const SITE = 'https://www.centrul360.com';
const C = (s) => s; // a marker: the text below is ad copy (lengths checked in check())

// the clinics: a point and a radius (the city and its suburbs), the address for the copy
const CITIES = {
  tm: { name: 'Timișoara', slug: 'timisoara', addr: 'Str. Bucegi 7', lat: 45.7537, lng: 21.2257, km: 20, budget: 50, other: 'arad' },
  ar: { name: 'Arad', slug: 'arad', addr: 'Str. Ioan Alexandru', lat: 46.1866, lng: 21.3123, km: 20, budget: 30, other: 'timisoara' },
};

// what doesn't buy: free, jobs, devices, home remedies, other cities, other treatments
const NEGATIVES = ['gratuit', 'gratis', 'curs', 'cursuri', 'acreditare', 'job', 'angajare', 'locuri de munca', 'salariu', 'aparat', 'aparate', 'vand', 'vanzare',
  'second hand', 'olx', 'emag', 'acasa', 'la domiciliu', 'dieta', 'regim', 'retete', 'exercitii', 'sala', 'fitness', 'pastile', 'ceai', 'crema', 'creme', 'ser',
  'ulei', 'wikipedia', 'ce este', 'ce inseamna', 'pareri forum', 'efecte secundare', 'contraindicatii', 'pericol', 'periculos', 'cancer', 'bucuresti', 'cluj',
  'oradea', 'iasi', 'brasov', 'constanta', 'sibiu', 'craiova', 'deva', 'resita', 'lugoj', 'chirurg', 'chirurgie', 'spital', 'filler', 'acid hialuronic',
  'mezoterapie', 'laser co2', 'epilare'];
const NEG_EXACT = ['botox', 'botox pret'];

// the ad groups; {C} = the city, {A} = the address. kw: phrase match; exact: exact match. only: the clinics that do it.
const GROUPS = [
  { key: 'hifu-gusa', name: 'HIFU gușă', path: 'tratament-hifu', p1: 'hifu-gusa',
    kw: ['hifu gusa', 'hifu barbie', 'barbie dubla', 'gusa tratament', 'tratament gusa', 'tratament barbie dubla', 'scapa de gusa', 'scapa de barbia dubla', 'gusa fara operatie',
      'eliminare gusa', 'lipoliza barbie', 'hifu gat', 'hifu {c}'],
    h: ['HIFU Gușă în {C}', 'Scapă de Bărbia Dublă', 'Bărbie Dublă Fără Operație', 'O Singură Ședință de HIFU', 'Contur Definit, Fără Ace', 'Te Întorci la Treabă Imediat'],
    d: ['HIFU pentru gușă și bărbie dublă: o singură ședință, fără ace, fără operație.'] },
  { key: 'lifting', name: 'Lifting și piele lăsată (față)', path: 'tratament-hifu-full-face', p1: 'lifting',
    kw: ['hifu fata', 'hifu facial', 'hifu full face', 'lifting fara operatie', 'lifting facial', 'lifting nechirurgical', 'piele lasata fata', 'ten lasat', 'obraji lasati',
      'lifting hifu', 'contur facial', 'fata lasata'],
    h: ['HIFU Full Face în {C}', 'Lifting Fără Operație', 'Piele Mai Fermă, Fără Ace', 'Ten Lăsat? Lifting cu HIFU', 'Colagen Nou, Contur Ferm', 'Fără Timp de Recuperare'],
    d: ['HIFU Full Face strânge pielea lăsată din interior, fără ace, fără bisturiu, fără pauză.', 'Colagenul nou se formează în săptămânile de după ședință. Rezultat natural, nu tras.'] },
  { key: 'riduri', name: 'Riduri', path: 'riduri-linii-fine', p1: 'riduri',
    kw: ['tratament riduri', 'tratament antirid', 'riduri fata', 'eliminare riduri', 'riduri fara injectii', 'riduri fara botox', 'linii fine', 'riduri frunte', 'riduri ochi',
      'laba gastei', 'ten matur'],
    h: ['Tratament Riduri {C}', 'Riduri Fără Injecții', 'Când Cremele Nu Mai Ajung', 'HIFU și BioLifting', 'Ten Mai Ferm, Fără Ace', 'Fără Timp de Recuperare'],
    d: ['Ridurile și liniile fine tratate cu HIFU sau BioLifting, fără ace și fără injecții.', 'Colagenul se reface în timp și rezultatul ține. Vezi cazuri reale înainte și după.'] },
  { key: 'grasime', name: 'Slăbire localizată', path: 'grasime-localizata', p1: 'slabire',
    kw: ['slabire burta', 'slabire localizata', 'grasime abdominala', 'grasime localizata', 'grasime burta', 'burta fara operatie', 'scapa de burta', 'scapa de grasime',
      'slabire fara efort', 'tratament slabire', 'remodelare corporala', 'reducere grasime', 'slabire solduri', 'slabire coapse', 'colaci de grasime', 'hifu corporal', 'hifu burta'],
    h: ['Slăbire Localizată {C}', 'Grăsimea Care Nu Pleacă', 'Fără Diete Stricte, Fără Efort', 'Burtă Mai Plată, Fără Operație', 'Liposonix, 40K Slim, HIFU', 'Aparatul Lucrează Pentru Tine'],
    d: ['Pentru grăsimea de pe burtă, șolduri și coapse care nu cedează la dietă și sport.', 'Ultrasunete care țintesc doar grăsimea. Fără ace, fără operație, fără pauză.'] },
  { key: 'liposonix', name: 'Liposonix', path: 'tratament-liposonix', p1: 'liposonix',
    kw: ['liposonix', 'liposonix pret', 'liposuctie fara operatie', 'lipoliza ultrasunete', 'ultrasunete focalizate', 'lipoliza fara operatie'],
    h: ['Liposonix în {C}', 'Liposucție Fără Operație', 'Ultrasunete pe Grăsime', 'Burta și Talia, Fără Ace', 'Fără Timp de Recuperare'],
    d: ['Liposonix: ultrasunete focalizate pe grăsimea de pe burtă și talie, fără operație.'] },
  { key: 'celulita', name: 'Celulită', path: 'celulita', p1: 'celulita',
    kw: ['tratament celulita', 'celulita', 'scapa de celulita', 'celulita coapse', 'celulita fese', 'anticelulitic', 'tratament anticelulitic', 'coaja de portocala'],
    h: ['Tratament Celulită {C}', 'Piele Netedă, Nu Coajă', 'Red Sculpt și 40K Slim', 'Coapse și Fese Mai Netede', 'Fără Efort, Fără Ace'],
    d: ['Celulita de pe coapse și fese, tratată cu Red Sculpt și 40K Slim. Fără ace, fără efort.'] },
  { key: 'red-sculpt', name: 'Red Sculpt (piele lăsată, corp)', path: 'tratament-radiofrecventa', p1: 'red-sculpt',
    kw: ['radiofrecventa corporala', 'radiofrecventa', 'red sculpt', 'piele lasata abdomen', 'piele lasata brate', 'piele lasata dupa slabire', 'fermitate piele', 'piele flasca',
      'tratament piele lasata'],
    h: ['Red Sculpt în {C}', 'Piele Fermă pe Burtă și Brațe', 'Piele Lăsată După Slăbire?', 'Fermitate Fără Ace', 'Fără Timp de Recuperare'],
    d: ['Red Sculpt strânge pielea lăsată de pe burtă, brațe și coapse. Fără ace, fără pauză.'] },
  { key: '40k-slim', name: '40K Slim', path: 'tratament-cavitatie', p1: '40k-slim',
    kw: ['cavitatie', 'cavitatie pret', 'cavitatie burta', 'ultrasunete cavitatie', '40k slim', 'lipocavitatie'],
    h: ['40K Slim în {C}', 'Ultrasunete 40K pe Grăsime', 'Talie Mai Subțire, Fără Ace', 'Burtă și Coapse Remodelate'],
    d: ['40K Slim: ultrasunete de 40 kHz pentru grăsimea localizată de pe burtă și coapse.'] },
  { key: 'ems', name: 'EMS (tonifiere)', path: 'tratament-ems', p1: 'ems', only: ['tm'],
    kw: ['ems', 'electrostimulare', 'electrostimulare musculara', 'tonifiere musculara', 'tonifiere fesieri', 'tonifiere abdomen', 'emsculpt', 'emslim'],
    h: ['EMS în {C}', '20.000 de Contracții', 'Zero Efort, Mușchi Tonifiați', 'Tonifiere Fără Sală', 'Fese și Abdomen Tonifiate'],
    d: ['EMS face 20.000 de contracții într-o ședință. Tu stai întinsă, mușchii lucrează.'] },
  { key: 'brand', name: 'Centrul360 (numele)', path: '', p1: 'oferte',
    kw: ['centrul360', 'centrul 360', 'centru 360', 'centrul360 {c}', 'centrul 360 {c}'], exact: ['centrul360'],
    h: ['Centrul360 {C}', 'Site Oficial Centrul360', 'Ofertele Centrul360', 'Clinica Ta din {C}'],
    d: ['Medicină estetică non-invazivă în {C}: HIFU, Liposonix, Red Sculpt și altele.'] },
];
// in every ad of the clinic, after the group's own lines (Google mixes them; 15 titles and 4 descriptions at most)
const H_ALL = ['Clinica Centrul360 {C}', 'Nota 5,0 pe Google', 'Peste 300 de Recenzii', 'Fără Ace, Fără Operație', 'Rezervă Online în 2 Minute', 'Rezultate Reale Înainte/După',
  'Reducere la Plata Online', 'Alegi Ziua și Ora pe Site', 'Clinică Non-Invazivă'];
const D_ALL = ['Rezultate reale de la clientele noastre. Nota 5,0 pe Google, peste 300 de recenzii.',
  'Alegi ziua și ora direct pe site și primești reducere când plătești online.', 'Clinica Centrul360 din {C}, {A}. Te întorci la treabă în aceeași zi.'];
const SITELINKS = [
  { t: 'Toate Ofertele', d1: 'Tratamente și prețuri', d2: 'Reducere la plata online', path: 'oferte' },
  { t: 'HIFU Gușă', d1: 'O singură ședință, fără ace', d2: 'Contur definit al bărbiei', path: 'tratament-hifu' },
  { t: 'Liposonix', d1: 'Ultrasunete pe grăsime', d2: 'Burtă și talie, fără ace', path: 'tratament-liposonix' },
  { t: 'Clinica din {C}', d1: '{A}', d2: 'Nota 5,0 pe Google', path: '{c}' },
];
const CALLOUTS = ['Fără Ace', 'Fără Operație', 'Nota 5,0 pe Google', 'Rezervare Online', 'Plată Online cu Cardul', 'Fără Timp de Recuperare'];

const fill = (s, k) => String(s).split('{C}').join(CITIES[k].name).split('{c}').join(CITIES[k].slug).split('{A}').join(CITIES[k].addr);
const url = (path, k) => SITE + '/' + fill(path, k) + (fill(path, k) === CITIES[k].slug ? '' : '?oras=' + CITIES[k].slug);
// Google's limits; a longer line fails the whole job, so it is caught here first
const LIMITS = { h: 30, d: 90, path: 15, sl: 25, sld: 35, co: 25 };
const uniq = (a) => [...new Set(a)];

function gsearch(k) {
  const c = CITIES[k];
  if (!c) throw new Error('gads-plan: unknown city ' + k);
  const R = (type, id) => 'customers/{cid}/' + type + '/' + id;
  let tmp = -1;
  const next = () => tmp--;
  const ops = [];
  const budget = next(), camp = next();
  ops.push({ campaignBudgetOperation: { create: { resourceName: R('campaignBudgets', budget), name: 'C360 · ' + k.toUpperCase() + ' · Căutare · buget', amountMicros: String(c.budget * 1e6), deliveryMethod: 'STANDARD', explicitlyShared: false } } });
  ops.push({ campaignOperation: { create: { resourceName: R('campaigns', camp), name: 'C360 · ' + k.toUpperCase() + ' · Căutare', status: 'PAUSED', advertisingChannelType: 'SEARCH',
    campaignBudget: R('campaignBudgets', budget), targetSpend: { cpcBidCeilingMicros: '3000000' },
    networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
    geoTargetTypeSetting: { positiveGeoTargetType: 'PRESENCE', negativeGeoTargetType: 'PRESENCE' },
    containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING' } } });
  // where: the clinic's city and its suburbs, people who are there
  ops.push({ campaignCriterionOperation: { create: { campaign: R('campaigns', camp), proximity: { geoPoint: { latitudeInMicroDegrees: Math.round(c.lat * 1e6), longitudeInMicroDegrees: Math.round(c.lng * 1e6) },
    radius: c.km, radiusUnits: 'KILOMETERS' } } } });
  uniq(NEGATIVES.concat([c.other])).forEach((w) => ops.push({ campaignCriterionOperation: { create: { campaign: R('campaigns', camp), negative: true, keyword: { text: w, matchType: 'PHRASE' } } } }));
  NEG_EXACT.forEach((w) => ops.push({ campaignCriterionOperation: { create: { campaign: R('campaigns', camp), negative: true, keyword: { text: w, matchType: 'EXACT' } } } }));
  for (const g of GROUPS.filter((x) => !x.only || x.only.includes(k))) {
    const ag = next();
    ops.push({ adGroupOperation: { create: { resourceName: R('adGroups', ag), name: g.name, campaign: R('campaigns', camp), status: 'ENABLED', type: 'SEARCH_STANDARD' } } });
    uniq(g.kw.map((w) => fill(w, k))).forEach((w) => ops.push({ adGroupCriterionOperation: { create: { adGroup: R('adGroups', ag), status: 'ENABLED', keyword: { text: w, matchType: 'PHRASE' } } } }));
    (g.exact || []).forEach((w) => ops.push({ adGroupCriterionOperation: { create: { adGroup: R('adGroups', ag), status: 'ENABLED', keyword: { text: fill(w, k), matchType: 'EXACT' } } } }));
    const heads = uniq(g.h.concat(H_ALL).map((x) => fill(x, k))).slice(0, 15);
    const descs = uniq(g.d.concat(D_ALL).map((x) => fill(x, k))).slice(0, 4);
    ops.push({ adGroupAdOperation: { create: { adGroup: R('adGroups', ag), status: 'ENABLED', ad: { finalUrls: [url(g.path, k)],
      responsiveSearchAd: { headlines: heads.map((text) => ({ text })), descriptions: descs.map((text) => ({ text })), path1: g.p1, path2: c.slug } } } } });
  }
  for (const s of SITELINKS) {
    const a = next();
    ops.push({ assetOperation: { create: { resourceName: R('assets', a), finalUrls: [url(s.path, k)], sitelinkAsset: { linkText: fill(s.t, k), description1: fill(s.d1, k), description2: fill(s.d2, k) } } } });
    ops.push({ campaignAssetOperation: { create: { campaign: R('campaigns', camp), asset: R('assets', a), fieldType: 'SITELINK' } } });
  }
  for (const t of CALLOUTS) {
    const a = next();
    ops.push({ assetOperation: { create: { resourceName: R('assets', a), calloutAsset: { calloutText: t } } } });
    ops.push({ campaignAssetOperation: { create: { campaign: R('campaigns', camp), asset: R('assets', a), fieldType: 'CALLOUT' } } });
  }
  return ops;
}

// the conversions Google should optimize for: a paid order on the site (with its sum) and a booking made on the site
function conversions() {
  const R = (id) => 'customers/{cid}/conversionActions/' + id;
  return [
    { conversionActionOperation: { create: { resourceName: R(-1), name: 'Cumpărare online (site)', type: 'WEBPAGE', category: 'PURCHASE', status: 'ENABLED', countingType: 'MANY_PER_CLICK',
      valueSettings: { defaultValue: 0, alwaysUseDefaultValue: false, defaultCurrencyCode: 'RON' }, clickThroughLookbackWindowDays: 30, viewThroughLookbackWindowDays: 1, primaryForGoal: true } } },
    { conversionActionOperation: { create: { resourceName: R(-2), name: 'Programare pe site', type: 'WEBPAGE', category: 'BOOK_APPOINTMENT', status: 'ENABLED', countingType: 'ONE_PER_CLICK',
      valueSettings: { defaultValue: 0, alwaysUseDefaultValue: false, defaultCurrencyCode: 'RON' }, clickThroughLookbackWindowDays: 30, viewThroughLookbackWindowDays: 1, primaryForGoal: true } } },
  ];
}

// every text against Google's limits (throws with the first one too long); used before publishing a job
function check() {
  const bad = [];
  const len = (s) => [...String(s)].length;
  for (const k of Object.keys(CITIES)) {
    for (const g of GROUPS.filter((x) => !x.only || x.only.includes(k))) {
      const heads = uniq(g.h.concat(H_ALL).map((x) => fill(x, k)));
      if (heads.length < 3) bad.push(k + ' ' + g.key + ': fewer than 3 titles');
      heads.forEach((h) => { if (len(h) > LIMITS.h) bad.push(k + ' ' + g.key + ' title ' + len(h) + ': ' + h); if (/!/.test(h)) bad.push(k + ' ' + g.key + ' title has !: ' + h); });
      uniq(g.d.concat(D_ALL).map((x) => fill(x, k))).forEach((d) => { if (len(d) > LIMITS.d) bad.push(k + ' ' + g.key + ' description ' + len(d) + ': ' + d); });
      [g.p1, CITIES[k].slug].forEach((p) => { if (len(p) > LIMITS.path) bad.push(k + ' ' + g.key + ' path ' + p); });
    }
    SITELINKS.forEach((s) => { if (len(fill(s.t, k)) > LIMITS.sl) bad.push('sitelink ' + fill(s.t, k)); [s.d1, s.d2].forEach((x) => { if (len(fill(x, k)) > LIMITS.sld) bad.push('sitelink line ' + fill(x, k)); }); });
  }
  CALLOUTS.forEach((t) => { if (len(t) > LIMITS.co) bad.push('callout ' + t); });
  return bad;
}

module.exports = { CITIES, GROUPS, NEGATIVES, gsearch, conversions, check, url, C };
