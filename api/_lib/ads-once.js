// One-off budget changes the owners asked for, done once by the automations' clock (api/automation-tick.js) and then
// never again; the guard (api/_lib/ads-guard.js) keeps its own rules and watches these campaigns like any other.
//   24.10: Timișoara has more bookings than room (done the same day: 7 campaigns -40%); Arad has room, so its LipoSonix /
//   gușă campaigns get +30% (at most 150 lei a day).
// data/ads-once.json: { done: { <job id>: <when> }, log: [{ job, at, campaignId, campaignName, budgetId, from, to }] }
// A NEW AD waits for the owner's yes (the owner, 2.12): give its job `transit: true` and it shows in Admin → Transit
// reclame; nothing of it is made before he approves, a rejected ad is never made, and what he approved is made by the
// 5-minute clock (api/ads-site-tick.js) within 5 minutes. The exact shape and the rules: api/_lib/ads-transit.js (the top
// of the file).

const crypto = require('crypto');
const { readJSON, writeJSON, readJSONTagged, writeJSONIf, createOnce } = require('./store');
const { loadConnection } = require('./facebook');
const ads = require('./meta-ads');
const AC = require('./ads-cache');
const { notifyMany } = require('./notify');

const KEY = 'data/ads-once.json';
// the two „Rezultate · site” campaigns of 23.11 (George): the city's name over one of the two best real cases of the
// homepage (05 Liposonix șolduri, 24 HIFU gât), the same two in both cities (both treatments are done in both clinics)
const SITE_CAMPAIGNS = [
  { name: 'C360 · TM · Rezultate · site', utm: 'c360-tm-rezultate-site', city: 'Timișoara', budget: 50, ads: [
        { name: 'TM · Liposonix șolduri · caz 05', image: 'rezultate-tm-solduri.jpg',
          text: 'TIMIȘOARA! Uite cum poți obține un asemenea rezultat fără operație și fără diete stricte, chiar dacă sala nu te-a ajutat până acum.\n\n' +
            '✅ O singură ședință de Liposonix. Poza e reală, făcută la noi în clinică.\n' +
            '✅ Stai întinsă, iar ultrasunetele lucrează pe grăsimea de pe șolduri. Tu nu faci niciun efort.\n' +
            '✅ 2 zone la preț de una: 640 lei în loc de 1.280, de Black Friday.\n\n' +
            'Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\nAlege-ți ziua pe site, durează câteva secunde.\n👉 centrul360.com\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['TALIE MAI DEFINITĂ, FĂRĂ OPERAȚIE 👉', 'SE VEDE DIN PRIMA ȘEDINȚĂ ⏰💨', '2 ZONE LA PREȚ DE UNA 👉'], description: '5,0 pe Google, peste 300 de recenzii' },
        { name: 'TM · HIFU gât · caz 24', image: 'rezultate-tm-gat.jpg',
          text: 'TIMIȘOARA! Uite cum poți avea un gât mai neted, fără ace și fără operație, chiar dacă până acum cremele n-au ajutat.\n\n' +
            '✅ O singură ședință de HIFU. Poza e reală, făcută la noi în clinică.\n' +
            '✅ Ultrasunete care strâng pielea. Te întorci la treburile tale în aceeași zi.\n' +
            '✅ Cu Cardul de Sărbători plătești 990 lei și primești 2.500 lei în tratamente.\n\n' +
            'Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\nIntră pe site și vezi ce ți se potrivește.\n👉 centrul360.com\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['GÂT MAI NETED, FĂRĂ ACE 👉', 'REZULTAT DUPĂ O ȘEDINȚĂ ⏰💨', 'PLĂTEȘTI 990 LEI, PRIMEȘTI 2.500 👉'], description: 'Consultația e gratuită' },
  ] },
  { name: 'C360 · AR · Rezultate · site', utm: 'c360-ar-rezultate-site', city: 'Arad', budget: 50, ads: [
        { name: 'AR · Liposonix șolduri · caz 05', image: 'rezultate-ar-solduri.jpg',
          text: 'ARAD! Uite cum poți avea o talie mai definită fără operație și fără efort, chiar dacă ai încercat deja diete și sală.\n\n' +
            '✅ O singură ședință de Liposonix. Poza e reală, făcută la noi în clinică.\n' +
            '✅ Stai întinsă, iar ultrasunetele lucrează pe grăsimea de pe șolduri. Fără ace. Te întorci la treburile tale în aceeași zi.\n' +
            '✅ 2 zone la preț de una: 640 lei în loc de 1.280, de Black Friday.\n\n' +
            'Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\nAlege-ți ziua pe site, durează câteva secunde.\n👉 centrul360.com\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['TALIE MAI DEFINITĂ, FĂRĂ EFORT 👉', 'REZULTAT DUPĂ O ȘEDINȚĂ ⏰💨', '640 LEI ÎN LOC DE 1.280 👉'], description: '5,0 pe Google, peste 300 de recenzii' },
        { name: 'AR · HIFU gât · caz 24', image: 'rezultate-ar-gat.jpg',
          text: 'ARAD! Uite cum poți obține un asemenea rezultat la gât, fără operație și fără ace, chiar dacă ai crezut că ridurile de acolo nu mai pleacă.\n\n' +
            '✅ O singură ședință de HIFU. Poza e reală, făcută la noi în clinică.\n' +
            '✅ Ultrasunete care strâng pielea. Te întorci la treburile tale în aceeași zi.\n' +
            '✅ Cu Cardul de Sărbători plătești 990 lei și primești 2.500 lei în tratamente.\n\n' +
            'Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\nIntră pe site și vezi ce ți se potrivește.\n👉 centrul360.com\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['GÂT MAI NETED, FĂRĂ OPERAȚIE 👉', 'SE VEDE DIN PRIMA ȘEDINȚĂ ⏰💨', 'PLĂTEȘTI 990 LEI, PRIMEȘTI 2.500 👉'], description: 'Consultația e gratuită' },
  ] },
];
// the reel „Nu promitem. Îți arătăm.” of Conținut: its clean video (no music) and its cover, public links (api/content-file.js)
const REEL_ARATAM = { url: 'https://admin.centrul360.com/api/content-file?i=dd7a54f3-7464-4cd7-adb8-2e903006f48d&n=clean.mp4', thumb: 'https://admin.centrul360.com/api/content-file?i=dd7a54f3-7464-4cd7-adb8-2e903006f48d&n=cover.jpg' };
// 23.11 ~22:50, George: the Card de Sărbători straight from the ads, ONLY Timișoara: one campaign of two ads (A/B, as
// „Rezultate · site”; a third, C, 23.11 ~23:00), Purchase on the site's pixel, men and women 28-58, Timișoara 8 km, no lookalike, 100 lei a day, to
// the home page (its card block, 990 chosen on every visit). A: the picture of the 990 card's WhatsApp message (template
// v4), as it is; B: the same picture with the cards on sale fanned in place of the one card (its headline: George picks);
// C: each card on its own, with what paying online adds (the site's words). In JOBS since George's go
// (23.11 ~23:20); the first version (TM and AR, 50 lei, to the card page) made only TM, paused (card-site-v1-off)
const CARD_SITE = { id: 'card-site-tm-2026-11-23', why: 'Cardul de Sărbători direct din reclame: TM, 3 reclame, 100 lei/zi', site: {
  // 23.11 ~23:20, George: traffic (landing page views), the pixel tracked on each ad; each ad its own utm_content and
  // Meta's ad id in the link (c360_ad)
  pixelId: '2276074362800484', goal: 'views', urlTags: 'c360_ad={{ad.id}}', cta: 'SHOP_NOW', ages: [28, 58],
  campaigns: [{ name: 'C360 · TM · Card · site', utm: 'card-tm', city: 'Timișoara', radiusKm: 8, everyone: true, budget: 100,
    adsetName: 'Timișoara 8 km · femei și bărbați 28-58', ads: [
      { name: 'C360 · TM · Card 990 · WhatsApp', image: 'card-990-wa.jpg', utmContent: 'card-a',
        text: 'TIMIȘOARA! 🎁 Cum să ai 2.500 lei în tratamente 💆‍♀️ fără să plătești prețul întreg, chiar dacă nu știi încă ce tratament vrei.\n\n' +
          '✅ Plătești 990 lei și primești 2.500 lei în tratamente 💳\n' +
          '✅ Valabil până pe 30.06.2027, la orice tratament din lista de prețuri 💆‍♀️\n' +
          '✅ Plătești online, pe site, și primești o ședință de BioLifting cadou ✨ și acces în Clubul 360\n\n' +
          '🔥 Au mai rămas doar 4 carduri.\n' +
          '🗓️ Până pe 24 decembrie.\n\n' +
          '👉 Ia-ți cardul acum, pe site:\ncentrul360.com\n📍 Timișoara',
        headlines: ['PLĂTEȘTI 990 LEI, PRIMEȘTI 2.500 LEI 👉', 'AU MAI RĂMAS DOAR 4 CARDURI ⏰💨', 'BIOLIFTING CADOU LA PLATA ONLINE 👉'], description: 'Valabil până pe 30.06.2027' },
      { name: 'C360 · TM · Card 990 · mai multe carduri', image: 'card-990-evantai.jpg', utmContent: 'card-b',
        text: 'TIMIȘOARA! 🎁 Cum să faci un cadou de 2.500 lei în tratamente 💆‍♀️ fără să plătești prețul întreg, chiar dacă nu știi încă ce i-ar plăcea.\n\n' +
          '✅ Plătești 990 lei și primești 2.500 lei în tratamente, pentru tine sau cadou 🎄\n' +
          '✅ Altă sumă? Plătești 490 lei și primești 1.000 lei, sau cardul VIP: plătești 9.900 lei și primești 30.000 lei 💎\n' +
          '✅ Plătești online, pe site, și primești o ședință de BioLifting cadou ✨ la cardurile de 490 și 990 lei 💳\n\n' +
          '🔥 Au mai rămas doar 4 carduri.\n' +
          '🗓️ Până pe 24 decembrie. Valabil până pe 30.06.2027.\n\n' +
          '👉 Alege-ți cardul pe site:\ncentrul360.com\n📍 Timișoara',
        headlines: ['PLĂTEȘTI 990 LEI, PRIMEȘTI 2.500 LEI 👉', 'AU MAI RĂMAS DOAR 4 CARDURI ⏰💨', 'ALEGE CARDUL: PLĂTEȘTI 490, PRIMEȘTI 1.000 👉'], description: 'Valabil până pe 30.06.2027' },
      { name: 'C360 · TM · Card · fiecare card', image: 'card-trei-c.jpg', utmContent: 'card-c',
        text: 'TIMIȘOARA! 🎁 Cum să primești de până la 3 ori mai mult în tratamente 💆‍♀️ fără să plătești prețul întreg, chiar dacă nu știi încă ce tratament vrei.\n\n' +
          '✅ Plătești 490 lei și primești 1.000 lei 💳\n' +
          '✅ Plătești 990 lei și primești 2.500 lei, cardul cel mai cumpărat 🎄\n' +
          '✅ Cardul VIP Transformarea 360: plătești 9.900 lei și primești 30.000 lei, pentru tine și cei dragi 💎\n\n' +
          '✨ La plata online, pe site: BioLifting cadou și Clubul 360 la cardurile de 490 și 990 lei; la cardul VIP, 10% reducere (8.910 lei) și Clubul 360.\n\n' +
          '🔥 Au mai rămas doar 4 carduri.\n' +
          '🗓️ Până pe 24 decembrie. Valabil până pe 30.06.2027.\n\n' +
          '👉 Alege-ți cardul pe site:\ncentrul360.com\n📍 Timișoara',
        headlines: ['ALEGE CARDUL: PLĂTEȘTI 990, PRIMEȘTI 2.500 👉', 'AU MAI RĂMAS DOAR 4 CARDURI ⏰💨', 'CARDUL VIP: PLĂTEȘTI 9.900, PRIMEȘTI 30.000 👉'], description: 'Valabil până pe 30.06.2027' },
    ] }] } };
// 23.11 ~23:30, George: the twin of CARD_SITE on a Facebook lead form, TM only: „C360 · TM · Card · formular”, leads,
// 100 lei a day, men and women 28-58, Timișoara 8 km, no lookalike, the same 3 pictures and texts (only the line to
// the form), SIGN_UP. Its form (form-card-tm, in JOBS: a form without ads is harmless): the old „Rezervă Cardul de
// Sărbători” copied (privacy, language, settings, kind 'card' so its leads go into the card's flow) with the cards on
// sale now (490, 990, VIP 9.900; 290 is no longer sold), no clinic question (Timișoara only, the form's city), and an
// ending to the home page's card block. HELD (outside JOBS) until George says go
const CARD_FORM_TM = { id: 'form-card-tm-2026-11-23', why: 'Formularul nou al cardului, Timișoara (490, 990, VIP), finalul pe site', formSite: {
  formId: '1134301339396504', name: 'Cardul de Sărbători · Timișoara · site', location: 'Timișoara',
  questions: [{ type: 'FULL_NAME' }, { type: 'PHONE' },
    { type: 'CUSTOM', key: 'ce_card_vrei', label: 'Ce card vrei?', options: [
      { value: 'Plătești 490 lei → primești 1.000 lei', key: 'card_490' },
      { value: 'Plătești 990 lei → primești 2.500 lei (cel mai cumpărat)', key: 'card_990' },
      { value: 'Card VIP: plătești 9.900 lei → primești 30.000 lei', key: 'card_9900' }] },
    { type: 'CUSTOM', key: 'pentru_cine_este', label: 'Pentru cine este?', options: [
      { value: 'Pentru mine', key: 'pentru_mine' }, { value: 'Cadou', key: 'cadou' }] }],
  // the site's words (v2 cs-card.js, cs-buy.js): 490 and 990 online: BioLifting cadou and Clubul 360; the VIP online:
  // 10% less and Clubul 360, no BioLifting
  page: { title: '⚠️ ÎNCĂ NU AI TERMINAT!', body: 'Mai ai un pas 👇 Plătește online acum și primești în plus o ședință de BioLifting cadou ✨ și acces în Clubul 360 (la cardul VIP, în loc de BioLifting: 10% reducere). Îți trimitem și pe WhatsApp linkul tău de plată.', button_type: 'VIEW_WEBSITE', button_text: 'PLĂTEȘTE ONLINE 👉',
    website_url: 'https://www.centrul360.com/?utm_source=facebook&utm_medium=leadform&utm_campaign=card-form-tm' } } };
const CARD_FORM = { id: 'card-form-tm-2026-11-23', why: 'Cardul de Sărbători pe formular: TM, 3 reclame, 100 lei/zi', site: {
  cta: 'SIGN_UP', ages: [28, 58],
  campaigns: [{ name: 'C360 · TM · Card · formular', city: 'Timișoara', radiusKm: 8, everyone: true, budget: 100, formJob: CARD_FORM_TM.id,
    adsetName: 'Timișoara 8 km · femei și bărbați 28-58', ads: [
      { name: 'C360 · TM · Card 990 · WhatsApp · formular', image: 'card-990-wa.jpg',
        text: 'TIMIȘOARA! 🎁 Cum să ai 2.500 lei în tratamente 💆‍♀️ fără să plătești prețul întreg, chiar dacă nu știi încă ce tratament vrei.\n\n' +
          '✅ Plătești 990 lei și primești 2.500 lei în tratamente 💳\n' +
          '✅ Valabil până pe 30.06.2027, la orice tratament din lista de prețuri 💆‍♀️\n' +
          '✅ Plătești online, pe site, și primești o ședință de BioLifting cadou ✨ și acces în Clubul 360\n\n' +
          '🔥 Au mai rămas doar 4 carduri.\n' +
          '🗓️ Până pe 24 decembrie.\n\n' +
          '👉 Completează formularul și îți trimitem cardul pe WhatsApp\ncentrul360.com\n📍 Timișoara',
        headlines: ['PLĂTEȘTI 990 LEI, PRIMEȘTI 2.500 LEI 👉', 'AU MAI RĂMAS DOAR 4 CARDURI ⏰💨', 'BIOLIFTING CADOU LA PLATA ONLINE 👉'], description: 'Valabil până pe 30.06.2027' },
      { name: 'C360 · TM · Card 990 · mai multe carduri · formular', image: 'card-990-evantai.jpg',
        text: 'TIMIȘOARA! 🎁 Cum să faci un cadou de 2.500 lei în tratamente 💆‍♀️ fără să plătești prețul întreg, chiar dacă nu știi încă ce i-ar plăcea.\n\n' +
          '✅ Plătești 990 lei și primești 2.500 lei în tratamente, pentru tine sau cadou 🎄\n' +
          '✅ Altă sumă? Plătești 490 lei și primești 1.000 lei, sau cardul VIP: plătești 9.900 lei și primești 30.000 lei 💎\n' +
          '✅ Plătești online, pe site, și primești o ședință de BioLifting cadou ✨ la cardurile de 490 și 990 lei 💳\n\n' +
          '🔥 Au mai rămas doar 4 carduri.\n' +
          '🗓️ Până pe 24 decembrie. Valabil până pe 30.06.2027.\n\n' +
          '👉 Completează formularul și îți trimitem cardul pe WhatsApp\ncentrul360.com\n📍 Timișoara',
        headlines: ['PLĂTEȘTI 990 LEI, PRIMEȘTI 2.500 LEI 👉', 'AU MAI RĂMAS DOAR 4 CARDURI ⏰💨', 'ALEGE CARDUL: PLĂTEȘTI 490, PRIMEȘTI 1.000 👉'], description: 'Valabil până pe 30.06.2027' },
      { name: 'C360 · TM · Card · fiecare card · formular', image: 'card-trei-c.jpg',
        text: 'TIMIȘOARA! 🎁 Cum să primești de până la 3 ori mai mult în tratamente 💆‍♀️ fără să plătești prețul întreg, chiar dacă nu știi încă ce tratament vrei.\n\n' +
          '✅ Plătești 490 lei și primești 1.000 lei 💳\n' +
          '✅ Plătești 990 lei și primești 2.500 lei, cardul cel mai cumpărat 🎄\n' +
          '✅ Cardul VIP Transformarea 360: plătești 9.900 lei și primești 30.000 lei, pentru tine și cei dragi 💎\n\n' +
          '✨ La plata online, pe site: BioLifting cadou și Clubul 360 la cardurile de 490 și 990 lei; la cardul VIP, 10% reducere (8.910 lei) și Clubul 360.\n\n' +
          '🔥 Au mai rămas doar 4 carduri.\n' +
          '🗓️ Până pe 24 decembrie. Valabil până pe 30.06.2027.\n\n' +
          '👉 Completează formularul și îți trimitem cardul pe WhatsApp\ncentrul360.com\n📍 Timișoara',
        headlines: ['ALEGE CARDUL: PLĂTEȘTI 990, PRIMEȘTI 2.500 👉', 'AU MAI RĂMAS DOAR 4 CARDURI ⏰💨', 'CARDUL VIP: PLĂTEȘTI 9.900, PRIMEȘTI 30.000 👉'], description: 'Valabil până pe 30.06.2027' },
    ] }] } };
// 24.11, George: „da publică, 100 lei pe zi”: the clinic's used Elysion Pro laser sold to beauty salons (B2B, not a
// treatment). Its own instant form (Higher intent, 4 questions + the salon's city, a call at the end; the portal's form
// builder asks 3 questions, a clinic and a WhatsApp ending, so this one is posted to the Page as it is), registered as
// kind 'b2b' with no offer and no city (api/_lib/fb-leads.js routes it by its name to the admins' „Aparate”): no
// welcome, no message to them.  Then one campaign (leads), one ad set (all of Romania, 25-60,
// everyone, Advantage+ audience and placements, 100 lei a day), one ad (the picture, 3 titles); made paused, switched
// on once the ad is there (ads.publish)
const ELYSION_TEXT = 'PROPRIETARI DE SALOANE DIN ROMÂNIA! Vindem laserul nostru de epilare definitivă Elysion Pro, folosit doar 6 luni: 94.900 lei.\n\n' +
  '✅ Laser cu diodă 810 nm, standardul pentru epilare definitivă\n' +
  '✅ Pentru toate tipurile de piele\n' +
  '✅ Producător european: Cocoon Medical (Spania)\n' +
  '✅ Răcire integrată, ședințe confortabile pentru cliente\n' +
  '✅ Gata de lucru din prima zi\n' +
  '✅ Oferim factură\n\n' +
  '🎁 Îți aducem GARANTAT primii 20 de clienți pe el\n' +
  '➕ Aparat HIFU, în valoare de 6.000 lei, inclus\n' +
  '➕ Aparat Liposonix, în valoare de 17.000 lei, inclus\n' +
  '➕ Mesopen Beauty One, în valoare de 3.000 lei, inclus\n' +
  '🚚 Livrare personală gratuită oriunde în țară\n\n' +
  'Un singur aparat. Când se vinde, anunțul dispare.\n\n' +
  '📞 Sună acum: 0726 088 115 sau completează formularul și te sunăm azi.';
const choices = (key, list) => list.map((value, k) => ({ value, key: key + '_' + (k + 1) }));
const ELYSION = { id: 'elysion-sale-2026-11-24', why: 'Vânzare laser Elysion Pro către saloane: formular nou, 100 lei/zi', b2b: {
  interest: 'Vânzare laser Elysion Pro',
  form: {
    name: 'Elysion Pro · vânzare · saloane',
    intro: { title: 'Laser Elysion Pro · 94.900 lei', text: 'Folosit doar 6 luni. Îți aducem GARANTAT primii 20 de clienți, plus aparat HIFU, Liposonix și Mesopen incluse. Livrare personală gratuită oriunde în țară. Răspunde la 4 întrebări și te sunăm azi.' },
    questions: [
      { type: 'CUSTOM', key: 'are_salon', label: 'Ai deja un salon sau o clinică?', options: choices('are_salon', ['Da, am salon sau clinică', 'Îmi deschid unul în curând', 'Nu, cumpăr pentru mine']) },
      { type: 'CUSTOM', key: 'face_epilare', label: 'Faceți deja epilare laser?', options: choices('face_epilare', ['Da, cu alt aparat', 'Nu încă, vreau să încep']) },
      { type: 'CUSTOM', key: 'cand_cumpara', label: 'Când vrei să cumperi?', options: choices('cand_cumpara', ['Luna asta', 'În 1-3 luni', 'Doar mă informez']) },
      { type: 'CUSTOM', key: 'cum_plateste', label: 'Cum ai plăti cei 94.900 lei?', options: choices('cum_plateste', ['Integral', 'Leasing sau credit', 'Încă nu știu']) },
      { type: 'CUSTOM', key: 'oras_salon', label: 'În ce oraș e salonul?' },
      { type: 'FULL_NAME' }, { type: 'PHONE' },
    ],
    ending: { title: 'Mulțumim! 🤍', body: 'Te sunăm azi să-ți spunem toate detaliile despre aparat și cum îți aducem primii 20 de clienți. Vrei să vorbim acum?', button_type: 'CALL_BUSINESS', button_text: 'Sună acum', business_phone_number: '+40726088115' },
  },
  campaign: { name: 'C360 · Vânzare laser Elysion Pro · formular', adsetName: 'România · 25-60 · saloane · Advantage+', adName: 'Elysion Pro · vânzare · saloane',
    budget: 100, ages: [25, 60], image: 'elysion-vanzare-4.jpg', cta: 'APPLY_NOW', text: ELYSION_TEXT,
    headlines: ['Laser Elysion Pro · 94.900 lei', '+ 20 de clienți garantați și 3 aparate cadou', 'Epilare laser pentru salonul tău, gata de lucru'],
    description: 'Folosit doar 6 luni · livrare gratuită în toată țara',
    // a hint for Advantage+ audience (Meta's own names, looked up in its targeting search; one not found is left out)
    interests: ['Beauty salon', 'Cosmetics', 'Aesthetics', 'Laser hair removal'], behaviors: ['Small business owners'] },
} };
// 25.11 ~23:30, George: „da”: the shop's Black Friday on the site, one campaign per city, 300 lei a day each, women 30-65+ on
// 8 km (as the running winners), the site's Purchase; 12 ads each (the 10 zones and the 2 general ones, the white style he
// chose), each its 4:5 and its 9:16 in the same ad, to the zone's product page (the zone and the city chosen) or to all the
// offers. No end: George decides when they stop (Friday 10:00 he is asked). Not judged on leads by the guard (no form):
// the hourly review stops an ad that spends with no sale, Meta then moves the money to the rest
const BF_SITE = [
 {
  "name": "C360 · TM · Black Friday · site",
  "utm": "c360-tm-bf-site",
  "city": "Timișoara",
  "budget": 300,
  "radiusKm": 8,
  "adsetName": "Timișoara 8 km · femei 30-65+",
  "ads": [
   {
    "name": "TM · HIFU Gușă · alb · v2",
    "image": "bf-tm-hifu-gusa.jpg",
    "story": "bf-tm-hifu-gusa-story.jpg",
    "path": "tratament-hifu?zona=gusa&oras=timisoara",
    "utmContent": "bf-hifu-gusa",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Gușă: 145 lei în loc de 290 lei.\n\n✅ Strânge pielea de sub bărbie\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU GUȘĂ LA 145 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · HIFU Gât · alb · v2",
    "image": "bf-tm-hifu-gat.jpg",
    "story": "bf-tm-hifu-gat-story.jpg",
    "path": "tratament-hifu?zona=gat&oras=timisoara",
    "utmContent": "bf-hifu-gat",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Gât: 145 lei în loc de 290 lei.\n\n✅ Strânge pielea lăsată a gâtului\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU GÂT LA 145 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · HIFU Contur · alb · v2",
    "image": "bf-tm-hifu-contur.jpg",
    "story": "bf-tm-hifu-contur-story.jpg",
    "path": "tratament-hifu?zona=contur-mandibular&oras=timisoara",
    "utmContent": "bf-hifu-contur",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Contur: 145 lei în loc de 290 lei.\n\n✅ Linia maxilarului mai clară\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU CONTUR LA 145 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · HIFU Pomeți · alb · v2",
    "image": "bf-tm-hifu-pometi.jpg",
    "story": "bf-tm-hifu-pometi-story.jpg",
    "path": "tratament-hifu?zona=pometi&oras=timisoara",
    "utmContent": "bf-hifu-pometi",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Pomeți: 145 lei în loc de 290 lei.\n\n✅ Aspect de lifting pe pomeți\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU POMEȚI LA 145 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · HIFU Frunte · alb · v2",
    "image": "bf-tm-hifu-frunte.jpg",
    "story": "bf-tm-hifu-frunte-story.jpg",
    "path": "tratament-hifu?zona=frunte&oras=timisoara",
    "utmContent": "bf-hifu-frunte",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Frunte: 145 lei în loc de 290 lei.\n\n✅ Aspect de lifting pe frunte, privire mai odihnită\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU FRUNTE LA 145 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · HIFU Full Face · alb · v2",
    "image": "bf-tm-hifu-full-face.jpg",
    "story": "bf-tm-hifu-full-face-story.jpg",
    "path": "tratament-hifu-full-face?oras=timisoara",
    "utmContent": "bf-hifu-full-face",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Full Face: 510 lei în loc de 1.020 lei.\n\n✅ Strânge pielea lăsată a feței\n✅ Frunte, obraji, linia maxilarului și gât\n✅ Fără bisturiu, fără recuperare\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU FULL FACE LA 510 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · BioLifting Full Face · alb · v2",
    "image": "bf-tm-biolifting-full-face.jpg",
    "story": "bf-tm-biolifting-full-face-story.jpg",
    "path": "tratament-biolifting-full-face?oras=timisoara",
    "utmContent": "bf-biolifting-full-face",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele la -50%, doar la plata online.\n\nBioLifting Full Face: 140 lei în loc de 280 lei.\n\n✅ Stimulează colagenul și elastina\n✅ Reduce ridurile fine\n✅ 30 de minute, fără ace, fără recuperare\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "BIOLIFTING FULL FACE LA 140 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ RECUPERARE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · Red Sculpt Abdomen · alb · v2",
    "image": "bf-tm-red-sculpt-abdomen.jpg",
    "story": "bf-tm-red-sculpt-abdomen-story.jpg",
    "path": "tratament-radiofrecventa?zona=abdomen&oras=timisoara",
    "utmContent": "bf-red-sculpt-abdomen",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele la -50%, doar la plata online.\n\nRed Sculpt Abdomen: 140 lei în loc de 280 lei.\n\n✅ Piele mai fermă pe abdomen\n✅ Stimulează colagenul și fermitatea\n✅ Fără ace, fără efort\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "RED SCULPT ABDOMEN LA 140 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ EFORT ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · Red Sculpt Coapse · alb · v2",
    "image": "bf-tm-red-sculpt-coapse.jpg",
    "story": "bf-tm-red-sculpt-coapse-story.jpg",
    "path": "tratament-radiofrecventa?zona=coapse&oras=timisoara",
    "utmContent": "bf-red-sculpt-coapse",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele la -50%, doar la plata online.\n\nRed Sculpt Coapse: 140 lei în loc de 280 lei.\n\n✅ Reduce aspectul de celulită\n✅ Stimulează colagenul și fermitatea\n✅ Fără ace, fără efort\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "RED SCULPT COAPSE LA 140 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ EFORT ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · Red Sculpt Brațe · alb · v2",
    "image": "bf-tm-red-sculpt-brate.jpg",
    "story": "bf-tm-red-sculpt-brate-story.jpg",
    "path": "tratament-radiofrecventa?zona=brate&oras=timisoara",
    "utmContent": "bf-red-sculpt-brate",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele la -50%, doar la plata online.\n\nRed Sculpt Brațe: 140 lei în loc de 280 lei.\n\n✅ Piele mai fermă pe brațe\n✅ Stimulează colagenul și fermitatea\n✅ Fără ace, fără efort\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "RED SCULPT BRAȚE LA 140 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ EFORT ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · Toate tratamentele · lista de prețuri · v2",
    "image": "bf-tm-toate-lista.jpg",
    "story": "bf-tm-toate-lista-story.jpg",
    "path": "oferte?oras=timisoara",
    "utmContent": "bf-toate-lista",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele, la jumătate de preț, doar la plata online.\n\n✅ Liposonix: 320 lei în loc de 640 lei\n✅ HIFU Gușă: 145 lei în loc de 290 lei\n✅ Red Sculpt, 40K Slim, BioLifting Full Face: 140 lei în loc de 280 lei\n\n⏳ Doar 2 zile, apoi prețurile revin la normal.\n👉 Alege-ți tratamentul și ora pe centrul360.com",
    "headlines": [
     "TOATE TRATAMENTELE LA -50% 👉",
     "DOAR 2 ZILE ⏰💨",
     "DE LA 80 DE LEI, FĂRĂ ACE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "TM · Toate tratamentele · față și corp · v2",
    "image": "bf-tm-toate-fata-corp.jpg",
    "story": "bf-tm-toate-fata-corp-story.jpg",
    "path": "oferte?oras=timisoara",
    "utmContent": "bf-toate-fata-corp",
    "cta": "SHOP_NOW",
    "text": "TIMIȘOARA! 📍 Toate tratamentele, față și corp, la jumătate de preț, doar la plata online.\n\n✅ Fără ace, fără operație\n✅ De la 80 de lei\n✅ Îți alegi ziua și ora imediat după plată\n\n⏳ Doar 2 zile, apoi prețurile revin la normal.\n👉 Alege-ți tratamentul pe centrul360.com",
    "headlines": [
     "JUMĂTATE DE PREȚ LA TOT 👉",
     "DOAR 2 ZILE ⏰💨",
     "FAȚĂ ȘI CORP, FĂRĂ ACE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   }
  ]
 },
 {
  "name": "C360 · AR · Black Friday · site",
  "utm": "c360-ar-bf-site",
  "city": "Arad",
  "budget": 300,
  "radiusKm": 8,
  "adsetName": "Arad 8 km · femei 30-65+",
  "ads": [
   {
    "name": "AR · HIFU Gușă · alb · v2",
    "image": "bf-ar-hifu-gusa.jpg",
    "story": "bf-ar-hifu-gusa-story.jpg",
    "path": "tratament-hifu?zona=gusa&oras=arad",
    "utmContent": "bf-hifu-gusa",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Gușă: 145 lei în loc de 290 lei.\n\n✅ Strânge pielea de sub bărbie\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU GUȘĂ LA 145 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · HIFU Gât · alb · v2",
    "image": "bf-ar-hifu-gat.jpg",
    "story": "bf-ar-hifu-gat-story.jpg",
    "path": "tratament-hifu?zona=gat&oras=arad",
    "utmContent": "bf-hifu-gat",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Gât: 145 lei în loc de 290 lei.\n\n✅ Strânge pielea lăsată a gâtului\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU GÂT LA 145 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · HIFU Contur · alb · v2",
    "image": "bf-ar-hifu-contur.jpg",
    "story": "bf-ar-hifu-contur-story.jpg",
    "path": "tratament-hifu?zona=contur-mandibular&oras=arad",
    "utmContent": "bf-hifu-contur",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Contur: 145 lei în loc de 290 lei.\n\n✅ Linia maxilarului mai clară\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU CONTUR LA 145 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · HIFU Pomeți · alb · v2",
    "image": "bf-ar-hifu-pometi.jpg",
    "story": "bf-ar-hifu-pometi-story.jpg",
    "path": "tratament-hifu?zona=pometi&oras=arad",
    "utmContent": "bf-hifu-pometi",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Pomeți: 145 lei în loc de 290 lei.\n\n✅ Aspect de lifting pe pomeți\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU POMEȚI LA 145 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · HIFU Frunte · alb · v2",
    "image": "bf-ar-hifu-frunte.jpg",
    "story": "bf-ar-hifu-frunte-story.jpg",
    "path": "tratament-hifu?zona=frunte&oras=arad",
    "utmContent": "bf-hifu-frunte",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Frunte: 145 lei în loc de 290 lei.\n\n✅ Aspect de lifting pe frunte, privire mai odihnită\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU FRUNTE LA 145 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · HIFU Full Face · alb · v2",
    "image": "bf-ar-hifu-full-face.jpg",
    "story": "bf-ar-hifu-full-face-story.jpg",
    "path": "tratament-hifu-full-face?oras=arad",
    "utmContent": "bf-hifu-full-face",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele la -50%, doar la plata online.\n\nHIFU Full Face: 510 lei în loc de 1.020 lei.\n\n✅ Strânge pielea lăsată a feței\n✅ Frunte, obraji, linia maxilarului și gât\n✅ Fără bisturiu, fără recuperare\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "HIFU FULL FACE LA 510 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ OPERAȚIE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · BioLifting Full Face · alb · v2",
    "image": "bf-ar-biolifting-full-face.jpg",
    "story": "bf-ar-biolifting-full-face-story.jpg",
    "path": "tratament-biolifting-full-face?oras=arad",
    "utmContent": "bf-biolifting-full-face",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele la -50%, doar la plata online.\n\nBioLifting Full Face: 140 lei în loc de 280 lei.\n\n✅ Stimulează colagenul și elastina\n✅ Reduce ridurile fine\n✅ 30 de minute, fără ace, fără recuperare\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "BIOLIFTING FULL FACE LA 140 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ RECUPERARE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · Red Sculpt Abdomen · alb · v2",
    "image": "bf-ar-red-sculpt-abdomen.jpg",
    "story": "bf-ar-red-sculpt-abdomen-story.jpg",
    "path": "tratament-radiofrecventa?zona=abdomen&oras=arad",
    "utmContent": "bf-red-sculpt-abdomen",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele la -50%, doar la plata online.\n\nRed Sculpt Abdomen: 140 lei în loc de 280 lei.\n\n✅ Piele mai fermă pe abdomen\n✅ Stimulează colagenul și fermitatea\n✅ Fără ace, fără efort\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "RED SCULPT ABDOMEN LA 140 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ EFORT ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · Red Sculpt Coapse · alb · v2",
    "image": "bf-ar-red-sculpt-coapse.jpg",
    "story": "bf-ar-red-sculpt-coapse-story.jpg",
    "path": "tratament-radiofrecventa?zona=coapse&oras=arad",
    "utmContent": "bf-red-sculpt-coapse",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele la -50%, doar la plata online.\n\nRed Sculpt Coapse: 140 lei în loc de 280 lei.\n\n✅ Reduce aspectul de celulită\n✅ Stimulează colagenul și fermitatea\n✅ Fără ace, fără efort\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "RED SCULPT COAPSE LA 140 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ EFORT ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · Red Sculpt Brațe · alb · v2",
    "image": "bf-ar-red-sculpt-brate.jpg",
    "story": "bf-ar-red-sculpt-brate-story.jpg",
    "path": "tratament-radiofrecventa?zona=brate&oras=arad",
    "utmContent": "bf-red-sculpt-brate",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele la -50%, doar la plata online.\n\nRed Sculpt Brațe: 140 lei în loc de 280 lei.\n\n✅ Piele mai fermă pe brațe\n✅ Stimulează colagenul și fermitatea\n✅ Fără ace, fără efort\n\n⏳ Doar 2 zile, apoi prețul revine la normal.\n👉 Rezervă-ți ora acum pe centrul360.com",
    "headlines": [
     "RED SCULPT BRAȚE LA 140 LEI 👉",
     "DOAR 2 ZILE ⏰💨",
     "FĂRĂ ACE, FĂRĂ EFORT ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · Toate tratamentele · lista de prețuri · v2",
    "image": "bf-ar-toate-lista.jpg",
    "story": "bf-ar-toate-lista-story.jpg",
    "path": "oferte?oras=arad",
    "utmContent": "bf-toate-lista",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele, la jumătate de preț, doar la plata online.\n\n✅ Liposonix: 320 lei în loc de 640 lei\n✅ HIFU Gușă: 145 lei în loc de 290 lei\n✅ Red Sculpt, 40K Slim, BioLifting Full Face: 140 lei în loc de 280 lei\n\n⏳ Doar 2 zile, apoi prețurile revin la normal.\n👉 Alege-ți tratamentul și ora pe centrul360.com",
    "headlines": [
     "TOATE TRATAMENTELE LA -50% 👉",
     "DOAR 2 ZILE ⏰💨",
     "DE LA 80 DE LEI, FĂRĂ ACE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   },
   {
    "name": "AR · Toate tratamentele · față și corp · v2",
    "image": "bf-ar-toate-fata-corp.jpg",
    "story": "bf-ar-toate-fata-corp-story.jpg",
    "path": "oferte?oras=arad",
    "utmContent": "bf-toate-fata-corp",
    "cta": "SHOP_NOW",
    "text": "ARAD! 📍 Toate tratamentele, față și corp, la jumătate de preț, doar la plata online.\n\n✅ Fără ace, fără operație\n✅ De la 80 de lei\n✅ Îți alegi ziua și ora imediat după plată\n\n⏳ Doar 2 zile, apoi prețurile revin la normal.\n👉 Alege-ți tratamentul pe centrul360.com",
    "headlines": [
     "JUMĂTATE DE PREȚ LA TOT 👉",
     "DOAR 2 ZILE ⏰💨",
     "FAȚĂ ȘI CORP, FĂRĂ ACE ✨"
    ],
    "description": "Doar online · doar 2 zile"
   }
  ]
 }
];
// 28.11 ~23:50, George: „hai să punem doar 4:5, fără reels”. The lot built on our data (creative machine, branch arad-lot,
// output/2026-11-28_fill): HIFU gușă 190, one campaign per ad (his rule), TM and AR apart, the 4:5 pictures in the feeds only
// (Facebook and Instagram; no stories, no reels), women 28-64 within 7 km (the winners' audience), into the simple HIFU gușă 190
// forms (TM 1649159630586598, AR 2726705401061098: the forms the TM „sezon” winner was moved into on 23.11). It enters JOBS
// George 28.11 ~00:25: „la 5 cred că nu aș mai pune oferta”: G6 without the price (only „HIFU gușă · <oraș>” under the hook);
// the first run stopped while making TM G6, so it is made under its new name, never twice.
// 29.11 ~15:50, George: „ai grijă la reclame să avem doar reclame bune, dacă nu-s bune stinge ce nu merge și fă altele, până
// merge ceva”, „la lead form ai gestionat tot cum trebuie?”. In the places of the lead ads paused by leads-stop-2026-11-29, new
// ones, each within the budget of the one it replaces, the total under 450: more of the format that brings the cheapest leads in
// both cities (G6: the feared way named, then „Există și varianta fără …”; output/2026-11-29_leads/ in the creative machine)
// and the magazine cover of the 28.11 lot (the #2 ad of all time, rebuilt, never run). Two campaigns a job (a run can stop
// after ~2 ads), published one after the other. The texts: the approved G6, L1 and W2 ones, the hook's words changed
const N1_TEXT = (up, n) => up + '! 📍 Cum să ai o bărbie mai definită fără ace, fără bisturiu și fără zile de recuperare.\n\nBărbia dublă nu ține doar de kilograme: e un strat de grăsime și pielea de sub bărbie, care s-a lăsat. HIFU lucrează sub piele, cu ultrasunete focalizate, fără niciun ac.\n✅ O singură ședință, 190 lei în loc de 290\n✅ Fără ace, fără operație. Te întorci la treburile tale în aceeași zi\n✅ 5,0 pe Google, peste 300 de recenzii\n\n⏰ Prețul de 190 lei e pentru primele ' + n + ' programări. Avem locuri libere în decembrie.\n👉 Completează formularul, te sunăm noi și îți alegi ora.\n\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.';
const N1_HEAD = (n) => ['FĂRĂ ACE, FĂRĂ BISTURIU 👉', 'PRIMELE ' + n + ' PROGRAMĂRI LA 190 LEI ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'];
const N2_TEXT = (up, city, n) => up + '! 📍 Cum să ai o talie mai definită fără bisturiu, fără efort și fără diete stricte, chiar dacă sala nu te-a ajutat până acum.\n\nCăutăm ' + n + ' doamne din ' + city + ' care doresc o talie mai definită.\n✅ Liposonix: 2 zone la preț de una, 640 lei în loc de 1.280\n✅ Stai întinsă, ultrasunetele lucrează. Fără ace, fără bisturiu, fără timp de recuperare\n✅ 5,0 pe Google, peste 300 de recenzii\n\n⏰ Prețul de 640 lei e pentru primele ' + n + ' programări. Avem locuri libere în decembrie.\n👉 Completează formularul, te sunăm noi și îți alegi ora.\n\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.';
const N2_HEAD = ['FĂRĂ BISTURIU, FĂRĂ EFORT 👉', '2 ZONE LA PREȚ DE UNA ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'];
const W2_TEXT = (up, city, n) => up + '! 📍 Cum să ai o bărbie și un gât mai definite până la sărbători, fără ace și fără operație, chiar dacă nu ai timp de pauză.\n\nCăutăm ' + n + ' doamne din ' + city + ' care își doresc o bărbie mai definită.\n✔️ HIFU gușă: ultrasunete focalizate, o singură ședință\n✔️ Fără ace, fără operație. Te întorci la treburile tale în aceeași zi\n✔️ 5,0 pe Google, peste 300 de recenzii\n\n⏰ Doar ' + n + ' locuri la 190 lei în loc de 290, până la sărbători.\n👉 Completează formularul, te sunăm noi și îți alegi ora.\n\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.';
const W2_HEAD = (n) => ['BĂRBIE MAI DEFINITĂ ÎNTR-O ȘEDINȚĂ ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉', 'DOAR ' + n + ' LOCURI LA 190 LEI 👉'];
const leadAd = (name, city, budget, formId, image, text, headlines, description) => ({ name, city, radiusKm: 7, budget, formId, adsetName: name, ads: [{ name, image, text, headlines, description }] });
const LEADS_NEW_A = { id: 'leads-new-a-2026-11-29', why: 'George: în locul celor oprite, reclame noi; TM: N1 „Injecții pentru gușă?” și coperta W2', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    leadAd('C360 · TM · HIFU G · N1 Injecții', 'Timișoara', 50, '1649159630586598', 'lot29-n1-injectii-tm.jpg', N1_TEXT('TIMIȘOARA', 10), N1_HEAD(10), 'O singură ședință'),
    leadAd('C360 · TM · HIFU G · W2 Copertă', 'Timișoara', 50, '1649159630586598', 'lot28-w2-coperta-tm.jpg', W2_TEXT('TIMIȘOARA', 'Timișoara', 10), W2_HEAD(10), 'Fără ace, fără operație'),
  ] } };
// 29.11 ~16:00, George: „avem doar 2 reclame aprinse pe leaduri, care nu merg superb nici ele, găsește ceva stabil și bun și
// fă-le și mai diferite una de alta și să se înțeleagă clar ce vrem să transmitem… scurt și la obiect fără căcaturi cringe /
// metaforice”. Each city: three ads of three different kinds, each saying plainly what, the price and „te sunăm noi”: the
// text hook G6 (running), the real result with the price (TM: W1 „Până la sărbători”, the #1 ad of all time rebuilt; AR: W3,
// running) and the cover with the price (W2). Short texts. N1 (the same kind as G6) and the long-text W2 TM paused.
const SHORT_W1 = (up, n) => up + '! 📍 Până la sărbători: bărbie și gât mai definite, fără ace și fără operație.\n\n✅ HIFU gușă, o singură ședință\n✅ 190 lei în loc de 290, pentru primele ' + n + ' programări\n✅ În poză: clienta noastră, înainte și după o ședință\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.';
const SHORT_W2 = (up, n) => up + '! 📍 Bărbie și gât mai definite într-o singură ședință, fără ace și fără operație.\n\n✅ HIFU gușă: 190 lei în loc de 290\n✅ Doar ' + n + ' locuri la acest preț, până la sărbători\n✅ 5,0 pe Google, peste 300 de recenzii\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.';
const LEADS_SWAP_STOP = { id: 'leads-swap-stop-2026-11-29', act: 'act_4502494523405059', why: 'George: reclame clar diferite și texte scurte; N1 și W2 cu text lung oprite', actions: [
  { campaignId: '120252179803050103', name: 'C360 · TM · HIFU G · N1 Injecții', status: 'PAUSED', why: 'George 29.11: mai diferite una de alta (N1 e ca G6)' },
  { campaignId: '120252179805870103', name: 'C360 · TM · HIFU G · W2 Copertă', status: 'PAUSED', why: 'George 29.11: scurt și la obiect (refăcută cu text scurt)' },
] };
const LEADS_NEW_B = { id: 'leads-new-b-2026-11-29', why: 'George: trei reclame diferite pe oraș, clare, texte scurte; TM: W1 Până la sărbători și W2 coperta', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    leadAd('C360 · TM · HIFU G · W1 Sărbători', 'Timișoara', 70, '1649159630586598', 'lot28-w1-sezon-tm.jpg', SHORT_W1('TIMIȘOARA', 10), ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'PRIMELE 10 PROGRAMĂRI ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], 'O singură ședință'),
    leadAd('C360 · TM · HIFU G · W2 Copertă v2', 'Timișoara', 70, '1649159630586598', 'lot28-w2-coperta-tm.jpg', SHORT_W2('TIMIȘOARA', 10), ['HIFU GUȘĂ: 190 LEI 👉', 'DOAR 10 LOCURI PÂNĂ LA SĂRBĂTORI ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], 'O singură ședință'),
  ] } };
const LEADS_NEW_C = { id: 'leads-new-c-2026-11-29', why: 'George: trei reclame diferite pe oraș; AR: W2 coperta, text scurt', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    leadAd('C360 · AR · HIFU G · W2 Copertă', 'Arad', 47, '2726705401061098', 'lot28-w2-coperta-ar.jpg', SHORT_W2('ARAD', 8), ['HIFU GUȘĂ: 190 LEI 👉', 'DOAR 8 LOCURI PÂNĂ LA SĂRBĂTORI ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], 'O singură ședință'),
  ] } };
// 29.11 ~17:05: W3 Arad past the rule (one lead for 23 lei; George: stop what does not work at once, a new one of another kind in
// its place): paused, and in its place W1 „Până la sărbători” for Arad (the real result, case 16, the price), next to G6 and the cover
const LEADS_AR_SWAP_STOP = { id: 'leads-ar-swap-stop-2026-11-29', act: 'act_4502494523405059', why: 'W3 Arad peste regulă (23 lei pe lead)', actions: [
  { campaignId: '120252172298170103', name: 'C360 · AR · HIFU G · W3 Căutăm', status: 'PAUSED', why: 'George 29.11: ce trece de regulă se oprește imediat (23 lei pe lead)' },
] };
const LEADS_NEW_D = { id: 'leads-new-d-2026-11-29', why: 'În locul lui W3 Arad: W1 Până la sărbători, text scurt', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    leadAd('C360 · AR · HIFU G · W1 Sărbători', 'Arad', 47, '2726705401061098', 'lot28-w1-sezon-ar.jpg', SHORT_W1('ARAD', 8), ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'PRIMELE 8 PROGRAMĂRI ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], 'O singură ședință'),
  ] } };

// George 28.11 ~23:55: „pentru leads băgăm 350 lei pe zi… doar 3. 4. 5.” (W3 Căutăm, G1 fundal simplu, G6 liposucție), the simple
// form: 350 lei a day in all, TM 210 (3 × 70), AR 140 (47 + 47 + 46), split by what each calendar lacks (TM ~93 h, AR ~60 h).
const LOT28 = { id: 'lot28-hifu-gusa-2026-11-29', why: 'George: leaduri HIFU gușă 190, 350 lei/zi (TM 210, AR 140), 3 reclame pe oraș, doar 4:5 în feed', site: {
    cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
    campaigns: [
      { name: "C360 · TM · HIFU G · W3 Căutăm", city: "Timișoara", radiusKm: 7, budget: 70, formId: '1649159630586598', adsetName: "C360 · TM · HIFU G · W3 Căutăm", ads: [
        { name: "C360 · TM · HIFU G · W3 Căutăm", image: 'lot28-w3-cautam-tm.jpg',
          text: "TIMIȘOARA! 📍 Cum să ai o bărbie mai definită, fără ace și fără operație, chiar dacă nu ai timp de pauză.\n\nCăutăm 10 doamne din Timișoara care doresc să scape de bărbia dublă.\n✅ HIFU Gușă: o singură ședință, 190 lei în loc de 290\n✅ Fără ace, fără operație. Te întorci la treburile tale în aceeași zi\n✅ 5,0 pe Google, peste 300 de recenzii\n\n⏰ Prețul de 190 lei e pentru primele 10 programări. Avem locuri libere în decembrie.\n👉 Completează formularul, te sunăm noi și îți alegi ora.\n\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.",
          headlines: ["CĂUTĂM 10 DOAMNE 👉","PRIMELE 10 PROGRAMĂRI LA 190 LEI ⏰💨","VEZI DACĂ E PENTRU TINE 👉"], description: "190 lei în loc de 290" },
      ] },
      { name: "C360 · TM · HIFU G · G1 test fundal simplu", city: "Timișoara", radiusKm: 7, budget: 70, formId: '1649159630586598', adsetName: "C360 · TM · HIFU G · G1 test fundal simplu", ads: [
        { name: "C360 · TM · HIFU G · G1 test fundal simplu", image: 'lot28-g1-cautam-tm.jpg',
          text: "TIMIȘOARA! 📍 Cum să ai o bărbie mai definită, fără ace și fără operație, chiar dacă nu ai timp de pauză.\n\nCăutăm 10 doamne din Timișoara care doresc să scape de bărbia dublă.\n✅ HIFU Gușă: o singură ședință, 190 lei în loc de 290\n✅ Fără ace, fără operație. Te întorci la treburile tale în aceeași zi\n✅ 5,0 pe Google, peste 300 de recenzii\n\n⏰ Prețul de 190 lei e pentru primele 10 programări. Avem locuri libere în decembrie.\n👉 Completează formularul, te sunăm noi și îți alegi ora.\n\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.",
          headlines: ["CĂUTĂM 10 DOAMNE 👉","PRIMELE 10 PROGRAMĂRI LA 190 LEI ⏰💨","FĂRĂ ACE, FĂRĂ OPERAȚIE 👉"], description: "190 lei în loc de 290" },
      ] },
      { name: "C360 · TM · HIFU G · G6 fără ofertă", city: "Timișoara", radiusKm: 7, budget: 70, formId: '1649159630586598', adsetName: "C360 · TM · HIFU G · G6 fără ofertă", ads: [
        { name: "C360 · TM · HIFU G · G6 fără ofertă", image: 'lot28-g6b-tm.jpg',
          text: "TIMIȘOARA! 📍 Cum să ai o bărbie mai definită fără bisturiu, fără ace și fără zile de recuperare.\n\nBărbia dublă nu ține doar de kilograme: e un strat de grăsime și pielea de sub bărbie, care s-a lăsat. HIFU lucrează sub piele, cu ultrasunete focalizate.\n✅ O singură ședință, 190 lei în loc de 290\n✅ Fără ace, fără operație. Te întorci la treburile tale în aceeași zi\n✅ 5,0 pe Google, peste 300 de recenzii\n\n⏰ Prețul de 190 lei e pentru primele 10 programări. Avem locuri libere în decembrie.\n👉 Completează formularul, te sunăm noi și îți alegi ora.\n\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.",
          headlines: ["FĂRĂ BISTURIU, FĂRĂ ACE 👉","PRIMELE 10 PROGRAMĂRI LA 190 LEI ⏰💨","VEZI DACĂ E PENTRU TINE 👉"], description: "O singură ședință" },
      ] },
      // AR W3 „Căutăm” was made at 22:35 UTC (campaign 120252172298170103, ad 120252172299300103) but the run was cut before
      // it noted it: taken out of the list so it is never made twice
      { name: "C360 · AR · HIFU G · G1 test fundal simplu", city: "Arad", radiusKm: 7, budget: 47, formId: '2726705401061098', adsetName: "C360 · AR · HIFU G · G1 test fundal simplu", ads: [
        { name: "C360 · AR · HIFU G · G1 test fundal simplu", image: 'lot28-g1-cautam-ar.jpg',
          text: "ARAD! 📍 Cum să ai o bărbie mai definită, fără ace și fără operație, chiar dacă nu ai timp de pauză.\n\nCăutăm 8 doamne din Arad care doresc să scape de bărbia dublă.\n✅ HIFU Gușă: o singură ședință, 190 lei în loc de 290\n✅ Fără ace, fără operație. Te întorci la treburile tale în aceeași zi\n✅ 5,0 pe Google, peste 300 de recenzii\n\n⏰ Prețul de 190 lei e pentru primele 8 programări. Avem locuri libere în decembrie.\n👉 Completează formularul, te sunăm noi și îți alegi ora.\n\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.",
          headlines: ["CĂUTĂM 8 DOAMNE 👉","PRIMELE 8 PROGRAMĂRI LA 190 LEI ⏰💨","FĂRĂ ACE, FĂRĂ OPERAȚIE 👉"], description: "190 lei în loc de 290" },
      ] },
      // AR G6 „fără ofertă” was made at 22:48 UTC (campaign 120252172375690103) but the run was cut before it noted it:
      // taken out of the list so it is never made twice (all six exist once: TM W3, G1, G6; AR W3, G1, G6)
    ] } };

// 29.11, George: „acum pentru liposonix. încă o campanie de 50 lei per oraș”: Liposonix · 2 zone (640 lei, 1.280 tăiat), one
// campaign per city with one ad (L1 „Căutăm N doamne… o talie mai definită, fără efort”, case 05), 4:5 in the feeds only, the
// Liposonix forms of Admin → Oferte (TM „Lipo 640 · Timișoara · site” 1795626118195445, AR „Lipo 640 · Arad” 3263864960468346)
const LOT28_LIPO = { id: 'lot28-lipo-2026-11-29', why: 'George: Liposonix pe formular, 50 lei/zi pe oraș, doar 4:5 în feed', site: {
    cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
    campaigns: [
      { name: "C360 · TM · Liposonix · L1 Căutăm", city: "Timișoara", radiusKm: 7, budget: 50, formId: '1795626118195445', adsetName: "C360 · TM · Liposonix · L1 Căutăm", ads: [
        { name: "C360 · TM · Liposonix · L1 Căutăm", image: 'lot28-lipo-l1-tm.jpg',
          text: "TIMIȘOARA! 📍 Cum să ai o talie mai definită fără efort și fără diete stricte, chiar dacă sala nu te-a ajutat până acum.\n\nCăutăm 10 doamne din Timișoara care doresc o talie mai definită.\n✅ Liposonix: 2 zone la preț de una, 640 lei în loc de 1.280\n✅ Stai întinsă, ultrasunetele lucrează. Fără ace, fără timp de recuperare\n✅ Rezultat real: o clientă de-a noastră, înainte și după\n\n⏰ Prețul de 640 lei e pentru primele 10 programări. Avem locuri libere în decembrie.\n👉 Completează formularul, te sunăm noi și îți alegi ora.\n\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.",
          headlines: ["CĂUTĂM 10 DOAMNE 👉","2 ZONE LA PREȚ DE UNA ⏰💨","TALIE MAI DEFINITĂ, FĂRĂ EFORT 👉"], description: "640 lei în loc de 1.280" },
      ] },
      { name: "C360 · AR · Liposonix · L1 Căutăm", city: "Arad", radiusKm: 7, budget: 50, formId: '3263864960468346', adsetName: "C360 · AR · Liposonix · L1 Căutăm", ads: [
        { name: "C360 · AR · Liposonix · L1 Căutăm", image: 'lot28-lipo-l1-ar.jpg',
          text: "ARAD! 📍 Cum să ai o talie mai definită fără efort și fără diete stricte, chiar dacă sala nu te-a ajutat până acum.\n\nCăutăm 8 doamne din Arad care doresc o talie mai definită.\n✅ Liposonix: 2 zone la preț de una, 640 lei în loc de 1.280\n✅ Stai întinsă, ultrasunetele lucrează. Fără ace, fără timp de recuperare\n✅ Rezultat real: o clientă de-a noastră, înainte și după\n\n⏰ Prețul de 640 lei e pentru primele 8 programări. Avem locuri libere în decembrie.\n👉 Completează formularul, te sunăm noi și îți alegi ora.\n\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.",
          headlines: ["CĂUTĂM 8 DOAMNE 👉","2 ZONE LA PREȚ DE UNA ⏰💨","TALIE MAI DEFINITĂ, FĂRĂ EFORT 👉"], description: "640 lei în loc de 1.280" },
      ] },
    ] } };

// 29.11 ~19:50, George's cost rule (25 lei without a lead = off, without waiting for the guard): the TM cover v2 at 24,5 lei,
// no lead in ~6 hours. Its 70 lei stay unspent; its place goes to the VSL videos once George says yes to them.
const LEADS_TM_W2_STOP = { id: 'leads-tm-w2v2-stop-2026-11-29', act: 'act_4502494523405059', why: 'Regula lui George: 25 lei fără lead = oprită', actions: [
  { campaignId: '120252179941400103', name: 'C360 · TM · HIFU G · W2 Copertă v2', status: 'PAUSED', why: 'George 29.11: 25 lei fără lead se oprește (24,5 lei, niciun lead în 6 ore)' },
] };
// 29.11 ~22:50, George's cost rule (over 20 lei a lead = off): the Arad cover at 22,7 lei for its one lead. Its 47 lei stay
// unspent; its place goes to the VSL video of Arad once George says yes to them.
const LEADS_AR_W2_STOP = { id: 'leads-ar-w2-stop-2026-11-29', act: 'act_4502494523405059', why: 'Regula lui George: peste 20 lei pe lead = oprită', actions: [
  { campaignId: '120252179954910103', name: 'C360 · AR · HIFU G · W2 Copertă', status: 'PAUSED', why: 'George 29.11: peste 20 lei pe lead se oprește (22,7 lei pe un lead)' },
] };
// George 30.11 (noaptea): reclamele cu formular sunt scumpe; în locul lor, video-urile pentru site cu Black Friday
const LEADS_ALL_STOP = { id: 'leads-stop-all-2026-11-30', act: 'act_4502494523405059', why: 'George 30.11: reclamele cu formular sunt scumpe, oprite; bugetul merge pe video-urile de site', actions: [
  { campaignId: '120252179847750103', name: 'C360 · TM · HIFU G · W1 Sărbători', status: 'PAUSED', why: 'George 30.11: reclamele cu formular, scumpe' },
  { campaignId: '120252172375690103', name: 'C360 · AR · HIFU G · G6 fără ofertă', status: 'PAUSED', why: 'George 30.11: reclamele cu formular, scumpe' },
  { campaignId: '120252180954850103', name: 'C360 · AR · HIFU G · W1 Sărbători', status: 'PAUSED', why: 'George 30.11: reclamele cu formular, scumpe' },
] };
// 30.11 noaptea, George: „fă reclamele astea noi pentru website, astea video, gen oferta cu HIFU gușă prețul de site… iar după
// fă una cu oferta generală… despre campania care e pentru următoarele 2 zile, să nu dai dată fixă”; „black friday e bun, doar
// prelungit nu e foarte bun… doar spune că mai e două zile și gata”; „pornește două campanii pe site, una la TM, una la AR,
// 100 lei fiecare, ai grijă la audiență să fie corect totul, doar femei”. The VSL videos made by Claude (creative repo,
// tools/vsl/site.cjs): „gusa” = HIFU gușă at the site's price (290 → 145, the hook „Liposucție pe gușă?”), „bf” = -50% at
// every treatment („Ai ratat Black Friday-ul? Nu l-ai ratat. Mai sunt doar două zile.”); the phone in them is the real site.
// One campaign per city, its two videos in one ad set (Meta gives the money to the better one); Purchase on the site's
// pixel, women 28-64, 7 km, 4:5 in the feeds only. They stop with Black Friday (site-vsl-stop, made once they exist).
const VSL30 = 'https://www.centrul360.com/brand_asset/ads/';
const vslAd = (name, file, path, utmContent, text, headlines, description) => ({ name, video: { url: VSL30 + file + '.mp4', thumb: VSL30 + file + '.jpg' }, path, utmContent, text, headlines, description });
const SITE_S = (up, name) => up + '! 📍 HIFU gușă la jumătate de preț: 145 lei în loc de 290.\n\n' +
  '✅ O singură ședință, fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ 5,0 pe Google, din peste 300 de recenzii\n\n' +
  '⏰ Black Friday: mai sunt doar 2 zile, doar la plata online.\n\n' +
  '👉 Apasă pe „Rezervă”, alege ora la clinica din ' + name + ' și plătește cu cardul.\n\nRezultatele diferă de la o persoană la alta.';
const SITE_G = (up) => up + '! 📍 Ai ratat Black Friday-ul? Nu l-ai ratat: -50% la toate tratamentele, mai sunt doar 2 zile.\n\n' +
  '✅ Liposonix, HIFU, Red Sculpt, BioLifting și tratamente faciale\n✅ Rezultate reale, fotografiate la noi în clinică\n✅ 5,0 pe Google, din peste 300 de recenzii\n\n' +
  '⏰ Doar la plata online, cu cardul.\n\n' +
  '👉 Apasă pe „Rezervă”, alege tratamentul și ora, și plătește pe site.\n\nRezultatele diferă de la o persoană la alta.';
const H_GUSA = ['HIFU GUȘĂ: 145 LEI ÎN LOC DE 290 👉', 'BLACK FRIDAY: MAI SUNT DOAR 2 ZILE ⏰💨', 'ÎȚI ALEGI ORA ONLINE 👉'];
const H_BF = ['BLACK FRIDAY: -50% LA TOATE TRATAMENTELE 👉', 'MAI SUNT DOAR 2 ZILE ⏰💨', 'ÎȚI ALEGI ORA ONLINE 👉'];
const siteVsl = (k, up, city, slug) => ({ name: 'C360 · ' + k.toUpperCase() + ' · VSL · site', utm: 'c360-' + k + '-vsl-site', city, budget: 100, radiusKm: 7, adsetName: 'C360 · ' + k.toUpperCase() + ' · VSL · site', ads: [
  vslAd('C360 · ' + k.toUpperCase() + ' · VSL HIFU G · site', 'vsl30-gusa-' + k, 'tratament-hifu?zona=gusa&oras=' + slug, 'vsl-gusa', SITE_S(up, city), H_GUSA, 'Doar la plata online'),
  vslAd('C360 · ' + k.toUpperCase() + ' · VSL -50% · site', 'vsl30-bf-' + k, 'oferte?oras=' + slug, 'vsl-bf', SITE_G(up), H_BF, 'Doar la plata online'),
] });
const SITE_VSL = { id: 'site-vsl-2026-11-30', why: 'George 30.11: două campanii pe site, una în Arad, una în Timișoara, 100 lei fiecare, doar femei; câte două video-uri (HIFU gușă și -50% la toate)', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'BOOK_NOW', ages: [28, 64], placements: ['fb_feed', 'ig_feed'], urlTags: 'c360_ad={{ad.id}}',
  campaigns: [siteVsl('ar', 'ARAD', 'Arad', 'arad'), siteVsl('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara')],
} };
// 3.12, George: „videoul acesta cu aparatul pune-l și pe Meta Ads, 250 de lei pe zi doar pe el, pe Timișoara, pe site, cu
// pixel, audiența cea bună”. The laser pilot (the copy of a proven ad, Thérapie #5), its 9:16 with the red band moved to y 300 so
// it stays inside the feeds' 4:5 crop and under the Reels bar; one campaign, one ad set, one ad, Purchase on the site's pixel,
// women 22-55 around Timișoara (12 km: Dumbrăvița, Giroc, Moșnița), feeds, stories and reels. It leads to the package's own page
// (Full Body, 8 ședințe, 3.120 lei), the same offer the video says; the price stays after the discount ends (shop.js scara-epilare)
const LASER_VIDEO_TM_TEXT = 'TIMIȘOARA! 📍 Epilare laser Full Body cu aparat certificat medical: 390 lei/ședință, în loc de 920.\n\n' +
  '✅ Plătești 3.120 lei pentru 8 ședințe pe tot corpul (în loc de 7.360)\n' +
  '✅ Gata cu ras și ceară: laser Elysion Pro U, certificat medical\n' +
  '✅ Garanție scrisă: dacă părul crește la loc după protocol, continuăm gratuit\n' +
  '✅ 4,9 pe Google, din peste 360 de recenzii\n\n' +
  '⏰ Doar 30 de pachete la acest preț.\n\n' +
  '👉 Apasă pe „Rezervă”, alege ora la clinica din Timișoara și plătește online.\n\nRezultatele diferă de la o persoană la alta.';
const SITE_LASER_VIDEO_TM = { id: 'site-laser-video-tm-2026-12-03', // approved by George in chat, 3.12 (see GADS_DG)
  why: 'George 3.12: video-ul cu laserul (copia reclamei dovedite) pe Meta, pe site, Timișoara, 250 lei pe zi, doar femei 22-55', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'BOOK_NOW', ages: [22, 55], urlTags: 'c360_ad={{ad.id}}',
  placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story', 'fb_reels', 'ig_reels'],
  campaigns: [{ name: 'C360 · TM · Laser video · site', adsetName: 'C360 · TM · Laser video · site', utm: 'c360-tm-laser-video-site',
    city: 'Timișoara', radiusKm: 12, budget: 250,
    ads: [vslAd('C360 · TM · Laser video · site', 'laser-video-tm-meta3', 'pachet-epilare?oras=timisoara', 'laser-video', LASER_VIDEO_TM_TEXT,
      ['LASER FULL BODY, -57%. DOAR 30 LOCURI 👉', 'FULL BODY: 390 LEI/ȘEDINȚĂ 👉', 'ÎȚI ALEGI ORA ONLINE 👉'], 'Aparat certificat medical, garanție scrisă')] }],
} };
// 3.12 ~08:05 UTC, George: „n-ai făcut reclame și la proceduri ieftine?” → my proposal (HIFU gușă 190 în loc de 290 on the
// site, TM 100 + AR 100 lei/zi, women, white poster with the city's red band, a real before/after of the approved set, published
// without Transit) → George: „Da”. TM: case 16, AR: case 02 (both of the approved set, as they are); 4:5 in the feeds, 9:16 in
// stories and reels; Purchase on the site's pixel; it leads to the HIFU page with the gușă zone and the city
const G190_TEXT = (up, city, rating) => up + '! 📍 HIFU gușă: 190 lei în loc de 290, plătit online.\n\n' +
  '✅ Fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Rezultate reale, fotografiate la noi în clinică\n' +
  '✅ ' + rating + ' pe Google\n\n' +
  '👉 Apasă pe „Află mai multe”, alege ora la clinica din ' + city + ' și plătește online.\n\nRezultatele diferă de la o persoană la alta.';
const g190 = (k, up, city, slug, rating) => ({ name: 'C360 · ' + k.toUpperCase() + ' · HIFU G 190 · site', adsetName: 'C360 · ' + k.toUpperCase() + ' · HIFU G 190 · site',
  utm: 'c360-' + k + '-hifu-g190-site', city, radiusKm: 10, budget: 100,
  ads: [{ name: 'C360 · ' + k.toUpperCase() + ' · HIFU G 190 · site', image: 'g190-hifu-gusa-' + k + '.jpg', story: 'g190-hifu-gusa-' + k + '-story.jpg',
    path: 'tratament-hifu?zona=gusa&oras=' + slug, utmContent: 'g190', text: G190_TEXT(up, city, rating),
    headlines: ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅', 'ÎȚI ALEGI ORA ONLINE 👉'], description: 'Plătești online, alegi ora' }] });
const SITE_G190 = { id: 'site-hifu-g190-2026-12-03', why: 'George 3.12 („Da”): HIFU gușă 190 lei pe site, Timișoara și Arad, câte 100 lei pe zi, doar femei', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'SHOP_NOW' /* Meta refuses BOOK_NOW for sales with a 4:5 + 9:16 pair (3.12) */, ages: [28, 64], urlTags: 'c360_ad={{ad.id}}',
  placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story', 'fb_reels', 'ig_reels'],
  campaigns: [g190('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9'), g190('ar', 'ARAD', 'Arad', 'arad', '5,0')],
} };
// 3.12 ~11:05 UTC, George: „Oprește video laser tm” (37,70 lei, 1.406 afișări, 0 clicuri pe site)
const SITE_LASER_VIDEO_STOP = { id: 'site-laser-video-stop-2026-12-03', act: 'act_4502494523405059', why: 'George: oprește video-ul laser TM (0 clicuri pe site)', actions: [
  { campaignId: '120252276623460103', name: 'C360 · TM · Laser video · site', status: 'PAUSED', why: 'cerut de George' },
] };// 3.12 ~12:00 UTC, George: „Publică și cu lead form și cu website” (HIFU laba gâștei 145) + „Și gușă la fel”. Website: laba
// gâștei 145 (crossed 290, the site's own price for the eyes' zone), case 23 (the approved set), TM and AR 100 lei/zi each, Purchase
// on the pixel. Lead form: HIFU gușă 190 on the two gușă forms (they end on the site), TM and AR 70 lei/zi each, 4:5 in the feeds.
// Laba gâștei by lead form waits for its own form (the gușă forms ask about gușă)
const O145_TEXT = (up, city, rating) => up + '! 📍 HIFU pe laba gâștei (zona ochilor): 145 lei în loc de 290, plătit online.\n\n' +
  '✅ Fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Rezultate reale, fotografiate la noi în clinică\n' +
  '✅ ' + rating + ' pe Google\n\n' +
  '⏰ -50% reducere la plata online: mai sunt doar 2 zile, până vineri la miezul nopții.\n\n' +
  '👉 Apasă pe „Află mai multe”, alege ora la clinica din ' + city + ' și plătește online.\n\nRezultatele diferă de la o persoană la alta.';
const o145 = (k, up, city, slug, rating) => ({ name: 'C360 · ' + k.toUpperCase() + ' · HIFU Ochi 145 · site', adsetName: 'C360 · ' + k.toUpperCase() + ' · HIFU Ochi 145 · site',
  utm: 'c360-' + k + '-hifu-o145-site', city, radiusKm: 10, budget: 100,
  ads: [{ name: 'C360 · ' + k.toUpperCase() + ' · HIFU Ochi 145 · site', image: 'g145-hifu-ochi-' + k + '.jpg', story: 'g145-hifu-ochi-' + k + '-story.jpg',
    path: 'tratament-hifu?zona=zona-ochilor&oras=' + slug, utmContent: 'o145', text: O145_TEXT(up, city, rating),
    headlines: ['HIFU LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 👉', '-50% LA PLATA ONLINE, MAI SUNT 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅'], description: 'Plătești online, alegi ora' }] });
const SITE_O145 = { id: 'site-hifu-o145-2026-12-03', why: 'George 3.12: HIFU laba gâștei 145 lei pe site, Timișoara și Arad, câte 100 lei pe zi, doar femei', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'SHOP_NOW', ages: [28, 64], urlTags: 'c360_ad={{ad.id}}',
  placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story', 'fb_reels', 'ig_reels'],
  campaigns: [o145('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9'), o145('ar', 'ARAD', 'Arad', 'arad', '5,0')],
} };
const LG190_TEXT = (up, rating) => up + '! 📍 HIFU gușă: 190 lei în loc de 290.\n\n' +
  '✅ Fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Rezultate reale, fotografiate la noi în clinică\n' +
  '✅ ' + rating + ' pe Google\n\n' +
  '👉 Apasă pe „Înscrie-te”, lasă-ne numărul și te sunăm să-ți alegem ora împreună.\n\nRezultatele diferă de la o persoană la alta.';
const lg190 = (k, up, city, formId, rating) => ({ name: 'C360 · ' + k.toUpperCase() + ' · HIFU G 190 · formular', adsetName: 'C360 · ' + k.toUpperCase() + ' · HIFU G 190 · formular',
  city, radiusKm: 10, budget: 70, formId,
  ads: [{ name: 'C360 · ' + k.toUpperCase() + ' · HIFU G 190 · formular', image: 'g190-hifu-gusa-' + k + '.jpg', text: LG190_TEXT(up, rating),
    headlines: ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅', 'TE SUNĂM NOI 👉'], description: '190 lei în loc de 290' }] });
const LEADS_G190 = { id: 'leads-hifu-g190-2026-12-03', why: 'George 3.12: HIFU gușă 190 și cu formular, Timișoara și Arad, câte 70 lei pe zi, doar femei', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [lg190('tm', 'TIMIȘOARA', 'Timișoara', '1649159630586598', '4,9'), lg190('ar', 'ARAD', 'Arad', '2726705401061098', '5,0')],
} };
// 3.12 ~13:10 UTC, George: „aș vrea și altfel de reclame… negru cu auriu, hai să încercăm mai multe variante” + „să scrie 50%
// reducere la plata online, 2 zile rămase”: three black-and-gold layouts (bg1 gold frame, bg2 split, bg3 minimal), the same real
// cases (16/02 gușă, 23 eyes), added as more ads to the four site campaigns already running (their ad sets, budgets and audiences
// as they are): Meta gives the money to the best one. Their „mai sunt doar 2 zile” is true until Friday 4.12 23:59 (the site's
// discount end); after it they are paused unless the discount is extended
const bgAds = (kind, k, text, hs) => [1].map( /* George 3.12: only the first layout */ (n) => ({ name: 'C360 · ' + k.toUpperCase() + ' · ' + (kind === 'gusa' ? 'HIFU G 190' : 'HIFU Ochi 145') + ' · negru-auriu ' + n,
  image: 'bg' + n + '-' + kind + '-' + k + '.jpg', story: 'bg' + n + '-' + kind + '-' + k + '-story.jpg', text, headlines: hs,
  path: kind === 'gusa' ? 'tratament-hifu?zona=gusa&oras=' + (k === 'tm' ? 'timisoara' : 'arad') : 'tratament-hifu?zona=zona-ochilor&oras=' + (k === 'tm' ? 'timisoara' : 'arad'),
  utmContent: 'bg' + n + '-' + kind, description: 'Plătești online, alegi ora' }));
const SITE_BLACKGOLD = { id: 'site-blackgold-2026-12-03', notBefore: '2026-12-03T13:50:00Z' /* after site-hifu-o145 made its Arad campaign */, why: 'George 3.12: varianta negru cu auriu (rama aurie) în cele 4 campanii HIFU de pe site', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'SHOP_NOW', ages: [28, 64], urlTags: 'c360_ad={{ad.id}}',
  placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story', 'fb_reels', 'ig_reels'],
  campaigns: [
    Object.assign(g190('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9'), { ads: bgAds('gusa', 'tm', G190_TEXT('TIMIȘOARA', 'Timișoara', '4,9'), ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'MAI SUNT DOAR 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅']) }),
    Object.assign(g190('ar', 'ARAD', 'Arad', 'arad', '5,0'), { ads: bgAds('gusa', 'ar', G190_TEXT('ARAD', 'Arad', '5,0'), ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'MAI SUNT DOAR 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅']) }),
    Object.assign(o145('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9'), { ads: bgAds('ochi', 'tm', O145_TEXT('TIMIȘOARA', 'Timișoara', '4,9'), ['HIFU LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 👉', '-50% LA PLATA ONLINE, MAI SUNT 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅']) }),
    Object.assign(o145('ar', 'ARAD', 'Arad', 'arad', '5,0'), { ads: bgAds('ochi', 'ar', O145_TEXT('ARAD', 'Arad', '5,0'), ['HIFU LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 👉', '-50% LA PLATA ONLINE, MAI SUNT 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅']) }),
  ],
} };
// 3.12 ~14:20 UTC, George: „sunt de acord cu sistemul complet… 2. da sigur”: retargeting, only the women who were on the site
// in the last 60 days (audience aud-site-2026-12-03, the pixel's visitors; it fills itself as new women come), each city 50 lei/zi,
// 15 km, the HIFU offers already running (white posters + the gold frame), Purchase on the pixel
const rtAds = (k, up, city, slug, rating) => [
  { name: 'C360 · ' + k.toUpperCase() + ' · Retarget · HIFU G 190', image: 'g190-hifu-gusa-' + k + '.jpg', story: 'g190-hifu-gusa-' + k + '-story.jpg',
    path: 'tratament-hifu?zona=gusa&oras=' + slug, utmContent: 'rt-g190', text: G190_TEXT(up, city, rating),
    headlines: ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅', 'ÎȚI ALEGI ORA ONLINE 👉'], description: 'Plătești online, alegi ora' },
  { name: 'C360 · ' + k.toUpperCase() + ' · Retarget · HIFU Ochi 145', image: 'g145-hifu-ochi-' + k + '.jpg', story: 'g145-hifu-ochi-' + k + '-story.jpg',
    path: 'tratament-hifu?zona=zona-ochilor&oras=' + slug, utmContent: 'rt-o145', text: O145_TEXT(up, city, rating),
    headlines: ['HIFU LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 👉', '-50% LA PLATA ONLINE, MAI SUNT 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅'], description: 'Plătești online, alegi ora' },
  { name: 'C360 · ' + k.toUpperCase() + ' · Retarget · HIFU G negru-auriu', image: 'bg1-gusa-' + k + '.jpg', story: 'bg1-gusa-' + k + '-story.jpg',
    path: 'tratament-hifu?zona=gusa&oras=' + slug, utmContent: 'rt-bg1-gusa', text: G190_TEXT(up, city, rating),
    headlines: ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'MAI SUNT DOAR 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅'], description: 'Plătești online, alegi ora' },
];
const rtCamp = (k, up, city, slug, rating) => ({ name: 'C360 · ' + k.toUpperCase() + ' · Retarget · site', adsetName: 'C360 · ' + k.toUpperCase() + ' · Retarget · site 60z',
  utm: 'c360-' + k + '-retarget-site', city, radiusKm: 15, budget: 50, audJob: 'aud-site-2026-12-03', ads: rtAds(k, up, city, slug, rating) });
const SITE_RETARGET = { id: 'site-retarget-2026-12-03', why: 'George 3.12: retargeting pe vizitatorii site-ului (60 de zile), TM și AR, câte 50 lei pe zi, ofertele HIFU', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'SHOP_NOW', ages: [25, 65], urlTags: 'c360_ad={{ad.id}}',
  placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story', 'fb_reels', 'ig_reels'],
  campaigns: [rtCamp('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9'), rtCamp('ar', 'ARAD', 'Arad', 'arad', '5,0')],
} };
// 3.12 ~14:45 UTC, George: „reclamele de retargeting nu ar trebui să fie diferite față de cele normale?”: yes; two retargeting
// layouts (black and gold, the bg1 family he liked): rt1 „Încă te gândești?” (what stops her, answered) and rt2 „Înainte să
// rezervi, 3 lucruri” (the questions, answered), gușă and laba gâștei, added to the two retargeting campaigns; the three ads
// copied from the normal campaigns paused (RT_COPIES_OFF)
const RT_TEXT_G = (up, city) => up + '! 📍 Încă te gândești la HIFU gușă?\n\n' +
  '✅ Fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Plătești online și îți alegi ora\n\n' +
  '190 lei în loc de 290. ⏰ Mai sunt doar 2 zile.\n\n👉 Apasă pe „Cumpără acum” și alege ora la clinica din ' + city + '.\n\nRezultatele diferă de la o persoană la alta.';
const RT_TEXT_O = (up, city) => up + '! 📍 Încă te gândești la HIFU pe laba gâștei?\n\n' +
  '✅ Fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Plătești online și îți alegi ora\n\n' +
  '145 lei în loc de 290 (-50% la plata online). ⏰ Mai sunt doar 2 zile.\n\n👉 Apasă pe „Cumpără acum” și alege ora la clinica din ' + city + '.\n\nRezultatele diferă de la o persoană la alta.';
const rt2Ads = (k, up, city, slug) => [1, 2].flatMap((n) => [
  { name: 'C360 · ' + k.toUpperCase() + ' · Retarget · rt' + n + ' gușă', image: 'rt' + n + '-gusa-' + k + '.jpg', story: 'rt' + n + '-gusa-' + k + '-story.jpg',
    path: 'tratament-hifu?zona=gusa&oras=' + slug, utmContent: 'rt' + n + '-gusa', text: RT_TEXT_G(up, city),
    headlines: ['ÎNCĂ TE GÂNDEȘTI? 190 LEI, MAI SUNT 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅', 'ÎȚI ALEGI ORA ONLINE 👉'], description: 'Plătești online, alegi ora' },
  { name: 'C360 · ' + k.toUpperCase() + ' · Retarget · rt' + n + ' ochi', image: 'rt' + n + '-ochi-' + k + '.jpg', story: 'rt' + n + '-ochi-' + k + '-story.jpg',
    path: 'tratament-hifu?zona=zona-ochilor&oras=' + slug, utmContent: 'rt' + n + '-ochi', text: RT_TEXT_O(up, city),
    headlines: ['ÎNCĂ TE GÂNDEȘTI? 145 LEI, MAI SUNT 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅', 'ÎȚI ALEGI ORA ONLINE 👉'], description: 'Plătești online, alegi ora' },
]);
// 3.12 14:45 UTC George: too many bullets, „nu cred că o să funcționeze”: rt1/rt2 never published (out of JOBS)
const SITE_RETARGET2 = { id: 'site-retarget2-2026-12-03', why: 'George 3.12: reclame de retargeting diferite („Încă te gândești?”, „3 lucruri”), în locul celor copiate', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'SHOP_NOW', ages: [25, 65], urlTags: 'c360_ad={{ad.id}}',
  placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story', 'fb_reels', 'ig_reels'],
  campaigns: [Object.assign(rtCamp('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9'), { ads: rt2Ads('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara') }),
    Object.assign(rtCamp('ar', 'ARAD', 'Arad', 'arad', '5,0'), { ads: rt2Ads('ar', 'ARAD', 'Arad', 'arad') })],
} };
const RT_COPIES_OFF = { id: 'site-retarget-copies-off-2026-12-03', act: 'act_4502494523405059', notBefore: '2026-12-03T15:45:00Z', why: 'Retargeting: reclamele copiate din campaniile normale oprite (au venit cele noi)', actions: [
  ['120252286056070103', 'TM · Retarget · HIFU G 190'], ['120252286058400103', 'TM · Retarget · HIFU Ochi 145'], ['120252286148340103', 'TM · Retarget · HIFU G negru-auriu'],
  ['120252286150900103', 'AR · Retarget · HIFU G 190'], ['120252286154180103', 'AR · Retarget · HIFU Ochi 145'], ['120252286157050103', 'AR · Retarget · HIFU G negru-auriu'],
].map(([id, n]) => ({ campaignId: id, name: 'C360 · ' + n, status: 'PAUSED', why: 'înlocuită de reclamele de retargeting noi' })) };

// the site's videos say 145 lei and -50% („mai sunt doar 2 zile”): they stop with the offer, Tuesday 1.12 at the run after
// 23:00 Romania (the same as the Black Friday stop of 29.11, George's decision of 27.11). If George extends it, move this.
const SITE_VSL_STOP = { id: 'site-vsl-stop-2026-12-01', act: 'act_4502494523405059', notBefore: '2026-12-01T21:00:00Z', why: 'Reducerea de pe site se termină marți 1.12 la 23:59', actions: [
  { campaignId: '120252186728840103', name: 'C360 · AR · VSL · site', status: 'PAUSED', why: 'video-urile spun 145 lei și -50%, oferta se termină marți la 23:59' },
  { campaignId: '120252186989550103', name: 'C360 · TM · VSL · site', status: 'PAUSED', why: 'video-urile spun 145 lei și -50%, oferta se termină marți la 23:59' },
] };
// the rt2 job made one more TM retargeting campaign (a second „C360 · TM · Retarget · site”, with rt1 gușă) before it was taken
// out at 14:44 UTC: that duplicate off
const RT2_DUP_OFF = { id: 'site-retarget2-dup-off-2026-12-03', act: 'act_4502494523405059', why: 'Campania de retargeting dublă (rt1, scoasă la cererea lui George) oprită', actions: [
  { campaignId: '120252286252890103', name: 'C360 · TM · Retarget · site (dublură rt1)', status: 'PAUSED', why: 'dublură, reclamele rt1/rt2 respinse de George' },
] };
// 29.11 seara, George: „hai să facem niște reclame cu potențial real… video tip VSL 4:5, voce faină de femeie serioasă,
// rapidă, cu animații clean… hook insane… simplu, ca pentru un copil de 5 ani”. Two VSLs per city, made by Claude (voice
// Gemini TTS, every line heard back for exact words; frames rendered; only the approved real cases 16, 02, 24 as they are):
// A „Liposucție pe gușă?” (the G6 hook, the cheapest leads of 29.11) and B „Atenție, <oraș>! Căutăm N doamne…” (the formula
// of the best ads in the history), video lead ads into the city's simple form, 4:5 in the feeds only, women 28-64, 7 km.
// 30.11 noaptea, George: „cât despre leaduri… poate videourile alea cu lead form, dacă nu ai destule mai faci și monitorizează
// tot, dacă ceva nu merge bine stinge și fă altceva”. 40 lei a day each (the plan of 30.11: Creier, Centrul360 Plan reclame).
const VSL29 = 'https://www.centrul360.com/brand_asset/ads/';
const vslLead = (name, city, budget, formId, file, text, headlines, description) => ({ name, city, radiusKm: 7, budget, formId, adsetName: name,
  ads: [{ name, video: { url: VSL29 + file + '.mp4', thumb: VSL29 + file + '.jpg' }, text, headlines, description }] });
const LEAD_VSL_A = (up, n) => up + '! 📍 Bărbie și gât mai definite, fără bisturiu: o singură ședință de HIFU.\n\n✅ Fără ace și fără operație\n✅ 190 lei în loc de 290, pentru primele ' + n + ' programări\n✅ 5,0 pe Google, peste 300 de recenzii\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.';
const LEAD_VSL_B = (up, n) => up + '! 📍 Căutăm ' + n + ' doamne care vor o bărbie mai definită până la sărbători.\n\n✅ HIFU gușă: o singură ședință, fără ace și fără operație\n✅ 190 lei în loc de 290, doar pentru primele ' + n + '\n✅ În video: clienta noastră, înainte și după o ședință\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.';
const LEADS_VSL_TM = { id: 'leads-vsl-tm-2026-11-30', why: 'George 30.11: video-urile VSL pe formular; TM: A „Liposucție pe gușă?” și B „Atenție, Timișoara!”', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    vslLead('C360 · TM · HIFU G · VSL A Liposucție', 'Timișoara', 40, '1649159630586598', 'vsl29-a-tm', LEAD_VSL_A('TIMIȘOARA', 10), ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'PRIMELE 10 PROGRAMĂRI ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], 'O singură ședință'),
    vslLead('C360 · TM · HIFU G · VSL B Căutăm', 'Timișoara', 40, '1649159630586598', 'vsl29-b-tm', LEAD_VSL_B('TIMIȘOARA', 10), ['CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉', 'DOAR 10 LOCURI LA 190 LEI ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], 'O singură ședință'),
  ] } };
const LEADS_VSL_AR = { id: 'leads-vsl-ar-2026-11-30', why: 'George 30.11: video-urile VSL pe formular; AR: A „Liposucție pe gușă?” și B „Atenție, Arad!”', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    vslLead('C360 · AR · HIFU G · VSL A Liposucție', 'Arad', 40, '2726705401061098', 'vsl29-a-ar', LEAD_VSL_A('ARAD', 8), ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'PRIMELE 8 PROGRAMĂRI ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], 'O singură ședință'),
    vslLead('C360 · AR · HIFU G · VSL B Căutăm', 'Arad', 40, '2726705401061098', 'vsl29-b-ar', LEAD_VSL_B('ARAD', 8), ['CĂUTĂM 8 DOAMNE DIN ARAD 👉', 'DOAR 8 LOCURI LA 190 LEI ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], 'O singură ședință'),
  ] } };
// 30.11 morning, the plan's rule (Creier, „Centrul360 Plan reclame 30.11-2.12”: a paid order under 150 lei = +30%):
// Timișoara's site VSL brought its first paid order (HIFU gușă, paid on the site) in its first hours; 100 → 130 lei a day
const SITE_VSL_TM_UP = { id: 'site-vsl-tm-up-2026-11-30', act: 'act_4502494523405059', why: 'Prima comandă plătită din video-ul de site (TM), sub 150 lei pe comandă: +30% după plan', actions: [
  { campaignId: '120252186989550103', name: 'C360 · TM · VSL · site', daily: 130, why: 'prima comandă plătită, sub 150 lei pe comandă' },
] };
// 30.11, the plan's B (Creier, „Centrul360 Plan reclame 30.11-2.12”): a form ad that is stopped is replaced the same day
// with what the data says works, each as a NEW campaign (the old ads stay off). 4:5 in the feeds, women 28-64, 7 km.
// B2, Arad: the Liposonix magazine cover (Arad's best form ad of the last 7 days), on the „Lipo 640 · Arad” form
const B2_TEXT = 'ARAD! 📍 Căutăm 10 doamne din Arad care doresc să dea jos din burtică, fără efort și fără diete stricte.\n\n' +
  '✅ Liposonix: ultrasunete focalizate pe burtă și talie, fără operație\n✅ Fără ace, fără timp de recuperare\n✅ 2 zone la preț de una: 640 lei în loc de 1.280\n\n' +
  '⏰ Prețul de 640 lei e doar pentru primele 10 programări.\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.';
const LEADS_B2_AR = { id: 'leads-b2-lipo-ar-2026-11-30', why: 'Planul B: coperta Liposonix din Arad (cea mai bună reclamă din Arad în ultimele 7 zile), ca reclamă nouă', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [leadAd('C360 · AR · Liposonix · B2 Copertă', 'Arad', 40, '3263864960468346', 'b2-lipo-coperta-ar.jpg', B2_TEXT, ['CĂUTĂM 10 DOAMNE DIN ARAD 👉', '2 ZONE LA PREȚ DE UNA ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'], '640 lei în loc de 1.280')],
} };
// 3.12 ~15:30 UTC, George: „Aș vrea și pentru lead-uri la LABA GÂȘTEI”: a new form per city for HIFU laba gâștei, copied from the
// city's HIFU gușă form with its own questions, intro and ending (keep: the gușă form stays as it is, nothing moves to the new
// one); the lead ads come once their ids are known
const choicesO = (key, list) => list.map((value, k) => ({ value, key: key + '_' + (k + 1) }));
const O145_FORM_Q = [
  { type: 'CUSTOM', key: 'ce_te_deranjeaza', label: 'Ce te deranjează cel mai mult? ❤️', options: choicesO('ce_te_deranjeaza', ['Ridurile de la coada ochilor (laba gâștei)', 'Pielea lăsată din jurul ochilor', 'Amândouă']) },
  { type: 'CUSTOM', key: 'tratament_inainte', label: 'Ai mai făcut un tratament pentru riduri?', options: choicesO('tratament_inainte', ['Nu, ar fi primul', 'Da, botox sau filler', 'Da, alt tratament']) },
  { type: 'CUSTOM', key: 'cand_incepi', label: 'Și tu când ai vrea să începi? 😊', options: choicesO('cand_incepi', ['Săptămâna asta', 'Luna asta', 'Doar mă informez']) },
  { type: 'FULL_NAME' }, { type: 'PHONE' },
];
const o145Form = (k, city, slug, fromForm) => ({ id: 'form-o145-' + k + '-2026-12-03', why: 'Formular nou HIFU laba gâștei 145, ' + city + ' (copiat din cel de gușă, care rămâne la fel)', formSite: {
  formId: fromForm, keep: true, name: 'HIFU Laba gâștei 145 · ' + city + ' · site', location: city, questions: O145_FORM_Q,
  headline: 'HIFU pe laba gâștei: 145 lei în loc de 290',
  intro: { title: 'HIFU laba gâștei · 145 lei', text: 'Fără ace și fără operație, 10-15 minute. Răspunde la 3 întrebări și te sunăm să-ți alegem ora.' },
  page: { title: 'Mulțumim! 🤍', body: 'Te sunăm în cel mai scurt timp să-ți alegem ora. Vrei să rezervi direct? Alege ora online și plătește 145 lei în loc de 290.', button_type: 'VIEW_WEBSITE', button_text: 'Rezervă online 👉',
    website_url: 'https://www.centrul360.com/tratament-hifu?zona=zona-ochilor&oras=' + slug + '&utm_source=facebook&utm_medium=leadform&utm_campaign=o145-form-' + k } } });
const FORM_O145_TM = o145Form('tm', 'Timișoara', 'timisoara', '1649159630586598');
const FORM_O145_AR = o145Form('ar', 'Arad', 'arad', '2726705401061098');
// 3.12 ~15:45 UTC, George: „la call to action… în loc de cumpără… află mai multe”: the button of every running site ad →
// LEARN_MORE, „Cumpără acum” in the texts → „Află mai multe”. And the black-and-gold ads (site-blackgold made four campaigns of
// their own, 100 lei each, not ads in the four running ones as said): those four campaigns off, the gold-frame ad put into the
// four running ad sets instead (no budget added)
const SITE_CTA_LEARN = { id: 'site-cta-learn-2026-12-03', why: 'George: butonul „Află mai multe” în loc de „Cumpără acum” la reclamele de pe site', ctaEdit: {
  cta: 'LEARN_MORE', from: '„Cumpără acum”', to: '„Află mai multe”', ads: [
    '120252280399640103', '120252280426060103', '120252284821460103', '120252285067020103',
    '120252286056070103', '120252286058400103', '120252286150900103', '120252286154180103'] } };
const BG_SEPARATE_OFF = { id: 'site-blackgold-separate-off-2026-12-03', act: 'act_4502494523405059', why: 'Negru-auriu: cele 4 campanii separate oprite (reclamele intră în campaniile care rulează)', actions: [
  ['120252285466760103', 'TM · HIFU G 190 · site (negru-auriu)'], ['120252285470780103', 'AR · HIFU G 190 · site (negru-auriu)'],
  ['120252285539670103', 'TM · HIFU Ochi 145 · site (negru-auriu)'], ['120252285741460103', 'AR · HIFU Ochi 145 · site (negru-auriu)'],
].map(([id, n]) => ({ campaignId: id, name: 'C360 · ' + n, status: 'PAUSED', why: 'campanie separată, nu trebuia (fără buget în plus)' })) };
const intoSet = (c, campaignId, adsetId) => Object.assign(c, { campaignId, adsetId });
// 3.12 ~15:40 UTC, George: „alea cu fundal negru n-au nicio șansă… stinge-le”: the black-and-gold ads off everywhere (the gold
// frame was never put into the running campaigns: SITE_BG_INTO out of JOBS); the two left in retargeting paused
const BG_RT_OFF = { id: 'site-blackgold-rt-off-2026-12-03', act: 'act_4502494523405059', why: 'George: reclamele negru-auriu oprite peste tot', actions: [
  { campaignId: '120252286148340103', name: 'C360 · TM · Retarget · HIFU G negru-auriu', status: 'PAUSED', why: 'cerut de George' },
  { campaignId: '120252286157050103', name: 'C360 · AR · Retarget · HIFU G negru-auriu', status: 'PAUSED', why: 'cerut de George' },
] };
// 3.12 ~15:50 UTC, George: „Oprește toate reclamele care rulează pe Meta acum”: every C360 campaign running on Meta paused; the
// laba gâștei lead ads and the button change taken out of JOBS (nothing new starts)
const META_ALL_OFF = { id: 'meta-all-off-2026-12-03', act: 'act_4502494523405059', why: 'George: toate reclamele Meta oprite', actions: [
  ['120252280398190103', 'TM · HIFU G 190 · site'], ['120252280424100103', 'AR · HIFU G 190 · site'],
  ['120252284814520103', 'TM · HIFU Ochi 145 · site'], ['120252285065970103', 'AR · HIFU Ochi 145 · site'],
  ['120252284906970103', 'TM · HIFU G 190 · formular'], ['120252284910100103', 'AR · HIFU G 190 · formular'],
  ['120252286053680103', 'TM · Retarget · site'], ['120252286149070103', 'AR · Retarget · site'],
].map(([id, n]) => ({ campaignId: id, name: 'C360 · ' + n, status: 'PAUSED', why: 'cerut de George' })) };
// 3.12 ~16:00 UTC, George (with the screenshots of the four): „Aprind reclamele astea 4”: the proven lead-form winners on again
// (TM „Până la sărbători” 1.157 lei → 12.275 lei, AR „Până la sărbători” 720 → 4.138, TM copertă 50+ 600 → 7.332, TM „HIFU
// Gușă” 645 → 3.240), each with its own ad set and budget as they were
const WINNERS_ON = { id: 'meta-winners-on-2026-12-03', act: 'act_4502494523405059', why: 'George: cele 4 reclame câștigătoare cu formular repornite', actions: [
  ['120251401215320103', 'TM HIFU G · sezon'], ['120251418098280103', 'AR HIFU G · sezon'],
  ['120251796512940103', 'TM HIFU G · copertă 50+'], ['120251400890520103', 'TM HIFU G · hifu gușă'],
].map(([id, n]) => ({ campaignId: id, name: n, status: 'ACTIVE', why: 'cerut de George' })) };
// 3.12 ~16:05 UTC, George: „pentru cele 2 care sunt doar pentru Timișoara (femeia în verde și cea mai estetică) fă varianta de la
// Arad și pornește-le”: the TM winners' Arad twins on the Arad HIFU gușă form, their own words with Arad (the cover's picture
// with ARAD in place of TIMIȘOARA; the other has no city in the picture); „Consultație gratuită” left out (not public, 2.12)
const WIN_AR = { id: 'leads-winners-ar-2026-12-03', why: 'George: variantele de Arad ale celor 2 câștigătoare din Timișoara (copertă 50+ și HIFU Gușă), formular', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    { name: 'C360 · AR · HIFU G · copertă 50+', adsetName: 'C360 · AR · HIFU G · copertă 50+', city: 'Arad', radiusKm: 10, budget: 70, formId: '2726705401061098', ads: [
      { name: 'C360 · AR · HIFU G · copertă 50+', image: 'w-coperta-hifu-gusa-ar.jpg',
        text: 'Hey, Arad! 🙊 Căutăm 8 doamne care își doresc o bărbie mai definită, fără ace.\n\nDe ce HIFU gușă?\n✔️ gușă redusă\n✔️ piele mai fermă sub bărbie\n✔️ bărbie și gât mai definite\n✔️ rezultate vizibile de la prima ședință\n\nDoar săptămâna asta: 190 lei în loc de 290 lei, pentru 8 programări.\n\n👉 Apasă butonul de mai jos și te sunăm noi.',
        headlines: ['BĂRBIE MAI DEFINITĂ ÎNTR-O ȘEDINȚĂ 💨⏰'], description: '190 lei în loc de 290' }] },
    { name: 'C360 · AR · HIFU G · hifu gușă', adsetName: 'C360 · AR · HIFU G · hifu gușă', city: 'Arad', radiusKm: 10, budget: 70, formId: '2726705401061098', ads: [
      { name: 'C360 · AR · HIFU G · hifu gușă', image: 'w-hifu-gusa-ar.jpg',
        text: 'Căutăm 8 doamne din Arad care doresc să scape de gușă, fără operație.\nBărbie și gât mai definite, într-o singură ședință.\n\n🔥 Fără ace\n🔥 Te întorci la treabă în aceeași zi\n🔥 O singură ședință\n\nHIFU gușă la 190 LEI în loc de 290 LEI, în Arad.\n\n👉 Completează formularul și te sunăm noi.',
        headlines: ['VEZI DACĂ E PENTRU TINE 👉'], description: '190 lei în loc de 290' }] },
  ],
} };
// 3.12 ~16:50 UTC, George („Publică-le așa”, 360 lei/zi): 40K Slim, 3 video-uri (complet cu orașul, simplu cu cm + preț,
// doar video), testate separat: o campanie = o reclamă, TM 3 × 70, AR 3 × 50 lei/zi; vânzări pe site, Purchase pe pixel,
// femei 28-60, 10 km, doar feed-uri (1:1 și 16:9), duc la pagina 40K Slim cu orașul; prețul site-ului (280, -50% = 140 până la 6.12)
const K40_TEXT = (up, city, rating) => up + '! 📍 40K Slim: -2 până la -4 cm de la prima ședință*.\n\n' +
  '💸 Plătești 140 lei în loc de 280, la plata online.\n\n' +
  '✅ Fără ace și fără operație\n✅ Ultrasunete care sparg celulele de grăsime\n✅ O zonă, o ședință\n✅ ' + rating + ' pe Google\n\n' +
  '👉 Apasă pe „Află mai multe”, alege ora la clinica din ' + city + ' și plătește online.\n\n*Rezultatele diferă de la o persoană la alta.';
const K40_H = ['40K SLIM: 140 LEI ÎN LOC DE 280 👉', '-2 PÂNĂ LA -4 CM DE LA PRIMA ȘEDINȚĂ*', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅'];
const k40 = (k, up, city, slug, rating, budget, kind, file) => {
  const n = 'C360 · ' + k.toUpperCase() + ' · 40K Slim · ' + kind + ' · site';
  return { name: n, adsetName: n, utm: 'c360-' + k + '-40k-' + file.replace(/^(tm|ar)-/, '') + '-site', city, radiusKm: 10, budget,
    ads: [vslAd(n, '40k-slim-' + file, 'tratament-cavitatie?oras=' + slug, '40k-' + file.replace(/^(tm|ar)-/, ''), K40_TEXT(up, city, rating), K40_H, 'Plătești online, alegi ora')] };
};
// 3.12 ~16:55 UTC, George: „asta cu femeia verde nu o văd la Timișoara” (5 reclame cu formular active din 6): copertă 50+
// TM was not running after WINNERS_ON; switched on again, the campaign and its ad
const WIN_TM_GREEN = { id: 'meta-win-tm-green-2026-12-03', act: 'act_4502494523405059', why: 'George: femeia în verde (TM copertă 50+) nu rulează', actions: [
  { campaignId: '120251796512940103', name: 'TM HIFU G · copertă 50+', status: 'ACTIVE', why: 'cerut de George' },
  { campaignId: '120251796513640103', name: 'TM HIFU G · copertă 50+ (reclama)', status: 'ACTIVE', why: 'cerut de George' },
] };
// 3.12 ~19:20 UTC: three of the four winners above were off again (the guard, api/_lib/ads-guard.js, at 16:30, 17:00 and
// 18:01: it took them for dear ones and didn't count WINNERS_ON as the owner's switch); George, ~19:30: „caută ce tot oprește
// și dezactivează tot felul de reguli”. The guard's hands are off (ACTS), and the three campaigns and their ads on again
const WINNERS_ON_2 = { id: 'meta-winners-on-2-2026-12-03', act: 'act_4502494523405059', why: 'George: cele 3 câștigătoare oprite de gardă, repornite', actions: [
  ['120251401215320103', 'TM HIFU G · sezon'], ['120251401215780103', 'TM HIFU G · sezon (reclama)'],
  ['120251418098280103', 'AR HIFU G · sezon'], ['120251418099810103', 'AR HIFU G · sezon (reclama)'],
  ['120251796512940103', 'TM HIFU G · copertă 50+'], ['120251796513640103', 'TM HIFU G · copertă 50+ (reclama)'],
].map(([id, n]) => ({ campaignId: id, name: n, status: 'ACTIVE', why: 'cerut de George' })) };
// 3.12 ~20:00 UTC, George switched two site campaigns back on in Ads Manager („bubuie”): AR VSL and AR HIFU Full Face. The Full
// Face one shows „Finalizată”: its ad set had an end date (29.11 23:59). The end date taken off both (they run on, no end), and
// both kept on; nothing of ours stops them (the guard's hands are off)
const AR_SITE_BACK = { id: 'meta-ar-site-back-2026-12-03', act: 'act_4502494523405059', why: 'George: AR VSL și AR HIFU Full Face (site) repornite, fără dată de final', actions: [
  { campaignId: '120252163439480103', name: 'C360 · AR · HIFU Full Face · site', clearEnd: true, why: 'setul avea data de final 29.11 (Finalizată)' },
  { campaignId: '120252186728840103', name: 'C360 · AR · VSL · site', clearEnd: true, why: 'fără dată de final' },
  { campaignId: '120252163439480103', name: 'C360 · AR · HIFU Full Face · site', status: 'ACTIVE', why: 'repornită de George' },
  { campaignId: '120252186728840103', name: 'C360 · AR · VSL · site', status: 'ACTIVE', why: 'repornită de George' },
] };
// 4.12 ~00:30 Bucharest, George („stinge dacă crezi că ceva chiar nu are potențial”): the two laser campaigns with the
// weakest signal of the day (CTR 0,28% and 0,21%, ~10 lei per click, nothing on the site or the form); the other two laser
// ones stay for a full day
const LASER_WEAK_OFF = { id: 'meta-laser-weak-off-2026-12-04', act: 'act_4502494523405059', why: 'Laser: cele 2 campanii cu cel mai slab semnal oprite (CTR sub 0,3%)', actions: [
  { campaignId: '120252289056000103', name: 'C360 · TM · Laser 1 ședință · site', status: 'PAUSED', why: 'CTR 0,28%, 10,62 lei/click, nimic pe site' },
  { campaignId: '120252288980880103', name: 'C360 · TM · Laser 8 ședințe · formular', status: 'PAUSED', why: 'CTR 0,21%, 9,85 lei/click, niciun lead' },
] };
// 4.12 ~00:40 Bucharest, George („și la cele pe site mă refeream”): the site campaigns with no potential in their first day:
// HIFU gușă pagina Arad (6,08 lei/click, nothing in the cart) and Laser 8 ședințe site (5,63 lei/click, CTR 0,59%, no visit)
const SITE_WEAK_OFF = { id: 'meta-site-weak-off-2026-12-04', act: 'act_4502494523405059', why: 'Site: HIFU gușă pagina Arad și Laser 8 ședințe site oprite (click scump, nimic în coș)', actions: [
  { campaignId: '120252288679800103', name: 'C360 · AR · HIFU G pagina · site', status: 'PAUSED', why: '6,08 lei/click, CTR 0,76%, nimic în coș' },
  { campaignId: '120252288939300103', name: 'C360 · TM · Laser 8 ședințe · site', status: 'PAUSED', why: '5,63 lei/click, CTR 0,59%, nicio vizită' },
] };
// 4.12 ~01:20 Bucharest, George: „stinge laserul pe formular” (the last laser campaign: 13 lei, no click, no lead)
const LASER_FORM_OFF = { id: 'meta-laser-form-off-2026-12-04', act: 'act_4502494523405059', why: 'George: laserul pe formular oprit', actions: [
  { campaignId: '120252289023710103', name: 'C360 · TM · Laser 1 ședință · formular', status: 'PAUSED', why: 'cerut de George' },
] };
// 4.12 ~02:20 Bucharest, George: „astea două aș vrea să le stingi” (TM HIFU G · sezon: 51 lei, 1 lead in two days; the laser
// form one is in LASER_FORM_OFF)
const TM_SEZON_OFF = { id: 'meta-tm-sezon-off-2026-12-04', act: 'act_4502494523405059', why: 'George: TM HIFU G · sezon oprită (47 lei pe lead)', actions: [
  { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'PAUSED', why: 'cerut de George' },
] };
// 4.12 ~07:10 Bucharest, George: „oprește ce nu merge pe fb” (yesterday + today): the two 40K Slim videos with a dear click,
// the TM „doar video” with nothing in the cart, and HIFU gușă pagina TM (two days, nothing in the cart)
const FB_WEAK_OFF_0412 = { id: 'meta-weak-off-2026-12-04-am', act: 'act_4502494523405059', why: 'George: ce nu merge pe Facebook, oprit', actions: [
  { campaignId: '120252288388780103', name: 'C360 · TM · 40K Slim · video complet · site', status: 'PAUSED', why: '5,20 lei/click, nimic în coș' },
  { campaignId: '120252288416980103', name: 'C360 · AR · 40K Slim · doar video · site', status: 'PAUSED', why: '4,27 lei/click' },
  { campaignId: '120252288408770103', name: 'C360 · TM · 40K Slim · doar video · site', status: 'PAUSED', why: '22 lei, nimic în coș' },
  { campaignId: '120252288582830103', name: 'C360 · TM · HIFU G pagina · site', status: 'PAUSED', why: '2 zile, nimic în coș' },
] };
// 4.12 ~07:20 Bucharest, George: „hai să pornim și la riduri… alea cu 145 lei”: the HIFU laba gâștei 145 site campaigns
// (case 23, white layout, stopped 3.12 15:53), Timișoara and Arad, back on at 70 lei/day each
// 4.12 evening, George: „strict contează să găsim leaduri ieftine”: the cheapest proven lead ad (B3 iPad TM, 17 leads at ~8 lei
// in 7 days, paused when the money moved to the site) back on, a proven winner recycled
const B3_BACK = { id: 'meta-b3-back-2026-12-04', act: 'act_4502494523405059', why: 'Video-ul iPad HIFU gușă TM repornit (17 leaduri la ~8 lei în 7 zile), George vrea leaduri ieftine', actions: [
  { campaignId: '120252190596750103', name: 'C360 · TM · HIFU G · B3 iPad', daily: 70, why: 'buget 70 lei/zi' },
  { campaignId: '120252190596750103', name: 'C360 · TM · HIFU G · B3 iPad', status: 'ACTIVE', why: 'câștigătoare dovedită, ~8 lei pe lead' },
] };
// 5.12 ~02:00 Bucharest: the B3 iPad video in Arad was published with the plan of 4.12, but George had rejected the same ad in
// Transit on 2.12 (as „C360 · AR · HIFU G · M2 iPad”); paused until he says again
// 5.12 ~14:00, George („2. da”, „1. bine”): Elysion in lei with the real photo from the clinic (as the ad that brought 7 leads)
// and „GARANTAT primii 20 de clienți”, a 9:16 for stories where the price sits in the middle; in the running lei ad set (budget and
// audience as they are). Then the studio ad stops, and the set goes back to all placements (feed-only made it ~60% dearer); the
// interest Meta found for „Aesthetics” was the philosophy one, out
const ELY_REAL_TEXT = 'PROPRIETARI DE SALOANE DIN ROMÂNIA! 📍 Laser Elysion Pro U, certificat medical: 85.600 lei în loc de 123.040 lei.\n\n' +
  '✅ Folosit foarte puțin, doar 6 luni\n✅ Își scoate banii din ~30 de pachete Full Body\n✅ Clienta revine de 6-8 ori: venit recurent din fiecare clientă\n✅ Producător european: Cocoon Medical (Spania)\n\n' +
  '🎁 Îți aducem GARANTAT primii 20 de clienți, cu reclamele noastre.\n➕ Livrare personală gratuită oriunde în țară.\n\n' +
  '📞 Sună acum: 0726 088 115 sau completează formularul și te sunăm azi.';
const ELY_REAL = { id: 'elysion-real-lei-2026-12-05', why: 'George 5.12: Elysion în lei cu poza reală și GARANTAT, feed + story, în setul care rulează', site: {
  cta: 'APPLY_NOW', ages: [25, 60], placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story', 'fb_reels', 'ig_reels'],
  campaigns: [intoSet({ name: 'C360 · Vânzare laser Elysion Pro U · formular · 4 · lei', adsetName: 'România · 25-60 · saloane · Advantage+', budget: 150, formId: '1528478846006503',
    ads: [{ name: 'Elysion Pro U · 85.600 lei · poza reală', image: 'elysion-real-lei.jpg', story: 'elysion-real-lei-story.jpg', text: ELY_REAL_TEXT,
      headlines: ['Laser Elysion Pro U · 85.600 lei', 'Îți aducem GARANTAT primii 20 de clienți', 'Își scoate banii din ~30 de pachete'], description: 'Certificat medical · în loc de 123.040 lei' }] }, '120252311577770103', '120252311579210103')],
  pauseAfter: [{ campaignId: '120252311582540103', name: 'Elysion Pro U · 85.600 lei (poza de studio)', why: 'înlocuită de reclama cu poza reală' }],
} };
const ELY_REAL_SET = { id: 'meta-ely-real-set-2026-12-05', act: 'act_4502494523405059', notBefore: '2026-12-05T12:20:00Z', why: 'Elysion lei: înapoi peste tot (feed, story, reels), fără interesul greșit (filosofie)', actions: [
  { campaignId: '120252311579210103', name: 'România · 25-60 · saloane · Advantage+ (Elysion lei)', why: 'toate plasările; interesele corecte',
    targeting: { publisher_platforms: undefined, facebook_positions: undefined, instagram_positions: undefined,
      flexible_spec: [{ interests: [{ id: '6002839660079', name: 'Cosmetice' }, { id: '6003088846792', name: 'Saloane de înfrumuseţare' }], behaviors: [{ id: '6002714898572', name: 'Small business owners' }] }] } },
] };
// 5.12 ~17:00: Arad laba gâștei, the new creatives 31-33 (since 5.12 00:36): 46 lei, 0 leads; the old ones they replaced had
// 5 leads on 4.12 (roșu 11,7 lei/lead, alb 17 lei/lead): the two good old ones back, the new three off. B3 iPad TM over 20 lei
// a lead on 2 days (21,3): its budget down 70 → 55, not off (the iPad format is the cheapest over time)
const O145_AR_BACK = { id: 'meta-o145-ar-back-2026-12-05', act: 'act_4502494523405059', why: 'Laba gâștei Arad: înapoi creativele vechi care aduceau leaduri, oprite cele noi (0 leaduri); B3 iPad TM -20%', actions: [
  { campaignId: '120252297229620103', name: 'C360 · AR · HIFU Ochi 145 · formular · roșu (vechi)', status: 'ACTIVE', why: '4.12: 3 leaduri la 11,7 lei' },
  { campaignId: '120252297183570103', name: 'C360 · AR · HIFU Ochi 145 · formular · alb (vechi)', status: 'ACTIVE', why: '4.12: 2 leaduri la 17 lei' },
  { campaignId: '120252311278470103', name: 'C360 · AR · HIFU Ochi 145 · formular · 31 alb', status: 'PAUSED', why: '0 leaduri la 15 lei' },
  { campaignId: '120252311278900103', name: 'C360 · AR · HIFU Ochi 145 · formular · 32 roșu', status: 'PAUSED', why: '0 leaduri la 8 lei' },
  { campaignId: '120252311279230103', name: 'C360 · AR · HIFU Ochi 145 · formular · 33 negru', status: 'PAUSED', why: '0 leaduri la 24 lei' },
  { campaignId: '120252190596750103', name: 'C360 · TM · HIFU G · B3 iPad', daily: 55, why: '21,3 lei/lead pe 2 zile' },
] };
const FDS_CALD_OFF = { id: 'meta-fds-cald-off-2026-12-05', act: 'act_4502494523405059', why: 'Fața de sărbători: varianta caldă pierde clar în fața celei negru-auriu, în ambele orașe (0 leaduri vs 3)', actions: [
  { campaignId: '120252311271460103', name: 'C360 · TM · Fața de sărbători · formular · cald', status: 'PAUSED', why: '0 leaduri la ~17 lei; negru-auriu din TM: 2 leaduri' },
  { campaignId: '120252311273500103', name: 'C360 · AR · Fața de sărbători · formular · cald', status: 'PAUSED', why: '0 leaduri la ~19 lei; negru-auriu din AR: 1 lead' },
] };
const FDS_STOP = { id: 'meta-fds-stop-2026-12-23', act: 'act_4502494523405059', notBefore: '2026-12-23T21:59:00Z', why: 'Fața de sărbători se termină după 23.12', actions: [
  { campaignId: '120252311271460103', name: 'C360 · TM · Fața de sărbători · formular · cald', status: 'PAUSED', why: 'oferta de sărbători s-a terminat' },
  { campaignId: '120252311272270103', name: 'C360 · TM · Fața de sărbători · formular · negru-auriu', status: 'PAUSED', why: 'oferta de sărbători s-a terminat' },
  { campaignId: '120252311273500103', name: 'C360 · AR · Fața de sărbători · formular · cald', status: 'PAUSED', why: 'oferta de sărbători s-a terminat' },
  { campaignId: '120252311274110103', name: 'C360 · AR · Fața de sărbători · formular · negru-auriu', status: 'PAUSED', why: 'oferta de sărbători s-a terminat' },
] };
const B3_AR_HOLD = { id: 'meta-b3-ar-hold-2026-12-05', act: 'act_4502494523405059', why: 'B3 iPad Arad oprită: George o respinsese pe 2.12, așteaptă confirmarea lui', actions: [
  { campaignId: '120252311282220103', name: 'C360 · AR · HIFU G · B3 iPad', status: 'PAUSED', why: 'respinsă de George în Transit pe 2.12' },
] };
const O145_BACK = { id: 'meta-o145-back-2026-12-04', act: 'act_4502494523405059', why: 'George: ridurile (HIFU laba gâștei 145) pornite, TM și AR, 70 lei/zi', actions: [
  { campaignId: '120252284814520103', name: 'C360 · TM · HIFU Ochi 145 · site', daily: 70, why: 'buget 70 lei/zi' },
  { campaignId: '120252285065970103', name: 'C360 · AR · HIFU Ochi 145 · site', daily: 70, why: 'buget 70 lei/zi' },
  { campaignId: '120252284814520103', name: 'C360 · TM · HIFU Ochi 145 · site', status: 'ACTIVE', why: 'cerut de George' },
  { campaignId: '120252285065970103', name: 'C360 · AR · HIFU Ochi 145 · site', status: 'ACTIVE', why: 'cerut de George' },
] };
// and Meta's own automated rules (Ads Manager → Reguli) in centru pls that act on our campaigns: DISABLED (a rule that only
// notifies is left as it is). Only a rule scoped to campaigns, ad sets or ads that are all ours (by id, or by a name filter
// that isn't another business's prefix); one on the whole account or mixed with ARANCA / BRAZI is not touched, only listed
// (in the job's log and in the word to the owner)
const META_RULES_OFF = { id: 'meta-rules-off-2026-12-03', act: 'act_4502494523405059', why: 'George: regulile automate Meta de pe campaniile noastre dezactivate', rules: true };
// 3.12 ~17:35 UTC, George („Asta îmi place, postează doar pe asta”): the HIFU gușă product page's own card as the ad (people land
// on the same card), Timișoara and Arad, 70 lei/zi each, women 28-64, 10 km, 4:5 feeds + 9:16 stories, Purchase on the pixel
const HP_TEXT = (up, city, rating) => up + '! 📍 HIFU gușă: 190 lei în loc de 290, la plata online.\n\n' +
  '✅ Strânge pielea de sub bărbie\n✅ Fără ace, fără operație\n✅ 10-15 minute, fără pauză\n✅ ' + rating + ' pe Google\n\n' +
  '👉 Apasă pe „Află mai multe”, alege ora la clinica din ' + city + ' și plătește online.\n\nRezultatele diferă de la o persoană la alta.';
const hpage = (k, up, city, slug, rating) => {
  const n = 'C360 · ' + k.toUpperCase() + ' · HIFU G pagina · site';
  return { name: n, adsetName: n, utm: 'c360-' + k + '-hifu-pagina-site', city, radiusKm: 10, budget: 70,
    ads: [{ name: n, image: 'hifu-pagina-' + k + '.jpg', story: 'hifu-pagina-' + k + '-story.jpg', path: 'tratament-hifu?zona=gusa&oras=' + slug, utmContent: 'hifu-pagina',
      text: HP_TEXT(up, city, rating), headlines: ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅', 'ÎȚI ALEGI ORA ONLINE 👉'], description: 'Plătești online, alegi ora' }] };
};
const SITE_HIFU_PAGE = { id: 'site-hifu-pagina-2026-12-03', why: 'George 3.12 („postează doar pe asta”): cardul paginii HIFU gușă ca reclamă, TM și AR, 70 lei/zi', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'LEARN_MORE', ages: [28, 64], urlTags: 'c360_ad={{ad.id}}',
  placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story', 'fb_reels', 'ig_reels'],
  campaigns: [hpage('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9'), hpage('ar', 'ARAD', 'Arad', 'arad', '5,0')],
} };
// 3.12 ~19:10 UTC, George („sunt amândouă… le vreau și pe site și pe lead form”): laser Full Body, Timișoara only, the two
// landscape ads (8 ședințe 390 lei/ședință = 3.120 în loc de 7.360; 1 ședință 490 în loc de 920), each on the site (Purchase) and
// by lead form (a new laser form copied from the Timișoara one), 70 lei/zi each; women 22-55, 12 km, feeds (the pictures are 1,91:1)
const EL_FORM_Q = [
  { type: 'CUSTOM', key: 'zone_epilare', label: 'Ce zone vrei să epilezi? ✨', options: choicesO('zone_epilare', ['Full Body', 'Picioare', 'Inghinal și axile', 'Altă zonă']) },
  { type: 'CUSTOM', key: 'laser_inainte', label: 'Ai mai făcut epilare laser?', options: choicesO('laser_inainte', ['Nu, ar fi prima dată', 'Da, am mai făcut']) },
  { type: 'CUSTOM', key: 'cand_incepi', label: 'Și tu când ai vrea să începi? 😊', options: choicesO('cand_incepi', ['Săptămâna asta', 'Luna asta', 'Doar mă informez']) },
  { type: 'FULL_NAME' }, { type: 'PHONE' },
];
const FORM_LASER_TM = { id: 'form-laser-tm-2026-12-03', why: 'Formular nou epilare laser Full Body, Timișoara (copiat din cel de gușă, care rămâne la fel)', formSite: {
  formId: '1649159630586598', keep: true, name: 'Epilare laser Full Body · Timișoara · site', location: 'Timișoara', questions: EL_FORM_Q,
  headline: 'Epilare laser Full Body: de la 390 lei/ședință',
  intro: { title: 'Epilare laser Full Body', text: 'Laser certificat medical, Elysion Pro U. 8 ședințe: 3.120 lei în loc de 7.360. O ședință: 490 lei în loc de 920. Răspunde la 3 întrebări și te sunăm să-ți alegem ora.' },
  page: { title: 'Mulțumim! 🤍', body: 'Te sunăm în cel mai scurt timp să-ți alegem ora. Vrei să rezervi direct? Alege pachetul și ora online.', button_type: 'VIEW_WEBSITE', button_text: 'Rezervă online 👉',
    website_url: 'https://www.centrul360.com/tratament-epilare?oras=timisoara&utm_source=facebook&utm_medium=leadform&utm_campaign=laser-form-tm' } } };
// 3.12 ~21:10 UTC, George: „Nu e bun deloc formularul de la epilare laser. Vreau să-l faci asemănător unul la unul cu celelalte
// la HIFU gușă, care merg foarte bine… doar întrebările axate pe epilare laser și finalul cam tot același”. A new copy of the
// HIFU gușă TM form (1649159630586598, the winner) as it is: contact first (phone, name, email), then 3 questions in the
// same words and order, about the laser; no intro (the gușă one has none), the same ending (ÎNCĂ NU AI TERMINAT!, the home
// page). The two laser lead ads move into it; the first laser form is archived once nothing sends into it
const EL_FORM_Q2 = [
  { type: 'PHONE' }, { type: 'FULL_NAME' }, { type: 'EMAIL' },
  { type: 'CUSTOM', key: 'q1_ce_zona_ai_vrea_sa_epilezi', label: 'Ce zonă ai vrea să epilezi cel mai mult? ❤️', options: choicesO('q1_ce_zona_ai_vrea_sa_epilezi', ['Tot corpul (Full Body)', 'Picioarele', 'Inghinal și axile', 'Nu sunt sigură, aș vrea o recomandare']) },
  { type: 'CUSTOM', key: 'q2_ai_mai_facut_epilare_laser', label: 'Ai mai făcut până acum epilare laser?', options: choicesO('q2_ai_mai_facut_epilare_laser', ['Nu, ar fi prima dată', 'Da, am mai făcut laser', 'Am încercat alte metode']) },
  { type: 'CUSTOM', key: 'q3_si_tu_cand_ai_vrea_sa_incepi', label: 'Și tu când ai vrea să începi? 😊', options: choicesO('q3_si_tu_cand_ai_vrea_sa_incepi', ['Cât mai curând', 'În următoarea săptămână', 'În următoarele 2-4 săptămâni', 'Momentan doar mă informez']) },
];
const FORM_LASER_TM2 = { id: 'form-laser-tm-v2-2026-12-03', why: 'Formularul de epilare laser TM refăcut după cel de HIFU gușă (George)', formSite: {
  formId: '1649159630586598', keep: true, name: 'Epilare laser Full Body · Timișoara · site 2', location: 'Timișoara', questions: EL_FORM_Q2,
  moveFrom: ['2897897367258806'], archive: '2897897367258806',
  page: { title: '⚠️ ÎNCĂ NU AI TERMINAT!', body: 'Mai ai un pas 👇 Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.', button_type: 'VIEW_WEBSITE', button_text: 'VEZI MAI MULTE 👉',
    website_url: 'https://www.centrul360.com/?utm_source=facebook&utm_medium=leadform&utm_campaign=laser-form-tm' } } };
const EL_TEXT = (offer, cta) => 'TIMIȘOARA! 📍 Epilare laser Full Body, cu laser certificat medical (Elysion Pro U).\n\n' + offer + '\n\n' +
  '✅ Gata cu ras și ceară\n✅ Răcire activă: senzație mult mai blândă\n✅ Garanție scrisă: dacă părul crește la loc, continuăm gratuit\n✅ 4,9 pe Google\n\n' + cta;
const EL_PACHET = '💸 8 ședințe: 390 lei/ședință, adică 3.120 lei în loc de 7.360 (-57%).';
const EL_SEDINTA = '💸 O ședință Full Body: 490 lei în loc de 920 (-47%), fără pachet.';
const EL_SITE_CTA = '👉 Apasă pe „Află mai multe”, alege ora online și plătește pe site.';
const EL_LEAD_CTA = '👉 Apasă pe „Înscrie-te”, răspunde la 3 întrebări și te sunăm noi să-ți alegem ora.';
const elCamp = (kind, label, img, offer, site) => {
  const n = 'C360 · TM · Laser ' + label + ' · ' + (site ? 'site' : 'formular');
  const ad = { name: n, image: img, text: EL_TEXT(offer, site ? EL_SITE_CTA : EL_LEAD_CTA),
    headlines: kind === 'p' ? ['FULL BODY: 390 LEI/ȘEDINȚĂ 👉', 'LASER CERTIFICAT MEDICAL ✅', '3.120 LEI ÎN LOC DE 7.360'] : ['O ȘEDINȚĂ FULL BODY: 490 LEI 👉', 'LASER CERTIFICAT MEDICAL ✅', '490 LEI ÎN LOC DE 920'],
    description: 'Elysion Pro U, garanție scrisă' };
  if (site) Object.assign(ad, { path: 'tratament-epilare?oras=timisoara', utmContent: 'laser-' + (kind === 'p' ? 'pachet' : 'sedinta') });
  return Object.assign({ name: n, adsetName: n, city: 'Timișoara', radiusKm: 12, budget: 70, ads: [ad] }, site ? { utm: 'c360-tm-laser-' + (kind === 'p' ? 'pachet' : 'sedinta') + '-site' } : { formJob: FORM_LASER_TM.id });
};
const SITE_LASER_EL = { id: 'site-laser-el-2026-12-03', why: 'George 3.12: epilarea laser (pachetul 390/ședință și o ședință 490) pe site, Timișoara, 70 lei/zi fiecare', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'LEARN_MORE', ages: [22, 55], urlTags: 'c360_ad={{ad.id}}', placements: ['fb_feed', 'ig_feed'],
  campaigns: [elCamp('p', '8 ședințe', 'el-pachet-tm-191.jpg', EL_PACHET, true), elCamp('s', '1 ședință', 'el-sedinta-tm-191.jpg', EL_SEDINTA, true)] } };
const LEADS_LASER_EL = { id: 'leads-laser-el-2026-12-03', why: 'George 3.12: epilarea laser (pachetul și o ședință) cu formular, Timișoara, 70 lei/zi fiecare', site: {
  cta: 'SIGN_UP', ages: [22, 55], placements: ['fb_feed', 'ig_feed'],
  campaigns: [elCamp('p', '8 ședințe', 'el-pachet-tm-191.jpg', EL_PACHET, false), elCamp('s', '1 ședință', 'el-sedinta-tm-191.jpg', EL_SEDINTA, false)] } };
// 3.12 ~20:00 UTC, George: the laser for salons again, only for leads („doar reclama, încă nu luăm decizii”): 18.900 € în loc de
// 23.000 €, the only bonus 20 clients on it, his phone; one CBO campaign, 100 lei/zi, all Romania, the 2 creatives in one ad set
const ELYSION_U_TEXT = 'Ai un salon sau o clinică? 📍 Adaugă epilarea laser.\n\n' +
  'Laser Elysion Pro U, certificat medical: 18.900 € în loc de 23.000 €.\n\n' +
  '🎁 Îți aducem noi primii 20 de clienți pe aparat, cu reclamele noastre.\n\n' +
  '📞 Sună acum: 0726 088 115 sau completează formularul și te sunăm azi.';
const ELYSION_U = { id: 'elysion-u-sale-2026-12-03', why: 'George 3.12: laserul Elysion Pro U pentru saloane, 18.900 €, formular, CBO 100 lei/zi, toată România', b2b: {
  interest: 'Vânzare laser Elysion Pro',
  form: {
    name: 'Elysion Pro U · vânzare · saloane · 18.900 €',
    intro: { title: 'Laser Elysion Pro U · 18.900 €', text: 'Certificat medical. În loc de 23.000 €. Îți aducem noi primii 20 de clienți pe aparat. Răspunde la 4 întrebări și te sunăm azi.' },
    questions: [
      { type: 'CUSTOM', key: 'are_salon', label: 'Ai deja un salon sau o clinică?', options: choices('are_salon', ['Da, am salon sau clinică', 'Îmi deschid unul în curând', 'Nu, cumpăr pentru mine']) },
      { type: 'CUSTOM', key: 'face_epilare', label: 'Faceți deja epilare laser?', options: choices('face_epilare', ['Da, cu alt aparat', 'Nu încă, vreau să încep']) },
      { type: 'CUSTOM', key: 'cand_cumpara', label: 'Când vrei să cumperi?', options: choices('cand_cumpara', ['Luna asta', 'În 1-3 luni', 'Doar mă informez']) },
      { type: 'CUSTOM', key: 'cum_plateste', label: 'Cum ai plăti?', options: choices('cum_plateste', ['Integral', 'Leasing sau credit', 'Încă nu știu']) },
      { type: 'CUSTOM', key: 'oras_salon', label: 'În ce oraș e salonul?' },
      { type: 'FULL_NAME' }, { type: 'PHONE' },
    ],
    ending: { title: 'Mulțumim! 🤍', body: 'Te sunăm azi cu toate detaliile despre aparat și cum îți aducem primii 20 de clienți. Vrei să vorbim acum?', button_type: 'CALL_BUSINESS', button_text: 'Sună acum', business_phone_number: '+40726088115' },
  },
  campaign: { name: 'C360 · Vânzare laser Elysion Pro U · formular · CBO', adsetName: 'România · 25-60 · saloane · Advantage+', adName: 'Elysion Pro U · Ai un salon?',
    cbo: true, budget: 100, ages: [25, 60], image: 'elysion-u-a.jpg', cta: 'APPLY_NOW', text: ELYSION_U_TEXT,
    more: [{ adName: 'Elysion Pro U · Laser pentru salonul tău', image: 'elysion-u-b.jpg' }],
    headlines: ['Laser Elysion Pro U · 18.900 €', '+ 20 de clienți aduși de noi pe aparat', 'Epilare laser pentru salonul tău'],
    description: 'Certificat medical · în loc de 23.000 €',
    interests: ['Beauty salon', 'Cosmetics', 'Aesthetics', 'Laser hair removal'], behaviors: ['Small business owners'] },
} };
// 4.12 ~13:30 Bucharest, George: the Elysion Pro U again with a new creative („e problemă de creative”): the old winning ad's title
// (PROPRIETARI DE SALOANE DIN ROMÂNIA!, 7 leaduri la ~19 lei), a studio picture of the device (AI, from its own photos), the
// money it brings, the bonus said plainly, the free delivery (George: „și aia cu transportul gratuit”); the same offer and form questions, a new campaign (CBO 100 lei/zi, all of Romania)
const ELYSION_U2_TEXT = 'PROPRIETARI DE SALOANE DIN ROMÂNIA! 📍 Laser Elysion Pro U, certificat medical: 18.900 € în loc de 23.000 €.\n\n' +
  '✅ Folosit foarte puțin, doar 6 luni\n' +
  '✅ Își scoate banii din ~30 de pachete Full Body\n' +
  '✅ Clienta revine de 6-8 ori: venit recurent din fiecare clientă\n' +
  '✅ Producător european: Cocoon Medical (Spania)\n\n' +
  '🎁 BONUS: îți aducem primii 20 de clienți, cu reclamele noastre.\n' +
  '➕ Livrare gratuită oriunde în țară.\n\n' +
  '📞 Sună acum: 0726 088 115 sau completează formularul și te sunăm azi.';
// the first run made form „· 2” for an earlier version of the picture; the approved version could not reuse its name (Meta: name
// taken), so the job ran out of tries: a new id, form and campaign „· 3”
const ELYSION_U2 = { id: 'elysion-u3-sale-2026-12-04', why: 'George 4.12: Elysion Pro U cu creativ nou (titlul care a vândut), formular, CBO 100 lei/zi, toată România', b2b: {
  interest: ELYSION_U.b2b.interest,
  form: Object.assign({}, ELYSION_U.b2b.form, { name: 'Elysion Pro U · vânzare · saloane · 18.900 € · 3' }),
  campaign: { name: 'C360 · Vânzare laser Elysion Pro U · formular · 3', adsetName: 'România · 25-60 · saloane · Advantage+', adName: 'Elysion Pro U · Proprietari de saloane',
    cbo: true, budget: 100, ages: [25, 60], image: 'elysion-u-h.jpg', cta: 'APPLY_NOW', text: ELYSION_U2_TEXT,
    headlines: ['Laser Elysion Pro U · 18.900 €', 'BONUS: îți aducem primii 20 de clienți', 'Își scoate banii din ~30 de pachete'],
    description: 'Certificat medical · în loc de 23.000 €',
    interests: ['Beauty salon', 'Cosmetics', 'Aesthetics', 'Laser hair removal'], behaviors: ['Small business owners'] },
} };
// 5.12 ~02:30 Bucharest, George: „Pune aparatul la 16.000 de euro… fără alte aparate” (salon owners asked for the laser alone;
// 16.000 € is the price he gives them). Euro or lei is tested: the same ad, two campaigns of 50 lei/day (85.600 lei = 16.000 €
// at the ECB rate of 4.12, 5,3496); the · 3 campaign (18.900 €) stops once these exist
const ELY16_TEXT = (price, old) => 'PROPRIETARI DE SALOANE DIN ROMÂNIA! 📍 Laser Elysion Pro U, certificat medical: ' + price + ' în loc de ' + old + '.\n\n' +
  '✅ Folosit foarte puțin, doar 6 luni\n✅ Își scoate banii din ~30 de pachete Full Body\n✅ Clienta revine de 6-8 ori: venit recurent din fiecare clientă\n✅ Producător european: Cocoon Medical (Spania)\n\n' +
  '🎁 BONUS: îți aducem primii 20 de clienți, cu reclamele noastre.\n➕ Livrare gratuită oriunde în țară.\n\n' +
  '📞 Sună acum: 0726 088 115 sau completează formularul și te sunăm azi.';
const ely16 = (cur, price, old, img) => ({ id: 'elysion-16k-' + cur + '-2026-12-05', why: 'George 5.12: Elysion Pro U la 16.000 €, doar laserul, varianta în ' + (cur === 'eur' ? 'euro' : 'lei'), b2b: {
  interest: ELYSION_U.b2b.interest,
  form: Object.assign({}, ELYSION_U.b2b.form, { name: 'Elysion Pro U · vânzare · saloane · ' + price + ' · 4',
    intro: { title: 'Laser Elysion Pro U · ' + price, text: 'Certificat medical. În loc de ' + old + '. Îți aducem noi primii 20 de clienți pe aparat. Răspunde la 4 întrebări și te sunăm azi.' } }),
  campaign: { name: 'C360 · Vânzare laser Elysion Pro U · formular · 4 · ' + (cur === 'eur' ? 'euro' : 'lei'), adsetName: 'România · 25-60 · saloane · Advantage+', adName: 'Elysion Pro U · ' + price,
    cbo: true, budget: 50, ages: [25, 60], image: img, cta: 'APPLY_NOW', text: ELY16_TEXT(price, old),
    headlines: ['Laser Elysion Pro U · ' + price, 'BONUS: îți aducem primii 20 de clienți', 'Își scoate banii din ~30 de pachete'],
    description: 'Certificat medical · în loc de ' + old,
    interests: ['Beauty salon', 'Cosmetics', 'Aesthetics', 'Laser hair removal'], behaviors: ['Small business owners'] },
} });
const ELY16_EUR = ely16('eur', '16.000 €', '23.000 €', 'elysion-u-16k-eur.jpg');
const ELY16_LEI = ely16('lei', '85.600 lei', '123.040 lei', 'elysion-u-16k-lei.jpg');
// the two 16.000 € campaigns in the feeds only (as · 3: in stories the question covered the price), then · 3 (18.900 €) off
const FEED_ONLY = { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed'], instagram_positions: ['stream'] };
const ELY16_FEEDS = { id: 'meta-ely16-feeds-2026-12-05', act: 'act_4502494523405059', why: 'Elysion 16.000 €: doar în feed; · 3 (18.900 €) oprită', actions: [
  { campaignId: '120252311492410103', ofCampaign: true, name: 'C360 · Vânzare laser Elysion Pro U · formular · 4 · euro', why: 'doar feed', targeting: FEED_ONLY },
  { campaignId: '120252311577770103', ofCampaign: true, name: 'C360 · Vânzare laser Elysion Pro U · formular · 4 · lei', why: 'doar feed', targeting: FEED_ONLY },
  { campaignId: '120252301949820103', name: 'C360 · Vânzare laser Elysion Pro U · formular · 3', status: 'PAUSED', why: 'înlocuită de 16.000 € (George 5.12)' },
] };
// 5.12 morning, George: the lei price (85.600 lei) is the one he believes in; the euro variant off, lei up to 150 lei/day
const ELY16_LEI_ONLY = { id: 'meta-ely16-lei-only-2026-12-05', act: 'act_4502494523405059', why: 'George: Elysion doar cu prețul în lei, 150 lei/zi', actions: [
  { campaignId: '120252311492410103', name: 'C360 · Vânzare laser Elysion Pro U · formular · 4 · euro', status: 'PAUSED', why: 'George vrea prețul în lei' },
  { campaignId: '120252311577770103', name: 'C360 · Vânzare laser Elysion Pro U · formular · 4 · lei', daily: 150, why: 'George: varianta în lei, buget mai mare' },
] };
const SITE_40K = { id: 'site-40k-slim-2026-12-03', why: 'George 3.12 („Publică-le așa”): 40K Slim, 3 video-uri × TM (70) și AR (50) lei/zi, pe site', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'LEARN_MORE', ages: [28, 60], urlTags: 'c360_ad={{ad.id}}',
  placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    k40('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9', 70, 'video complet', 'tm-complet'),
    k40('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9', 70, 'video simplu', 'simplu'),
    k40('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9', 70, 'doar video', 'video'),
    k40('ar', 'ARAD', 'Arad', 'arad', '5,0', 50, 'video complet', 'ar-complet'),
    k40('ar', 'ARAD', 'Arad', 'arad', '5,0', 50, 'video simplu', 'simplu'),
    k40('ar', 'ARAD', 'Arad', 'arad', '5,0', 50, 'doar video', 'video'),
  ],
} };
const SITE_BG_INTO = { id: 'site-blackgold-into-2026-12-03', why: 'Negru-auriu (rama aurie) în cele 4 campanii de pe site care rulează, fără buget în plus', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'LEARN_MORE', ages: [28, 64], urlTags: 'c360_ad={{ad.id}}',
  placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story', 'fb_reels', 'ig_reels'],
  campaigns: [
    intoSet(Object.assign(g190('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9'), { ads: bgAds('gusa', 'tm', G190_TEXT('TIMIȘOARA', 'Timișoara', '4,9'), ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'MAI SUNT DOAR 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅']) }), '120252280398190103', '120252280398420103'),
    intoSet(Object.assign(g190('ar', 'ARAD', 'Arad', 'arad', '5,0'), { ads: bgAds('gusa', 'ar', G190_TEXT('ARAD', 'Arad', '5,0'), ['HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉', 'MAI SUNT DOAR 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅']) }), '120252280424100103', '120252280424640103'),
    intoSet(Object.assign(o145('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9'), { ads: bgAds('ochi', 'tm', O145_TEXT('TIMIȘOARA', 'Timișoara', '4,9'), ['HIFU LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 👉', '-50% LA PLATA ONLINE, MAI SUNT 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅']) }), '120252284814520103', '120252284815580103'),
    intoSet(Object.assign(o145('ar', 'ARAD', 'Arad', 'arad', '5,0'), { ads: bgAds('ochi', 'ar', O145_TEXT('ARAD', 'Arad', '5,0'), ['HIFU LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 👉', '-50% LA PLATA ONLINE, MAI SUNT 2 ZILE ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅']) }), '120252285065970103', '120252285066240103'),
  ],
} };
// HIFU laba gâștei by lead form (George 3.12), on the new forms of form-o145-tm/ar (c.formJob: they wait for them), 70 lei/zi each
const LO145_TEXT = (up, rating) => up + '! 📍 HIFU pe laba gâștei (zona ochilor): 145 lei în loc de 290.\n\n' +
  '✅ Fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Rezultate reale, fotografiate la noi în clinică\n✅ ' + rating + ' pe Google\n\n' +
  '👉 Apasă pe „Înscrie-te”, lasă-ne numărul și te sunăm să-ți alegem ora împreună.\n\nRezultatele diferă de la o persoană la alta.';
const lo145 = (k, up, city, rating) => ({ name: 'C360 · ' + k.toUpperCase() + ' · HIFU Ochi 145 · formular', adsetName: 'C360 · ' + k.toUpperCase() + ' · HIFU Ochi 145 · formular',
  city, radiusKm: 10, budget: 70, formJob: 'form-o145-' + k + '-2026-12-03',
  ads: [{ name: 'C360 · ' + k.toUpperCase() + ' · HIFU Ochi 145 · formular', image: 'g145-hifu-ochi-' + k + '.jpg', text: LO145_TEXT(up, rating),
    headlines: ['HIFU LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 👉', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅', 'TE SUNĂM NOI 👉'], description: '145 lei în loc de 290' }] });
const LEADS_O145 = { id: 'leads-hifu-o145-2026-12-03', why: 'George 3.12: HIFU laba gâștei cu formular, Timișoara și Arad, câte 70 lei pe zi, doar femei', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [lo145('tm', 'TIMIȘOARA', 'Timișoara', '4,9'), lo145('ar', 'ARAD', 'Arad', '5,0')],
} };
// 4.12 ~07:25 Bucharest, George: „Pune le și pe alea” + „Dar pune și cu formular”: the laba gâștei 145 layouts with the red and the
// black bar (case 23, saved by George 3.12) into the two running site ad sets (no budget added), and laba gâștei by lead form on
// the forms made 3.12 (TM 1422835826597323, AR 4450331578562312; LEADS_O145 never finished), white + red + black, 70 lei/zi each.
// The discount ends Sunday 6.12 23:59 (shop END0), so the new texts say Sunday
const O145_TEXT2 = (up, city, rating) => up + '! 📍 HIFU pe laba gâștei (zona ochilor): 145 lei în loc de 290, plătit online.\n\n' +
  '✅ Fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Rezultate reale, fotografiate la noi în clinică\n' +
  '✅ ' + rating + ' pe Google\n\n' +
  '⏰ -50% la plata online, doar până duminică la miezul nopții.\n\n' +
  '👉 Apasă pe „Află mai multe”, alege ora la clinica din ' + city + ' și plătește online.\n\nRezultatele diferă de la o persoană la alta.';
const O145_H2 = ['HIFU LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 👉', '-50% LA PLATA ONLINE, PÂNĂ DUMINICĂ ⏰', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅'];
const o145More = (k, up, city, slug, rating) => ['rosu', 'negru'].map((c) => ({ name: 'C360 · ' + k.toUpperCase() + ' · HIFU Ochi 145 · site · ' + (c === 'rosu' ? 'roșu' : 'negru'),
  image: 'o145-' + c + '-' + k + '.jpg', story: 'o145-' + c + '-' + k + '-story.jpg', path: 'tratament-hifu?zona=zona-ochilor&oras=' + slug,
  utmContent: 'o145-' + c, text: O145_TEXT2(up, city, rating), headlines: O145_H2, description: 'Plătești online, alegi ora' }));
const SITE_O145_MORE = { id: 'site-hifu-o145-more-2026-12-04', why: 'George: laba gâștei 145 cu bara roșie și neagră, în campaniile de site care rulează (fără buget în plus)', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'LEARN_MORE', ages: [28, 64], urlTags: 'c360_ad={{ad.id}}',
  placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story', 'fb_reels', 'ig_reels'],
  campaigns: [
    intoSet(Object.assign(o145('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9'), { ads: o145More('tm', 'TIMIȘOARA', 'Timișoara', 'timisoara', '4,9') }), '120252284814520103', '120252284815580103'),
    intoSet(Object.assign(o145('ar', 'ARAD', 'Arad', 'arad', '5,0'), { ads: o145More('ar', 'ARAD', 'Arad', 'arad', '5,0') }), '120252285065970103', '120252285066240103'),
  ],
} };
const LO145_TEXT2 = (up, rating) => up + '! 📍 HIFU pe laba gâștei (zona ochilor): 145 lei în loc de 290, cu -50% la plata online.\n\n' +
  '✅ Fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Rezultate reale, fotografiate la noi în clinică\n✅ ' + rating + ' pe Google\n\n' +
  '👉 Apasă pe „Înscrie-te”, lasă-ne numărul și te sunăm să-ți alegem ora. La final poți rezerva și online, direct.\n\nRezultatele diferă de la o persoană la alta.';
const lo145b = (k, up, city, rating, formId) => ({ name: 'C360 · ' + k.toUpperCase() + ' · HIFU Ochi 145 · formular', adsetName: 'C360 · ' + k.toUpperCase() + ' · HIFU Ochi 145 · formular',
  city, radiusKm: 10, budget: 70, formId,
  ads: [['alb', 'g145-hifu-ochi-' + k + '.jpg'], ['roșu', 'o145-rosu-' + k + '.jpg'], ['negru', 'o145-negru-' + k + '.jpg']].map(([c, image]) => ({
    name: 'C360 · ' + k.toUpperCase() + ' · HIFU Ochi 145 · formular · ' + c, image, text: LO145_TEXT2(up, rating),
    headlines: ['HIFU LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 👉', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅', 'TE SUNĂM NOI 👉'], description: '145 lei în loc de 290' })) });
const LEADS_O145B = { id: 'leads-hifu-o145-2026-12-04', why: 'George 4.12: HIFU laba gâștei și cu formular, Timișoara și Arad, câte 70 lei pe zi, doar femei', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [lo145b('tm', 'TIMIȘOARA', 'Timișoara', '4,9', '1422835826597323'), lo145b('ar', 'ARAD', 'Arad', '5,0', '4450331578562312')],
} };
// 4.12 ~09:00 Bucharest, George: „Da, crește”: TM HIFU G · hifu gușă (formular) 70 → 100 lei/zi (ieri+azi: 61 lei, 8 leaduri, 7,7 lei/lead)
const TM_HG_UP = { id: 'meta-tm-hg-up-2026-12-04', act: 'act_4502494523405059', why: 'George: TM hifu gușă (7,7 lei/lead) crescută la 100 lei/zi', actions: [
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', daily: 100, why: '8 leaduri la 7,7 lei' },
] };
// 4.12 ~11:40 Bucharest, George: „stinge ce are cpl mare și împinge spre cele cu cpl mic” (ieri+azi): off TM copertă 50+
// (27,8 lei/lead) and AR hifu gușă (22 lei/lead); up AR riduri formular (6,7 lei/lead) 70 → 100 and AR copertă 50+ (14,3) → +30%
// George, ~11:55: „nu creștem momentan nimic… la site mă refer”: no increase on the site (K40_TM_UP out of JOBS); the lead-form
// increases stay. The id changed so the increases run even if the stops-only version already ran
const CPL_SHIFT = { id: 'meta-cpl-shift-2026-12-04b', act: 'act_4502494523405059', why: 'George: oprite cele cu cost/lead mare, bugetul spre cele ieftine', actions: [
  { campaignId: '120251796512940103', name: 'TM HIFU G · copertă 50+', status: 'PAUSED', why: '27,8 lei/lead' },
  { campaignId: '120252287589300103', name: 'C360 · AR · HIFU G · hifu gușă', status: 'PAUSED', why: '22 lei/lead' },
  { campaignId: '120252297182460103', name: 'C360 · AR · HIFU Ochi 145 · formular', daily: 100, why: '6,7 lei/lead' },
  { campaignId: '120252287588520103', name: 'C360 · AR · HIFU G · copertă 50+', factor: 1.3, why: '14,3 lei/lead' },
] };
// 4.12 ~11:50 Bucharest, George („și la cele pe site?”): 40K Slim TM video simplu, the site's best (51 lei, 5 coșuri, 1 la plată), +30%
const K40_TM_UP = { id: 'meta-40k-tm-up-2026-12-04', act: 'act_4502494523405059', why: 'George: 40K Slim TM simplu (5 coșuri) +30%', actions: [
  { campaignId: '120252288398640103', name: 'C360 · TM · 40K Slim · video simplu · site', factor: 1.3, why: '5 coșuri la 51 lei' },
] };
// 4.12 ~12:05 Bucharest, George („deci nu omorâm nimic pe site?”): HIFU Ochi 145 TM site off (27 lei, 8 clicuri la 3,43, 0 coșuri;
// the TM laba gâștei form brings leads)
const O145_TM_SITE_OFF = { id: 'meta-o145-tm-site-off-2026-12-04', act: 'act_4502494523405059', why: 'Riduri TM pe site: 0 coșuri, oprită', actions: [
  { campaignId: '120252284814520103', name: 'C360 · TM · HIFU Ochi 145 · site', status: 'PAUSED', why: '27 lei, 0 coșuri' },
] };
// 4.12 ~12:20 Bucharest, George: „stinge-le, e problemă de creative”: Elysion Pro U (60 lei, 18 clicuri, 0 leaduri) off; a new
// creative with the old winning ad's arguments (7 leaduri la ~19 lei) comes next, after his „da”
const ELYSION_U_OFF = { id: 'meta-elysion-u-off-2026-12-04', act: 'act_4502494523405059', why: 'George: Elysion Pro U oprită (0 leaduri), creativ nou', actions: [
  { campaignId: '120252289834850103', name: 'C360 · Vânzare laser Elysion Pro U · formular · CBO', status: 'PAUSED', why: '60 lei, 0 leaduri' },
] };
// 4.12 ~13:50 Bucharest (the hourly check): 40K Slim AR video complet off: today 28 lei for 2 real visits (14 lei/visit, site count),
// 0 carts; yesterday+today 37 lei, 1 cart. The AR simplu (5 visits, a checkout) stays
const K40_AR_COMPLET_OFF = { id: 'meta-40k-ar-complet-off-2026-12-04', act: 'act_4502494523405059', why: '40K Slim AR complet: 14 lei pe vizită, 0 coșuri azi', actions: [
  { campaignId: '120252288413390103', name: 'C360 · AR · 40K Slim · video complet · site', status: 'PAUSED', why: '28 lei azi, 2 vizite, 0 coșuri' },
] };
// 4.12 ~14:00 Bucharest, George: „lasă-le doar pe cele cu cost pe vizită bun / cost pe lead bun” (good: lead ≤ ~15 lei, real visit
// ≤ ~3 lei, ieri+azi): off the 40K Slim pair (4,3 and 4,6 lei per real visit), riduri TM formular (21 lei/lead) and AR copertă 50+
// (18 lei/lead). Stay: TM hifu gușă (10), riduri AR formular (11), riduri AR site (1,6-2,5 lei/visit), Elysion (new)
const ONLY_GOOD_0412 = { id: 'meta-only-good-2026-12-04', act: 'act_4502494523405059', why: 'George: rămân doar cele cu cost pe vizită / lead bun', actions: [
  { campaignId: '120252288398640103', name: 'C360 · TM · 40K Slim · video simplu · site', status: 'PAUSED', why: '4,3 lei pe vizită reală' },
  { campaignId: '120252288415120103', name: 'C360 · AR · 40K Slim · video simplu · site', status: 'PAUSED', why: '4,6 lei pe vizită reală' },
  { campaignId: '120252297137130103', name: 'C360 · TM · HIFU Ochi 145 · formular', status: 'PAUSED', why: '21 lei/lead' },
  { campaignId: '120252287588520103', name: 'C360 · AR · HIFU G · copertă 50+', status: 'PAUSED', why: '18 lei/lead' },
] };
// 4.12 ~18:05 Bucharest, George's screenshot (Instagram Story): in the stories the lead form's first question covers the price and
// the bonus of the 4:5 picture. The Elysion · 3 ad set to the feeds only (Facebook and Instagram), where the picture shows whole
const ELYSION_FEEDS = { id: 'meta-elysion3-feeds-2026-12-04', act: 'act_4502494523405059', why: 'Elysion: doar în feed (în story întrebarea acoperă prețul)', actions: [
  { campaignId: '120252301949820103', ofCampaign: true, name: 'C360 · Vânzare laser Elysion Pro U · formular · 3', why: 'doar feed',
    targeting: { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed'], instagram_positions: ['stream'] } },
] };
// B3, Timișoara: the iPad video with the real case (case 16 on the clinic's iPad, HIFU gușă 190; she says „hifu” and
// „mai avem doar 5 locuri săptămâna aceasta”, so the text says 5), cut to 4:5, on the simple form
const B3_TEXT = 'TIMIȘOARA! 📍 Căutăm 5 doamne din Timișoara care doresc o bărbie și un gât mai definite, fără operație.\n\n' +
  '✅ HIFU gușă: o singură ședință, fără ace\n✅ Te întorci la treabă în aceeași zi\n✅ 190 lei în loc de 290, doar 5 locuri săptămâna aceasta\n\n' +
  '👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.';
const LEADS_B3_TM = { id: 'leads-b3-ipad-tm-2026-11-30', why: 'Planul B: video-ul iPad cu cazul real (HIFU gușă Timișoara), ca reclamă nouă, 4:5', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [vslLead('C360 · TM · HIFU G · B3 iPad', 'Timișoara', 40, '1649159630586598', 'b3-ipad-gusa-tm', B3_TEXT, ['CĂUTĂM 5 DOAMNE DIN TIMIȘOARA 👉', 'DOAR 5 LOCURI LA 190 LEI ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'], 'O singură ședință')],
} };
// 30.11 ~10:20: the B3 job's first run made its campaign before its run was cut, unrecorded; the retry made it again. The
// copy the job did not record (campaign 120252190498080103, ad 120252190499120103) is paused; the recorded one runs
const B3_DUP_STOP = { id: 'leads-b3-dup-stop-2026-11-30', act: 'act_4502494523405059', why: 'Dublura reclamei B3 iPad (aceeași reclamă de două ori)', actions: [
  { campaignId: '120252190498080103', name: 'C360 · TM · HIFU G · B3 iPad (dublura)', status: 'PAUSED', why: 'dublură, rulează cea înregistrată de job' },
] };
// 30.11 10:55, the plan's site rule made sharper by the women's clicks (what=funnel): Arad's site video HIFU gușă spent
// 27 lei on 1 link click (CTR 0,2%; Timișoara's: 8 lei a click and a paid order). The weaker video stops first; Arad's
// -50% video keeps the ad set's budget until 30 lei, then the campaign stops if a click still costs more than 15 lei
const SITE_AR_GUSA_STOP = { id: 'site-ar-gusa-stop-2026-11-30', act: 'act_4502494523405059', why: 'Video-ul HIFU gușă de pe site, Arad: 27 lei pe un singur clic', actions: [
  { campaignId: '120252186730860103', name: 'C360 · AR · VSL HIFU G · site (reclama)', status: 'PAUSED', why: '27 lei, un singur clic pe link (CTR 0,2%)' },
] };
// 30.11 ~11:15, George: „foarte foarte rău merg reclamele pe lead”. The 4 VSL videos on the form: 52 lei, 27 forms opened,
// not one sent (the forms are whole: what=form, active, with leads until last night). Stopped now, not at 25 lei each; the
// form keeps only the two proven pictures started this morning (B2 Arad, B3 Timișoara) as today's last test of the form
const LEADS_VSL_STOP = { id: 'leads-vsl-stop-2026-11-30', act: 'act_4502494523405059', why: 'George: reclamele pe formular merg foarte rău; video-urile VSL: 27 de formulare deschise, niciun lead', actions: [
  { campaignId: '120252187328190103', name: 'C360 · TM · HIFU G · VSL A Liposucție (reclama)', status: 'PAUSED', why: 'niciun lead' },
  { campaignId: '120252187334830103', name: 'C360 · TM · HIFU G · VSL B Căutăm (reclama)', status: 'PAUSED', why: 'niciun lead' },
  { campaignId: '120252187572660103', name: 'C360 · AR · HIFU G · VSL A Liposucție (reclama)', status: 'PAUSED', why: 'niciun lead' },
  { campaignId: '120252187723820103', name: 'C360 · AR · HIFU G · VSL B Căutăm (reclama)', status: 'PAUSED', why: 'niciun lead' },
] };
// 30.11 ~11:30, George: „foarte foarte rău merg reclamele pe lead, astea pe site să zicem că încă are potențial dar nici
// alea nu mă dau pe spate”. The last days of Black Friday on the site, shown to the women who already know us: opened a
// form and didn't send it (90 days), engaged with the Page or Instagram (a year), visited the site (60 days); in each
// city, women 28-64 within 15 km, the -50% video („Ai ratat Black Friday-ul? Nu l-ai ratat.”), on its own budget
const AUD_WARM = { id: 'aud-warm-2026-11-30', why: 'Publicurile calde: formular deschis și netrimis, pagina, Instagramul, vizitatorii site-ului', audience: { kinds: [['form_open', 90], ['page_engaged', 365], ['ig_engaged', 365], ['site_visitors', 60]] } };
const siteWarm = (k, up, slug, city, budget) => ({ name: 'C360 · ' + k.toUpperCase() + ' · Cald -50% · site', utm: 'c360-' + k + '-cald-site', city, budget, radiusKm: 15, adsetName: 'C360 · ' + k.toUpperCase() + ' · Cald -50% · site', audJob: 'aud-warm-2026-11-30', ads: [
  vslAd('C360 · ' + k.toUpperCase() + ' · Cald -50% · site', 'vsl30-bf-' + k, 'oferte?oras=' + slug, 'cald-bf', SITE_G(up), H_BF, 'Doar la plata online'),
] });
const SITE_WARM = { id: 'site-warm-2026-11-30', why: 'George 30.11: reclamele pe site au potențial; -50% arătat femeilor care ne știu deja, în fiecare oraș', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'BOOK_NOW', ages: [28, 64], placements: ['fb_feed', 'ig_feed'], urlTags: 'c360_ad={{ad.id}}',
  // George, 30.11 ~11:45: „încearcă doar o reclamă de retargeting, să testăm”: only Timișoara (the city where the site sold)
  campaigns: [siteWarm('tm', 'TIMIȘOARA', 'timisoara', 'Timișoara', 40)],
} };
// the retargeting ad says -50% and „mai sunt doar 2 zile”: it stops with Black Friday, like the other site videos (moved
// with site-vsl-stop if George extends the offer)
const SITE_WARM_STOP = { id: 'site-warm-stop-2026-12-01', act: 'act_4502494523405059', notBefore: '2026-12-01T21:00:00Z', why: 'Reducerea de pe site se termină marți 1.12 la 23:59', actions: [
  { campaignId: '120252191820220103', name: 'C360 · TM · Cald -50% · site', status: 'PAUSED', why: 'Black Friday se termină' },
] };
// 30.11 ~13:00: the retargeting ad set came out with Meta's „Advantage custom audience” on (targeting_relaxation_types
// custom_audience 1: Meta may show it beyond the warm women), and the first run of its job left an empty campaign (no
// ad, its ad set off). George asked for a retargeting test: only the warm women; the empty campaign off
const SITE_WARM_FIX = { id: 'site-warm-fix-2026-11-30', act: 'act_4502494523405059', why: 'Retargetingul doar pe publicul cald (fără lărgirea Meta) și campania goală oprită', actions: [
  { campaignId: '120252191820400103', name: 'C360 · TM · Cald -50% · site (setul)', targeting: { targeting_relaxation_types: { lookalike: 0, custom_audience: 0 } }, why: 'doar femeile care ne știu deja' },
  { campaignId: '120252191623190103', name: 'C360 · TM · Cald -50% · site (campania goală, prima încercare)', status: 'PAUSED', why: 'fără reclamă, rămasă din prima rulare' },
] };
// 30.11 16:50, the plan's rule (under 13 lei a lead, with bookings: +20% a day): the iPad video in Timișoara (B3) brought
// 3 leads and a booking on its first 15 lei; the best ad of the day, kept on by George when he paused the others at 16:27
const B3_UP = { id: 'leads-b3-up-2026-11-30', act: 'act_4502494523405059', why: 'Video-ul iPad (TM): 3 leaduri și o programare la 15 lei, +20% după plan', actions: [
  { campaignId: '120252190596750103', name: 'C360 · TM · HIFU G · B3 iPad', daily: 48, why: '5 lei pe lead, o programare' },
] };
// 30.11, 17:50 (the site rule: past 25 lei with a link click over 15 lei = stopped): the -50% video on the TM site, 22,4 lei
// for one click (CPM 69, CTR 0,3%), stopped a moment before 25 lei; the campaign's budget goes to the HIFU G video (a sale)
const SITE_TM_50_STOP = { id: 'site-tm-50-stop-2026-11-30', act: 'act_4502494523405059', why: 'Video-ul -50% de pe site (TM): 22 lei pe un clic', actions: [
  { campaignId: '120252187059920103', name: 'C360 · TM · VSL -50% · site', status: 'PAUSED', why: '22,4 lei, un clic, CPM 69' },
] };
// 30.11, seara (George: „Oprește reclama pe site, lasă doar aia de lead la gușă”): the TM site campaign off; only the iPad
// video on the form runs (B3)
const SITE_TM_STOP = { id: 'site-tm-stop-2026-11-30', act: 'act_4502494523405059', why: 'George: oprește reclama pe site, rămâne doar cea de lead la gușă', actions: [
  { campaignId: '120252186989550103', name: 'C360 · TM · VSL · site', status: 'PAUSED', why: 'cerut de George' },
] };
// 30.11, noaptea (George: „haide să facem google adsurile”): the new Google Ads account's two conversions and the two search
// campaigns (api/_lib/gads-plan.js: problems, procedures and our name, each on its page), made by the script in the account on
// its first run (api/_lib/gads-bridge.js); the campaigns are made PAUSED and start only with his „da” on the budget
const GP = require('./gads-plan');
const GADS_CONV = { id: 'gads-conv-2026-12-01', why: 'Google Ads: conversiile (cumpărare online, programare)', gads: { ops: GP.conversions() } };
const GADS_TM = { id: 'gads-search-tm-2026-12-01', why: 'Google Ads: campania de căutare din Timișoara (oprită până la „da”)', gads: { ops: GP.gsearch('tm') } };
const GADS_AR = { id: 'gads-search-ar-2026-12-01', why: 'Google Ads: campania de căutare din Arad (oprită până la „da”)', gads: { ops: GP.gsearch('ar') } };
// 2.12, 14:15 (George: „în rest e perfect cum ai spus tu… doar să ai mare grijă la pixeli”, then „pune 75 lei cu 50 lei”,
// „să fie perfect executată… vânzări controlate pe site”): the two search campaigns start, Timișoara at 75 lei a day and Arad
// at 50, at most 3 lei a click as made, with the specialist's audit applied first (api/_lib/gads-plan.js, each job alone, so
// one refused never holds another). Pushed with the new tag on the site (AW-18608794841) or after it is live, so the first
// click already counts; they serve once his card is in the account. Before the start, by hand in Google Ads (only its own pages
// change these): Recomandări → Aplicare automată, all off; Elemente → ⋮ → Elemente automate la nivel de cont, all off;
// Administrator → Setările contului → Sugestii de anunțuri, off. So the launch waits in Transit (his yes, its card lists them).
// what counts: only the paid purchase (the booking stays to watch); each click tagged with its campaign
const GADS_MEASURE = { id: 'gads-measure-2026-12-02', why: 'Google Ads: doar cumpărarea plătită contează; programarea rămâne de urmărit', gads: { ops: GP.measureOps() } };
// only our texts: no titles or descriptions written by Google (off by default for Search; pinned, alone in case it's refused)
const GADS_ACA_OFF = { id: 'gads-aca-off-2026-12-02', why: 'Google Ads: doar textele noastre, fără texte scrise automat de Google', gads: { ops: GP.acaOffOps() } };
// the value next to the ad: „până la 50%” while the site's discount is on (it stops by itself on its last day; built when the
// script asks, so a job not made by then is closed with nothing made), and the Card de Sărbători, „Plătești 990 lei / Primești
// 2.500 lei în tratamente” (the same until its last day of sale)
const GADS_PROMO = { id: 'gads-promo-2026-12-02', why: 'Google Ads: reducerea de până la 50% lângă reclame, cât ține pe site', gads: { get ops() { return GP.promoOps(Date.now()); } } };
// (5.12, the owner: the Card de Sărbători out of every Google ad: nothing more is made by it; what it made is unlinked by gads-card-off)
const GADS_CARD = { id: 'gads-card-2026-12-02', why: 'Google Ads: Cardul de Sărbători lângă reclame (plătești 990 lei, primești 2.500 lei)', gads: { ops: [] } };
const GADS_CARD_OFF = { id: 'gads-card-off-2026-12-05', why: 'Google Ads: Cardul de Sărbători scos de lângă reclame (linkul din căutările Timișoara și Arad)', gads: { ops: GP.cardOffOps() } };
// the prices next to the ads, per area (gads-plan.js priceOps: the entry treatments and the recommended package, at the site's
// price when the script asks). Pushed only once the new package prices are on main (another session, 2.12): an asset keeps the
// prices it was made with, a later change of LADDER or of the discount needs a new price job
const GADS_PRICE = { id: 'gads-price-2026-12-02', why: 'Google Ads: prețurile reale lângă reclame, pe zone (gușă, față, corp)', gads: { get ops() { return GP.priceOps(Date.now()); } } };
// an hour before the -50% ends (shop.js BF.end; an extension written there moves it): the prices after it, by themselves.
// It waits for gads-price, made and ok (it removes that job's links by their place)
const GADS_PRICE_AFTER = { id: 'gads-price-after-bf-2026-12-04', why: 'Google Ads: prețurile de după reducere, schimbate singure la final',
  notBefore: new Date(Date.parse(require('./shop').BF.end) - 3599e3).toISOString(), gads: { get ops() { return GP.priceSwitchOps(GADS_PRICE.id); } } };
// the start, all or nothing: the negatives that blocked buyers off and about 160 in per clinic, the keywords that mean something
// else paused and precise ones added, the „Clinică estetică” group, a new ad in every group (the old one paused, 21 ads he hasn't
// seen), the HIFU Gușă sitelink with the site's words, 2 sitelinks and 4 callouts; then the budgets (75 and 50 lei) and ENABLED,
// last. What it changes of 1.12 it names by the 1.12 jobs' results ({made:…}). With transit (the 2.12 rule above): the Google Ads
// script is served it only after his yes in Transit reclame; its card (gads.show) lists what it does and the three switches
// above, to turn off before he approves
const GADS_LAUNCH = { id: 'gads-launch-2026-12-02', transit: true, why: 'Google Ads: pornesc căutările spre site, Timișoara 75 lei pe zi și Arad 50, cu reclamele noi',
  gads: { ops: GP.launchOps(), show: GP.launchShow() } };
// 1.12, dimineața (the rule: under 13 lei a lead, with bookings = +20% a day): the iPad video (B3, TM), 30.11: 10 leads at 4,3 lei and
// a booking, 43 of its 48 lei spent
const B3_UP2 = { id: 'leads-b3-up-2026-12-01', act: 'act_4502494523405059', why: 'Video-ul iPad (TM): 10 leaduri la 4,3 lei și o programare, +20% după plan', actions: [
  { campaignId: '120252190596750103', name: 'C360 · TM · HIFU G · B3 iPad', daily: 58, why: '4,3 lei pe lead, o programare' },
] };
// 2.12, dimineața (the same rule): B3, 1.12: 71 lei, 7 leads (10,15 lei a lead) and a booking
const B3_UP3 = { id: 'leads-b3-up-2026-12-02', act: 'act_4502494523405059', why: 'Video-ul iPad (TM): 7 leaduri la 10,15 lei și o programare, +20% după plan', actions: [
  { campaignId: '120252190596750103', name: 'C360 · TM · HIFU G · B3 iPad', daily: 70, why: '10,15 lei pe lead, o programare' },
] };
// 2.12, dimineața (George, 1.12 noaptea: „pregătește câteva reclame pentru mâine dimineață în sistemul nou de ads … cost per lead
// cât mai mic, costul pe programare cât mai mic și costul pe achiziție cât mai mic; le aprob sau le șterg”): new lead ads, into
// Transit reclame first (nothing reaches Meta before his yes). All HIFU gușă 190 (206 of the 285 bookings since 16.10; facials
// off since 24.11, his rule), into the simple forms (TM 1649159630586598, AR 2726705401061098), women 28-64 within 7 km, 40 lei a
// day each (the guard's rules as usual). Built on the cheapest bookings ever (what=ads&period=max): „Până la sărbători” (TM 28 lei
// per booking, 33 clients; AR 33), the magazine cover with the city (TM 32; AR 19), the iPad video with the real case (B3, TM:
// ~7 lei a lead now). New faces and new scenes (Gemini, 2.12), so nothing looks like what these women already saw; his rules of
// 28.11 kept on the pictures (no logo, no drawn button, not full) and his copy formula (the city, who we look for, 3 lines, the
// form, „te sunăm noi”). Pictures: creative machine output/2026-12-02_dimineata (make.cjs); the reels: output/2026-11-28_fill/video.
const M2 = 'https://www.centrul360.com/brand_asset/ads/';
const M2_FTM = '1649159630586598', M2_FAR = '2726705401061098';
const M2_END = '\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.';
const M2_S = (up, n) => up + '! 📍 Până la sărbători: HIFU gușă. Căutăm ' + n + ' doamne care vor o bărbie și un gât mai definite, fără ace și fără operație.\n\n' +
  '✅ O singură ședință, te întorci la treabă în aceeași zi\n✅ 190 lei în loc de 290\n✅ Doar primele ' + n + ' programări' + M2_END;
const M2_C = (up, city, n) => up + '! 📍 Cum să ai o bărbie mai definită fără ace și fără operație, chiar dacă nu ai timp de pauză.\n\nCăutăm ' + n + ' doamne din ' + city + '.\n' +
  '✅ HIFU gușă: o singură ședință\n✅ Te întorci la treabă în aceeași zi\n✅ 190 lei în loc de 290, doar ' + n + ' locuri' + M2_END;
const M2_V = (up, n) => up + '! 📍 Căutăm ' + n + ' doamne care vor o bărbie mai definită până la sărbători.\n\n' +
  '✅ HIFU gușă: o singură ședință, fără ace și fără operație\n✅ 190 lei în loc de 290, doar pentru primele ' + n + '\n✅ În video: clienta noastră, înainte și după o ședință' + M2_END;
const M2_B3 = 'ARAD! 📍 Căutăm 5 doamne din Arad care doresc o bărbie și un gât mai definite, fără operație.\n\n' +
  '✅ HIFU gușă: o singură ședință, fără ace\n✅ Te întorci la treabă în aceeași zi\n✅ 190 lei în loc de 290, doar 5 locuri săptămâna aceasta' + M2_END;
const m2 = (name, city, formId, ad) => ({ name, adsetName: name, city, radiusKm: 7, budget: 40, formId, ads: [Object.assign({ name }, ad)] });
const LEADS_M2_FEED = { id: 'leads-m2-feed-2026-12-02', transit: true, why: 'Reclame noi pe formular, HIFU gușă 190, pe ce a adus cele mai ieftine programări', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    m2('C360 · TM · HIFU G · M2 Sărbători', 'Timișoara', M2_FTM, { image: 'm2-s1-sarbatori-tm.jpg', text: M2_S('TIMIȘOARA', 10),
      headlines: ['PÂNĂ LA SĂRBĂTORI: HIFU GUȘĂ 👉', 'PRIMELE 10 LA 190 LEI ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'], description: 'O singură ședință',
      why: 'Reclama nr. 1 din istoric („Până la sărbători”: 28 lei pe programare, 33 de cliente), cu o doamnă și o scenă noi' }),
    m2('C360 · TM · HIFU G · M2 Copertă', 'Timișoara', M2_FTM, { image: 'm2-c1-coperta-tm.jpg', text: M2_C('TIMIȘOARA', 'Timișoara', 10),
      headlines: ['BĂRBIE MAI DEFINITĂ ÎNTR-O ȘEDINȚĂ 👉', 'DOAR 10 LOCURI LA 190 LEI ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'], description: 'Fără ace, fără operație',
      why: 'Coperta cu orașul (a doua cea mai bună: 32 lei pe programare în Timișoara), cu o doamnă nouă' }),
    m2('C360 · AR · HIFU G · M2 Sărbători', 'Arad', M2_FAR, { image: 'm2-s1-sarbatori-ar.jpg', text: M2_S('ARAD', 8),
      headlines: ['PÂNĂ LA SĂRBĂTORI: HIFU GUȘĂ 👉', 'PRIMELE 8 LA 190 LEI ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'], description: 'O singură ședință',
      why: '„Până la sărbători” a adus în Arad programări la 33 lei; scenă nouă (masa de Crăciun). În Arad nu rulează acum nimic' }),
    m2('C360 · AR · HIFU G · M2 Copertă', 'Arad', M2_FAR, { image: 'm2-c1-coperta-ar.jpg', text: M2_C('ARAD', 'Arad', 8),
      headlines: ['BĂRBIE MAI DEFINITĂ ÎNTR-O ȘEDINȚĂ 👉', 'DOAR 8 LOCURI LA 190 LEI ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'], description: 'Fără ace, fără operație',
      why: 'Coperta cu orașul a adus în Arad programări la 19 lei (cea mai ieftină din istoric); doamnă nouă' }),
    m2('C360 · AR · HIFU G · M2 iPad', 'Arad', M2_FAR, { video: { url: M2 + 'b3-ipad-gusa-tm.mp4', thumb: M2 + 'b3-ipad-gusa-tm.jpg' }, text: M2_B3,
      headlines: ['CĂUTĂM 5 DOAMNE DIN ARAD 👉', 'DOAR 5 LOCURI LA 190 LEI ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'], description: 'O singură ședință',
      why: 'Video-ul iPad care merge acum în Timișoara (B3: ~7 lei pe lead), același, pus și în Arad; în video nu apare orașul' }),
  ] } };
// the two 9:16 reels of 28.11 (the iPad with the real case, „până la sărbători”, the offer at the end), never run: Reels and
// Stories only (a 9:16 in the feed would lose its banner), the same forms; George 2.12: „video, static, reel”
const LEADS_M2_REELS = { id: 'leads-m2-reels-2026-12-02', transit: true, why: 'Reel-uri pe formular (Reels și Stories), cazul real pe iPad, HIFU gușă 190', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_reels', 'ig_reels', 'fb_story', 'ig_story'],
  campaigns: [
    m2('C360 · TM · HIFU G · M2 Reel', 'Timișoara', M2_FTM, { video: { url: M2 + 'm2-v7-ipad-sarbatori-tm.mp4', thumb: M2 + 'm2-v7-ipad-sarbatori-tm.jpg' }, text: M2_V('TIMIȘOARA', 10),
      headlines: ['CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉', 'PRIMELE 10 LA 190 LEI ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'], description: 'O singură ședință',
      why: 'Reel 9:16 (Reels și Stories, unde nu am mai rulat pe formular): cazul real pe iPad, cosmeticiana, oferta la final' }),
    m2('C360 · AR · HIFU G · M2 Reel', 'Arad', M2_FAR, { video: { url: M2 + 'm2-v8-ipad-sarbatori-ar.mp4', thumb: M2 + 'm2-v8-ipad-sarbatori-ar.jpg' }, text: M2_V('ARAD', 8),
      headlines: ['CĂUTĂM 8 DOAMNE DIN ARAD 👉', 'PRIMELE 8 LA 190 LEI ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'], description: 'O singură ședință',
      why: 'Același reel pentru Arad (banner „ARAD! Căutăm 8 doamne”), în Reels și Stories' }),
  ] } };
// 4.12 evening, George approved the December plan „Pregătită de sărbători” and these exact pictures („fă-ți de cap”, „fă te rog
// momentan ce ține de noi”, „prețurile sunt cum crezi tu că e mai optim”), published directly (no Transit: he saw them all).
// Lead forms, one campaign = one ad set = one ad, women 28-64 within 10 km, 50 lei/zi each. The offers and their new-lead
// messages: api/_lib/sarb-msg-once.js. New forms copied from the city's HIFU gușă form (the winner: contact first, then 3
// questions), their own questions, headline and ending, each tied to its offer (offerId). Pictures: creative machine,
// sarbatori-0512 (11-14 Fața de sărbători, 22-25 refresh, 31-33 laba gâștei Arad); 21 (HIFU gușă TM) not published, two run
const SARB_Q3 = { type: 'CUSTOM', key: 'q3_si_tu_cand_ai_vrea_sa_incepi', label: 'Și tu când ai vrea să începi? 😊', options: choicesO('q3_si_tu_cand_ai_vrea_sa_incepi', ['Cât mai curând', 'În următoarea săptămână', 'Înainte de Crăciun', 'Momentan doar mă informez']) };
const sarbQ = (q1, o1, q2, o2) => [{ type: 'PHONE' }, { type: 'FULL_NAME' }, { type: 'EMAIL' },
  { type: 'CUSTOM', key: 'q1_ce_ai_vrea_sa_imbunatatesti', label: q1, options: choicesO('q1_ce_ai_vrea_sa_imbunatatesti', o1) },
  { type: 'CUSTOM', key: 'q2_ai_mai_facut_pana_acum', label: q2, options: choicesO('q2_ai_mai_facut_pana_acum', o2) }, SARB_Q3];
const SARB_Q_FATA = sarbQ('Ce ai vrea să îmbunătățești cel mai mult? ❤️', ['Gușa și conturul bărbiei', 'Ridurile din jurul ochilor', 'Amândouă', 'Nu sunt sigură, aș vrea o recomandare'],
  'Ai mai făcut până acum HIFU?', ['Nu, ar fi prima dată', 'Da, am mai făcut HIFU', 'Am încercat alte metode']);
const SARB_Q_GAT = sarbQ('Ce ai vrea să îmbunătățești cel mai mult? ❤️', ['Ridurile de pe gât', 'Pielea lăsată de pe gât', 'Gâtul și bărbia', 'Nu sunt sigură, aș vrea o recomandare'],
  'Ai mai făcut până acum un tratament pentru gât?', ['Nu, ar fi prima dată', 'Da, am mai făcut HIFU', 'Am încercat alte metode']);
const SARB_Q_BIOL = sarbQ('Ce ai vrea să îmbunătățești cel mai mult? ❤️', ['Bărbia dublă (gușa)', 'Pielea lăsată de sub bărbie', 'Conturul bărbiei și al gâtului', 'Nu sunt sigură, aș vrea o recomandare'],
  'Ai mai făcut până acum un tratament pentru gușă?', ['Nu, ar fi prima dată', 'Da, am mai făcut radiofrecvență', 'Am încercat alte metode']);
const SARB_Q_ABD = sarbQ('Ce ai vrea să îmbunătățești cel mai mult? ❤️', ['Burtica', 'Talia și șoldurile', 'Pielea lăsată de pe abdomen', 'Nu sunt sigură, aș vrea o recomandare'],
  'Ai mai făcut până acum un tratament pentru abdomen?', ['Nu, ar fi prima dată', 'Da, am mai făcut HIFU', 'Am încercat alte metode']);
const sarbForm = (id, why, fromForm, name, city, offerId, questions, headline, utm) => ({ id, why, formSite: {
  formId: fromForm, keep: true, offerId, name, location: city, questions, headline,
  page: { title: 'Mulțumim! 🤍', body: 'Te sunăm în cel mai scurt timp să alegem împreună ora potrivită.', button_type: 'VIEW_WEBSITE', button_text: 'VEZI MAI MULTE 👉',
    website_url: 'https://www.centrul360.com/?utm_source=facebook&utm_medium=leadform&utm_campaign=' + utm } } });
const FORM_SARB_TM = sarbForm('form-sarb-tm-2026-12-05', 'Formular nou Fața de sărbători, Timișoara', '1649159630586598', 'Fața de sărbători · Timișoara · formular', 'Timișoara', 'fata-de-sarbatori', SARB_Q_FATA, 'Fața de sărbători: plătești 299 lei, primești 740 lei', 'sarb-form-tm');
const FORM_SARB_AR = sarbForm('form-sarb-ar-2026-12-05', 'Formular nou Fața de sărbători, Arad', '2726705401061098', 'Fața de sărbători · Arad · formular', 'Arad', 'fata-de-sarbatori', SARB_Q_FATA, 'Fața de sărbători: plătești 299 lei, primești 740 lei', 'sarb-form-ar');
const FORM_GAT_AR = sarbForm('form-gat-ar-2026-12-05', 'Formular nou HIFU gât 249, Arad', '2726705401061098', 'HIFU Gât 249 · Arad · formular', 'Arad', 'hifu-gat-arad', SARB_Q_GAT, 'HIFU pe gât: 249 lei în loc de 350', 'gat-form-ar');
const FORM_BIOL_TM = sarbForm('form-biol-tm-2026-12-05', 'Formular nou BioLifting gușă 119, Timișoara', '1649159630586598', 'BioLifting Gușă 119 · Timișoara · formular', 'Timișoara', 'biolifting-gusa-tm', SARB_Q_BIOL, 'BioLifting pe gușă: 119 lei ședința, în loc de 170', 'biol-form-tm');
const FORM_ABD_TM = sarbForm('form-abd-tm-2026-12-05', 'Formular nou HIFU abdomen 397, Timișoara', '1649159630586598', 'HIFU Abdomen 397 · Timișoara · formular', 'Timișoara', 'hifu-abdomen-tm', SARB_Q_ABD, 'HIFU pe abdomen: 397 lei în loc de 620', 'abd-form-tm');
const sarbCamp = (name, city, form, image, text, headlines, description) => Object.assign({ name, adsetName: name, city, radiusKm: 10, budget: 50,
  ads: [{ name, image, text, headlines, description }] }, /^form-/.test(form) ? { formJob: form } : { formId: form });
const SARB_FATA_D = 'Plătești 299 lei, primești 740 lei';
const LEADS_SARB = { id: 'leads-sarb-2026-12-05', why: 'George 4.12: reclamele de sărbători pe formular (Fața de sărbători TM/AR, HIFU gât AR, laba gâștei TM, BioLifting gușă TM, HIFU abdomen TM), 50 lei/zi fiecare', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    sarbCamp("C360 · TM · Fața de sărbători · formular · cald", "Timișoara", FORM_SARB_TM.id, "sarb-11-tm.jpg",
      "TIMIȘOARA! 📍 Căutăm 10 doamne care vor o față mai odihnită până la Crăciun, fără ace.\n\nFața de sărbători: plătești 299 lei și primești 740 lei în tratamente:\n✅ HIFU pe gușă (290 lei)\n✅ HIFU pe laba gâștei (290 lei)\n✅ Masaj facial cadou (160 lei)\n\nPozele sunt reale: cliente de-ale noastre, înainte și după o singură ședință, la noi în clinica din Timișoara. ⭐ 4,9 pe Google.\n⏰ Doar 10 locuri, până pe 23.12.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["PLĂTEȘTI 299 LEI. PRIMEȘTI 740 LEI 👉", "DOAR 10 LOCURI PÂNĂ PE 23.12 ⏰💨", "CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉"], SARB_FATA_D),
    sarbCamp("C360 · TM · Fața de sărbători · formular · negru-auriu", "Timișoara", FORM_SARB_TM.id, "sarb-13-tm.jpg",
      "TIMIȘOARA! 📍 O alternativă la injecții, pentru o față mai odihnită de sărbători.\n\nHIFU lucrează cu ultrasunete, fără ace și fără operație. Plătești 299 lei și primești:\n✅ HIFU pe gușă (290 lei)\n✅ HIFU pe laba gâștei (290 lei)\n✅ Masaj facial cadou (160 lei)\nValoare totală: 740 lei.\n\n⏰ Doar 10 locuri, până pe 23.12. ⭐ 4,9 pe Google.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["O ALTERNATIVĂ LA INJECȚII 👉", "PLĂTEȘTI 299 LEI, PRIMEȘTI 740 LEI ⏰💨", "FAȚA DE SĂRBĂTORI, PÂNĂ PE 23.12 👉"], SARB_FATA_D),
    sarbCamp("C360 · AR · Fața de sărbători · formular · cald", "Arad", FORM_SARB_AR.id, "sarb-12-ar.jpg",
      "ARAD! 📍 Căutăm 10 doamne care vor o față mai odihnită până la Crăciun, fără ace.\n\nFața de sărbători: plătești 299 lei și primești 740 lei în tratamente:\n✅ HIFU pe gușă (290 lei)\n✅ HIFU pe laba gâștei (290 lei)\n✅ Masaj facial cadou (160 lei)\n\nPozele sunt reale: cliente de-ale noastre, înainte și după o singură ședință. ⭐ 5,0 pe Google.\n⏰ Doar 10 locuri, până pe 23.12.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["PLĂTEȘTI 299 LEI. PRIMEȘTI 740 LEI 👉", "DOAR 10 LOCURI PÂNĂ PE 23.12 ⏰💨", "CĂUTĂM 10 DOAMNE DIN ARAD 👉"], SARB_FATA_D),
    sarbCamp("C360 · AR · Fața de sărbători · formular · negru-auriu", "Arad", FORM_SARB_AR.id, "sarb-14-ar.jpg",
      "ARAD! 📍 O alternativă la injecții, pentru o față mai odihnită de sărbători.\n\nHIFU lucrează cu ultrasunete, fără ace și fără operație. Plătești 299 lei și primești:\n✅ HIFU pe gușă (290 lei)\n✅ HIFU pe laba gâștei (290 lei)\n✅ Masaj facial cadou (160 lei)\nValoare totală: 740 lei.\n\n⏰ Doar 10 locuri, până pe 23.12. ⭐ 5,0 pe Google.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["O ALTERNATIVĂ LA INJECȚII 👉", "PLĂTEȘTI 299 LEI, PRIMEȘTI 740 LEI ⏰💨", "FAȚA DE SĂRBĂTORI, PÂNĂ PE 23.12 👉"], SARB_FATA_D),
    sarbCamp("C360 · AR · HIFU gât · formular · Crăciun", "Arad", FORM_GAT_AR.id, "sarb-22-ar.jpg",
      "ARAD! 📍 Căutăm 8 doamne care vor un gât mai neted până la Crăciun, fără operație.\n\n✅ HIFU pe gât: o singură ședință, fără ace\n✅ Te întorci la treabă în aceeași zi\n✅ Poza e reală: aceeași clientă din Arad, înainte și după o ședință\n\nHIFU pe gât la 249 lei în loc de 350, în Arad. ⭐ 5,0 pe Google.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["CĂUTĂM 8 DOAMNE DIN ARAD 👉", "HIFU GÂT: 249 LEI ÎN LOC DE 350 ⏰💨", "GÂT MAI NETED, O ȘEDINȚĂ 👉"], '249 lei în loc de 350'),
    sarbCamp("C360 · TM · HIFU Ochi 145 · formular · injecții", "Timișoara", '1422835826597323', "sarb-23-tm.jpg",
      "TIMIȘOARA! 📍 O alternativă la injecții pentru zona ochilor: HIFU pe laba gâștei, o singură ședință.\n\n✅ Fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Poza e reală, făcută la noi în clinica din Timișoara\n\nHIFU laba gâștei la 145 lei în loc de 290. Căutăm 10 doamne până la Crăciun.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["O ALTERNATIVĂ LA INJECȚII 👉", "LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 ⏰💨", "CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉"], '145 lei în loc de 290'),
    sarbCamp("C360 · TM · BioLifting gușă · formular · injecții", "Timișoara", FORM_BIOL_TM.id, "sarb-24-tm.jpg",
      "TIMIȘOARA! 📍 O alternativă la injecții pentru bărbie și gât: BioLifting, radiofrecvență care strânge pielea de sub bărbie.\n\n✅ Fără ace, 15 minute pe ședință\n✅ Te întorci la treabă în aceeași zi\n✅ Poza e reală: aceeași clientă, înainte și după 3 ședințe, la noi în clinica din Timișoara\n\nBioLifting pe gușă la 119 lei ședința, în loc de 170. Căutăm 10 doamne până la Crăciun.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["O ALTERNATIVĂ LA INJECȚII 👉", "119 LEI ȘEDINȚA, ÎN LOC DE 170 ⏰💨", "BĂRBIE MAI DEFINITĂ, FĂRĂ ACE 👉"], '119 lei ședința, în loc de 170'),
    sarbCamp("C360 · TM · HIFU abdomen · formular · Crăciun", "Timișoara", FORM_ABD_TM.id, "sarb-25-tm.jpg",
      "TIMIȘOARA! 📍 Căutăm 8 doamne care vor un abdomen mai plat, fără diete stricte. O singură ședință, înainte de Crăciun.\n\n✅ HIFU: ultrasunete focalizate, fără operație\n✅ Stai întinsă, apoi te întorci la treabă în aceeași zi\n✅ Poza e reală: aceeași clientă, înainte și după o ședință, la noi în clinică\n\nHIFU pe abdomen la 397 lei în loc de 620. ⭐ 4,9 pe Google.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["CĂUTĂM 8 DOAMNE DIN TIMIȘOARA 👉", "HIFU ABDOMEN: 397 LEI ÎN LOC DE 620 ⏰💨", "O ȘEDINȚĂ, ÎNAINTE DE CRĂCIUN 👉"], '397 lei în loc de 620'),
  ] } };
// George 5.12 („șterge ce nu merge pe meta și pune unele noi pe leaduri”): 5 new form campaigns from the ready statics
// (creative machine, leads-0412), same shape as LEADS_SARB (one campaign = one ad set = one ad, 10 km, women 28-64, 50 lei/zi).
// Arad had no HIFU gușă running (B3 Arad stays off): two there. Restart Arad gets its own form, tied to its offer.
const SARB_Q_RESTART = sarbQ('Ce ai vrea să îmbunătățești cel mai mult? ❤️', ['Tenul obosit, fără strălucire', 'Porii și textura pielii', 'Hidratarea tenului', 'Nu sunt sigură, aș vrea o recomandare'],
  'Ai mai făcut până acum un tratament facial?', ['Nu, ar fi prima dată', 'Da, am mai făcut', 'Fac des tratamente faciale']);
const FORM_RESTART_AR = sarbForm('form-restart-ar-2026-12-05b', 'Formular nou Tratament facial Restart 190, Arad', '2726705401061098', 'Restart 190 · Arad · formular · decembrie', 'Arad', 'seed-facial-restart', SARB_Q_RESTART, 'Tratament facial Restart: 190 lei în loc de 300', 'restart-form-ar');
const LEADS_0512 = { id: 'leads-new-2026-12-05', why: 'George 5.12: avem nevoie de leaduri. 5 reclame noi pe formular: HIFU gușă TM (caz 16), HIFU gușă Arad (2 variante), Liposonix TM (caz 05), Restart Arad (caz 11), 50 lei/zi fiecare', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    sarbCamp("C360 · TM · HIFU G · formular · caz 16 alb", "Timișoara", '1649159630586598', "leads-01-tm.jpg",
      "TIMIȘOARA! 📍 Căutăm 8 doamne din Timișoara care doresc o bărbie mai definită, fără operație.\n\nPoza e reală: aceeași clientă, înainte și după o singură ședință de HIFU gușă, la noi în clinică.\n🔥 Fără ace\n🔥 Te întorci la treabă în aceeași zi\n🔥 4,9 pe Google\n\nHIFU gușă la 190 LEI în loc de 290 LEI, în Timișoara.\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉", "CĂUTĂM 8 DOAMNE DIN TIMIȘOARA ⏰", "VEZI DACĂ E PENTRU TINE 👉"], '190 lei în loc de 290'),
    sarbCamp("C360 · AR · HIFU G · formular · model negru", "Arad", '2726705401061098', "leads-02-ar.jpg",
      "ARAD! 📍 Căutăm 8 doamne din Arad care doresc să scape de gușă, fără operație.\n\nBărbie și gât mai definite, într-o singură ședință.\n🔥 Fără ace\n🔥 Te întorci la treabă în aceeași zi\n🔥 5,0 pe Google\n\nHIFU gușă la 190 LEI în loc de 290 LEI, în Arad.\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["HIFU GUȘĂ ÎN ARAD: 190 LEI 👉", "O SINGURĂ ȘEDINȚĂ, FĂRĂ ACE ⏰", "VEZI DACĂ E PENTRU TINE 👉"], '190 lei în loc de 290'),
    sarbCamp("C360 · AR · HIFU G · formular · caz 16 roșu", "Arad", '2726705401061098', "leads-03b-ar.jpg",
      "ARAD! 📍 Căutăm 8 doamne din Arad care doresc o bărbie mai definită, fără operație.\n\nPoza e reală: aceeași clientă, înainte și după o singură ședință de HIFU gușă, la noi în clinică.\n🔥 Fără ace\n🔥 Te întorci la treabă în aceeași zi\n🔥 5,0 pe Google\n\nHIFU gușă la 190 LEI în loc de 290 LEI, în Arad.\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["HIFU GUȘĂ ÎN ARAD: 190 LEI 👉", "CĂUTĂM 8 DOAMNE DIN ARAD ⏰", "VEZI DACĂ E PENTRU TINE 👉"], '190 lei în loc de 290'),
    sarbCamp("C360 · TM · Liposonix · formular · caz 05", "Timișoara", '1795626118195445', "leads-05-tm.jpg",
      "TIMIȘOARA! 📍 Căutăm 10 doamne din Timișoara care doresc o talie și niște șolduri mai definite, fără diete stricte.\n\nLiposonix: ultrasunete focalizate pe grăsimea care nu pleacă nici cu sala. Stai întinsă, aparatul lucrează.\nPoza e reală: aceeași clientă, înainte și după o ședință de Liposonix pe șolduri, la noi în clinică.\n🔥 Plătești o zonă, primești două\n🔥 Fără efort\n🔥 Fără timp de recuperare\n\nLiposonix 2 zone la 640 LEI în loc de 1.280 LEI, în Timișoara.\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["PLĂTEȘTI O ZONĂ, PRIMEȘTI DOUĂ 👉", "LIPOSONIX: 640 LEI ÎN LOC DE 1.280 ⏰", "VEZI DACĂ E PENTRU TINE 👉"], '640 lei în loc de 1.280'),
    sarbCamp("C360 · AR · Restart · formular · caz 11", "Arad", FORM_RESTART_AR.id, "leads-08-ar.jpg",
      "ARAD! 📍 Căutăm 8 doamne din Arad care doresc un ten odihnit și luminos, fără ace.\n\nTratamentul facial Restart: curățare, hidratare și luminozitate, într-o singură vizită.\nPoza e reală: aceeași clientă, înainte și după o ședință, la noi în clinica din Arad.\n✨ Fără timp de recuperare\n✨ Rezultat vizibil imediat\n✨ 5,0 pe Google\n\nTratament facial Restart la 190 LEI în loc de 300 LEI, în Arad.\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["RESTART: 190 LEI ÎN LOC DE 300 👉", "TEN LUMINOS, O ȘEDINȚĂ ⏰", "VEZI DACĂ E PENTRU TINE 👉"], '190 lei în loc de 300'),
  ] } };
const ELY_OFF_0512 = { id: 'meta-elysion-off-2026-12-05', act: 'act_4502494523405059', why: 'George 5.12: leadurile pentru aparat n-au fost serioase; Elysion oprit până facem brandul de aparate', actions: [
  { campaignId: '120252311577770103', name: 'C360 · Vânzare laser Elysion Pro U · formular · 4 · lei', status: 'PAUSED', why: '~350 lei de la 25.11, 9 leaduri, niciunul serios (George)' },
] };
const META_0512_PM = { id: 'meta-weak-off-up-2026-12-05', act: 'act_4502494523405059', why: 'George 5.12: oprit ce nu aduce leaduri, mai mult buget pe ce aduce', actions: [
  { campaignId: '120252311274770103', name: 'C360 · AR · HIFU gât · formular · Crăciun', status: 'PAUSED', why: '0 leaduri la 22 lei' },
  { campaignId: '120252311277690103', name: 'C360 · TM · HIFU abdomen · formular · Crăciun', daily: 65, why: '3 leaduri la 9,6 lei' },
] };
// the AR laba gâștei form campaign (C360 · AR · HIFU Ochi 145 · formular, its budget as it is): 3 new pictures (31 alb, 32 roșu,
// 33 negru) into its ad set; once all 3 are on Meta, its 3 old ads paused (pauseAfter: ad ids)
const O145_AR_SWAP = { id: 'leads-o145-ar-swap-2026-12-05', why: 'Laba gâștei Arad (formular): 3 creative noi în setul care rulează, cele 3 vechi oprite după', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [intoSet({ name: 'C360 · AR · HIFU Ochi 145 · formular', adsetName: 'C360 · AR · HIFU Ochi 145 · formular', city: 'Arad', radiusKm: 10, budget: 100, formId: '4450331578562312',
    ads: [['31', 'alb'], ['32', 'roșu'], ['33', 'negru']].map(([n, c]) => ({ name: 'C360 · AR · HIFU Ochi 145 · formular · ' + n + ' ' + c, image: 'sarb-' + n + '-ar.jpg',
      text: "ARAD! 📍 Căutăm 10 doamne din Arad care vor o privire mai odihnită până la Crăciun.\n\n✅ HIFU pe laba gâștei (zona ochilor): o singură ședință, fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Poza e reală, făcută la noi în clinică\n\nHIFU laba gâștei la 145 lei în loc de 290. ⭐ 5,0 pe Google.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      headlines: ["HIFU LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 👉", "CĂUTĂM 10 DOAMNE DIN ARAD ⏰💨", "FĂRĂ ACE, FĂRĂ OPERAȚIE 👉"], description: '145 lei în loc de 290' })) }, '120252297182460103', '120252297182680103')],
  pauseAfter: [['120252297183570103', 'alb'], ['120252297229620103', 'roșu'], ['120252297236950103', 'negru']].map(([id, c]) => ({ campaignId: id, name: 'C360 · AR · HIFU Ochi 145 · formular · ' + c, why: 'reclama veche, înlocuită de creativele noi (31-33)' })),
} };
// B3 iPad in Arad (George 4.12, in the plan): the iPad video with the real case (no city in it) that brings the cheapest leads in
// Timișoara, on the Arad HIFU gușă form, 50 lei/zi. M2 iPad of leads-m2-feed was never made (its Transit card refused 2.12):
// the same ad, its own name
const LEADS_B3_AR = { id: 'leads-b3-ipad-ar-2026-12-05', why: 'George 4.12: video-ul iPad HIFU gușă (B3) și în Arad, pe formular, 50 lei/zi', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [Object.assign(m2('C360 · AR · HIFU G · B3 iPad', 'Arad', M2_FAR, { video: { url: M2 + 'b3-ipad-gusa-tm.mp4', thumb: M2 + 'b3-ipad-gusa-tm.jpg' }, text: M2_B3,
    headlines: ['CĂUTĂM 5 DOAMNE DIN ARAD 👉', 'DOAR 5 LOCURI LA 190 LEI ⏰💨', 'VEZI DACĂ E PENTRU TINE 👉'], description: 'O singură ședință' }), { budget: 50 })],
} };
// 2.12 seara: George accepted Meta's custom audience terms (centru pls); the site visitors' audience that aud-warm-2026-11-30
// could not make then (#2663, terms not accepted) is made now. Only the audience: no ad, no campaign (George, 2.12: no ads yet)
const AUD_SITE = { id: 'aud-site-2026-12-02', why: 'Publicul cald: vizitatorii site-ului, 60 de zile (termenii acceptați pe 2.12)', audience: { kinds: [['site_visitors', 60]] } };
// 2.12 seara, George: the site's discount until Sunday 6.12 („până duminică 6.12”). The promotion gads-promo-2026-12-02 made
// ends on Friday 4.12 (its end date is fixed when made): a new one, the same, made on Friday night until Sunday 6.12
const GADS_PROMO2 = { id: 'gads-promo-2026-12-04', notBefore: '2026-12-04T21:00:00.000Z', why: 'Google Ads: „până la 50%” lângă reclame și după vineri, până duminică 6.12 (reducerea prelungită)', gads: { get ops() { return GP.promoOps(Date.now()); } } };
// 5.12 seara, George: „mai prelungim 1 zi jumătate reducerile” (the site's discount until Tuesday 8.12, 12:00). The promotion
// gads-promo-2026-12-04 ends on Sunday 6.12 (its end date is fixed when made): a new one, the same, made on Sunday night
const GADS_PROMO3 = { id: 'gads-promo-2026-12-06', notBefore: '2026-12-06T21:00:00.000Z', why: 'Google Ads: „până la 50%” lângă reclame și după duminică, până marți 8.12 la 12 (reducerea prelungită)', gads: { get ops() { return require('./gads-local').promoAgainOps(Date.now()); } } };
// 2.12 ~23:20: George accepted Meta's terms for audiences made from the pixel too (aud-site-2026-12-02 was refused, #2663):
// the site visitors' audience, again. Only the audience: no ad, no campaign
const AUD_SITE2 = { id: 'aud-site-2026-12-03', why: 'Publicul cald: vizitatorii site-ului, 60 de zile (termenii pentru pixel acceptați pe 2.12)', audience: { kinds: [['site_visitors', 60]] } };
// 2.12 noaptea, George: Google Ads is the main channel for the next 3 days (Timișoara and Arad), the goal as many paid
// purchases on the site as possible, „nu contează cât ar costa aceste reclame, doar trebuie să ne ajungem la obiectiv”; he read
// and accepted the plan (api/_lib/gads-push.js). Every new campaign and every new ad waits for his „Aprobă” in Transit reclame
// (transit: true); the pictures (a library upload, nothing serves), the budgets and the bids (Claude's), and the steps that
// only follow a job he approved (the Demand Gen start, the discount's price taken off at its end) go without
const GX = require('./gads-push');
const gx = (id, why, ops, extra) => Object.assign({ id, why, gads: Object.assign({ ops }, GX.show(id).length ? { show: GX.show(id) } : {}, GX.picsOf(id).length ? { pics: GX.picsOf(id) } : {}) }, extra || {});
// the pictures, uploaded to the account's library (no campaign; the jobs below name them): brand_asset/ads/gads-*.jpg, read from
// the site when the script is served the job (gads-bridge.js withMedia)
const GADS_IMG_EPIL = gx('gads-img-epil-' + GX.DAY, 'Google Ads: pozele pentru epilare, card și logo, încărcate în cont (fără reclamă)', GX.imgOps('gads-img-epil-' + GX.DAY));
const GADS_IMG_CORP = gx('gads-img-corp-' + GX.DAY, 'Google Ads: pozele pentru corp și gușă, încărcate în cont (fără reclamă)', GX.imgOps('gads-img-corp-' + GX.DAY));
// 3.12 night (the owner: „poze generice, fără legătură cu oferta”): the real ones, the laser in the clinic, the rooms of each
// clinic, the treatment photos of the site, uploaded too (the two above are made: new files, a new job)
const GADS_IMG_V2 = gx(GX.IMG_V2, 'Google Ads: pozele reale (laserul din clinică, sălile, tratamentele de pe site), încărcate în cont (fără reclamă)', GX.imgOps(GX.IMG_V2));
// 4.12 night (the owner: the laser seen clearly and beautifully, women not devices on the belly): the Elysion Pro U on white, the site's
// photos of women; a new job (v2 may already be uploading)
const GADS_IMG_V3 = gx(GX.IMG_V3, 'Google Ads: Elysion Pro U pe alb și pozele de pe site cu femei (epilare, corp, gușă), încărcate în cont (fără reclamă)', GX.imgOps(GX.IMG_V3));
// 5.12 (the owner: white, the client and the treatment the subject, never the machine alone; the city in a red band): real
// photos on white, the posters with the city's band and the same clean; a new job (v3 may already be made)
const GADS_IMG_V5 = gx(GX.IMG_V5, 'Google Ads: pozele pe alb (HIFU pe gușă și pe față, cu banda roșie a orașului și curate; clienta cu ochelarii la epilare), încărcate în cont (fără reclamă)', GX.imgOps(GX.IMG_V5));
// 5.12, the owner: only three procedures in the pictures (the laser, Liposonix, HIFU), the city's band on top; a new job (v5 may be made)
const GADS_IMG_V6 = gx(GX.IMG_V6, 'Google Ads: pozele noi pe alb (epilarea laser, Liposonix, HIFU pe gușă și față), cu banda roșie a orașului sus și curate, încărcate în cont (fără reclamă)', GX.imgOps(GX.IMG_V6));
// 5.12, the owner: HIFU in the same series as the approved laser and Liposonix scenes (the client on the bed, our handpiece under
// the chin and on the jaw, our console behind), the city's band on top and clean; a new job (v6 may be made)
const GADS_IMG_V7 = gx(GX.IMG_V7, 'Google Ads: pozele noi HIFU (gușă și față) în clinică, clienta pe pat, aparatul nostru, cu banda roșie a orașului sus și curate, încărcate în cont (fără reclamă)', GX.imgOps(GX.IMG_V7));
const GADS_IMG_V8 = gx(GX.IMG_V8, 'Google Ads: Liposonix cu „Vezi rezultatele →” sus în dreapta (TM și AR), fără reclamă nouă', GX.imgOps(GX.IMG_V8));
// the search budgets (300 / 100 lei a day) and at most 5 lei a click, while the campaigns are paused (nothing switched on); and
// again right after the launch, whose own step sets 75 / 50 (it names the launch's results, so it waits for it)
const GADS_BID = gx('gads-bid-' + GX.DAY, 'Google Ads: căutări Timișoara 300 lei pe zi, Arad 100, cel mult 5 lei pe clic', GX.bidOps());
const GADS_BUDGET_LAUNCH = gx('gads-budget-launch-' + GX.DAY, 'Google Ads: bugetele căutărilor (300 / 100 lei) puse din nou după lansare', GX.budgetAfterLaunchOps());
// 3.12 ~19:20 UTC, George: „cred că trebuie să le stingem pe toate și să revenim, o luăm de la capăt” (Google Ads disappointing,
// rebuilt like the best local competitor's): every Google campaign paused; the fixes already queued still apply to the paused ones
// 3.12 ~22:40 UTC, George („hai să legăm tot să fie maxim optimizat și după aprindem”): the account's goals cleaned before the
// new local Search campaigns start. The two YouTube actions (follow-on views, channel subscriptions) out of the primary goals
// (Search learns from bookings, purchases and calls only); and a call from the ad that lasts 60 s or more counts as a goal.
// Two jobs: one refused by Google does not hold the other back
const GADS_CONV_YT = gx('gads-conv-yt-secondary-2026-12-03', 'Google Ads: acțiunile YouTube scoase din obiectivele principale (George: totul optimizat)',
  ['7927317274', '7927317985'].map((id) => ({ conversionActionOperation: { update: { resourceName: 'customers/{cid}/conversionActions/' + id, primaryForGoal: false }, updateMask: 'primary_for_goal' } })));
const GADS_CONV_CALL = gx('gads-conv-call-60s-2026-12-03', 'Google Ads: apelul din reclamă de 60 de secunde sau mai mult e obiectiv (George: totul optimizat)',
  [{ conversionActionOperation: { create: { name: 'Apel din reclamă (60s+)', type: 'AD_CALL', category: 'PHONE_CALL_LEAD', status: 'ENABLED', primaryForGoal: true,
    countingType: 'ONE_PER_CLICK', phoneCallDurationSeconds: 60, valueSettings: { defaultValue: 0, alwaysUseDefaultValue: true } } } }]);
const GADS_ALL_OFF = gx('gads-all-off-2026-12-03', 'Google Ads: toate campaniile oprite (George), refacem de la capăt',
  ['24592666276', '24586415201', '24589047554', '24589165865', '24595363828', '24595363855'].map((id) => ({ campaignOperation: { update: { resourceName: 'customers/{cid}/campaigns/' + id, status: 'PAUSED' }, updateMask: 'status' } })));
// 3.12 ~21 UTC, George on Google Ads („ar trebui să înaintăm”, after all were paused above): from zero, like the best local
// search ads (the treatment, the city and the price in the title, the real rating, sitelinks, the call button), one new Search
// campaign per clinic (api/_lib/gads-local.js). Each campaign and the discount's ads wait for his „Aprobă” in Transit reclame
// (made only then, already on); the discount's ads stop by themselves an hour before its end
// 4.12 ~11:40 Bucharest: the two local search campaigns (on since the night, Maximize conversions with no conversion yet) had 0
// impressions after ~9 hours (billing, location 15 km, schedule, keywords and ads all fine): Maximize clicks with a 4 lei ceiling
// until the first bookings, then back to conversions
const GADS_LOCAL_CLICKS = gx('gads-local-clicks-2026-12-04', 'Google Ads: căutarea locală TM și AR pe maximizează clicurile (max 4 lei/clic), 0 afișări pe conversii',
  ['24599056459', '24593428316'].map((id) => ({ campaignOperation: { update: { resourceName: 'customers/{cid}/campaigns/' + id, targetSpend: { cpcBidCeilingMicros: '4000000' } }, updateMask: 'target_spend.cpc_bid_ceiling_micros' } })));
// 4.12 17:00 Bucharest: on Maximize clicks Timișoara serves (29 impressions, a click by 17:00), Arad barely (1 impression all day):
// George's „da” (13:00) for Arad: broad match on the main searches with the city + the radius 15 → 25 km, the same budget
const AR_BROAD = [['211058913308', ['hifu arad', 'gusa arad', 'tratament gusa arad', 'barbie dubla arad']], ['203054750616', ['hifu facial arad', 'lifting facial arad']],
  ['211058913508', ['liposonix arad', 'grasime abdominala arad']], ['199591869061', ['cavitatie arad', '40k slim arad']]];
const GADS_AR_WIDE = gx('gads-ar-wide-2026-12-04', 'Google Ads: Arad, căutări mai largi (broad) pe cuvintele principale cu orașul și raza 25 km (George)', [
  ...AR_BROAD.flatMap(([ag, kws]) => kws.map((text) => ({ adGroupCriterionOperation: { create: { adGroup: 'customers/{cid}/adGroups/' + ag, status: 'ENABLED', keyword: { text, matchType: 'BROAD' } } } }))),
  { campaignCriterionOperation: { create: { campaign: 'customers/{cid}/campaigns/24593428316', proximity: { geoPoint: { latitudeInMicroDegrees: 46182332, longitudeInMicroDegrees: 21330247 }, radius: 25, radiusUnits: 'KILOMETERS' } } } },
  { campaignCriterionOperation: { remove: 'customers/{cid}/campaignCriteria/24593428316~2511366297726' } },
]);
// 4.12 ~18 Romania: the local search campaigns showed on other salons' names (a 3.94 lei click on one) and off-topic phrases
const GADS_NEG_WORDS = ['eva salon', 'evasalon', 'lovely skin', 'epilux', 'laserty', 'noelle beauty', 'elysium', 'abeauty', 'mirage clinic', 'hera clinic', 'dermasan', 'burta mare', 'ce e hifu', 'ce este hifu', 'injectii', 'injecții', 'peptide', 'crema', 'cremă'];
const GADS_UP_0512 = gx('gads-up-2026-12-05', 'George 5.12: Google aduce vânzări și programări, bugetul crește: 100 lei/zi pe fiecare oraș, Timișoara la max 6 lei/click (ca Aradul)', [
  { campaignBudgetOperation: { update: { resourceName: 'customers/{cid}/campaignBudgets/16144070577', amountMicros: '100000000' }, updateMask: 'amount_micros' } },
  { campaignBudgetOperation: { update: { resourceName: 'customers/{cid}/campaignBudgets/16149672157', amountMicros: '100000000' }, updateMask: 'amount_micros' } },
  { campaignOperation: { update: { resourceName: 'customers/{cid}/campaigns/24599056459', targetSpend: { cpcBidCeilingMicros: '6000000' } }, updateMask: 'target_spend.cpc_bid_ceiling_micros' } },
]);
// George 5.12 („fă-le mai bune astfel încât să meargă”): the local search ads have a good CTR (~8%) and CPC (~3,6 lei) but too
// few people see them (TM 130 impressions in 7 days, AR almost none). More reach, the same ads: a wider area (TM 15 → 30 km, AR
// 25 → 35 km), the people searching the city from outside it too (PRESENCE_OR_INTEREST), the core words also in broad match
// and the missing searches (clinică estetică, lifting bărbie, lipoaspirație gușă, riduri); a few more negatives. Budgets as they are.
const KW = (ag, text, matchType) => ({ adGroupCriterionOperation: { create: { adGroup: 'customers/{cid}/adGroups/' + ag, status: 'ENABLED', keyword: { text, matchType } } } });
const PROX = (camp, lat, lng, km) => ({ campaignCriterionOperation: { create: { campaign: 'customers/{cid}/campaigns/' + camp, proximity: { geoPoint: { latitudeInMicroDegrees: lat, longitudeInMicroDegrees: lng }, radius: km, radiusUnits: 'KILOMETERS' } } } });
const GADS_REACH_0512 = gx('gads-reach-2026-12-05', 'George 5.12: căutarea locală are CTR și CPC bune, dar o văd prea puțini: zonă mai mare (TM 30 km, AR 35 km), și cine caută orașul din afara lui, cuvinte noi (clinică estetică, lifting bărbie, lipoaspirație gușă, riduri) și cele de bază și în potrivire largă', [
  { campaignCriterionOperation: { remove: 'customers/{cid}/campaignCriteria/24599056459~2512394192374' } },
  PROX('24599056459', 45744386, 21244059, 30),
  { campaignCriterionOperation: { remove: 'customers/{cid}/campaignCriteria/24593428316~2514974815918' } },
  PROX('24593428316', 46182332, 21330247, 35),
  ...['24599056459', '24593428316'].map((c) => ({ campaignOperation: { update: { resourceName: 'customers/{cid}/campaigns/' + c, geoTargetTypeSetting: { positiveGeoTargetType: 'PRESENCE_OR_INTEREST', negativeGeoTargetType: 'PRESENCE' } }, updateMask: 'geo_target_type_setting.positive_geo_target_type' } })),
  // Timișoara: HIFU gușă 199589594101, HIFU facial 200958365165, Liposonix 206223121561
  KW('199589594101', 'hifu timisoara', 'BROAD'), KW('199589594101', 'hifu gusa timisoara', 'BROAD'), KW('199589594101', 'lifting barbie', 'PHRASE'), KW('199589594101', 'lipoaspiratie gusa', 'PHRASE'), KW('199589594101', 'liposuctie gusa', 'PHRASE'),
  KW('200958365165', 'clinica estetica timisoara', 'PHRASE'), KW('200958365165', 'clinica estetica timisoara', 'BROAD'), KW('200958365165', 'tratament riduri timisoara', 'PHRASE'), KW('200958365165', 'riduri fara ace', 'PHRASE'), KW('200958365165', 'lifting facial timisoara', 'BROAD'),
  KW('206223121561', 'liposonix timisoara', 'BROAD'), KW('206223121561', 'remodelare corporala timisoara', 'BROAD'), KW('206223121561', 'grasime localizata timisoara', 'PHRASE'),
  // Arad: HIFU gușă 211058913308, HIFU facial 203054750616, Liposonix 211058913508
  KW('211058913308', 'hifu gusa arad', 'BROAD'), KW('211058913308', 'lifting barbie', 'PHRASE'), KW('211058913308', 'lipoaspiratie gusa', 'PHRASE'), KW('211058913308', 'liposuctie gusa', 'PHRASE'),
  KW('203054750616', 'clinica estetica arad', 'PHRASE'), KW('203054750616', 'clinica estetica arad', 'BROAD'), KW('203054750616', 'tratament riduri arad', 'PHRASE'), KW('203054750616', 'riduri fara ace', 'PHRASE'),
  KW('211058913508', 'remodelare corporala arad', 'BROAD'), KW('211058913508', 'grasime localizata arad', 'PHRASE'),
  ...['24599056459', '24593428316'].flatMap((c) => ['exercitii', 'exerciții', 'salon noa'].map((text) => ({ campaignCriterionOperation: { create: { campaign: 'customers/{cid}/campaigns/' + c, negative: true, keyword: { text, matchType: 'PHRASE' } } } }))),
]);
const GADS_AR_6 = gx('gads-ar-cpc6-2026-12-05', 'George 5.12: căutarea locală din Arad apare rar la 4 lei pe click, plafonul urcă la 6 lei (doar Arad)', [{ campaignOperation: { update: { resourceName: 'customers/{cid}/campaigns/24593428316', targetSpend: { cpcBidCeilingMicros: '6000000' } }, updateMask: 'target_spend.cpc_bid_ceiling_micros' } }]);
const GADS_NEG_LOCAL = gx('gads-neg-local-2026-12-04', 'Google Ads: căutarea locală TM și AR nu mai apare pe numele altor saloane (eva salon, lovely skin, epilux…) și pe căutări fără legătură', ['24599056459', '24593428316'].flatMap((c) => GADS_NEG_WORDS.map((text) => ({ campaignCriterionOperation: { create: { campaign: 'customers/{cid}/campaigns/' + c, negative: true, keyword: { text, matchType: 'PHRASE' } } } }))));
const GADS_LOCAL = require('./gads-local').jobs();
const GADS_STRENGTH = gx('gads-strength-2026-12-03', 'Google Ads: PMax primește titlurile lungi și descrierile care lipseau (puterea reclamelor era „slabă”), căutarea din Timișoara până la 9 lei pe clic (pierdea 30% din afișări la licitație)', GX.strengthOps());
// 3.12 evening, George in Google Ads (the Arad HIFU ad „Nesatisfăcător”, „Apelează-ne” to an old number, the laser ad with no
// reduction, no buttons, not shown on „epilare laser timișoara”): what the account held and why, gads-push.js „the fix”. The new
// ads go through Transit (his rule of 2.12); the number, the buttons, the keywords and the pictures are corrections, no transit
const GADS_FIX_ADS = gx(GX.FIX_ADS, 'Google Ads: reclamele de căutare refăcute (erau toate „Nesatisfăcător”): 15 titluri, „Epilare Laser Timișoara” + prețul tăiat, -50% și numărătoarea în reclama reducerii; cele 50 vechi oprite', GX.fixAdsOps(), { transit: true });
const GADS_FIX_CALL = gx(GX.FIX_CALL, 'Google Ads: butonul de apel cu numerele de acum (Timișoara 0750 452 002, Arad 0750 277 394); numărul vechi scos din cont', GX.callOps());
const GADS_FIX_LINKS = gx(GX.FIX_LINKS, 'Google Ads: linkuri (sitelinks) și avantaje (callouts) pe Performance Max și HIFU Full Face, Red Sculpt, 40K Slim pe căutări; adresa clinicii', GX.linksOps());
const GADS_FIX_SNIP = gx(GX.FIX_SNIP, 'Google Ads: lista tratamentelor („Servicii”) lângă reclame, pe toate cele 5 campanii', GX.snippetOps());
const GADS_FIX_KW = gx(GX.FIX_KW, 'Google Ads: „epilare laser timișoara”, „epilare definitivă timișoara” și altele la exact și frază în grupul laserului', GX.kwLaserOps());
const GADS_FIX_IMG = gx(GX.FIX_IMG, 'Google Ads: pozele clinicii și ale tratamentelor (fără text, fără înainte/după) lângă reclamele de căutare, pe grupuri', GX.searchImgOps());
const GADS_FIX_BRAND = gx(GX.FIX_BRAND, 'Google Ads: numele Centrul360 și logo-ul lângă reclamele de căutare (TM și AR)', GX.searchBrandOps());
// Search: the laser, the other salons' and clinics' names, the prices with the countdown and the new groups (after the launch)
const GADS_EPIL = gx('gads-epil-tm-' + GX.DAY, 'Google Ads: grupul „Epilare laser” în căutările din Timișoara: 390 lei ședința la Full Body, garanție scrisă, doar 30 de pachete', GX.epilOps(), { transit: true });
const GADS_ALT = gx('gads-alt-tm-' + GX.DAY, 'Google Ads: căutările pe numele altor saloane și clinici din Timișoara (doar cuvinte cheie), cu motivul să ne aleagă', GX.altOps(), { transit: true });
const GADS_MORE_TM = gx('gads-more-tm-' + GX.DAY, 'Google Ads: Timișoara, a doua reclamă „-50% la Toate Tratamentele” cu numărătoarea în fiecare grup, grupul nou „Tratamente faciale”', GX.moreOps('tm'), { transit: true });
const GADS_MORE_AR = gx('gads-more-ar-' + GX.DAY, 'Google Ads: Arad, a doua reclamă „-50% la Toate Tratamentele” cu numărătoarea în fiecare grup', GX.moreOps('ar'), { transit: true });
// Performance Max (on at his yes) and Demand Gen (made paused; its start, right after, with its audience)
const GADS_PMAX_EPIL = gx('gads-pmax-epil-tm-' + GX.DAY, 'Google Ads: Performance Max „Epilare TM”, 500 lei pe zi', GX.pmaxOps('gads-pmax-epil-tm-' + GX.DAY), { transit: true });
const GADS_PMAX_TM = gx('gads-pmax-corp-tm-' + GX.DAY, 'Google Ads: Performance Max Timișoara „Corp, Gușă, Față”, 400 lei pe zi, cu „-50% la Toate Tratamentele” până duminică', GX.pmaxOps('gads-pmax-corp-tm-' + GX.DAY), { transit: true });
const GADS_PMAX_AR = gx('gads-pmax-corp-ar-' + GX.DAY, 'Google Ads: Performance Max Arad „Corp, Gușă, Față”, 200 lei pe zi, cu „-50% la Toate Tratamentele” până duminică', GX.pmaxOps('gads-pmax-corp-ar-' + GX.DAY), { transit: true });
// 3.12 ~05 UTC, George in chat: „ai aprobarea de la mine să publici absolut tot ce ai făcut până acum… poți să le postezi singur…
// aprobă-le automat și publică-le”: the three cards still waiting (Demand Gen TM, its laser video, the Meta laser video) go
// without the Transit tap, on his explicit yes. New ads after these go through Transit again (his rule of 2.12).
const GADS_DG = gx(GX.DG_JOB, 'Google Ads: Demand Gen „Epilare și Corp TM”, 300 lei pe zi (YouTube Shorts, Discover, Gmail)', GX.dgOps());
const GADS_DG_START = gx(GX.DG_START, 'Google Ads: pornește Demand Gen TM cu publicul de femei 18-54 (după ce e făcut)', GX.dgStartOps());
// 3.12, the owner approved the laser video for Google: a Demand Gen video ad in the Demand Gen group and the same videos in the
// Performance Max laser group. Its YouTube videos ({ytv:…}, uploaded unlisted by /api/ai-media yt-upload) are read when it is
// served: it waits for the upload, for his yes, and for the Demand Gen and Performance Max jobs it names
// waits for the fixed last cut (the same handpiece as the shot before), uploaded under the same keys once YouTube's quota
// resets at 08:00 UTC; it takes the videos' ids when it is served
const GADS_DG_VIDEO = gx(GX.DG_VIDEO_JOB, 'Google Ads: video-ul epilării laser (TIMIȘOARA!, 390 lei/ședință) ca reclamă video în Demand Gen TM și în Performance Max „Epilare TM”', GX.dgVideoOps(), { notBefore: '2026-12-03T09:30:00Z' });
// an hour before the discount ends (shop.js BF.end): the Liposonix title with the discount's price off the Performance Max groups
const bfEnd1h = new Date(Date.parse(require('./shop').BF.end) - 3599e3).toISOString();
// (3.12 night: Performance Max has no line of the discount any more, so its after jobs are made only if one comes back; the
// search ads of the discount, those with the countdown, are paused by the job that follows each job that made them)
const GADS_AFTER = Object.keys(GX.PMAX).map((j) => gx(j.replace(GX.DAY, 'after-bf-2026-12-06'), 'Google Ads: liniile reducerii scoase din ' + GX.PMAX[j].name + ' la final', GX.pmaxAfterOps(j), { notBefore: bfEnd1h }))
  .concat(['gads-alt-tm-', 'gads-more-tm-', 'gads-more-ar-', 'gads-epil-tm-', 'gads-ads-fix-'].map((p) => gx(p + 'after-bf-2026-12-06', 'Google Ads: reclamele cu „-50%” și numărătoarea oprite cu o oră înainte de finalul reducerii (' + p.replace(/^gads-|-$/g, '') + ')',
    GX.searchAfterOps(p + GX.DAY), { notBefore: bfEnd1h })))
  .filter((j) => j.gads.ops.length);
// the Card de Sărbători stops selling on 24.12 (card-sarbatori.js DEADLINE): an hour before, its search group, asset group and
// Demand Gen ad paused, each after the job that made it
const GADS_CARD_END = GX.CARD_END_JOBS().map((j) => gx(j.replace(GX.DAY, 'card-end-2026-12-24'), 'Google Ads: Cardul de Sărbători oprit cu o oră înainte să se termine vânzarea (' + j.replace(/^gads-|-2026-12-03$/g, '') + ')',
  GX.cardEndOps(j), { notBefore: GX.cardEndAt() }));
// 6.12, George: the laser for salons in all the EU, in English: €16,500, no VAT on top (Centrul360 SRL is not a VAT payer),
// delivered personally by George in 48 h, only where he drives in at most 12 h (EU only). A carousel (the cleaned real photo with „Medically certified”, then 5 plain photos;
// the counters stay visible), its own English form (country, when, name, phone; George's edits 6.12), the leads go to Pipeline → Aparate and
// George calls them; the form's „Thank you” opens /elysion (the sale's own page: trust and technical details). The first card says
// „Salon / clinic owners” and „Get all the details” (it leads to the form, not WhatsApp). 250 lei a day (George). The first run
// (id without „b”) ran out of tries on 6.12 at night (the form's name was taken by an attempt of an earlier version): new names, new id. George 6.12: „și după pune-o”
const ELY_EU_TEXT = 'SALON & CLINIC OWNERS IN EUROPE 📍 Medically certified Elysion Pro U diode laser (Cocoon Medical, Spain): €16,500 instead of €23,000. No VAT on top.\n\n' +
  '✅ Used only 6 months, in our own clinic\n✅ 810 nm diode, the standard for laser hair removal, all skin types\n✅ Pays for itself in ~30 full-body packages\n✅ Invoice from a registered company\n\n' +
  '🚚 Delivered and installed personally, anywhere in the EU, within 48 h. Free personal training included.\n\n' +
  'One unit only. Tap “Learn more”, leave your details and we\'ll call you today.';
const ELY_EU = { id: 'elysion-eu-2026-12-06b', why: 'George 6.12: laserul Elysion Pro U în toată UE, 16.500 €, carusel, formular în engleză, pagina /elysion la final, 250 lei/zi', b2b: {
  interest: 'Vânzare laser Elysion Pro',
  form: {
    name: 'Elysion Pro U · Europe · EN · 16500 · 3', locale: 'EN_US', privacyText: 'Privacy policy', button: 'Continue',
    intro: { title: 'Elysion Pro U · €16,500', text: 'Medically certified laser by Cocoon Medical (Spain), used only 6 months. No VAT on top. Delivered and installed personally anywhere in the EU within 48 h, with free personal training included.' },
    questions: [
      { type: 'CUSTOM', key: 'country', label: 'In which country is your clinic / salon?' },
      { type: 'CUSTOM', key: 'when', label: 'When would you like the laser?', options: choices('when', ['This week', 'Next week', 'Next month']) },
      { type: 'FULL_NAME' }, { type: 'PHONE' },
    ],
    ending: { title: 'Thank you!', body: 'Your request is in. We\'ll contact you today.', button_type: 'VIEW_WEBSITE', button_text: 'See all details', website_url: 'https://www.centrul360.com/elysion' },
  },
  campaign: { name: 'C360 · Vânzare laser Elysion Pro U · Europa · carusel · €16,500', adsetName: 'UE · 25-60 · saloane · Advantage+ · 250', adName: 'Elysion Pro U · €16,500 · carusel EN',
    budget: 250, ages: [25, 60], countries: ['RO', 'HU', 'BG', 'AT', 'SK', 'SI', 'HR', 'CZ'], // George 6.12: EU only, at most 12 h by car from Timișoara
    regions: [{ country: 'DE', name: 'Bavaria' }, { country: 'DE', name: 'Saxony' }, { country: 'PL', name: 'Lesser Poland' }, { country: 'PL', name: 'Silesia' },
      { country: 'PL', name: 'Subcarpathia' }, { country: 'PL', name: 'Masovia' }, { country: 'IT', name: 'Friuli-Venezia Giulia' }, { country: 'IT', name: 'Veneto' },
      { country: 'IT', name: 'Trentino' }, { country: 'GR', name: 'Central Macedonia' }, { country: 'GR', name: 'Eastern Macedonia and Thrace' }],
    cta: 'LEARN_MORE', text: ELY_EU_TEXT, image: 'ely-eu-1b.jpg',
    carousel: [{ image: 'ely-eu-1b.jpg', headline: 'Elysion Pro U · €16,500, no VAT' }, { image: 'ely-eu-2.jpg', headline: 'Used only 6 months' }, { image: 'ely-eu-3.jpg', headline: '810 nm medical diode laser' },
      { image: 'ely-eu-4.jpg', headline: 'Counters visible on screen' }, { image: 'ely-eu-5.jpg', headline: 'Working in our clinic' }, { image: 'ely-eu-6.jpg', headline: 'Manuals and glasses included' }],
    headlines: ['Elysion Pro U · €16,500, no VAT'], description: 'Delivered and installed in 48 h',
    interests: ['Beauty salon', 'Cosmetics', 'Laser hair removal', 'Esthetician'], behaviors: ['Small business owners'] },
} };
// 6.12, George: „și după pune-o și doar pe România cu 100 lei, dar tradusă în română … formularul exact ăsta ca de pe internațional,
// doar tradus”; „uită-te la cursul BNR de azi … rotunjit la două zerouri”: 16.500 € × 5,3489 = 88.257 → 88.300 lei, the price before, 122.000 lei, George 6.12: „pune 122.000 lei, de la atâta e redus”): the same carousel and form in Romanian, all of Romania, 100 lei a day; the first question asks the city (the
// country is Romania); the „Mulțumim” button opens /elysion-ro (the page in Romanian). Leads to Pipeline → Aparate, George calls them
const ELY_RO_TEXT = 'PROPRIETARI DE SALOANE ȘI CLINICI DIN ROMÂNIA 📍 Laser cu diodă Elysion Pro U, certificat medical (Cocoon Medical, Spania): 88.300 lei în loc de 122.000 lei. Fără TVA.\n\n' +
  '✅ Folosit doar 6 luni, în clinica noastră\n✅ Diodă 810 nm, standardul pentru epilare definitivă, toate tipurile de piele\n✅ Își scoate banii din ~30 de pachete full-body\n✅ Factură de la o firmă înregistrată\n\n' +
  '🚚 Livrat și montat personal, oriunde în țară, în 48 h. Training personal gratuit inclus.\n\n' +
  'Un singur aparat. Apasă „Află mai multe”, lasă-ne datele și te sunăm azi.';
const ELY_RO = { id: 'elysion-ro-2026-12-06', why: 'George 6.12: laserul Elysion Pro U doar în România, 88.300 lei (16.500 € la cursul BNR de 5,3489, rotunjit), același carusel și formular, în română, 250 lei/zi', b2b: {
  interest: 'Vânzare laser Elysion Pro',
  form: {
    name: 'Elysion Pro U · România · RO · 88300 lei', locale: 'RO_RO', privacyText: 'Politica de confidențialitate', button: 'Continuă', country: 'RO',
    intro: { title: 'Elysion Pro U · 88.300 lei', text: 'Laser certificat medical, Cocoon Medical (Spania), folosit doar 6 luni. Fără TVA. Livrat și montat personal oriunde în țară în 48 h, cu training personal gratuit inclus.' },
    questions: [
      { type: 'CUSTOM', key: 'oras', label: 'În ce oraș e clinica / salonul tău?' },
      { type: 'CUSTOM', key: 'cand', label: 'Când ai vrea laserul?', options: choices('cand', ['Săptămâna asta', 'Săptămâna viitoare', 'Luna viitoare']) },
      { type: 'FULL_NAME' }, { type: 'PHONE' },
    ],
    ending: { title: 'Mulțumim!', body: 'Cererea ta a ajuns la noi. Te contactăm azi.', button_type: 'VIEW_WEBSITE', button_text: 'Vezi toate detaliile', website_url: 'https://www.centrul360.com/elysion-ro' },
  },
  campaign: { name: 'C360 · Vânzare laser Elysion Pro U · România · carusel · 88.300 lei', adsetName: 'România · 25-60 · saloane · Advantage+', adName: 'Elysion Pro U · 88.300 lei · carusel',
    budget: 250, ages: [25, 60], countries: ['RO'], // George 6.12: „250 pe RO și 250 pe internațional”
    cta: 'LEARN_MORE', text: ELY_RO_TEXT, image: 'ely-ro-1-lei2.jpg',
    carousel: [{ image: 'ely-ro-1-lei2.jpg', headline: 'Elysion Pro U · 88.300 lei, fără TVA' }, { image: 'ely-eu-2.jpg', headline: 'Folosit doar 6 luni' }, { image: 'ely-eu-3.jpg', headline: 'Laser medical cu diodă 810 nm' },
      { image: 'ely-eu-4.jpg', headline: 'Contoarele se văd pe ecran' }, { image: 'ely-eu-5.jpg', headline: 'Funcționează în clinica noastră' }, { image: 'ely-eu-6.jpg', headline: 'Manuale și ochelari incluși' }],
    headlines: ['Elysion Pro U · 88.300 lei, fără TVA'], description: 'Livrat și montat în 48 h',
    interests: ['Beauty salon', 'Cosmetics', 'Laser hair removal', 'Esthetician'], behaviors: ['Small business owners'] },
} };
// 6.12, George: „stinge orice reclame vechi și lasă-le doar pe astea două de acum, internațională și România, amândouă cu 250
// și atât pentru aparat”: every earlier campaign selling the laser off (most already are; this makes sure)
const ELY_OLD_OFF = { id: 'meta-ely-old-off-2026-12-06', act: 'act_4502494523405059', why: 'George 6.12: pentru laser rămân doar caruselul internațional și cel pentru România', actions: [
  { campaignId: '120252289834850103', name: 'C360 · Vânzare laser Elysion Pro U · formular · CBO', status: 'PAUSED', why: 'reclamă veche pentru laser' },
  { campaignId: '120252301949820103', name: 'C360 · Vânzare laser Elysion Pro U · formular · 3', status: 'PAUSED', why: 'reclamă veche pentru laser' },
  { campaignId: '120252311492410103', name: 'C360 · Vânzare laser Elysion Pro U · formular · 4 · euro', status: 'PAUSED', why: 'reclamă veche pentru laser' },
  { campaignId: '120252311577770103', name: 'C360 · Vânzare laser Elysion Pro U · formular · 4 · lei', status: 'PAUSED', why: 'reclamă veche pentru laser (85.600 lei)' },
  { campaignId: '120252324860610103', name: 'C360 · Vânzare laser Elysion Pro U · Europa · formular · EN (prima variantă)', status: 'PAUSED', why: 'variantă de dinainte' },
] };
// 6.12 noaptea: the EU carousel's audience as George set it (EU only, at most 12 h by car from Timișoara). The first resolution
// of the region names took Saxony-Anhalt for Saxony (too far) and missed Bavaria, the 4 Polish voivodeships and the 2 Greek
// regions: written again, each region by its exact names (Meta answers in the account's language, Romanian, and „Bayern, Germany”)
const R = (country, names, q) => ({ country, names, q: q || [names[0]] });
const ELY_EU_GEO = { id: 'meta-ely-eu-geo-2026-12-06', act: 'act_4502494523405059', why: 'Elysion UE: regiunile corecte (fără Saxonia-Anhalt; cu Bavaria, Saxonia, Polonia de sud și est, nordul Greciei)', actions: [
  { campaignId: '120252325361420103', ofCampaign: true, name: 'C360 · Vânzare laser Elysion Pro U · Europa · carusel · €16,500', why: 'regiunile UE la max 12 ore de Timișoara',
    geoNames: { countries: ['RO', 'HU', 'BG', 'AT', 'SK', 'SI', 'HR', 'CZ'], regions: [
      R('DE', ['Bavaria', 'Bayern', 'Free State of Bavaria'], ['Bavaria', 'Bayern']),
      R('DE', ['Saxony', 'Sachsen', 'Free State of Saxony'], ['Saxony', 'Sachsen']),
      R('PL', ['Lesser Poland Voivodeship', 'Lesser Poland', 'Malopolskie', 'Malopolska', 'Polonia Mică'], ['Lesser Poland', 'Malopolskie']),
      R('PL', ['Silesian Voivodeship', 'Silesia', 'Slaskie', 'Voievodatul Silezia'], ['Silesia', 'Slaskie']),
      R('PL', ['Subcarpathian Voivodeship', 'Subcarpathia', 'Podkarpackie', 'Voievodatul Subcarpatia'], ['Subcarpathian', 'Podkarpackie']),
      R('PL', ['Masovian Voivodeship', 'Masovia', 'Mazowieckie', 'Mazovia'], ['Masovian', 'Mazowieckie']),
      R('IT', ['Friuli-Venezia Giulia', 'Friuli Venezia Giulia'], ['Friuli']),
      R('IT', ['Veneto'], ['Veneto']),
      R('IT', ['Trentino-Alto Adige', 'Trentino-South Tyrol', 'Trentino Alto Adige', 'Trentino-Tirolul de Sud'], ['Trentino']),
      R('GR', ['Central Macedonia', 'Kentriki Makedonia', 'Macedonia Centrală'], ['Macedonia', 'Makedonia']),
      R('GR', ['East Macedonia and Thrace', 'Eastern Macedonia and Thrace', 'Anatoliki Makedonia kai Thraki', 'Macedonia de Est și Tracia'], ['Thrace', 'Macedonia']),
    ] } },
] };
// 6.12 ~11:00, George („1. bun”): the two laser carousels again with a shorter form („More volume”, no review screen; the
// country picked from a list, Romania without the city question); the first two go off once these are live
const ELY_EU2 = { id: 'elysion-eu-2026-12-06-v2', why: 'George 6.12: laserul Elysion Pro U în toată UE, 16.500 €, carusel, formular în engleză, pagina /elysion la final, 250 lei/zi', b2b: {
  interest: 'Vânzare laser Elysion Pro',
  form: {
    name: 'Elysion Pro U · Europe · EN · 16500 · v2', volume: true, locale: 'EN_US', privacyText: 'Privacy policy', button: 'Continue',
    intro: { title: 'Elysion Pro U · €16,500', text: 'Medically certified laser by Cocoon Medical (Spain), used only 6 months. No VAT on top. Delivered and installed personally anywhere in the EU within 48 h, with free personal training included.' },
    questions: [
      { type: 'CUSTOM', key: 'country', label: 'In which country is your clinic / salon?', options: choices('country', ['Romania', 'Hungary', 'Austria', 'Germany', 'Czechia', 'Slovakia', 'Poland', 'Slovenia', 'Croatia', 'Bulgaria', 'Italy', 'Greece']) },
      { type: 'CUSTOM', key: 'when', label: 'When would you like the laser?', options: choices('when', ['This week', 'Next week', 'Next month']) },
      { type: 'FULL_NAME' }, { type: 'PHONE' },
    ],
    ending: { title: 'Thank you!', body: 'Your request is in. We\'ll contact you today.', button_type: 'VIEW_WEBSITE', button_text: 'See all details', website_url: 'https://www.centrul360.com/elysion' },
  },
  campaign: { name: 'C360 · Vânzare laser Elysion Pro U · Europa · carusel · €16,500 · v2', adsetName: 'UE · 25-60 · saloane · Advantage+ · 250 · v2', adName: 'Elysion Pro U · €16,500 · carusel EN · v2',
    budget: 250, ages: [25, 60], countries: ['RO', 'HU', 'BG', 'AT', 'SK', 'SI', 'HR', 'CZ'], // George 6.12: EU only, at most 12 h by car from Timișoara
    regionKeys: ['826', '837', '2998', '3004', '3001', '4135', '1846', '1860', '1857', '4169', '4171'], regionsOld: [{ country: 'DE', name: 'Bavaria' }, { country: 'DE', name: 'Saxony' }, { country: 'PL', name: 'Lesser Poland' }, { country: 'PL', name: 'Silesia' },
      { country: 'PL', name: 'Subcarpathia' }, { country: 'PL', name: 'Masovia' }, { country: 'IT', name: 'Friuli-Venezia Giulia' }, { country: 'IT', name: 'Veneto' },
      { country: 'IT', name: 'Trentino' }, { country: 'GR', name: 'Central Macedonia' }, { country: 'GR', name: 'Eastern Macedonia and Thrace' }],
    cta: 'LEARN_MORE', text: ELY_EU_TEXT, image: 'ely-eu-1b.jpg',
    carousel: [{ image: 'ely-eu-1b.jpg', headline: 'Elysion Pro U · €16,500, no VAT' }, { image: 'ely-eu-2.jpg', headline: 'Used only 6 months' }, { image: 'ely-eu-3.jpg', headline: '810 nm medical diode laser' },
      { image: 'ely-eu-4.jpg', headline: 'Counters visible on screen' }, { image: 'ely-eu-5.jpg', headline: 'Working in our clinic' }, { image: 'ely-eu-6.jpg', headline: 'Manuals and glasses included' }],
    headlines: ['Elysion Pro U · €16,500, no VAT'], description: 'Delivered and installed in 48 h',
    interests: ['Beauty salon', 'Cosmetics', 'Laser hair removal', 'Esthetician'], behaviors: ['Small business owners'] },
} };
const ELY_RO2 = { id: 'elysion-ro-2026-12-06-v2', why: 'George 6.12: laserul Elysion Pro U doar în România, 88.300 lei (16.500 € la cursul BNR de 5,3489, rotunjit), același carusel și formular, în română, 250 lei/zi', b2b: {
  interest: 'Vânzare laser Elysion Pro',
  form: {
    name: 'Elysion Pro U · România · RO · 88300 lei · v2', volume: true, locale: 'RO_RO', privacyText: 'Politica de confidențialitate', button: 'Continuă', country: 'RO',
    intro: { title: 'Elysion Pro U · 88.300 lei', text: 'Laser certificat medical, Cocoon Medical (Spania), folosit doar 6 luni. Fără TVA. Livrat și montat personal oriunde în țară în 48 h, cu training personal gratuit inclus.' },
    questions: [
      { type: 'CUSTOM', key: 'cand', label: 'Când ai vrea laserul?', options: choices('cand', ['Săptămâna asta', 'Săptămâna viitoare', 'Luna viitoare']) },
      { type: 'FULL_NAME' }, { type: 'PHONE' },
    ],
    ending: { title: 'Mulțumim!', body: 'Cererea ta a ajuns la noi. Te contactăm azi.', button_type: 'VIEW_WEBSITE', button_text: 'Vezi toate detaliile', website_url: 'https://www.centrul360.com/elysion-ro' },
  },
  campaign: { name: 'C360 · Vânzare laser Elysion Pro U · România · carusel · 88.300 lei · v2', adsetName: 'România · 25-60 · saloane · Advantage+ · v2', adName: 'Elysion Pro U · 88.300 lei · carusel · v2',
    budget: 250, ages: [25, 60], countries: ['RO'], // George 6.12: „250 pe RO și 250 pe internațional”
    cta: 'LEARN_MORE', text: ELY_RO_TEXT, image: 'ely-ro-1-lei2.jpg',
    carousel: [{ image: 'ely-ro-1-lei2.jpg', headline: 'Elysion Pro U · 88.300 lei, fără TVA' }, { image: 'ely-eu-2.jpg', headline: 'Folosit doar 6 luni' }, { image: 'ely-eu-3.jpg', headline: 'Laser medical cu diodă 810 nm' },
      { image: 'ely-eu-4.jpg', headline: 'Contoarele se văd pe ecran' }, { image: 'ely-eu-5.jpg', headline: 'Funcționează în clinica noastră' }, { image: 'ely-eu-6.jpg', headline: 'Manuale și ochelari incluși' }],
    headlines: ['Elysion Pro U · 88.300 lei, fără TVA'], description: 'Livrat și montat în 48 h',
    interests: ['Beauty salon', 'Cosmetics', 'Laser hair removal', 'Esthetician'], behaviors: ['Small business owners'] },
} };
// 6.12 ~11:40: the EU carousel with the short form is live (checked in Meta): the first one goes off (the Romanian one
// waits for its new twin's review)
const ELY_EU_OLD_OFF = { id: 'meta-ely-eu-old-off-2026-12-06', act: 'act_4502494523405059', why: 'Elysion UE: rămâne doar varianta cu formularul scurt', actions: [
  { campaignId: '120252325361420103', name: 'C360 · Vânzare laser Elysion Pro U · Europa · carusel · €16,500', status: 'PAUSED', why: 'înlocuită de v2 (formular scurt)' },
] };
// 6.12 11:50: the Romanian carousel with the short form passed review (ACTIVE): the first one goes off
const ELY_RO_OLD_OFF = { id: 'meta-ely-ro-old-off-2026-12-06', act: 'act_4502494523405059', why: 'Elysion România: rămâne doar varianta cu formularul scurt', actions: [
  { campaignId: '120252324998530103', name: 'C360 · Vânzare laser Elysion Pro U · România · carusel · 88.300 lei', status: 'PAUSED', why: 'înlocuită de v2 (formular scurt)' },
] };
// 6.12 ~13:40, George: „adăugăm oferta veche, doar pe România, cu tot cu toate aparatele” („da și da”: 94.900 lei, the devices
// still given at the same values): the Romanian carousel again with the November offer (7 leads at ~19 lei): the laser plus a HIFU
// (6.000 lei), a Liposonix (17.000 lei) and a Mesopen Beauty One (3.000 lei), the first 20 clients brought by us, free delivery,
// fitting and training; the short form kept. The v2 one goes off once this is live. George: „șterge CTA”: the first card without
// the blue „Vezi toate detaliile” bar (Meta's own button stays); new names, the first attempt's form name is taken
const ELY_RO3_TEXT = 'PROPRIETARI DE SALOANE ȘI CLINICI DIN ROMÂNIA 📍 Laser cu diodă Elysion Pro U, certificat medical (Cocoon Medical, Spania), folosit doar 6 luni: 94.900 lei, fără TVA, cu încă 3 aparate incluse.\n\n' +
  '✅ Diodă 810 nm, standardul pentru epilare definitivă, toate tipurile de piele\n✅ Își scoate banii din ~30 de pachete full-body\n✅ Factură de la o firmă înregistrată\n\n' +
  '🎁 Îți aducem GARANTAT primii 20 de clienți\n➕ Aparat HIFU, în valoare de 6.000 lei, inclus\n➕ Aparat Liposonix, în valoare de 17.000 lei, inclus\n➕ Mesopen Beauty One, în valoare de 3.000 lei, inclus\n🚚 Livrat, montat și cu training gratuit, oriunde în țară, în 48 h\n\n' +
  'Un singur pachet. Apasă „Află mai multe”, lasă-ne datele și te sunăm azi.';
const ELY_RO3 = { id: 'elysion-ro-2026-12-06-v3', why: 'George 6.12: România cu oferta veche, laserul + HIFU, Liposonix, Mesopen și primii 20 de clienți, 94.900 lei, 250 lei/zi', b2b: {
  interest: 'Vânzare laser Elysion Pro',
  form: {
    name: 'Elysion Pro U + 3 aparate · România · 94900 lei · 2', volume: true, locale: 'RO_RO', privacyText: 'Politica de confidențialitate', button: 'Continuă', country: 'RO',
    intro: { title: 'Laser Elysion Pro U + 3 aparate · 94.900 lei', text: 'Laser certificat medical, folosit doar 6 luni. Incluse: aparat HIFU, aparat Liposonix și Mesopen Beauty One. Îți aducem GARANTAT primii 20 de clienți. Fără TVA. Livrat, montat și cu training gratuit oriunde în țară, în 48 h.' },
    questions: [
      { type: 'CUSTOM', key: 'cand', label: 'Când ai vrea laserul?', options: choices('cand', ['Săptămâna asta', 'Săptămâna viitoare', 'Luna viitoare']) },
      { type: 'FULL_NAME' }, { type: 'PHONE' },
    ],
    ending: { title: 'Mulțumim!', body: 'Cererea ta a ajuns la noi. Te contactăm azi.', button_type: 'VIEW_WEBSITE', button_text: 'Vezi toate detaliile', website_url: 'https://www.centrul360.com/elysion-ro' },
  },
  campaign: { name: 'C360 · Vânzare laser Elysion Pro U · România · pachet 4 aparate · 94.900 lei · 2', adsetName: 'România · 25-60 · saloane · Advantage+ · pachet 2', adName: 'Elysion Pro U + 3 aparate · 94.900 lei · carusel · 2',
    budget: 250, ages: [25, 60], countries: ['RO'],
    cta: 'LEARN_MORE', text: ELY_RO3_TEXT, image: 'ely-ro-pachet-2.jpg',
    carousel: [{ image: 'ely-ro-pachet-2.jpg', headline: 'Laser + 3 aparate · 94.900 lei' }, { image: 'ely-eu-2.jpg', headline: 'Folosit doar 6 luni' }, { image: 'ely-eu-3.jpg', headline: 'Laser medical cu diodă 810 nm' },
      { image: 'ely-eu-4.jpg', headline: 'Contoarele se văd pe ecran' }, { image: 'ely-eu-5.jpg', headline: 'Funcționează în clinica noastră' }, { image: 'ely-eu-6.jpg', headline: 'Manuale și ochelari incluși' }],
    headlines: ['Laser + 3 aparate · 94.900 lei'], description: 'GARANTAT primii 20 de clienți',
    interests: ['Beauty salon', 'Cosmetics', 'Laser hair removal', 'Esthetician'], behaviors: ['Small business owners'] },
} };
// 6.12 ~14:20, George: „oprește tot ce ține de aparate … oprește aparatul acum”: every laser campaign off (the package and
// anything still on), ELY_RO3 out of the list so nothing makes it again
const ELY_ALL_OFF = { id: 'meta-ely-all-off-2026-12-06', act: 'act_4502494523405059', why: 'George: oprește tot ce ține de aparate', actions: [
  { campaignId: '120252330711060103', name: 'C360 · Vânzare laser Elysion Pro U · România · pachet 4 aparate · 94.900 lei · 2', status: 'PAUSED', why: 'George: oprește aparatul' },
  { campaignId: '120252330561280103', name: 'C360 · Vânzare laser Elysion Pro U · România · pachet 4 aparate · 94.900 lei', status: 'PAUSED', why: 'George: oprește aparatul' },
  { campaignId: '120252328994380103', name: 'C360 · Vânzare laser Elysion Pro U · Europa · carusel · €16,500 · v2', status: 'PAUSED', why: 'George: oprește aparatul' },
  { campaignId: '120252329074110103', name: 'C360 · Vânzare laser Elysion Pro U · România · carusel · 88.300 lei · v2', status: 'PAUSED', why: 'George: oprește aparatul' },
] };
// 6.12 ~14:40, George: „uită-te la reclamele de la salon … să aibă un cost per lead decent, să nu cheltuie bani în gol”. The
// rule (≥50 lei and over 20 lei/lead): AR HIFU Ochi 145 (166 lei / 6 leads in 7 days, 27,7), FdS negru-auriu TM (65 lei / 2,
// 32) and AR (67 lei / 2, 33) off. B3 iPad TM, the cheapest with bookings (11,2 lei/lead, 4 programări), 55 → 70 lei/zi
const SALON_0612 = { id: 'meta-salon-rules-2026-12-06', act: 'act_4502494523405059', why: 'Regula de cost pe lead: 3 reclame scumpe oprite, B3 iPad crescută', actions: [
  { campaignId: '120252297182460103', name: 'C360 · AR · HIFU Ochi 145 · formular', status: 'PAUSED', why: '27,7 lei pe lead în 7 zile' },
  { campaignId: '120252311272270103', name: 'C360 · TM · Fața de sărbători · formular · negru-auriu', status: 'PAUSED', why: '32 lei pe lead' },
  { campaignId: '120252311274110103', name: 'C360 · AR · Fața de sărbători · formular · negru-auriu', status: 'PAUSED', why: '33 lei pe lead' },
  { campaignId: '120252190596750103', name: 'C360 · TM · HIFU G · B3 iPad', daily: 70, why: '11,2 lei pe lead și 4 programări în 7 zile' },
] };
// 6.12 ~15:00, George: „dacă nu avem destule leaduri … 5 reclame foarte bune, cu potențial real” (the calendar is 36-64% full in
// Timișoara and ~40% in Arad this week). More/Better on what brought the cheapest leads in the last 7 days: „O alternativă la
// injecții” (TM laba gâștei 9,3 lei/lead, BioLifting 15,6) and the HIFU abdomen offer (8,1); only the approved real cases
// (23, 16, 39), the creative machine's own templates (sarbatori-0512, ids 41-45). Arad gets the two best angles, since its
// HIFU Ochi ad was stopped today at 27,7 lei/lead. One campaign = one ad set = one ad, women 28-64, 10 km, 50 lei/zi each
const LEADS_0612 = { id: 'leads-new-2026-12-06', why: 'George 6.12: 5 reclame noi pe ce a adus leaduri ieftine (alternativă la injecții, abdomen fără diete), TM și Arad, 50 lei/zi fiecare', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    sarbCamp("C360 · AR · HIFU Ochi 145 · formular · injecții", "Arad", '4450331578562312', "leads-41-ar.jpg",
      "ARAD! 📍 O alternativă la injecții pentru zona ochilor: HIFU pe laba gâștei, o singură ședință.\n\n✅ Fără ace și fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Poza e reală: aceeași clientă, înainte și după o ședință, la noi în clinică\n\nHIFU laba gâștei la 145 lei în loc de 290, în Arad. ⭐ 5,0 pe Google.\nCăutăm 10 doamne până la Crăciun.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["O ALTERNATIVĂ LA INJECȚII 👉", "LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 ⏰💨", "CĂUTĂM 10 DOAMNE DIN ARAD 👉"], '145 lei în loc de 290'),
    sarbCamp("C360 · AR · HIFU G · formular · injecții", "Arad", '2726705401061098', "leads-42-ar.jpg",
      "ARAD! 📍 O alternativă la injecții pentru bărbia dublă: HIFU gușă, o singură ședință.\n\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n✅ Poza e reală: aceeași clientă, înainte și după o ședință, la noi în clinică\n\nHIFU gușă la 190 lei în loc de 290, în Arad. ⭐ 5,0 pe Google.\nCăutăm 8 doamne până la Crăciun.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["O ALTERNATIVĂ LA INJECȚII 👉", "HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 ⏰💨", "CĂUTĂM 8 DOAMNE DIN ARAD 👉"], '190 lei în loc de 290'),
    sarbCamp("C360 · TM · HIFU G · formular · injecții", "Timișoara", '1649159630586598', "leads-43-tm.jpg",
      "TIMIȘOARA! 📍 O alternativă la injecții pentru bărbia dublă: HIFU gușă, o singură ședință.\n\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n✅ Poza e reală: aceeași clientă, înainte și după o ședință, la noi în clinica din Timișoara\n\nHIFU gușă la 190 lei în loc de 290. ⭐ 4,9 pe Google.\nCăutăm 8 doamne până la Crăciun.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["O ALTERNATIVĂ LA INJECȚII 👉", "HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 ⏰💨", "CĂUTĂM 8 DOAMNE DIN TIMIȘOARA 👉"], '190 lei în loc de 290'),
    sarbCamp("C360 · TM · HIFU abdomen · formular · fără diete", "Timișoara", FORM_ABD_TM.id, "leads-44-tm.jpg",
      "TIMIȘOARA! 📍 Un abdomen mai plat, fără diete stricte și fără sală: HIFU, o singură ședință.\n\n✅ Ultrasunete focalizate, fără operație\n✅ Stai întinsă, apoi te întorci la treabă în aceeași zi\n✅ Poza e reală: aceeași clientă, înainte și după o ședință, la noi în clinică\n\nHIFU pe abdomen la 397 lei în loc de 620. ⭐ 4,9 pe Google.\nCăutăm 8 doamne până la Crăciun.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["ABDOMEN MAI PLAT, FĂRĂ DIETE 👉", "HIFU ABDOMEN: 397 LEI ÎN LOC DE 620 ⏰💨", "CĂUTĂM 8 DOAMNE DIN TIMIȘOARA 👉"], '397 lei în loc de 620'),
    sarbCamp("C360 · TM · HIFU Ochi 145 · formular · căutăm", "Timișoara", '1422835826597323', "leads-45-tm.jpg",
      "TIMIȘOARA! 📍 Căutăm 10 doamne din Timișoara care vor ochi mai odihniți până la Crăciun, fără ace.\n\n✅ HIFU pe laba gâștei, o singură ședință\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ Poza e reală: aceeași clientă, înainte și după o ședință, la noi în clinica din Timișoara\n\nHIFU laba gâștei la 145 lei în loc de 290. ⭐ 4,9 pe Google.\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.",
      ["CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉", "LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 ⏰💨", "FĂRĂ ACE, O ȘEDINȚĂ 👉"], '145 lei în loc de 290'),
  ] } };
// 6.12, George: „astea sunt mult mai bune… de acum ești singur, poți să gestionezi toată treaba… diversificăm puțin și rezultatele”.
// 6 video-uri Remotion pe unghiuri diferite (mesajul care a vândut, ghicește care e după, frică de ace, poate s-a născut așa,
// să-mi șterg camera, comutatorul), fiecare cu alt caz real aprobat și oferta lui, vocea Gemini (alt glas pe fiecare), 4:5 în feed.
const VID0612 = 'https://www.centrul360.com/brand_asset/ads/';
const vidCamp = (name, city, form, file, text, headlines, description) => Object.assign({ name, adsetName: name, city, radiusKm: 10, budget: 40,
  ads: [{ name, video: { url: VID0612 + file + '.mp4', thumb: VID0612 + file + '.jpg' }, text, headlines, description }] }, /^form-/.test(form) ? { formJob: form } : { formId: form });
const VID_END = '\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.';
const LEADS_VID_0612 = { id: 'leads-video-2026-12-06', why: 'George 6.12: video-urile noi (6 unghiuri, 6 cazuri reale), pe formular, 40 lei/zi fiecare', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    vidCamp('C360 · TM · HIFU abdomen · video · mesajul', 'Timișoara', FORM_ABD_TM.id, 'vid0612-msg',
      'TIMIȘOARA! 📍 Căutăm 8 doamne care vor un abdomen mai plat până la Crăciun, fără diete stricte.\n\n✅ HIFU pe abdomen: o singură ședință, fără operație\n✅ Te întorci la treabă în aceeași zi\n✅ În video: aceeași clientă, înainte și după o ședință, la noi în clinică\n\nHIFU abdomen la 397 lei în loc de 620. ⭐ 4,9 pe Google.' + VID_END,
      ['CĂUTĂM 8 DOAMNE DIN TIMIȘOARA 👉', 'HIFU ABDOMEN: 397 LEI ÎN LOC DE 620 ⏰💨', 'FĂRĂ DIETE STRICTE, O ȘEDINȚĂ 👉'], '397 lei în loc de 620'),
    vidCamp('C360 · TM · HIFU G · video · ghicește', 'Timișoara', '1649159630586598', 'vid0612-guess',
      'TIMIȘOARA! 📍 Ghicești care e poza de după? 👀\n\n✅ HIFU gușă: o singură ședință, fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n✅ Poze reale, cliente de-ale noastre din Timișoara\n\nHIFU gușă la 190 lei în loc de 290. Căutăm 8 doamne până la Crăciun.' + VID_END,
      ['GHICEȘTI CARE E DUPĂ? 👉', 'HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 8 DOAMNE DIN TIMIȘOARA 👉'], '190 lei în loc de 290'),
    vidCamp('C360 · TM · HIFU Ochi 145 · video · frică de ace', 'Timișoara', '1422835826597323', 'vid0612-ace',
      'TIMIȘOARA! 📍 Frică de ace? O alternativă la injecții pentru laba gâștei: HIFU, o singură ședință.\n\n✅ Niciun ac, nicio operație\n✅ 10-15 minute, apoi te întorci la ale tale\n✅ În video: aceeași clientă, înainte și după, la noi în clinica din Timișoara\n\nHIFU laba gâștei la 145 lei în loc de 290. Căutăm 10 doamne până la Crăciun.' + VID_END,
      ['FĂRĂ ACE, FĂRĂ OPERAȚIE 👉', 'LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '145 lei în loc de 290'),
    vidCamp('C360 · AR · HIFU gât · video · poate', 'Arad', FORM_GAT_AR.id, 'vid0612-poate',
      'ARAD! 📍 Căutăm 8 doamne care vor un gât mai neted până la Crăciun, fără operație.\n\n✅ HIFU pe gât: o singură ședință, fără ace\n✅ Te întorci la treabă în aceeași zi\n✅ În video: aceeași clientă din Arad, înainte și după o ședință\n\nHIFU pe gât la 249 lei în loc de 350, în Arad. ⭐ 5,0 pe Google.' + VID_END,
      ['CĂUTĂM 8 DOAMNE DIN ARAD 👉', 'HIFU GÂT: 249 LEI ÎN LOC DE 350 ⏰💨', 'GÂT MAI NETED, O ȘEDINȚĂ 👉'], '249 lei în loc de 350'),
    vidCamp('C360 · AR · Restart · video · camera', 'Arad', FORM_RESTART_AR.id, 'vid0612-camera',
      'ARAD! 📍 Căutăm 8 doamne din Arad care vor un ten odihnit și luminos de sărbători, fără ace.\n\n✅ Tratamentul facial Restart: curățare, hidratare și luminozitate, într-o singură vizită\n✅ Fără timp de recuperare\n✅ În video: aceeași clientă, înainte și după, la noi în clinica din Arad\n\nRestart la 190 lei în loc de 300. ⭐ 5,0 pe Google.' + VID_END,
      ['RESTART: 190 LEI ÎN LOC DE 300 👉', 'TEN LUMINOS DE SĂRBĂTORI ⏰💨', 'CĂUTĂM 8 DOAMNE DIN ARAD 👉'], '190 lei în loc de 300'),
    vidCamp('C360 · TM · Liposonix · video · comutator', 'Timișoara', '1795626118195445', 'vid0612-toggle',
      'TIMIȘOARA! 📍 Căutăm 10 doamne care vor o talie și niște șolduri mai definite, fără diete stricte.\n\n🔥 Plătești o zonă, primești două\n🔥 Fără efort: stai întinsă, aparatul lucrează\n🔥 În video: aceeași clientă, înainte și după o ședință de Liposonix pe șolduri\n\nLiposonix 2 zone la 640 lei în loc de 1.280, în Timișoara.' + VID_END,
      ['PLĂTEȘTI O ZONĂ, PRIMEȘTI DOUĂ 👉', 'LIPOSONIX: 640 LEI ÎN LOC DE 1.280 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '640 lei în loc de 1.280'),
  ] } };
// 6.12, George: „se tot zbat frame-urile prea mult și nu-mi place vocea doar de la primul video”: v1 oprite înainte să ruleze,
// v2 cu mișcarea mult mai calmă și vocea Kore la „mesajul” (aceleași texte, aceleași formulare).
const VID_0612_OFF = { id: 'meta-video-v1-off-2026-12-06', act: 'act_4502494523405059', why: 'Video-urile v1 înlocuite cu v2 (mișcare calmă, altă voce la primul)', actions: [
  ['120252332818610103', 'C360 · TM · HIFU abdomen · video · mesajul'], ['120252332826600103', 'C360 · TM · HIFU G · video · ghicește'],
  ['120252332832560103', 'C360 · TM · HIFU Ochi 145 · video · frică de ace'], ['120252332837900103', 'C360 · AR · HIFU gât · video · poate'],
  ['120252332845430103', 'C360 · AR · Restart · video · camera'], ['120252332849640103', 'C360 · TM · Liposonix · video · comutator'],
].map(([campaignId, name]) => ({ campaignId, name, status: 'PAUSED', why: 'înlocuit de v2 (George: prea multă mișcare, vocea primului)' })) };
const LEADS_VID_0612B = { id: 'leads-video-2026-12-06b', why: 'George 6.12: video-urile noi, v2 (mișcare calmă, vocea Kore la mesajul), pe formular, 40 lei/zi fiecare', site: Object.assign({}, LEADS_VID_0612.site, {
  campaigns: LEADS_VID_0612.site.campaigns.map((c) => Object.assign({}, c, { name: c.name + ' · v2', adsetName: c.adsetName + ' · v2',
    ads: c.ads.map((a) => Object.assign({}, a, { name: a.name + ' · v2', video: { url: a.video.url.replace('vid0612-', 'vid0612b-'), thumb: a.video.thumb.replace('vid0612-', 'vid0612b-') } })) })) }) };
// 6.12 ~16:50, regula de cost: ~35 lei fără niciun lead (azi + ieri)
const SALON_0612B = { id: 'meta-salon-rules-2026-12-06b', act: 'act_4502494523405059', why: 'Regula de cost pe lead: 2 reclame fără lead la ~35 lei', actions: [
  { campaignId: '120252320737770103', name: 'C360 · AR · HIFU G · formular · caz 16 roșu', status: 'PAUSED', why: '34 lei, 0 leaduri' },
  { campaignId: '120252320738820103', name: 'C360 · TM · Liposonix · formular · caz 05', status: 'PAUSED', why: '33 lei, 0 leaduri; Liposonix TM continuă în video-ul cu comutatorul' },
] };
// 6.12 seara, George: „stinge reclamele la Restart și nu mai porni la Restart”
const RESTART_OFF = { id: 'meta-restart-off-2026-12-06', act: 'act_4502494523405059', why: 'George: stinge reclamele la Restart, nu se mai pornesc', actions: [
  { campaignId: '120252321066120103', name: 'C360 · AR · Restart · formular · caz 11', status: 'PAUSED', why: 'cerut de George' },
  { campaignId: '120252332955370103', name: 'C360 · AR · Restart · video · camera · v2', status: 'PAUSED', why: 'cerut de George' },
] };
// 6.12 ~20:00, regula de creștere: „caz 16 alb” 56 lei / 5 leaduri în 2 zile (~11 lei/lead), +30% pentru luni (recepția sună toată ziua)
const SALON_0612C = { id: 'meta-salon-rules-2026-12-06c', act: 'act_4502494523405059', why: 'Creștere după regulă: caz 16 alb sub 12 lei/lead', actions: [
  { campaignId: '120252320736310103', name: 'C360 · TM · HIFU G · formular · caz 16 alb', daily: 65, why: '~11 lei/lead pe 2 zile, +30%' },
] };
// 7.12 dimineața, regula de cost pe lead: „abdomen fără diete” ~43 lei în 2 zile, niciun lead
const SALON_0712 = { id: 'meta-salon-rules-2026-12-07', act: 'act_4502494523405059', why: 'Regula de cost pe lead: un test fără lead la peste 35 lei', actions: [
  { campaignId: '120252331118300103', name: 'C360 · TM · HIFU abdomen · formular · fără diete', status: 'PAUSED', why: '~43 lei, 0 leaduri; HIFU abdomen TM continuă în Crăciun și în video-ul mesajul' },
] };
// 7.12 ~12:00, regula nouă a lui George: ofertele ieftine (sub ~250 lei) se taie la ~21 lei fără lead și peste ~15 lei/lead
const SALON_0712B = { id: 'meta-salon-rules-2026-12-07b', act: 'act_4502494523405059', why: 'Regula nouă pe ofertele ieftine: 2 video-uri peste ~18 lei/lead', actions: [
  { campaignId: '120252332945020103', name: 'C360 · TM · HIFU Ochi 145 · video · frică de ace · v2', status: 'PAUSED', why: '~43 lei, 2 leaduri, ofertă de 145 lei' },
  { campaignId: '120252332939220103', name: 'C360 · TM · HIFU G · video · ghicește · v2', status: 'PAUSED', why: '~30 lei, 1 lead, ofertă de 190 lei' },
] };
// 7.12, George: „fă cele mai bune reclame pe care le-ai făcut… compară de parcă e afacerea ta”. Pe date (din 16.10): programările
// ieftine au venit din HIFU gușă, din coperta de revistă cu orașul (TM 30 lei/programare, AR RF 19) și din „Până la sărbători”
// (TM 28, AR 31), ambele cu o doamnă în profil, orașul strigat, 290 → 190 și locuri numărate. Lotul: 2 coperte gușă, 2 coperte
// laba gâștei (145, cea mai ieftină ofertă cu programare), 2 „Până la Crăciun”, plus o ofertă nouă (Hormozi, adu o prietenă):
// 2 ședințe HIFU gușă la 290 lei pentru amândouă. Câte o campanie pe reclamă, 30 lei/zi; regula nouă: la ~21 lei fără lead se oprește.
// Sursele: centrul360-creative-machine/output/2026-12-07_lot (make.cjs).
const PR_Q = sarbQ('Cu cine vii? ❤️', ['Cu o prietenă', 'Cu mama sau fiica mea', 'Cu sora mea', 'Încă nu știu, pot veni și singură'],
  'Ați mai făcut până acum un tratament pentru gușă?', ['Nu, ar fi prima dată', 'Da, am mai făcut HIFU', 'Am încercat alte metode']);
const FORM_PR_TM = sarbForm('form-prietena-tm-2026-12-07', 'Formular nou HIFU gușă cu o prietenă, Timișoara', '1649159630586598', 'HIFU Gușă cu o prietenă · Timișoara · formular', 'Timișoara', 'hifu-gusa-1sedinta', PR_Q, '2 ședințe HIFU gușă: 290 lei pentru amândouă', 'prietena-form-tm');
const FORM_PR_AR = sarbForm('form-prietena-ar-2026-12-07', 'Formular nou HIFU gușă cu o prietenă, Arad', '2726705401061098', 'HIFU Gușă cu o prietenă · Arad · formular', 'Arad', 'hifu-gusa-1sedinta', PR_Q, '2 ședințe HIFU gușă: 290 lei pentru amândouă', 'prietena-form-ar');
const lot0712 = (...a) => Object.assign(sarbCamp(...a), { budget: 30 });
const L12_END = "\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.";
const LEADS_LOT0712 = { id: 'leads-lot-2026-12-07', why: 'George 7.12: lotul nou pe ce a adus programări (coperta, Până la Crăciun) + oferta nouă cu o prietenă, TM și Arad, 30 lei/zi fiecare', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    lot0712("C360 · TM · HIFU G · formular · copertă 7.12", "Timișoara", '1649159630586598', "lot0712-L1.jpg",
      "TIMIȘOARA! 📍 Căutăm 10 doamne care vor o bărbie mai definită până la Crăciun, fără ace și fără operație.\n\n✅ HIFU gușă: ultrasunete focalizate, o singură ședință\n✅ Fără ace, fără operație\n✅ Te întorci la treabă în aceeași zi\n\nHIFU gușă la 190 lei în loc de 290. ⭐ 4,9 pe Google.\n⏰ Doar 10 locuri la acest preț, până la Crăciun." + L12_END,
      ["CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉", "HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 ⏰💨", "BĂRBIE MAI DEFINITĂ, FĂRĂ ACE 👉"], '190 lei în loc de 290'),
    lot0712("C360 · AR · HIFU G · formular · copertă 7.12", "Arad", '2726705401061098', "lot0712-L2.jpg",
      "ARAD! 📍 Căutăm 8 doamne care vor o bărbie mai definită până la Crăciun, fără ace și fără operație.\n\n✅ HIFU gușă: ultrasunete focalizate, o singură ședință\n✅ Fără ace, fără operație\n✅ Te întorci la treabă în aceeași zi\n\nHIFU gușă la 190 lei în loc de 290, în Arad. ⭐ 5,0 pe Google.\n⏰ Doar 8 locuri la acest preț, până la Crăciun." + L12_END,
      ["CĂUTĂM 8 DOAMNE DIN ARAD 👉", "HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 ⏰💨", "BĂRBIE MAI DEFINITĂ, FĂRĂ ACE 👉"], '190 lei în loc de 290'),
    lot0712("C360 · TM · HIFU Ochi 145 · formular · copertă 7.12", "Timișoara", '1422835826597323', "lot0712-L3.jpg",
      "TIMIȘOARA! 📍 Căutăm 10 doamne care vor ochi mai odihniți până la Crăciun, fără ace.\n\n✅ HIFU pe laba gâștei, o singură ședință\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\nHIFU laba gâștei la 145 lei în loc de 290. ⭐ 4,9 pe Google.\n⏰ Doar 10 locuri la acest preț, până la Crăciun." + L12_END,
      ["CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉", "LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 ⏰💨", "OCHI MAI ODIHNIȚI, FĂRĂ ACE 👉"], '145 lei în loc de 290'),
    lot0712("C360 · AR · HIFU Ochi 145 · formular · copertă 7.12", "Arad", '4450331578562312', "lot0712-L4.jpg",
      "ARAD! 📍 Căutăm 8 doamne care vor ochi mai odihniți până la Crăciun, fără ace.\n\n✅ HIFU pe laba gâștei, o singură ședință\n✅ Fără ace, fără operație\n✅ 10-15 minute, apoi te întorci la ale tale\n\nHIFU laba gâștei la 145 lei în loc de 290, în Arad. ⭐ 5,0 pe Google.\n⏰ Doar 8 locuri la acest preț, până la Crăciun." + L12_END,
      ["CĂUTĂM 8 DOAMNE DIN ARAD 👉", "LABA GÂȘTEI: 145 LEI ÎN LOC DE 290 ⏰💨", "OCHI MAI ODIHNIȚI, FĂRĂ ACE 👉"], '145 lei în loc de 290'),
    lot0712("C360 · TM · HIFU G · formular · până la Crăciun 7.12", "Timișoara", '1649159630586598', "lot0712-L5.jpg",
      "TIMIȘOARA! 📍 Căutăm 10 doamne care vor să arate bine de sărbători, fără operație.\n\nRochia de Crăciun merită o bărbie mai definită.\n\n✅ Fără ace\n✅ Fără pauză\n✅ O singură ședință\n\nPrimele 10 programări: HIFU gușă la 190 lei în loc de 290. ⭐ 4,9 pe Google." + L12_END,
      ["VEZI DACĂ E PENTRU TINE 👉", "PÂNĂ LA CRĂCIUN: HIFU GUȘĂ LA 190 LEI ⏰💨", "CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉"], '190 lei în loc de 290'),
    lot0712("C360 · AR · HIFU G · formular · până la Crăciun 7.12", "Arad", '2726705401061098', "lot0712-L6.jpg",
      "ARAD! 📍 Căutăm 8 doamne care vor să arate bine de sărbători, fără operație.\n\nRochia de Crăciun merită o bărbie mai definită.\n\n✅ Fără ace\n✅ Fără pauză\n✅ O singură ședință\n\nPrimele 8 programări: HIFU gușă la 190 lei în loc de 290, în Arad. ⭐ 5,0 pe Google." + L12_END,
      ["VEZI DACĂ E PENTRU TINE 👉", "PÂNĂ LA CRĂCIUN: HIFU GUȘĂ LA 190 LEI ⏰💨", "CĂUTĂM 8 DOAMNE DIN ARAD 👉"], '190 lei în loc de 290'),
    lot0712("C360 · TM · HIFU G · formular · cu o prietenă 7.12", "Timișoara", FORM_PR_TM.id, "lot0712-L7.jpg",
      "TIMIȘOARA! 📍 Vino cu o prietenă și scăpați amândouă de gușă până la Crăciun, fără ace.\n\n✅ 2 ședințe HIFU gușă: una pentru tine, una pentru ea\n✅ Plătiți 290 lei pentru amândouă, în loc de 580\n✅ Veniți împreună, în aceeași zi, fără ace și fără operație\n\n⭐ 4,9 pe Google. ⏰ Doar 10 perechi, până la Crăciun." + L12_END,
      ["VINO CU O PRIETENĂ 👉", "2 × HIFU GUȘĂ: 290 LEI PENTRU AMÂNDOUĂ ⏰💨", "CĂUTĂM 10 PERECHI DIN TIMIȘOARA 👉"], '290 lei pentru amândouă'),
    lot0712("C360 · AR · HIFU G · formular · cu o prietenă 7.12", "Arad", FORM_PR_AR.id, "lot0712-L8.jpg",
      "ARAD! 📍 Vino cu o prietenă și scăpați amândouă de gușă până la Crăciun, fără ace.\n\n✅ 2 ședințe HIFU gușă: una pentru tine, una pentru ea\n✅ Plătiți 290 lei pentru amândouă, în loc de 580\n✅ Veniți împreună, în aceeași zi, fără ace și fără operație\n\n⭐ 5,0 pe Google. ⏰ Doar 8 perechi, până la Crăciun." + L12_END,
      ["VINO CU O PRIETENĂ 👉", "2 × HIFU GUȘĂ: 290 LEI PENTRU AMÂNDOUĂ ⏰💨", "CĂUTĂM 8 PERECHI DIN ARAD 👉"], '290 lei pentru amândouă'),
  ] } };
// 7.12 ~12:20, George: lotul 7.12 nu e bun („nu înțelege nimeni nimic… HIFU gușă, laba gâștei”), oprit tot
const LOT0712_OFF = { id: 'meta-lot0712-off-2026-12-07', act: 'act_4502494523405059', why: 'Lotul 7.12 oprit: George, reclamele numesc procedura și nu se înțelege oferta', actions: [
  { campaignId: '120252348374610103', name: 'C360 · TM · HIFU G · formular · copertă 7.12', status: 'PAUSED', why: 'George: reclamele nu sunt bune (numesc procedura, nu se înțelege)' },
  { campaignId: '120252348382010103', name: 'C360 · AR · HIFU G · formular · copertă 7.12', status: 'PAUSED', why: 'George: reclamele nu sunt bune (numesc procedura, nu se înțelege)' },
  { campaignId: '120252348392000103', name: 'C360 · TM · HIFU Ochi 145 · formular · copertă 7.12', status: 'PAUSED', why: 'George: reclamele nu sunt bune (numesc procedura, nu se înțelege)' },
  { campaignId: '120252348401110103', name: 'C360 · AR · HIFU Ochi 145 · formular · copertă 7.12', status: 'PAUSED', why: 'George: reclamele nu sunt bune (numesc procedura, nu se înțelege)' },
  { campaignId: '120252348406040103', name: 'C360 · TM · HIFU G · formular · până la Crăciun 7.12', status: 'PAUSED', why: 'George: reclamele nu sunt bune (numesc procedura, nu se înțelege)' },
  { campaignId: '120252348412580103', name: 'C360 · AR · HIFU G · formular · până la Crăciun 7.12', status: 'PAUSED', why: 'George: reclamele nu sunt bune (numesc procedura, nu se înțelege)' },
  { campaignId: '120252348417770103', name: 'C360 · TM · HIFU G · formular · cu o prietenă 7.12', status: 'PAUSED', why: 'George: reclamele nu sunt bune (numesc procedura, nu se înțelege)' },
  { campaignId: '120252348424470103', name: 'C360 · AR · HIFU G · formular · cu o prietenă 7.12', status: 'PAUSED', why: 'George: reclamele nu sunt bune (numesc procedura, nu se înțelege)' },
] };
// 7.12 după-amiaza, George: formatele vechi care au adus sute de leaduri (pe alt cont, acum ~2 ani; „pe astea trăim ca afacere”):
// orașul strigat în etichetă roșie, înainte/după-ul real întreg (niciun text peste el), o frază despre ce vrea ea, prețul mare,
// locurile rămase; fără numele procedurii. Formulare noi cu intro clar (ce primește, prețul, ce urmează) și o întrebare „când”,
// ca leadul să știe la ce s-a înscris. Sursele: centrul360-creative-machine/output/2026-12-07_simplu (make.cjs); procesul:
// knowledge/reclame-proces.md. 30 lei/zi fiecare; regula: ~21 lei fără lead = stop.
const SIMPLU_Q_GUSA = sarbQ('Ce te deranjează cel mai mult? ❤️', ['Bărbia dublă (gușa)', 'Pielea lăsată de sub bărbie', 'Conturul feței și al gâtului', 'Nu sunt sigură, aș vrea o recomandare'],
  'Când ai vrea să vii?', ['Săptămâna aceasta', 'Săptămâna viitoare', 'Înainte de Crăciun', 'Doar mă informez deocamdată']);
const SIMPLU_Q_ABD = sarbQ('Ce te deranjează cel mai mult? ❤️', ['Burtica', 'Talia și șoldurile', 'Pielea lăsată de pe abdomen', 'Nu sunt sigură, aș vrea o recomandare'],
  'Când ai vrea să vii?', ['Săptămâna aceasta', 'Săptămâna viitoare', 'Înainte de Crăciun', 'Doar mă informez deocamdată']);
const simpluForm = (id, city, fromForm, offerId, q, headline, intro, utm) => Object.assign(sarbForm(id, 'Formular nou cu intro clar, ' + city, fromForm, headline.split(':')[0] + ' · ' + city + ' · formular 7.12', city, offerId, q, headline, utm), {}),
  withIntro = (f, intro) => (f.formSite.intro = intro, f);
const FORM_SG_TM = withIntro(simpluForm('form-simplu-gusa-tm-2026-12-07', 'Timișoara', '1649159630586598', 'seed-hifu-gusa-1sedinta', SIMPLU_Q_GUSA, 'Bărbie dublă: 190 lei în loc de 290', null, 'simplu-gusa-tm'),
  { title: 'Bărbia dublă, într-o ședință · 190 lei', text: 'Tratament cu ultrasunete pe zona bărbiei, la clinica noastră din Timișoara: o ședință de 30 de minute, fără ace și fără operație. 190 lei în loc de 290, pentru primele 10 programări. Răspunde la 2 întrebări și te sunăm să-ți alegem ora.' });
const FORM_SG_AR = withIntro(simpluForm('form-simplu-gusa-ar-2026-12-07', 'Arad', '2726705401061098', 'seed-hifu-gusa-1sedinta', SIMPLU_Q_GUSA, 'Bărbie dublă: 190 lei în loc de 290', null, 'simplu-gusa-ar'),
  { title: 'Bărbia dublă, într-o ședință · 190 lei', text: 'Tratament cu ultrasunete pe zona bărbiei, la clinica noastră din Arad: o ședință de 30 de minute, fără ace și fără operație. 190 lei în loc de 290, pentru primele 8 programări. Răspunde la 2 întrebări și te sunăm să-ți alegem ora.' });
const FORM_SB_TM = withIntro(simpluForm('form-simplu-burtica-tm-2026-12-07', 'Timișoara', '1649159630586598', 'hifu-abdomen-tm', SIMPLU_Q_ABD, 'Burtică mai plată: 397 lei în loc de 620', null, 'simplu-burtica-tm'),
  { title: 'Burtică mai plată, fără sală · 397 lei', text: 'Tratament cu ultrasunete pe abdomen, la clinica noastră din Timișoara: o ședință, fără diete stricte și fără efort. 397 lei în loc de 620, pentru primele 10 programări. Răspunde la 2 întrebări și te sunăm să-ți alegem ora.' });
const S_END = "\n\n👉 Completează formularul și te sunăm noi să-ți alegem ora.\n\nRezultatele diferă de la o persoană la alta.";
const sCamp = (...a) => Object.assign(sarbCamp(...a), { budget: 30 });
const G_TM = ['CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉', 'SCAPĂ DE BĂRBIA DUBLĂ: 190 LEI ⏰💨', 'O SINGURĂ ȘEDINȚĂ, FĂRĂ ACE 👉'];
const G_AR = ['CĂUTĂM 8 DOAMNE DIN ARAD 👉', 'SCAPĂ DE BĂRBIA DUBLĂ: 190 LEI ⏰💨', 'O SINGURĂ ȘEDINȚĂ, FĂRĂ ACE 👉'];
const LEADS_SIMPLU = { id: 'leads-simplu-2026-12-07', why: 'George 7.12: formatele vechi câștigătoare (oraș în roșu, înainte/după real întreg, ofertă clară), TM și Arad, 30 lei/zi', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    sCamp("C360 · TM · gușă · rezultat + preț · simplu 7.12", "Timișoara", FORM_SG_TM.id, "simplu-S1.jpg",
      "TIMIȘOARA! 📍 Căutăm 10 doamne care doresc să scape de bărbia dublă, fără ace și fără operație.\n\nPoza e reală: aceeași clientă, înainte și după o singură ședință, la noi în clinică.\n\n✅ O ședință de 30 de minute\n✅ Fără ace, fără operație\n✅ Te întorci la treabă în aceeași zi\n\n190 lei în loc de 290, doar pentru primele 10 programări. ⭐ 4,9 pe Google." + S_END, G_TM, '190 lei în loc de 290'),
    sCamp("C360 · AR · gușă · rezultat + preț · simplu 7.12", "Arad", FORM_SG_AR.id, "simplu-S2.jpg",
      "ARAD! 📍 Căutăm 8 doamne care doresc să scape de bărbia dublă, fără ace și fără operație.\n\nPoza e reală: aceeași clientă, înainte și după o singură ședință, la noi în clinică.\n\n✅ O ședință de 30 de minute\n✅ Fără ace, fără operație\n✅ Te întorci la treabă în aceeași zi\n\n190 lei în loc de 290, doar pentru primele 8 programări. ⭐ 5,0 pe Google." + S_END, G_AR, '190 lei în loc de 290'),
    sCamp("C360 · TM · gușă · hey + Google · simplu 7.12", "Timișoara", FORM_SG_TM.id, "simplu-S3.jpg",
      "HEY TIMIȘOARA! 👋 Bărbia dublă nu pleacă nici cu sport, nici cu dietă?\n\nUite rezultatul unei cliente de-ale noastre după o singură ședință, fără ace și fără operație. Poza e reală.\n\n✅ 30 de minute, stai întinsă\n✅ Fără pauză după\n✅ ⭐ 4,9 pe Google\n\n190 lei în loc de 290 (-100 lei), doar pentru primele 10 programări." + S_END, G_TM, '190 lei în loc de 290'),
    sCamp("C360 · AR · gușă · hey + Google · simplu 7.12", "Arad", FORM_SG_AR.id, "simplu-S4.jpg",
      "HEY ARAD! 👋 Bărbia dublă nu pleacă nici cu sport, nici cu dietă?\n\nUite rezultatul unei cliente de-ale noastre după o singură ședință, fără ace și fără operație. Poza e reală.\n\n✅ 30 de minute, stai întinsă\n✅ Fără pauză după\n✅ ⭐ 5,0 pe Google\n\n190 lei în loc de 290 (-100 lei), doar pentru primele 8 programări." + S_END, G_AR, '190 lei în loc de 290'),
    sCamp("C360 · TM · gușă · atenție + tratament · simplu 7.12", "Timișoara", FORM_SG_TM.id, "simplu-S5.jpg",
      "ATENȚIE TIMIȘOARA! 📍 Poți scăpa de bărbia dublă fără ace sau operație.\n\nStai întinsă 30 de minute, iar specialista lucrează pe zona de sub bărbie. Te întorci la treabă în aceeași zi.\n\n✅ O singură ședință\n✅ Fără ace, fără operație\n✅ Fără pauză după\n\nDoar 190 lei în loc de 290, pentru primele 10 programări. ⭐ 4,9 pe Google." + S_END, G_TM, '190 lei în loc de 290'),
    sCamp("C360 · AR · gușă · atenție + tratament · simplu 7.12", "Arad", FORM_SG_AR.id, "simplu-S6.jpg",
      "ATENȚIE ARAD! 📍 Poți scăpa de bărbia dublă fără ace sau operație.\n\nStai întinsă 30 de minute, iar specialista lucrează pe zona de sub bărbie. Te întorci la treabă în aceeași zi.\n\n✅ O singură ședință\n✅ Fără ace, fără operație\n✅ Fără pauză după\n\nDoar 190 lei în loc de 290, pentru primele 8 programări. ⭐ 5,0 pe Google." + S_END, G_AR, '190 lei în loc de 290'),
    sCamp("C360 · TM · gușă · căutăm doamne · simplu 7.12", "Timișoara", FORM_SG_TM.id, "simplu-S7.jpg",
      "TIMIȘOARA! 📍 Căutăm 10 doamne care doresc să scape de gușă!!!\n\nRezultatul din poză e real: o clientă de-a noastră, după o singură ședință, fără ace și fără operație.\n\n✅ 30 de minute\n✅ Fără pauză după\n✅ ⭐ 4,9 pe Google\n\n190 lei în loc de 290, doar pentru primele 10 programări." + S_END, G_TM, '190 lei în loc de 290'),
    sCamp("C360 · AR · gușă · căutăm doamne · simplu 7.12", "Arad", FORM_SG_AR.id, "simplu-S8.jpg",
      "ARAD! 📍 Căutăm 8 doamne care doresc să scape de gușă!!!\n\nRezultatul din poză e real: o clientă de-a noastră, după o singură ședință, fără ace și fără operație.\n\n✅ 30 de minute\n✅ Fără pauză după\n✅ ⭐ 5,0 pe Google\n\n190 lei în loc de 290, doar pentru primele 8 programări." + S_END, G_AR, '190 lei în loc de 290'),
    sCamp("C360 · TM · burtică · fără sală · simplu 7.12", "Timișoara", FORM_SB_TM.id, "simplu-S9.jpg",
      "TIMIȘOARA! 📍 Căutăm 10 doamne care vor o burtică mai plată, fără sală și fără diete stricte.\n\nPoza e reală: aceeași clientă, înainte și după, la noi în clinică.\n\n✅ O singură ședință\n✅ Fără efort, stai întinsă\n✅ Strânge și pielea lăsată\n\n397 lei în loc de 620, doar pentru primele 10 programări. ⭐ 4,9 pe Google." + S_END,
      ['CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉', 'BURTICĂ MAI PLATĂ: 397 LEI ⏰💨', 'FĂRĂ SALĂ, FĂRĂ DIETE STRICTE 👉'], '397 lei în loc de 620'),
  ] } };
// the iPad video that brought 68 leads and 14 clients (case 16, the real voice), with the city in a red label
const vCamp = (...a) => Object.assign(vidCamp(...a), { budget: 30 });
const LEADS_SIMPLU_VID = { id: 'leads-simplu-vid-2026-12-07', why: 'George 7.12: video-ul iPad câștigător (68 leaduri, 14 cliente) reluat, cu orașul în etichetă roșie, TM și Arad', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    vCamp('C360 · TM · gușă · video iPad · reluat 7.12', 'Timișoara', FORM_SG_TM.id, 'simplu-v1-tm',
      "TIMIȘOARA! 📍 Cum să ai așa rezultat într-o singură ședință?\n\nO clientă de-a noastră, înainte și după, pe bărbie și gât. Fără ace, fără operație.\n\n190 lei în loc de 290, doar pentru primele 10 programări. ⭐ 4,9 pe Google." + S_END, G_TM, '190 lei în loc de 290'),
    vCamp('C360 · AR · gușă · video iPad · reluat 7.12', 'Arad', FORM_SG_AR.id, 'simplu-v1-ar',
      "ARAD! 📍 Cum să ai așa rezultat într-o singură ședință?\n\nO clientă de-a noastră, înainte și după, pe bărbie și gât. Fără ace, fără operație.\n\n190 lei în loc de 290, doar pentru primele 8 programări. ⭐ 5,0 pe Google." + S_END, G_AR, '190 lei în loc de 290'),
  ] } };
// 7.12 seara, George: „fă și video-uri noi pe formatul ăsta cu motion graphics”. Formatul video câștigător (iPad, 68 leaduri / 14
// cliente), refăcut în Remotion: orașul strigat, cazul real pe tabletă, camera intră pe „înainte” și pe „după” la cuvântul spus,
// vocea specialistei (Gemini), subtitrare cuvânt cu cuvânt pe textul exact, prețul și „te sunăm noi”. Fără numele procedurii.
// Sursele: output/2026-12-07_video (scripts.json, words.json) + output/2026-12-06_noi/remotion/src/BA.tsx. 4:5, 30 lei/zi.
const LEADS_BA_VID = { id: 'leads-ba-video-2026-12-07', why: 'George 7.12: video-uri noi pe formatul câștigător (tabletă cu cazul real, motion), TM și Arad, 30 lei/zi', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    vCamp('C360 · TM · gușă · video tabletă · caz 18 · 7.12', 'Timișoara', FORM_SG_TM.id, 'ba-v1',
      "TIMIȘOARA! 📍 Cum să ai așa rezultat într-o singură ședință?\n\nO clientă de-a noastră, înainte și după, pe bărbie și gât. Fără ace, fără operație, s-a întors la treabă în aceeași zi.\n\n190 lei în loc de 290, doar pentru primele 10 programări. ⭐ 4,9 pe Google." + S_END, G_TM, '190 lei în loc de 290'),
    vCamp('C360 · AR · gușă · video tabletă · caz 36 · 7.12', 'Arad', FORM_SG_AR.id, 'ba-v2',
      "ARAD! 📍 Uite ce se poate face într-o singură ședință.\n\nClienta noastră din Arad, înainte și după: gâtul și bărbia mult mai definite. Fără ace și fără operație.\n\n190 lei în loc de 290, doar pentru primele 8 programări. ⭐ 5,0 pe Google." + S_END, G_AR, '190 lei în loc de 290'),
    vCamp('C360 · TM · gușă · video tabletă · caz 33 · 7.12', 'Timișoara', FORM_SG_TM.id, 'ba-v3',
      "TIMIȘOARA! 📍 Bărbia dublă nu pleacă nici cu sport, nici cu dietă?\n\nUite o clientă de-a noastră după o singură ședință: linia bărbiei se vede din nou. Stai întinsă 30 de minute, fără ace, fără operație.\n\n190 lei în loc de 290, doar pentru primele 10 programări. ⭐ 4,9 pe Google." + S_END, G_TM, '190 lei în loc de 290'),
    vCamp('C360 · TM · burtică · video tabletă · caz 39 · 7.12', 'Timișoara', FORM_SB_TM.id, 'ba-v4',
      "TIMIȘOARA! 📍 Cum să ai burtica mai plată fără sală?\n\nO clientă de-a noastră, înainte și după o singură ședință pe abdomen. Fără diete stricte și fără efort: stai întinsă și te relaxezi.\n\n397 lei în loc de 620, doar pentru primele 10 programări. ⭐ 4,9 pe Google." + S_END,
      ['CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉', 'BURTICĂ MAI PLATĂ: 397 LEI ⏰💨', 'FĂRĂ SALĂ, FĂRĂ DIETE STRICTE 👉'], '397 lei în loc de 620'),
  ] } };
// 7.12 ~13:00, George: vocea era robotică. Vocile alese prin casting (6 voci × 4 scripturi, judecate de model + duel): Leda, Despina, Leda, Kore, cu 8% mai repede.
const LEADS_BA_VID2 = { id: 'leads-ba-video-2026-12-07b', why: 'George 7.12: video-urile tabletă refăcute cu vocea nouă (vocea veche era robotică), video-uri noi pe formatul câștigător (tabletă cu cazul real, motion), TM și Arad, 30 lei/zi', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    vCamp('C360 · TM · gușă · video tabletă · caz 18 · voce nouă 7.12', 'Timișoara', FORM_SG_TM.id, 'ba2-v1',
      "TIMIȘOARA! 📍 Cum să ai așa rezultat într-o singură ședință?\n\nO clientă de-a noastră, înainte și după, pe bărbie și gât. Fără ace, fără operație, s-a întors la treabă în aceeași zi.\n\n190 lei în loc de 290, doar pentru primele 10 programări. ⭐ 4,9 pe Google." + S_END, G_TM, '190 lei în loc de 290'),
    vCamp('C360 · AR · gușă · video tabletă · caz 36 · voce nouă 7.12', 'Arad', FORM_SG_AR.id, 'ba2-v2',
      "ARAD! 📍 Uite ce se poate face într-o singură ședință.\n\nClienta noastră din Arad, înainte și după: gâtul și bărbia mult mai definite. Fără ace și fără operație.\n\n190 lei în loc de 290, doar pentru primele 8 programări. ⭐ 5,0 pe Google." + S_END, G_AR, '190 lei în loc de 290'),
    vCamp('C360 · TM · gușă · video tabletă · caz 33 · voce nouă 7.12', 'Timișoara', FORM_SG_TM.id, 'ba2-v3',
      "TIMIȘOARA! 📍 Bărbia dublă nu pleacă nici cu sport, nici cu dietă?\n\nUite o clientă de-a noastră după o singură ședință: linia bărbiei se vede din nou. Stai întinsă 30 de minute, fără ace, fără operație.\n\n190 lei în loc de 290, doar pentru primele 10 programări. ⭐ 4,9 pe Google." + S_END, G_TM, '190 lei în loc de 290'),
    vCamp('C360 · TM · burtică · video tabletă · caz 39 · voce nouă 7.12', 'Timișoara', FORM_SB_TM.id, 'ba2-v4',
      "TIMIȘOARA! 📍 Cum să ai burtica mai plată fără sală?\n\nO clientă de-a noastră, înainte și după o singură ședință pe abdomen. Fără diete stricte și fără efort: stai întinsă și te relaxezi.\n\n397 lei în loc de 620, doar pentru primele 10 programări. ⭐ 4,9 pe Google." + S_END,
      ['CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉', 'BURTICĂ MAI PLATĂ: 397 LEI ⏰💨', 'FĂRĂ SALĂ, FĂRĂ DIETE STRICTE 👉'], '397 lei în loc de 620'),
  ] } };
// 7.12 13:50, regula de oprire (George 7.12): gușă 190, ~21 lei azi fără niciun lead = stop
const STOP_0712_INJ = { id: 'meta-stop-injectii-tm-2026-12-07', act: 'act_4502494523405059', why: 'Regula de oprire: TM gușă „injecții” la ~21 lei azi fără lead', actions: [
  { campaignId: '120252331116430103', name: 'C360 · TM · HIFU G · formular · injecții', status: 'PAUSED', why: '20 lei azi, niciun lead (regula: ofertă ieftină, ~21 lei fără lead = stop)' },
] };
// 7.12 ~14:40, George: „mod econom… puține reclame, cu un buget mai mic per total, dar care să meargă foarte, foarte bine… lasă
// doar pe ce merge extrem de bine” (recepția are ~80 de leaduri de sunat). Rămân doar cele două dovedite pe gușă (TM, AR).
const ECONOM_0712 = { id: 'meta-econom-2026-12-07', act: 'act_4502494523405059', why: 'Mod econom (George 7.12): doar reclamele dovedite, buget mic', actions: [
  { campaignId: '120252311277690103', name: 'C360 · TM · HIFU abdomen · formular · Crăciun', status: 'PAUSED', why: 'Mod econom (George 7.12): 115 lei în 7 zile, 9 leaduri, nicio programare' },
  { campaignId: '120252332959150103', name: 'C360 · TM · Liposonix · video · comutator · v2', status: 'PAUSED', why: 'Mod econom (George 7.12): nouă, încă nicio programare' },
  { campaignId: '120252348675350103', name: 'C360 · AR · gușă · rezultat + preț · simplu 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă; rămân doar cele dovedite' },
  { campaignId: '120252348736060103', name: 'C360 · TM · gușă · hey + Google · simplu 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă; rămân doar cele dovedite' },
  { campaignId: '120252348878350103', name: 'C360 · TM · gușă · rezultat + preț · simplu 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă; rămân doar cele dovedite' },
  { campaignId: '120252348962310103', name: 'C360 · TM · gușă · atenție + tratament · simplu 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă; rămân doar cele dovedite' },
  { campaignId: '120252349021380103', name: 'C360 · TM · gușă · căutăm doamne · simplu 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă; rămân doar cele dovedite' },
  { campaignId: '120252348882470103', name: 'C360 · AR · gușă · hey + Google · simplu 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă; rămân doar cele dovedite' },
  { campaignId: '120252348966080103', name: 'C360 · AR · gușă · atenție + tratament · simplu 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă; rămân doar cele dovedite' },
  { campaignId: '120252349142660103', name: 'C360 · AR · gușă · căutăm doamne · simplu 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă; rămân doar cele dovedite' },
  { campaignId: '120252349144710103', name: 'C360 · TM · burtică · fără sală · simplu 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă; rămân doar cele dovedite' },
  { campaignId: '120252349266970103', name: 'C360 · TM · gușă · video iPad · reluat 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă; rămân doar cele dovedite' },
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', daily: 40, why: 'Mod econom: rămâne (7 zile 24 leaduri, 5 programări), 40 lei/zi' },
  { campaignId: '120252320736950103', name: 'C360 · AR · HIFU G · formular · model negru', daily: 30, why: 'Mod econom: rămâne singura din Arad (6 leaduri, 1 programare), 30 lei/zi' },
] };
// George 7.12 („scade”), modul econom: Google de la 100 la 50 lei/zi pe fiecare oraș (Timișoara, Arad), restul neschimbat
const GADS_ECONOM_0712 = gx('gads-econom-2026-12-07', 'George 7.12, modul econom: Google 50 lei/zi pe fiecare oraș (de la 100)', [
  { campaignBudgetOperation: { update: { resourceName: 'customers/{cid}/campaignBudgets/16144070577', amountMicros: '50000000' }, updateMask: 'amount_micros' } },
  { campaignBudgetOperation: { update: { resourceName: 'customers/{cid}/campaignBudgets/16149672157', amountMicros: '50000000' }, updateMask: 'amount_micros' } },
]);
// 7.12 15:10, modul econom: cele 2 video-uri tabletă cu vocea nouă apucaseră să plece înainte (13:59 și 14:00), oprite
const ECONOM_0712B = { id: 'meta-econom-2026-12-07b', act: 'act_4502494523405059', why: 'Mod econom: video-urile tabletă publicate înainte de oprire', actions: [
  { campaignId: '120252349511550103', name: 'C360 · TM · gușă · video tabletă · caz 18 · voce nouă 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă' },
  { campaignId: '120252349518040103', name: 'C360 · AR · gușă · video tabletă · caz 36 · voce nouă 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă' },
] };
// 7.12 ~15:20, George: „mult prea puțin, mă refeream cam 250 lei în total”, apoi „stinge google”. Tot pe Meta, doar cele dovedite:
// TM gușă 90, AR gușă 60, Liposonix comutator 50 (~10 lei/lead), abdomen Crăciun 50 (12,8 lei/lead; programările vin după ce
// recepția sună leadurile). Google: ambele căutări locale oprite.
const ECONOM_250 = { id: 'meta-econom-250-2026-12-07', act: 'act_4502494523405059', why: 'Mod econom, George 7.12: 250 lei/zi în total, totul pe Meta', actions: [
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', daily: 90, why: '250 lei/zi pe Meta: cea mai bună acum (7 zile: 24 leaduri, 5 programări), 90 lei/zi' },
  { campaignId: '120252320736950103', name: 'C360 · AR · HIFU G · formular · model negru', daily: 60, why: '250 lei/zi pe Meta: singura din Arad, 60 lei/zi' },
  { campaignId: '120252332959150103', name: 'C360 · TM · Liposonix · video · comutator · v2', status: 'ACTIVE', why: '250 lei/zi pe Meta: pornită la loc (~10 lei/lead, Liposonix)' },
  { campaignId: '120252332959150103', name: 'C360 · TM · Liposonix · video · comutator · v2', daily: 50, why: '250 lei/zi pe Meta: 50 lei/zi' },
  { campaignId: '120252311277690103', name: 'C360 · TM · HIFU abdomen · formular · Crăciun', status: 'ACTIVE', why: '250 lei/zi pe Meta: pornită la loc (12,8 lei/lead, abdomen 397)' },
  { campaignId: '120252311277690103', name: 'C360 · TM · HIFU abdomen · formular · Crăciun', daily: 50, why: '250 lei/zi pe Meta: 50 lei/zi' },
] };
const GADS_OFF_0712 = gx('gads-off-2026-12-07', 'George 7.12: „stinge google”, ambele căutări locale (Timișoara, Arad) oprite',
  ['24599056459', '24593428316'].map((id) => ({ campaignOperation: { update: { resourceName: 'customers/{cid}/campaigns/' + id, status: 'PAUSED' }, updateMask: 'status' } })));
// 7.12 15:45: celelalte 2 video-uri tabletă din același job (publicate tot la 14:01), oprite și ele
const ECONOM_0712C = { id: 'meta-econom-2026-12-07c', act: 'act_4502494523405059', why: 'Mod econom: ultimele 2 video-uri tabletă publicate înainte de oprire', actions: [
  { campaignId: '120252349527110103', name: 'C360 · TM · gușă · video tabletă · caz 33 · voce nouă 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă' },
  { campaignId: '120252349540550103', name: 'C360 · TM · burtică · video tabletă · caz 39 · voce nouă 7.12', status: 'PAUSED', why: 'Mod econom (George 7.12): reclamă nouă, fără date încă' },
] };
// 7.12 seara: TM gușă scumpă 2 zile (20,4 și 53 lei/lead), dar cu programări (5 în 7 zile): -22%, la 70; banii pe Arad (7 zile: 2
// programări la 77 lei, azi 21 lei/lead), la 80. Totalul rămâne 250 lei/zi.
const ECONOM_0712_SEARA = { id: 'meta-econom-seara-2026-12-07', act: 'act_4502494523405059', why: 'Seara 7.12: TM gușă 90 → 70, AR gușă 60 → 80 (total 250)', actions: [
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', daily: 70, why: '2 zile peste 18 lei/lead (20,4 și 53), are programări: -22%' },
  { campaignId: '120252320736950103', name: 'C360 · AR · HIFU G · formular · model negru', daily: 80, why: 'mai ieftină pe programare (2 în 7 zile la 77 lei): +20 lei din TM' },
] };
// 7.12 ~21:50, regula de oprire (George 7.12): abdomen 397, ~35 lei fără lead = stop (azi 39 lei, 0 leaduri). Cei 50 lei ai lui
// împărțiți pe celelalte 3, câte +20-30%: TM gușă 85 (3 leaduri azi), AR gușă 100 (3), Liposonix 65 (4, 11,5 lei/lead). Total 250.
const ECONOM_0712_NOAPTE = { id: 'meta-econom-noapte-2026-12-07', act: 'act_4502494523405059', why: 'Abdomen oprit (39 lei fără lead), bugetul mutat pe celelalte 3 (total 250)', actions: [
  { campaignId: '120252311277690103', name: 'C360 · TM · HIFU abdomen · formular · Crăciun', status: 'PAUSED', why: 'regula: ofertă ~400 lei, 39 lei azi fără niciun lead' },
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', daily: 85, why: '+21% din bugetul abdomenului (3 leaduri azi, programări în 7 zile)' },
  { campaignId: '120252320736950103', name: 'C360 · AR · HIFU G · formular · model negru', daily: 100, why: '+25% din bugetul abdomenului (3 leaduri azi)' },
  { campaignId: '120252332959150103', name: 'C360 · TM · Liposonix · video · comutator · v2', daily: 65, why: '+30% din bugetul abdomenului (4 leaduri azi, 11,5 lei/lead)' },
] };
// 8.12 ~16:00, George: „GRIJĂ MARE HIFU GUȘĂ LA ARAD 27 LEI COST PER LEAD”. Arad 100 → 70 (-30%), cei 30 lei pe TM gușă
// (7 leaduri azi la 7,6 lei/lead), 85 → 115. Total 250.
const AR_JOS_0812 = { id: 'meta-ar-jos-2026-12-08', act: 'act_4502494523405059', why: 'George 8.12: Arad gușă scumpă (27 lei/lead): 100 → 70, TM gușă 85 → 115', actions: [
  { campaignId: '120252320736950103', name: 'C360 · AR · HIFU G · formular · model negru', daily: 70, why: 'George: 27 lei/lead la Arad, -30%' },
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', daily: 115, why: 'banii de la Arad pe TM gușă (7,6 lei/lead azi)' },
] };
// 8.12 ~16:15, George: „șterge și fă alta sau pune alta ce merge, doar aia de la Arad”. Oprită „model negru” (27 lei/lead azi);
// pornită cea mai bună din Arad pe 30 de zile: „AR HIFU G · sezon” („Până la sărbători: HIFU gușă”, 223 lei, 18 leaduri,
// 4 programări, 3 cliente; formularul HIFU Arad 1532605858616346, 190 în loc de 290), cu bugetul ei, 70 lei/zi.
const AR_SCHIMB_0812 = { id: 'meta-ar-schimb-2026-12-08', act: 'act_4502494523405059', why: 'George 8.12: Arad, „model negru” oprită, pornită „AR HIFU G · sezon” (3 cliente în 30 de zile)', actions: [
  { campaignId: '120252320736950103', name: 'C360 · AR · HIFU G · formular · model negru', status: 'PAUSED', why: 'George: scumpă (27 lei/lead azi)' },
  { campaignId: '120251418133050103', name: 'AR HIFU G · sezon', status: 'ACTIVE', why: 'George: „pune alta ce merge”; cea mai bună din Arad pe 30 de zile (3 cliente)' },
  { campaignId: '120251418133050103', name: 'AR HIFU G · sezon', daily: 70, why: 'bugetul Aradului, 70 lei/zi' },
] };
// 8.12 ~20:00, George: „pornește cea nouă la 50 lei”: „TM HIFU G · sezon” („Până la sărbători: HIFU gușă”, cea mai bună din
// ultimele 30 de zile: 888 lei, 28 programări, 22 cliente; formularul HIFU Gușă 190 · Timișoara 1604290084129939), 50 lei/zi.
const TM_SEZON_0812 = { id: 'meta-tm-sezon-2026-12-08', act: 'act_4502494523405059', why: 'George 8.12: „TM HIFU G · sezon” pornită la 50 lei/zi', actions: [
  { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'ACTIVE', why: 'George: „pornește cea nouă la 50 lei”' },
  { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', daily: 50, why: 'George: 50 lei/zi' },
] };
// 8.12 ~20:05, George: „aprinde căutare și la AR și la TM”: cele două căutări locale pornite din nou, la 30 lei/zi fiecare (test
// mic, în modul econom; în 30 de zile: TM 306 lei, 2 rezervări, una venită; AR 127 lei, o plată de 190 după Google)
const GADS_ON_0812 = gx('gads-on-2026-12-08', 'George 8.12: căutările locale Timișoara și Arad pornite din nou, 30 lei/zi fiecare', [
  { campaignBudgetOperation: { update: { resourceName: 'customers/{cid}/campaignBudgets/16144070577', amountMicros: '30000000' }, updateMask: 'amount_micros' } },
  { campaignBudgetOperation: { update: { resourceName: 'customers/{cid}/campaignBudgets/16149672157', amountMicros: '30000000' }, updateMask: 'amount_micros' } },
].concat(['24599056459', '24593428316'].map((id) => ({ campaignOperation: { update: { resourceName: 'customers/{cid}/campaigns/' + id, status: 'ENABLED' }, updateMask: 'status' } }))));
// 8.12 seara, George: căutările locale arată fără logo și fără poze („apare iconița universală cu planeta”). Pozele clinicii și ale
// tratamentului (fără text, fără înainte/după; încărcate pe 3.12) legate direct pe campanie (AD_IMAGE pe campanie; pe grupuri Google
// le-a refuzat). Logo-ul și numele: separat, cer contul verificat (Advertiser verification, de făcut de George).
const LOCAL_IMG = { tm: ['gads7-hifu-gusa-clean-1x1.jpg', 'gads7-hifu-gusa-clean-191.jpg', 'gads7-hifu-fata-clean-1x1.jpg', 'gads7-hifu-fata-clean-191.jpg', 'gads2-tm-sala-1x1.jpg', 'gads2-tm-sala-191.jpg', 'gads2-tm-receptie-1x1.jpg', 'gads2-tm-receptie-191.jpg'],
  ar: ['gads7-hifu-gusa-clean-1x1.jpg', 'gads7-hifu-gusa-clean-191.jpg', 'gads7-hifu-fata-clean-1x1.jpg', 'gads7-hifu-fata-clean-191.jpg', 'gads2-ar-camera-1x1.jpg', 'gads2-ar-camera-191.jpg', 'gads2-ar-sala-191.jpg'] };
const LOCAL_CAMP = { tm: '24599056459', ar: '24593428316' };
const GADS_LOCAL_IMG = gx('gads-local-img-2026-12-08', 'Google: pozele clinicii și ale tratamentului lângă căutările locale (TM, AR)',
  Object.keys(LOCAL_CAMP).flatMap((k) => LOCAL_IMG[k].map((f) => ({ campaignAssetOperation: { create: { campaign: 'customers/{cid}/campaigns/' + LOCAL_CAMP[k], asset: GX.picRef(f), fieldType: 'AD_IMAGE' } } }))));
const brandJob = (id) => gx(id, 'Google: numele Centrul360 și logo-ul lângă căutările locale (cere contul verificat)',
  [{ assetOperation: { create: { resourceName: 'customers/{cid}/assets/-1', textAsset: { text: 'Centrul360' } } } }].concat(Object.keys(LOCAL_CAMP).flatMap((k) => [
    { campaignAssetOperation: { create: { campaign: 'customers/{cid}/campaigns/' + LOCAL_CAMP[k], asset: 'customers/{cid}/assets/-1', fieldType: 'BUSINESS_NAME' } } },
    { campaignAssetOperation: { create: { campaign: 'customers/{cid}/campaigns/' + LOCAL_CAMP[k], asset: GX.picRef('gads-logo-1x1.jpg'), fieldType: 'BUSINESS_LOGO' } } }])));
const GADS_LOCAL_BRAND = brandJob('gads-local-brand-2026-12-08');
// reîncercat o dată pe zi (contul poate fi încă în verificare la Google); campaniile rămân oprite
const GADS_LOCAL_BRAND_0912 = brandJob('gads-local-brand-2026-12-09'); // 9.12 10:52: tot CUSTOMER_NOT_VERIFIED, scos din coadă
const GADS_LOCAL_BRAND_1012 = brandJob('gads-local-brand-2026-12-10'); // 10.12 10:54: tot CUSTOMER_NOT_VERIFIED, scos din coadă
const GADS_LOCAL_BRAND_1112 = brandJob('gads-local-brand-2026-12-11'); // reîncercarea zilnică (11.12)
void GADS_LOCAL_BRAND_0912;
// 8.12 ~20:40, George: „nu pune nimic încă… configurează reclama cât de tare poți… după ce dau eu verify la cont, să doar
// trebuiască să dai publish”. Căutările locale oprite din nou până la verificarea contului și „da”-ul lui pe pagină; pozele se
// leagă acum (campaniile oprite, nu costă nimic). La „da”: GADS_LOCAL_BRAND (numele și logo-ul, cer contul verificat) și
// GADS_LOCAL_GO (pornite, 30 lei/zi fiecare) se pun în JOBS, în ordinea asta. (George 8.12 21:00: contul e verificat și profilul legat de mult;
// numele și logo-ul puse acum, campaniile rămân oprite.)
const GADS_LOCAL_HOLD = gx('gads-local-hold-2026-12-08', 'George 8.12: căutările locale oprite până verifică el contul și pagina',
  ['24599056459', '24593428316'].map((id) => ({ campaignOperation: { update: { resourceName: 'customers/{cid}/campaigns/' + id, status: 'PAUSED' }, updateMask: 'status' } })));
const GADS_LOCAL_GO = gx('gads-local-go-2026-12-08', 'George: căutările locale pornite (după verificarea contului), 30 lei/zi fiecare', [
  { campaignBudgetOperation: { update: { resourceName: 'customers/{cid}/campaignBudgets/16144070577', amountMicros: '30000000' }, updateMask: 'amount_micros' } },
  { campaignBudgetOperation: { update: { resourceName: 'customers/{cid}/campaignBudgets/16149672157', amountMicros: '30000000' }, updateMask: 'amount_micros' } },
].concat(['24599056459', '24593428316'].map((id) => ({ campaignOperation: { update: { resourceName: 'customers/{cid}/campaigns/' + id, status: 'ENABLED' }, updateMask: 'status' } }))));
void GADS_LOCAL_GO;
// (8.12 21:00) GADS_LOCAL_BRAND: Google „Customer is not verified” (contul 564-501-6241); GADS_LOCAL_IMG: „UNSUPPORTED_FIELD_TYPE”
// (pozele nu se pot lega prin API pe căutare); scoase din coadă ca să nu mai încerce la fiecare oră.
void GADS_LOCAL_BRAND; void GADS_LOCAL_IMG;
// 9.12 ~14:00, George: „reclamele merg groaznic”. „TM HIFU G · sezon” repornită pe 8.12 seara: 31 lei, 0 leaduri, CTR 0,34% (era
// 0,9% în noiembrie): obosită. Oprită; bugetul ei nu se mută până nu alege George ce pornim.
const TM_SEZON_OFF_0912 = { id: 'meta-tm-sezon-off-2026-12-09', act: 'act_4502494523405059', why: 'George 9.12: reclamele merg groaznic; TM sezon 31 lei, 0 leaduri', actions: [
  { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'PAUSED', why: '31 lei de aseară, 0 leaduri, CTR 0,34%' },
] };
// 9.12 ~14:30, George: „stinge toate reclamele inclusiv cea la aparat și fă doar reclame noi distincte de cele vechi, să nu se
// asemene, ca să nu se sature”. Totul oprit pe Meta (Centrul360 și aparatul Elysion); reclamele noi trec prin Transit.
const TOATE_OFF_0912 = { id: 'meta-toate-off-2026-12-09', act: 'act_4502494523405059', why: 'George 9.12: stinge toate reclamele, inclusiv aparatul', actions: [
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', status: 'PAUSED', why: 'George: toate oprite' },
  { campaignId: '120251418133050103', name: 'AR HIFU G · sezon', status: 'PAUSED', why: 'George: toate oprite' },
  { campaignId: '120252332959150103', name: 'C360 · TM · Liposonix · video · comutator · v2', status: 'PAUSED', why: 'George: toate oprite' },
  { campaignId: '120252100284330103', name: 'C360 · Vânzare laser Elysion Pro · formular', status: 'PAUSED', why: 'George: și reclama la aparat' },
  { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'PAUSED', why: 'George: toate oprite' },
] };
// 9.12 ~14:30, George: „stinge toate reclamele … și fă doar reclame noi distincte de cele vechi, să nu se asemene, ca să nu se
// sature, și astea la fel”. 7 reclame de 4 tipuri nefolosite până acum în cont, fiecare cu alt aspect: „Doare? Nu.” (întrebările ei,
// cazul real dedesubt), „Bonul” (Fața de sărbători: plătești 299, primești 740), „Polaroid” (cazul real prins pe perete, scris de
// mână, eticheta cu prețul), „4,9 pe Google” (nota reală, cazul real). Doar cazuri reale, întregi; fără numele procedurii în poză.
// Rază 10 km (era 7: femei care n-au văzut reclamele vechi). 30 lei/zi fiecare (210 în total). Sursele:
// centrul360-creative-machine/output/2026-12-09_nou (make.cjs).
const nCamp = (...a) => Object.assign(sarbCamp(...a), { budget: 30 });
const N_END = "\n\n👉 Completează formularul și te sunăm noi să-ți alegem ora.\n\nRezultatele diferă de la o persoană la alta.";
const nDoare = (c, n, g) => c.toUpperCase() + "! 📍 Cum să scapi de bărbia dublă fără ace și fără operație, chiar dacă ai încercat deja dieta și sportul.\n\n✅ O singură ședință de 30 de minute\n✅ Nu doare și te întorci la treabă în aceeași zi\n✅ Poza e reală: aceeași clientă, înainte și după, la noi în clinică\n\n190 lei în loc de 290, doar pentru primele " + n + " programări. ⭐ " + g + " pe Google." + N_END;
const nBon = (c) => c.toUpperCase() + "! 📍 Plătești 299 lei și primești 740 lei în îngrijire pentru fața ta, până la sărbători.\n\n✅ Bărbie mai definită: o ședință (290 lei)\n✅ Ochi mai odihniți: o ședință (290 lei)\n✅ Un masaj facial, cadou (160 lei)\n\nFără ace, fără operație. Oferta ține până pe 23.12." + N_END;
const LEADS_NOU_0912 = { id: 'leads-nou-2026-12-09', transit: true, why: 'George 9.12: toate reclamele vechi oprite; 7 reclame noi, de tipuri nefolosite până acum (întrebări, bon, polaroid, nota Google), TM și Arad, 30 lei/zi', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    nCamp("C360 · TM · gușă · Doare? Nu. · 9.12", "Timișoara", FORM_SG_TM.id, "nou0912-N1.jpg", nDoare('Timișoara', 10, '4,9'),
      ['DOARE? NU. 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '190 lei în loc de 290'),
    nCamp("C360 · TM · Fața de sărbători · bonul · 9.12", "Timișoara", FORM_SARB_TM.id, "nou0912-N2.jpg", nBon('Timișoara'),
      ['PLĂTEȘTI 299 LEI. PRIMEȘTI 740 LEI 👉', 'FAȚA DE SĂRBĂTORI, PÂNĂ PE 23.12 ⏰💨', '3 ÎNGRIJIRI, UN SINGUR PREȚ 👉'], 'Plătești 299 lei, primești 740 lei'),
    nCamp("C360 · TM · burtică · polaroid · 9.12", "Timișoara", FORM_SB_TM.id, "nou0912-N3.jpg",
      "TIMIȘOARA! 📍 Căutăm 10 doamne care vor o burtică mai plată fără sală și fără diete stricte.\n\n✅ O singură ședință, stai întinsă\n✅ Fără ace, fără operație\n✅ Poza e reală: aceeași clientă, înainte și după, la noi în clinică\n\n397 lei în loc de 620, doar pentru primele 10 programări. ⭐ 4,9 pe Google." + N_END,
      ['O BURTICĂ MAI PLATĂ, FĂRĂ SALĂ 👉', '397 LEI ÎN LOC DE 620 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '397 lei în loc de 620'),
    nCamp("C360 · TM · gușă · 4,9 pe Google · 9.12", "Timișoara", FORM_SG_TM.id, "nou0912-N4.jpg",
      "TIMIȘOARA! 📍 Doamnele din Timișoara ne-au dat 4,9 din 5 pe Google.\n\nUite rezultatul unei cliente după o singură ședință pentru bărbia dublă. Poza e reală.\n\n✅ Fără ace, fără operație\n✅ 30 de minute\n✅ Te întorci la treabă în aceeași zi\n\n190 lei în loc de 290, doar pentru primele 10 programări." + N_END,
      ['4,9 DIN 5 PE GOOGLE 👉', 'BĂRBIA DUBLĂ: 190 LEI ⏰💨', 'VEZI REZULTATUL REAL 👉'], '190 lei în loc de 290'),
    nCamp("C360 · AR · gușă · Doare? Nu. · 9.12", "Arad", FORM_SG_AR.id, "nou0912-N5.jpg", nDoare('Arad', 8, '5,0'),
      ['DOARE? NU. 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 8 DOAMNE DIN ARAD 👉'], '190 lei în loc de 290'),
    nCamp("C360 · AR · Fața de sărbători · bonul · 9.12", "Arad", FORM_SARB_AR.id, "nou0912-N6.jpg", nBon('Arad'),
      ['PLĂTEȘTI 299 LEI. PRIMEȘTI 740 LEI 👉', 'FAȚA DE SĂRBĂTORI, PÂNĂ PE 23.12 ⏰💨', '3 ÎNGRIJIRI, UN SINGUR PREȚ 👉'], 'Plătești 299 lei, primești 740 lei'),
    nCamp("C360 · AR · gât · polaroid · 9.12", "Arad", FORM_GAT_AR.id, "nou0912-N7.jpg",
      "ARAD! 📍 Căutăm 8 doamne care vor un gât mai neted, fără ace și fără operație.\n\n✅ O singură ședință\n✅ Te întorci la ale tale în aceeași zi\n✅ Poza e reală: aceeași clientă, înainte și după, la noi în clinica din Arad\n\n249 lei în loc de 350, doar pentru primele 8 programări. ⭐ 5,0 pe Google." + N_END,
      ['UN GÂT MAI NETED, FĂRĂ ACE 👉', '249 LEI ÎN LOC DE 350 ⏰💨', 'CĂUTĂM 8 DOAMNE DIN ARAD 👉'], '249 lei în loc de 350'),
  ] } };
// 10.12 ~03:40, George: „dă-mi 4 reclame cu cel mai mare potențial… din astea 8… nu le mai pune în Transit, urcă-le direct în
// Ads Manager și stinge ce reclame curg acum și n-au făcut încă niciun lead sau au leaduri scumpe”. Published straight away (his
// word, not Transit). The two with no lead after ~14 lei each stop; the ones with leads at ~18 lei stay.
const OFF_0LEAD_1012 = { id: 'meta-0lead-off-2026-12-10', act: 'act_4502494523405059', why: 'George 10.12: oprite cele fără niciun lead (cele cu leaduri rămân)', actions: [
  ['120252390387350103', 'C360 · TM · gușă · Doare? Nu. · 9.12'], ['120252390392170103', 'C360 · TM · gușă · 4,9 pe Google · 9.12'],
].map(([campaignId, name]) => ({ campaignId, name, status: 'PAUSED', why: '~14 lei, niciun lead' })) };
const V_PHONE_TM = ' 📞 Sau sună-ne: 0750 452 002.';
const LEADS_VID_1012 = { id: 'leads-video-2026-12-10', why: 'George 10.12: 3 din video-urile filmate de el (tableta, specialista), pe formular, direct pe Meta, 30 lei/zi', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    vCamp('C360 · TM · gușă · tableta · video 10.12', 'Timișoara', FORM_SG_TM.id, 'vid1012-tableta-gusa-tm',
      'TIMIȘOARA! 📍 Cum să ai așa rezultat după o singură ședință? În video, pe tabletă: aceeași clientă, înainte și după, la noi în clinică.\n\n✅ Bărbia dublă: o ședință de 30 de minute\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'O SINGURĂ ȘEDINȚĂ, FĂRĂ ACE 👉'], '190 lei în loc de 290'),
    vCamp('C360 · TM · gușă · specialista · video 10.12', 'Timișoara', FORM_SG_TM.id, 'vid1012-gusa-tm',
      'TIMIȘOARA! 📍 Te deranjează bărbia dublă? Specialista noastră îți spune în 30 de secunde cum scapi de ea fără ace și fără operație.\n\n✅ O ședință de 30 de minute, stai întinsă\n✅ Te întorci la treabă în aceeași zi\n✅ Poza din video e reală: aceeași clientă, înainte și după\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['TE DERANJEAZĂ BĂRBIA DUBLĂ? 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '190 lei în loc de 290'),
    vCamp('C360 · TM · burtică · specialista · video 10.12', 'Timișoara', FORM_SB_TM.id, 'vid1012-burtica-tm',
      'TIMIȘOARA! 📍 Ai burtică și nu vrei sală sau diete stricte? Uite.\n\n✅ Ultrasunete pe abdomen: stai întinsă, apoi îți vezi de treabă\n✅ Fără sală, fără diete stricte\n✅ Poza din video e reală: aceeași clientă, înainte și după, la noi în clinică\n\n397 lei în loc de 620, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['O BURTICĂ MAI PLATĂ, FĂRĂ SALĂ 👉', '397 LEI ÎN LOC DE 620 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '397 lei în loc de 620'),
  ] } };
// 10.12 ~04:40, George: „una dintre cele 4 trebuie să fie neapărat pe site” + „prelungește încă o zi jumătate” (-50% până vineri
// 11.12 23:59). The site montage with „toate tratamentele la jumătate de preț” was not true for HIFU gușă (190 în loc de 290 on
// the site, 171 online), so the tablet video (case 02) with the site's ending and its real price goes instead, published
// directly (his word). It stops when the offer ends (the hourly routine, Saturday 12.12 morning).
const SITE_VID_1012 = { id: 'site-video-2026-12-10', why: 'George 10.12: una din cele 4 pe site: tableta gușă TM, cu prețul real online (171 lei în loc de 290), 30 lei/zi', site: {
  pixelId: '2276074362800484', goal: 'purchase', cta: 'BOOK_NOW', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], urlTags: 'c360_ad={{ad.id}}',
  campaigns: [{ name: 'C360 · TM · gușă · tableta · site · 10.12', adsetName: 'C360 · TM · gușă · tableta · site · 10.12', utm: 'c360-tm-gusa-tableta-site',
    city: 'Timișoara', radiusKm: 10, budget: 30,
    ads: [vslAd('C360 · TM · gușă · tableta · site · 10.12', 'vid1012-site-tableta-gusa-tm', 'tratament-hifu?zona=gusa&oras=timisoara', 'tableta-site',
      'TIMIȘOARA! 📍 Cum să ai așa rezultat după o singură ședință? În video, pe tabletă: aceeași clientă, înainte și după, la noi în clinică.\n\n✅ Bărbia dublă: o ședință, fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n✅ 190 lei în loc de 290, iar online încă -10%: 171 lei\n\n⏰ Reducerile de Crăciun țin până vineri 11.12 inclusiv.\n\n👉 Apasă pe „Rezervă”, alege ziua și ora pe site și plătește online.\n\nRezultatele diferă de la o persoană la alta.',
      ['BĂRBIA DUBLĂ: 171 LEI ONLINE 👉', 'O SINGURĂ ȘEDINȚĂ, FĂRĂ ACE ⏰💨', 'ÎȚI ALEGI ORA PE SITE 👉'], 'Până vineri 11.12 inclusiv')] }],
} };
// 10.12 ~22:00, George, after the 10 new videos (the editing skills): „dacă tu spui să testăm eu sunt de acord cu deciziile
// tale… ai grijă doar să fie editate bine”. The 4 with the most potential, on the form, published directly, 30 lei/zi each
// (the total from 210 to 330 lei/zi, his yes): the wall of real results (gușă TM), the story with the before/after and the
// price on top (burtică TM, the offer that sells best now), the split for Arad, and the holiday face (299/740, until 23.12;
// it stops with the other holiday ones after 23.12). The split ones in the bold look (he found the soft one too subtle).
const V_PHONE_AR = ' 📞 Sau sună-ne: 0750 277 394.';
// held back (George 10.12 ~22:30: the new edits have useless elements and the split look is wrong; follow the references)
const LEADS_VIDN_1012 = { id: 'leads-video-nou-2026-12-10', why: 'George 10.12: din cele 10 video-uri noi, cele 4 cu cel mai mare potențial, pe formular, direct, 30 lei/zi', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    vCamp('C360 · TM · gușă · perete rezultate · video 10.12', 'Timișoara', FORM_SG_TM.id, 'vidn06-perete-gusa-tm',
      'TIMIȘOARA! 📍 Asta e aceeași clientă: aici e înainte și aici e după. În spate, rezultate reale de la noi din clinică.\n\n✅ Bărbia dublă: o ședință de 30 de minute, stai întinsă\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['ACEEAȘI CLIENTĂ, ÎNAINTE ȘI DUPĂ 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '190 lei în loc de 290'),
    vCamp('C360 · TM · burtică · poveste · video 10.12', 'Timișoara', FORM_SB_TM.id, 'vidn05-poveste-burtica-tm',
      'TIMIȘOARA! 📍 Burtică mai plată, fără sală și fără diete stricte.\n\n✅ Ultrasunete pe abdomen: stai întinsă, apoi îți vezi de treabă\n✅ Pozele din video sunt reale: aceeași clientă, înainte și după, la noi în clinică\n\n397 lei în loc de 620, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['BURTICĂ MAI PLATĂ, FĂRĂ SALĂ 👉', '397 LEI ÎN LOC DE 620 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '397 lei în loc de 620'),
    vCamp('C360 · AR · gușă · split · video 10.12', 'Arad', FORM_SG_AR.id, 'vidn08-split-gusa-ar',
      'ARAD! 📍 Te deranjează bărbia dublă? Ascultă asta.\n\n✅ O ședință de 30 de minute, stai întinsă\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n✅ Poza din video e reală: aceeași clientă, înainte și după\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_AR + VID_END,
      ['TE DERANJEAZĂ BĂRBIA DUBLĂ? 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN ARAD 👉'], '190 lei în loc de 290'),
    vCamp('C360 · TM · Fața de sărbători · video 10.12', 'Timișoara', FORM_SARB_TM.id, 'vidn10-fata-sarbatori-tm',
      'TIMIȘOARA! 📍 Vrei să arăți bine înainte de sărbători?\n\nPlătești 299 lei și primești 3 tratamente:\n✅ Unul pentru bărbia dublă\n✅ Unul pentru ochi mai odihniți\n✅ Un masaj facial cadou\nValoare totală: 740 lei. Fără ace și fără operație.\n\n⏰ Până pe 23.12, doar câteva locuri.' + V_PHONE_TM + VID_END,
      ['PLĂTEȘTI 299 LEI. PRIMEȘTI 740 LEI 👉', 'FAȚA DE SĂRBĂTORI, PÂNĂ PE 23.12 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], SARB_FATA_D),
  ] } };
// 10.12 ~22:45: the held-back job above had begun before its removal reached the site: one empty campaign (no ad) was made.
const VIDN_EMPTY_OFF_1012 = { id: 'meta-vidn-empty-off-2026-12-10', act: 'act_4502494523405059', why: 'campanie goală, din jobul oprit la cererea lui George (10.12)', actions: [
  { campaignId: '120252417057430103', name: 'C360 · TM · gușă · perete rezultate · video 10.12', status: 'PAUSED', why: 'jobul ei a fost oprit (George, 10.12), nu are reclamă' },
] };
// 11.12 ~00:00, George (10.12 23:00): „termină toate videourile… fă-mi un top 10… pune-l cu 50 de lei fiecare pe Meta…
// ce merge deja lasă-le”. Re-edited in the style that sold (the references: the city in red, every word on screen with the
// spoken one in yellow, the real before/after when the words point to it, the crossed price, the form and the phone at the
// end; nothing else on screen). One campaign = one ad set = one ad, 50 lei/zi each, on the form, published directly. Arad at
// most 3 (a small city). The rest of the 14 stay ready to replace what doesn't sell. AR gușă „Doare? Nu.” stops (not selling).
const vCamp50 = (...a) => Object.assign(vidCamp(...a), { budget: 50 });
const TOP10_1112 = { id: 'leads-top10-2026-12-11', why: 'George 10.12: top 10 video-uri UGC, câte 50 lei/zi, direct, lângă ce merge deja', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    vCamp50('C360 · TM · gușă · tableta caz 02 · o lună · 11.12', 'Timișoara', FORM_SG_TM.id, 'vtop-r01-tableta-gusa-tm',
      'TIMIȘOARA! 📍 Aceasta e aceeași clientă: aici e înainte, iar aici e după o lună de la tratament. Pozele sunt reale, de la noi din clinică.\n\n✅ Bărbia dublă: o singură ședință de 30 de minute\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['ACEEAȘI CLIENTĂ, ÎNAINTE ȘI DUPĂ 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '190 lei în loc de 290'),
    vCamp50('C360 · TM · gușă · tableta caz 02 · fără ace · 11.12', 'Timișoara', FORM_SG_TM.id, 'vtop-r02-tableta-gusa-tm',
      'TIMIȘOARA! 📍 Nu vrei ace sau operație? Uite ce rezultat a avut clienta noastră după o singură ședință, pe bărbia dublă.\n\n✅ O ședință de 30 de minute, stai întinsă\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['FĂRĂ ACE, FĂRĂ OPERAȚIE 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '190 lei în loc de 290'),
    vCamp50('C360 · TM · gușă · specialista · uite · 11.12', 'Timișoara', FORM_SG_TM.id, 'vtop-r03-uite-gusa-tm',
      'TIMIȘOARA! 📍 Nu vrei ace sau operație pentru bărbia dublă? Uite rezultatul real al unei cliente de-a noastre.\n\n✅ O ședință de 30 de minute, stai întinsă\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['UITE REZULTATUL, FĂRĂ ACE 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '190 lei în loc de 290'),
    vCamp50('C360 · TM · gușă · specialista · aceeași clientă · 11.12', 'Timișoara', FORM_SG_TM.id, 'vtop-r05-aceeasi-gusa-tm',
      'TIMIȘOARA! 📍 Asta e aceeași clientă: aici e înainte și aici e după. Rezultat real, de la noi din clinică.\n\n✅ Bărbia dublă: o ședință de 30 de minute\n✅ Fără ace și fără operație\n✅ Se vede de la prima ședință, cel mai bine după 4-6 săptămâni\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['REZULTAT REAL, DE LA NOI DIN CLINICĂ 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '190 lei în loc de 290'),
    vCamp50('C360 · TM · burtică · specialista · Timișoara · 11.12', 'Timișoara', FORM_SB_TM.id, 'vtop-r08-burtica-tm',
      'TIMIȘOARA! 📍 Te deranjează burtica? Ascultă ce spune specialista noastră.\n\n✅ Ultrasunete pe abdomen: stai întinsă, apoi îți vezi de treabă\n✅ Fără sală și fără diete stricte\n✅ Poza din video e reală: aceeași clientă, înainte și după\n\n397 lei în loc de 620, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['TE DERANJEAZĂ BURTICA? 👉', '397 LEI ÎN LOC DE 620 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '397 lei în loc de 620'),
    vCamp50('C360 · TM · burtică · specialista · câteva locuri · 11.12', 'Timișoara', FORM_SB_TM.id, 'vtop-r09-burtica-locuri-tm',
      'TIMIȘOARA! 📍 Am deschis săptămâna asta câteva locuri pentru burtică, fără sală și fără diete stricte.\n\n✅ Ultrasunete pe abdomen: stai întinsă, apoi îți vezi de treabă\n✅ Poza din video e reală: aceeași clientă, înainte și după\n\n397 lei în loc de 620, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['CÂTEVA LOCURI PENTRU BURTICĂ 👉', '397 LEI ÎN LOC DE 620 ⏰💨', 'FĂRĂ SALĂ, FĂRĂ DIETE STRICTE 👉'], '397 lei în loc de 620'),
    vCamp50('C360 · TM · față sărbători · specialista · 11.12', 'Timișoara', FORM_SARB_TM.id, 'vtop-r12-sarbatori-tm',
      'TIMIȘOARA! 📍 Vrei să arăți bine înainte de sărbători?\n\nPlătești 299 lei și primești 3 tratamente:\n✅ Unul pentru bărbia dublă\n✅ Unul pentru ochi mai odihniți\n✅ Un masaj facial cadou\nValoare totală: 740 lei. Fără ace și fără operație.\n\n⏰ Până pe 23.12, doar câteva locuri.' + V_PHONE_TM + VID_END,
      ['PLĂTEȘTI 299 LEI. PRIMEȘTI 740 LEI 👉', 'BĂRBIE + OCHI ODIHNIȚI, PÂNĂ PE 23.12 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], SARB_FATA_D),
    vCamp50('C360 · AR · gușă · specialista · Arad · 11.12', 'Arad', FORM_SG_AR.id, 'vtop-r10-gusa-ar',
      'ARAD! 📍 Te deranjează bărbia dublă? Ascultă asta.\n\n✅ O ședință de 30 de minute, stai întinsă\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n✅ Poza din video e reală: aceeași clientă, înainte și după\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_AR + VID_END,
      ['TE DERANJEAZĂ BĂRBIA DUBLĂ? 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN ARAD 👉'], '190 lei în loc de 290'),
    vCamp50('C360 · AR · gât · specialista · 11.12', 'Arad', FORM_GAT_AR.id, 'vtop-r14-gat-ar',
      'ARAD! 📍 Vrei un gât mai neted? Ascultă asta.\n\n✅ Ultrasunete care strâng pielea de pe gât\n✅ Fără ace și fără operație\n✅ O singură ședință, te întorci la ale tale în aceeași zi\n✅ Poza din video e reală, de la noi din clinica din Arad\n\n249 lei în loc de 350, doar pentru primele 10 programări.' + V_PHONE_AR + VID_END,
      ['UN GÂT MAI NETED, FĂRĂ ACE 👉', 'GÂTUL: 249 LEI ÎN LOC DE 350 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN ARAD 👉'], '249 lei în loc de 350'),
    vCamp50('C360 · AR · față sărbători · specialista · 11.12', 'Arad', FORM_SARB_AR.id, 'vtop-r13-sarbatori-ar',
      'ARAD! 📍 Vrei să arăți odihnită înainte de sărbători?\n\nPlătești 299 lei și primești 3 tratamente:\n✅ Unul pentru bărbia dublă\n✅ Unul pentru ochi mai odihniți\n✅ Un masaj facial cadou\nValoare totală: 740 lei. Fără ace și fără operație.\n\n⏰ Până pe 23.12, doar câteva locuri.' + V_PHONE_AR + VID_END,
      ['PLĂTEȘTI 299 LEI. PRIMEȘTI 740 LEI 👉', 'BĂRBIE + OCHI ODIHNIȚI, PÂNĂ PE 23.12 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN ARAD 👉'], SARB_FATA_D),
  ] } };
const AR_DOARE_OFF_1112 = { id: 'meta-ar-doare-off-2026-12-11', act: 'act_4502494523405059', why: 'AR gușă „Doare? Nu.”: ~29 lei, 1 lead în 2 zile; în locul ei, video-ul nou pentru Arad', actions: [
  { campaignId: '120252390394370103', name: 'C360 · AR · gușă · Doare? Nu. · 9.12', status: 'PAUSED', why: 'lead scump, nu vinde' },
] };
// the holiday face ads of the top 10 stop with the offer (after 23.12), like FDS_STOP
const FDS_TOP10_STOP = { id: 'meta-fds-top10-stop-2026-12-23', act: 'act_4502494523405059', notBefore: '2026-12-23T21:59:00Z', why: 'Fața de sărbători se termină după 23.12 (top 10)', actions: [
  { campaignId: '120252417536420103', name: 'C360 · TM · față sărbători · specialista · 11.12', status: 'PAUSED', why: 'oferta de sărbători s-a terminat' },
  { campaignId: '120252417550710103', name: 'C360 · AR · față sărbători · specialista · 11.12', status: 'PAUSED', why: 'oferta de sărbători s-a terminat' },
] };
// 11.12, George: „reclamele merg groaznic.” Se opresc cele care au cheltuit fără niciun lead; rămân cele cu leaduri sau programări.
const TOP10_CUT_1112 = { id: 'meta-top10-cut-2026-12-11', act: 'act_4502494523405059', why: 'fără niciun lead în prima zi (11.12)', actions: [
  { campaignId: '120252417530620103', name: 'C360 · TM · burtică · specialista · Timișoara · 11.12', status: 'PAUSED', why: 'cheltuială fără niciun lead' },
  { campaignId: '120252417533380103', name: 'C360 · TM · burtică · specialista · câteva locuri · 11.12', status: 'PAUSED', why: 'cheltuială fără niciun lead' },
  { campaignId: '120252417520000103', name: 'C360 · TM · gușă · tableta caz 02 · o lună · 11.12', status: 'PAUSED', why: 'cheltuială fără niciun lead' },
  { campaignId: '120252417550710103', name: 'C360 · AR · față sărbători · specialista · 11.12', status: 'PAUSED', why: 'cheltuială fără niciun lead' },
  { campaignId: '120252417526500103', name: 'C360 · TM · gușă · specialista · uite · 11.12', status: 'PAUSED', why: 'cheltuială fără niciun lead' },
  { campaignId: '120252417523810103', name: 'C360 · TM · gușă · tableta caz 02 · fără ace · 11.12', status: 'PAUSED', why: 'cheltuială fără niciun lead' },
  { campaignId: '120252399739430103', name: 'C360 · TM · gușă · tableta · video 10.12', status: 'PAUSED', why: 'cheltuială fără niciun lead' },
  { campaignId: '120252399750740103', name: 'C360 · TM · burtică · specialista · video 10.12', status: 'PAUSED', why: 'cheltuială fără niciun lead' },
] };
// 11.12 ~12:10, George: „fă-ți un portofoliu de reclame active… în care să ai maximă încredere… din tot ce am filmat”.
// Banii merg pe formatul care a adus leaduri pe 11.12 (specialista, orașul strigat, înainte/după real, prețul tăiat);
// plus două variante noi din filmări, cu raza de 15 km (public mai larg, mai puțin văzut).
const PORTO_1112 = { id: 'leads-portofoliu-2026-12-11', why: 'George 11.12: portofoliu din filmări, pe formatul care a adus leaduri', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    Object.assign(vCamp50('C360 · TM · gușă · specialista · vorbesc direct · 11.12', 'Timișoara', FORM_SG_TM.id, 'vtop-r07-timisoara-gusa-tm',
      'TIMIȘOARA! 📍 Vorbesc direct cu tine, dacă te deranjează bărbia dublă.\n\n✅ O ședință de 30 de minute, stai întinsă\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n✅ Poza din video e reală: aceeași clientă, înainte și după\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['TE DERANJEAZĂ BĂRBIA DUBLĂ? 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], '190 lei în loc de 290'), { radiusKm: 15 }),
    Object.assign(vCamp50('C360 · AR · gușă · specialista · vorbesc direct · 11.12', 'Arad', FORM_SG_AR.id, 'vtop-r11-arad-gusa-ar',
      'ARAD! 📍 Vorbesc direct cu tine, dacă te deranjează bărbia dublă.\n\n✅ O ședință de 30 de minute, stai întinsă\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n✅ Poza din video e reală: aceeași clientă, înainte și după\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_AR + VID_END,
      ['TE DERANJEAZĂ BĂRBIA DUBLĂ? 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN ARAD 👉'], '190 lei în loc de 290'), { radiusKm: 15 }),
  ] } };
// cele care au adus programări pe 11.12 primesc puțin mai mult (cel mult +20%); poza veche din Arad, slabă azi, face loc celei noi
const PORTO_BUDGET_1112 = { id: 'meta-portofoliu-buget-2026-12-11', act: 'act_4502494523405059', why: 'banii pe ce aduce programări (11.12)', actions: [
  { campaignId: '120252417536420103', name: 'C360 · TM · față sărbători · specialista · 11.12', daily: 60, why: 'aduce programări' },
  { campaignId: '120252399747090103', name: 'C360 · TM · gușă · specialista · video 10.12', daily: 36, why: 'aduce programări' },
  { campaignId: '120252390396630103', name: 'C360 · AR · gât · polaroid · 9.12', status: 'PAUSED', why: 'click slab azi; în Arad intră varianta nouă' },
] };
// 11.12 ~12:30: a treia din portofoliu, cele două lucruri care au adus programări pe 11.12 puse împreună:
// începutul „Asta e aceeași clientă” (cu cazul 03, nou) și oferta „Plătești 299 lei. Primești 740 lei.”
const PORTO2_1112 = { id: 'leads-portofoliu2-2026-12-11', why: 'George 11.12: portofoliu din filmări, recombinarea celor două care vând', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    Object.assign(vCamp50('C360 · TM · față sărbători · aceeași clientă · 11.12', 'Timișoara', FORM_SARB_TM.id, 'vtop-r26-aceeasi-sarbatori-tm',
      'TIMIȘOARA! 📍 Asta e aceeași clientă: aici e înainte și aici e după. Rezultat real, de la noi din clinică.\n\nPlătești 299 lei și primești 3 tratamente:\n✅ Unul pentru bărbia dublă\n✅ Unul pentru ochi mai odihniți\n✅ Un masaj facial cadou\nValoare totală: 740 lei. Fără ace și fără operație.\n\n⏰ Până pe 23.12, doar câteva locuri.' + V_PHONE_TM + VID_END,
      ['PLĂTEȘTI 299 LEI. PRIMEȘTI 740 LEI 👉', 'REZULTAT REAL, DE LA NOI DIN CLINICĂ 👉', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], SARB_FATA_D), { radiusKm: 15 }),
  ] } };
// the third holiday ad (portofoliu, 11.12) stops with the offer too, after 23.12
const FDS_PORTO_STOP = { id: 'meta-fds-porto-stop-2026-12-23', act: 'act_4502494523405059', notBefore: '2026-12-23T21:59:00Z', why: 'Fața de sărbători se termină după 23.12 (portofoliu)', actions: [
  { campaignId: '120252428430370103', name: 'C360 · TM · față sărbători · aceeași clientă · 11.12', status: 'PAUSED', why: 'oferta de sărbători s-a terminat' },
] };
// 11.12 ~18:20: în locul TM „vorbesc direct” (fără niciun click), cele două începuturi care au vândut pe 11.12 puse împreună:
// „Dacă ești din Timișoara și te deranjează bărbia dublă…” + „Asta e aceeași clientă” (cazul 03, nou)
const PORTO3_1112 = { id: 'leads-portofoliu3-2026-12-11', why: 'George 11.12: portofoliu din filmări, cele două începuturi care vând puse împreună', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    Object.assign(vCamp50('C360 · TM · gușă · specialista · Timișoara + aceeași clientă · 11.12', 'Timișoara', FORM_SG_TM.id, 'vtop-r27-timisoara-aceeasi-gusa-tm',
      'TIMIȘOARA! 📍 Te deranjează bărbia dublă? Asta e aceeași clientă: aici e înainte și aici e după. Rezultat real, de la noi din clinică.\n\n✅ O ședință de 30 de minute, stai întinsă\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + V_PHONE_TM + VID_END,
      ['TE DERANJEAZĂ BĂRBIA DUBLĂ? 👉', 'REZULTAT REAL, DE LA NOI DIN CLINICĂ 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨'], '190 lei în loc de 290'), { radiusKm: 15 }),
  ] } };
// cele cu bărbia dublă care au adus programări pe 11.12: +20%; TM „vorbesc direct”, fără niciun click, se oprește
const PORTO_BUDGET2_1112 = { id: 'meta-portofoliu-buget2-2026-12-11', act: 'act_4502494523405059', why: 'banii pe bărbia dublă cu specialista (11.12)', actions: [
  { campaignId: '120252417528630103', name: 'C360 · TM · gușă · specialista · aceeași clientă · 11.12', daily: 60, why: 'aduce programări' },
  { campaignId: '120252417540720103', name: 'C360 · AR · gușă · specialista · Arad · 11.12', daily: 60, why: 'aduce programări' },
  { campaignId: '120252428407070103', name: 'C360 · AR · gușă · specialista · vorbesc direct · 11.12', daily: 60, why: 'aduce programări' },
  { campaignId: '120252428404170103', name: 'C360 · TM · gușă · specialista · vorbesc direct · 11.12', status: 'PAUSED', why: 'fără niciun click' },
] };
// 11.12 ~20:00, George: „oprește toate reclamele, ca pe weekend nu are cine să sune; duminică după-amiază vii cu un plan clar”.
// Toate campaniile Centrul360 active se opresc; nimic nu pornește din nou fără „da”-ul lui pe plan.
const ALL_OFF_1112 = { id: 'meta-all-off-2026-12-11', act: 'act_4502494523405059', why: 'George 11.12: toate reclamele oprite pe weekend', actions: [
  { campaignId: '120252432600620103', name: 'C360 · TM · gușă · specialista · Timișoara + aceeași clientă · 11.12', status: 'PAUSED', why: 'oprite pe weekend (George)' },
  { campaignId: '120252417528630103', name: 'C360 · TM · gușă · specialista · aceeași clientă · 11.12', status: 'PAUSED', why: 'oprite pe weekend (George)' },
  { campaignId: '120252428407070103', name: 'C360 · AR · gușă · specialista · vorbesc direct · 11.12', status: 'PAUSED', why: 'oprite pe weekend (George)' },
  { campaignId: '120252428430370103', name: 'C360 · TM · față sărbători · aceeași clientă · 11.12', status: 'PAUSED', why: 'oprite pe weekend (George)' },
  { campaignId: '120252417540720103', name: 'C360 · AR · gușă · specialista · Arad · 11.12', status: 'PAUSED', why: 'oprite pe weekend (George)' },
  { campaignId: '120252417546750103', name: 'C360 · AR · gât · specialista · 11.12', status: 'PAUSED', why: 'oprite pe weekend (George)' },
  { campaignId: '120252417536420103', name: 'C360 · TM · față sărbători · specialista · 11.12', status: 'PAUSED', why: 'oprite pe weekend (George)' },
  { campaignId: '120252399747090103', name: 'C360 · TM · gușă · specialista · video 10.12', status: 'PAUSED', why: 'oprite pe weekend (George)' },
  { campaignId: '120252400607140103', name: 'C360 · TM · gușă · tableta · site · 10.12', status: 'PAUSED', why: 'oprite pe weekend (George)' },
  { campaignId: '120252390389960103', name: 'C360 · TM · burtică · polaroid · 9.12', status: 'PAUSED', why: 'oprite pe weekend (George)' },
] };
// the same stop through the 5-minute clock (a site job with nothing to make pauses its pauseAfter at once),
// so the ads go off within minutes instead of at the next hourly clock
const ALL_OFF_NOW_1112 = { id: 'meta-all-off-now-2026-12-11', why: 'George 11.12: toate reclamele oprite pe weekend', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [],
  pauseAfter: ALL_OFF_1112.actions.map((a) => ({ campaignId: a.campaignId, name: a.name, why: a.why })),
} };
// 12.12 ~22:15, George: „trecem pe operațiunea vânzări pe website… să generăm o groază de vânzări pe website… direct cu plata
// upfront… bugetul nu e neapărat atât de strict… cel mai important este să aducă vânzări”. Wave 1, only what the site already
// sells: HIFU gușă (190 lei, online 171) and the Card de Sărbători (until 24.12). Purchase on the pixel (the payment goes back
// to Meta from the server), published directly (his word, 10.12); one campaign, one ad. The videos that brought bookings on
// 11.12, with the site's ending (F2) and the real online price on the last card. Warm: aud-warm-2026-11-30 (a form opened in
// 90 days, the Page and Instagram in 365, the site in 60).
const SO_PX = { pixelId: '2276074362800484', goal: 'purchase', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], urlTags: 'c360_ad={{ad.id}}' };
const soCamp = (name, city, km, budget, utm, ad, extra) => Object.assign({ name, adsetName: name, utm, city, radiusKm: km, budget, ads: [ad] }, extra || {});
const soGusa = (up, city, rating, lead) => up + '! 📍 ' + lead + '\n\n✅ O ședință de 30 de minute, stai întinsă\n✅ Fără ace și fără operație\n' +
  '✅ Te întorci la treabă în aceeași zi\n⭐ ' + rating + ' pe Google\n\n190 lei în loc de 290, iar dacă plătești online, încă -10%: 171 lei.\n\n' +
  '👉 Apasă pe „Rezervă”, alege-ți ziua și ora la clinica din ' + city + ' și plătește cu cardul. Primești confirmarea pe WhatsApp.\n\n' +
  'Rezultatele diferă de la o persoană la alta.';
const SO_GH = ['BĂRBIA DUBLĂ: 171 LEI ONLINE 👉', 'FĂRĂ ACE, FĂRĂ OPERAȚIE ✅', 'ÎȚI ALEGI ZIUA ȘI ORA PE SITE 👉'];
const SO_GD = '190 lei, online 171 lei';
const SO_TM = 'tratament-hifu?zona=gusa&oras=timisoara', SO_AR = 'tratament-hifu?zona=gusa&oras=arad';
const L_S27 = 'Te deranjează bărbia dublă? Asta e aceeași clientă: aici e înainte și aici e după. Rezultat real, de la noi din clinică.';
const L_S05 = 'Asta e aceeași clientă, înainte și după, pentru bărbia dublă. Rezultat real, de la noi din clinică.';
const L_S10 = 'Te deranjează bărbia dublă? Uite rezultatul real al unei cliente de-a noastre, înainte și după.';
const L_S11 = 'Bărbia dublă se poate rezolva fără ace și fără operație. Uite rezultatul real al unei cliente de-a noastre.';
const SITE_OP_GUSA_1212 = { id: 'site-op-gusa-2026-12-12', why: 'George 12.12: vânzări pe site, valul 1: bărbia dublă 190 (online 171), video-urile care au adus programări, cu finalul pentru site', site: Object.assign({ cta: 'BOOK_NOW' }, SO_PX, {
  campaigns: [
    soCamp('C360 · TM · gușă · site · Timișoara + aceeași clientă · 13.12', 'Timișoara', 20, 60, 'c360-tm-gusa-site-1312',
      vslAd('C360 · TM · gușă · site · Timișoara + aceeași clientă · 13.12', 'vsite-s27-gusa-tm', SO_TM, 's27-site', soGusa('TIMIȘOARA', 'Timișoara', '4,9', L_S27), SO_GH, SO_GD)),
    soCamp('C360 · TM · gușă · site · aceeași clientă · 13.12', 'Timișoara', 20, 50, 'c360-tm-gusa-site-1312',
      vslAd('C360 · TM · gușă · site · aceeași clientă · 13.12', 'vsite-s05-gusa-tm', SO_TM, 's05-site', soGusa('TIMIȘOARA', 'Timișoara', '4,9', L_S05), SO_GH, SO_GD)),
    soCamp('C360 · AR · gușă · site · Dacă ești din Arad · 13.12', 'Arad', 15, 50, 'c360-ar-gusa-site-1312',
      vslAd('C360 · AR · gușă · site · Dacă ești din Arad · 13.12', 'vsite-s10-gusa-ar', SO_AR, 's10-site', soGusa('ARAD', 'Arad', '5,0', L_S10), SO_GH, SO_GD)),
    soCamp('C360 · TM · gușă · site · cald · 13.12', 'Timișoara', 20, 40, 'c360-tm-gusa-cald-1312',
      vslAd('C360 · TM · gușă · site · cald · 13.12', 'vsite-s27-gusa-tm', SO_TM, 's27-cald', soGusa('TIMIȘOARA', 'Timișoara', '4,9', L_S27), SO_GH, SO_GD), { audJob: 'aud-warm-2026-11-30' }),
    soCamp('C360 · AR · gușă · site · cald · 13.12', 'Arad', 15, 30, 'c360-ar-gusa-cald-1312',
      vslAd('C360 · AR · gușă · site · cald · 13.12', 'vsite-s11-gusa-ar', SO_AR, 's11-cald', soGusa('ARAD', 'Arad', '5,0', L_S11), SO_GH, SO_GD), { audJob: 'aud-warm-2026-11-30' }),
    soCamp('C360 · TM · gușă · site · tableta · 13.12', 'Timișoara', 20, 40, 'c360-tm-gusa-site-1312',
      vslAd('C360 · TM · gușă · site · tableta · 13.12', 'vid1012-site-tableta-gusa-tm', SO_TM, 'tableta-site-1312', soGusa('TIMIȘOARA', 'Timișoara', '4,9', 'Cum să ai așa rezultat după o singură ședință? În video, pe tabletă: aceeași clientă, înainte și la o lună după, la noi în clinică.'), SO_GH, SO_GD)),
  ] }) };
// the card: what she pays first, then what she gets (George 21.11); its own page; the clinic's own rating on the picture
const soCard = (up, rating, pay, get) => up + '! 🎁 Un cadou de Crăciun pe care chiar îl folosește.\n\nPlătești ' + pay + ' lei. Primești ' + get +
  ' lei în tratamente la Centrul360.\n\n✅ Pentru orice tratament din clinică\n✅ Pentru tine sau cadou, cu numele ei pe card\n✅ Valabil până pe 30.06.2027\n' +
  '🎁 La plata online: o ședință de BioLifting cadou și acces în Clubul 360\n⭐ ' + rating + ' pe Google\n\n⏰ Se vinde doar până pe 24 decembrie.\n\n' +
  '👉 Apasă pe „Cumpără acum”, alege cardul și plătește online. Cardul vine pe WhatsApp.';
const cardAd = (name, img, utmContent, up, rating, pay, get) => ({ name, image: img, path: 'card-sarbatori', utmContent, text: soCard(up, rating, pay, get),
  headlines: ['PLĂTEȘTI ' + pay + ' LEI. PRIMEȘTI ' + get + ' LEI 🎁', 'CADOUL DE CRĂCIUN, PÂNĂ PE 24.12 ⏰', 'PENTRU ORICE TRATAMENT DIN CLINICĂ 👉'],
  description: 'Plătești ' + pay + ' lei, primești ' + get + ' lei' });
const SITE_OP_CARD_1212 = { id: 'site-op-card-2026-12-12', why: 'George 12.12: vânzări pe site, valul 1: Cardul de Sărbători (până pe 24.12), cadou de Crăciun', site: Object.assign({ cta: 'SHOP_NOW' }, SO_PX, {
  ages: [25, 64],
  campaigns: [
    soCamp('C360 · TM · Cardul de Sărbători 990 · 13.12', 'Timișoara', 20, 40, 'c360-tm-card-1312', cardAd('C360 · TM · Cardul de Sărbători 990 · 13.12', 'card-990-tm-1212.jpg', 'card-990', 'TIMIȘOARA', '4,9', '990', '2.500')),
    soCamp('C360 · TM · Cardul de Sărbători 490 · 13.12', 'Timișoara', 20, 20, 'c360-tm-card-1312', cardAd('C360 · TM · Cardul de Sărbători 490 · 13.12', 'card-490-tm-1212.jpg', 'card-490', 'TIMIȘOARA', '4,9', '490', '1.000')),
    soCamp('C360 · AR · Cardul de Sărbători 990 · 13.12', 'Arad', 15, 30, 'c360-ar-card-1312', cardAd('C360 · AR · Cardul de Sărbători 990 · 13.12', 'card-990-ar-1212.jpg', 'card-990', 'ARAD', '5,0', '990', '2.500')),
  ] }) };
// 12.12 ~23:30, George: „prelungește reducerile până marți” (the site's -50% until Tuesday 15.12 23:59): the belly on the site too,
// HIFU abdomen inferior 397 lei in place of 620 (online 357), its price only while the reductions last, so it stops with them
// (a job with notBefore and its ids, once they exist). 13.12 ~00:30, George: „cardul… nu o să-l postăm, ne bazăm strict pe
// UGC… configurează acum și hai să explodăm”: both jobs in JOBS, the card stays off.
const soBurtica = (up, city, rating) => up + '! 📍 Ai burtică și nu vrei sală sau diete stricte? Uite rezultatul real al unei cliente de-a noastre, înainte și după.\n\n' +
  '✅ Ultrasunete pe abdomen: stai întinsă, apoi îți vezi de treabă\n✅ Fără ace și fără operație\n✅ Se vede de la prima ședință, cel mai bine după 4-6 săptămâni\n' +
  '⭐ ' + rating + ' pe Google\n\n397 lei în loc de 620, iar dacă plătești online, încă -10%: 357 lei. Reducerile țin până marți 15.12 inclusiv.\n\n' +
  '👉 Apasă pe „Rezervă”, alege-ți ziua și ora la clinica din ' + city + ' și plătește cu cardul. Primești confirmarea pe WhatsApp.\n\nRezultatele diferă de la o persoană la alta.';
const SO_BH = ['BURTICĂ: 357 LEI ONLINE 👉', 'FĂRĂ SALĂ, FĂRĂ DIETE STRICTE ✅', 'REDUCEREA ȚINE PÂNĂ MARȚI ⏰'];
const SITE_OP_BURTICA_1212 = { id: 'site-op-burtica-2026-12-12', why: 'George 12.12: vânzări pe site, burtica 397 (online 357) cât țin reducerile, până marți', site: Object.assign({ cta: 'BOOK_NOW' }, SO_PX, {
  campaigns: [
    soCamp('C360 · TM · burtică · site · 13.12', 'Timișoara', 20, 50, 'c360-tm-burtica-site-1312',
      vslAd('C360 · TM · burtică · site · 13.12', 'vsite-b22-burtica-tm', 'tratament-hifu-corp?zona=abdomen-inferior&oras=timisoara', 'b22-site', soBurtica('TIMIȘOARA', 'Timișoara', '4,9'), SO_BH, '397 lei, online 357 lei')),
    soCamp('C360 · AR · burtică · site · 13.12', 'Arad', 15, 40, 'c360-ar-burtica-site-1312',
      vslAd('C360 · AR · burtică · site · 13.12', 'vsite-b24-burtica-ar', 'tratament-hifu-corp?zona=abdomen-inferior&oras=arad', 'b24-site', soBurtica('ARAD', 'Arad', '5,0'), SO_BH, '397 lei, online 357 lei')),
    soCamp('C360 · TM · burtică · site · tableta · 13.12', 'Timișoara', 20, 40, 'c360-tm-burtica-site-1312',
      vslAd('C360 · TM · burtică · site · tableta · 13.12', 'vsite-b20-burtica-tm', 'tratament-hifu-corp?zona=abdomen-inferior&oras=timisoara', 'b20-site', soBurtica('TIMIȘOARA', 'Timișoara', '4,9'), SO_BH, '397 lei, online 357 lei')),
  ] }) };
// 12.12 ~22:55, George (after the card ads went out at 22:49): „înainte să publici, fă-mi raportul cu deciziile tale”: the three
// card campaigns stop until he has read the report and said yes; the gușă job stays out of JOBS until then (its videos are in)
const SITE_OP_HOLD_1212 = { id: 'site-op-hold-2026-12-12', why: 'George 12.12: întâi raportul, apoi publicarea; cardul oprit până la „da”', site: {
  cta: 'SHOP_NOW', ages: [25, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [],
  pauseAfter: [['120252449572170103', 'C360 · TM · Cardul de Sărbători 990 · 13.12'], ['120252449574200103', 'C360 · TM · Cardul de Sărbători 490 · 13.12'],
    ['120252449576350103', 'C360 · AR · Cardul de Sărbători 990 · 13.12']].map(([campaignId, name]) => ({ campaignId, name, why: 'întâi raportul pentru George' })),
} };
// the belly's 397 lasts only as long as the site's reductions (Tuesday 15.12 23:59, shop.js BF): its three site campaigns stop
// an hour before (actions run on the hourly clock; 21:17Z is the first run after 21:00Z, 23:17 in Romania)
const SO_BURTICA_STOP = { id: 'site-op-burtica-stop-2026-12-15', act: 'act_4502494523405059', notBefore: '2026-12-15T21:00:00Z', why: 'burtica 397 ține doar cât reducerea de pe site (până marți 15.12)', actions: [
  ['120252450620460103', 'C360 · TM · burtică · site · 13.12'], ['120252450622190103', 'C360 · AR · burtică · site · 13.12'],
  ['120252450623130103', 'C360 · TM · burtică · site · tableta · 13.12'],
].map(([campaignId, name]) => ({ campaignId, name, status: 'PAUSED', why: 'reducerea de pe site s-a terminat' })) };
// 13.12 ~13:00, George: „avem nevoie și de leaduri pe mâine… nu te mai lua după ce a fost în trecut… te iei strict după ce crezi
// tu că are cel mai mare potențial”. Monday 14.12 from 06:00 (reception works; leads at night would wait): the lead ads of this
// week that brought appointments at the lowest cost (not the recycled ones of October-November), each with a real budget instead of
// many small ones (11.12: 17 ads split the money), plus the Polaroid format, the cheapest leads of the week, for the double chin.
// 9.12-11.12 (spend / leads / appointments): TM burtică polaroid 61/4/3, TM gușă specialista 10.12 49/3/2 (one client already),
// AR gât polaroid 42/3/1, TM față sărbători specialista 50/2/1, AR gușă vorbesc direct 25/1/1.
const LEADS_LUNI_ON_1412 = { id: 'leads-luni-on-2026-12-14', act: 'act_4502494523405059', notBefore: '2026-12-14T04:00:00Z', why: 'George 13.12: leaduri pentru luni, doar reclamele săptămânii cu programări la cel mai mic cost', actions: [
  { campaignId: '120252390389960103', name: 'C360 · TM · burtică · polaroid · 9.12', daily: 60, why: '15 lei/lead, 3 din 4 programate' },
  { campaignId: '120252399747090103', name: 'C360 · TM · gușă · specialista · video 10.12', daily: 50, why: '16 lei/lead, 2 programări, o clientă' },
  { campaignId: '120252417536420103', name: 'C360 · TM · față sărbători · specialista · 11.12', daily: 40, why: 'oferta de sărbători, până pe 23.12' },
  { campaignId: '120252390396630103', name: 'C360 · AR · gât · polaroid · 9.12', daily: 50, why: '14 lei/lead' },
  { campaignId: '120252428407070103', name: 'C360 · AR · gușă · specialista · vorbesc direct · 11.12', daily: 40, why: '25 lei/lead, programat' },
  { campaignId: '120252390389960103', name: 'C360 · TM · burtică · polaroid · 9.12', status: 'ACTIVE', why: 'leaduri pentru luni' },
  { campaignId: '120252399747090103', name: 'C360 · TM · gușă · specialista · video 10.12', status: 'ACTIVE', why: 'leaduri pentru luni' },
  { campaignId: '120252417536420103', name: 'C360 · TM · față sărbători · specialista · 11.12', status: 'ACTIVE', why: 'leaduri pentru luni' },
  { campaignId: '120252390396630103', name: 'C360 · AR · gât · polaroid · 9.12', status: 'ACTIVE', why: 'leaduri pentru luni' },
  { campaignId: '120252428407070103', name: 'C360 · AR · gușă · specialista · vorbesc direct · 11.12', status: 'ACTIVE', why: 'leaduri pentru luni' },
] };
// the Polaroid for the double chin (creative-machine output/2026-12-13_luni, P1): case 02 (HIFU gușă TM, one session) whole
const LEADS_LUNI_NEW_1412 = { id: 'leads-luni-polaroid-2026-12-14', notBefore: '2026-12-14T04:00:00Z', why: 'George 13.12: leaduri pentru luni: Polaroid nou pentru bărbia dublă (cazul 02), TM, 40 lei/zi', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    Object.assign(sarbCamp('C360 · TM · gușă · polaroid · 14.12', 'Timișoara', FORM_SG_TM.id, 'nou1412-P1.jpg',
      'TIMIȘOARA! 📍 Căutăm 10 doamne care vor să scape de bărbia dublă, fără ace și fără operație.\n\n✅ O singură ședință de 30 de minute\n✅ Te întorci la treabă în aceeași zi\n✅ Poza e reală: aceeași clientă, înainte și după o singură ședință, la noi în clinică\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + N_END,
      ['CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'O SINGURĂ ȘEDINȚĂ, FĂRĂ ACE 👉'], '190 lei în loc de 290'), { budget: 40 }),
  ] } };
// 13.12 ~13:25, George: „da, oprește-le” (the site campaigns without a step towards payment; Meta can't see the site until the
// cookie bar is fixed). The two whose visitors reached the payment stay: TM cald and TM burtică tableta. Urgent: the 5-minute clock
const SITE_OP_CUT_1312 = { id: 'site-op-cut-2026-12-13', why: 'George 13.12: oprite campaniile de site fără niciun pas spre plată', site: {
  cta: 'BOOK_NOW', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [],
  pauseAfter: [['120252450614920103', 'C360 · TM · gușă · site · Timișoara + aceeași clientă · 13.12'], ['120252450615740103', 'C360 · TM · gușă · site · aceeași clientă · 13.12'],
    ['120252450616790103', 'C360 · AR · gușă · site · Dacă ești din Arad · 13.12'], ['120252450618270103', 'C360 · AR · gușă · site · cald · 13.12'],
    ['120252450619380103', 'C360 · TM · gușă · site · tableta · 13.12'], ['120252450620460103', 'C360 · TM · burtică · site · 13.12'],
    ['120252450622190103', 'C360 · AR · burtică · site · 13.12']].map(([campaignId, name]) => ({ campaignId, name, why: 'nimeni n-a ajuns la plată; Meta nu vede site-ul până la noua bară de cookie-uri' })),
} };
// 13.12 13:41: the first site sale of the operation, 342 lei (gușă + contur, paid online), from AR gușă site cald, 12 lei spent; it had
// been paused 12 minutes before with the ones without a step to payment. Back on at once, +40% (George 13.12: the ones that sell
// grow without asking; a sale under 50 lei: +40% a day)
const SITE_AR_CALD_ON_1312 = { id: 'site-ar-cald-on-2026-12-13', act: 'act_4502494523405059', why: 'AR gușă site cald: o plată de 342 lei la 12 lei cheltuiți, repornită și +40%', actions: [
  { campaignId: '120252450618270103', name: 'C360 · AR · gușă · site · cald · 13.12', daily: 42, why: 'o plată la 12 lei cheltuiți (+40%)' },
  { campaignId: '120252450618270103', name: 'C360 · AR · gușă · site · cald · 13.12', status: 'ACTIVE', why: 'a vândut: 342 lei' },
] };
// 13.12 ~14:30, George: „obiectivul… leaduri sub un cost per lead de 10 lei… 7 lei ar fi ideal… fă-ți un portofoliu… dacă doar
// luăm niște reclame din trecut care au făcut 16 lei, n-avem nicio șansă… analizează, fă-ți un calcul”. The cost of a lead is
// CPM / (1000 × CTR × the share who finish the form). Leads at 7-9 lei (Sept-Nov): CPM 16-23, CTR 1.0-1.5%, 19-25% finished the
// form. 9-11.12: CPM 15-39, CTR 0.6-1.5%, only 6-17% finished it: the forms of 7.12 ask phone, name, EMAIL and three questions,
// two of them the same („Când ai vrea să vii?” and „Și tu când ai vrea să începi?”), while their intro says two. So: a short form
// (name and phone filled in by Facebook, one question, no e-mail, „More volume”), the Polaroids also in Stories (9:16, cheaper to
// show), wider circles (TM 20 km, AR 15 km: women who haven't seen our ads), fewer ads with more money each. Replaces the two
// Monday jobs of 13.12 noon (they had not run). 13.12 ~17:55, George: „ce e pe leaduri vreau să pornească azi la ora 10 seara” (22:00 RO = 20:00Z);
// ~18:25: „leadurile să rupă mâine… la 9 dimineața să avem stacked de leaduri”: 400 lei/zi instead of 340 from the start.
const Q_LEAN = [{ type: 'PHONE' }, { type: 'FULL_NAME' },
  { type: 'CUSTOM', key: 'q_cand_vii', label: 'Când ai vrea să vii?', options: choicesO('q_cand_vii', ['Săptămâna aceasta', 'Săptămâna viitoare', 'Înainte de Crăciun', 'Doar mă informez deocamdată']) }];
const leanForm = (id, city, from, name, offerId, headline, utm, intro) => withIntro(sarbForm(id, 'Formular scurt (nume, telefon, o întrebare), ' + city, from, name, city, offerId, Q_LEAN, headline, utm), intro);
const FORM_L_G_TM = leanForm('form-scurt-gusa-tm-2026-12-13', 'Timișoara', '1649159630586598', 'Bărbie dublă · Timișoara · formular scurt 13.12', 'seed-hifu-gusa-1sedinta', 'Bărbie dublă: 190 lei în loc de 290', 'scurt-gusa-tm',
  { title: 'Bărbia dublă, o ședință · 190 lei', text: '190 lei în loc de 290, la clinica noastră din Timișoara. Lasă-ne numărul și te sunăm noi să-ți alegem ora.' });
const FORM_L_G_AR = leanForm('form-scurt-gusa-ar-2026-12-13', 'Arad', '2726705401061098', 'Bărbie dublă · Arad · formular scurt 13.12', 'seed-hifu-gusa-1sedinta', 'Bărbie dublă: 190 lei în loc de 290', 'scurt-gusa-ar',
  { title: 'Bărbia dublă, o ședință · 190 lei', text: '190 lei în loc de 290, la clinica noastră din Arad. Lasă-ne numărul și te sunăm noi să-ți alegem ora.' });
const FORM_L_B_TM = leanForm('form-scurt-burtica-tm-2026-12-13', 'Timișoara', '1649159630586598', 'Burtică · Timișoara · formular scurt 13.12', 'hifu-abdomen-tm', 'Burtică mai plată: 397 lei în loc de 620', 'scurt-burtica-tm',
  { title: 'Burtică mai plată, fără sală · 397 lei', text: '397 lei în loc de 620, la clinica noastră din Timișoara. Lasă-ne numărul și te sunăm noi să-ți alegem ora.' });
const FORM_L_GAT_AR = leanForm('form-scurt-gat-ar-2026-12-13', 'Arad', '2726705401061098', 'Gât · Arad · formular scurt 13.12', 'hifu-gat-arad', 'Gât mai neted: 249 lei în loc de 350', 'scurt-gat-ar',
  { title: 'Gât mai neted, fără ace · 249 lei', text: '249 lei în loc de 350, la clinica noastră din Arad. Lasă-ne numărul și te sunăm noi să-ți alegem ora.' });
const FORM_L_S_TM = leanForm('form-scurt-sarb-tm-2026-12-13', 'Timișoara', '1649159630586598', 'Fața de sărbători · Timișoara · formular scurt 13.12', 'fata-de-sarbatori', 'Fața de sărbători: plătești 299 lei, primești 740 lei', 'scurt-sarb-tm',
  { title: 'Fața de sărbători · 299 lei', text: 'Plătești 299 lei și primești 740 lei în tratamente, până pe 23.12, la clinica noastră din Timișoara. Lasă-ne numărul și te sunăm noi.' });
// the ads: the texts and headlines that brought appointments this week, kept word for word; a new name, the short form, Stories
const reuse = (job, i, name, extra) => Object.assign({}, job.site.campaigns[i].ads[0], { name }, extra || {});
const lCamp = (name, city, km, budget, form, ad) => ({ name, adsetName: name, city, radiusKm: km, budget, formJob: form, ads: [ad] });
const P_TEXT = (up, n) => up + '! 📍 Căutăm ' + n + ' doamne care vor să scape de bărbia dublă, fără ace și fără operație.\n\n✅ O singură ședință de 30 de minute\n✅ Te întorci la treabă în aceeași zi\n✅ Poza e reală: aceeași clientă, înainte și după o singură ședință, la noi în clinică\n\n190 lei în loc de 290, doar pentru primele ' + n + ' programări.' + N_END;
const P3_TEXT = 'TIMIȘOARA! 📍 Până la sărbători poți scăpa de bărbia dublă, fără ace și fără operație.\n\n✅ O singură ședință de 30 de minute\n✅ Te întorci la treabă în aceeași zi\n✅ Poza e reală: aceeași clientă, înainte și după o singură ședință, la noi în clinică\n\n190 lei în loc de 290, doar pentru primele 10 programări.' + N_END;
const LEADS_PORTO_IMG_1412 = { id: 'leads-porto-img-2026-12-14', notBefore: '2026-12-13T20:00:00Z', why: 'George 13.12: portofoliul pentru leaduri sub 10 lei: Polaroid în feed și Story, formular scurt, cercuri mai largi', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed', 'fb_story', 'ig_story'],
  campaigns: [
    lCamp('C360 · TM · gușă · polaroid · formular scurt · 14.12', 'Timișoara', 20, 70, FORM_L_G_TM.id,
      { name: 'C360 · TM · gușă · polaroid · formular scurt · 14.12', image: 'nou1412-P1.jpg', story: 'nou1412-P1-story.jpg', text: P_TEXT('TIMIȘOARA', 10),
        headlines: ['CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'O SINGURĂ ȘEDINȚĂ, FĂRĂ ACE 👉'], description: '190 lei în loc de 290' }),
    lCamp('C360 · TM · gușă · polaroid · până la sărbători · 14.12', 'Timișoara', 20, 50, FORM_L_G_TM.id,
      { name: 'C360 · TM · gușă · polaroid · până la sărbători · 14.12', image: 'nou1412-P3.jpg', story: 'nou1412-P3-story.jpg', text: P3_TEXT,
        headlines: ['PÂNĂ LA SĂRBĂTORI: SCAPĂ DE BĂRBIA DUBLĂ 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉'], description: '190 lei în loc de 290' }),
    lCamp('C360 · TM · burtică · polaroid · formular scurt · 14.12', 'Timișoara', 20, 70, FORM_L_B_TM.id,
      reuse(LEADS_NOU_0912, 2, 'C360 · TM · burtică · polaroid · formular scurt · 14.12', { story: 'nou0912-N3-story.jpg' })),
    lCamp('C360 · AR · gușă · polaroid · formular scurt · 14.12', 'Arad', 15, 50, FORM_L_G_AR.id,
      { name: 'C360 · AR · gușă · polaroid · formular scurt · 14.12', image: 'nou1412-P2.jpg', story: 'nou1412-P2-story.jpg', text: P_TEXT('ARAD', 8),
        headlines: ['CĂUTĂM 8 DOAMNE DIN ARAD 👉', 'BĂRBIA DUBLĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'O SINGURĂ ȘEDINȚĂ, FĂRĂ ACE 👉'], description: '190 lei în loc de 290' }),
    lCamp('C360 · AR · gât · polaroid · formular scurt · 14.12', 'Arad', 15, 50, FORM_L_GAT_AR.id,
      reuse(LEADS_NOU_0912, 6, 'C360 · AR · gât · polaroid · formular scurt · 14.12', { story: 'nou0912-N7-story.jpg' })),
  ] } };
const LEADS_PORTO_VID_1412 = { id: 'leads-porto-vid-2026-12-14', notBefore: '2026-12-13T20:00:00Z', why: 'George 13.12: portofoliul pentru leaduri sub 10 lei: video-urile cu programări, formular scurt, cerc mai larg', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    lCamp('C360 · TM · gușă · specialista · formular scurt · 14.12', 'Timișoara', 20, 55, FORM_L_G_TM.id,
      reuse(LEADS_VID_1012, 1, 'C360 · TM · gușă · specialista · formular scurt · 14.12')),
    Object.assign(lCamp('C360 · TM · față sărbători · specialista · formular scurt · 14.12', 'Timișoara', 20, 55, FORM_L_S_TM.id,
      reuse(TOP10_1112, 6, 'C360 · TM · față sărbători · specialista · formular scurt · 14.12', {
        text: TOP10_1112.site.campaigns[6].ads[0].text.replace('⏰ Până pe 23.12, doar câteva locuri.', '⏰ Doar 10 locuri, până pe 23.12.') })),
      { endTime: '2026-12-23T23:59:00+02:00' }),
  ] } };
// 13.12 ~19:10, George: „focusează-te pe locuri limitate decât pe urgența timpului… gen alea cu căutăm x doamne, dar aia să fie
// scarcity-ul”, then „puține locuri și puțin timp până se termină”: the holiday face says „Doar 10 locuri, până pe 23.12” (its
// headlines keep „Căutăm 10 doamne” and „până pe 23.12”), and ends on its own with its offer (Meta end_time, 23.12 23:59).
// 13.12 ~14:30, George: „acum putem să scalăm puțin… 40 de lei per campanie e puțin… să găsim multe lucruri asemănătoare”. The
// sale came from those who already know us: the same with our own clients (the clients list, 1.500-1.700 people) and the belly for
// those who know us; TM cald a little more. Now (the site's reductions end Tuesday 23:59).
const SITE_SCALE_1312 = { id: 'site-scale-2026-12-13', act: 'act_4502494523405059', why: 'George 13.12: scalăm puțin site-ul', actions: [
  { campaignId: '120252450617310103', name: 'C360 · TM · gușă · site · cald · 13.12', daily: 55, why: '3 coșuri, o clientă ajunsă la plată' },
] };
const CLIENTE = ['120252271567880103'];
const SITE_CLIENTE_1312 = { id: 'site-cliente-2026-12-13', why: 'George 13.12: mai multe ca cea care a vândut: clientele noastre (TM, AR) și burtica pentru cine ne știe', site: Object.assign({ cta: 'BOOK_NOW' }, SO_PX, {
  campaigns: [
    soCamp('C360 · TM · gușă · site · clientele · 13.12', 'Timișoara', 20, 40, 'c360-tm-gusa-cliente-1312',
      Object.assign({}, SITE_OP_GUSA_1212.site.campaigns[3].ads[0], { name: 'C360 · TM · gușă · site · clientele · 13.12', utmContent: 's27-cliente' }), { audIds: CLIENTE }),
    soCamp('C360 · AR · gușă · site · clientele · 13.12', 'Arad', 15, 30, 'c360-ar-gusa-cliente-1312',
      Object.assign({}, SITE_OP_GUSA_1212.site.campaigns[4].ads[0], { name: 'C360 · AR · gușă · site · clientele · 13.12', utmContent: 's11-cliente' }), { audIds: CLIENTE }),
    soCamp('C360 · TM · burtică · site · cald · 13.12', 'Timișoara', 20, 40, 'c360-tm-burtica-cald-1312',
      Object.assign({}, SITE_OP_BURTICA_1212.site.campaigns[2].ads[0], { name: 'C360 · TM · burtică · site · cald · 13.12', utmContent: 'b20-cald' }), { audJob: 'aud-warm-2026-11-30' }),
  ] }) };
// 13.12 ~17:00, George: „am nevoie de vânzări pe bandă rulantă”: AR gușă site cald, the one that sold (342 lei at 19 lei spent),
// a second step today (+40% at 13:49 already), while the site's reductions last (Tuesday 23:59)
const SITE_AR_CALD_UP2_1312 = { id: 'site-ar-cald-up2-2026-12-13', act: 'act_4502494523405059', why: 'AR gușă site cald a vândut: 42 → 60 lei/zi cât ține reducerea', actions: [
  { campaignId: '120252450618270103', name: 'C360 · AR · gușă · site · cald · 13.12', daily: 60, why: 'o plată de 342 lei la 19 lei cheltuiți' },
] };
// 13.12 ~19:10, George: „focusează-te pe locuri limitate decât pe urgența timpului… gen alea cu căutăm x doamne, dar aia să fie
// scarcity-ul”. The site's reductions run until Wednesday 23.12 (shop.js BF, George 13.12: „da, mută pe 23.12”), so the belly's two
// running site ads, whose text said „până marți 15.12”, are made again with „Căutăm 10 doamne din Timișoara” and „Doar 10 locuri, până
// pe 23.12” (then: „puține locuri și puțin timp până se termină”). The new ones end on their own with the reductions (Meta end_time, 23.12 23:59); the old ones go off once the new ones are on Meta.
const soBurticaLoc = (up, city, rating, n) => up + '! 📍 Căutăm ' + n + ' doamne din ' + city + ' care vor să scape de burtică, fără sală și fără diete stricte. ' +
  'Uite rezultatul real al unei cliente de-a noastre, înainte și după.\n\n' +
  '✅ Ultrasunete pe abdomen: stai întinsă, apoi îți vezi de treabă\n✅ Fără ace și fără operație\n✅ Se vede de la prima ședință, cel mai bine după 4-6 săptămâni\n' +
  '⭐ ' + rating + ' pe Google\n\n397 lei în loc de 620, iar dacă plătești online, încă -10%: 357 lei.\n⏰ Doar ' + n + ' locuri, până pe 23.12.\n\n' +
  '👉 Apasă pe „Rezervă”, alege-ți ziua și ora la clinica din ' + city + ' și plătește cu cardul. Primești confirmarea pe WhatsApp.\n\nRezultatele diferă de la o persoană la alta.';
const SO_BHL = ['CĂUTĂM 10 DOAMNE DIN TIMIȘOARA 👉', 'BURTICĂ: 357 LEI ONLINE, PÂNĂ PE 23.12 ⏰', 'FĂRĂ SALĂ, FĂRĂ DIETE STRICTE ✅'];
const SO_B_TM = 'tratament-hifu-corp?zona=abdomen-inferior&oras=timisoara';
const SITE_BURTICA_LOC_1312 = { id: 'site-burtica-locuri-2026-12-13', why: 'George 13.12: puține locuri și puțin timp („Căutăm 10 doamne”, „Doar 10 locuri, până pe 23.12”): burtica pe site, refăcută', site: Object.assign({ cta: 'BOOK_NOW', endTime: '2026-12-23T23:59:00+02:00' }, SO_PX, {
  campaigns: [
    soCamp('C360 · TM · burtică · site · tableta · căutăm 10 · 13.12', 'Timișoara', 20, 40, 'c360-tm-burtica-site-1312',
      vslAd('C360 · TM · burtică · site · tableta · căutăm 10 · 13.12', 'vsite-b20-burtica-tm', SO_B_TM, 'b20-locuri', soBurticaLoc('TIMIȘOARA', 'Timișoara', '4,9', 10), SO_BHL, '397 lei, online 357 lei')),
    soCamp('C360 · TM · burtică · site · cald · căutăm 10 · 13.12', 'Timișoara', 20, 40, 'c360-tm-burtica-cald-1312',
      vslAd('C360 · TM · burtică · site · cald · căutăm 10 · 13.12', 'vsite-b20-burtica-tm', SO_B_TM, 'b20-cald-locuri', soBurticaLoc('TIMIȘOARA', 'Timișoara', '4,9', 10), SO_BHL, '397 lei, online 357 lei'), { audJob: 'aud-warm-2026-11-30' }),
  ],
  pauseAfter: [['120252450623130103', 'C360 · TM · burtică · site · tableta · 13.12'], ['120252460586210103', 'C360 · TM · burtică · site · cald · 13.12']]
    .map(([campaignId, name]) => ({ campaignId, name, why: 'textul spunea „până marți”; refăcută cu „Căutăm 10 doamne”, până pe 23.12' })),
}) };
// 14.12 ~10:05, George: „e ora 9:51 și încă nu avem niciun lead… orice leaduri”. Meta's own count matches ours: the 7 new ones
// (short form, feed + Stories) were opened often and almost never finished, while the 9-11.12 ones (the 7.12 forms, feed only)
// were finished several times more often. Restart those (their learning kept) with more money; stop the new ones that copy them
// or show nothing; keep the two new ones that show life (TM gușă polaroid, AR gât polaroid).
const LEADS_RESTART_1412 = { id: 'meta-leads-restart-2026-12-14', act: 'act_4502494523405059', why: 'George 14.12: leaduri azi, pe ce a adus leaduri săptămâna trecută', actions: [
  { campaignId: '120252390389960103', name: 'C360 · TM · burtică · polaroid · 9.12', daily: 70, why: 'a adus leaduri săptămâna trecută, cu formularul care se termină' },
  { campaignId: '120252390389960103', name: 'C360 · TM · burtică · polaroid · 9.12', status: 'ACTIVE', why: 'repornită (învățarea păstrată)' },
  { campaignId: '120252399747090103', name: 'C360 · TM · gușă · specialista · video 10.12', daily: 70, why: 'a adus leaduri săptămâna trecută, cu formularul care se termină' },
  { campaignId: '120252399747090103', name: 'C360 · TM · gușă · specialista · video 10.12', status: 'ACTIVE', why: 'repornită (învățarea păstrată)' },
  { campaignId: '120252428430370103', name: 'C360 · TM · față sărbători · aceeași clientă · 11.12', daily: 60, why: 'a adus leaduri săptămâna trecută, cu formularul care se termină' },
  { campaignId: '120252428430370103', name: 'C360 · TM · față sărbători · aceeași clientă · 11.12', status: 'ACTIVE', why: 'repornită (învățarea păstrată)' },
  { campaignId: '120252417528630103', name: 'C360 · TM · gușă · specialista · aceeași clientă · 11.12', daily: 60, why: 'a adus leaduri săptămâna trecută, cu formularul care se termină' },
  { campaignId: '120252417528630103', name: 'C360 · TM · gușă · specialista · aceeași clientă · 11.12', status: 'ACTIVE', why: 'repornită (învățarea păstrată)' },
  { campaignId: '120252428407070103', name: 'C360 · AR · gușă · specialista · vorbesc direct · 11.12', daily: 60, why: 'a adus leaduri săptămâna trecută, cu formularul care se termină' },
  { campaignId: '120252428407070103', name: 'C360 · AR · gușă · specialista · vorbesc direct · 11.12', status: 'ACTIVE', why: 'repornită (învățarea păstrată)' },
  { campaignId: '120252464611470103', name: 'C360 · TM · gușă · polaroid · până la sărbători · 14.12', status: 'PAUSED', why: 'formularul deschis, dar aproape nimeni nu-l termină; banii merg pe cele dovedite' },
  { campaignId: '120252464612550103', name: 'C360 · TM · burtică · polaroid · formular scurt · 14.12', status: 'PAUSED', why: 'formularul deschis, dar aproape nimeni nu-l termină; banii merg pe cele dovedite' },
  { campaignId: '120252464613590103', name: 'C360 · AR · gușă · polaroid · formular scurt · 14.12', status: 'PAUSED', why: 'formularul deschis, dar aproape nimeni nu-l termină; banii merg pe cele dovedite' },
  { campaignId: '120252464625490103', name: 'C360 · TM · gușă · specialista · formular scurt · 14.12', status: 'PAUSED', why: 'formularul deschis, dar aproape nimeni nu-l termină; banii merg pe cele dovedite' },
  { campaignId: '120252464635550103', name: 'C360 · TM · față sărbători · specialista · formular scurt · 14.12', status: 'PAUSED', why: 'formularul deschis, dar aproape nimeni nu-l termină; banii merg pe cele dovedite' },
] };
// 14.12 ~10:45, George: „stinge toate reclamele pe leadform care rulează acum, lasă aprinse doar 2 campanii pe site la 100 lei/campanie,
// care au mers cel mai bine”. The stop through the 5-minute clock (a site job with nothing to make pauses its pauseAfter at once);
// the two kept on the site (AR gușă cald: the only sale; TM burtică tableta: the cheapest way to the payment step) to 100 lei a day.
const ALL_LEADS_OFF_1412 = { id: 'meta-leads-off-site2-2026-12-14', why: 'George 14.12: oprite toate pe formular și site-ul fără cele 2 bune', site: {
  cta: 'BOOK_NOW', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [],
  pauseAfter: [
    { campaignId: '120252464610050103', name: 'C360 · TM · gușă · polaroid · formular scurt · 14.12', why: 'George 14.12: toate reclamele pe formular oprite' },
    { campaignId: '120252464615820103', name: 'C360 · AR · gât · polaroid · formular scurt · 14.12', why: 'George 14.12: toate reclamele pe formular oprite' },
    { campaignId: '120252417528630103', name: 'C360 · TM · gușă · specialista · aceeași clientă · 11.12', why: 'George 14.12: toate reclamele pe formular oprite' },
    { campaignId: '120252428407070103', name: 'C360 · AR · gușă · specialista · vorbesc direct · 11.12', why: 'George 14.12: toate reclamele pe formular oprite' },
    { campaignId: '120252428430370103', name: 'C360 · TM · față sărbători · aceeași clientă · 11.12', why: 'George 14.12: toate reclamele pe formular oprite' },
    { campaignId: '120252399747090103', name: 'C360 · TM · gușă · specialista · video 10.12', why: 'George 14.12: toate reclamele pe formular oprite' },
    { campaignId: '120252390389960103', name: 'C360 · TM · burtică · polaroid · 9.12', why: 'George 14.12: toate reclamele pe formular oprite' },
    { campaignId: '120252450617310103', name: 'C360 · TM · gușă · site · cald · 13.12', why: 'George 14.12: rămân doar cele 2 campanii pe site care au mers cel mai bine' },
    { campaignId: '120252460583150103', name: 'C360 · TM · gușă · site · clientele · 13.12', why: 'George 14.12: rămân doar cele 2 campanii pe site care au mers cel mai bine' },
    { campaignId: '120252460584610103', name: 'C360 · AR · gușă · site · clientele · 13.12', why: 'George 14.12: rămân doar cele 2 campanii pe site care au mers cel mai bine' },
    { campaignId: '120252463405280103', name: 'C360 · TM · burtică · site · cald · căutăm 10 · 13.12', why: 'George 14.12: rămân doar cele 2 campanii pe site care au mers cel mai bine' },
  ],
} };
const SITE2_100_1412 = { id: 'meta-site2-100-2026-12-14', act: 'act_4502494523405059', why: 'George 14.12: doar 2 campanii pe site, 100 lei fiecare', actions: [
  { campaignId: '120252450618270103', name: 'C360 · AR · gușă · site · cald · 13.12', daily: 100, why: 'a vândut (342 lei)' },
  { campaignId: '120252450618270103', name: 'C360 · AR · gușă · site · cald · 13.12', status: 'ACTIVE', why: 'una din cele 2 păstrate' },
  { campaignId: '120252463402300103', name: 'C360 · TM · burtică · site · tableta · căutăm 10 · 13.12', daily: 100, why: 'a ajuns la plată cu cei mai puțini bani' },
  { campaignId: '120252463402300103', name: 'C360 · TM · burtică · site · tableta · căutăm 10 · 13.12', status: 'ACTIVE', why: 'una din cele 2 păstrate' },
] };
// 14.12 ~10:50, George: „aprinde HIFU și Liposonix din top 10 care au cheltuit peste 100 lei”. The four in the main account (the
// fifth, TM HIFU G sezon in the CAD account, is a copy of the same picture: its twin here runs); each with its validated ad and
// the same offer as then, all still active in Admin → Oferte (HIFU gușă 190/290, HIFU abdomen TM 397/620, Liposonix 2 zone 640/1280).
const TOP10_ON_1412 = { id: 'meta-top10-hifu-lipo-on-2026-12-14', act: 'act_4502494523405059', why: 'George 14.12: pornite HIFU și Liposonix din top 10', actions: [
  { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', daily: 100, why: 'top 10 după încasări pe leu cheltuit, peste 100 lei cheltuiți' },
  { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'ACTIVE', why: 'George 14.12: HIFU și Liposonix din top 10, reclama validată „Până la sărbători: HIFU gușă”, oferta neschimbată' },
  { campaignId: '120251796512940103', name: 'TM HIFU G · copertă 50+', daily: 100, why: 'top 10 după încasări pe leu cheltuit, peste 100 lei cheltuiți' },
  { campaignId: '120251796512940103', name: 'TM HIFU G · copertă 50+', status: 'ACTIVE', why: 'George 14.12: HIFU și Liposonix din top 10, reclama validată „TIMIȘOARA · HIFU Gușă 190”, oferta neschimbată' },
  { campaignId: '120252311277690103', name: 'C360 · TM · HIFU abdomen · formular · Crăciun', daily: 100, why: 'top 10 după încasări pe leu cheltuit, peste 100 lei cheltuiți' },
  { campaignId: '120252311277690103', name: 'C360 · TM · HIFU abdomen · formular · Crăciun', status: 'ACTIVE', why: 'George 14.12: HIFU și Liposonix din top 10, reclama validată HIFU abdomen 397, oferta neschimbată' },
  { campaignId: '120251787708750103', name: 'AR LIPO · copertă revistă', daily: 100, why: 'top 10 după încasări pe leu cheltuit, peste 100 lei cheltuiți' },
  { campaignId: '120251787708750103', name: 'AR LIPO · copertă revistă', status: 'ACTIVE', why: 'George 14.12: HIFU și Liposonix din top 10, reclama validată „ARAD · LipoSonix copertă”, oferta neschimbată' },
] };
// the 5-minute clock runs every due job whenever a site job is still waiting (api/ads-site-tick.js): an empty one, so the four
// above start within minutes instead of at the next hourly clock
const TOP10_KICK_1412 = { id: 'meta-top10-kick-2026-12-14', why: 'pornirea celor 4 din top 10 pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
// 14.12 ~19:50, the hourly rule George set for the 4 lead campaigns: no lead after 50 lei spent = stop and tell him.
// TM HIFU G · sezon: 52 lei today, 0 leads. The other three bring leads, so they stay.
const SEZON_OFF_1412 = { id: 'meta-hifu-sezon-off-2026-12-14', why: 'regula lui George: 0 leaduri după 50 lei', site: {
  cta: 'BOOK_NOW', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [],
  pauseAfter: [
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', why: 'regula lui George: 0 leaduri după 50 lei' },
  ],
} };
// 14.12 ~21:10, George: „aprindem reclamele de avarie, restarturile... cel mai mic cost per lead și cel mai mare ROAS”;
// from the table of all Restart ads since 16.10 he picked rows 1 and 3: „Doar prima și a treia pune-le”.
const RESTART_ON_1412 = { id: 'meta-restart-on-2026-12-14', act: 'act_4502494523405059', why: 'George 14.12: pornite Restart 1 și 3 din tabel', actions: [
  { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', daily: 200, why: 'rândul 1 din tabelul Restart al lui George' },
  { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', status: 'ACTIVE', why: 'George 14.12: rândul 1 din tabelul Restart' },
  { campaignId: '120251962578980103', name: 'AR RESTART · invitație 10 doamne', daily: 100, why: 'rândul 3 din tabelul Restart al lui George' },
  { campaignId: '120251962578980103', name: 'AR RESTART · invitație 10 doamne', status: 'ACTIVE', why: 'George 14.12: rândul 3 din tabelul Restart' },
] };
const RESTART_KICK_1412 = { id: 'meta-restart-kick-2026-12-14', why: 'pornirea celor 2 Restart pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
// the budget step stops at 150 unless the action names a max: TM Restart to the 200 George approved
const RESTART_TM200_1412 = { id: 'meta-restart-tm-200-2026-12-14', act: 'act_4502494523405059', why: 'George 14.12: TM Restart la 200 lei pe zi', actions: [
  { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', daily: 200, max: 200, why: 'bugetul aprobat de George în tabelul Restart' },
] };
const RESTART_KICK2_1412 = { id: 'meta-restart-kick2-2026-12-14', why: 'bugetul de 200 lei pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
// 14.12 ~21:15, George: „ți-am trimis niște reclame care au funcționat în trecut și vreau să le repornești ... exact pe aceleași.
// Singurul lucru: la ATENȚIE ARAD, în loc de 299, pune 190 ... la Arad la 179 nu avem formular dedicat, va trebui să creezi unul”.
// The 5 files are the Ad Engine references, unchanged (only 299 → 190 redrawn on the Arad one), each with its own daily
// budget, within the clinic's daily cap. The 179 one gets its own form, offer and new-lead message
// (api/_lib/o179-msg-once.js); the other four go to the validated forms of their offers.
const FORM_OCHI_AR179 = withIntro(sarbForm('form-ochi-ar179-2026-12-14', 'Formular nou HIFU riduri fine 179, Arad', '4450331578562312',
  'HIFU Riduri fine 179 · Arad · formular', 'Arad', 'hifu-ochi-ar-179', null, 'Riduri fine: 179 lei în loc de 290', 'ochi179-ar'),
  { title: 'Ridurile fine din jurul ochilor · 179 lei', text: 'Tratament HIFU pe zona ochilor, la clinica noastră din Arad: o ședință de 15 minute, fără ace și fără operație. 179 lei în loc de 290.' });
const O5_END = '\n\n👉 Completează formularul și te sunăm noi.\n\nRezultatele diferă de la o persoană la alta.';
const o5i = (...a) => Object.assign(sarbCamp(...a), { budget: 60 });
const o5v = (...a) => Object.assign(vidCamp(...a), { budget: 60 });
const LEADS_OLD5_1412 = { id: 'leads-old5-2026-12-14', why: 'George 14.12: 5 reclame vechi câștigătoare reluate exact (la ATENȚIE ARAD 190 în loc de 299; la 179 Arad formular nou), 60 lei/zi fiecare', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    o5v('C360 · TM · HIFU corp · specialistă 397 · reluată 14.12', 'Timișoara', '1744016977330636', 'old-hifu-corp-tm',
      'TIMIȘOARA! 📍 Te deranjează grăsimea sau pielea lăsată?\n\nAm deschis 5 locuri pentru tratamentul HIFU la 397 lei în loc de 620. Prețul e același pentru orice zonă a corpului.\n\n✅ Fără sală și fără diete stricte\n✅ Fără ace și fără operație\n✅ Bonus: o ședință de împachetare la cald, gratuită' + O5_END,
      ['TIMIȘOARA! HIFU: 397 LEI ÎN LOC DE 620 👉', 'BONUS: ÎMPACHETARE LA CALD GRATUITĂ ⏰💨', 'FĂRĂ SALĂ, FĂRĂ DIETE STRICTE 👉'], '397 lei în loc de 620'),
    o5v('C360 · TM · HIFU gușă · lifting · reluată 14.12', 'Timișoara', '1604290084129939', 'old-lifting-gusa',
      'TIMIȘOARA! 📍 Bărbia dublă și linia maxilarului lăsată se pot rezolva fără bisturiu.\n\n✅ HIFU gușă: o singură ședință de 30 de minute\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n\nAcum 190 lei în loc de 290.' + O5_END,
      ['TIMIȘOARA! BĂRBIE MAI DEFINITĂ 👉', 'HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], '190 lei în loc de 290'),
    o5i('C360 · TM · LipoSonix 2 zone 640 · reluată 14.12', 'Timișoara', '1795626118195445', 'old-liposonix-2zone.jpg',
      'TIMIȘOARA! 📍 Căutăm 10 doamne care vor un contur mai definit, fără intervenție chirurgicală.\n\n✅ LipoSonix: 2 zone la prețul uneia\n✅ Fără diete stricte și fără timp de recuperare\n✅ Fără ace și fără anestezie\n\n640 lei în loc de 1.280 lei, pentru 2 zone.' + O5_END,
      ['TIMIȘOARA! 2 ZONE LA PREȚ DE UNA 👉', 'LIPOSONIX: 640 LEI ÎN LOC DE 1.280 ⏰💨', 'FĂRĂ DIETE STRICTE, FĂRĂ RECUPERARE 👉'], '2 zone: 640 lei în loc de 1.280'),
    o5i('C360 · AR · HIFU gușă · ATENȚIE ARAD 190 · reluată 14.12', 'Arad', '1532605858616346', 'old-atentie-arad-190.jpg',
      'ATENȚIE ARAD! 📍 Poți scăpa de grăsimea de sub bărbie fără efort și fără dietă strictă.\n\n✅ HIFU gușă: o singură ședință\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n\nDoar 190 lei în loc de 290.' + O5_END,
      ['ATENȚIE ARAD! 👉', 'HIFU GUȘĂ: DOAR 190 LEI ⏰💨', 'FĂRĂ EFORT, FĂRĂ DIETĂ STRICTĂ 👉'], 'Doar 190 lei'),
    o5i('C360 · AR · HIFU riduri fine 179 · reluată 14.12', 'Arad', FORM_OCHI_AR179.id, 'old-arad-riduri-179.jpg',
      'ARAD! 📍 Ridurile fine din jurul ochilor, tratate într-o ședință de 15 minute, fără ace.\n\n✅ HIFU pe zona ochilor\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n\n179 lei în loc de 290.' + O5_END,
      ['ARAD! RIDURI FINE, ÎN 15 MINUTE 👉', 'HIFU OCHI: 179 LEI ÎN LOC DE 290 ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], '179 lei în loc de 290'),
  ],
} };
// 15.12 ~08:45, George: „stinge alea de pe site” (the 2 site campaigns, no sale for two days).
const SITE_OFF_1512 = { id: 'site-off-2026-12-15', why: 'George 15.12: oprite cele 2 campanii de site rămase', site: {
  cta: 'BOOK_NOW', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [],
  pauseAfter: [['120252450618270103', 'C360 · AR · gușă · site · cald · 13.12'], ['120252463402300103', 'C360 · TM · burtică · site · tableta · căutăm 10 · 13.12']]
    .map(([campaignId, name]) => ({ campaignId, name, why: 'oprită la cererea lui George' })),
} };
// 15.12 ~08:50, George: „în loc de ce rulează acum la Restart pune asta, și pentru Timișoara și pentru Arad” (the filmed Restart
// videos from the references, 190 instead of 300, 10 places). Same forms and budgets as the Restart campaigns they replace.
const RS_END = '\n\n👉 Completează formularul și te sunăm noi.';
const RESTART_VID_1512 = { id: 'restart-video-2026-12-15', why: 'George 15.12: Restart-ul filmat din referințe în locul celor 2 Restart de acum, TM și Arad', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    Object.assign(vidCamp('C360 · TM · Restart · procedură filmată · 15.12', 'Timișoara', '1993291891343568', 'restart-vid-tm',
      'TIMIȘOARA! 📍 Tratamentul facial Restart, acum 190 lei în loc de 300.\n\n✅ Curățare, masaj, LED și globuri de gheață, toate într-o ședință\n✅ Fără ace și fără durere\n✅ Te întorci direct la program\n\nDoar 10 locuri rămase la acest preț.' + RS_END,
      ['TIMIȘOARA! RESTART: 190 LEI 👉', '10 LOCURI RĂMASE LA ACEST PREȚ ⏰💨', 'FĂRĂ ACE, FĂRĂ DURERE 👉'], '190 lei în loc de 300'), { budget: 200, max: 200 }),
    Object.assign(vidCamp('C360 · AR · Restart · procedură filmată · 15.12', 'Arad', '1412578230465540', 'restart-vid-ar',
      'ARAD! 📍 Tratamentul facial Restart, acum 190 lei în loc de 300.\n\n✅ Curățare, masaj, LED și globuri de gheață, toate într-o ședință\n✅ Fără ace și fără durere\n✅ Te întorci direct la program\n\nDoar 10 locuri rămase la acest preț.' + RS_END,
      ['ARAD! RESTART: 190 LEI 👉', '10 LOCURI RĂMASE LA ACEST PREȚ ⏰💨', 'FĂRĂ ACE, FĂRĂ DURERE 👉'], '190 lei în loc de 300'), { budget: 100 }),
  ],
  pauseAfter: [['120251418278340103', 'TM RESTART · fără ace'], ['120251962578980103', 'AR RESTART · invitație 10 doamne']]
    .map(([campaignId, name]) => ({ campaignId, name, why: 'înlocuită de Restart-ul filmat (George 15.12)' })),
} };
// 15.12 ~09:30, George: „pune 100 lei pe zi pe campanie la Restart, indiferent de oraș” (TM from 200 to 100; AR is already 100).
const RESTART_100_1512 = { id: 'meta-restart-100-2026-12-15', act: 'act_4502494523405059', why: 'George 15.12: Restart 100 lei pe zi în fiecare oraș', actions: [
  { campaignId: '120252489562410103', name: 'C360 · TM · Restart · procedură filmată · 15.12', daily: 100, why: '100 lei pe zi pe campanie, cererea lui George' },
  { campaignId: '120252489568130103', name: 'C360 · AR · Restart · procedură filmată · 15.12', daily: 100, why: '100 lei pe zi pe campanie, cererea lui George' },
] };
const RESTART_100_KICK_1512 = { id: 'meta-restart-100-kick-2026-12-15', why: 'bugetul nou pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
// 15.12 ~19:05, George turned off what he did not like and kept 3; „ne trebuie mai multe leaduri”: more budget on the 3 he kept
const KEEP3_UP_1512 = { id: 'meta-keep3-up-2026-12-15', act: 'act_4502494523405059', why: 'George 15.12: mai multe leaduri pe cele 3 lăsate pornite', actions: [
  { campaignId: '120252489562410103', name: 'C360 · TM · Restart · procedură filmată · 15.12', daily: 200, max: 200, why: 'cea mai bună de azi, mai mult buget' },
  { campaignId: '120252481156750103', name: 'C360 · AR · HIFU riduri fine 179 · reluată 14.12', daily: 120, why: 'merge bine, mai mult buget' },
  { campaignId: '120252481081040103', name: 'C360 · TM · HIFU corp · specialistă 397 · reluată 14.12', daily: 90, why: 'păstrată de George, puțin mai mult buget' },
] };
// 16.12 ~16:00, George: „avem nevoie de leaduri, nu avem leaduri ... la Timișoara”. The 2 Timișoara campaigns still
// running get more budget (the account was stopped for payment most of the day), within the clinic's daily cap.
// 16.12 ~16:10, George: „analizează calendarul de la Timișoara și pornește reclame astfel încât să facem calendarul plin
// ochi ... vechi, noi, nu mă interesează; dacă se cheltuie bani în gol sau pe leaduri scumpe, stingi imediat”. Timișoara has
// free hours every working day until the holidays and few HIFU gușă bookings ahead, so the best Timișoara campaigns of the
// last 30 days on centru pls start again, each with its own daily budget, within the clinic's daily cap.
// 16.12 ~17:00, George: „nu sunt de acord cu bugete așa mari, MAXIM 100 lei”. Every campaign at most 100 lei a day.
// 16.12 ~21:00, George: „astea șterge-le și pune altceva în loc, că merg rău, restul merg fain” (HIFU G B3 iPad and the
// laser, no leads today). Both stop; two other Timișoara campaigns proven in the last 30 days start in their place.
// 16.12 ~21:10, George: „lasă reclama la laser” — the laser runs again (it had just been paused with the swap above).
// 17.12 ~10:00, George: „cred că ne-ar mai trebui ceva procedură la Arad, HIFU”. The best HIFU campaign of Arad in the last
// 30 days on centru pls starts again, at most 100 lei a day.
// 17.12 ~13:00, George: „3. schimbă” (the 4 campaigns shown only in the feeds get stories and reels too) and „4. acționează
// atunci” (the laser and TM Restart „fără ace” bring leads that do not book: both stop, and the two Timișoara campaigns of
// the last 30 days with the most bookings for the money start in their place, at most 100 lei a day each).
const PLACES_1712 = { id: 'meta-places-2026-12-17', act: 'act_4502494523405059', why: 'George 17.12: și Stories și Reels', actions: [
  { campaignId: '120252489562410103', ofCampaign: true, name: 'C360 · TM · Restart · procedură filmată · 15.12', targeting: { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed', 'story', 'facebook_reels'], instagram_positions: ['stream', 'story', 'reels'] }, why: 'Stories și Reels' },
  { campaignId: '120252489568130103', ofCampaign: true, name: 'C360 · AR · Restart · procedură filmată · 15.12', targeting: { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed', 'story', 'facebook_reels'], instagram_positions: ['stream', 'story', 'reels'] }, why: 'Stories și Reels' },
  { campaignId: '120252481081040103', ofCampaign: true, name: 'C360 · TM · HIFU corp · specialistă 397 · reluată 14.12', targeting: { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed', 'story', 'facebook_reels'], instagram_positions: ['stream', 'story', 'reels'] }, why: 'Stories și Reels' },
  { campaignId: '120252311276160103', ofCampaign: true, name: 'C360 · TM · HIFU Ochi 145 · formular · injecții', targeting: { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['feed', 'story', 'facebook_reels'], instagram_positions: ['stream', 'story', 'reels'] }, why: 'Stories și Reels' },
] };
// 18.12 prânz: recepția din Arad, prin George: „mult prea multe leaduri la Arad”; oprită campania pornită azi-noapte acolo
// 27.12, 02:45, George: „bagă încă un ad la abdomen pe 50 lei pe zi, care crezi tu că va merge, dar altul decât cel aprins”:
// burtica polaroid (aceeași ofertă HIFU abdomen 397, altă poză și alt text; 15 lei pe lead în decembrie); cea de Crăciun spune
// „înainte de Crăciun”, deci nu mai merge
const TM_BURTICA_ON_2712 = { id: 'meta-tm-burtica-on-2026-12-27', act: 'act_4502494523405059', why: 'George 27.12: încă o reclamă la abdomen', actions: [
  { campaignId: '120252390389960103', name: 'C360 · TM · burtică · polaroid · 9.12', status: 'ACTIVE', why: 'altă poză și alt text decât cea aprinsă, leaduri ieftine' },
] };
const TM_BURTICA_BUDGET_2712 = { id: 'meta-tm-burtica-budget-2026-12-27', act: 'act_4502494523405059', why: 'bugetul ei', actions: [
  { campaignId: '120252390389960103', name: 'C360 · TM · burtică · polaroid · 9.12', daily: 50, why: '50 lei pe zi, cererea lui George' },
] };
const TM_BURTICA_KICK_2712 = { id: 'meta-tm-burtica-kick-2026-12-27', why: 'pornirea și bugetul pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
// 27.12, 02:40, George (de la Teo): „nu HIFU ochi, stinge, că n-avem cartuș; doar gușă și abdomen”
const TM_OCHI_OFF_2712 = { id: 'meta-tm-ochi-off-2026-12-27', act: 'act_4502494523405059', why: 'George 27.12: fără HIFU ochi, nu e cartuș', actions: [
  { campaignId: '120252311276160103', name: 'C360 · TM · HIFU Ochi 145 · formular · injecții', status: 'PAUSED', why: 'nu e cartuș pentru ochi' },
] };
const TM_OCHI_OFF_KICK_2712 = { id: 'meta-tm-ochi-off-kick-2026-12-27', why: 'oprirea pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
// 27.12 noaptea, George: a plătit contul; „avem nevoie de leaduri pentru mâine ca să umplem 28-29 … avem nevoie de cliente care
// să plătească” (peste ședințele din pachete); „nu vreau Restart, bad upsell potential”; „da, pornește-le pe toate 3”.
const TM_PAY_ON_2712 = { id: 'meta-tm-pay-on-2026-12-27', act: 'act_4502494523405059', why: 'George 27.12: cliente care plătesc pentru 28-29 la Timișoara', actions: [
  { campaignId: '120252311276160103', name: 'C360 · TM · HIFU Ochi 145 · formular · injecții', status: 'ACTIVE', why: 'cea mai ieftină programare la Timișoara' },
  { campaignId: '120252481081040103', name: 'C360 · TM · HIFU corp · specialistă 397 · reluată 14.12', status: 'ACTIVE', why: 'cei mai mulți bani pe clientă, duce la pachetele de corp' },
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', status: 'ACTIVE', why: 'cele mai multe cliente care plătesc, duce la Mini Gușă și Gușă 360' },
] };
const TM_PAY_BUDGET_2712 = { id: 'meta-tm-pay-budget-2026-12-27', act: 'act_4502494523405059', why: 'bugetele lor', actions: [
  { campaignId: '120252311276160103', name: 'C360 · TM · HIFU Ochi 145 · formular · injecții', daily: 100, why: 'maxim 100 lei' },
  { campaignId: '120252481081040103', name: 'C360 · TM · HIFU corp · specialistă 397 · reluată 14.12', daily: 100, why: 'maxim 100 lei' },
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', daily: 100, why: 'maxim 100 lei' },
] };
const TM_PAY_KICK_2712 = { id: 'meta-tm-pay-kick-2026-12-27', why: 'pornirile și bugetele pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
const AR_LESS_1812 = { id: 'meta-ar-less-2026-12-18', why: 'prea multe leaduri la Arad pentru recepție', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [
    { campaignId: '120252320736950103', name: 'C360 · AR · HIFU G · formular · model negru', why: 'prea multe leaduri la Arad' },
  ] } };
// 18.12 noaptea, George: „ceva de stins / aprins?” Regula: cost pe programare peste ~80 lei pe 30 de zile se oprește; în loc,
// campanii dovedite cu programări ieftine pe același oraș, cel mult 100 lei pe zi
const SWAP_OFF_1812 = { id: 'meta-swap-off-2026-12-18', why: 'programări prea scumpe pe 30 de zile', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [
    { campaignId: '120252019815200103', name: 'TM HIFU G · sezon v2', why: 'leaduri care nu se programează' },
  ] } };
// HIFU corp rămâne pornită: pornită pe 14.12, leadurile ei sunt încă în lucru la recepție și a adus deja o clientă
const CORP_KEEP_1812 = { id: 'meta-corp-keep-2026-12-18', act: 'act_4502494523405059', why: 'leadurile ei sunt încă în lucru', actions: [
  { campaignId: '120252481081040103', name: 'C360 · TM · HIFU corp · specialistă 397 · reluată 14.12', status: 'ACTIVE', why: 'rămâne pornită' },
] };
const SWAP_ON_1812 = { id: 'meta-swap-on-2026-12-18', act: 'act_4502494523405059', why: 'campanii dovedite cu programări ieftine', actions: [
  { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'ACTIVE', why: 'cele mai multe cliente pe gușă în Timișoara' },
  { campaignId: '120252320736950103', name: 'C360 · AR · HIFU G · formular · model negru', status: 'ACTIVE', why: 'cele mai ieftine programări la Arad' },
] };
const SWAP_BUDGET_1812 = { id: 'meta-swap-budget-2026-12-18', act: 'act_4502494523405059', why: 'bugetele lor', actions: [
  { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', daily: 100, why: 'maxim 100 lei' },
  { campaignId: '120252320736950103', name: 'C360 · AR · HIFU G · formular · model negru', daily: 100, why: 'maxim 100 lei' },
] };
const SWAP_KICK_1812 = { id: 'meta-swap-kick-2026-12-18', why: 'schimbările pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
// 17.12 seara: regula de oprire (fără lead după pragul zilei), George 16.12: „dacă se cheltuie bani în gol, stingi imediat”
const TM_GUSA_OFF_1712 = { id: 'meta-tm-gusa-off-2026-12-17', why: 'regula de oprire: niciun lead azi', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [
    { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', why: 'niciun lead azi după pragul de oprire' },
  ] } };
const TM_BOOK_OFF_1712 = { id: 'meta-tm-book-off-2026-12-17', why: 'George 17.12: leaduri care nu se programează', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [
    { campaignId: '120252019959160103', name: 'TM LASER · căutăm 15 doamne', why: 'leadurile nu se programează' },
    { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', why: 'programări prea scumpe' },
  ] } };
const TM_BOOK_ON_1712 = { id: 'meta-tm-book-on-2026-12-17', act: 'act_4502494523405059', why: 'George 17.12: campanii care aduc programări', actions: [
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', status: 'ACTIVE', why: 'cele mai multe programări și cliente pe gușă în Timișoara' },
  { campaignId: '120252179847750103', name: 'C360 · TM · HIFU G · W1 Sărbători', status: 'ACTIVE', why: 'programări ieftine pe gușă, de sărbători' },
] };
const TM_BOOK_BUDGET_1712 = { id: 'meta-tm-book-budget-2026-12-17', act: 'act_4502494523405059', why: 'bugetele lor', actions: [
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', daily: 100, why: 'maxim 100 lei' },
  { campaignId: '120252179847750103', name: 'C360 · TM · HIFU G · W1 Sărbători', daily: 80, why: 'maxim 100 lei' },
] };
const TM_BOOK_KICK_1712 = { id: 'meta-tm-book-kick-2026-12-17', why: 'schimbările pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
const AR_HIFU_ON_1712 = { id: 'meta-ar-hifu-on-2026-12-17', act: 'act_4502494523405059', why: 'George 17.12: încă o procedură HIFU la Arad', actions: [
  { campaignId: '120251418133050103', name: 'AR HIFU G · sezon', status: 'ACTIVE', why: 'cea mai bună HIFU din Arad în ultima lună' },
] };
const AR_HIFU_BUDGET_1712 = { id: 'meta-ar-hifu-budget-2026-12-17', act: 'act_4502494523405059', why: 'bugetul ei', actions: [
  { campaignId: '120251418133050103', name: 'AR HIFU G · sezon', daily: 100, why: 'maxim 100 lei' },
] };
const AR_HIFU_KICK_1712 = { id: 'meta-ar-hifu-kick-2026-12-17', why: 'pornirea și bugetul pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
const LASER_BACK_1612 = { id: 'meta-laser-back-2026-12-16', act: 'act_4502494523405059', why: 'George 16.12: laserul rămâne', actions: [
  { campaignId: '120252019959160103', name: 'TM LASER · căutăm 15 doamne', status: 'ACTIVE', why: 'George: lasă reclama la laser' },
] };
const LASER_BACK_KICK_1612 = { id: 'meta-laser-back-kick-2026-12-16', why: 'pornirea pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
const TM_SWAP_OFF_1612 = { id: 'meta-tm-swap-off-2026-12-16', why: 'George 16.12: oprite, fără leaduri', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [
    { campaignId: '120252190596750103', name: 'C360 · TM · HIFU G · B3 iPad', why: 'fără leaduri azi' },
    { campaignId: '120252019959160103', name: 'TM LASER · căutăm 15 doamne', why: 'fără leaduri azi' },
  ] } };
const TM_SWAP_ON_1612 = { id: 'meta-tm-swap-on-2026-12-16', act: 'act_4502494523405059', why: 'George 16.12: altele în loc', actions: [
  { campaignId: '120252019815200103', name: 'TM HIFU G · sezon v2', status: 'ACTIVE', why: 'gușă Timișoara, dovedită în ultima lună' },
  { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', status: 'ACTIVE', why: 'Restart Timișoara, dovedită în ultima lună' },
] };
const TM_SWAP_BUDGET_1612 = { id: 'meta-tm-swap-budget-2026-12-16', act: 'act_4502494523405059', why: 'bugetele celor 2 repornite', actions: [
  { campaignId: '120252019815200103', name: 'TM HIFU G · sezon v2', daily: 100, why: 'maxim 100 lei' },
  { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', daily: 80, why: 'maxim 100 lei' },
] };
const TM_SWAP_KICK_1612 = { id: 'meta-tm-swap-kick-2026-12-16', why: 'pornirile și bugetele pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
const MAX100_1612 = { id: 'meta-max100-2026-12-16', act: 'act_4502494523405059', why: 'George 16.12: maxim 100 lei pe zi pe campanie', actions: [
  { campaignId: '120252489562410103', name: 'C360 · TM · Restart · procedură filmată · 15.12', daily: 100, why: 'maxim 100 lei' },
  { campaignId: '120252481081040103', name: 'C360 · TM · HIFU corp · specialistă 397 · reluată 14.12', daily: 100, why: 'maxim 100 lei' },
] };
const MAX100_KICK_1612 = { id: 'meta-max100-kick-2026-12-16', why: 'bugetele noi pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
const TM_FILL_ON_1612 = { id: 'meta-tm-fill-on-2026-12-16', act: 'act_4502494523405059', why: 'George 16.12: calendarul din Timișoara plin', actions: [
  { campaignId: '120252190596750103', name: 'C360 · TM · HIFU G · B3 iPad', status: 'ACTIVE', why: 'cea mai multe leaduri pe gușă în Timișoara' },
  { campaignId: '120252019959160103', name: 'TM LASER · căutăm 15 doamne', status: 'ACTIVE', why: 'epilare Timișoara, leaduri ieftine' },
] };
const TM_FILL_BUDGET_1612 = { id: 'meta-tm-fill-budget-2026-12-16', act: 'act_4502494523405059', why: 'bugetele celor 3 repornite', actions: [
  { campaignId: '120252190596750103', name: 'C360 · TM · HIFU G · B3 iPad', daily: 100, why: 'calendarul din Timișoara' },
  { campaignId: '120252019959160103', name: 'TM LASER · căutăm 15 doamne', daily: 80, why: 'calendarul din Timișoara' },
] };
// (16.12) the HIFU Ochi 145 one would not start on Meta, left out so the other two run
const TM_FILL_KICK_1612 = { id: 'meta-tm-fill-kick-2026-12-16', why: 'pornirile și bugetele pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
const TM_UP_1612 = { id: 'meta-tm-up-2026-12-16', act: 'act_4502494523405059', why: 'George 16.12: mai multe leaduri la Timișoara', actions: [
  { campaignId: '120252489562410103', name: 'C360 · TM · Restart · procedură filmată · 15.12', daily: 300, max: 300, why: 'cea mai bună din Timișoara, mai mult buget' },
  { campaignId: '120252481081040103', name: 'C360 · TM · HIFU corp · specialistă 397 · reluată 14.12', daily: 120, why: 'merge azi, mai mult buget' },
] };
const TM_UP_KICK_1612 = { id: 'meta-tm-up-kick-2026-12-16', why: 'bugetele noi pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
const KEEP3_UP_KICK_1512 = { id: 'meta-keep3-up-kick-2026-12-15', why: 'bugetele noi pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
// 15.12 ~19:25, George „ok”: one more campaign each for the 2 best of today (TM Restart filmed, AR riduri fine 179),
// same creative, text, form and offer, 100 lei/day each, to get more leads.
const COPY2_1512 = { id: 'leads-copy2-2026-12-15', why: 'George 15.12: încă o campanie, aceeași reclamă, pentru TM Restart și AR riduri fine 179, câte 100 lei/zi', site: {
  cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [
    Object.assign(vidCamp('C360 · TM · Restart · procedură filmată · copie 2 · 15.12', 'Timișoara', '1993291891343568', 'restart-vid-tm',
      'TIMIȘOARA! 📍 Tratamentul facial Restart, acum 190 lei în loc de 300.\n\n✅ Curățare, masaj, LED și globuri de gheață, toate într-o ședință\n✅ Fără ace și fără durere\n✅ Te întorci direct la program\n\nDoar 10 locuri rămase la acest preț.' + RS_END,
      ['TIMIȘOARA! RESTART: 190 LEI 👉', '10 LOCURI RĂMASE LA ACEST PREȚ ⏰💨', 'FĂRĂ ACE, FĂRĂ DURERE 👉'], '190 lei în loc de 300'), { budget: 100 }),
    Object.assign(o5i('C360 · AR · HIFU riduri fine 179 · copie 2 · 15.12', 'Arad', FORM_OCHI_AR179.id, 'old-arad-riduri-179.jpg',
      'ARAD! 📍 Ridurile fine din jurul ochilor, tratate într-o ședință de 15 minute, fără ace.\n\n✅ HIFU pe zona ochilor\n✅ Fără ace și fără operație\n✅ Te întorci la treabă în aceeași zi\n\n179 lei în loc de 290.' + O5_END,
      ['ARAD! RIDURI FINE, ÎN 15 MINUTE 👉', 'HIFU OCHI: 179 LEI ÎN LOC DE 290 ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'], '179 lei în loc de 290'), { budget: 100 }),
  ],
  pauseAfter: [],
} };
// 28.12, regula de oprire: leadul prea scump azi la gușă (Timișoara); se repornește a doua zi dimineața, dacă rămâne câștigătoare
const TM_GUSA_OFF_2812 = { id: 'meta-tm-gusa-off-2026-12-28', act: 'act_4502494523405059', why: 'regula de oprire: lead prea scump azi', actions: [
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', status: 'PAUSED', why: 'lead prea scump azi' },
] };
const TM_GUSA_OFF_KICK_2812 = { id: 'meta-tm-gusa-off-kick-2026-12-28', why: 'oprirea pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
// 29.12 dimineața: gușa din Timișoara repornită (oprită aseară de regula de oprire; pe două zile rămâne câștigătoare)
const TM_GUSA_ON_2912 = { id: 'meta-tm-gusa-on-2026-12-29', act: 'act_4502494523405059', why: 'repornită dimineața: câștigătoare pe două zile', actions: [
  { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', status: 'ACTIVE', why: 'câștigătoare pe două zile' },
] };
const TM_GUSA_ON_KICK_2912 = { id: 'meta-tm-gusa-on-kick-2026-12-29', why: 'pornirea pe ceasul de 5 minute', site: {
  cta: 'SIGN_UP', ages: [30, 64], placements: ['fb_feed', 'ig_feed'], campaigns: [], pauseAfter: [] } };
const JOBS = [
  TM_GUSA_ON_2912,
  TM_GUSA_ON_KICK_2912,
  TM_GUSA_OFF_2812,
  TM_GUSA_OFF_KICK_2812,
  TM_BURTICA_ON_2712,
  TM_BURTICA_BUDGET_2712,
  TM_BURTICA_KICK_2712,
  TM_OCHI_OFF_2712,
  TM_OCHI_OFF_KICK_2712,
  TM_PAY_ON_2712,
  TM_PAY_BUDGET_2712,
  TM_PAY_KICK_2712,
  AR_LESS_1812,
  SWAP_OFF_1812,
  SWAP_ON_1812,
  SWAP_BUDGET_1812,
  SWAP_KICK_1812,
  CORP_KEEP_1812,
  TM_GUSA_OFF_1712,
  PLACES_1712,
  TM_BOOK_OFF_1712,
  TM_BOOK_ON_1712,
  TM_BOOK_BUDGET_1712,
  TM_BOOK_KICK_1712,
  AR_HIFU_ON_1712,
  AR_HIFU_BUDGET_1712,
  AR_HIFU_KICK_1712,
  LASER_BACK_1612,
  LASER_BACK_KICK_1612,
  TM_SWAP_OFF_1612,
  TM_SWAP_ON_1612,
  TM_SWAP_BUDGET_1612,
  TM_SWAP_KICK_1612,
  MAX100_1612,
  MAX100_KICK_1612,
  TM_FILL_ON_1612,
  TM_FILL_BUDGET_1612,
  TM_FILL_KICK_1612,
  TM_UP_1612,
  TM_UP_KICK_1612,
  COPY2_1512,
  KEEP3_UP_1512,
  KEEP3_UP_KICK_1512,
  RESTART_100_1512,
  RESTART_100_KICK_1512,
  RESTART_VID_1512,
  SITE_OFF_1512,
  FORM_OCHI_AR179,
  LEADS_OLD5_1412,
  RESTART_TM200_1412,
  RESTART_KICK2_1412,
  RESTART_ON_1412,
  RESTART_KICK_1412,
  SEZON_OFF_1412,
  TOP10_ON_1412,
  TOP10_KICK_1412,
  ALL_LEADS_OFF_1412,
  SITE2_100_1412,
  LEADS_RESTART_1412,
  SITE_BURTICA_LOC_1312,
  SITE_AR_CALD_UP2_1312,
  FORM_L_G_TM,
  FORM_L_G_AR,
  FORM_L_B_TM,
  FORM_L_GAT_AR,
  FORM_L_S_TM,
  LEADS_PORTO_IMG_1412,
  LEADS_PORTO_VID_1412,
  SITE_SCALE_1312,
  SITE_CLIENTE_1312,
  SITE_AR_CALD_ON_1312,
  SITE_OP_CUT_1312,
  SITE_OP_GUSA_1212,
  SITE_OP_BURTICA_1212,
  SITE_OP_HOLD_1212,
  SITE_OP_CARD_1212,
  ALL_OFF_NOW_1112,
  ALL_OFF_1112,
  PORTO3_1112,
  PORTO_BUDGET2_1112,
  FDS_PORTO_STOP,
  PORTO2_1112,
  PORTO_1112,
  PORTO_BUDGET_1112,
  TOP10_CUT_1112,
  FDS_TOP10_STOP,
  TOP10_1112,
  AR_DOARE_OFF_1112,
  VIDN_EMPTY_OFF_1012,
  SITE_VID_1012,
  OFF_0LEAD_1012,
  LEADS_VID_1012,
  LEADS_NOU_0912,
  TOATE_OFF_0912,
  TM_SEZON_OFF_0912,
  GADS_LOCAL_HOLD,
  GADS_ON_0812,
  TM_SEZON_0812,
  AR_SCHIMB_0812,
  AR_JOS_0812,
  ECONOM_0712_NOAPTE,
  ECONOM_0712_SEARA,
  ECONOM_0712C,
  ECONOM_250,
  GADS_OFF_0712,
  ECONOM_0712B,
  ECONOM_0712,
  STOP_0712_INJ,
  FORM_SG_TM,
  FORM_SG_AR,
  FORM_SB_TM,
  LEADS_SIMPLU,
  // LEADS_SIMPLU_VID, LEADS_BA_VID2: scoase la modul econom (7.12)
  LOT0712_OFF,
  FORM_PR_TM,
  FORM_PR_AR,
  LEADS_LOT0712,
  SALON_0712B,
  SALON_0712,
  SALON_0612C,
  RESTART_OFF,
  SALON_0612B,
  VID_0612_OFF,
  LEADS_VID_0612B,
  LEADS_VID_0612,
  SALON_0612,
  LEADS_0612,
  ELY_ALL_OFF,
  GADS_IMG_EPIL,
  GADS_IMG_CORP,
  GADS_IMG_V2,
  GADS_IMG_V3,
  GADS_IMG_V5,
  GADS_IMG_V6,
  GADS_IMG_V7,
  GADS_IMG_V8,
  SITE_LASER_VIDEO_TM,
  SITE_G190,
  SITE_LASER_VIDEO_STOP,
  SITE_O145,
  LEADS_G190,
  SITE_BLACKGOLD,
  SITE_RETARGET,
  RT2_DUP_OFF,
  FORM_O145_TM,
  FORM_O145_AR,
  BG_SEPARATE_OFF,
  BG_RT_OFF,
  META_ALL_OFF,
  WINNERS_ON,
  WIN_AR,
  SITE_40K,
  WIN_TM_GREEN,
  WINNERS_ON_2,
  META_RULES_OFF,
  SITE_HIFU_PAGE,
  AR_SITE_BACK,
  LASER_WEAK_OFF,
  SITE_WEAK_OFF,
  LASER_FORM_OFF,
  TM_SEZON_OFF,
  FB_WEAK_OFF_0412,
  FORM_SARB_TM,
  FORM_SARB_AR,
  FORM_GAT_AR,
  FORM_BIOL_TM,
  FORM_ABD_TM,
  LEADS_SARB,
  O145_AR_SWAP,
  LEADS_B3_AR,
  O145_BACK,
  ELY_REAL,
  ELY_REAL_SET,
  O145_AR_BACK,
  FORM_RESTART_AR,
  LEADS_0512,
  META_0512_PM,
  GADS_PROMO3,
  ELY_OFF_0512,
  GADS_REACH_0512,
  FDS_CALD_OFF,
  FDS_STOP,
  B3_AR_HOLD,
  B3_BACK,
  SITE_O145_MORE,
  LEADS_O145B,
  TM_HG_UP,
  CPL_SHIFT,
  ELYSION_FEEDS,
  ONLY_GOOD_0412,
  K40_AR_COMPLET_OFF,
  ELYSION_U_OFF,
  O145_TM_SITE_OFF,
  FORM_LASER_TM2,
  ELYSION_U2,
  ELY16_EUR,
  ELY16_LEI,
  ELY16_FEEDS,
  ELY16_LEI_ONLY,
  ELYSION_U, // George 3.12 seara: „sunt foarte bune, poți să le postezi”
  FORM_LASER_TM,
  SITE_LASER_EL,
  LEADS_LASER_EL,
  GADS_ALL_OFF,
  GADS_CONV_YT,
  GADS_CONV_CALL,
  ...GADS_LOCAL,
  GADS_LOCAL_CLICKS,
  GADS_AR_WIDE,
  GADS_UP_0512,
  GADS_AR_6,
  GADS_NEG_LOCAL,
  GADS_STRENGTH,
  GADS_FIX_CALL,
  GADS_FIX_ADS,
  GADS_FIX_LINKS,
  GADS_FIX_SNIP,
  GADS_FIX_KW,
  GADS_FIX_IMG,
  GADS_FIX_BRAND,
  GADS_BID,
  GADS_EPIL,
  GADS_ALT,
  GADS_PMAX_EPIL,
  GADS_PMAX_TM,
  GADS_PMAX_AR,
  GADS_DG,
  GADS_DG_START,
  GADS_DG_VIDEO,
  GADS_MORE_TM,
  GADS_MORE_AR,
  GADS_BUDGET_LAUNCH,
  ...GADS_AFTER,
  ...GADS_CARD_END,
  AUD_SITE2,
  GADS_PROMO2,
  AUD_SITE,
  GADS_MEASURE,
  GADS_ACA_OFF,
  GADS_PROMO,
  GADS_CARD,
  GADS_CARD_OFF,
  GADS_PRICE,
  GADS_PRICE_AFTER,
  GADS_LAUNCH,
  B3_UP3,
  LEADS_M2_FEED,
  LEADS_M2_REELS,
  B3_UP2,
  GADS_CONV,
  GADS_TM,
  GADS_AR,
  SITE_TM_STOP,
  SITE_TM_50_STOP,
  B3_UP,
  SITE_WARM_FIX,
  SITE_WARM_STOP,
  AUD_WARM,
  SITE_WARM,
  LEADS_VSL_STOP,
  SITE_AR_GUSA_STOP,
  B3_DUP_STOP,
  LEADS_B3_TM,
  LEADS_B2_AR,
  SITE_VSL_TM_UP,
  LEADS_VSL_AR,
  LEADS_VSL_TM,
  SITE_VSL_STOP,
  SITE_VSL,
  LEADS_ALL_STOP,
  LEADS_AR_W2_STOP,
  LEADS_TM_W2_STOP,
  LEADS_AR_SWAP_STOP,
  LEADS_NEW_D,
  LEADS_SWAP_STOP,
  LEADS_NEW_B,
  LEADS_NEW_C,
  LEADS_NEW_A,
  // 29.11 ~15:40, George: „la lead form ai gestionat tot cum trebuie?” (his rule of the afternoon: „stinge ce nu merge și fă
  // altele, până merge ceva”): the lead ads above the rule's cost per lead (or with none) paused now, not left to the guard;
  // G6 in both cities and W3 Arad stay. Their places get new ads (the next job)
  { id: 'leads-stop-2026-11-29', act: 'act_4502494523405059', why: 'George: doar reclame bune; oprite cele peste costul pe lead', actions: [
    { campaignId: '120252172269020103', name: 'C360 · TM · HIFU G · W3 Căutăm', status: 'PAUSED', why: 'George 29.11: ce nu merge se oprește (cost pe lead mult peste regulă)' },
    { campaignId: '120252172829850103', name: 'C360 · TM · Liposonix · L1 Căutăm', status: 'PAUSED', why: 'George 29.11: ce nu merge se oprește (cost pe lead mult peste regulă)' },
    { campaignId: '120252172830850103', name: 'C360 · AR · Liposonix · L1 Căutăm', status: 'PAUSED', why: 'George 29.11: ce nu merge se oprește (niciun lead)' },
  ] },
  // 29.11 ~16:10, George: „stinge reclamele pe site”: the two site campaigns of site-g6-2026-11-29 paused (still in Meta's review,
  // nothing spent). Not started again without him
  { id: 'site-g6-stop-2026-11-29', act: 'act_4502494523405059', why: 'George: stinge reclamele pe site', actions: [
    { campaignId: '120252179405810103', name: 'C360 · TM · HIFU G · G6 · site', status: 'PAUSED', why: 'George 29.11: stinge reclamele pe site' },
    { campaignId: '120252179409610103', name: 'C360 · AR · HIFU G · G6 · site', status: 'PAUSED', why: 'George 29.11: stinge reclamele pe site' },
  ] },
  // 29.11 ~15:30, George: „acum haide reclame pe website”, „eu zic că doar ne trebuie reclame mai bune”, „vreau două reclame,
  // una la Arad, una la Timișoara”. On the site, the ad that brings the cheapest leads in both cities today (G6 „Liposucție pe
  // gușă?”, its picture without a price), to the city's HIFU gușă page: the real results, the price, the hour, paid online.
  // No sum in the text: the site's price changes at midnight, when Black Friday ends. In G1's place (stopped at 11:00, George's
  // rule of 29.11: „stinge ce nu merge și fă altele”), within its budget; only 4:5 in the feeds, women 28-64, 7 km
  { id: 'site-g6-2026-11-29', why: 'George: două reclame pe site, una TM, una AR (G6 „Liposucție pe gușă?”, în locul lui G1)', site: {
    pixelId: '2276074362800484', goal: 'purchase', cta: 'BOOK_NOW', ages: [28, 64], placements: ['fb_feed', 'ig_feed'], urlTags: 'c360_ad={{ad.id}}',
    campaigns: [['Timișoara', 'TM', 'TIMIȘOARA', 'timisoara', 50], ['Arad', 'AR', 'ARAD', 'arad', 47]].map(([city, k, up, slug, budget]) => ({
      name: 'C360 · ' + k + ' · HIFU G · G6 · site', utm: 'c360-' + k.toLowerCase() + '-g6-site', city, budget, radiusKm: 7, adsetName: 'C360 · ' + k + ' · HIFU G · G6 · site', ads: [
        { name: 'C360 · ' + k + ' · HIFU G · G6 · site', image: 'lot28-g6b-' + k.toLowerCase() + '.jpg', path: 'tratament-hifu?zona=gusa&oras=' + slug, utmContent: 'g6-liposuctie',
          text: up + '! 📍 Cum să ai o bărbie mai definită fără bisturiu, fără ace și fără zile de recuperare.\n\nBărbia dublă nu ține doar de kilograme: e un strat de grăsime și pielea de sub bărbie, care s-a lăsat. HIFU lucrează sub piele, cu ultrasunete focalizate.\n✅ O singură ședință, fără ace și fără operație\n✅ Te întorci la treburile tale în aceeași zi\n✅ 5,0 pe Google, peste 300 de recenzii\n\n⏰ Avem locuri libere în decembrie, până la sărbători.\n👉 Apasă butonul de mai jos: vezi rezultatele reale și prețul, apoi îți alegi ziua și ora pe centrul360.com.\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['FĂRĂ BISTURIU, FĂRĂ ACE 👉', 'LOCURI LIBERE PÂNĂ LA SĂRBĂTORI ⏰💨', 'ÎȚI ALEGI ORA ONLINE 👉'], description: 'O singură ședință' },
      ] })),
  } },
  // 29.11 ~13:00, George: „nu trebuie neapărat să fie 450… vreau doar reclame care să meargă… ce nu aduce leaduri nu are
  // sens”: G1 „fundal simplu” brought no lead in either city on its first day (TM 23,85 lei, AR 16,14 lei) while G6 and W3
  // brought 5 for 71 lei: both paused, and their budget goes nowhere (450 lei a day is a ceiling, not a target)
  { id: 'g1-stop-2026-11-29', act: 'act_4502494523405059', why: 'G1 fundal simplu: niciun lead în ambele orașe', actions: [
    { campaignId: '120252172270250103', name: 'C360 · TM · HIFU G · G1 test fundal simplu', status: 'PAUSED', why: 'George 29.11: ce nu aduce leaduri se oprește (23,85 lei, 0 leaduri)' },
    { campaignId: '120252172374910103', name: 'C360 · AR · HIFU G · G1 test fundal simplu', status: 'PAUSED', why: 'George 29.11: ce nu aduce leaduri se oprește (16,14 lei, 0 leaduri)' },
  ] },
  LOT28_LIPO,
  // the same cut run left AR G6's ad set (120252172375710103, 46 lei a day) and its ad (120252172375980103) paused too: both on
  { id: 'lot28-ar-g6-on2-2026-11-29', act: 'act_4502494523405059', why: 'AR G6 fără ofertă: setul și reclama porniți', actions: [
    { campaignId: '120252172375710103', name: 'C360 · AR · HIFU G · G6 fără ofertă (setul)', status: 'ACTIVE', why: 'George 28.11: doar 3. 4. 5.' },
    { campaignId: '120252172375980103', name: 'C360 · AR · HIFU G · G6 fără ofertă (reclama)', status: 'ACTIVE', why: 'George 28.11: doar 3. 4. 5.' },
  ] },
  // 28.11 ~01:00: AR G6 „fără ofertă” was made (ad 120252172375980103, texts and picture right) but the run was cut before it
  // switched its campaign on, so it stayed paused; on with the budget George set (46 lei a day, AR 140 in all)
  { id: 'lot28-ar-g6-on-2026-11-29', act: 'act_4502494523405059', why: 'AR G6 fără ofertă: campania rămăsese pe pauză', actions: [
    { campaignId: '120252172375690103', name: 'C360 · AR · HIFU G · G6 fără ofertă', daily: 46, why: 'George 28.11: AR 140 lei/zi pe 3 reclame' },
    { campaignId: '120252172375690103', name: 'C360 · AR · HIFU G · G6 fără ofertă', status: 'ACTIVE', why: 'George 28.11: doar 3. 4. 5.' },
  ] },
  LOT28,
  // 28.11 ~21:05, George: „doar reclame noi punem”: the four old lead campaigns that leads-on-2026-11-28 started at 18:50 UTC
  // (the job ran on the deploy, before its removal went live) paused again at once (0,18 lei spent)
  { id: 'leads-off-2026-11-28', act: 'act_4502494523405059', why: 'George: doar reclame noi, cele vechi oprite din nou', actions: [
    ['120251401215320103', 'TM HIFU G · sezon'], ['120251796512940103', 'TM HIFU G · copertă 50+'],
    ['120251418098280103', 'AR HIFU G · sezon'], ['120251787708750103', 'AR LIPO · copertă revistă'],
  ].map(([campaignId, name]) => ({ campaignId, name, status: 'PAUSED', why: 'George 28.11: doar reclame noi' })) },
  // 28.11 ~12:00, George: „oprește reclamele că nu merg bine”: every ad of ours still running in centru pls (what=live, 10:18:
  // 5 active; the Summitlane accounts spend nothing), all paused. Not started again without him.
  { id: 'stop-all-2026-11-28', act: 'act_4502494523405059', why: 'George: oprește reclamele, nu merg bine', actions: [
    { campaignId: '120252163382960103', name: 'C360 · TM · HIFU Full Face · site', status: 'PAUSED', why: 'George 28.11: oprește reclamele' },
    { campaignId: '120252163439480103', name: 'C360 · AR · HIFU Full Face · site', status: 'PAUSED', why: 'George 28.11: oprește reclamele' },
    { campaignId: '120252119339640103', name: 'C360 · TM · Black Friday · site', status: 'PAUSED', why: 'George 28.11: oprește reclamele' },
    { campaignId: '120252120121800103', name: 'C360 · AR · Black Friday · site', status: 'PAUSED', why: 'George 28.11: oprește reclamele' },
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', status: 'PAUSED', why: 'George 28.11: oprește reclamele' },
  ] },
  // 28.11 ~08:50, George: „alt angle complet diferit bazat pe date... Timișoara și Arad 75 lei per oraș, un creative per
  // campanie, ... un motiv clar să apese pe link”. The data (Reclame → Clasament, 28.11): what the people from the site ads
  // paid for was HIFU Full Face at 510 lei (none of the 145 lei single-zone carts); HIFU pays back most; the 50+ cover did best.
  // So: the whole face, women 35-65+, the reason to tap is the sum on a receipt (1.020, -50%, 510 lei, until Sunday 23:59).
  // One campaign per city, one ad each (its 4:5 and its 9:16), 75 lei a day, the site's Purchase; Meta ends them with the offer
  { id: 'ff-site-2026-11-28', why: 'HIFU Full Face pe site: TM și AR, câte 75 lei pe zi, până duminică la 23:59', site: {
    pixelId: '2276074362800484', goal: 'purchase', cta: 'SHOP_NOW', ages: [35, 65], urlTags: 'c360_ad={{ad.id}}', endTime: '2026-11-29T23:59:00+02:00',
    campaigns: [
      { name: 'C360 · TM · HIFU Full Face · site', utm: 'c360-tm-ff-site', city: 'Timișoara', budget: 75, radiusKm: 8, adsetName: 'Timișoara 8 km · femei 35-65+', ads: [
        { name: "TM · HIFU Full Face · bon", image: "ff-tm-hifu-full-face.jpg", story: "ff-tm-hifu-full-face-story.jpg",
        path: "tratament-hifu?zona=full-face&oras=timisoara", utmContent: 'ff-bon', cta: 'SHOP_NOW',
        text: "TIMIȘOARA! 📍 Efect de lifting pe toată fața, fără bisturiu: 510 lei în loc de 1.020.\n\nPentru doamnele care vor o față mai fermă, nu doar o bărbie mai definită.\n✅ HIFU Full Face: frunte, obraji, linia maxilarului și gât, într-o singură ședință\n✅ Fără ace, fără bisturiu, fără zile de pauză\n✅ 5,0 pe Google, peste 300 de recenzii\n\n⏰ -50% doar până duminică la 23:59. Apoi revine la 1.020 lei.\n👉 Plătești pe centrul360.com și îți alegi ziua.\n\nRezultatele diferă de la o persoană la alta.",
        headlines: ["HIFU PE TOATĂ FAȚA: 510 LEI 👉", "DOAR PÂNĂ DUMINICĂ LA 23:59 ⏰💨", "EFECT DE LIFTING, FĂRĂ BISTURIU 👉"], description: "Plătești online, îți alegi ziua" },
      ] },
      { name: 'C360 · AR · HIFU Full Face · site', utm: 'c360-ar-ff-site', city: 'Arad', budget: 75, radiusKm: 8, adsetName: 'Arad 8 km · femei 35-65+', ads: [
        { name: "AR · HIFU Full Face · bon", image: "ff-ar-hifu-full-face.jpg", story: "ff-ar-hifu-full-face-story.jpg",
        path: "tratament-hifu?zona=full-face&oras=arad", utmContent: 'ff-bon', cta: 'SHOP_NOW',
        text: "ARAD! 📍 Efect de lifting pe toată fața, fără bisturiu: 510 lei în loc de 1.020.\n\nPentru doamnele care vor o față mai fermă, nu doar o bărbie mai definită.\n✅ HIFU Full Face: frunte, obraji, linia maxilarului și gât, într-o singură ședință\n✅ Fără ace, fără bisturiu, fără zile de pauză\n✅ 5,0 pe Google, peste 300 de recenzii\n\n⏰ -50% doar până duminică la 23:59. Apoi revine la 1.020 lei.\n👉 Plătești pe centrul360.com și îți alegi ziua.\n\nRezultatele diferă de la o persoană la alta.",
        headlines: ["HIFU PE TOATĂ FAȚA: 510 LEI 👉", "DOAR PÂNĂ DUMINICĂ LA 23:59 ⏰💨", "EFECT DE LIFTING, FĂRĂ BISTURIU 👉"], description: "Plătești online, îți alegi ziua" },
      ] },
    ] } },
  // 27.11 ~10:05, George: „prelungim până duminică”: -50% on the site until Sunday 29.11 23:59 (api/_lib/shop.js BF.end). The two
  // site campaigns speak of Black Friday -50%: they stop with the offer, at the hourly run after Sunday 23:00 (Romania), never
  // before (notBefore), so no ad promises -50% once the site shows the usual price
  { id: 'bf-site-stop-2026-11-29', act: 'act_4502494523405059', notBefore: '2026-11-29T21:00:00Z', why: 'Black Friday pe site se termină duminică la 23:59', actions: [
    { campaignId: '120252119339640103', name: 'C360 · TM · Black Friday · site', status: 'PAUSED', why: 'oferta -50% se termină duminică 23:59' },
    { campaignId: '120252120121800103', name: 'C360 · AR · Black Friday · site', status: 'PAUSED', why: 'oferta -50% se termină duminică 23:59' },
  ] },
  // 26.11 ~12:30, George: „campaniile cu cel mai mare ROAS, HIFU gușă / Liposonix, rulează?”: by ROAS since 16.10 (Admin →
  // Clasament), the two Liposonix Timișoara with sales back on at their 50 lei a day: stai întinsă v2 (its ad, paused 25.11 by
  // weak-off; a 2.000 lei client came from it: ROAS 21,8) and fără efort (2 clients, 1.770 lei, ROAS 12,2)
  // 26.11 ~17:50, George: the site again tonight, „doar cele mai bune”, 150 lei a day a city, now that the site takes a 49 lei
  // deposit (new clients reached the payment and did not pay the whole treatment): in each Black Friday site campaign only the
  // two ads with the cheapest clicks stay (TM: HIFU Gușă 31 clicks at 2 lei, HIFU Pomeți 10 at 2,4; AR: BioLifting Full Face
  // 8 at 1,8, HIFU Frunte 10 at 2,9), the other v2 ads paused, the budget 150 lei, then the campaign on
  // 27.11 ~01:00, George: „să lăsăm doar cea cu HIFU Gușă aprinsă, 100 lei per oraș”: in each Black Friday site campaign only
  // HIFU Gușă v2 (TM: the one that sold, 510 lei; AR: switched on, it had barely run next to the others), the rest paused,
  // the budget 100 lei a city
  { id: 'bf-site-gusa-only-2026-11-27', act: 'act_4502494523405059', why: 'George: pe site doar HIFU Gușă, 100 lei pe oraș', actions: [
    { campaignId: '120252120123520103', name: 'AR · HIFU Gușă · v2', status: 'ACTIVE', why: 'George: doar HIFU Gușă' },
    { campaignId: '120252120091500103', name: 'TM · HIFU Pomeți · v2', status: 'PAUSED', why: 'George: doar HIFU Gușă' },
    { campaignId: '120252120137790103', name: 'AR · HIFU Frunte · v2', status: 'PAUSED', why: 'George: doar HIFU Gușă' },
    { campaignId: '120252120141970103', name: 'AR · BioLifting Full Face · v2', status: 'PAUSED', why: 'George: doar HIFU Gușă' },
    { campaignId: '120252119339640103', name: 'C360 · TM · Black Friday · site', daily: 100, why: 'George: 100 lei pe oraș' },
    { campaignId: '120252120121800103', name: 'C360 · AR · Black Friday · site', daily: 100, why: 'George: 100 lei pe oraș' },
  ] },
  // the first copy's HIFU Full Face (v1, made before the v2 copy, left out of bf-site-v1-off): not among George's best four
  { id: 'bf-site-best-ff-off-2026-11-26', act: 'act_4502494523405059', why: 'Black Friday pe site: doar cele mai bune 4', actions: [
    { campaignId: '120252119914370103', name: 'TM · HIFU Full Face · alb (v1)', status: 'PAUSED', why: 'nu e printre cele mai bune' },
  ] },
  { id: 'bf-site-best-2026-11-26', act: 'act_4502494523405059', why: 'George: site-ul din nou, doar cele mai bune, 150 lei pe oraș', actions: [
    ...[['120252120000310103', 'TM · HIFU Gât · v2'], ['120252120091190103', 'TM · HIFU Contur · v2'], ['120252120092360103', 'TM · HIFU Frunte · v2'], ['120252120093170103', 'TM · HIFU Full Face · v2'],
      ['120252120095230103', 'TM · BioLifting Full Face · v2'], ['120252120099900103', 'TM · Red Sculpt Abdomen · v2'], ['120252120103120103', 'TM · Red Sculpt Coapse · v2'], ['120252120109830103', 'TM · Red Sculpt Brațe · v2'],
      ['120252120118000103', 'TM · Toate tratamentele · lista · v2'], ['120252120121050103', 'TM · Toate tratamentele · față și corp · v2'],
      ['120252120123520103', 'AR · HIFU Gușă · v2'], ['120252120126460103', 'AR · HIFU Gât · v2'], ['120252120129000103', 'AR · HIFU Contur · v2'], ['120252120132800103', 'AR · HIFU Pomeți · v2'],
      ['120252120139910103', 'AR · HIFU Full Face · v2'], ['120252120145180103', 'AR · Red Sculpt Abdomen · v2'], ['120252120147440103', 'AR · Red Sculpt Coapse · v2'], ['120252120149350103', 'AR · Red Sculpt Brațe · v2'],
      ['120252120151230103', 'AR · Toate tratamentele · lista · v2'], ['120252120153330103', 'AR · Toate tratamentele · față și corp · v2']]
      .map(([id, name]) => ({ campaignId: id, name, status: 'PAUSED', why: 'nu e printre cele mai bune' })),
    { campaignId: '120252119339640103', name: 'C360 · TM · Black Friday · site', daily: 150, why: 'George: 150 lei pe oraș' },
    { campaignId: '120252120121800103', name: 'C360 · AR · Black Friday · site', daily: 150, why: 'George: 150 lei pe oraș' },
    { campaignId: '120252119339640103', name: 'C360 · TM · Black Friday · site', status: 'ACTIVE', why: 'HIFU Gușă și HIFU Pomeți' },
    { campaignId: '120252120121800103', name: 'C360 · AR · Black Friday · site', status: 'ACTIVE', why: 'BioLifting Full Face și HIFU Frunte' },
  ] },
  { id: 'lipo-roas-back-2026-11-26', act: 'act_4502494523405059', why: 'George: Liposonix cu ROAS mare, pornit', actions: [
    { campaignId: '120252015089890103', name: 'TM LIPO · stai întinsă v2 (reclama)', status: 'ACTIVE', why: 'ROAS 21,8: o clientă de 2.000 lei' },
    { campaignId: '120251505897650103', name: 'TM LIPO · fără efort', status: 'ACTIVE', why: 'ROAS 12,2: 2 cliente, 1.770 lei' },
  ] },
  // 26.11 ~12:00, George: „n-au mers deloc reclamele (Black Friday pe site, oprite de el), pune iară pe leaduri ce a funcționat”:
  // the two lead campaigns with the most bookings and clients of the last 2 weeks in Timișoara back on, at their 75 lei a day
  // (HIFU G sezon: 56 leads at 11 lei, 24 bookings, 13 clients; the iPad video: 23 leads, 12 bookings, 3 clients)
  { id: 'leads-back-2026-11-26', act: 'act_4502494523405059', why: 'George: înapoi pe leaduri, ce a mers', actions: [
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'ACTIVE', why: '56 leaduri la 11 lei, 13 cliente în 2 săptămâni' },
    { campaignId: '120251585544900103', name: 'TM VIDEO · HIFU gușă · iPad', status: 'ACTIVE', why: '23 leaduri, 12 programări, 3 cliente în 2 săptămâni' },
  ] },
  // 26.11 ~01:30, George: the copy in his structure (the city, the offer, 3 bullets, the urgency, the CTA with the site; 3 titles in
  // capitals: 👉, ⏰💨 and one more): the ads are made again as „· v2” in the same ad sets; the 5 of the first copy paused
  { id: 'bf-site-v1-off-2026-11-26', act: 'act_4502494523405059', why: 'Black Friday: reclamele cu prima copie înlocuite', actions: [
    { campaignId: '120252119342120103', name: 'TM · HIFU Gușă · alb (v1)', status: 'PAUSED', why: 'copia nouă' },
    { campaignId: '120252119403650103', name: 'TM · HIFU Gât · alb (v1)', status: 'PAUSED', why: 'copia nouă' },
    { campaignId: '120252119488920103', name: 'TM · HIFU Contur · alb (v1)', status: 'PAUSED', why: 'copia nouă' },
    { campaignId: '120252119837450103', name: 'TM · HIFU Pomeți · alb (v1)', status: 'PAUSED', why: 'copia nouă' },
    { campaignId: '120252119912520103', name: 'TM · HIFU Frunte · alb (v1)', status: 'PAUSED', why: 'copia nouă' },
  ] },
  { id: 'bf-site-2026-11-25', why: 'Black Friday pe site: TM și AR, câte 12 reclame, 300 lei/zi pe oraș', site: {
    // „Cumpără acum” (25.11 ~00:00: Meta refused BOOK_NOW on a sales ad with the 4:5 and the story in one ad)
    pixelId: '2276074362800484', sharePixel: '1107600260509887', goal: 'purchase', cta: 'SHOP_NOW', ages: [30, 65], urlTags: 'c360_ad={{ad.id}}',
    campaigns: BF_SITE } },
  // 25.11 ~23:30, George: „lasă-le numai pe cele care funcționează acum: cost pe lead, leaduri constante, influență asupra
  // calendarului”; 7 days: these two bring few bookings (sezon v2: 7 leads, 1 booking; copertă 40+: 24 lei a lead)
  { id: 'old-weak-off-2026-11-25', act: 'act_4502494523405059', why: 'George: rămân doar reclamele vechi care umplu calendarul', actions: [
    { campaignId: '120252019815200103', name: 'TM HIFU G · sezon v2', status: 'PAUSED', why: '7 leaduri, 1 programare în 7 zile' },
    { campaignId: '120251796515140103', name: 'TM HIFU G · copertă 40+', status: 'PAUSED', why: '24 lei pe lead, 1 programare' },
  ] },
  // 25.11 evening, George: „da, oprește-le pe amândouă”: the card ad „fiecare card” (0 leads, in both card campaigns) and
  // TM LIPO · stai întinsă v2 (1 lead, 0 bookings in 2 days); the ads themselves, the rest of their campaigns as they are
  { id: 'weak-off-2026-11-25', act: 'act_4502494523405059', why: 'George: oprite reclamele slabe', actions: [
    { campaignId: '120252015089890103', name: 'TM LIPO · stai întinsă v2 (reclama)', status: 'PAUSED', why: 'George: 1 lead, 0 programări în 2 zile' },
  ] },
  { id: 'card-fiecare-off-2026-11-25', act: 'act_989208510351291', why: 'George: oprită reclama „fiecare card”', actions: [
    { campaignId: '120250732826060149', name: 'C360 · TM · Card · fiecare card · formular (reclama)', status: 'PAUSED', why: 'George: 0 leaduri' },
    { campaignId: '120250732739980149', name: 'C360 · TM · Card · fiecare card · site (reclama)', status: 'PAUSED', why: 'George: 0 rezultate' },
  ] },
  // 25.11 ~00:00: the Elysion Pro ad set's hint „Aesthetics” matched Meta's philosophy interest „Estetică (filosofie)”: taken
  // out, the other hints, the budget and the rest of the ad set as they are
  { id: 'elysion-hint-fix-2026-11-25', why: 'Elysion Pro: interesul greșit „Estetică (filosofie)” scos', dropInterests: {
    adsetId: '120252100284540103', campaignName: 'C360 · Vânzare laser Elysion Pro · formular', ids: ['6003110046272'] } },
  // 24.11, George: „da publică, 100 lei pe zi” (the Elysion Pro laser for sale to salons, ELYSION above)
  ELYSION,
  // 24.11 ~16:40, George: „nu mai tratament faciale, stinge-le pe alea”
  { id: 'facial-off-2026-11-24', act: 'act_4502494523405059', why: 'George: fără tratamente faciale', actions: [
    { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', status: 'PAUSED', why: 'George: nu mai tratamente faciale' },
  ] },
  // 24.11 ~15:45, George: „am reconectat celălalt cont… hai să aducem leaduri multe multe, plin plin plin”, 450 lei/zi:
  // the proven campaigns of the old account „centru pls” (16.10-21.11: most women who came and became clients) on again,
  // as they were (their forms), 75 lei/day each; their twins in the connected account go off so the two don't bid
  // against each other for the same women (the card campaigns stay)
  { id: 'old-winners-on-2026-11-24', act: 'act_4502494523405059', why: 'Contul centru pls: reclamele dovedite pornite, 75 lei/zi fiecare (450 lei/zi)', actions: [
    ['120251401215320103', 'TM HIFU G · sezon'], ['120251418278340103', 'TM RESTART · fără ace'], ['120251796512940103', 'TM HIFU G · copertă 50+'],
    ['120251585544900103', 'TM VIDEO · HIFU gușă · iPad'], ['120251418156000103', 'tm vid 3 lipo 09.09 - copie'], ['120251418133050103', 'AR HIFU G · sezon'],
  ].flatMap(([campaignId, name]) => [{ campaignId, name, daily: 75, why: 'George: 450 lei/zi pe cele dovedite' }, { campaignId, name, status: 'ACTIVE', why: 'George: leaduri multe, din contul care ne cunoaște' }]) },
  { id: 'new-twins-off-2026-11-24', act: 'act_989208510351291', why: 'Contul nou: dublurile reclamelor pornite în centru pls oprite (cardurile rămân)', actions: [
    { campaignId: '120250715944510149', name: 'C360 · TM · HIFU G · sezon', status: 'PAUSED', why: 'dublura din centru pls rulează' },
    { campaignId: '120250718340060149', name: 'C360 · AR · HIFU G · sezon (2)', status: 'PAUSED', why: 'dublura din centru pls rulează' },
    { campaignId: '120250730157610149', name: 'C360 · AR · HIFU G · caz 16', status: 'PAUSED', why: 'HIFU gușă Arad rulează din centru pls' },
    { campaignId: '120250730080520149', name: 'C360 · TM · Liposonix · caz 05', status: 'PAUSED', why: 'Liposonix TM rulează din centru pls' },
  ] },
  // 23.11 ~23:30, George: the card's new form for Timișoara (its campaign CARD_FORM held above until George says go)
  CARD_FORM_TM,
  // 24.11 ~02:00, George: „da, pornește campania pe formular”
  CARD_FORM,
  // 23.11 ~23:20, George: go (traffic, 3 ads, per-ad tags)
  CARD_SITE,
  // 23.11 ~22:55, George changed the card campaigns (only TM, 100 lei, men and women, the home page) after the first
  // version had already made „C360 · TM · Card · site” (two ads, to the card page): it goes off at once; the new one comes
  // from CARD_SITE above once George says go
  { id: 'card-site-v1-off-2026-11-23', why: 'Prima versiune a campaniei cardului (TM, pagina cardului) oprită', actions: [
    { campaignId: '120250732165590149', name: 'C360 · TM · Card · site (v1)', status: 'PAUSED', why: 'George a schimbat campania: doar TM, 100 lei, prima pagină' },
  ] },
  // 23.11 ~19:50, George: no HIFU gât result on a HIFU gușă ad: the AR campaign with case 24 goes off at once, and is made
  // again with case 16 (HIFU gușă, from the approved set) under „ARAD”, the words about gușă; same audience, lookalike, 50 lei
  { id: 'ar-caz24-off-2026-11-23', why: 'HIFU gușă AR: reclama cu cazul 24 (HIFU gât) oprită', actions: [
    { campaignId: '120250730029690149', name: 'C360 · AR · HIFU G · caz 24', status: 'PAUSED', why: 'George: fără HIFU gât pe o reclamă de HIFU gușă' },
  ] },
  { id: 'ar-caz16-2026-11-23', why: 'HIFU gușă AR refăcută cu cazul 16, 50 lei/zi', site: {
    cta: 'SIGN_UP', ages: [28, 64],
    campaigns: [
      { name: 'C360 · AR · HIFU G · caz 16', city: 'Arad', radiusKm: 7, budget: 50, formId: '2726705401061098', like: '120250718340060149', lal: 'lal-clientele-2026-11-23', adsetName: 'C360 · AR · HIFU G · caz 16', ads: [
        { name: 'C360 · AR · HIFU G · caz 16', image: 'rezultate-ar-gusa-16.jpg',
          text: 'ARAD! Cum să ai o bărbie mai definită în poze, fără ace și fără operație, chiar dacă ai încercat deja de toate.\n\n' +
            '✅ Poza e reală: aceeași persoană, înainte și după HIFU gușă, la noi în clinică.\n' +
            '✅ HIFU: ultrasunete care strâng pielea de sub bărbie. Te întorci la treburile tale în aceeași zi.\n' +
            '✅ 5,0 pe Google, din peste 300 de recenzii.\n\n' +
            'HIFU gușă în Arad: 190 lei în loc de 290.\n\n' +
            '⏰ Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\n' +
            '👉 Completează formularul și îți scriem noi pe WhatsApp.\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['BĂRBIE MAI DEFINITĂ, FĂRĂ OPERAȚIE 👉', 'MAI E PUȚIN PÂNĂ PE 24 DECEMBRIE ⏰💨', 'HIFU GUȘĂ ÎN ARAD: 190 LEI 👉'], description: '5,0 pe Google, peste 300 de recenzii' },
      ] },
    ] } },
  // 23.11 ~19:00, George: „pune-le pe toate 4 live”: four lead-form campaigns of one ad each, 50 lei a day, the audience of
  // the running winners copied exactly (TM: „C360 · TM · HIFU G · sezon”, AR: „C360 · AR · HIFU G · sezon (2)”), women only,
  // with the clients' lookalike where it leaves enough people; the picture: a real case of the homepage, untouched, under
  // the city's name (brand_asset/ads/); HIFU gușă into the HIFU site forms, Liposonix TM into its simple form's site copy
  { id: 'four-cases-2026-11-23', why: 'Patru campanii noi pe formular (cazurile 16, 02, 24, 05), 50 lei/zi fiecare', site: {
    cta: 'SIGN_UP', ages: [28, 64],
    campaigns: [
      { name: 'C360 · TM · HIFU G · caz 16', city: 'Timișoara', radiusKm: 7, budget: 50, formId: '1649159630586598', like: '120250715944510149', lal: 'lal-clientele-2026-11-23', adsetName: 'C360 · TM · HIFU G · caz 16', ads: [
        { name: 'C360 · TM · HIFU G · caz 16', image: 'rezultate-tm-gusa.jpg',
          text: 'TIMIȘOARA! Cum să ai un profil mai definit, fără ace și fără operație, chiar dacă până acum cremele și exercițiile n-au ajutat.\n\n' +
            '✅ Rezultatul din poză e real, făcut la noi în clinica din Timișoara.\n' +
            '✅ HIFU: ultrasunete care strâng pielea de sub bărbie, într-o singură ședință.\n' +
            '✅ HIFU gușă la 190 lei în loc de 290.\n\n' +
            '⏰ Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\n' +
            '👉 Completează formularul și îți scriem noi pe WhatsApp.\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['PROFIL MAI DEFINIT, FĂRĂ OPERAȚIE 👉', 'DE PÂNĂ LA 3 ORI MAI MULT, PÂNĂ PE 24 DECEMBRIE ⏰💨', 'HIFU GUȘĂ: 190 LEI ÎN LOC DE 290 👉'], description: '5,0 pe Google, peste 300 de recenzii' },
      ] },
      { name: 'C360 · TM · HIFU G · caz 02', city: 'Timișoara', radiusKm: 7, budget: 50, formId: '1649159630586598', like: '120250715944510149', lal: 'lal-clientele-2026-11-23', adsetName: 'C360 · TM · HIFU G · caz 02', ads: [
        { name: 'C360 · TM · HIFU G · caz 02', image: 'rezultate-tm-gusa-02.jpg',
          text: 'TIMIȘOARA! Cum să ai bărbia și gâtul mai definite fără operație, chiar dacă ai crezut că doar bisturiul mai poate ajuta.\n\n' +
            '✅ Poza e reală: aceeași persoană, înainte și după HIFU, la noi în clinica din Timișoara.\n' +
            '✅ Fără ace și fără pauză. Te întorci la treburile tale în aceeași zi.\n' +
            '✅ 5,0 pe Google, din peste 300 de recenzii.\n\n' +
            'HIFU gușă: 190 lei în loc de 290.\n\n' +
            '⏰ Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\n' +
            '👉 Lasă-ne numărul în formular și îți scriem noi pe WhatsApp.\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['BĂRBIE MAI DEFINITĂ, FĂRĂ ACE 👉', 'DOAR PÂNĂ PE 24 DECEMBRIE ⏰💨', '190 LEI ÎN LOC DE 290 👉'], description: 'Consultația e gratuită' },
      ] },
      { name: 'C360 · AR · HIFU G · caz 24', city: 'Arad', radiusKm: 7, budget: 50, formId: '2726705401061098', like: '120250718340060149', lal: 'lal-clientele-2026-11-23', adsetName: 'C360 · AR · HIFU G · caz 24', ads: [
        { name: 'C360 · AR · HIFU G · caz 24', image: 'rezultate-ar-gat.jpg',
          text: 'ARAD! Cum să ai un gât mai neted și o bărbie mai definită, fără ace și fără operație, chiar dacă ai crezut că pielea lăsată nu se mai strânge.\n\n' +
            '✅ Poza e reală, făcută la noi în clinica din Arad.\n' +
            '✅ HIFU: ultrasunete care strâng pielea. Te întorci la treburile tale în aceeași zi.\n' +
            '✅ 5,0 pe Google, din peste 300 de recenzii.\n\n' +
            'HIFU gușă în Arad: 190 lei în loc de 290.\n\n' +
            '⏰ Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\n' +
            '👉 Completează formularul și îți scriem noi pe WhatsApp.\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['GÂT MAI NETED, FĂRĂ OPERAȚIE 👉', 'MAI E PUȚIN PÂNĂ PE 24 DECEMBRIE ⏰💨', 'HIFU GUȘĂ ÎN ARAD: 190 LEI 👉'], description: '5,0 pe Google, peste 300 de recenzii' },
      ] },
      { name: 'C360 · TM · Liposonix · caz 05', city: 'Timișoara', radiusKm: 7, budget: 50, formJob: 'form-site-lipo-tm-2026-11-23', like: '120250715944510149', lal: 'lal-clientele-2026-11-23', adsetName: 'C360 · TM · Liposonix · caz 05', ads: [
        { name: 'C360 · TM · Liposonix · caz 05', image: 'rezultate-tm-solduri.jpg',
          text: 'TIMIȘOARA! Cum să ai o talie mai definită fără operație și fără diete stricte, chiar dacă sala nu te-a ajutat până acum.\n\n' +
            '✅ Poza e reală, făcută la noi în clinica din Timișoara.\n' +
            '✅ Stai întinsă, iar ultrasunetele Liposonix lucrează pe grăsimea de pe șolduri. Tu nu faci niciun efort.\n' +
            '✅ 2 zone la preț de una: 640 lei în loc de 1.280.\n\n' +
            '⏰ Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\n' +
            '👉 Completează formularul și îți scriem noi pe WhatsApp.\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['TALIE MAI DEFINITĂ, FĂRĂ OPERAȚIE 👉', 'DE PÂNĂ LA 3 ORI MAI MULT, PÂNĂ PE 24 DECEMBRIE ⏰💨', '2 ZONE LA PREȚ DE UNA 👉'], description: '5,0 pe Google, peste 300 de recenzii' },
      ] },
    ] } },
  // 23.11 ~19:00, George („pune-le pe toate 4 live”, the lookalike „la toate”): lookalikes of „C360 · Clientele noastre”
  // (the clinic's clients and the Transformarea 360 list), Romania, 1 to 10%; each new campaign takes the smallest one that
  // still reaches enough people in its city, or none
  { id: 'lal-clientele-2026-11-23', why: 'Publicuri asemănătoare clientelor noastre (România, 1-10%)', lookalike: {
    origin: '120250716547410149', country: 'RO', ratios: [1, 2, 3, 5, 10], name: 'C360 · Asemănător RO {p}% · Clientele noastre' } },
  // 23.11, George: Liposonix TM back on a simple lead form, ending like the HIFU ones (on the site's home page): the form the
  // old Liposonix TM campaigns used (Lipo 640 · Timișoara) copied as it is, only the ending; registered with the same offer
  // and city, so its leads get the same WhatsApp
  { id: 'form-site-lipo-tm-2026-11-23', why: 'Finalul formularului Liposonix TM duce pe site', formSite: {
    formId: '1471161508313617', name: 'Lipo 640 · Timișoara · site',
    page: { title: '⚠️ ÎNCĂ NU AI TERMINAT!', body: 'Mai ai un pas 👇 Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.', button_type: 'VIEW_WEBSITE', button_text: 'VEZI MAI MULTE 👉',
      website_url: 'https://www.centrul360.com/?utm_source=facebook&utm_medium=leadform&utm_campaign=liposonix-tm' } } },
  // 23.11 ~18:00, George: the brand reel „Nu promitem. Îți arătăm.” (Conținut, the clean video: no music, only real cases
  // of the clinic, untouched) as the site's ad, in place of „Rezultate · site”: two campaigns, TM and AR, Purchase on the
  // site's pixel, women 25-64, 50 lei a day each, one video ad each to the home page (api/_lib/meta-ads.js videoUpload)
  { id: 'reel-aratam-site-2026-11-23', why: 'Reelul „Nu promitem. Îți arătăm.” spre site: TM și AR, câte o reclamă, 50 lei/zi', site: {
    pixelId: '2276074362800484', cta: 'LEARN_MORE', ages: [25, 64],
    campaigns: ['TM', 'AR'].map((k) => ({ name: 'C360 · ' + k + ' · Reel Nu promitem · site', utm: 'reel-aratam-' + k.toLowerCase(), city: k === 'TM' ? 'Timișoara' : 'Arad', budget: 50, ads: [
      { name: k + ' · Reel Nu promitem · site', video: REEL_ARATAM,
        text: (k === 'TM' ? 'TIMIȘOARA' : 'ARAD') + '! Cum să alegi un tratament fără operație și fără ace, chiar dacă ai auzit deja prea multe promisiuni.\n\n' +
          'Noi nu promitem. Îți arătăm.\n\n' +
          '✅ Fiecare caz din video e real, fotografiat la noi în clinică, înainte și după.\n' +
          '✅ 5,0 pe Google, din peste 300 de recenzii.\n' +
          '✅ Cu Cardul de Sărbători plătești 990 lei și primești 2.500 lei în tratamente.\n\n' +
          '⏰ Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\n' +
          '👉 Intră pe site și vezi toate ofertele:\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.',
        headlines: ['NU PROMITEM. ÎȚI ARĂTĂM 👉', 'DE PÂNĂ LA 3 ORI MAI MULT, PÂNĂ PE 24 DECEMBRIE ⏰💨', 'PLĂTEȘTI 990 LEI, PRIMEȘTI 2.500 LEI 👉'], description: '5,0 pe Google, peste 300 de recenzii' },
    ] })) } },
  // 23.11 ~17:50, George: „stinge toate cele pe achiziție și lead filter” (the reel „Nu promitem. Îți arătăm.” takes the
  // site's place, TM and AR); the two HIFU gușă „sezon” lead-form campaigns stay on (his answer)
  { id: 'stop-site-lf-2026-11-23', why: 'George: oprite toate cele pe achiziție și lead filter', actions: [
    { campaignId: '120250723824760149', name: 'TM · Rezultate · site · Liposonix șolduri', status: 'PAUSED', why: 'George' },
    { campaignId: '120250724045060149', name: 'TM · Rezultate · site · HIFU gât', status: 'PAUSED', why: 'George' },
    { campaignId: '120250724049700149', name: 'AR · Rezultate · site · Liposonix șolduri', status: 'PAUSED', why: 'George' },
    { campaignId: '120250724053080149', name: 'AR · Rezultate · site · HIFU gât', status: 'PAUSED', why: 'George' },
    { campaignId: '120250724015450149', name: 'AR · LF · Liposonix șolduri', status: 'PAUSED', why: 'George' },
  ] },
  // 23.11 10:47: my duplicate job (removed) ran next to site-results-dupes and paused the other TM HIFU gât copy too, so TM
  // had no HIFU gât ad left; that copy goes back on (AR was paused by both, the same ad: nothing to undo there)
  { id: 'site-results-undo-2026-11-23', why: 'Rezultate · site TM: reclama HIFU gât pornită la loc', actions: [
    { campaignId: '120250724045060149', name: 'C360 · TM · Rezultate · site · HIFU gât', status: 'ACTIVE', why: 'oprită din greșeală, a doua oprire a dublurii' },
  ] },
  // 23.11: the v3 run of „Rezultate · site” left the HIFU gât ad twice in each campaign (a retried step); one of each goes
  // off so each campaign has its 2 ads (Liposonix șolduri and HIFU gât), as George asked
  { id: 'site-results-dupes-2026-11-23', why: 'Reclama HIFU gât apărea de două ori în fiecare campanie Rezultate · site', actions: [
    { campaignId: '120250723826580149', name: 'TM · HIFU gât · caz 24 (dublură)', status: 'PAUSED', why: 'dublură' },
    { campaignId: '120250724167180149', name: 'AR · HIFU gât · caz 24 (dublură)', status: 'PAUSED', why: 'dublură' },
  ] },
  // 23.11, George: Liposonix in Arad, into the lead filter. The Arad abdomen-talie lead-filter form still ended on WhatsApp,
  // so it's copied as it is (questions, packages, privacy; registered with the same kind, zone and city, so its leads get
  // the same package messages), only the ending on the home page; then one campaign of one ad (the Arad name over case 05,
  // the real Liposonix șolduri result of the homepage), 50 lei a day, women 28-64, Arad 7 km, into the copy; „C360 · AR ·
  // HIFU G · sezon” goes off once it's made, so the day's total stays the same (its twin „(2)” keeps running)
  { id: 'form-home-lf-abdomen-ar-2026-11-23', why: 'Finalul formularului lead filter abdomen-talie Arad duce pe site', formSite: {
    formId: '1652022543051105', name: 'Lead filter · Abdomen și talie · Arad · site',
    page: { title: '⚠️ ÎNCĂ NU AI TERMINAT!', body: 'Mai ai un pas 👇 Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.', button_type: 'VIEW_WEBSITE', button_text: 'VEZI MAI MULTE 👉',
      website_url: 'https://www.centrul360.com/?utm_source=facebook&utm_medium=leadform&utm_campaign=lf-lipo-ar' } } },
  { id: 'lf-lipo-ar-2026-11-23', why: 'Liposonix Arad în lead filter (50 lei/zi), HIFU gușă AR sezon oprită', site: {
    cta: 'SIGN_UP', ages: [28, 64],
    campaigns: [{ name: 'C360 · AR · LF · Liposonix', city: 'Arad', radiusKm: 7, budget: 50, formJob: 'form-home-lf-abdomen-ar-2026-11-23', ads: [
      { name: 'AR · LF · Liposonix șolduri · caz 05', image: 'rezultate-ar-solduri.jpg',
        text: 'ARAD! Cum să ai o talie mai definită fără operație, chiar dacă dietele și sala nu te-au ajutat până acum.\n\n' +
          '✅ O singură ședință de Liposonix. Poza e reală, făcută la noi în clinică.\n' +
          '✅ Fără diete stricte. Stai întinsă, iar ultrasunetele lucrează pe grăsimea de pe șolduri și talie.\n' +
          '✅ 2 zone la preț de una: 640 lei în loc de 1.280, de Black Friday.\n\n' +
          'Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.\n\n' +
          '👉 Completează formularul și vezi ce plan ți se potrivește.\ncentrul360.com\n\nRezultatele diferă de la o persoană la alta.',
        headlines: ['TALIE MAI DEFINITĂ, FĂRĂ OPERAȚIE 👉', '2 ZONE LA PREȚ DE UNA, DE BLACK FRIDAY ⏰💨', 'VEZI CE PLAN ȚI SE POTRIVEȘTE 👉'], description: '5,0 pe Google, peste 300 de recenzii' },
    ] }],
    pauseAfter: [{ campaignId: '120250718332580149', name: 'C360 · AR · HIFU G · sezon', why: 'oprită ca totalul pe zi să rămână același (Liposonix AR în lead filter)' }] } },
  // 23.11 ~01:30, George („cu pixel configurat”, the account is only Centrul360's now): the site's pixel was never shared
  // with this ad account (Meta: „Contul nu are acces la pixel”, 1815045), so the 2 campaigns made at 01:18 can't run and
  // can't be fixed (Meta: make them again from scratch). The pixel shared once (as api/_lib/pixel-share.js, the pixel's
  // business Mellon Vision); if Meta refuses, the job stops there with Meta's words (no blind retries); if it works, the
  // same 2 campaigns made again, then the 2 broken ones paused. 01:30, George: only the two best
  // cases, 05 and 24, in both cities (SITE_CAMPAIGNS)
  // 23.11 ~02:30, George: Mellon Vision is now a partner on the ad account (v2 was refused at 02:18: „the business 1107600260509887
  // must have access to both the pixel and the ad account”, 200/1784039); v3 is the same job again
  { id: 'site-results-v3-2026-11-23', why: 'Pixelul partajat cu contul și rezultatele reale refăcute (TM și AR, câte 2 reclame, 50 lei/zi)', site: {
    pixelId: '2276074362800484', sharePixel: '1107600260509887', cta: 'LEARN_MORE', ages: [25, 64], campaigns: SITE_CAMPAIGNS,
    pauseAfter: [{ campaignId: '120250718543790149', name: 'C360 · TM · Rezultate · site (fără pixel)' }, { campaignId: '120250718631180149', name: 'C360 · AR · Rezultate · site (fără pixel)' }] } },
  { id: 'site-results-v2-2026-11-23', why: 'Pixelul partajat cu contul și rezultatele reale refăcute (TM și AR, câte 2 reclame, 50 lei/zi)', site: {
    pixelId: '2276074362800484', sharePixel: '1107600260509887', cta: 'LEARN_MORE', ages: [25, 64], campaigns: SITE_CAMPAIGNS,
    pauseAfter: [{ campaignId: '120250718543790149', name: 'C360 · TM · Rezultate · site (fără pixel)' }, { campaignId: '120250718631180149', name: 'C360 · AR · Rezultate · site (fără pixel)' }] } },
  // 23.11, George: two campaigns of real results to the home page (Purchase on the site's pixel), 50 lei a day each, women
  // only, the button „Află mai multe”: Timișoara with cases 16 and 05, Arad with cases 24 and 11 (the homepage's approved
  // cases, untouched, under the city's name). The pictures: brand_asset/ads/rezultate-*.jpg. Made once (api/_lib/ads-once.js
  // `site`): the first ad makes the campaign and its ad set, the second joins that ad set; each step written down at once.
  { id: 'site-results-2026-11-23', why: 'Rezultate reale spre prima pagină: TM și AR, câte 2 reclame, 50 lei/zi', site: {
    pixelId: '2276074362800484', cta: 'LEARN_MORE', ages: [25, 64],
    campaigns: SITE_CAMPAIGNS } },
  // 23.11 ~00:20, the first copy (1713044987053623) was made with a draft ending, before George's final words; the final
  // one: copied from it as it is, only the ending in George's words; every C360 ad on the first copy or on the old WhatsApp
  // form moves to it, the template too, and the draft copy is archived once no ad sends into it
  // (v2 was refused by Meta at 00:32 and 01:18; v3: another name, Meta keeps a form's name unique on the Page)
  { id: 'form-home-hifu-tm-v3-2026-11-23', why: 'Finalul formularului HIFU gușă TM, în cuvintele lui George', formSite: {
    formId: '1713044987053623', name: 'HIFU Gușă 190 · Timișoara · site 2', moveFrom: ['1713044987053623', '1604290084129939'], archive: '1713044987053623',
    page: { title: '⚠️ ÎNCĂ NU AI TERMINAT!', body: 'Mai ai un pas 👇 Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.', button_type: 'VIEW_WEBSITE', button_text: 'VEZI MAI MULTE 👉',
      website_url: 'https://www.centrul360.com/?utm_source=facebook&utm_medium=leadform&utm_campaign=hifu-gusa-tm' } } },
  { id: 'form-template-home-v2-2026-11-23', why: 'Formularele noi se termină pe site, în cuvintele lui George', template: {
    ending: { title: '⚠️ ÎNCĂ NU AI TERMINAT!', body: 'Mai ai un pas 👇 Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.' },
    cta: { type: 'VIEW_WEBSITE', text: 'VEZI MAI MULTE 👉', url: 'https://www.centrul360.com/?utm_source=facebook&utm_medium=leadform' } } },
  // 23.11, George: „ACUM ÎN RECLAME FIECARE FINAL DE FORMULAR VREAU SĂ DUCĂ PE SITE, PE HOMEPAGE”. A published form can't
  // change: HIFU Gușă 190 · Timișoara is copied as it is (questions, answers, privacy, language, title of the questions
  // page), only its ending now sends her to the home page; the running ad moves to the copy (same texts, same picture)
  { id: 'form-home-hifu-tm-2026-11-23', why: 'Finalul formularului duce pe site: HIFU gușă TM', formSite: {
    formId: '1604290084129939', name: 'HIFU Gușă 190 · Timișoara · site', adId: '120250715948280149', campaign: 'C360 · TM · HIFU G · sezon',
    page: { title: '⚠️ ÎNCĂ NU AI TERMINAT!', body: 'Mai ai un pas 👇 Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.', button_type: 'VIEW_WEBSITE', button_text: 'VEZI MAI MULTE 👉',
      website_url: 'https://www.centrul360.com/?utm_source=facebook&utm_medium=leadform&utm_campaign=hifu-gusa-tm' } } },
  // 23.11, George: every HIFU gușă campaign sends into the site form; Arad gets its twin (the same questions and ending,
  // Arad's routing), so an Arad HIFU gușă campaign can use it
  { id: 'form-home-hifu-ar-2026-11-23', why: 'Finalul formularului duce pe site: HIFU gușă Arad', formSite: {
    formId: '1532605858616346', name: 'HIFU Gușă 190 · Arad · site', moveFrom: ['1532605858616346'],
    page: { title: '⚠️ ÎNCĂ NU AI TERMINAT!', body: 'Mai ai un pas 👇 Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.', button_type: 'VIEW_WEBSITE', button_text: 'VEZI MAI MULTE 👉',
      website_url: 'https://www.centrul360.com/?utm_source=facebook&utm_medium=leadform&utm_campaign=hifu-gusa-ar' } } },
  // 23.11, George: every new form ends the same way, on the home page (Formulare → Setări formulare)
  { id: 'form-template-home-2026-11-23', why: 'Formularele noi se termină pe site', template: {
    ending: { title: '⚠️ ÎNCĂ NU AI TERMINAT!', body: 'Mai ai un pas 👇 Până pe 24 decembrie, ce plătești acum valorează de până la 3 ori mai mult în tratamente. După, revine la normal.' },
    cta: { type: 'VIEW_WEBSITE', text: 'VEZI MAI MULTE 👉', url: 'https://www.centrul360.com/?utm_source=facebook&utm_medium=leadform' } } },
  // 21.11 ~20:45, George: always „Plătești 990 lei” first, then „Primești 2.500 lei”: the A6 ads with the reversed
  // order go off (their corrected v2 is already live in the same ad sets)
  { id: 'card-a6-order-2026-11-21', why: 'Întâi ce plătești, apoi ce primești: A6 cu ordinea inversă se oprește', actions: [
    { campaignId: '120260600117080112', name: 'CARD · FORM · A6_valoare (ordinea inversă)', status: 'PAUSED', why: 'înlocuită de A6 v2' },
    { campaignId: '120260600831800112', name: 'CARD · VÂNZARE · HOME · A6_valoare (ordinea inversă)', status: 'PAUSED', why: 'înlocuită de A6 v2' },
  ] },
  // 21.11 ~19:00, George: the card ads' destination is the home page: the 4 sales ads to /card-sarbatori go off, the same
  // 4 to the home page (already live in the same ad set) take their place
  { id: 'card-home-2026-11-21', why: 'Reclamele de vânzare ale cardului duc pe prima pagină', actions: [
    { campaignId: '120260600035920112', name: 'CARD · VÂNZARE · A3 prietena (pagina cardului)', status: 'PAUSED', why: 'înlocuită de aceeași reclamă spre prima pagină' },
    { campaignId: '120260600119500112', name: 'CARD · VÂNZARE · A4 tine (pagina cardului)', status: 'PAUSED', why: 'înlocuită de aceeași reclamă spre prima pagină' },
    { campaignId: '120260600120440112', name: 'CARD · VÂNZARE · A2 mama (pagina cardului)', status: 'PAUSED', why: 'înlocuită de aceeași reclamă spre prima pagină' },
    { campaignId: '120260600120910112', name: 'CARD · VÂNZARE · A6 valoare (pagina cardului)', status: 'PAUSED', why: 'înlocuită de aceeași reclamă spre prima pagină' },
  ] },
  // 21.11 ~18:30, George: HIFU gușă TM at 50, the two 190 doors at 30 each; the card in 3 campaigns of 4 creatives,
  // 50 lei each, Timișoara and Arad together, women only (Meta picks the creative); the old card ad off
  { id: 'george-budgets-2026-11-21', why: 'Bugetele lui George: gușă 50, ușile 30, cardul 3 campanii x 50 lei', actions: [
    { campaignId: '120260595784720112', name: 'BK · TM · HIFU G · sezon (contul vechi)', daily: 50, why: 'George: 50 lei' },
    { campaignId: '120260597251670112', name: 'LF · TM · HIFU G 190 · ușa', daily: 30, why: 'George: 30 lei' },
    { campaignId: '120260597253050112', name: 'LF · AR · HIFU G 190 · ușa', daily: 30, why: 'George: 30 lei' },
    { campaignId: '120260599181780112', name: 'CARD · FORM · feed (4 creative)', daily: 50, why: 'George: 50 lei pe campanie' },
    { campaignId: '120260600033830112', name: 'CARD · VÂNZARE · feed (4 creative)', daily: 50, why: 'George: 50 lei pe campanie' },
    { campaignId: '120260600760170112', name: 'CARD · FORM · STORIES (4 creative 9:16)', daily: 50, why: 'George: 50 lei pe campanie' },
    { campaignId: '120260591688440112', name: 'CARD · CALD · 2.500 lei în tratamente ca astea', status: 'PAUSED', why: 'cardul rămâne doar în cele 3 campanii noi' },
  ] },
  // 21.11 ~18:00, George: „reclamele cu cardul sunt cu obiectiv de achiziție?”: the card page campaign was optimised for
  // page views; it's replaced by the same ad optimised for the pixel's Purchase (the card paid in myPOS goes back to Meta)
  { id: 'card-sales-2026-11-21', why: 'Reclama cardului pe site caută acum cumpărători (Purchase), nu vizite', actions: [
    { campaignId: '120260599182800112', name: 'CARD · SITE · Plătești 290 lei (vizite)', status: 'PAUSED', why: 'optimizată pe vizite, înlocuită de cea pe cumpărare' },
    { campaignId: '120260600034500112', name: 'CARD · VÂNZARE (setul)', status: 'ACTIVE', why: 'pornit cu campania' },
    { campaignId: '120260600035920112', name: 'CARD · VÂNZARE (reclama)', status: 'ACTIVE', why: 'pornit cu campania' },
    { campaignId: '120260600033830112', name: 'CARD · VÂNZARE · Plătești 290 lei. Ea primește 500 lei', status: 'ACTIVE', why: 'cardul pe site, optimizat pe cumpărare' },
  ] },
  // 21.11 ~17:20, George: „da, pornește-le”: the Card de Sărbători gets the money (two destinations side by side: the
  // reservation form and the card page); the lead filter ads without cheap leads stop; per day the total stays the same
  { id: 'card-on-2026-11-21', why: 'Cardul de Sărbători primește banii (formular și pagina cardului), totalul pe zi rămâne același', actions: [
    { campaignId: '120260591748260112', name: 'LF · TM · P2 · O singură ședință', status: 'PAUSED', why: '21 lei pe lead, banii merg la card' },
    { campaignId: '120260591767590112', name: 'LF · AR · C2 · Corp sau față?', status: 'PAUSED', why: '22 lei pe lead, banii merg la card' },
    { campaignId: '120260595786020112', name: 'BK · AR · VIDEO · HIFU abdomen · vid 8 (contul vechi)', status: 'PAUSED', why: '12 lei, niciun lead, banii merg la card' },
    { campaignId: '120260599181870112', name: 'CARD · FORM (setul)', status: 'ACTIVE', why: 'pornit cu campania' },
    { campaignId: '120260599182200112', name: 'CARD · FORM (reclama)', status: 'ACTIVE', why: 'pornit cu campania' },
    { campaignId: '120260599181780112', name: 'CARD · FORM · Tu plătești 990 lei. Ea primește 2.500 lei', daily: 40, why: 'cardul, formularul de rezervare' },
    { campaignId: '120260599181780112', name: 'CARD · FORM · Tu plătești 990 lei. Ea primește 2.500 lei', status: 'ACTIVE', why: 'cardul, formularul de rezervare' },
    { campaignId: '120260599183110112', name: 'CARD · SITE (setul)', status: 'ACTIVE', why: 'pornit cu campania' },
    { campaignId: '120260599183950112', name: 'CARD · SITE (reclama)', status: 'ACTIVE', why: 'pornit cu campania' },
    { campaignId: '120260599182800112', name: 'CARD · SITE · Plătești 290 lei. Ea primește 500 lei', daily: 40, why: 'cardul, direct pe pagina cardului' },
    { campaignId: '120260599182800112', name: 'CARD · SITE · Plătești 290 lei. Ea primește 500 lei', status: 'ACTIVE', why: 'cardul, direct pe pagina cardului' },
  ] },
  // 21.11 ~14:30: the lead filter's door for gușă: the proven HIFU gușă 190 ads of the old account, now into a lead-filter
  // form (14.900 / 4.990 / 990 / 190, no review screen). AR's door takes the budget of „Căutăm 8 doamne din Arad” (0 leads)
  { id: 'lf-door-190-2026-11-21', why: 'Ușa de 190 în lead filter: HIFU gușă, reclama dovedită, în formularul cu pachete', actions: [
    { campaignId: '120260591756890112', name: 'LF · AR · P1 · Căutăm 8 doamne din Arad', status: 'PAUSED', why: '16 lei, 0 leaduri: banii merg la ușa de 190 din Arad' },
    { campaignId: '120260597253050112', name: 'LF · AR · HIFU G 190 · ușa', daily: 40, why: 'reclama HIFU gușă câștigătoare din Arad, în lead filter' },
    { campaignId: '120260597251670112', name: 'LF · TM · HIFU G 190 · ușa', daily: 30, why: 'a doua reclamă HIFU gușă câștigătoare din Timișoara, în lead filter' },
  ] },
  // 21.11 ~14:15, George: „de ce avem buget așa de mic pe astea, așa nu o să fie leaduri”: the TM HIFU gușă backup is the
  // account's best (2 leads, 2 bookings, ~3.5 lei a lead) and gets the money; per city the total stays the same
  { id: 'bk-up-2026-11-21', why: 'Rezervele primesc banii: HIFU gușă TM programează la 3,5 lei pe lead', actions: [
    { campaignId: '120260595784720112', name: 'BK · TM · HIFU G · sezon (contul vechi)', daily: 45, why: '2 leaduri, 2 programări, 3,5 lei pe lead' },
    { campaignId: '120260591751460112', name: 'LF · TM · A2 · Talie definită. Fără efort', status: 'PAUSED', why: '21 lei pe lead, banii merg la HIFU gușă TM' },
    { campaignId: '120260591748260112', name: 'LF · TM · P2 · O singură ședință', daily: 25, why: 'lead filter TM: 14 lei pe lead, rămâne' },
    { campaignId: '120260595786020112', name: 'BK · AR · VIDEO · HIFU abdomen · vid 8 (contul vechi)', daily: 25, why: 'rezerva AR primește buget să poată aduce leaduri' },
    { campaignId: '120260591767590112', name: 'LF · AR · C2 · Corp sau față?', daily: 30, why: 'lead filter AR: 16 lei pe lead' },
  ] },
  // 21.11 ~13:00, George: „dacă mai văd leaduri la lead filter îi plătesc cu mare drag; dacă nu, ne mutăm pe alt cont”: the
  // ~170 lei left before the threshold go mostly to the lead filter (its 4 best at 40 lei), the backups kept small
  { id: 'lf-first-2026-11-21', why: 'Banii rămași până la prag merg întâi pe lead filter', actions: [
    { campaignId: '120260591751460112', name: 'LF · TM · A2 · Talie definită. Fără efort', daily: 40, why: 'lead filter: a adus un 990' },
    { campaignId: '120260591748260112', name: 'LF · TM · P2 · O singură ședință', daily: 40, why: 'lead filter: a adus un 990' },
    { campaignId: '120260591767590112', name: 'LF · AR · C2 · Corp sau față?', daily: 40, why: 'lead filter: a adus un lead' },
    { campaignId: '120260591756890112', name: 'LF · AR · P1 · Căutăm 8 doamne din Arad', daily: 40, why: 'lead filter: cele mai multe clicuri la Arad' },
    { campaignId: '120260595784720112', name: 'BK · TM · HIFU G · sezon (contul vechi)', daily: 20, why: 'rezerva: a dovedit contul (lead la 2,5 lei), restul banilor la lead filter' },
    { campaignId: '120260595786020112', name: 'BK · AR · VIDEO · HIFU abdomen · vid 8 (contul vechi)', daily: 15, why: 'rezerva, mică: banii la lead filter' },
  ] },
  // 21.11 ~12:10: 250 lei, 3 leads; ~180 lei (~55 CAD) left before George's ~131 CAD threshold. Many clicks and few forms
  // sent on the long lead-filter forms, so the money tilts to what has proven cheap leads: the two backups from the old
  // account to 50 lei a day, the lead filter on its 4 best (the 3 with a lead + Căutăm 8 doamne Arad, the most clicks)
  { id: 'focus-before-threshold-2026-11-21', why: 'Înainte de prag: mai mulți bani pe rezervele dovedite, lead filter pe cele 4 bune', actions: [
    { campaignId: '120260595784720112', name: 'BK · TM · HIFU G · sezon (contul vechi)', daily: 50, why: 'rezerva dovedită: lead ~8 lei pe contul vechi' },
    { campaignId: '120260595786020112', name: 'BK · AR · VIDEO · HIFU abdomen · vid 8 (contul vechi)', daily: 50, why: 'rezerva dovedită: lead ~16 lei pe contul vechi' },
    { campaignId: '120260591746950112', name: 'LF · TM · P1 · Căutăm 10 doamne din Timișoara', status: 'PAUSED', why: '12,7 lei, 3 clicuri, niciun lead' },
    { campaignId: '120260591760900112', name: 'LF · AR · P8 · Talie mai definită', status: 'PAUSED', why: '14 lei, 4 clicuri, niciun lead' },
  ] },
  // 21.11 ~11:00, George: 25 campaigns split the money; before the ~131 CAD threshold he wants to see many leads, so the
  // money goes on 6 angles: the 3 that brought a lead (abdomen: Talie definită TM, O singură ședință TM, Corp sau față AR)
  // and the strongest proven mechanisms (Căutăm N doamne TM and AR, the Arad waist case), 35 lei a day each; the rest off
  // (they stay ready to come back); at the card only the real-results ad (the most clicks)
  { id: 'lf-focus-6-2026-11-21', why: 'Bugetul concentrat pe 6 unghiuri, ca să vedem leaduri multe înainte de prag', actions: [
    { campaignId: '120260591746950112', name: "LF · TM · P1 · Căutăm 10 doamne din Timișoara", daily: 35, why: 'unul din cele 6 unghiuri păstrate, cu bugetul concentrat' },
    { campaignId: '120260591748260112', name: "LF · TM · P2 · O singură ședință", daily: 35, why: 'unul din cele 6 unghiuri păstrate, cu bugetul concentrat' },
    { campaignId: '120260591749750112', name: "LF · TM · P6 · Grăsimea care nu pleacă cu sala", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260591750380112', name: "LF · TM · P3 · Lifting fără bisturiu", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260591751460112', name: "LF · TM · A2 · Talie definită. Fără efort", daily: 35, why: 'unul din cele 6 unghiuri păstrate, cu bugetul concentrat' },
    { campaignId: '120260591752540112', name: "LF · TM · N2 · Se vede ceva după o singură ședință?", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260591754420112', name: "LF · TM · C2 · Corp sau față?", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260591755990112', name: "LF · TM · P4 · 40 de cazuri. Toate reale", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260591756890112', name: "LF · AR · P1 · Căutăm 8 doamne din Arad", daily: 35, why: 'unul din cele 6 unghiuri păstrate, cu bugetul concentrat' },
    { campaignId: '120260591759170112', name: "LF · AR · P2 · O singură ședință", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260591760900112', name: "LF · AR · P8 · Talie mai definită", daily: 35, why: 'unul din cele 6 unghiuri păstrate, cu bugetul concentrat' },
    { campaignId: '120260591763580112', name: "LF · AR · A3 · Conturul feței, redefinit", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260591767590112', name: "LF · AR · C2 · Corp sau față?", daily: 35, why: 'unul din cele 6 unghiuri păstrate, cu bugetul concentrat' },
    { campaignId: '120260591771370112', name: "LF · AR · P4 · 40 de cazuri. Toate reale", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260593926700112', name: "LF · TM · P9 · Ridurile din jurul ochilor, mai fine", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260593929940112', name: "LF · TM · A6 · Tu stai întinsă. Aparatul lucrează", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260593932270112', name: "LF · TM · P7 · Mămici din Timișoara", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260593935070112', name: "LF · TM · A1 · Rochia de Revelion", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260593937620112', name: "LF · TM · N1 · Ce am învățat după 40 de cazuri:", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260593940630112', name: "LF · AR · P10 · Un ten mai luminos", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260593942970112', name: "LF · AR · A5 · La 50 de ani, fără bisturiu", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260593947280112', name: "LF · AR · N3 · 3 lucruri despre gușă pe care nu le spun", status: 'PAUSED', why: 'bugetul concentrat pe 6 unghiuri (George, 21.11)' },
    { campaignId: '120260591674640112', name: 'CARD · CALD · Alegi cât plătești (K5)', status: 'PAUSED', why: 'la card rămâne doar reclama cu cazurile reale (cele mai multe clicuri)' },
    { campaignId: '120260591684390112', name: 'CARD · CALD · Plătești 990 (K1)', status: 'PAUSED', why: 'la card rămâne doar reclama cu cazurile reale (cele mai multe clicuri)' },
  ] },
  // 21.11 ~11:00, George: „ai grijă la adspent, la 131 CAD se opresc” and he wants a winner on this account first: the test
  // keeps its breadth (22 lead-filter angles) at a pace the money lasts: 10 lei a day each (15 on the three with a lead
  // already), the cold card test off; ~260 lei (~80 CAD) a day instead of ~710
  { id: 'lf-test-budget-2026-11-21', why: 'Bugetul de test pe contul nou: mai multe unghiuri, mai puțini bani pe fiecare', actions: [
    { campaignId: '120260591746950112', name: "LF · TM · P1 · Căutăm 10 doamne din Timișoara", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591748260112', name: "LF · TM · P2 · O singură ședință", daily: 15, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591749750112', name: "LF · TM · P6 · Grăsimea care nu pleacă cu sala", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591750380112', name: "LF · TM · P3 · Lifting fără bisturiu", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591751460112', name: "LF · TM · A2 · Talie definită. Fără efort", daily: 15, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591752540112', name: "LF · TM · N2 · Se vede ceva după o singură ședință?", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591754420112', name: "LF · TM · C2 · Corp sau față?", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591755990112', name: "LF · TM · P4 · 40 de cazuri. Toate reale", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591756890112', name: "LF · AR · P1 · Căutăm 8 doamne din Arad", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591759170112', name: "LF · AR · P2 · O singură ședință", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591760900112', name: "LF · AR · P8 · Talie mai definită", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591763580112', name: "LF · AR · A3 · Conturul feței, redefinit", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591767590112', name: "LF · AR · C2 · Corp sau față?", daily: 15, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591771370112', name: "LF · AR · P4 · 40 de cazuri. Toate reale", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260593926700112', name: "LF · TM · P9 · Ridurile din jurul ochilor, mai fine", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260593929940112', name: "LF · TM · A6 · Tu stai întinsă. Aparatul lucrează", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260593932270112', name: "LF · TM · P7 · Mămici din Timișoara", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260593935070112', name: "LF · TM · A1 · Rochia de Revelion", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260593937620112', name: "LF · TM · N1 · Ce am învățat după 40 de cazuri:", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260593940630112', name: "LF · AR · P10 · Un ten mai luminos", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260593942970112', name: "LF · AR · A5 · La 50 de ani, fără bisturiu", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260593947280112', name: "LF · AR · N3 · 3 lucruri despre gușă pe care nu le spun", daily: 10, why: 'bugetul de test pe contul nou (George: ~131 CAD)' },
    { campaignId: '120260591689740112', name: 'CARD · RECE · Cadoul… oglindă (K2)', status: 'PAUSED', why: 'publicul rece la card, cel mai puțin probabil; banii merg pe lead filter' },
    { campaignId: '120260591690580112', name: 'CARD · RECE · Pentru mama (K3)', status: 'PAUSED', why: 'publicul rece la card, cel mai puțin probabil; banii merg pe lead filter' },
    { campaignId: '120260591692210112', name: 'CARD · RECE · Moș Crăciun (K4)', status: 'PAUSED', why: 'publicul rece la card, cel mai puțin probabil; banii merg pe lead filter' },
  ] },
  // 20.11 19:47: TM LipoSonix isn't in the Timișoara plan (laser and HIFU gușă only), and spent 14 lei today with no lead
  { id: 'lipo-off-2026-11-20', why: 'LipoSonix nu e în planul TM', actions: [
    { campaignId: '120252015088300103', name: 'TM LIPO · stai întinsă v2', status: 'PAUSED', why: 'în afara planului TM, 14 lei azi fără lead' },
  ] },
  // 20.11 16:05, George: „stinge RF gușă la Arad și aprinde HIFU gușă la Arad”. RF off; the two Arad HIFU „sezon” back on
  // (23 and 17 bookings, 19 and 10 clients in October), next to a new ad with a real Arad HIFU case (H5 Arad)
  { id: 'arad-hifu-2026-11-20', why: 'Arad: RF gușă oprit, HIFU gușă pornit', actions: [
    { campaignId: '120251992601670103', name: 'AR RF GUSA · căutăm 8 doamne (port TM)', status: 'PAUSED', why: 'Arad trece pe HIFU gușă (George, 20.11)' },
    { campaignId: '120252030180490103', name: 'AR RF GUSA · căutăm 8 doamne contur (U1)', status: 'PAUSED', why: 'Arad trece pe HIFU gușă (George, 20.11)' },
    { campaignId: '120252030190520103', name: 'AR RF GUSA · bărbia dublă fără operație (U3)', status: 'PAUSED', why: 'Arad trece pe HIFU gușă (George, 20.11)' },
    { campaignId: '120252030191620103', name: 'AR RF GUSA · până de sărbători (U4)', status: 'PAUSED', why: 'Arad trece pe HIFU gușă (George, 20.11)' },
    { campaignId: '120251962566280103', name: 'AR RF GUSA · copertă 3', status: 'PAUSED', why: 'Arad trece pe HIFU gușă (George, 20.11)' },
    { campaignId: '120251418098280103', name: 'AR HIFU G · sezon', status: 'ACTIVE', why: '23 programări, 19 cliente' },
    { campaignId: '120251418098280103', name: 'AR HIFU G · sezon', daily: 100, why: 'repornită' },
    { campaignId: '120251418133050103', name: 'AR HIFU G · sezon (2)', status: 'ACTIVE', why: '17 programări, 10 cliente' },
    { campaignId: '120251418133050103', name: 'AR HIFU G · sezon (2)', daily: 80, why: 'repornită' },
  ] },
  // 20.11 15:10: the best ad of all time on HIFU (the iPad video with the real cases: 29 bookings, 12 clients) back on
  { id: 'video-back-2026-11-20', why: 'cea mai bună reclamă HIFU din istoric, cu cazuri reale', actions: [
    { campaignId: '120251585544900103', name: 'TM VIDEO · HIFU gușă · iPad', status: 'ACTIVE', why: '29 programări, 12 cliente, lead la 10 lei' },
    { campaignId: '120251585544900103', name: 'TM VIDEO · HIFU gușă · iPad', daily: 60, why: 'repornită' },
  ] },
  // 20.11 13:47, the hourly check: AR RF T3 at 9 lei a lead today (8 over 3 days), the cheapest of all: back to 110
  { id: 'h1347-2026-11-20', why: 'AR T3 lead la 8-9 lei', actions: [
    { campaignId: '120251992601670103', name: 'AR RF GUSA · căutăm 8 doamne (port TM)', daily: 110, why: 'lead la 9 lei azi, 8 lei pe 3 zile' },
  ] },
  // 20.11 13:00, George: „reclamele merg ca naiba”. Off what spent two days with no lead (laser E2 32 lei, E3 31 lei,
  // HIFU sezon v2 26 lei); the money stays on what brings leads
  // 20.11 13:20: TM HIFU „stai întinsă” at 28 lei a lead over two days (TM ~9): off; the winning „sezon” creative goes on fresh
  { id: 'noon-hifu-2026-11-20', why: 'lead la 28 lei, de 3 ori media TM', actions: [
    { campaignId: '120252019828940103', name: 'TM HIFU G · stai întinsă', status: 'PAUSED', why: '28 lei, 1 lead în 2 zile' },
  ] },
  // 20.11 13:10: TM laser E1 spent 41 lei today with no lead; its creative goes on fresh (E1 reluat) next to E4, published now
  { id: 'noon-e1-2026-11-20', why: '41 lei azi fără lead, înlocuită cu E1 reluat și E4', actions: [
    { campaignId: '120252019959160103', name: 'TM LASER · căutăm 15 doamne', status: 'PAUSED', why: '41 lei azi, 0 leaduri' },
  ] },
  { id: 'noon-stop-2026-11-20', why: 'zero leaduri în două zile', actions: [
    { campaignId: '120252019966140103', name: 'TM LASER · fără ras pentru totdeauna', status: 'PAUSED', why: '32 lei, 0 leaduri în 2 zile' },
    { campaignId: '120252019962330103', name: 'TM LASER · stai întinsă', status: 'PAUSED', why: '31 lei, 0 leaduri în 2 zile' },
    { campaignId: '120252019815200103', name: 'TM HIFU G · sezon v2', status: 'PAUSED', why: '26 lei, 0 leaduri în 2 zile' },
  ] },
  // Friday 20.11, the owner („până atunci o putem ține mai lowkey… ca să avem capital pentru consumabile”): the real push
  // starts Saturday morning, so the weekend books Monday and the week. Friday only the winners, smaller, still learning:
  // laser „căutăm 15 doamne” (7 leads for 34 lei) stays, the rest down
  { id: 'friday-lowkey-2026-11-20', why: 'vineri mai puțin, push-ul începe sâmbătă dimineață', actions: [
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', daily: 120, why: 'vineri lowkey' },
    { campaignId: '120252019962330103', name: 'TM LASER · stai întinsă', daily: 40, why: 'vineri lowkey, 0 leaduri încă' },
    { campaignId: '120252019966140103', name: 'TM LASER · fără ras pentru totdeauna', daily: 40, why: 'vineri lowkey, 0 leaduri încă' },
    { campaignId: '120252019815200103', name: 'TM HIFU G · sezon v2', daily: 30, why: 'vineri lowkey' },
    { campaignId: '120252019824130103', name: 'TM HIFU G · căutăm 10 doamne', daily: 40, why: 'vineri lowkey' },
    { campaignId: '120252019828940103', name: 'TM HIFU G · stai întinsă', daily: 30, why: 'vineri lowkey' },
    { campaignId: '120251992601670103', name: 'AR RF GUSA · căutăm 8 doamne (port TM)', daily: 80, why: 'vineri lowkey' },
  ] },
  // 19.11 22:47, the routine: AR RF „stai întinsă” (T2) at ~30 lei a lead over two days (T3 „căutăm 8 doamne” at ~7) off,
  // its money to T3 (+50%); the new TM laser „căutăm 15 doamne” (E1) brought 5 leads for 20 lei in its first hours: +50%
  { id: 'night-2026-11-19', why: 'lead scump la AR RF stai întinsă; banii pe ce aduce leaduri ieftine', actions: [
    { campaignId: '120251992596850103', name: 'AR RF GUSA · stai întinsă (port TM)', status: 'PAUSED', why: '~30 lei pe lead, de 4 ori cât T3' },
    { campaignId: '120251992601670103', name: 'AR RF GUSA · căutăm 8 doamne (port TM)', daily: 110, why: 'lead la ~7 lei, programează' },
    { campaignId: '120252019959160103', name: 'TM LASER · căutăm 15 doamne', daily: 105, why: '5 leaduri la 20 lei în primele ore' },
  ] },
  // 19.11 evening, the owner („STINGE RESTART, avem nevoie doar de overflow de HIFU gușă și epilare laser”): from next
  // week Mădălina does laser consultations non-stop (2 an hour, 16 a day) and Bianca + Raluca HIFU gușă (about 17 a day)
  // with the package pitch; every Restart ad off and the Timișoara LipoSonix too, the money goes to HIFU gușă and laser.
  // HIFU sezon (a lead at ~8 lei) to 200 lei a day now; the laser ones scale once their first day shows the lead's price
  { id: 'focus-hifu-laser-2026-11-19', why: 'doar HIFU gușă și epilare laser: Restart și LipoSonix TM oprite, cerut de voi pe 19.11', actions: [
    { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', status: 'PAUSED', why: 'planul: doar HIFU gușă și laser' },
    { campaignId: '120251400568370103', name: 'TM RESTART · local', status: 'PAUSED', why: 'planul: doar HIFU gușă și laser' },
    { campaignId: '120251992594590103', name: 'AR RESTART · căutăm 8 doamne (port TM)', status: 'PAUSED', why: 'planul: fără Restart' },
    { campaignId: '120252015088300103', name: 'TM LIPO · stai întinsă v2', status: 'PAUSED', why: 'planul: doar HIFU gușă și laser' },
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', daily: 200, why: 'overflow HIFU gușă, lead ~8 lei' },
  ] },
  // 19.11 afternoon, the owner („avem nevoie de lead overflow, principal HIFU gușă la Timișoara, foarte tare”): the
  // clinic's best ad, HIFU sezon (ROAS 11, a lead at ~8 lei), to 150 lei a day; 3 new HIFU gușă ads published next to it
  { id: 'tm-hifu-overflow-2026-11-19', why: 'HIFU gușă Timișoara: lead overflow, cerut de voi pe 19.11', actions: [
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', daily: 150, why: 'cea mai bună reclamă (ROAS 11, lead ~8 lei), overflow cerut' },
  ] },
  // 19.11 midday (Claude, George's rule of 19.11): TM video iPad's lead went to 46 lei (18.11) and 20 lei today, off
  // (a new LipoSonix „Stai întinsă” v2 takes its place, published at 50 lei); Arad's RF „Căutăm 8 doamne” books (6 leads,
  // 2 bookings, ~7 lei a lead), to 75 lei for Friday's 77%
  { id: 'midday-2026-11-19', why: 'TM video iPad oprit (lead scump), AR RF „Căutăm 8 doamne” la 75 lei (programează)', actions: [
    { campaignId: '120251585544900103', name: 'TM VIDEO · HIFU gușă · iPad', status: 'PAUSED', why: 'lead 46 lei pe 18.11' },
    { campaignId: '120251992601670103', name: 'AR RF GUSA · căutăm 8 doamne (port TM)', daily: 75, why: '6 leaduri, 2 programări, ~7 lei/lead' },
  ] },
  // 19.11 morning (Claude, George's rule of 19.11: the calendar full at its target): Timișoara at 75-77% today and
  // tomorrow against 126%, ~15 hours missing; no paused winner left with cheap leads to recycle, so the two cheapest
  // running ones get more: HIFU sezon (a lead at ~8 lei, 3 clients this week) and Restart fără ace (~10 lei, 8 bookings)
  { id: 'tm-scale-2026-11-19', why: 'Timișoara: buget mai mare pe cele mai ieftine două reclame, calendarul e la 75-77%', actions: [
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', daily: 110, why: 'lead ~8 lei, calendarul TM la 75-77%' },
    { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', daily: 75, why: 'lead ~10 lei, 8 programări în 3 zile' },
  ] },
  // 18.11 evening, the owner in his main session („da”): Timișoara's Restart local back on at 50 lei a day, for Thursday
  // and Friday's calendar (75-77% against 125%); ROAS 4,1, 5 clients, a lead at 8 lei when it last ran
  { id: 'tm-restart-local-on-2026-11-18', why: 'TM Restart local pornit la 50 lei/zi pentru calendarul de joi și vineri, cerut de voi pe 18.11', actions: [
    { campaignId: '120251400568370103', name: 'TM RESTART · local', daily: 50, why: 'calendarul TM joi-vineri la 75-77%' },
    { campaignId: '120251400568370103', name: 'TM RESTART · local', status: 'PAUSED', why: 'oprită o clipă (repornire curată)' },
    { campaignId: '120251400568370103', name: 'TM RESTART · local', status: 'ACTIVE', why: 'calendarul TM joi-vineri la 75-77%' },
  ] },
  // 18.11 evening: Meta paused every running campaign („Reclamele au fost puse în pauză din cauza unui cont compromis”,
  // issue 4134001) after the owner's Facebook security check; „O poți reactiva pentru a relua livrarea”: off and on again.
  // TM HIFU copertă 50+ stays off (24 lei without a lead today, 52 lei for one lead yesterday).
  { id: 'reactivate-compromised-2026-11-18', why: 'reclamele repornite după pauza Meta „cont compromis” din 18.11', actions: [
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'PAUSED', why: 'reactivare după „cont compromis”: oprită o clipă' },
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'ACTIVE', why: 'reactivată după „cont compromis”' },
    { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', status: 'PAUSED', why: 'reactivare după „cont compromis”: oprită o clipă' },
    { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', status: 'ACTIVE', why: 'reactivată după „cont compromis”' },
    { campaignId: '120251585544900103', name: 'TM VIDEO · HIFU gușă · iPad', status: 'PAUSED', why: 'reactivare după „cont compromis”: oprită o clipă' },
    { campaignId: '120251585544900103', name: 'TM VIDEO · HIFU gușă · iPad', status: 'ACTIVE', why: 'reactivată după „cont compromis”' },
    { campaignId: '120251992594590103', name: 'AR RESTART · căutăm 8 doamne (port TM)', status: 'PAUSED', why: 'reactivare după „cont compromis”: oprită o clipă' },
    { campaignId: '120251992594590103', name: 'AR RESTART · căutăm 8 doamne (port TM)', status: 'ACTIVE', why: 'reactivată după „cont compromis”' },
    { campaignId: '120251992596850103', name: 'AR RF GUSA · stai întinsă (port TM)', status: 'PAUSED', why: 'reactivare după „cont compromis”: oprită o clipă' },
    { campaignId: '120251992596850103', name: 'AR RF GUSA · stai întinsă (port TM)', status: 'ACTIVE', why: 'reactivată după „cont compromis”' },
    { campaignId: '120251992601670103', name: 'AR RF GUSA · căutăm 8 doamne (port TM)', status: 'PAUSED', why: 'reactivare după „cont compromis”: oprită o clipă' },
    { campaignId: '120251992601670103', name: 'AR RF GUSA · căutăm 8 doamne (port TM)', status: 'ACTIVE', why: 'reactivată după „cont compromis”' },
    { campaignId: '120251796512940103', name: 'TM HIFU G · copertă 50+', status: 'PAUSED', why: 'lead la 52 lei ieri, niciunul azi la 24 lei' },
  ] },
  // 18.11, the owner in his main session (Arad's dark covers bring leads that don't come: „reclamele sunt problema...
  // dacă astea nu merg, facem altele diferite”): three new Arad ads published from Timișoara's winners (Restart „Căutăm 8
  // doamne”, RF gușă „Stai întinsă” and „Căutăm 8 doamne”), the old dark ones off. Arad stays at 150 lei a day.
  { id: 'ar-dark-off-2026-11-18', why: 'Arad: reclamele dark înlocuite cu 3 noi după câștigătoarele din Timișoara, cerut de voi pe 18.11', actions: [
    { campaignId: '120251788054780103', name: 'AR RF GUSA · copertă 40+', status: 'PAUSED', why: 'vin puține din cele programate (6 din 16)' },
    { campaignId: '120251962578980103', name: 'AR RESTART · invitație 10 doamne', status: 'PAUSED', why: 'înlocuită de Restart „Căutăm 8 doamne” (port TM)' },
    { campaignId: '120251962566280103', name: 'AR RF GUSA · copertă 3', status: 'PAUSED', why: 'înlocuită de reclamele noi RF gușă (port TM)' },
  ] },
  // 18.11 night, the owner in his main session („e puțin ciudat că la Arad se cheltuie mai mult ca la Timișoara...
  // rezolvă totul să aibă sens”): Arad has about half Timișoara's hours, so its spend follows what books. Kept: RF copertă 3,
  // RF 40+, Restart invitație (7 bookings from 18 leads since 16.11); off: RF 50+ (1 booking from 7 leads, 28 lei a lead
  // on 17.11) and Restart local (no booking from 4 leads). Arad goes from 250 to 150 lei a day.
  { id: 'ar-trim-2026-11-18', why: 'Arad: rămân doar reclamele care aduc programări (150 lei/zi), cerut de voi pe 18.11', actions: [
    { campaignId: '120251788054230103', name: 'AR RF GUSA · copertă 50+', status: 'PAUSED', why: '1 programare din 7 leaduri de la 16.11' },
    { campaignId: '120251389243100103', name: 'AR RESTART · local', status: 'PAUSED', why: 'nicio programare din 4 leaduri de la 16.11' },
  ] },
  // 16.11 evening, the owner in his main session (Arad's calendar at 33-57% for the next 2 days: „da, ce putem face să
  // fie full la AR”): the 40+ cover back on at 50 lei a day, the cheapest leads in Arad (13 on 13.11 for 85 lei)
  { id: 'ar-rf40-on-2026-11-16', why: 'Arad RF gușă copertă 40+ pornită din nou la 50 lei/zi, pentru calendar, cerut de voi pe 16.11', actions: [
    { campaignId: '120251788054780103', name: 'AR RF GUSA · copertă 40+', daily: 50, why: 'cele mai ieftine leaduri din Arad, calendarul la 33-57%' },
    { campaignId: '120251788054780103', name: 'AR RF GUSA · copertă 40+', status: 'ACTIVE', why: 'cele mai ieftine leaduri din Arad, calendarul la 33-57%' },
  ] },
  // 16.11, the owner in his main session (few leads in Arad, only RF gușă 50+ running: „pornește restart”): Arad's
  // Restart „Căutăm 10 doamne din Arad.” back on at 50 lei a day (ROAS 3,3, 5 clients since 16.10)
  { id: 'ar-restart-on-2026-11-16', why: 'Restart Arad pornit din nou la 50 lei/zi, cerut de voi pe 16.11', actions: [
    { campaignId: '120251389243100103', name: 'AR RESTART · local', daily: 50, why: 'ROAS 3,3, 5 cliente; Arad are puține leaduri' },
    { campaignId: '120251389243100103', name: 'AR RESTART · local', status: 'ACTIVE', why: 'ROAS 3,3, 5 cliente; Arad are puține leaduri' },
  ] },
  // 15.11 night, the owner in his main session (from the full report: „pornește doar asta”): Timișoara's HIFU gușă
  // „hifu gușă” back on at 50 lei a day (ROAS 5,1, 14 clients, a lead at 8 lei on its last days)
  { id: 'tm-hifu-gusa-on-2026-11-15', why: 'TM HIFU gușă pornită din nou la 50 lei/zi, cerut de voi pe 15.11', actions: [
    { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', daily: 50, why: 'ROAS 5,1, 14 cliente, lead 8 lei' },
    { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', status: 'ACTIVE', why: 'ROAS 5,1, 14 cliente, lead 8 lei' },
  ] },
  // 15.11, the owner in his main session (Arad RF gușă: „okay super și asta pornește-o”): the 40+ cover off (ROAS 1,2),
  // the 50+ cover back on at 50 lei a day (ROAS 3, 6 clients since 8.11)
  { id: 'ar-rf-swap-2026-11-15', why: 'Arad RF gușă: copertă 50+ pornită, 40+ oprită, cerut de voi pe 15.11', actions: [
    { campaignId: '120251788054780103', name: 'AR RF GUSA · copertă 40+', status: 'PAUSED', why: 'ROAS 1,2' },
    { campaignId: '120251788054230103', name: 'AR RF GUSA · copertă 50+', daily: 50, why: 'ROAS 3, 6 cliente, pornită la 50 lei/zi' },
    { campaignId: '120251788054230103', name: 'AR RF GUSA · copertă 50+', status: 'ACTIVE', why: 'ROAS 3, 6 cliente, pornită la 50 lei/zi' },
  ] },
  // 10.11 afternoon, the owner („ok”): abdomen video 3 back on after the guard stopped it (no lead after 40 lei in 7 days);
  // switched back on by hand, the guard leaves it for 7 days unless a lead costs 40 lei or more
  { id: 'tm-vid3-on-2026-11-10', why: 'pornită din nou pe 10.11 după oprirea paznicului, cerut de voi', actions: [
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', status: 'ACTIVE', why: 'ROAS 4,9x de la 16.10' },
  ] },
  // 10.11, the owner in his main session (Timișoara's best return since 16.10: „aprinde 2. și 3. și 7.”, then „aprinde și 5.”):
  // four Timișoara campaigns back on, each at the budget it has
  { id: 'tm-best-roas-on-2026-11-10', why: 'pornite din nou pe 10.11, cele mai bune ROAS din Timișoara, cerut de voi', actions: [
    { campaignId: '120251505897650103', name: 'TM LIPO · fără efort', status: 'ACTIVE', why: 'ROAS 11,2x' },
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon (Până la sărbători)', status: 'ACTIVE', why: 'ROAS 10,1x, 12 cliente' },
    { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', status: 'ACTIVE', why: 'ROAS 6,7x' },
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', status: 'ACTIVE', why: 'ROAS 4,9x, 4.090 lei încasați' },
  ] },
  // 7.11 night, the owner in his main session („doar active”: in Arad only the Restart, the two LipoSonix 30 and 33 and the
  // two RF gușă): the third LipoSonix (36) off, and the old static LipoSonix ad that still shows „with issues”
  { id: 'ar-only-five-2026-11-07', why: 'Arad: rămân active doar Restart, 2 LipoSonix și 2 RF gușă, cerut de voi pe 7.11', actions: [
    { campaignId: '120251787710030103', name: 'AR LIPO · 640 erou', status: 'PAUSED', why: 'Arad: rămân doar 2 LipoSonix (30 și 33)' },
    { campaignId: '120250873662240103', name: 'STATICS LIPO AR (reclama)', status: 'PAUSED', why: 'Arad: reclamă veche cu probleme, fără livrare' },
  ] },
  // 7.11 night, the owner in his main session (the Restart ad with the best return, at 60, then „da”): Arad's Restart
  // ad „Căutăm 10 doamne din Arad.” back on at 60 lei a day, only this campaign
  { id: 'ar-restart-on-2026-11-07', why: 'Restart Arad pornit din nou la 60 lei/zi, cerut de voi pe 7.11', actions: [
    { campaignId: '120251389243100103', name: 'AR RESTART · local', daily: 60, why: 'Arad Restart: cel mai bun randament, pornit din nou la 60 lei/zi' },
    { campaignId: '120251389243100103', name: 'AR RESTART · local', status: 'ACTIVE', why: 'Arad Restart: cel mai bun randament, pornit din nou la 60 lei/zi' },
  ] },
  // 5.11 afternoon, the owner ("stinge toate reclamele active temporar"): every running campaign off (the hiring one was
  // already off); they come back on when the owner says so, in Reclame or by a new job here
  { id: 'stop-all-2026-11-05', why: 'oprite toate temporar pe 5.11, cerut de voi', actions: [
    { campaignId: '120251585544900103', name: 'TM VIDEO · HIFU gușă · iPad', status: 'PAUSED', why: 'oprită temporar, cerut de voi' },
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', status: 'PAUSED', why: 'oprită temporar, cerut de voi' },
    { campaignId: '120251418158480103', name: 'tm vid 8 - copie', status: 'PAUSED', why: 'oprită temporar, cerut de voi' },
    { campaignId: '120251418098280103', name: 'AR HIFU G · sezon', status: 'PAUSED', why: 'oprită temporar, cerut de voi' },
    { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', status: 'PAUSED', why: 'oprită temporar, cerut de voi' },
  ] },
  // 1.11 afternoon, the owner ("stinge ce nu merge, poate s-au saturat și alea bune, fă cum crezi, doar să nu se cheltuie aiurea"):
  // by the days' numbers, Arad's second gușă ad is saturated (frequency 2.2, the last three days 129 lei for 4 leads, a lead at
  // 32 lei against 12-15 before, a booking over the 30 line); abdomen video 3 shows the same fatigue (the last two days a lead at
  // 26 lei against 8-12, today 69 lei for one) but its visits pay ~690 lei each, so it is cut to 70, not stopped
  { id: 'stop-2026-11-01-b', why: 'saturate pe 1.11: oprită cea de-a doua gușă din Arad, abdomenul video 3 la 70', actions: [
    { campaignId: '120251418133050103', name: 'AR HIFU G · sezon', status: 'PAUSED', why: 'Arad gușă (a doua): saturată, 129 lei pentru 4 lead-uri în 3 zile' },
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', daily: 70, why: 'TM abdomen video 3: lead-ul a ajuns la 26 lei, 70 lei/zi până se echilibrează' },
  ] },
  // 1.11, the owner ("oprește ce nu merge, că se cheltuie aiurea"): Arad's abdomen video 8 after 4 days: 128 lei, 8 leads, 1 booking
  // from 6 (65 lei one, over the 60 line), the leads' price up to 31 lei today; the others book under their lines or have
  // a clear return, so they stay
  { id: 'stop-2026-11-01', why: 'oprită pe 1.11: 65 lei pe programare, 1 din 6 lead-uri', actions: [
    { campaignId: '120251598142680103', name: 'AR VIDEO · HIFU abdomen · vid 8', status: 'PAUSED', why: 'Arad abdomen video 8: 128 lei, o programare din 6 lead-uri' },
  ] },
  // 31.10 evening, the owner ("cele cu ROAS clar la normal, restul pe economie"): the ads with a clear return keep their normal
  // budgets (abdomen video 3 at 100, hifu gușă 50); video 8 has no visit paid yet, so it goes to the economical 40
  { id: 'plan-2026-10-31-b', why: 'cele fără ROAS încă, pe economie, cerut de voi pe 31.10', actions: [
    { campaignId: '120251418158480103', name: 'tm vid 8 - copie', daily: 40, why: 'TM abdomen video 8: nicio venire plătită încă, 40 lei/zi' },
  ] },
  // 31.10 evening, the owner (the economical variant for next week; "dai push la 100 la abdomenul care merge", "cele care merg
  // extrem de bine, lasă-le la bugetul normal"): the four Timișoara HIFU gușă / abdomen ads that book cheaply back on at the
  // budgets they already have (hifu gușă 50, gușă iPad 48, abdomen video 3 at 100, abdomen video 8 at 50); Arad stays as it is
  { id: 'plan-2026-10-31', why: 'săptămâna viitoare: reclamele din Timișoara pornite din nou, la bugetele lor, cerut de voi pe 31.10', actions: [
    { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', status: 'ACTIVE', why: 'TM gușă: programarea la 17 lei' },
    { campaignId: '120251585544900103', name: 'TM VIDEO · HIFU gușă · iPad', status: 'ACTIVE', why: 'TM gușă: programarea la 11 lei' },
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', daily: 100, why: 'TM abdomen: cel mai bun, 100 lei/zi' },
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', status: 'ACTIVE', why: 'TM abdomen: cel mai bun, 100 lei/zi' },
    { campaignId: '120251418158480103', name: 'tm vid 8 - copie', status: 'ACTIVE', why: 'TM abdomen: programarea la 24-30 lei' },
  ] },
  // 29.10 evening, the owner ("aprinde"): Arad's best gușă ad, found off (not by the portal), back on at its budget
  { id: 'ar-gusa80-on-2026-10-29', why: 'pornită din nou pe 29.10, cerut de voi', actions: [
    { campaignId: '120251418098280103', name: 'AR HIFU G · sezon', status: 'ACTIVE', why: 'Arad gușă: cea mai bună din Arad (15 programări, 8 venite)' },
  ] },
  // 29.10 afternoon, the owner ("die nicht gut laufen, ausschalten"): the three Arad gușă ads turned back on this morning
  // by the rule (gușă under 30 lei a booking) are over it now, a lead between them today, and they share Arad's women
  // with the two that work
  { id: 'stop-2026-10-29', why: 'oprite pe 29.10: peste regula de 30 lei pe programare la gușă', actions: [
    { campaignId: '120251401198430103', name: 'AR HIFU G · fără efort', status: 'PAUSED', why: 'Arad gușă: 39 lei pe programare, niciun lead azi' },
    { campaignId: '120251401230830103', name: 'AR HIFU G · orașul', status: 'PAUSED', why: 'Arad gușă: 40 lei pe programare' },
    { campaignId: '120251418148270103', name: 'AR HIFU G · vrei bărbia mai definită', status: 'PAUSED', why: 'Arad gușă: 31 lei pe programare, niciun lead azi' },
  ] },
  // 29.10, the owner: "on: whatever books under 30 lei, under 40 if it's LipoSonix", HIFU gușă and HIFU abdomen /
  // LipoSonix only (no Restart); the paused ones that pass, at their own budgets (bookings counted since the portal keeps them)
  { id: 'rule-2026-10-29', why: 'regula voastră din 29.10: gușă sub 30 lei, abdomen sub 40 lei pe programare', actions: [
    { campaignId: '120251401198430103', name: 'AR HIFU G · fără efort', status: 'ACTIVE', why: 'Arad gușă: 2 programări la 20 lei' },
    { campaignId: '120251401230830103', name: 'AR HIFU G · orașul', status: 'ACTIVE', why: 'Arad gușă: 2 programări la 20 lei, au venit amândouă' },
    { campaignId: '120251418148270103', name: 'AR HIFU G · vrei bărbia mai definită', status: 'ACTIVE', why: 'Arad gușă: o programare la 25 lei' },
    { campaignId: '120251505897650103', name: 'TM LIPO · fără efort', status: 'ACTIVE', why: 'TM abdomen: 2 programări la ~31 lei' },
    { campaignId: '120251497737010103', name: 'AR LIPO · raritate', status: 'ACTIVE', why: 'Arad abdomen: o programare la 35 lei' },
  ] },
  // 28.10 evening, the owner ("hai să încercăm cu alea"): the side-view LipoSonix / HIFU abdomen video (vid 8, the cheapest
  // abdomen leads in September) back on in Timișoara next to vid 3, a new face for the same women
  { id: 'tm-vid8-2026-10-28', why: 'vid 8 pornit din nou, cerut de voi pe 28.10', actions: [
    { campaignId: '120251418158480103', name: 'tm vid 8 - copie', daily: 50, why: 'TM abdomen: al doilea video, cele mai ieftine lead-uri în septembrie' },
    { campaignId: '120251418158480103', name: 'tm vid 8 - copie', status: 'ACTIVE', why: 'TM abdomen: al doilea video, cele mai ieftine lead-uri în septembrie' },
  ] },
  // 28.10, the owner (plan 1 after the calendars: both clinics have room for about twice the bookings, with ~50% coming):
  // more to what brings bookings cheaply, the two best TM gușă ads back on, off what brings almost nothing
  { id: 'plan-2026-10-28', why: 'planul 1, aprobat de voi pe 28.10', actions: [
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', daily: 100, why: 'TM abdomen: programarea la ~29 lei, loc în calendar' },
    { campaignId: '120251418133050103', name: 'AR HIFU G · sezon', daily: 95, why: 'Arad gușă: programarea la ~30 lei, vin 65%' },
    { campaignId: '120251418098280103', name: 'AR HIFU G · sezon', daily: 80, why: 'Arad gușă: programarea la ~30 lei, vin 65%' },
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', daily: 50, why: 'TM gușă pornită din nou: programarea la 21 lei' },
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'ACTIVE', why: 'TM gușă pornită din nou: programarea la 21 lei' },
    { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', daily: 50, why: 'TM gușă pornită din nou: programarea la 27 lei' },
    { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', status: 'ACTIVE', why: 'TM gușă pornită din nou: programarea la 27 lei' },
    { campaignId: '120251505897650103', name: 'TM LIPO · fără efort', status: 'PAUSED', why: 'leaduri scumpe, nicio venire' },
    { campaignId: '120251497423510103', name: 'AR LIPO · raritate', status: 'PAUSED', why: 'o programare din 9 leaduri; LipoSonix nu se mai face' },
  ] },
  // 27.10 night, the owner: Arad's Restart off; what runs is the LipoSonix TM that works at 75 lei a day (it had been put
  // back to 50 by hand), its two 25 lei tests, Arad's two gușă and its LipoSonix; the job ad stays on
  { id: 'plan-2026-10-27', why: 'cerut de voi pe 27.10', actions: [
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', daily: 75, why: 'TM: LipoSonix care merge, 75 lei/zi' },
    { campaignId: '120251418285690103', name: 'AR RESTART · fără ace', status: 'PAUSED', why: 'Arad: Restart oprit' },
    { campaignId: '120251389243100103', name: 'AR RESTART · local', status: 'PAUSED', why: 'Arad: Restart oprit' },
  ] },
  // 26.10 night: the other new LipoSonix ad in Timișoara too, 25 lei a day ("Fără efort. Fără diete stricte.")
  { id: 'tm-lipo-new2-2026-10-26', why: 'cerut de voi pe 26.10', actions: [
    { campaignId: '120251505980700103', name: 'TM LIPO · fără diete', status: 'ACTIVE', why: 'TM: încă o reclamă LipoSonix, 25 lei/zi' },
    { campaignId: '120251505980700103', name: 'TM LIPO · fără diete', daily: 25, why: 'TM: încă o reclamă LipoSonix, 25 lei/zi' },
  ] },
  // 26.10 night: one more LipoSonix ad in Timișoara, 25 lei a day: the "Stai întinsă" one made today (paused before it ran)
  { id: 'tm-lipo-new-2026-10-26', why: 'cerut de voi pe 26.10', actions: [
    { campaignId: '120251505897650103', name: 'TM LIPO · stai întinsă', daily: 25, why: 'TM: încă o reclamă LipoSonix, 25 lei/zi' },
    { campaignId: '120251505897650103', name: 'TM LIPO · stai întinsă', status: 'ACTIVE', why: 'TM: încă o reclamă LipoSonix, 25 lei/zi' },
  ] },
  // 26.10 evening, the owners: Timișoara one campaign only, the LipoSonix one that works (75 lei a day), the job ad off;
  // Arad proper leads: its 2 new gușă ads on, the good ones +20%, the day's cuts taken back.
  { id: 'plan-2026-10-26-b', why: 'decizia voastră din 26.10 seara', actions: [
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', daily: 75, why: 'TM: singura campanie, LipoSonix care merge' },
    { campaignId: '120251498280800103', name: 'TM ANGAJARE · Cosmeticiană', status: 'PAUSED', why: 'angajarea oprită' },
    { campaignId: '120251418158480103', name: 'tm vid 8 - copie', status: 'PAUSED', why: 'TM: o singură campanie (LipoSonix vid 3)' },
    { campaignId: '120251401225110103', name: 'TM HIFU G · rezultat real', status: 'PAUSED', why: 'TM: o singură campanie (LipoSonix vid 3)' },
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', status: 'PAUSED', why: 'TM: o singură campanie (LipoSonix vid 3)' },
    { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', status: 'PAUSED', why: 'TM: o singură campanie (LipoSonix vid 3)' },
    { campaignId: '120251505897650103', name: 'TM LIPO · stai întinsă', status: 'PAUSED', why: 'TM: o singură campanie (LipoSonix vid 3)' },
    { campaignId: '120251505980700103', name: 'TM LIPO · fără efort', status: 'PAUSED', why: 'TM: o singură campanie (LipoSonix vid 3)' },
    { campaignId: '120251497570950103', name: 'AR GUSA · fără efort', status: 'ACTIVE', why: 'Arad: mai multe leaduri' },
    { campaignId: '120251497422680103', name: 'AR GUSA · fără ace', status: 'ACTIVE', why: 'Arad: mai multe leaduri' },
    { campaignId: '120251418133050103', name: 'AR HIFU G · sezon', factor: 1.2, why: 'Arad: mai mult (programarea la 34 lei)' },
    { campaignId: '120251418285690103', name: 'AR RESTART · fără ace', factor: 1.2, why: 'Arad: mai mult (programarea la 31 lei)' },
    { campaignId: '120251418098280103', name: 'AR HIFU G · sezon', daily: 65, why: 'Arad: bugetul de dimineață înapoi' },
    { campaignId: '120251389243100103', name: 'AR RESTART · local', daily: 60, why: 'Arad: bugetul de dimineață înapoi' },
  ] },
  // 26.10, the owner: Timișoara only LipoSonix and gușă (Restart off); what works very well gets more, so-so less.
  // Last 7 days, a booking's cost against the offer's price (15% very good, 30% bad):
  { id: 'plan-2026-10-26', why: 'decizia voastră din 26.10', actions: [
    { campaignId: '120251418278340103', name: 'TM RESTART · fără ace', status: 'PAUSED', why: 'TM: doar LipoSonix și gușă (Restart oprit)' },
    { campaignId: '120251400568370103', name: 'TM RESTART · local', status: 'PAUSED', why: 'TM: doar LipoSonix și gușă (Restart oprit)' },
    { campaignId: '120251401215320103', name: 'TM HIFU G · sezon', factor: 1.2, why: 'merge foarte bine: programarea la 21 lei (10 din 24 de leaduri)' },
    { campaignId: '120251400890520103', name: 'TM HIFU G · hifu gușă', factor: 1.2, why: 'merge foarte bine: programarea la 27 lei (10 din 29), 3 au venit' },
    { campaignId: '120251418156000103', name: 'tm vid 3 lipo 09.09 - copie', factor: 1.2, why: 'LipoSonix TM: 640 lei încasați din 199 cheltuiți' },
    { campaignId: '120251418098280103', name: 'AR HIFU G · sezon', factor: 0.8, why: 'merge so-so: programarea la 47 lei (5 din 20)' },
    { campaignId: '120251389243100103', name: 'AR RESTART · local', factor: 0.8, why: 'merge so-so săptămâna asta: programarea la 58 lei (4 din 20)' },
  ] },
  { id: 'ar-lipo-gusa-2026-10-24', city: /(^|[^a-z])ar([^a-z]|$)|arad/i, match: /lipo|gu[sș][aă]|b[aă]rbi|hifu/i, factor: 1.3, cap: 150,
    why: 'Arad are loc de programări: mai mult buget la LipoSonix și gușă (cerut de voi pe 24.10)' },
];

// who hears about it: the admin account named George (as the guard; api/_lib/notify.js ownerIds)
const { ownerIds } = require('./notify');
const day = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(t));
// a job's day is in its id; one still undone 3 days later is given up (its intent is stale by then), with a word
const dayOf = (j) => (String(j.id).match(/\d{4}-\d{2}-\d{2}/) || [''])[0];
const expiredById = (j) => !!dayOf(j) && Date.now() - Date.parse(dayOf(j) + 'T00:00:00+02:00') > 3 * 864e5;
const short = (s) => String(s || '').replace(/^(TM|AR) /, '').slice(0, 40);
const same = (a, b) => Math.round(Number(a) * 100) === Math.round(Number(b) * 100);

// a picture of brand_asset/ads/ (this repository, public): from the site itself (the same file the Transit card shows),
// else from GitHub's raw files; with its hash (a transit ad goes on Meta only as he approved it, ads-transit.js)
async function sitePicture(file) {
  // 'aparate:<name>': a device picture, from the admin's private store (6.12, nothing for the device on the website)
  if (String(file).startsWith('aparate:')) {
    const buf = await require('./aparate-media-once').read(String(file).slice(8)).catch(() => null);
    if (buf && buf.length > 10000 && buf[0] === 0xff && buf[1] === 0xd8) return { base64: buf.toString('base64'), hash: require('./ads-transit').hashOf(buf) };
    return { error: 'poza lipsește din admin (' + file + ')' };
  }
  const tries = ['https://www.centrul360.com/brand_asset/ads/', 'https://raw.githubusercontent.com/geotimo88898-lgtm/centrul360-website/main/brand_asset/ads/'];
  let why = '';
  for (const base of tries) {
    try {
      const r = await fetch(base + encodeURIComponent(file));
      const buf = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
      if (buf && buf.length > 10000 && buf[0] === 0xff && buf[1] === 0xd8) return { base64: buf.toString('base64'), hash: require('./ads-transit').hashOf(buf) };
      why = 'poza ' + r.status;
    } catch (e) { why = 'poza: ' + e.message; }
  }
  return { error: why || 'poza lipsește' };
}
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
// One run at a time (two clocks landing together would apply a job twice): data/ads-once.json `running` (when) and
// `runBy` (which run), taken with a compare-and-set before anything else, so two runs never both pass; renewed after each
// ad made and as its saves go (at least every half minute), given back at the end, each time only while it is still this
// run's (a save never writes these two, so none undoes another run's claim). A lock not renewed for this long belongs to
// a run that is gone (one riding on an answer, api/portal-pulse.js, is cut 30 s after it): the clock takes it then
const LOCK_MS = 5 * 60e3;
// a claim (below) lives as long as a run can (the Worker's scheduled event: 15 minutes at most)
const CLAIM_MS = 15 * 60e3;
async function lockTake(me) {
  const { data, etag } = await readJSONTagged(KEY, {});
  const d = data && typeof data === 'object' ? data : {};
  if (d.running && Date.now() - Date.parse(d.running) < LOCK_MS) return false;
  d.running = new Date().toISOString(); d.runBy = me;
  return writeJSONIf(KEY, d, etag, { quiet: true });
}
// renewed: its new time; '' when another run holds it now
async function lockTouch(me) {
  for (let i = 0; i < 6; i++) {
    const { data, etag } = await readJSONTagged(KEY, {});
    if (!data || data.runBy !== me) return '';
    data.running = new Date().toISOString();
    if (await writeJSONIf(KEY, data, etag, { quiet: true })) return data.running;
    await sleep(40 + Math.random() * 120);
  }
  return '';
}
async function lockFree(me) {
  for (let i = 0; i < 6; i++) {
    const { data, etag } = await readJSONTagged(KEY, {});
    if (!data || data.runBy !== me) return;
    data.running = null; delete data.runBy;
    if (await writeJSONIf(KEY, data, etag, { quiet: true })) return;
    await sleep(40 + Math.random() * 120);
  }
}
// The second guard: each ad, and each new campaign, is claimed right before it is made (a compare-and-set on
// data/ads-once-claims.json), so not even two runs at once (one that took over the lock from a run that hung) make it
// twice. A claim stays as long as a run can live; after that its run is gone, and what it made is found on Meta first, by
// name.
const CLAIMS = 'data/ads-once-claims.json';
async function claim(keys, me) {
  for (let i = 0; i < 6; i++) {
    const { data, etag } = await readJSONTagged(CLAIMS, {});
    // (the very first claim: the document is made first, so that one too is a compare-and-set)
    if (!etag && i === 0) { await createOnce(CLAIMS, '{}').catch(() => false); continue; }
    const d = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    const now = Date.now();
    if (keys.some((k) => d[k] && d[k].by !== me && now - Date.parse(d[k].at) < CLAIM_MS)) return false;
    Object.keys(d).forEach((k) => { if (now - Date.parse(d[k].at) > 7 * 864e5) delete d[k]; });
    keys.forEach((k) => { d[k] = { at: new Date(now).toISOString(), by: me }; });
    if (await writeJSONIf(CLAIMS, d, etag, { quiet: true })) return true;
    await sleep(40 + Math.random() * 120);
  }
  return false;
}
// given back when Meta refused it (publish() takes back what it made): the next clock tries it again
async function unclaim(keys, me) {
  for (let i = 0; i < 6; i++) {
    const { data, etag } = await readJSONTagged(CLAIMS, {});
    const d = data && typeof data === 'object' && !Array.isArray(data) ? data : {};
    const ours = keys.filter((k) => d[k] && d[k].by === me);
    if (!ours.length) return;
    ours.forEach((k) => { delete d[k]; });
    if (await writeJSONIf(CLAIMS, d, etag, { quiet: true })) return;
    await sleep(40 + Math.random() * 120);
  }
}
// a campaign a run cut short began (its ids never written down): on Meta by its name, made since that attempt began, with
// its ad set; { none } when there is none, null when Meta can't be asked now (then nothing new is made: never twice)
async function twinOf(conn, c, adsetName, since) {
  const tok = conn.userToken;
  const ex = await ads.call('GET', '/' + conn.adAccountId + '/campaigns', tok, { fields: 'id,name,created_time', limit: '500', effective_status: JSON.stringify(ads.LIVE) }).catch(() => null);
  if (!ex || !ex.ok) return null;
  const t = (ex.j.data || []).find((x) => x.name === c.name && (Date.parse(String(x.created_time || '')) || 0) >= since);
  if (!t) return { none: true };
  const sets = await ads.call('GET', '/' + t.id + '/adsets', tok, { fields: 'id,name', limit: '25' }).catch(() => null);
  if (!sets || !sets.ok) return null;
  const list = sets.j.data || [];
  const set = list.find((x) => x.name === adsetName) || (list.length === 1 ? list[0] : null);
  return { campaignId: String(t.id), adsetId: set ? String(set.id) : '' };
}
// the site's pixel shared with the connected ad account (the call of api/_lib/pixel-share.js), by the pixel's business;
// Meta's own words when it refuses
async function sharePixel(conn, pixel, business) {
  const tok = conn.userToken, act = conn.adAccountId;
  const words = (j) => { const e = (j && j.error) || {}; return [e.error_user_title, e.error_user_msg, e.message].filter(Boolean).join(' · ') + (e.code ? ' (cod ' + e.code + (e.error_subcode ? '/' + e.error_subcode : '') + ')' : ''); };
  const has = async () => { const r = await ads.call('GET', '/' + act + '/adspixels', tok, { fields: 'id,name', limit: '100' }); return r.ok ? (r.j.data || []).some((x) => String(x.id) === pixel) : null; };
  if (await has()) return { ok: true, already: true };
  const r = await ads.call('POST', '/' + pixel + '/shared_accounts', tok, { account_id: act.replace(/^act_/, ''), business });
  if (!r.ok || r.j.error) return { ok: false, error: words(r.j) || 'Meta n-a răspuns' };
  return { ok: true, answer: r.j, seen: await has() };
}
// what the site ads job made (ids, ads counted, the last refusal), for /api/clock-status; held: a Transit job with nothing
// of the owner's yes to make now (api/ads-site-tick.js leaves it alone)
async function siteSummary() {
  const doc = (await readJSON(KEY, {})) || {};
  const G = JOBS.some((x) => x.transit) ? await require('./ads-transit').gate(JOBS, doc, { peek: true }) : null;
  const out = {};
  for (const j of JOBS.filter((x) => x.site)) {
    const st = (doc.site || {})[j.id] || {};
    out[j.id] = { done: !!(doc.done || {})[j.id], held: !!j.transit && !(G && G.runnable(j)), campaigns: j.site.campaigns.map((c) => { const sc = st[c.name] || {}; return { name: c.name, campaignId: sc.campaignId || '', adsetId: sc.adsetId || '', ads: sc.ads || {}, error: sc.error || '', warning: sc.warning || '', lal: sc.lal || undefined, reach: sc.reach || undefined }; }), pixel: st.pixelAnswer || null, paused: st.paused || null };
  }
  return out;
}

// the B2B job's form (ELYSION): Meta's parameters, as fb-form-create.js builds them but with its own questions and ending;
// v: 0 as given, 1 the intro as a list of its sentences, 2 that and the ending's title without the emoji
function b2bFormParams(f, v) {
  const sentences = String(f.intro.text).split(/(?<=\.)\s+/).filter(Boolean).slice(0, 5);
  const p = {
    name: f.name, locale: f.locale || 'RO_RO', questions: f.questions,
    privacy_policy: { url: 'https://www.centrul360.com/politica-de-confidentialitate', link_text: f.privacyText || 'Politica de confidențialitate' },
    follow_up_action_url: 'https://www.centrul360.com', block_display_for_non_targeted_viewer: true,
    is_optimized_for_quality: f.volume ? false : true, // „Higher intent”: a review screen before sending; f.volume (6.12, George: „1. bun”): „More volume”, no review screen
    context_card: v >= 1 ? { title: f.intro.title, style: 'LIST_STYLE', content: sentences, button_text: f.button || 'Continuă' } : { title: f.intro.title, style: 'PARAGRAPH_STYLE', content: [f.intro.text], button_text: f.button || 'Continuă' },
    thank_you_page: Object.assign({}, f.ending, { country_code: f.country || 'RO' }, v >= 2 ? { title: String(f.ending.title).replace(/[^\p{L}\p{N} .,!?]/gu, '').trim() } : {}),
  };
  return p;
}
// Meta's ids for the audience hint (its targeting search): an interest or behaviour of exactly that name, else the first
// whose name holds it; one not found is left out (written down)
async function b2bHints(conn, interests, behaviors) {
  const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const pick = (list, w) => list.find((x) => fold(x.name) === fold(w)) || list.find((x) => fold(x.name).includes(fold(w)));
  const out = { interests: [], behaviors: [], missing: [] };
  for (const w of interests) {
    const r = await ads.call('GET', '/search', conn.userToken, { type: 'adinterest', q: w, limit: '25', locale: 'en_US' });
    const hit = r.ok ? pick(r.j.data || [], w) : null;
    if (hit) out.interests.push({ id: String(hit.id), name: hit.name }); else out.missing.push(w + (r.ok ? '' : ' (căutarea: ' + ((r.j.error || {}).message || 'eroare') + ')'));
  }
  if (behaviors.length) {
    const r = await ads.call('GET', '/search', conn.userToken, { type: 'adTargetingCategory', class: 'behaviors', limit: '1000', locale: 'en_US' });
    const list = r.ok ? r.j.data || [] : [];
    for (const w of behaviors) {
      const hit = pick(list, w);
      if (hit) { out.behaviors.push({ id: String(hit.id), name: hit.name }); continue; }
      // not a behaviour: maybe an interest of that name
      const r2 = await ads.call('GET', '/search', conn.userToken, { type: 'adinterest', q: w, limit: '25', locale: 'en_US' });
      const hit2 = r2.ok ? pick(r2.j.data || [], w) : null;
      if (hit2) out.interests.push({ id: String(hit2.id), name: hit2.name }); else out.missing.push(w);
    }
  }
  return out;
}
// the ad set's audience: all of Romania, the ages, everyone, Advantage+ audience on (the hints as suggestions), no
// placements named (Advantage+ placements). v: 0 the ages as asked; 1 Meta's way with Advantage+ audience (the youngest
// age as a control, 25-60 as its suggestion); 2 the youngest age alone; 3 as 1 without the hints
function b2bTargeting(c, hints, v) {
  const geo = { countries: c.countries || ['RO'], location_types: ['home', 'recent'] }; // c.countries: e.g. the EU (6.12, the laser for salons in Europe)
  if (c.regionKeys && c.regionKeys.length) geo.regions = c.regionKeys.map((key) => ({ key: String(key) })); // Meta's own keys, already checked (6.12)
  else if (hints.regions && hints.regions.length) geo.regions = hints.regions.map((r) => ({ key: r.key })); // c.regions: parts of other countries (within 12 h by car)
  const t = { geo_locations: geo, age_min: c.ages[0], targeting_automation: { advantage_audience: 1 } };
  if (v === 0) t.age_max = c.ages[1];
  if (v === 1 || v === 3) { t.age_max = 65; t.age_range = [c.ages[0], c.ages[1]]; }
  const spec = {};
  if (hints.interests.length) spec.interests = hints.interests;
  if (hints.behaviors.length) spec.behaviors = hints.behaviors;
  if (v !== 3 && Object.keys(spec).length) t.flexible_spec = [spec];
  return t;
}

// opts.only: these jobs and no other. opts.clock: the 5-minute clock's run (api/ads-site-tick.js, inside the Worker's
// scheduled event): only it makes what the owner approved in Transit reclame (a run riding on an answer, as
// api/portal-pulse.js's, may be cut 30 s after it, in the middle of making a campaign)
async function run(opts) {
  const o = opts || {};
  // the once-only lead fixes of 3.12 (new forms tied to their own offers; the new-lead message George asked to send again):
  // also here, on the hourly clock and the portal's pulse, in case the minute clock does not reach api/leads-tick.js
  if (!o.only) for (const m of [() => require('./form-offer-once'), () => require('./pay-msgs-off-once'), () => require('./form-offer-0712-once'), () => require('./lead-resend-once'), () => require('./lead-welcome-catchup-once'), () => require('./sarb-msg-once'), () => require('./aparate-media-once'), () => require('./page-summitlane-once'), () => require('./withdrawal')]) { try { await m().run(); } catch (e) { console.error('ads-once once', e.message); } }
  const only = Array.isArray(o.only) && o.only.length ? new Set(o.only.map(String)) : null;
  // Transit reclame (the owner, 2.12): a job with transit makes only what he approved (api/_lib/ads-transit.js), and a
  // refusal that lasts is given up 3 days after his yes, not after the job's date; a store that can't be read holds them
  const TA = require('./ads-transit'), transit = JOBS.some((j) => j.transit);
  const ALL = { runnable: () => true, adOk: () => true, campaignOk: () => true, open: () => false, allMade: () => true, gaveUp: () => false, media: () => ({}), fp: () => '', late: () => false };
  // (a job with notBefore waits for that moment: e.g. an offer's campaigns stopped when the offer ends)
  // (11.12) a site job (new campaigns, a video Meta fetches and processes for a minute or more) only on the 5-minute clock
  // (api/ads-site-tick.js, the Worker's scheduled event): an open portal's pulse runs this after its answer, with seconds
  // to live, and was cut off mid-upload again and again, keeping the lock and the new ads from ever being made
  const may = (d, G) => (j) => !(d.done || {})[j.id] && !(j.notBefore && Date.now() < Date.parse(j.notBefore)) && (!only || only.has(j.id)) && (!(j.transit || j.site) || o.clock) && G.runnable(j);
  // a first look, without a word or a write: most runs find nothing to do and take nothing
  const first = (await readJSON(KEY, {})) || {};
  if (!JOBS.some(may(first, transit ? await TA.gate(JOBS, first, { peek: true }) : ALL))) return { skipped: 'nothing' };
  const me = crypto.randomBytes(6).toString('hex');
  if (!(await lockTake(me))) return { skipped: 'running' };
  let doc = null, touched = Date.now();
  // after each ad made, and as the saves go (half a minute after the last time): the lock renewed; taken by another run
  // meanwhile (this one hung): this one stops here. (`running` stays as read in doc: a save merges onto the stored one)
  const renew = async () => { if (!(await lockTouch(me))) throw new Error('ads-once: the run lock went to another run'); touched = Date.now(); };
  const save = async () => { await writeJSON(KEY, doc, { quiet: true }); if (Date.now() - touched > 30e3) await renew(); };
  const out = [], problems = [];
  try {
    // a read that fails throws: nothing is applied and nothing overwritten this hour (a doc read as empty would apply
    // every job again, on an account that is already as the owners want it); the object as read, so every save lands on
    // the version it read (_lib/store.js)
    doc = (await readJSON(KEY, {})) || {};
    doc.done = doc.done || {}; doc.log = doc.log || [];
    // the gate after the lock: what he approved, as he saw it, synced now
    const G = transit ? await TA.gate(JOBS, doc) : ALL;
    const expired = (j) => (j.transit ? G.late(j) : expiredById(j));
    const todo = JOBS.filter(may(doc, G));
    if (!todo.length) return { skipped: 'nothing' };
    const conn = await loadConnection(readJSON);
    if (!conn.userToken || !conn.adAccountId) return { skipped: 'not_connected' };
    const ids = await ownerIds({ readJSON });
    // a word to the owner, each tag once a day (a refusal that lasts isn't repeated every hour)
    const tell = async (n) => {
      doc.told = doc.told || {};
      if (doc.told[n.tag] === day(Date.now())) return;
      doc.told[n.tag] = day(Date.now());
      await save();
      return notifyMany({ readJSON, writeJSON }, ids, Object.assign({ kind: 'alert', go: 'reclame', ownerPush: n.tone === 'bad' }, n)).catch((e) => console.error('ads-once tell:', e.message));
    };
    const logged = (j, a) => doc.log.some((e) => e.job === j.id && e.campaignId === a.campaignId && (e.status || 'budget') === (a.status || 'budget')); // a budget and a switch on the same campaign are two
    // Google Ads (30.11, api/_lib/google-ads.js): a list of changes on the clinic's account, all or nothing: a campaign with
    // its budget, ad groups, keywords and ads in one go (temporary ids -1, -2...; customers/{cid}/… for the account), a
    // switch, a budget. Through the API when Google lets the project in (checked first with validateOnly), otherwise the
    // Google Ads script takes it on its next run (api/_lib/gads-bridge.js). Either way it is claimed once (a lock), so it is
    // never made twice; what the script made is written down here when it reports
    for (const j of todo.filter((x) => x.gads)) {
      const GA = require('./google-ads'), BR = require('./gads-bridge');
      const bj = await BR.jobsDoc();
      if (bj.done[j.id]) {
        const b = bj.done[j.id];
        doc.done[j.id] = b.at;
        doc.log.push({ job: j.id, at: b.at, gads: b.ok ? 'done' : 'refused', by: b.by, results: b.results, errors: b.errors, why: j.why });
        await save();
        if (b.ok) out.push(j.id);
        await tell(b.ok ? { tone: 'good', tag: 'once-done-' + j.id, title: 'GOOGLE ADS ✅ - ' + j.why, text: (b.results || []).length + ' schimbări făcute în cont.' }
          : { tone: 'bad', tag: 'once-gads-' + j.id, title: 'GOOGLE ADS ⚠️ - ' + j.why, text: String((b.errors || []).join(' | ') || 'refuzat').slice(0, 220) });
        continue;
      }
      if (bj.claimed[j.id]) continue; // the script is on it
      // what it names of an earlier job ({made:<job>:<n>}) from that job's results (gads-bridge.js opsOf): not made yet, it
      // waits; nothing left to do (e.g. a promotion once the offer is over): closed, written down, never served
      let ops = BR.opsOf(j, bj.done, '{cid}');
      if (!ops) continue;
      // its pictures read from the site ({img:…}, gads-push.js): not readable now, it waits
      if (ops.length && !(ops = await BR.withMedia(ops))) continue;
      if (!ops.length) { doc.done[j.id] = new Date().toISOString(); doc.log.push({ job: j.id, at: doc.done[j.id], gads: 'nothing', why: j.why }); await save(); continue; }
      let r;
      try {
        const st = await GA.summary();
        if (!(st.connected && st.customerId && st.check && st.check.ok)) continue; // the script in Google Ads takes it
        // only on the clinic's own account (3.12: the Cloud login saw another account, 196-045-0464, not the clinic's 564-501-6241)
        { const seen = ((await readJSON('data/gads-bridge.json', {})) || {}).seen || {}; if (!seen.account || String(st.customerId).replace(/\D/g, '') !== String(seen.account).replace(/\D/g, '')) continue; }
        r = await GA.mutate(ops, { validateOnly: true });
        if (!r.error) {
          if (!(await BR.claim(j.id, 'api'))) continue;
          r = await GA.mutate(ops);
          await BR.finish(j.id, 'api', r.error ? { ok: false, errors: [r.error + ' ' + (r.message || '')] } : { ok: true, results: (r.results || []).map((x) => x.resourceName) });
        }
      } catch (e) { r = { error: e.message }; }
      if (r.error) {
        problems.push(j.id + ': ' + r.error);
        doc.log.push({ job: j.id, at: new Date().toISOString(), gads: 'refused', error: r.error, message: r.message || '', hint: r.hint || '' });
        if (expired(j)) doc.done[j.id] = new Date().toISOString();
        await save();
        await tell({ tone: 'bad', tag: 'once-gads-' + j.id, title: 'GOOGLE ADS ⚠️ - ' + j.why, text: String(r.hint || r.message || r.error).slice(0, 220) });
        continue;
      }
      doc.done[j.id] = new Date().toISOString();
      doc.gads = doc.gads || {};
      doc.gads[j.id] = r.results;
      doc.log.push({ job: j.id, at: new Date().toISOString(), gads: 'done', results: r.results, why: j.why });
      await save();
      out.push(j.id);
      await tell({ tone: 'good', tag: 'once-done-' + j.id, title: 'GOOGLE ADS ✅ - ' + j.why, text: r.results.length + ' schimbări făcute în cont.' });
    }
    // a list of decided changes: a campaign switched on / off, or its budget (a number, or times a factor; 10 to 150 lei).
    // Every change is written down the moment Meta confirms it (a run cut short never repeats it); one already in
    // place is written down as such (not shown as a change); a refused one is told once, and tried again next hour
    for (const j of todo.filter((x) => x.actions)) {
      const failed = [];
      // a job on the old ad account „centru pls” (24.11, George reconnected it: the proven campaigns there): the same
      // changes, on that account's campaigns of ours (its own scope, its money in lei); any other account is refused
      // and (24.11, George switched Integrări to centru pls) the summitlane account act_989208510351291, its C360 campaigns: on/off only
      const OTHER = { act_4502494523405059: true, act_989208510351291: 'status' };
      if (j.act && !OTHER[j.act]) { console.error('ads-once: account not allowed', j.act); continue; }
      const cn = j.act ? Object.defineProperty(Object.assign({}, conn, { adAccountId: j.act, scope: require('./ads-scope').forAccount(require('./ads-scope').DEFAULT, j.act) }), 'fx', { value: 0, enumerable: false }) : conn;
      for (let a of j.actions) {
        if (logged(j, a)) continue;
        if (j.act && OTHER[j.act] === 'status' && !a.status) { console.error('ads-once: only on/off on', j.act); continue; }
        const base = { job: j.id, at: new Date().toISOString(), campaignId: a.campaignId, campaignName: a.name, why: a.why };
        if (a.status) {
          const r = await ads.act(cn, { action: 'status', id: a.campaignId, status: a.status });
          if (r.error) { failed.push(short(a.name) + ': ' + r.error); console.error('ads-once:', a.campaignId, r.error); continue; }
          await AC.switched(a.campaignId, a.status).catch(() => {});
          doc.log.push(Object.assign(base, { status: a.status }));
          out.push(a.campaignId);
        } else if (a.geoNames) {
          // places named, resolved to Meta's keys here (6.12, the laser for Europe: the first resolution took Saxony-Anhalt
          // for Saxony and missed Bavaria, Poland and Greece): a region is taken only when its name is one of the names
          // given, word for word (diacritics and „Voivodeship” aside); one not found stops the change and is written down
          // with what Meta offered, nothing half done
          const fl = (x) => String(x || '').split(',')[0].replace(/ł/g, 'l').replace(/Ł/g, 'L').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bvoivodeship\b|\bregion\b|\bstate of\b|\bfree\b/g, '').replace(/[^a-z]+/g, ' ').trim();
          const geo = { countries: a.geoNames.countries, location_types: ['home', 'recent'], regions: [] }, miss = [];
          for (const g of a.geoNames.regions) {
            let hit = null; const offered = [];
            for (const q of g.q) {
              const r = await ads.call('GET', '/search', cn.userToken, { type: 'adgeolocation', location_types: JSON.stringify(['region']), q, country_code: g.country, limit: '25' });
              const list = r.ok ? (r.j.data || []).filter((x) => x.country_code === g.country) : [];
              list.forEach((x) => { if (!offered.includes(x.name)) offered.push(x.name); });
              hit = list.find((x) => g.names.some((n) => fl(n) === fl(x.name)));
              if (hit) break;
            }
            if (hit) { if (!geo.regions.some((x) => x.key === String(hit.key))) geo.regions.push({ key: String(hit.key), name: hit.name }); }
            else miss.push(g.country + ' ' + g.names[0] + ' (Meta: ' + (offered.slice(0, 8).join(', ') || 'nimic') + ')');
          }
          if (miss.length) { failed.push(short(a.name) + ': regiuni negăsite: ' + miss.join('; ')); doc.log.push({ job: j.id, at: new Date().toISOString(), why: 'regiuni negăsite, nimic schimbat: ' + miss.join('; ') }); await save(); continue; }
          a = Object.assign({}, a, { targeting: { geo_locations: { countries: geo.countries, location_types: geo.location_types, regions: geo.regions.map((x) => ({ key: x.key })) } }, regionsFound: geo.regions.map((x) => x.name + ' ' + x.key) });
        }
        if (a.status) {
          // (unreachable: a status was handled above)
        } else if (a.targeting) {
          // a change to an ad set's audience (30.11: Meta's own widening of a retargeting switched off): the ad set's
          // audience as Meta keeps it, the given keys set on it, written back whole; only an ad set of ours
          // a.ofCampaign (4.12): campaignId is a campaign; its (first) ad set is the one changed
          if (a.ofCampaign) {
            const cg = await ads.call('GET', '/' + a.campaignId, cn.userToken, { fields: 'adsets{id}' });
            const sid = cg.ok && cg.j && cg.j.adsets && cg.j.adsets.data && cg.j.adsets.data[0] && cg.j.adsets.data[0].id;
            if (!sid) { failed.push(short(a.name) + ': setul campaniei nu se găsește'); continue; }
            a = Object.assign({}, a, { campaignId: sid, ofCampaign: false });
          }
          const g = await ads.call('GET', '/' + a.campaignId, cn.userToken, { fields: 'account_id,targeting,campaign{name}' });
          if (!g.ok || !g.j || !g.j.targeting) { failed.push(short(a.name) + ': setul nu se citește'); continue; }
          if ('act_' + g.j.account_id !== cn.adAccountId || !ads.ours(cn, (g.j.campaign && g.j.campaign.name) || '')) { failed.push(short(a.name) + ': setul nu e al nostru'); continue; }
          const t = Object.assign({}, g.j.targeting, a.targeting);
          const r = await ads.call('POST', '/' + a.campaignId, cn.userToken, { targeting: JSON.stringify(t) });
          if (!r.ok) { const e = (r.j && r.j.error) || {}; failed.push(short(a.name) + ': ' + (e.error_user_msg || e.message || 'Meta')); continue; }
          doc.log.push(Object.assign(base, { targeting: a.targeting }));
          out.push(a.campaignId);
        } else if (a.clearEnd) {
          // an ad set's end date taken off (3.12: George switched a finished campaign back on): every ad set of the campaign
          // with an end date runs on with none (Meta: end_time 0); if Meta refuses that, the end moves a year out
          const g = await ads.call('GET', '/' + a.campaignId, cn.userToken, { fields: 'account_id,name,adsets{id,end_time}' });
          if (!g.ok || !g.j) { failed.push(short(a.name) + ': campania nu se citește'); continue; }
          if ('act_' + g.j.account_id !== cn.adAccountId || !ads.ours(cn, g.j.name || '')) { failed.push(short(a.name) + ': campania nu e a noastră'); continue; }
          const sets = ((g.j.adsets || {}).data || []).filter((x) => x.end_time);
          let bad = '';
          for (const x of sets) {
            let r = await ads.call('POST', '/' + x.id, cn.userToken, { end_time: '0' });
            if (!r.ok) r = await ads.call('POST', '/' + x.id, cn.userToken, { end_time: new Date(Date.now() + 365 * 864e5).toISOString().slice(0, 19) + '+0000' });
            if (!r.ok) { const e = (r.j && r.j.error) || {}; bad = e.error_user_msg || e.message || 'Meta'; }
          }
          if (bad) { failed.push(short(a.name) + ': ' + bad); continue; }
          doc.log.push(Object.assign(base, { endCleared: sets.map((x) => x.id + ' ' + x.end_time) }));
          out.push(a.campaignId);
        } else {
          const b = await ads.budgetOf(cn, a.campaignId);
          if (b.error) { failed.push(short(a.name) + ': ' + b.error); console.error('ads-once:', a.campaignId, b.error); continue; }
          const to = Math.max(10, Math.min(a.max || 150, a.daily || Math.round(b.daily * a.factor))); // a.max: a budget the owner named above 150 (6.12: the laser, 250)
          if (same(b.daily, to)) { doc.log.push(Object.assign(base, { budgetId: b.id, from: b.daily, to, unchanged: true })); await save(); continue; }
          const r = await ads.act(cn, { action: 'budget', id: b.id, daily: to });
          if (r.error) { failed.push(short(a.name) + ': ' + r.error); console.error('ads-once:', a.campaignId, r.error); continue; }
          doc.log.push(Object.assign(base, { budgetId: b.id, from: b.daily, to }));
          out.push(a.campaignId);
        }
        await save();
      }
      if (!failed.length) {
        doc.done[j.id] = new Date().toISOString();
        await save();
        // one word when the whole list is done: what changed (a job that found everything already in place says nothing)
        const did = doc.log.filter((e) => e.job === j.id && !e.unchanged);
        if (did.length) await tell({ tone: 'good', tag: 'once-done-' + j.id, title: 'FĂCUT ✅ - ' + (j.why || 'ce ați cerut'),
          text: did.map((e) => short(e.campaignName) + ': ' + (e.status ? (e.status === 'ACTIVE' ? 'pornită' : 'oprită') : e.to + ' lei/zi')).join(' · ') });
      } else if (expired(j)) {
        doc.done[j.id] = new Date().toISOString();
        doc.log.push({ job: j.id, at: new Date().toISOString(), expired: true, why: failed.join(' · ') });
        await save();
        await tell({ tone: 'bad', tag: 'once-expired-' + j.id, title: 'NEFĂCUT ⚠️ - ' + (j.why || 'ce ați cerut'), text: 'Meta a refuzat 3 zile la rând, renunț: ' + failed.join(' · ') });
      } else {
        problems.push(...failed);
        await tell({ tone: 'bad', tag: 'once-fail-' + j.id, title: 'NU ÎNCĂ ⚠️ - ' + (j.why || 'ce ați cerut'), text: 'Meta a refuzat, mai încerc din oră în oră: ' + failed.join(' · ') });
      }
    }
    // Meta's automated rules on our campaigns switched off (META_RULES_OFF): read whole, each one judged by what it acts
    // on; one disabled is written down the moment Meta confirms it (a run cut short never repeats it)
    for (const j of todo.filter((x) => x.rules)) {
      const SC = require('./ads-scope');
      const cn = Object.defineProperty(Object.assign({}, conn, { adAccountId: j.act, scope: SC.forAccount(SC.DEFAULT, j.act) }), 'fx', { value: 0, enumerable: false });
      const fail = async (why) => {
        if (expired(j)) { doc.done[j.id] = new Date().toISOString(); doc.log.push({ job: j.id, at: doc.done[j.id], expired: true, why }); await save(); return; }
        problems.push(j.id + ': ' + why);
        await tell({ tone: 'bad', tag: 'once-fail-' + j.id, title: 'NU ÎNCĂ ⚠️ - ' + j.why, text: 'Mai încerc: ' + why });
      };
      const lib = await ads.call('GET', '/' + j.act + '/adrules_library', cn.userToken, { fields: 'id,name,status,evaluation_spec,execution_spec', limit: '200' });
      if (!lib.ok) { await fail('regulile nu se pot citi: ' + (((lib.j || {}).error || {}).message || 'Meta')); continue; }
      const scopeOf = async (rule) => {
        const filters = ((rule.evaluation_spec || {}).filters || []);
        const idF = filters.filter((f) => /^(campaign|adset|ad)\.id$/.test(String(f.field)));
        const nameF = filters.filter((f) => /^(campaign|adset|ad)\.name$/.test(String(f.field)));
        if (idF.length) {
          const ids = [...new Set(idF.flatMap((f) => (Array.isArray(f.value) ? f.value : [f.value]).map(String)))].slice(0, 60);
          let mine = 0, other = 0;
          for (const id of ids) {
            const g = await ads.call('GET', '/' + id, cn.userToken, { fields: 'name,account_id,campaign{name}' });
            if (!g.ok) continue; // deleted: acts on nothing
            if ('act_' + g.j.account_id !== j.act || !ads.ours(cn, (g.j.campaign && g.j.campaign.name) || g.j.name)) other++; else mine++;
          }
          return !mine ? 'other' : other ? 'mixed' : 'ours';
        }
        if (nameF.length) {
          const vals = nameF.flatMap((f) => (Array.isArray(f.value) ? f.value : [f.value]).map(String));
          return vals.every((v) => ads.ours(cn, v)) ? 'ours' : vals.some((v) => ads.ours(cn, v)) ? 'mixed' : 'other';
        }
        return 'account';
      };
      const off = [], left = [];
      let failed = '';
      for (const rule of (lib.j.data || [])) {
        const type = String((rule.execution_spec || {}).execution_type || '');
        const what = { job: j.id, at: new Date().toISOString(), ruleId: String(rule.id), rule: String(rule.name || '').slice(0, 120), type, ruleStatus: rule.status };
        if (rule.status !== 'ENABLED') continue;
        if (doc.log.some((e) => e.job === j.id && e.ruleId === String(rule.id) && e.status === 'DISABLED')) continue;
        if (type === 'NOTIFICATION') { left.push(what.rule + ' (doar anunță)'); continue; }
        const sc = await scopeOf(rule);
        if (sc === 'other') continue; // another business's: never touched
        if (sc !== 'ours') { doc.log.push(Object.assign(what, { scope: sc, why: 'neatinsă: ' + (sc === 'account' ? 'se aplică pe tot contul (și pe ARANCA / BRAZI)' : 'are și campanii ale altei afaceri') })); left.push(what.rule + ' (' + (sc === 'account' ? 'tot contul' : 'amestecată') + ')'); await save(); continue; }
        const r = await ads.call('POST', '/' + rule.id, cn.userToken, { status: 'DISABLED' });
        if (!r.ok) { failed = what.rule + ': ' + (((r.j || {}).error || {}).message || 'Meta'); break; }
        doc.log.push(Object.assign(what, { scope: sc, status: 'DISABLED', why: 'regulă automată pe campaniile noastre: dezactivată' }));
        off.push(what.rule + ' (' + type + ')');
        await save();
      }
      if (failed) { await fail(failed); continue; }
      doc.done[j.id] = new Date().toISOString();
      doc.log.push({ job: j.id, at: doc.done[j.id], rules: (lib.j.data || []).length, disabled: off.length, why: off.length ? 'dezactivate: ' + off.join(', ').slice(0, 400) : 'nicio regulă activă pe campaniile noastre' });
      await save();
      await tell({ tone: left.some((x) => !/doar anunță/.test(x)) ? 'bad' : 'good', tag: 'once-done-' + j.id, title: 'FĂCUT ✅ - ' + j.why,
        text: (off.length ? 'Dezactivate: ' + off.join(', ') + '.' : 'Nicio regulă automată Meta activă pe campaniile noastre.') + (left.length ? ' Neatinse: ' + left.join(', ') + '.' : '') });
    }
    // lookalikes of a custom audience of ours (23.11, George: „la toate”): one per ratio, in one country, made once (an
    // audience of the same name already in the account is taken); the campaigns that use them pick the smallest ratio
    // with enough reach, or go without (never held for it)
    for (const j of todo.filter((x) => x.lookalike)) {
      const L = j.lookalike;
      doc.lal = doc.lal || {};
      const st = doc.lal[j.id] = doc.lal[j.id] || { ids: {} };
      const have = await ads.audienceList(conn);
      let failed = have.error ? 'publicurile: ' + have.error : '';
      for (const p of failed ? [] : L.ratios) {
        if (st.ids[p]) continue;
        const name = L.name.replace('{p}', p);
        const ex = (have.audiences || []).find((a) => a.name === name);
        if (ex) { st.ids[p] = ex.id; await save(); continue; }
        const r = await ads.lookalikeCreate(conn, { origin: L.origin, ratio: p / 100, country: L.country, name });
        if (r.error) { failed = p + '%: ' + r.error; break; }
        st.ids[p] = r.id; st.madeAt = st.madeAt || new Date().toISOString();
        doc.log.push({ job: j.id, at: new Date().toISOString(), audienceId: r.id, why: 'public asemănător ' + name });
        await save();
      }
      st.tries = (st.tries || 0) + (failed ? 1 : 0);
      if (!failed || expired(j) || st.tries >= 3) {
        if (failed) { st.error = failed; doc.log.push({ job: j.id, at: new Date().toISOString(), expired: true, why: failed }); }
        doc.done[j.id] = new Date().toISOString();
        await save();
      } else { st.error = failed; await save(); problems.push(failed); console.error('ads-once lookalike:', failed); }
    }
    // retargeting audiences (30.11, the last days of Black Friday: the offer shown to the women who already know us): each
    // kind made once (api/_lib/meta-ads.js audienceCreate), one of the same name already in the account taken; their ids
    // written down for the site campaigns that name this job (c.audJob). Instagram's needs the profile's id (accountInfo);
    // a kind that can't be made is left out and written down, the others are used
    const AUD_NAMES = { form_open: 'formular deschis, netrimis', page_engaged: 'a interacționat cu pagina', ig_engaged: 'a interacționat pe Instagram', site_visitors: 'vizitatori site' };
    for (const j of todo.filter((x) => x.audience)) {
      doc.aud = doc.aud || {};
      const st = doc.aud[j.id] = doc.aud[j.id] || { ids: {}, skipped: {} };
      const have = await ads.audienceList(conn);
      let failed = have.error ? 'publicurile: ' + have.error : '';
      let igId = '';
      if (!failed && j.audience.kinds.some((k) => k[0] === 'ig_engaged')) {
        const info = await ads.accountInfo(conn).catch(() => null);
        igId = (info && info.instagram && info.instagram.id) || '';
      }
      for (const [kind, days] of failed ? [] : j.audience.kinds) {
        const key = kind + '-' + days;
        if (st.ids[key] || st.skipped[key]) continue;
        if (kind === 'ig_engaged' && !igId) { st.skipped[key] = 'profilul de Instagram nu e legat'; await save(); continue; }
        const name = 'Retargeting · ' + AUD_NAMES[kind] + ' · ' + days + 'z';
        const ex = (have.audiences || []).find((a) => a.name === name);
        if (ex) { st.ids[key] = String(ex.id); await save(); continue; }
        const r = await ads.audienceCreate(conn, kind, days, igId);
        if (r.error) { st.skipped[key] = r.error; doc.log.push({ job: j.id, at: new Date().toISOString(), why: 'publicul ' + name + ': ' + r.error }); await save(); continue; }
        st.ids[key] = String(r.id); st.madeAt = st.madeAt || new Date().toISOString();
        doc.log.push({ job: j.id, at: new Date().toISOString(), audienceId: r.id, why: 'public cald ' + name });
        await save();
      }
      st.tries = (st.tries || 0) + (failed ? 1 : 0);
      if (!failed || expired(j) || st.tries >= 3) {
        if (failed) { st.error = failed; doc.log.push({ job: j.id, at: new Date().toISOString(), expired: true, why: failed }); }
        doc.done[j.id] = new Date().toISOString();
        await save();
      } else { st.error = failed; await save(); problems.push(failed); console.error('ads-once audiences:', failed); }
    }
    // the button of running ads changed (3.12, George: „în loc de Cumpără, Află mai multe”): each ad's creative edited in
    // place (its texts, titles and descriptions as they are, with the words from → to in the texts), one ad at a time
    for (const j of todo.filter((x) => x.ctaEdit)) {
      const E = j.ctaEdit, AE = require('./ads-edit');
      doc.cta = doc.cta || {};
      const st = doc.cta[j.id] = doc.cta[j.id] || { done: {}, err: {} };
      let left = 0;
      for (const adId of E.ads) {
        if (st.done[adId]) continue;
        if ((st.err[adId] || {}).tries >= 3) { left++; continue; }
        const cr = await AE.creativeOf(conn, adId);
        const fail = async (why) => { st.err[adId] = { why, tries: ((st.err[adId] || {}).tries || 0) + 1 }; left++; await save(); };
        if (cr.error) { await fail(cr.error); continue; }
        const p = AE.partsOf({ object_story_spec: cr.spec || {}, asset_feed_spec: cr.feed || null });
        const fd = cr.feed || null;
        const words = (k) => (fd && Array.isArray(fd[k]) ? fd[k].map((x) => x.text).filter(Boolean) : null);
        const sw = (list) => (list || []).map((t) => (E.from ? String(t).split(E.from).join(E.to || '') : t));
        const r = await AE.editAd(conn, { adId, texts: sw(words('bodies') || p.texts), headlines: words('titles') || p.headlines, descriptions: words('descriptions') || p.descriptions, cta: E.cta });
        if (r.error) { await fail(r.error); continue; }
        st.done[adId] = new Date().toISOString(); delete st.err[adId];
        doc.log.push({ job: j.id, at: st.done[adId], adId, why: 'butonul: ' + E.cta });
        await save();
      }
      if (!left) { doc.done[j.id] = new Date().toISOString(); await save(); }
      else if (Object.values(st.err).every((e) => e.tries >= 3)) { doc.done[j.id] = new Date().toISOString(); doc.log.push({ job: j.id, at: doc.done[j.id], why: 'nefăcut la ' + left + ' reclame: ' + Object.values(st.err).map((e) => e.why).join('; ') }); await save(); }
    }
    // a form's ending changed (23.11): the form copied with the new ending, registered like the old one (its leads come in
    // the same way), the offer's form for that city moved to it, then the ad switched to it (same texts and picture)
    for (const j of todo.filter((x) => x.formSite)) {
      const f = j.formSite;
      doc.forms = doc.forms || {};
      const st = doc.forms[j.id] = doc.forms[j.id] || {};
      const store = { readJSON, writeJSON };
      const fail = async (why) => {
        st.error = why; st.tries = (st.tries || 0) + 1; await save();
        console.error('ads-once form:', j.id, why);
        if (expired(j) || st.tries >= 6) {
          doc.done[j.id] = new Date().toISOString(); doc.log.push({ job: j.id, at: new Date().toISOString(), expired: true, why }); await save();
          await tell({ tone: 'bad', tag: 'once-expired-' + j.id, title: 'NEFĂCUT ⚠️ - ' + j.why, text: why });
        } else { problems.push(why); await tell({ tone: 'bad', tag: 'once-fail-' + j.id, title: 'NU ÎNCĂ ⚠️ - ' + j.why, text: 'Mai încerc din oră în oră: ' + why }); }
      };
      if (!st.newId) {
        const reg = ((await readJSON('data/fb-forms.json', {})).forms || {})[f.formId] || {};
        // (a keep form, 5.12: a copy for another offer never sets replacedBy, so the source's replacedBy is not this job's form)
        if (!f.keep && reg.replacedBy && reg.replacedBy !== f.formId) st.newId = reg.replacedBy; // made on a run cut short
        else {
          const FCp = require('./fb-form-copy');
          const more = { questions: f.questions, location: f.location, keep: !!f.keep, intro: f.intro, headline: f.headline, offerId: f.offerId }; // offerId (5.12): the new form's offer, named // the card form (23.11): its own questions and city; keep (3.12): a new form, the old one untouched
          let r = await FCp.copyOne(store, f.formId, null, Object.assign({ name: f.name, page: f.page }, more));
          // a button Meta doesn't take with the emoji: the same words without it
          if (r.error && !/are deja copie/.test(r.error)) r = await FCp.copyOne(store, f.formId, null, Object.assign({ name: f.name, page: Object.assign({}, f.page, { button_text: String(f.page.button_text).replace(/[^\p{L}\p{N} .,!?]/gu, '').trim() }) }, more));
          if (r.error) { await fail('formularul: ' + r.error); continue; }
          st.newId = r.id; st.button = r.button;
        }
        st.madeAt = new Date().toISOString();
        await save();
        doc.log.push({ job: j.id, at: new Date().toISOString(), formId: f.formId, newFormId: st.newId, why: 'formularul copiat, finalul pe site' });
        await save();
      }
      if (!st.offers && f.keep) { st.offers = ['-']; await save(); } // a new form for another offer: nothing moves to it
      if (!st.offers) {
        // the offer's form for this city (the publish window offers it; the leads keep the procedure by the form's own offerId)
        const offers = await readJSON('data/offers.json', null);
        const moved = [];
        if (Array.isArray(offers)) offers.forEach((o) => Object.keys((o && o.forms) || {}).forEach((c) => { if (String(o.forms[c]) === f.formId) { o.forms[c] = st.newId; moved.push(o.id + '/' + c); } }));
        if (moved.length) await writeJSON('data/offers.json', offers);
        const lf = await readJSON('data/leadfilter.json', null);
        if (lf && lf.forms) {
          let ch = false;
          Object.keys(lf.forms).forEach((c) => Object.keys(lf.forms[c] || {}).forEach((k) => { if (String(lf.forms[c][k]) === f.formId) { lf.forms[c][k] = st.newId; moved.push('leadfilter/' + c + '/' + k); ch = true; } }));
          if (ch) await writeJSON('data/leadfilter.json', lf);
        }
        st.offers = moved.length ? moved : ['-'];
        await save();
      }
      if (f.adId && !st.adDone) {
        const AE = require('./ads-edit');
        const cr = await AE.creativeOf(conn, f.adId);
        if (cr.error) { await fail('reclama: ' + cr.error); continue; }
        const p = AE.partsOf({ object_story_spec: cr.spec || {}, asset_feed_spec: cr.feed || null });
        if (p.formId !== st.newId) {
          if ((st.edits || 0) >= 2) { await fail('reclama nu a trecut pe formularul nou (' + p.formId + ')'); continue; }
          const fd = cr.feed || null;
          const list = (k) => (fd && Array.isArray(fd[k]) ? fd[k].map((x) => x.text).filter(Boolean) : null);
          st.edits = (st.edits || 0) + 1; await save();
          const r = await AE.editAd(conn, { adId: f.adId, texts: list('bodies') || p.texts, headlines: list('titles') || p.headlines, descriptions: list('descriptions') || p.descriptions, cta: p.cta, formId: st.newId });
          if (r.error) { await fail('reclama: ' + r.error); continue; }
          st.creativeId = r.creativeId;
          const back = await AE.creativeOf(conn, f.adId);
          const p2 = back.error ? {} : AE.partsOf({ object_story_spec: back.spec || {}, asset_feed_spec: back.feed || null });
          if (p2.formId !== st.newId) { await fail('reclama arată încă formularul ' + (p2.formId || '?')); continue; }
        }
        st.adDone = new Date().toISOString();
        doc.log.push({ job: j.id, at: new Date().toISOString(), adId: f.adId, campaignName: f.campaign, formId: st.newId, why: 'reclama trimite în formularul nou' });
        await save();
        out.push(f.adId);
      }
      // every ad of ours (C360 …, running or paused) still sending into one of these forms moves to the new one too; a
      // running ad Meta refuses holds the job (tried again next hour), a paused one is only written down
      if (Array.isArray(f.moveFrom) && f.moveFrom.length && !st.movedAll) {
        const AE = require('./ads-edit');
        const list = await ads.adForms(conn);
        if (list.error) { await fail('reclamele: ' + list.error); continue; }
        st.moved = st.moved || {};
        let hold = '';
        for (const a of (list.rows || []).filter((x) => f.moveFrom.includes(x.formId))) {
          if (st.moved[a.adId] && st.moved[a.adId].ok) continue;
          const info = await ads.call('GET', '/' + a.adId, conn.userToken, { fields: 'campaign{name}' });
          const cname = (info.ok && info.j.campaign && info.j.campaign.name) || '';
          if (!cname || !ads.ours(conn, cname)) continue;
          const tries = (st.moved[a.adId] && st.moved[a.adId].tries) || 0;
          if (tries >= 2) { if (a.status === 'ACTIVE') hold = hold || short(cname) + ': nu a trecut pe formularul nou'; continue; }
          const cr = await AE.creativeOf(conn, a.adId);
          if (cr.error) { st.moved[a.adId] = { tries: tries + 1, error: cr.error, campaign: cname }; await save(); if (a.status === 'ACTIVE') hold = hold || short(cname) + ': ' + cr.error; continue; }
          const p = AE.partsOf({ object_story_spec: cr.spec || {}, asset_feed_spec: cr.feed || null });
          const fd = cr.feed || null;
          const words = (k) => (fd && Array.isArray(fd[k]) ? fd[k].map((x) => x.text).filter(Boolean) : null);
          st.moved[a.adId] = { tries: tries + 1, campaign: cname, from: a.formId }; await save();
          const r = await AE.editAd(conn, { adId: a.adId, texts: words('bodies') || p.texts, headlines: words('titles') || p.headlines, descriptions: words('descriptions') || p.descriptions, cta: p.cta, formId: st.newId });
          if (r.error) { st.moved[a.adId].error = r.error; await save(); if (a.status === 'ACTIVE') hold = hold || short(cname) + ': ' + r.error; continue; }
          const back = await AE.creativeOf(conn, a.adId);
          const p2 = back.error ? {} : AE.partsOf({ object_story_spec: back.spec || {}, asset_feed_spec: back.feed || null });
          st.moved[a.adId] = Object.assign(st.moved[a.adId], { ok: p2.formId === st.newId, creativeId: r.creativeId, status: a.status });
          doc.log.push({ job: j.id, at: new Date().toISOString(), adId: a.adId, campaignName: cname, formId: st.newId, from: a.formId, why: 'reclama trimite în formularul nou' });
          await save();
          out.push(a.adId);
          if (!st.moved[a.adId].ok && a.status === 'ACTIVE') hold = hold || short(cname) + ': arată încă formularul vechi';
        }
        if (hold) { await fail(hold); continue; }
        st.movedAll = new Date().toISOString();
        await save();
      }
      // a copy made before this one (with an ending that changed since): archived on the Page once no ad of the account
      // sends into it, and in the portal it points to the new one
      if (f.archive && !st.archived) {
        const list = await ads.adForms(conn);
        if (!list.error && !(list.rows || []).some((x) => x.formId === f.archive)) {
          const r = await require('./fb-form-copy').archive({ readJSON, writeJSON }, f.archive);
          if (!r.error) {
            const d2 = await readJSON('data/fb-forms.json', {});
            const old = (d2.forms || {})[f.archive] || {};
            if (old.copyOf && d2.forms[old.copyOf]) { d2.forms[old.copyOf].replacedBy = st.newId; await writeJSON('data/fb-forms.json', d2); }
            st.archived = new Date().toISOString(); await save();
          } else st.archiveError = r.error;
        } else st.archiveError = list.error || 'o reclamă încă trimite în el';
        await save();
      }
      doc.done[j.id] = new Date().toISOString();
      delete st.error;
      await save();
      await tell({ tone: 'good', tag: 'once-done-' + j.id, title: 'FĂCUT ✅ - ' + j.why, text: f.name + ' (' + st.newId + ')' + (f.adId ? ' · reclama ' + short(f.campaign) + ' trimite acum în el' : '') + (st.moved ? ' · reclame mutate: ' + Object.values(st.moved).filter((x) => x.ok).length : '') });
    }
    // ads of ours to a page of the site or to a lead form (23.11): the pictures from the repository, each ad made by
    // publish() (the first one makes the campaign and its ad set, the next ones join that ad set); every id written down the
    // moment Meta gives it, and a campaign a run cut short began is found on Meta by its name, so none is made twice. Each ad
    // on its own (2.12): one that fails (Meta refuses it, its picture is missing) is written down on that ad, told once a
    // day and tried again, and the next ads and campaigns go on; a campaign that can't be made yet (its form, its
    // audiences) is written down on it and waits, the next campaign goes on
    for (const j of todo.filter((x) => x.site)) {
      doc.site = doc.site || {};
      const st = doc.site[j.id] = doc.site[j.id] || {};
      delete st.lastError; // (before 2.12: one refusal for the whole job)
      // the pixel shared with the connected ad account first (once: a refusal ends the job with Meta's words)
      if (j.site.sharePixel && !st.pixel) {
        const px = await sharePixel(conn, j.site.pixelId, j.site.sharePixel);
        st.pixelAnswer = px; await save();
        if (!px.ok) {
          doc.done[j.id] = new Date().toISOString();
          doc.log.push({ job: j.id, at: new Date().toISOString(), expired: true, why: 'pixelul: ' + px.error });
          await save();
          await tell({ tone: 'bad', tag: 'once-expired-' + j.id, title: 'NEFĂCUT ⚠️ - ' + j.why, text: 'Meta n-a partajat pixelul: ' + px.error });
          continue;
        }
        st.pixel = new Date().toISOString(); await save();
      }
      const d = await ads.loadDefaults(readJSON);
      const fails = [], changed = [];
      const now = () => new Date().toISOString();
      const off = (x) => ['PAUSED', 'DELETED', 'ARCHIVED'].includes(x.status); // an ad on Meta that runs no more
      // (Transit) an ad failing 3 days after his yes (after notBefore, when that is later): given up, said once
      const giveUp = async (c, sc, a) => {
        const e = sc.adErrors[a.name];
        e.gaveUp = now();
        doc.log.push({ job: j.id, at: e.gaveUp, campaignName: c.name, ad: a.name, expired: true, why: e.why });
        await save();
        await tell({ tone: 'bad', tag: 'once-expired-' + TA.idOf(j.id, c.name, a.name), title: 'NEFĂCUT ⚠️ - ' + a.name, text: 'Nu a mers 3 zile la rând, renunț: ' + e.why });
      };
      // an ad that failed: written down on it (its card says why, not another ad's), the next one goes on
      const adFail = async (c, sc, a, why) => {
        sc.adErrors = sc.adErrors || {};
        sc.adErrors[a.name] = { at: now(), why: String(why).slice(0, 300) };
        fails.push(a.name + ': ' + why);
        if (j.transit && G.late(j, c, a)) await giveUp(c, sc, a); else await save();
      };
      // (Transit) what a run cut short left that can't be settled now (Meta not answering for it, or refusing to switch it
      // off): tried again at each clock, given up 3 days after that run, said once (it may still run: Ads Manager shows it)
      const leftOver = async (c, sc) => {
        const m = sc.makingAd;
        if (!j.transit || !m) return;
        if (!m.at) { m.at = sc.making || now(); await save(); }
        if (Date.now() - Date.parse(m.at) <= 3 * 864e5) return;
        delete sc.making; delete sc.makingAd;
        doc.log.push({ job: j.id, at: now(), campaignName: c.name, ad: m.name, why: 'reclama ' + m.name + ' rămasă de la o rulare întreruptă nu s-a putut verifica sau opri 3 zile: nu mai încerc' });
        await save();
        await tell({ tone: 'bad', tag: 'once-left-' + TA.idOf(j.id, c.name, m.name), title: 'NEFĂCUT ⚠️ - ' + m.name, text: 'Reclama rămasă de la o rulare întreruptă nu s-a putut verifica sau opri 3 zile la rând: poate merge încă, vezi în Ads Manager.' });
      };
      // (Transit) a campaign renamed or taken out of the job since a run cut short left an ad in it (sc.makingAd): nothing of
      // it is approved any more, so what it left goes off, as in the job's own campaigns (below)
      const camps = j.site.campaigns.concat(j.transit ? Object.keys(st).filter((k) => st[k] && st[k].makingAd && !j.site.campaigns.some((x) => x.name === k)).map((k) => ({ name: k, ads: [] })) : []);
      for (const c of camps) {
        // (Transit) none of its ads approved: the campaign is not made (what a run cut short left in it is settled first)
        if (!G.campaignOk(j, c) && !(st[c.name] || {}).makingAd) continue;
        const sc = st[c.name] = st[c.name] || { ads: {} };
        sc.ads = sc.ads || {};
        // the campaign can't be made now: written down on it (an approved ad of it waiting 3 days: given up), the next goes on
        const campFail = async (why) => {
          sc.failed = { at: now(), why: String(why).slice(0, 300) };
          fails.push(c.name + ': ' + why);
          for (const a of c.ads) {
            if (sc.ads[a.name] || !j.transit || !G.adOk(j, c, a) || G.gaveUp(j, c, a) || !G.late(j, c, a)) continue;
            sc.adErrors = sc.adErrors || {};
            sc.adErrors[a.name] = { at: now(), why: sc.failed.why };
            await giveUp(c, sc, a);
          }
          await save();
        };
        if (!ads.ours(conn, c.name)) { await campFail('numele nu e al nostru în contul conectat'); continue; }
        // a lead-form campaign (c.formJob): the form a formSite job above made, once it's there; else a page of the site
        const formId = c.formId || (c.formJob ? ((doc.forms || {})[c.formJob] || {}).newId || '' : '');
        if (c.formJob && !formId) { await campFail('formularul nu e gata încă'); continue; }
        // c.adsetId (3.12): the ad goes into this ad set of a campaign already running (its budget and audience as they are)
        if (c.adsetId && !sc.adsetId) { sc.adsetId = String(c.adsetId); sc.campaignId = String(c.campaignId || ''); sc.set = TA.setOf(c, j.site); await save(); }
        // c.path: another page of the site (the card's own page, 23.11), else the home page
        const link = formId ? '' : 'https://www.centrul360.com/' + (c.path || '') + '?utm_source=facebook&utm_medium=paid&utm_campaign=' + c.utm;
        // the audience of a running campaign (c.like), exactly (women only), for the new ad set; with the smallest lookalike
        // of c.lal whose reach Meta estimates at c.minReach at least, else without one (written down why)
        if (c.like && !sc.adsetId && !sc.targeting) {
          const w = await ads.targetingOf(conn, c.like);
          if (w.error) { await campFail('publicul: ' + w.error); continue; }
          const t = w.targeting;
          t.genders = [2];
          if (!t.targeting_automation) t.targeting_automation = { advantage_audience: 0 };
          const min = c.minReach || 10000;
          const lal = c.lal ? (((doc.lal || {})[c.lal] || {}).ids || {}) : {};
          const base = await ads.reachEstimate(conn, t);
          sc.reach = { base: base.error ? { error: base.error } : base };
          let pick = '';
          for (const p of Object.keys(lal).map(Number).sort((a, b) => a - b)) {
            const e = await ads.reachEstimate(conn, Object.assign({}, t, { custom_audiences: (t.custom_audiences || []).concat([{ id: lal[p] }]) }));
            sc.reach[p + '%'] = e.error ? { error: e.error } : e;
            if (!e.error && e.ready && (e.lower + e.upper) / 2 >= min) { pick = p; break; }
          }
          if (pick) { t.custom_audiences = (t.custom_audiences || []).concat([{ id: lal[pick] }]); sc.lal = pick + '% (' + lal[pick] + ')'; }
          else sc.lal = !c.lal ? 'fără' : Object.keys(lal).length ? 'fără: sub ' + min + ' de persoane cu oricare' : 'fără: publicul asemănător nu e făcut';
          sc.targeting = t;
          doc.log.push({ job: j.id, at: new Date().toISOString(), campaignName: c.name, why: 'publicul copiat din ' + c.like + ', asemănător: ' + sc.lal });
          await save();
        }
        // warm women only (c.audJob, 30.11): the retargeting audiences an audience job made; that job not done yet: wait
        // c.audIds (13.12): audiences given by id (the clients list „C360 · Clientele noastre”, made by api/_lib/meta-customers.js)
        const warm = Array.isArray(c.audIds) && c.audIds.length ? c.audIds.map(String) : c.audJob ? Object.values((((doc.aud || {})[c.audJob]) || {}).ids || {}) : [];
        if (c.audJob && !doc.done[c.audJob]) { await campFail('publicurile calde nu sunt gata încă'); continue; }
        if (c.audJob && !warm.length) { await campFail('niciun public cald făcut'); continue; }
        if (sc.failed) { delete sc.failed; await save(); }
        const adsetName = c.adsetName || (c.city + ' ' + (c.radiusKm || d.radiusKm) + ' km · ' + (c.everyone ? 'femei și bărbați ' : 'femei ') + j.site.ages.join('-'));
        // an attempt a run cut short left behind (sc.making, its ids never written down): what it made is found on Meta by
        // its name and taken, never made a second time; Meta not answering now: tried again at the next clock. (Transit)
        // taken only while the ad that attempt was making (sc.makingAd: its name and his card's version) is still in the
        // job, approved as that version (its ad set too: the fingerprint holds it); else that campaign goes off
        const asMade = (m) => { const x = m && c.ads.find((y) => y.name === m.name); return !!x && G.adOk(j, c, x) && !G.gaveUp(j, c, x) && G.fp(j, c, x) === m.fp; };
        if (!sc.adsetId && sc.making) {
          const tw = await twinOf(conn, c, adsetName, Date.parse(sc.making) - 10 * 60e3);
          if (!tw) { await leftOver(c, sc); continue; }
          if (tw.adsetId && (!j.transit || asMade(sc.makingAd))) {
            sc.campaignId = tw.campaignId; sc.adsetId = tw.adsetId; sc.set = TA.setOf(c, j.site); sc.twin = now();
            doc.log.push({ job: j.id, at: sc.twin, campaignId: sc.campaignId, campaignName: c.name, why: 'campania începută de o rulare întreruptă, găsită pe Meta și folosită' });
          } else if (tw.adsetId) {
            const r = await ads.act(conn, { action: 'status', id: tw.campaignId, status: 'PAUSED' });
            if (r.error) { await campFail('campania rămasă de la o rulare întreruptă nu s-a oprit: ' + r.error); await leftOver(c, sc); continue; }
            doc.log.push({ job: j.id, at: now(), campaignId: tw.campaignId, campaignName: c.name, status: 'PAUSED', why: 'campania începută de o rulare întreruptă, nu e varianta aprobată acum: oprită' });
          } else if (tw.campaignId) doc.log.push({ job: j.id, at: now(), campaignId: tw.campaignId, campaignName: c.name, why: 'o campanie goală (fără set), rămasă oprită de la o rulare întreruptă' });
          if (!sc.adsetId) delete sc.makingAd; // none of it in an ad set known here
          delete sc.making;
          await save();
        }
        // a campaign taken over that way goes on once its ad is there, as publish() switches on a new one. (Transit) first,
        // an ad in its ad set not written down here (its version not known) goes off; Meta not answering: the campaign
        // stays off, said so, as when switching it on fails
        const known = (x) => Object.values(sc.ads).map(String).includes(String(x.id)); // written down here
        const startTwin = async () => {
          if (!sc.twin || !Object.keys(sc.ads).length) return;
          let stop = '';
          if (j.transit) {
            const have = await ads.call('GET', '/' + sc.adsetId + '/ads', conn.userToken, { fields: 'id,name,status', limit: '50' }).catch(() => null);
            stop = have && have.ok ? '' : 'reclamele setului nu se pot citi acum';
            for (const x of stop ? [] : have.j.data || []) {
              if (off(x) || known(x)) continue;
              const r = await ads.act(conn, { action: 'status', id: String(x.id), status: 'PAUSED' });
              if (r.error) { stop = r.error; break; }
              doc.log.push({ job: j.id, at: now(), campaignName: c.name, adId: String(x.id), status: 'PAUSED', why: 'reclama ' + x.name + ' rămasă de la o rulare întreruptă: oprită' });
            }
          }
          if (stop) { sc.warning = (sc.warning ? sc.warning + ' · ' : '') + 'pornirea: ' + stop; delete sc.twin; await save(); return; }
          for (const id of [sc.adsetId, sc.campaignId]) {
            const r = await ads.act(conn, { action: 'status', id, status: 'ACTIVE' });
            if (r.error) { sc.warning = (sc.warning ? sc.warning + ' · ' : '') + 'pornirea: ' + r.error; break; }
          }
          await AC.switched(sc.campaignId, 'ACTIVE').catch(() => {});
          delete sc.twin;
          await save();
        };
        // what a run cut short was making in an ad set known here (sc.makingAd) is settled before any other ad of it is made:
        // taken while it is still in the job, approved as that version; else it goes off (his card waiting again, rejected,
        // or the ad taken out of the job). Meta not answering: nothing of this campaign now, tried again at the next clock
        if (sc.adsetId && sc.makingAd) {
          const m = sc.makingAd;
          const have = await ads.call('GET', '/' + sc.adsetId + '/ads', conn.userToken, { fields: 'id,name,status', limit: '50' }).catch(() => null);
          if (!(have && have.ok)) { await leftOver(c, sc); continue; }
          const x = (have.j.data || []).find((y) => y.name === m.name && !off(y) && !known(y));
          if (x && !sc.ads[m.name] && asMade(m)) sc.ads[m.name] = String(x.id);
          else if (x) {
            const r = await ads.act(conn, { action: 'status', id: String(x.id), status: 'PAUSED' });
            if (r.error) { fails.push(c.name + ': reclama rămasă de la o rulare întreruptă nu s-a oprit: ' + r.error); await leftOver(c, sc); continue; }
            doc.log.push({ job: j.id, at: now(), campaignName: c.name, adId: String(x.id), status: 'PAUSED', why: 'reclama ' + m.name + ' rămasă de la o rulare întreruptă, nu e varianta aprobată acum: oprită' });
          }
          delete sc.making; delete sc.makingAd;
          await save();
          await startTwin();
        }
        for (const a of c.ads) {
          if (sc.ads[a.name]) continue;
          if (!G.adOk(j, c, a)) continue; // (Transit) only what the owner approved, exactly as he saw it
          if (G.gaveUp(j, c, a)) continue; // (Transit) given up for this yes: its card says why
          // an ad of this name already in the ad set, not written down (a run cut short before it wrote down which ad it
          // made): taken, not made again. (Transit) its version not known: it goes off and the approved one is made. One that
          // runs no more is never taken
          if (sc.adsetId) {
            const have = await ads.call('GET', '/' + sc.adsetId + '/ads', conn.userToken, { fields: 'id,name,status', limit: '50' }).catch(() => null);
            const same = have && have.ok && (have.j.data || []).find((x) => x.name === a.name && !off(x));
            if (same && !j.transit) { sc.ads[a.name] = String(same.id); delete sc.making; await save(); await startTwin(); continue; }
            if (same) {
              const r = await ads.act(conn, { action: 'status', id: String(same.id), status: 'PAUSED' });
              if (r.error) { await adFail(c, sc, a, 'reclama rămasă de la o rulare întreruptă nu s-a oprit: ' + r.error); continue; }
              doc.log.push({ job: j.id, at: now(), campaignName: c.name, adId: String(same.id), status: 'PAUSED', why: 'reclama ' + a.name + ' rămasă de la o rulare întreruptă, nu se știe ce variantă e: oprită' });
              await save();
            }
            if (!(have && have.ok) && sc.making) continue; // a cut attempt may have made it and Meta can't be asked now: not twice
          }
          // (Transit) its pictures and video exactly as he approved them, by their content: one changed since goes back to
          // him as „Refăcută”, one that can't be read now waits (never published unchecked)
          const want = G.media(j, c, a);
          let media;
          if (a.video) {
            if (j.transit) {
              const ok = await TA.verify([a.video.url, a.video.thumb].filter(Boolean), want);
              if (!ok.ok) { if (ok.changed) changed.push(...ok.changed); else await adFail(c, sc, a, 'videoul ' + ok.why); continue; }
            }
            // a video (a reel of Conținut, by its public link): into the account once per content (a transit ad's: the one he
            // approved, by its hash, so an upload of an earlier version is never reused), shared by the job's ads, and
            // Meta's processing waited on; still processing: tried again at the next clock without a word (not a refusal),
            // given up only 3 days after his yes (after notBefore, when later), said so
            st.videos = st.videos || {};
            const vk = a.video.url + (j.transit ? '#' + (want[a.video.url] || '') : '');
            const vu = await ads.videoUpload(conn, a.video.url, a.name, st.videos[vk]);
            if (vu.error) { delete st.videos[vk]; await adFail(c, sc, a, vu.error); continue; }
            st.videos[vk] = vu.videoId; await save();
            if (vu.pending) { if (j.transit && G.late(j, c, a)) await adFail(c, sc, a, 'Meta nu a terminat de procesat videoul'); continue; }
            media = { videoId: vu.videoId, thumbUrl: a.video.thumb || '' };
          } else {
            const pic = await sitePicture(a.image);
            if (pic.error) { await adFail(c, sc, a, pic.error); continue; }
            if (j.transit && pic.hash !== want[TA.urlOf(a.image)]) { changed.push(TA.urlOf(a.image)); continue; }
            media = { base64: pic.base64, name: a.image };
            // its 9:16 for stories and reels, in the same ad (a.story, 25.11)
            if (a.story) {
              const p2 = await sitePicture(a.story);
              if (p2.error) { await adFail(c, sc, a, '(story) ' + p2.error); continue; }
              if (j.transit && p2.hash !== want[TA.urlOf(a.story)]) { changed.push(TA.urlOf(a.story)); continue; }
              media.story = p2.base64;
            }
          }
          // each ad its own utm_content (23.11, the card: which ad brought whom), after the campaign's tags
          // an ad to its own page (a.path, 25.11: each zone's product page, the zone and the city chosen), else the campaign's
          const own = a.path && !formId ? 'https://www.centrul360.com/' + a.path + (a.path.includes('?') ? '&' : '?') + 'utm_source=facebook&utm_medium=paid&utm_campaign=' + c.utm : link;
          const adLink = own && a.utmContent ? own + '&utm_content=' + encodeURIComponent(a.utmContent) : own;
          const v = ads.cleanSettings({
            adsetId: sc.adsetId || '', campaignName: c.name, adsetName, adName: a.name,
            city: c.city, radiusKm: c.radiusKm || d.radiusKm, women: !c.everyone, ageMin: j.site.ages[0], ageMax: j.site.ages[1], placements: j.site.placements || d.placements, budget: c.budget,
            link: adLink, formId, goal: formId ? '' : (j.site.goal || 'purchase'), pixelId: j.site.pixelId, urlTags: j.site.urlTags || '', primaryText: a.text, headline: a.headlines[0], headline2: a.headlines[1], headline3: a.headlines[2],
            description: a.description, cta: a.cta || j.site.cta, startNow: true, endTime: c.endTime || j.site.endTime || '', audiences: warm,
          });
          if (v.error) { await adFail(c, sc, a, v.error); continue; }
          if (sc.targeting && !sc.adsetId) v.s.rawTargeting = sc.targeting;
          // claimed right before it is made: a new campaign by one run only, each ad by one run only (another run on it now:
          // left to it)
          const fresh = !sc.adsetId, keys = [JSON.stringify([j.id, c.name, a.name])].concat(fresh ? [JSON.stringify([j.id, c.name, ''])] : []);
          if (!(await claim(keys, me))) continue;
          // which ad and which version of his card it makes, written first: what a run cut short here made is then taken
          // only as that (above)
          const mk = { name: a.name, fp: G.fp(j, c, a), at: now() };
          sc.making = mk.at; sc.makingAd = mk; await save();
          const r = await ads.publish(conn, media, v.s);
          delete sc.making; delete sc.makingAd;
          if (r.error) { sc.error = r.error; await unclaim(keys, me); await adFail(c, sc, a, r.error); await renew(); continue; }
          // (Transit) his card read again as Meta answers: a run that hung in publish() while he approved another version
          // keeps nothing of it. What it made goes off (its new campaign, or the ad that joined a set) and is not written
          // down, the version he approves is made next; that not possible now (Meta refusing, his cards not readable): left
          // as a run cut short leaves it, settled at the next clock (above)
          const still = j.transit ? await TA.approvedAs(j.id, c.name, a.name, mk.fp).catch(() => null) : true;
          if (still !== true) {
            const off = still === false ? await ads.act(conn, { action: 'status', id: String(fresh ? r.campaignId : r.adId), status: 'PAUSED' }) : { error: 'Transit nu se poate citi acum' };
            if (off.error) {
              if (fresh) { sc.campaignId = r.campaignId; sc.adsetId = r.adsetId; sc.set = TA.setOf(c, j.site); }
              sc.makingAd = Object.assign({}, mk, { adId: String(r.adId) });
            } else doc.log.push({ job: j.id, at: now(), campaignId: r.campaignId || sc.campaignId, campaignName: c.name, adId: String(r.adId), status: 'PAUSED', why: 'reclama ' + a.name + ' făcută de o rulare întârziată, nu e varianta aprobată acum: oprită' + (fresh ? ' (cu campania ei)' : '') });
            await unclaim(keys, me); await save(); await renew(); continue;
          }
          if (r.campaignId) sc.campaignId = r.campaignId;
          sc.adsetId = r.adsetId;
          // the ad set as it was made: the next ads of the campaign join it as it is (Transit shows these for them)
          if (fresh) sc.set = TA.setOf(c, j.site);
          sc.ads[a.name] = r.adId;
          if (r.warning) sc.warning = (sc.warning ? sc.warning + ' · ' : '') + r.warning;
          delete sc.error;
          if (sc.adErrors) delete sc.adErrors[a.name];
          doc.log.push({ job: j.id, at: new Date().toISOString(), campaignId: sc.campaignId, campaignName: c.name, adId: r.adId, why: 'reclama ' + a.name + ' publicată' + (r.texts ? ' (' + r.texts + ' texte)' : '') });
          await save();
          out.push(r.adId);
          await startTwin();
          await renew();
        }
      }
      // (Transit) a picture or video changed since his yes: read again now, its card goes back to him as „Refăcută”
      if (changed.length) await TA.sync({ once: doc, fresh: changed }).catch((e) => console.error('ads-once transit:', e.message));
      const mine = (c) => (st[c.name] || {}).ads || {};
      // what he approved (without transit: every ad) not on Meta yet and not given up, or what a run cut short left not
      // settled yet (in a campaign since taken out of the job too): the job stays open for it
      const left = camps.some((c) => (st[c.name] || {}).makingAd || (c.ads || []).some((a) => !mine(c)[a.name] && G.adOk(j, c, a) && !G.gaveUp(j, c, a)));
      if (!j.transit && (fails.length || left) && expired(j)) {
        // (without transit) still not all made 3 days after the job's date: given up, as before
        const why = fails.join(' · ') || 'nu s-a terminat în 3 zile';
        doc.done[j.id] = new Date().toISOString();
        doc.log.push({ job: j.id, at: new Date().toISOString(), expired: true, why: why.slice(0, 600) });
        await save();
        await tell({ tone: 'bad', tag: 'once-expired-' + j.id, title: 'NEFĂCUT ⚠️ - ' + j.why, text: why });
      } else if (left || G.open(j) || (j.transit && (await TA.waiting(j).catch(() => true)))) {
        // something still to make, or still waiting for the owner (or for the change he asked; read again now, as an
        // „Înapoi” may have come while this run made the others): the job stays open for it
        if (fails.length) {
          problems.push(...fails);
          await tell({ tone: 'bad', tag: 'once-fail-' + j.id, title: 'NU ÎNCĂ ⚠️ - ' + j.why, text: 'Mai încerc: ' + fails.join(' · ') });
        }
      } else {
        // nothing of it left to make: the campaigns these replace go off. A transit job's only once every one of its new
        // ads is on Meta (none rejected, none given up): his „no” to a new ad never switches off the one it was to replace
        const names = (j.site.pauseAfter || []).map((p) => p.name || p.campaignId).join(', ');
        let pauseFail = '';
        if (Array.isArray(j.site.pauseAfter) && j.site.pauseAfter.length) {
          if (!G.allMade(j)) {
            if (!st.pauseSkipped) { st.pauseSkipped = now(); doc.log.push({ job: j.id, at: st.pauseSkipped, why: 'nu am oprit ' + names + ': nu toate reclamele noi sunt pe Meta' }); await save(); }
          } else {
            st.paused = st.paused || {};
            for (const p of j.site.pauseAfter) {
              if (st.paused[p.campaignId]) continue;
              const r = await ads.act(conn, { action: 'status', id: p.campaignId, status: 'PAUSED' });
              if (r.error) { pauseFail = p.name + ': ' + r.error; break; }
              await AC.switched(p.campaignId, 'PAUSED').catch(() => {});
              st.paused[p.campaignId] = new Date().toISOString();
              doc.log.push({ job: j.id, at: new Date().toISOString(), campaignId: p.campaignId, campaignName: p.name, status: 'PAUSED', why: p.why || 'înlocuită de campania refăcută cu pixelul' });
              await save();
            }
          }
        }
        if (pauseFail && !expired(j)) {
          problems.push(pauseFail);
          await tell({ tone: 'bad', tag: 'once-fail-' + j.id, title: 'NU ÎNCĂ ⚠️ - ' + j.why, text: 'Mai încerc: ' + pauseFail });
        } else {
          doc.done[j.id] = new Date().toISOString();
          if (pauseFail) doc.log.push({ job: j.id, at: new Date().toISOString(), expired: true, why: pauseFail });
          await save();
          // (all he rejected: nothing made, nothing to say)
          if (j.site.campaigns.some((c) => Object.keys(mine(c)).length)) {
            await tell({ tone: pauseFail ? 'bad' : 'good', tag: 'once-done-' + j.id, title: (pauseFail ? 'NEFĂCUT ⚠️ - ' : 'FĂCUT ✅ - ') + j.why,
              text: j.site.campaigns.map((c) => c.name + ': ' + Object.keys(mine(c)).length + ' reclame').join(' · ') +
                (pauseFail ? ' · nu am oprit: ' + pauseFail : st.pauseSkipped ? ' · nu am oprit ' + names + ' (nu toate reclamele noi sunt pe Meta)' : '') });
          }
        }
      }
    }
    // a B2B sale (24.11, ELYSION): its own form on the Page (registered as kind 'b2b'), then the campaign; every id written
    // down the moment Meta gives it, so a run cut short never makes a second form or campaign
    for (const j of todo.filter((x) => x.b2b)) {
      const B = j.b2b, c = B.campaign;
      doc.b2b = doc.b2b || {};
      const st = doc.b2b[j.id] = doc.b2b[j.id] || {};
      const store = { readJSON, writeJSON };
      const fail = async (why) => {
        st.error = why; st.tries = (st.tries || 0) + 1; await save();
        console.error('ads-once b2b:', j.id, why);
        if (expired(j) || st.tries >= 6) {
          doc.done[j.id] = new Date().toISOString(); doc.log.push({ job: j.id, at: new Date().toISOString(), expired: true, why }); await save();
          await tell({ tone: 'bad', tag: 'once-expired-' + j.id, title: 'NEFĂCUT ⚠️ - ' + j.why, text: why });
        } else { problems.push(why); await tell({ tone: 'bad', tag: 'once-fail-' + j.id, title: 'NU ÎNCĂ ⚠️ - ' + j.why, text: 'Mai încerc: ' + why }); }
      };
      if (!ads.ours(conn, c.name)) { await fail(c.name + ': numele nu e al nostru în contul conectat'); continue; }
      if (st.making && Date.now() - Date.parse(st.making) < 3 * 60e3) { problems.push(j.id + ': se face deja'); continue; }
      // what is made is made for one version: his card's (Transit: its fingerprint, the whole job and its picture), else the
      // job as the code has it now. An earlier attempt for another version (stopped after its form, campaign or ad set; the
      // job changed and approved again since): everything is made anew for this one. What that attempt made stays paused
      // (never switched on) and is not taken again by its name
      const ver = G.fp(j) || TA.fpOf(Object.assign({}, j, { id: undefined, transit: undefined }));
      // (Transit) his card not approved as it is now (back to him after a change, or his no): nothing of it is made, only
      // what an earlier attempt left is settled (below)
      const yesNow = G.adOk(j);
      if (st.madeFor && !st.started && (st.madeFor !== ver || !yesNow)) {
        // that attempt's campaign and ad set may be on (a run cut right after switching them on, or Meta's answer to it
        // lost): off first, and set aside only once Meta confirms it
        let offErr = '';
        for (const id of [st.campaignId, st.adsetId].filter(Boolean)) {
          const r = await ads.act(conn, { action: 'status', id, status: 'PAUSED' });
          if (r.error) { offErr = r.error; break; }
        }
        if (offErr) { await fail('campania variantei de dinainte nu s-a oprit: ' + offErr); continue; }
        if (st.campaignId) doc.log.push({ job: j.id, at: new Date().toISOString(), campaignId: st.campaignId, campaignName: c.name, status: 'PAUSED', why: 'campania unei variante care nu e cea aprobată acum: oprită' });
        const old = (st.old || []).concat([st.formId, st.campaignId].filter(Boolean));
        Object.keys(st).forEach((k) => { if (k !== 'making') delete st[k]; });
        st.old = old;
        await save();
      }
      if (!yesNow) continue;
      // the version and its moment written down before anything of it is made: a form Meta made before that moment (for
      // another version, by an attempt cut short before it wrote the form's id down) is never taken by its name
      if (st.madeFor !== ver) { st.madeFor = ver; st.since = new Date().toISOString(); await save(); }
      // 1. the form: one of the same name made since (a run cut short) is taken, else it is made
      if (!st.formId) {
        const have = await ads.call('GET', '/' + conn.pageId + '/leadgen_forms', conn.pageAccessToken, { fields: 'id,name,status,created_time', limit: '200' });
        const same = have.ok ? (have.j.data || []).find((x) => x.name === B.form.name && x.status !== 'ARCHIVED' && !(st.old || []).includes(String(x.id)) &&
          (Date.parse(String(x.created_time || '')) || 0) >= Date.parse(st.since) - 60e3) : null;
        if (same) st.formId = String(same.id);
        else {
          const tries = [];
          let r = null;
          for (const v of [0, 1, 2]) {
            r = await require('./fb-form-create').postForm(store, b2bFormParams(B.form, v));
            if (r.id) { st.formVariant = v; break; }
            tries.push(r.error);
            if (/pages_manage_ads|nu e conectat/.test(r.error || '')) break; // a permission: another shape won't help
          }
          if (!r || !r.id) { await fail('formularul: ' + tries.join(' | ')); continue; }
          st.formId = r.id;
        }
        st.formAt = new Date().toISOString(); await save();
        doc.log.push({ job: j.id, at: new Date().toISOString(), formId: st.formId, why: 'formularul ' + B.form.name + (same ? ' (găsit pe Pagină)' : ' făcut') });
        await save();
      }
      // 2. registered: its leads come in as the sale's, no offer, no welcome (api/_lib/fb-leads.js kind 'b2b')
      if (!st.registered) {
        const now = new Date().toISOString();
        const [fd, poll] = await Promise.all([readJSON('data/fb-forms.json', {}), readJSON('data/fb-poll.json', {})]);
        fd.forms = fd.forms || {};
        fd.forms[st.formId] = Object.assign({ leads: 0, createdHere: now }, fd.forms[st.formId], { name: B.form.name, kind: 'b2b', interest: B.interest, offerId: '', location: '',
          questions: B.form.questions.map((q) => ({ key: q.key || q.type.toLowerCase(), label: q.label || '', type: q.type, options: q.options || [] })) });
        poll.forms = [{ id: st.formId, name: B.form.name, status: 'ACTIVE', count: 0, created: now, lastAt: 0 }].concat((poll.forms || []).filter((x) => x.id !== st.formId));
        await Promise.all([writeJSON('data/fb-forms.json', fd), writeJSON('data/fb-poll.json', poll)]);
        st.registered = now; await save();
      }
      // 3. the audience hint's ids (once)
      if (!st.hints) {
        st.hints = await b2bHints(conn, c.interests || [], c.behaviors || []);
        await save();
      }
      // 3b. c.regions (6.12): Meta's keys for the regions by name and country, once; one not found is written down
      if (c.regions && !st.hints.regions) {
        const fold = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        st.hints.regions = []; st.hints.regionsMissing = [];
        for (const g of c.regions) {
          const r = await ads.call('GET', '/search', conn.userToken, { type: 'adgeolocation', location_types: JSON.stringify(['region']), q: g.name, country_code: g.country, limit: '10' });
          const sameC = r.ok ? (r.j.data || []).filter((x) => x.country_code === g.country) : []; // the exact name first (6.12: „Saxony” took Saxony-Anhalt)
          const hit = sameC.find((x) => fold(x.name) === fold(g.name)) || sameC.find((x) => fold(x.name).startsWith(fold(g.name) + ' ') && !/-/.test(x.name.slice(g.name.length, g.name.length + 1)));
          if (hit) st.hints.regions.push({ key: String(hit.key), name: hit.name, country: g.country }); else st.hints.regionsMissing.push(g.country + ' ' + g.name);
        }
        await save();
      }
      // 4. the campaign, its ad set and its ad, one step at a time, each id written down the moment Meta gives it (a run the
      // clock cuts short goes on from there next time; 24.11 the first run stopped after the ad set): all made paused, the
      // ad set and the campaign switched on only once the ad exists. One of this name already in the account (made by a
      // run cut short before its id was written down) is taken, never a second one
      if (!st.started) {
        const tok = conn.userToken, act = conn.adAccountId;
        const words = (r) => { const e = (r.j && r.j.error) || {}; return [e.error_user_title, e.error_user_msg || e.message].filter(Boolean).join(': ') || 'Meta n-a răspuns'; };
        st.making = new Date().toISOString(); await save();
        if (!st.campaignId) {
          const ex = await ads.call('GET', '/' + act + '/campaigns', tok, { fields: 'id,name,effective_status', limit: '500', effective_status: JSON.stringify(ads.LIVE) });
          if (!ex.ok) { delete st.making; await fail('campaniile: ' + words(ex)); continue; }
          const twin = (ex.j.data || []).find((x) => x.name === c.name && !(st.old || []).includes(String(x.id)));
          if (twin) st.campaignId = String(twin.id);
          else {
            const r = await ads.call('POST', '/' + act + '/campaigns', tok, Object.assign({ name: c.name, objective: 'OUTCOME_LEADS', status: 'PAUSED', special_ad_categories: [], buying_type: 'AUCTION', is_adset_budget_sharing_enabled: false },
              c.cbo ? { daily_budget: ads.cents(conn, c.budget), bid_strategy: 'LOWEST_COST_WITHOUT_CAP' } : {})); // c.cbo: the budget on the campaign (George 3.12)
            if (!r.ok || !r.j.id) { delete st.making; await fail('campania: ' + words(r)); continue; }
            st.campaignId = String(r.j.id);
          }
          await save();
          doc.log.push({ job: j.id, at: new Date().toISOString(), campaignId: st.campaignId, campaignName: c.name, why: twin ? 'campania găsită în cont (oprită)' : 'campania făcută (oprită)' });
          await save();
        }
        if (!st.adsetId) {
          const have = await ads.call('GET', '/' + st.campaignId + '/adsets', tok, { fields: 'id,name,targeting', limit: '25' });
          const same = have.ok ? (have.j.data || []).find((x) => x.name === c.adsetName) : null;
          if (same) { st.adsetId = String(same.id); st.targeting = same.targeting; }
          else {
            const acc = await ads.call('GET', '/' + act, tok, { fields: 'default_dsa_beneficiary,default_dsa_payor' });
            const who = conn.pageName || 'Centrul360';
            const dsa = { dsa_beneficiary: (acc.ok && acc.j.default_dsa_beneficiary) || who, dsa_payor: (acc.ok && acc.j.default_dsa_payor) || who };
            const tries = [];
            for (const tv of [0, 1, 2, 3]) {
              const t = b2bTargeting(c, st.hints, tv);
              const r = await ads.call('POST', '/' + act + '/adsets', tok, Object.assign({ name: c.adsetName, campaign_id: st.campaignId, billing_event: 'IMPRESSIONS' },
                c.cbo ? {} : { daily_budget: ads.cents(conn, c.budget), bid_strategy: 'LOWEST_COST_WITHOUT_CAP' }, { targeting: t, status: 'PAUSED', optimization_goal: 'LEAD_GENERATION', destination_type: 'ON_AD', promoted_object: { page_id: conn.pageId } }, dsa));
              if (r.ok && r.j.id) { st.adsetId = String(r.j.id); st.targetingVariant = tv; st.targeting = t; break; }
              tries.push('v' + tv + ': ' + words(r));
            }
            st.attempts = tries;
            if (!st.adsetId) { delete st.making; await fail('setul de reclame: ' + tries.join(' | ')); continue; }
          }
          await save();
        }
        if (!st.adId) {
          const have = await ads.call('GET', '/' + st.adsetId + '/ads', tok, { fields: 'id,name', limit: '25' });
          const same = have.ok ? (have.j.data || []).find((x) => x.name === c.adName) : null;
          if (same) st.adId = String(same.id);
          else {
            // c.carousel (6.12, the laser for Europe): a carousel, each card its picture and title, every card to the same form
            if (!st.creativeId && c.carousel) {
              st.hashes = st.hashes || {};
              let bad = '';
              for (const card of c.carousel) {
                if (st.hashes[card.image]) continue;
                const pic = await sitePicture(card.image);
                if (pic.error) { bad = card.image + ': ' + pic.error; break; }
                const img = await ads.call('POST', '/' + act + '/adimages', tok, { bytes: pic.base64, name: card.image });
                const imgs = (img.ok && img.j.images) || {};
                const h = (imgs[Object.keys(imgs)[0]] || {}).hash || '';
                if (!h) { bad = card.image + ': ' + words(img); break; }
                st.hashes[card.image] = h; await save();
              }
              if (bad) { delete st.making; await fail('poza: ' + bad); continue; }
              const cta = { type: c.cta, value: { lead_gen_form_id: st.formId } };
              const spec = { page_id: conn.pageId, link_data: { link: 'https://fb.me/', message: c.text, multi_share_optimized: false, multi_share_end_card: false, call_to_action: cta,
                child_attachments: c.carousel.map((card) => ({ image_hash: st.hashes[card.image], link: 'https://fb.me/', name: card.headline || c.headlines[0], description: c.description, call_to_action: cta })) } };
              const ig = await ads.call('GET', '/' + conn.pageId, conn.pageAccessToken, { fields: 'instagram_business_account' });
              if (ig.ok && ig.j.instagram_business_account) spec.instagram_user_id = ig.j.instagram_business_account.id;
              const r = await ads.call('POST', '/' + act + '/adcreatives', tok, { name: c.adName, object_story_spec: spec });
              if (!r.ok || !r.j.id) { delete st.making; await fail('reclama carusel: ' + words(r)); continue; }
              st.creativeId = String(r.j.id); st.titles = c.carousel.length; await save();
            }
            if (!st.creativeId) {
              if (!st.hash) {
                const pic = await sitePicture(c.image);
                if (pic.error) { delete st.making; await fail('poza: ' + pic.error); continue; }
                // (Transit) the picture as he approved it, by its content: changed since, it goes back to him („Refăcută”)
                if (j.transit && pic.hash !== G.media(j)[TA.urlOf(c.image)]) {
                  delete st.making; await save();
                  await TA.sync({ once: doc, fresh: [TA.urlOf(c.image)] }).catch((e) => console.error('ads-once transit:', e.message));
                  continue;
                }
                const img = await ads.call('POST', '/' + act + '/adimages', tok, { bytes: pic.base64, name: c.image });
                const imgs = (img.ok && img.j.images) || {};
                st.hash = (imgs[Object.keys(imgs)[0]] || {}).hash || '';
                if (!st.hash) { delete st.making; await fail('poza: ' + words(img)); continue; }
                await save();
              }
              const spec = { page_id: conn.pageId, link_data: { image_hash: st.hash, link: 'https://fb.me/', message: c.text, name: c.headlines[0], description: c.description,
                call_to_action: { type: c.cta, value: { lead_gen_form_id: st.formId } } } };
              const ig = await ads.call('GET', '/' + conn.pageId, conn.pageAccessToken, { fields: 'instagram_business_account' });
              if (ig.ok && ig.j.instagram_business_account) spec.instagram_user_id = ig.j.instagram_business_account.id;
              // the 3 titles, Meta shows each person the one that works (asset_feed_spec, as ads.publish does)
              const feed = { bodies: [{ text: c.text }], titles: c.headlines.map((text) => ({ text })), descriptions: [{ text: c.description }], optimization_type: 'DEGREES_OF_FREEDOM' };
              let r = await ads.call('POST', '/' + act + '/adcreatives', tok, { name: c.adName, object_story_spec: spec, asset_feed_spec: feed });
              st.titles = 3;
              if (!r.ok || !r.j.id) {
                st.feedRefused = words(r);
                r = await ads.call('POST', '/' + act + '/adcreatives', tok, { name: c.adName, object_story_spec: spec });
                st.titles = 1;
              }
              if (!r.ok || !r.j.id) { delete st.making; await fail('reclama (textele și poza): ' + words(r)); continue; }
              st.creativeId = String(r.j.id); await save();
            }
            const r = await ads.call('POST', '/' + act + '/ads', tok, { name: c.adName, adset_id: st.adsetId, creative: { creative_id: st.creativeId }, status: 'ACTIVE' });
            if (!r.ok || !r.j.id) { delete st.making; await fail('reclama: ' + words(r)); continue; }
            st.adId = String(r.j.id);
          }
          await save();
          doc.log.push({ job: j.id, at: new Date().toISOString(), campaignId: st.campaignId, campaignName: c.name, adId: st.adId, why: 'reclama făcută (' + (st.titles || '?') + ' titluri)' });
          await save();
          await renew();
        }
        // c.more: more ads in the same ad set (each its picture, the same texts and form), made once each
        for (const m of (c.more || [])) {
          st.more = st.more || {};
          if (st.more[m.adName]) continue;
          const pic = await sitePicture(m.image);
          if (pic.error) { st.moreError = m.adName + ': ' + pic.error; continue; }
          const img = await ads.call('POST', '/' + act + '/adimages', tok, { bytes: pic.base64, name: m.image });
          const imgs = (img.ok && img.j.images) || {}, hash = (imgs[Object.keys(imgs)[0]] || {}).hash || '';
          if (!hash) { st.moreError = m.adName + ': ' + words(img); continue; }
          const spec = { page_id: conn.pageId, link_data: { image_hash: hash, link: 'https://fb.me/', message: c.text, name: c.headlines[0], description: c.description,
            call_to_action: { type: c.cta, value: { lead_gen_form_id: st.formId } } } };
          const ig = await ads.call('GET', '/' + conn.pageId, conn.pageAccessToken, { fields: 'instagram_business_account' });
          if (ig.ok && ig.j.instagram_business_account) spec.instagram_user_id = ig.j.instagram_business_account.id;
          const feed = { bodies: [{ text: c.text }], titles: c.headlines.map((text) => ({ text })), descriptions: [{ text: c.description }], optimization_type: 'DEGREES_OF_FREEDOM' };
          let cr = await ads.call('POST', '/' + act + '/adcreatives', tok, { name: m.adName, object_story_spec: spec, asset_feed_spec: feed });
          if (!cr.ok || !cr.j.id) cr = await ads.call('POST', '/' + act + '/adcreatives', tok, { name: m.adName, object_story_spec: spec });
          if (!cr.ok || !cr.j.id) { st.moreError = m.adName + ': ' + words(cr); continue; }
          const ad = await ads.call('POST', '/' + act + '/ads', tok, { name: m.adName, adset_id: st.adsetId, creative: { creative_id: String(cr.j.id) }, status: 'ACTIVE' });
          if (!ad.ok || !ad.j.id) { st.moreError = m.adName + ': ' + words(ad); continue; }
          st.more[m.adName] = String(ad.j.id); delete st.moreError;
          doc.log.push({ job: j.id, at: new Date().toISOString(), campaignId: st.campaignId, campaignName: c.name, adId: st.more[m.adName], why: 'reclama ' + m.adName + ' făcută' });
          await save();
        }
        // the ad is there: the ad set on, then the campaign
        for (const id of [st.adsetId, st.campaignId]) {
          const r = await ads.call('POST', '/' + id, tok, { status: 'ACTIVE' });
          if (!r.ok) { st.startError = words(r); break; }
        }
        delete st.making;
        if (st.startError) { const why = 'pornirea: ' + st.startError; delete st.startError; await fail(why); continue; }
        st.started = new Date().toISOString();
        delete st.error;
        doc.log.push({ job: j.id, at: new Date().toISOString(), campaignId: st.campaignId, campaignName: c.name, status: 'ACTIVE', why: 'campania pornită (' + c.budget + ' lei/zi)' });
        await save();
        await AC.switched(st.campaignId, 'ACTIVE').catch(() => {});
        out.push(st.adId);
      }
      doc.done[j.id] = new Date().toISOString();
      await save();
      await tell({ tone: 'good', tag: 'once-done-' + j.id, title: 'FĂCUT ✅ - ' + j.why, text: c.name + ' · formularul ' + B.form.name + (st.warning ? ' · ' + st.warning : '') });
    }
    // interests taken out of one ad set of ours (its targeting read from Meta, only those ids removed, written back)
    for (const j of todo.filter((x) => x.dropInterests)) {
      const D = j.dropInterests;
      const r = await ads.call('GET', '/' + D.adsetId, conn.userToken, { fields: 'account_id,targeting,campaign{name}' });
      const name = r.ok && r.j.campaign ? r.j.campaign.name : '';
      if (!r.ok || 'act_' + r.j.account_id !== conn.adAccountId || name !== D.campaignName || !ads.ours(conn, name)) { problems.push(j.id + ': setul nu e al nostru sau Meta n-a răspuns'); if (expired(j)) { doc.done[j.id] = new Date().toISOString(); await save(); } continue; }
      const t = r.j.targeting || {};
      let removed = 0;
      (t.flexible_spec || []).forEach((sp) => { if (Array.isArray(sp.interests)) { const n = sp.interests.length; sp.interests = sp.interests.filter((x) => !D.ids.includes(String(x.id))); removed += n - sp.interests.length; if (!sp.interests.length) delete sp.interests; } });
      if (t.flexible_spec) t.flexible_spec = t.flexible_spec.filter((sp) => Object.keys(sp).length);
      if (t.flexible_spec && !t.flexible_spec.length) delete t.flexible_spec;
      if (removed) {
        const w = await ads.call('POST', '/' + D.adsetId, conn.userToken, { targeting: t });
        if (!w.ok) { const why = ((w.j.error || {}).error_user_msg || (w.j.error || {}).message || 'Meta n-a răspuns'); problems.push(j.id + ': ' + why); console.error('ads-once drop:', why); if (expired(j)) { doc.done[j.id] = new Date().toISOString(); await save(); } continue; }
      }
      doc.done[j.id] = new Date().toISOString();
      doc.log.push({ job: j.id, at: new Date().toISOString(), adsetId: D.adsetId, campaignName: D.campaignName, removed, why: j.why });
      await save();
      if (removed) out.push(D.adsetId);
    }
    // the template every new form starts from (Formulare → Setări formulare)
    for (const j of todo.filter((x) => x.template)) {
      const T = require('./fb-form-template');
      await T.getTemplate({ readJSON, writeJSON }); // kept once, so the save starts from what runs
      const r = await T.saveTemplate({ readJSON, writeJSON }, j.template);
      if (r.error) { problems.push(r.error); console.error('ads-once template:', r.error); if (expired(j)) { doc.done[j.id] = new Date().toISOString(); await save(); } continue; }
      doc.done[j.id] = new Date().toISOString();
      doc.log.push({ job: j.id, at: new Date().toISOString(), template: { cta: r.template.cta, ending: r.template.ending }, why: j.why });
      await save();
    }
    // a rule over the campaigns that spent this week (the running ones and those paused a moment ago): its budget times a
    // factor, up to a cap
    const rules = todo.filter((x) => !x.actions && !x.formSite && !x.template && !x.site && !x.lookalike && !x.b2b && !x.dropInterests && !x.audience && !x.gads);
    if (rules.length) {
      const days = await ads.campaignDays(conn, { since: day(Date.now() - 6 * 864e5), until: day(Date.now()) });
      if (days.error) return { changed: out.length, error: days.error };
      const camps = new Map();
      days.rows.forEach((d) => { if (d.spend > 0) camps.set(d.campaignId, d.campaignName); });
      for (const j of rules) {
        const did = new Set(doc.log.filter((e) => e.job === j.id).map((e) => e.campaignId));
        let failed = 0;
        for (const [id, name] of camps) {
          if (did.has(id) || !j.city.test(name) || !j.match.test(name)) continue;
          const b = await ads.budgetOf(conn, id);
          if (b.error || !(b.daily > 0) || b.daily >= j.cap) continue;
          const to = Math.min(j.cap, Math.round(b.daily * j.factor));
          if (to <= b.daily) continue;
          const r = await ads.act(conn, { action: 'budget', id: b.id, daily: to });
          if (r.error) { failed++; console.error('ads-once:', id, r.error); continue; }
          doc.log.push({ job: j.id, at: new Date().toISOString(), campaignId: id, campaignName: name, budgetId: b.id, from: b.daily, to, why: j.why });
          await save();
          out.push(name + ' ' + b.daily + ' → ' + to);
          await tell({ tone: 'good', tag: 'once-' + j.id + '-' + id, title: 'BUGET MĂRIT 📈 - ' + String(name).slice(0, 50), text: b.daily + ' → ' + to + ' lei/zi. ' + j.why + '.' });
        }
        if (!failed || expired(j)) { doc.done[j.id] = new Date().toISOString(); await save(); } // a refused one is tried again on the next tick
      }
    }
    return { changed: out.length, failed: problems.length || undefined };
  } finally {
    if (doc) await save().catch((e) => console.error('ads-once save:', e.message));
    await lockFree(me).catch((e) => console.error('ads-once lock:', e.message));
    if (out.length) await AC.clear().catch(() => {});
  }
}

module.exports = { run, JOBS, siteSummary };
