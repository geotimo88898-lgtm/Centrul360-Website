// Google Ads, the search campaigns (the owner, 30.11: „acoperi și partea de proceduri… și partea de probleme efective,
// slăbit / piele lăsată / riduri… și desigur și numele nostru… cu titluri care să te facă să apeși pe link și cu pagina
// corectă pentru cel mai mare conversion rate”). One campaign per clinic (TM and AR apart, his rule), Google Search only,
// people in or near the city, created PAUSED: they start with his „da” on the budget and the card in the account.
//  - Ad groups by what she searches: the problem (fat that stays, a double chin, loose skin, wrinkles, cellulite) lands on
//    the problem's page; the procedure (HIFU, Liposonix, Red Sculpt, 40K Slim, EMS) on its product page with the buy card;
//    our name on the home page; „clinică estetică <oraș>” on the city's page. ?oras= picks the clinic on the site.
//  - The words: what the treatments do, „fără ace”, „fără operație”, the clinic, its real Google rating ({R}, {N}+: CITIES). No
//    prices in the ads (they move with Admin → Oferte and the online discount), no promised kilos, no promise that a result
//    lasts, no comparison with surgery, no capitals shouting, no „!” (Google's rules). New copy says Red Sculpt and 40K Slim
//    (the owner's names), never the old ones; the old ones stay only as searched words.
//  - Bidding: Maximize clicks with a 3 lei ceiling until there are purchases. At 15 or more purchases in 30 days (both
//    campaigns together), both move to one shared Maximize conversion value strategy with a 6 lei ceiling (an order is 119
//    lei or 4.990, so value, not count); a target ROAS only after about 30 purchases and two steady weeks, at 90% of the ROAS
//    seen. A raise: CITIES[k].budget and a job with budgetOps(), at most +20% a step, while the cost per sale holds.
// gsearch(city) → the job's mutate operations (customers/{cid}/… with temporary ids; the script or the API fills {cid}).
//
// The launch (2.12, George: „pune 75 lei cu 50 lei”, „să fie perfect executată”; the specialist's audit of what 1.12 made):
// gsearch(k) is the campaign as made on 1.12 (gads-search-<k>-2026-12-01, done). Its n-th operation is its n-th result, the
// map the later jobs read through {made:<job>:<n>} (api/_lib/gads-bridge.js opsOf), so the lists it walks (NEGATIVES,
// NEG_EXACT, each group's kw and exact, SITELINKS, CALLOUTS) stay as they were made and check() holds the map to the places
// the account returned (PIN). A change goes in a new job: kwOff (paused), kwAdd, NEG_OFF, NEG_ADD, a group with `added`.
// Its ads carry today's texts; the ones 1.12 made (git e35cb43e) are paused by the launch.

const SITE = 'https://www.centrul360.com';
const C = (s) => s; // a marker: the text below is ad copy (lengths checked in check())

// the clinics: a point and a radius (the city and its suburbs), the address for the copy, the budget (lei a day, George
// 2.12: „pune 75 lei cu 50 lei”); neg: the other clinic's city with its diacritics (2.12, a negative matches no accent);
// rating / reviews: each clinic's own Google rating (3.12: Timișoara 4,9 from 210 reviews, Arad 5,0 from 153), {R} and {N} in a text
const CITIES = {
  tm: { name: 'Timișoara', slug: 'timisoara', addr: 'Str. Bucegi 7', lat: 45.7537, lng: 21.2257, km: 20, budget: 75, other: 'arad', neg: [], rating: '4,9', reviews: '200',
    proof: { P: '4,9 pe Google, 360+ Recenzii', PD: '4,9 pe Google din 360+ recenzii.', PS: '4,9 pe Google din 360+ recenzii', PR: '4,9 pe Google', PN: '360+ Recenzii' } },
  ar: { name: 'Arad', slug: 'arad', addr: 'Str. Ioan Alexandru', lat: 46.1866, lng: 21.3123, km: 20, budget: 50, other: 'timisoara', neg: ['timișoara'], rating: '5,0', reviews: '150',
    proof: { P: '5,0 pe Google, 150+ Recenzii', PD: '5,0 pe Google din 150+ recenzii.', PS: '5,0 pe Google din 150+ recenzii', PR: '5,0 pe Google', PN: '150+ Recenzii' } },
};
// what the account holds (made by the jobs of 1.12, read back on 2.12): the ids, and the job whose results name the rest
const IDS = {
  tm: { campaign: '24592666276', budget: '16144094788', made: 'gads-search-tm-2026-12-01' },
  ar: { campaign: '24586415201', budget: '16138979880', made: 'gads-search-ar-2026-12-01' },
  purchase: '7926499184', // „Cumpărare online (site)”: PURCHASE, the value from the tag, RON, every one, 30 days; the only primary
  booking: '7926499187', // „Programare pe site”: kept to watch, not a goal (a paid booking is already a purchase)
};

// what doesn't buy: free, jobs, devices, home remedies, other cities, other treatments (as made on 1.12)
const NEGATIVES = ['gratuit', 'gratis', 'curs', 'cursuri', 'acreditare', 'job', 'angajare', 'locuri de munca', 'salariu', 'aparat', 'aparate', 'vand', 'vanzare',
  'second hand', 'olx', 'emag', 'acasa', 'la domiciliu', 'dieta', 'regim', 'retete', 'exercitii', 'sala', 'fitness', 'pastile', 'ceai', 'crema', 'creme', 'ser',
  'ulei', 'wikipedia', 'ce este', 'ce inseamna', 'pareri forum', 'efecte secundare', 'contraindicatii', 'pericol', 'periculos', 'cancer', 'bucuresti', 'cluj',
  'oradea', 'iasi', 'brasov', 'constanta', 'sibiu', 'craiova', 'deva', 'resita', 'lugoj', 'chirurg', 'chirurgie', 'spital', 'filler', 'acid hialuronic',
  'mezoterapie', 'laser co2', 'epilare'];
const NEG_EXACT = ['botox', 'botox pret'];
// 2.12: off, the words that blocked the buyers the ads speak to („fără operație”, „fără diete stricte”, „zero efort”): „sala”
// („tonifiere fără sală”), „dieta” („slăbire burtă fără dietă”), „regim” („slăbire fără regim”), „exercitii” („tonifiere fără
// exerciții”), „chirurgie” („lifting fără chirurgie”); the surgery, diet and gym searches stay out through phrases a „fără …” or
// „non chirurgical” search never holds (NEG_ADD; BUYERS in check() proves it). In: the searches that mean something else (a
// goiter, a bird's crop, prostate or fibroid HIFU, infectious cellulitis, RF ablation, dental cavitation, pumps, the EMS courier,
// make-up contour), do-it-yourself and reading, the gym, other cities. Phrase; a negative matches no accent and no plural, so
// both forms where they differ
const NEG_OFF = ['sala', 'dieta', 'regim', 'exercitii', 'chirurgie'];
const NEG_ADD = [
  'tiroida', 'tiroidă', 'tiroidiana', 'tiroidiană', 'nodul', 'noduli', 'nodulara', 'nodulară', 'polinodulara', 'multinodulara', 'endemica', 'difuza',
  'hipertiroidism', 'hipotiroidism', 'endocrinolog', 'iod', 'hashimoto', 'basedow', 'gaina', 'gaini', 'găini', 'pasari', 'păsări', 'porumbel', 'porumbei', 'pui',
  'prostata', 'prostată', 'fibrom', 'fibroame', 'uter', 'tumora', 'tumori', 'oncologie',
  'infectioasa', 'infecțioasă', 'infectie', 'infecție', 'antibiotic', 'erizipel',
  'ablatie', 'ablație', 'varice', 'genunchi', 'vaginala', 'vaginală', 'ginecologica', 'intim', 'intima',
  'dentara', 'dentară', 'dentar', 'stomatologie', 'dinti', 'dinți', 'pompa', 'pompă', 'hidraulica',
  'kinetoterapie', 'fizioterapie', 'recuperare medicala', 'pareza', 'paralizie', 'tens',
  'curier', 'colet', 'posta', 'tracking', 'awb',
  'auto', 'machiaj', 'make up', 'fond de ten', 'paleta',
  'injectabila', 'aqualyx',
  // surgery, diet and gym, never inside „fără chirurgie”, „non chirurgical”, „fără dietă”, „fără regim”, „fără exerciții”
  'chirurgie plastica', 'chirurgie plastică', 'chirurgie estetica', 'chirurgie estetică', 'chirurgia plastica', 'chirurgia plastică', 'chirurgia estetica',
  'chirurgia estetică', 'blefaroplastie', 'abdominoplastie', 'lifting chirurgical', 'facial chirurgical',
  'dieta keto', 'dietă keto', 'dieta rina', 'dieta dukan', 'dieta disociata', 'dieta pentru', 'dietă pentru', 'dieta de slabire', 'dieta slabire', 'meniu', 'calorii',
  'plan alimentar', 'regim pentru', 'regim de slabire', 'regim slabire', 'regim keto', 'exercitii pentru', 'exerciții pentru', 'exercitii abdomen', 'exercitii burta',
  'cum', 'cauze', 'cauza', 'remedii', 'naturist', 'suplimente', 'capsule', 'centura', 'brau', 'folie', 'gel', 'plasturi', 'yoga', 'pilates', 'video', 'youtube',
  'tutorial', 'pdf', 'forum', 'reteta', 'copii', 'copil', 'bebelus', 'pantaloni', 'colanti', 'perie', 'ventuze', 'sala de fitness', 'sala de forta', 'antrenor',
  'galati', 'galați', 'ploiesti', 'ploiești', 'pitesti', 'pitești', 'bacau', 'bacău', 'suceava', 'targu mures', 'târgu mureș', 'baia mare', 'satu mare',
  'alba iulia', 'hunedoara', 'bucurești', 'brașov', 'constanța', 'iași', 'reșița'];

// the ad groups; {C} = the city, {A} = the address. kw: phrase match as made on 1.12 (kwOff: paused 2.12; kwAdd: added
// 2.12); exact: exact match. only: the clinics that do it. h / d: the group's own titles and description (2.12). cases: false
// where the page shows no before/after case of the group's own treatment (Red Sculpt and 40K Slim: their pages show Liposonix and
// HIFU cases, labelled so; none of the approved cases is theirs). added: made by the launch (2.12), not by gsearch
const GROUPS = [
  { key: 'hifu-gusa', o: { url: 'tratament-hifu', h1: ['HIFU Gușă: {$hg} Lei, Nu {$hg~}', 'Bărbie Definită Fără Operație'], d: 'HIFU pe gușă la {$hg} lei în loc de {$hg~}: bărbia se conturează fără ace și fără operație.' }, name: 'HIFU gușă', path: 'tratament-hifu', p1: 'hifu-gusa',
    kw: ['hifu gusa', 'hifu barbie', 'barbie dubla', 'gusa tratament', 'tratament gusa', 'tratament barbie dubla', 'scapa de gusa', 'scapa de barbia dubla', 'gusa fara operatie',
      'eliminare gusa', 'lipoliza barbie', 'hifu gat', 'hifu {c}'],
    kwAdd: ['hifu pret', 'pret hifu', 'oferta hifu', 'grasime sub barbie'],
    h: ['HIFU Gușă în {C}', 'Pentru Bărbia Dublă și Gușă', 'Bărbie Dublă Fără Operație', 'Frecvent o Singură Ședință', 'Contur Definit, Fără Ace', 'Te Întorci la Treabă Imediat'],
    d: ['HIFU pentru gușă și bărbie dublă: frecvent o singură ședință, fără ace, fără operație.'] },
  { key: 'lifting', o: { url: 'pachet-fata-2', h1: ['Ten Luminos: {$fata2/s} Lei/Ședință', '6 Ședințe, -{$fata2_pct}%: {$fata2} Lei'], d: '6 ședințe pentru ten luminos și ferm: {$fata2} lei în loc de {$fata2~}, {$fata2/s} lei/ședință.' }, name: 'Lifting și piele lăsată (față)', path: 'tratament-hifu-full-face', p1: 'lifting',
    kw: ['hifu fata', 'hifu facial', 'hifu full face', 'lifting fara operatie', 'lifting facial', 'lifting nechirurgical', 'piele lasata fata', 'ten lasat', 'obraji lasati',
      'lifting hifu', 'contur facial', 'fata lasata'],
    kwOff: ['contur facial'],
    h: ['HIFU Full Face în {C}', 'Lifting Fără Operație', 'Piele Mai Fermă, Fără Ace', 'Ten Lăsat? Lifting cu HIFU', 'Colagen Nou, Contur Ferm', 'Fără Timp de Recuperare'],
    d: ['HIFU Full Face strânge pielea lăsată din interior, fără ace, fără bisturiu, fără pauză.'] },
  { key: 'riduri', o: { url: 'pachet-fata-2', h1: ['Ten Luminos: {$fata2/s} Lei/Ședință', '6 Ședințe, -{$fata2_pct}%: {$fata2} Lei'], d: '6 ședințe pentru ten luminos și ferm: {$fata2} lei în loc de {$fata2~}, {$fata2/s} lei/ședință.' }, name: 'Riduri', path: 'riduri-linii-fine', p1: 'riduri',
    kw: ['tratament riduri', 'tratament antirid', 'riduri fata', 'eliminare riduri', 'riduri fara injectii', 'riduri fara botox', 'linii fine', 'riduri frunte', 'riduri ochi',
      'laba gastei', 'ten matur'],
    kwOff: ['riduri fata', 'linii fine', 'ten matur'],
    kwAdd: ['biolifting', 'radiofrecventa faciala', 'radiofrecventa fata'],
    h: ['Tratament Riduri {C}', 'Riduri Fără Injecții', 'Când Cremele Nu Mai Ajung', 'HIFU și BioLifting', 'Ten Mai Ferm, Fără Ace', 'Fără Timp de Recuperare'],
    d: ['Ridurile și liniile fine tratate cu HIFU sau BioLifting, fără ace și fără injecții.'] },
  { key: 'grasime', o: { url: 'pachet-corp-2', h1: ['Corp: {$corp2/s} Lei/Ședință, -{$corp2_pct}%', '6 Ședințe, -{$corp2_pct}%: {$corp2} Lei'], d: 'Zonă mai suplă: 6 ședințe, {$corp2} lei în loc de {$corp2~}, {$corp2/s} lei/ședință, fără ace.' }, name: 'Slăbire localizată', path: 'grasime-localizata', p1: 'slabire',
    kw: ['slabire burta', 'slabire localizata', 'grasime abdominala', 'grasime localizata', 'grasime burta', 'burta fara operatie', 'scapa de burta', 'scapa de grasime',
      'slabire fara efort', 'tratament slabire', 'remodelare corporala', 'reducere grasime', 'slabire solduri', 'slabire coapse', 'colaci de grasime', 'hifu corporal', 'hifu burta'],
    kwOff: ['slabire burta', 'grasime abdominala', 'grasime burta', 'scapa de burta', 'scapa de grasime', 'colaci de grasime'],
    kwAdd: ['slabire burta {c}', 'tratament slabire burta', 'tratament grasime abdominala'],
    h: ['Slăbire Localizată {C}', 'Grăsimea Care Nu Pleacă', 'Fără Diete Stricte, Fără Efort', 'Burtă Mai Plată, Fără Operație', 'Liposonix, 40K Slim, HIFU', 'Burtă, Șolduri și Coapse'],
    d: ['Pentru grăsimea de pe burtă, șolduri și coapse care nu cedează la dietă și sport.'] },
  { key: 'liposonix', o: { url: 'pachet-corp-2', h1: ['Corp: {$corp2/s} Lei/Ședință, -{$corp2_pct}%', '6 Ședințe, -{$corp2_pct}%: {$corp2} Lei'], d: 'Zonă mai suplă: 6 ședințe, {$corp2} lei în loc de {$corp2~}, {$corp2/s} lei/ședință, fără ace.' }, name: 'Liposonix', path: 'tratament-liposonix', p1: 'liposonix',
    kw: ['liposonix', 'liposonix pret', 'liposuctie fara operatie', 'lipoliza ultrasunete', 'ultrasunete focalizate', 'lipoliza fara operatie'],
    h: ['Liposonix în {C}', 'Burta Care Nu Pleacă', 'Ultrasunete pe Grăsime', 'Burta și Talia, Fără Ace', 'Fără Diete Stricte, Fără Efort', 'Fără Timp de Recuperare'],
    d: ['Liposonix: ultrasunete focalizate pe grăsimea de pe burtă și talie, fără operație.'] },
  { key: 'celulita', o: { url: 'pachet-corp-1', h1: ['Primul Pas: {$corp1/s} Lei/Ședință', '3 Ședințe, -{$corp1_pct}%: {$corp1} Lei'], d: '3 ședințe pentru o zonă mai suplă: {$corp1} lei în loc de {$corp1~}, fără ace.' }, name: 'Celulită', path: 'celulita', p1: 'celulita', cases: false,
    kw: ['tratament celulita', 'celulita', 'scapa de celulita', 'celulita coapse', 'celulita fese', 'anticelulitic', 'tratament anticelulitic', 'coaja de portocala'],
    kwOff: ['celulita', 'anticelulitic', 'coaja de portocala'],
    kwAdd: ['celulita {c}', 'tratament coaja de portocala', 'eliminare celulita'],
    h: ['Tratament Celulită {C}', 'Pentru Coaja de Portocală', 'Red Sculpt și 40K Slim', 'Coapse și Fese Mai Netede', 'Fără Efort, Fără Ace'],
    d: ['Celulita de pe coapse și fese, tratată cu Red Sculpt și 40K Slim. Fără ace, fără efort.'] },
  { key: 'red-sculpt', o: { url: 'pachet-corp-1', h1: ['Primul Pas: {$corp1/s} Lei/Ședință', '3 Ședințe, -{$corp1_pct}%: {$corp1} Lei'], d: '3 ședințe pentru o zonă mai suplă: {$corp1} lei în loc de {$corp1~}, fără ace.' }, name: 'Red Sculpt (piele lăsată, corp)', path: 'tratament-radiofrecventa', p1: 'red-sculpt', cases: false,
    kw: ['radiofrecventa corporala', 'radiofrecventa', 'red sculpt', 'piele lasata abdomen', 'piele lasata brate', 'piele lasata dupa slabire', 'fermitate piele', 'piele flasca',
      'tratament piele lasata'],
    kwOff: ['radiofrecventa', 'fermitate piele', 'piele flasca'],
    kwAdd: ['radiofrecventa abdomen', 'radiofrecventa burta', 'radiofrecventa coapse', 'radiofrecventa brate', 'radiofrecventa celulita'],
    h: ['Red Sculpt în {C}', 'Celulită și Piele Lăsată', 'Piele Fermă pe Burtă și Brațe', 'Piele Lăsată După Slăbire?', 'Fermitate Fără Ace', 'Fără Timp de Recuperare'],
    d: ['Red Sculpt strânge pielea lăsată de pe burtă, brațe și coapse. Fără ace, fără pauză.'] },
  { key: '40k-slim', o: { url: 'pachet-corp-2', h1: ['Corp: {$corp2/s} Lei/Ședință, -{$corp2_pct}%', '6 Ședințe, -{$corp2_pct}%: {$corp2} Lei'], d: 'Zonă mai suplă: 6 ședințe, {$corp2} lei în loc de {$corp2~}, {$corp2/s} lei/ședință, fără ace.' }, name: '40K Slim', path: 'tratament-cavitatie', p1: '40k-slim', cases: false,
    kw: ['cavitatie', 'cavitatie pret', 'cavitatie burta', 'ultrasunete cavitatie', '40k slim', 'lipocavitatie'],
    h: ['40K Slim în {C}', 'Ultrasunete pe Grăsime', 'Talie Mai Subțire, Fără Ace', 'Burtă și Coapse Remodelate', 'Fără Durere, Fără Recuperare'],
    d: ['40K Slim: ultrasunete de joasă frecvență pentru grăsimea localizată de pe burtă și coapse.'] },
  { key: 'ems', o: { h1: ['Reducere la Plata Online', 'EMS, Zero Efort'], d: 'Plătești online pe site, cu reducere, și îți alegi ziua și ora în 1 minut.' }, name: 'EMS (tonifiere)', path: 'tratament-ems', p1: 'ems', only: ['tm'],
    kw: ['ems', 'electrostimulare', 'electrostimulare musculara', 'tonifiere musculara', 'tonifiere fesieri', 'tonifiere abdomen', 'emsculpt', 'emslim'],
    kwOff: ['ems'],
    kwAdd: ['ems tonifiere', 'ems slabire', 'ems abdomen', 'ems fese', 'ems {c}'],
    h: ['EMS în {C}', 'Până la 20.000 de Contracții', 'Zero Efort, Mușchi Tonifiați', 'Tonifiere Fără Sală', 'Fese și Abdomen Tonifiate'],
    d: ['EMS face până la 20.000 de contracții într-o ședință. Tu stai întinsă, mușchii lucrează.'] },
  { key: 'brand', o: { h1: ['Centrul360 {C}', 'Site Oficial Centrul360'], d: 'Prețurile finale sunt pe site. Plătești online și alegi ziua și ora în 1 minut.' }, name: 'Centrul360 (numele)', path: '', p1: 'oferte',
    kw: ['centrul360', 'centrul 360', 'centru 360', 'centrul360 {c}', 'centrul 360 {c}'], exact: ['centrul360'],
    h: ['Centrul360 {C}', 'Site Oficial Centrul360', 'Ofertele Centrul360', 'Clinica Ta din {C}'],
    d: ['Medicină estetică non-invazivă în {C}: HIFU, Liposonix, Red Sculpt și altele.'] },
  // 2.12: the local buyer who searches for a clinic, not a treatment („estetica” alone also means teeth or cars: the negatives)
  { key: 'clinica', o: { url: 'tratament-hifu', h1: ['Pachet Gușă: {$gusa2/s} Lei/Ședință', 'Bărbie Definită Fără Operație'], d: '9 ședințe pentru bărbie definită: {$gusa2} lei în loc de {$gusa2~}, fără ace.' }, name: 'Clinică estetică', path: '{c}', p1: 'clinica', cases: false, added: true,
    kw: ['clinica estetica {c}', 'clinica de estetica {c}', 'centru estetic {c}', 'centru de estetica {c}', 'medicina estetica {c}', 'tratamente estetice {c}',
      'proceduri estetice {c}', 'estetica non invaziva {c}', 'clinica slabire {c}', 'oferte estetica {c}'],
    h: ['Clinică Estetică în {C}', 'Medicină Estetică Non-Invazivă', 'Gușă, Burtă, Celulită, Riduri', 'HIFU, Liposonix, Red Sculpt'],
    d: ['Bărbie dublă, grăsime localizată, celulită și riduri, tratate fără ace și fără operație.'] },
];
// in every ad of the clinic, after the group's own lines (Google mixes them; 15 titles and 4 descriptions at most). Where the
// page shows no before/after case (cases: false): no results title, and the rating line without „rezultate reale”
// Only what the site says at every moment: a package always costs less than its sessions at the price list (shop.js catalog
// drops one that doesn't), but while the -50% is on, an entry package can cost more than its sessions bought one by one at
// that moment's prices (scara-fata-1, scara-corp-1): so its value at the price list, never „mai avantajos” or „una câte una”
const H_ALL = ['Clinica Centrul360 {C}', 'Nota {R} pe Google', 'Peste {N} de Recenzii', 'Fără Ace, Fără Operație', 'Rezervi și Plătești Online', 'Rezultate Reale Înainte/După',
  'Reducere la Plata Online', 'Valoare Mai Mare în Pachet', 'Alegi Ziua și Ora pe Site'];
const D_ALL = ['Nota {R} pe Google, din peste {N} de recenzii. Vezi rezultate reale, înainte și după.',
  'Alegi tratamentul, ziua și ora pe site și plătești online, cu reducere.',
  'În pachet plătești mai puțin decât valorează ședințele din el la prețul de listă.'];
const H_CASES = H_ALL[5], D_CASES = D_ALL[0];
// 3.12 night: why us over the 2-3 others, in the launch's ads (the rating stays, last: it is no difference by itself)
const H_NEW = ['{P}', 'Rezultate Reale Înainte/După', 'Fără Ace, Fără Operație', 'Programare Online în 1 Minut', 'Prețul Final, Afișat pe Site', 'Reducere la Plata Online'];
const H_NEW_CASES = H_NEW[1];
const D_NEW_PROOF = '{PS} și rezultate reale pe site. Alegi ziua și ora în 1 minut.';
const D_NEW_PRICE = 'Fără ace, fără operație. Prețul final e pe site; alegi ziua și ora în 1 minut.';
// a text with a price of the shop ({$id}: gads-push.js tx, read when the job is built), else filled as before
const PXF = (s, k) => (/\{\$/.test(s) ? require('./gads-push').tx(s, k) : fill(s, k));
const D_RATING = 'Nota {R} pe Google, din peste {N} de recenzii ale clientelor noastre.';
// the clinic's lines as 1.12 made them (one rating, 5,0 and 300+, for both clinics): gsearch only, the record of what is in the
// account; its ads are paused by the launch, its rating callout and sitelink unlinked where they are wrong (FIX below)
const OLD = (s) => String(s).split('{R}').join('5,0').split('{N}').join('300');
const H_ALL_112 = H_ALL.map(OLD), D_ALL_112 = D_ALL.map(OLD), D_RATING_112 = OLD(D_RATING);
const SITELINKS = [
  { t: 'Toate Ofertele', d1: 'Tratamente și prețuri', d2: 'Reducere la plata online', path: 'oferte' },
  { t: 'HIFU Gușă', d1: 'O singură ședință, fără ace', d2: 'Contur definit al bărbiei', path: 'tratament-hifu' },
  { t: 'Liposonix', d1: 'Ultrasunete pe grăsime', d2: 'Burtă și talie, fără ace', path: 'tratament-liposonix' },
  { t: 'Clinica din {C}', d1: '{A}', d2: 'Nota {R} pe Google', path: '{c}' },
];
const CALLOUTS = ['Fără Ace', 'Fără Operație', 'Nota {R} pe Google', 'Rezervare Online', 'Plată Online cu Cardul', 'Fără Timp de Recuperare'];
// 2.12, next to the ones above
// (3.12 night, the owner: the offer and why us next to the ad: book online, the discount while it lasts (it stops serving after
// the day it ends: end), the packages with their cut, the laser's guarantee in Timișoara; prices from the shop, {$id})
const SITELINKS_ADD = [
  { t: '-50% Toate Tratamentele', d1: 'HIFU, Liposonix, Red Sculpt', d2: 'Doar online, până duminică', path: 'oferte', bf: true },
  { t: 'Programează Online', d1: 'Alegi ziua și ora în 1 minut', d2: 'Plată online sigură', path: 'programare' },
  { t: 'Rezultate Reale', d1: 'Înainte și după, din clinică', d2: '{PD}', full: SITE + '/#rezultate' },
  { t: 'Epilare cu Garanție', d1: 'Full Body: {$ep/8} lei/ședință', d2: 'Aparat certificat medical', path: 'tratament-epilare', only: ['tm'] },
]
const CALLOUTS_ADD = ['Aparat Certificat Medical', 'Garanție Scrisă la Laser', '{PN}', 'Rezultate Reale', 'Programare în 1 Minut', 'Plată Online Sigură', '-50% Toate Tratamentele'];
// (the laser's only in Timișoara; the discount's ends with it: its end date)
const CALLOUT_ONLY = { 'Aparat Certificat Medical': ['tm'], 'Garanție Scrisă la Laser': ['tm'] }, CALLOUT_BF = ['-50% Toate Tratamentele'];
// 2.12: a sitelink of 1.12 whose words the site doesn't hold as they are (tratament-hifu: „Frecvent o ședință HIFU”): the launch
// unlinks the one made then (by its place: madeAt sl, its link right after it) and links this one in its place
const SITELINKS_FIX = [
  { was: 'HIFU Gușă', t: 'HIFU Gușă', d1: 'Frecvent o ședință, fără ace', d2: 'Contur definit al bărbiei', path: 'tratament-hifu' },
  // 3.12: the clinic's sitelink of 1.12 says „Nota 5,0” in Timișoara (4,9 there): the same with the clinic's own rating
  { was: 'Clinica din {C}', t: 'Clinica din {C}', d1: '{A}', d2: 'Nota {R} pe Google', path: '{c}', only: ['tm'] },
];
// 3.12: the 1.12 callouts with another clinic's rating (Timișoara: „Nota 5,0”), unlinked by the launch and made again right
// (was: as 1.12 made it, to find it; only: the clinics where it is wrong)
const CALLOUTS_FIX = [{ was: 'Nota 5,0 pe Google', t: 'Nota {R} pe Google', only: ['tm'] }];
const fixIn = (f, k) => !f.only || f.only.includes(k);
// searches of the buyers the ads speak to („fără operație”, „fără diete stricte”, „zero efort”, „fără sală”): no negative may
// block them (2.12: „chirurgical”, „chirurgicala”, „chirurgie”, „dieta”, „regim”, „exercitii” and „sala” did); {c} = the city
const BUYERS = ['lifting facial non chirurgical', 'lifting fara interventie chirurgicala', 'lifting fără intervenție chirurgicală', 'liposuctie non chirurgicala {c}',
  'eliminare gusa fara interventie chirurgicala', 'lifting fara chirurgie', 'lifting nechirurgical {c}', 'slabire burta fara dieta', 'slăbire burtă fără dietă',
  'slabire fara regim', 'slabire fara sala', 'slabire fara efort {c}', 'tonifiere fara exercitii', 'tonifiere fără exerciții', 'tonifiere fara sala',
  'gusa fara operatie {c}', 'riduri fara injectii'];
// the promotion while the site's discount is on (api/_lib/shop.js BF): „până la 50%” on this
const PROMO_TARGET = 'Tratamente estetice';

// {P} / {PD} / {PR} / {PN}: the proof as the site says it (4.12 night, the owner: „4,9 pe Google, 360+ recenzii”, the two clinics'
// reviews together, 210 + 153; Arad its own 5,0 from 153)
const fill = (s, k) => ['PD', 'PR', 'PN', 'PS', 'P'].reduce((x, t) => x.split('{' + t + '}').join(CITIES[k].proof[t]), String(s)).split('{C}').join(CITIES[k].name).split('{c}').join(CITIES[k].slug).split('{A}').join(CITIES[k].addr)
  .split('{R}').join(CITIES[k].rating).split('{N}').join(CITIES[k].reviews);
const url = (path, k) => SITE + '/' + fill(path, k) + (fill(path, k) === CITIES[k].slug ? '' : '?oras=' + CITIES[k].slug);
// Google's limits; a longer line fails the whole job, so it is caught here first
const LIMITS = { h: 30, d: 90, path: 15, sl: 25, sld: 35, co: 25, promo: 20, kw: 80, price: 25 };
const uniq = (a) => [...new Set(a)];
const R = (type, id) => 'customers/{cid}/' + type + '/' + id;
const roDate = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(t));
const thousands = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const groupsOf = (k) => GROUPS.filter((g) => !g.only || g.only.includes(k));

// the shapes of 1.12 (gsearch), shared with the later jobs
const kwOp = (adGroup, text, matchType) => ({ adGroupCriterionOperation: { create: { adGroup, status: 'ENABLED', keyword: { text, matchType: matchType || 'PHRASE' } } } });
const negOp = (campaign, text, matchType) => ({ campaignCriterionOperation: { create: { campaign, negative: true, keyword: { text, matchType: matchType || 'PHRASE' } } } });
// the titles and descriptions of a group's ad: its own lines, then the clinic's
// (old: the lines as 1.12 made them, for gsearch's record only)
function adTexts(g, k, old) {
  const noCase = g.cases === false, HA = old ? H_ALL_112 : H_ALL, DA = old ? D_ALL_112 : D_ALL;
  if (!old && g.o) {
    // the launch (3.12 night, the owner: „nu dau niciun motiv real să apeși”): the offer pinned first, the group's own lines,
    // then why us (H_NEW); its offer's description first, the group's, the proof, the price shown
    const h1 = g.o.h1.map((x) => PXF(x, k)), d0 = PXF(g.o.d, k);
    return { pins: new Set(h1), heads: uniq(h1.concat(g.h.map((x) => fill(x, k)), H_NEW.filter((x) => !(noCase && x === H_NEW_CASES)).map((x) => fill(x, k)))),
      descs: uniq([d0, fill(g.d[0], k), fill(noCase ? D_RATING : D_NEW_PROOF, k), fill(D_NEW_PRICE, k)]) };
  }
  return {
    heads: uniq(g.h.concat(HA.filter((x, i) => !(noCase && i === 5))).map((x) => fill(x, k))),
    descs: uniq(g.d.concat(DA.map((x, i) => (noCase && i === 0 ? (old ? D_RATING_112 : D_RATING) : x))).map((x) => fill(x, k))),
  };
}
function rsaOp(adGroup, g, k, old) {
  const t = adTexts(g, k, old), page = !old && g.o && g.o.url ? g.o.url : g.path;
  return { adGroupAdOperation: { create: { adGroup, status: 'ENABLED', ad: { finalUrls: [url(page, k)],
    responsiveSearchAd: { headlines: t.heads.slice(0, 15).map((text) => (t.pins && t.pins.has(text) ? { text, pinnedField: 'HEADLINE_1' } : t.pins && text === fill('{P}', k) ? { text, pinnedField: 'HEADLINE_2' } : { text })), descriptions: t.descs.slice(0, 4).map((text) => ({ text })), path1: g.p1, path2: CITIES[k].slug } } } } };
}
const bfDay = () => roDate(Date.parse(require('./shop').BF.end));
function sitelinkOps(campaign, a, s, k) {
  const end = s.end || (s.bf ? bfDay() : '');
  return [{ assetOperation: { create: { resourceName: R('assets', a), finalUrls: [s.full || url(s.path, k)],
    sitelinkAsset: Object.assign({ linkText: PXF(s.t, k), description1: PXF(s.d1, k), description2: PXF(s.d2, k) }, end ? { endDate: end } : {}) } } },
  { campaignAssetOperation: { create: { campaign, asset: R('assets', a), fieldType: 'SITELINK' } } }];
}
const calloutOps = (campaign, a, t, end) => [{ assetOperation: { create: { resourceName: R('assets', a), calloutAsset: Object.assign({ calloutText: t }, end ? { endDate: end } : {}) } } },
  { campaignAssetOperation: { create: { campaign, asset: R('assets', a), fieldType: 'CALLOUT' } } }];

function gsearch(k) {
  const c = CITIES[k];
  if (!c) throw new Error('gads-plan: unknown city ' + k);
  let tmp = -1;
  const next = () => tmp--;
  const ops = [];
  const budget = next(), camp = next();
  const cr = R('campaigns', camp);
  ops.push({ campaignBudgetOperation: { create: { resourceName: R('campaignBudgets', budget), name: 'C360 · ' + k.toUpperCase() + ' · Căutare · buget', amountMicros: String(c.budget * 1e6), deliveryMethod: 'STANDARD', explicitlyShared: false } } });
  ops.push({ campaignOperation: { create: { resourceName: cr, name: 'C360 · ' + k.toUpperCase() + ' · Căutare', status: 'PAUSED', advertisingChannelType: 'SEARCH',
    campaignBudget: R('campaignBudgets', budget), targetSpend: { cpcBidCeilingMicros: '3000000' },
    networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
    geoTargetTypeSetting: { positiveGeoTargetType: 'PRESENCE', negativeGeoTargetType: 'PRESENCE' },
    containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING' } } });
  // where: the clinic's city and its suburbs, people who are there
  ops.push({ campaignCriterionOperation: { create: { campaign: cr, proximity: { geoPoint: { latitudeInMicroDegrees: Math.round(c.lat * 1e6), longitudeInMicroDegrees: Math.round(c.lng * 1e6) },
    radius: c.km, radiusUnits: 'KILOMETERS' } } } });
  uniq(NEGATIVES.concat([c.other])).forEach((w) => ops.push(negOp(cr, w)));
  NEG_EXACT.forEach((w) => ops.push(negOp(cr, w, 'EXACT')));
  for (const g of groupsOf(k).filter((x) => !x.added)) {
    const ag = R('adGroups', next());
    ops.push({ adGroupOperation: { create: { resourceName: ag, name: g.name, campaign: cr, status: 'ENABLED', type: 'SEARCH_STANDARD' } } });
    uniq(g.kw.map((w) => fill(w, k))).forEach((w) => ops.push(kwOp(ag, w)));
    (g.exact || []).forEach((w) => ops.push(kwOp(ag, fill(w, k), 'EXACT')));
    ops.push(rsaOp(ag, g, k, true));
  }
  for (const s of SITELINKS) ops.push(...sitelinkOps(cr, next(), Object.assign({}, s, { d2: OLD(s.d2) }), k));
  for (const t of CALLOUTS) ops.push(...calloutOps(cr, next(), OLD(t)));
  return ops;
}

// the conversions as made on 1.12: a paid order on the site (with its sum) and a booking made on the site, both goals; since
// 2.12 only the paid order is (measureOps: a paid booking fired both, the same sale twice), the booking stays to watch
function conversions() {
  const R = (id) => 'customers/{cid}/conversionActions/' + id;
  return [
    { conversionActionOperation: { create: { resourceName: R(-1), name: 'Cumpărare online (site)', type: 'WEBPAGE', category: 'PURCHASE', status: 'ENABLED', countingType: 'MANY_PER_CLICK',
      valueSettings: { defaultValue: 0, alwaysUseDefaultValue: false, defaultCurrencyCode: 'RON' }, clickThroughLookbackWindowDays: 30, viewThroughLookbackWindowDays: 1, primaryForGoal: true } } },
    { conversionActionOperation: { create: { resourceName: R(-2), name: 'Programare pe site', type: 'WEBPAGE', category: 'BOOK_APPOINTMENT', status: 'ENABLED', countingType: 'ONE_PER_CLICK',
      valueSettings: { defaultValue: 0, alwaysUseDefaultValue: false, defaultCurrencyCode: 'RON' }, clickThroughLookbackWindowDays: 30, viewThroughLookbackWindowDays: 1, primaryForGoal: true } } },
  ];
}

// ---------------------------------------------------------------- after 1.12: changes to what is in the account
// {made:<job>:<n>}: the n-th result of that job (gads-bridge.js fills it in; the job waits until that one is done and ok)
const made = (k, n) => '{made:' + IDS[k].made + ':' + n + '}';
// where gsearch(k) put what the later jobs change: the negatives, each group's ad group, keywords and ad (op n = result n)
function madeAt(k) {
  const m = { n: 0, neg: {}, ag: {}, ad: {}, kw: {}, sl: {}, co: {} };
  let g = null;
  gsearch(k).forEach((o, i) => {
    m.n = i + 1;
    const cc = o.campaignCriterionOperation && o.campaignCriterionOperation.create, gc = o.adGroupCriterionOperation && o.adGroupCriterionOperation.create;
    if (cc && cc.negative) m.neg[cc.keyword.text + '|' + cc.keyword.matchType] = i;
    else if (o.adGroupOperation) { g = GROUPS.find((x) => x.name === o.adGroupOperation.create.name); m.ag[g.key] = i; m.kw[g.key] = {}; }
    else if (gc && g) m.kw[g.key][gc.keyword.text + '|' + gc.keyword.matchType] = i;
    else if (o.adGroupAdOperation && g) m.ad[g.key] = i;
    else if (o.assetOperation && o.assetOperation.create.sitelinkAsset) m.sl[o.assetOperation.create.sitelinkAsset.linkText] = i;
    else if (o.assetOperation && o.assetOperation.create.calloutAsset) m.co[o.assetOperation.create.calloutAsset.calloutText] = i;
  });
  return m;
}
// the places the account returned for the 1.12 jobs (their results, read on 2.12): madeAt must still land on them, or
// {made:…} would name another keyword or ad (check())
const PIN = {
  tm: 'n200 sala25 dieta21 regim22 exercitii24 chirurgie54 ag:64,79,93,106,125,133,143,154,162,172 ad:78,92,105,124,132,142,153,161,171,179 off:90,96,100,104,107,109,111,113,114,121,135,139,141,145,150,151,163 sl:182,186 co:192',
  ar: 'n190 sala25 dieta21 regim22 exercitii24 chirurgie54 ag:64,79,93,106,125,133,143,154,162 ad:78,92,105,124,132,142,153,161,169 off:90,96,100,104,107,109,111,113,114,121,135,139,141,145,150,151 sl:172 co:',
};
function layoutLine(k) {
  const at = madeAt(k), gs = groupsOf(k).filter((g) => !g.added);
  return 'n' + at.n + ' ' + NEG_OFF.map((w) => w + at.neg[w + '|PHRASE']).join(' ') + ' ag:' + gs.map((g) => at.ag[g.key]).join(',') + ' ad:' + gs.map((g) => at.ad[g.key]).join(',') +
    ' off:' + gs.flatMap((g) => (g.kwOff || []).map((w) => at.kw[g.key][fill(w, k) + '|PHRASE'])).join(',') + ' sl:' + SITELINKS_FIX.filter((f) => fixIn(f, k)).map((f) => at.sl[fill(f.was, k)]).join(',') +
    ' co:' + CALLOUTS_FIX.filter((f) => fixIn(f, k)).map((f) => at.co[f.was]).join(',');
}

// a clinic's budget in lei a day (default CITIES), e.g. budgetOps({ tm: 90 }) for a raise
function budgetOps(lei) {
  const want = lei || Object.fromEntries(Object.keys(CITIES).map((k) => [k, CITIES[k].budget]));
  return Object.entries(want).map(([k, v]) => {
    if (!IDS[k] || !(Number(v) > 0)) throw new Error('gads-plan: budget ' + k + ' ' + v);
    return { campaignBudgetOperation: { update: { resourceName: R('campaignBudgets', IDS[k].budget), amountMicros: String(Math.round(Number(v) * 1e6)) }, updateMask: 'amountMicros' } };
  });
}
// the start: the budgets, then both campaigns on
const startOps = () => budgetOps().concat(Object.keys(CITIES).map((k) => ({ campaignOperation: { update: { resourceName: R('campaigns', IDS[k].campaign), status: 'ENABLED' }, updateMask: 'status' } })));

// the launch (2.12), all or nothing: in each clinic the negatives that blocked buyers off (NEG_OFF), the new negatives, the
// keywords that mean something else paused and the precise ones added, the „Clinică estetică” group, a new ad in every group
// and the old one paused, the HIFU Gușă sitelink with the site's words in place of the 1.12 one, two sitelinks and four
// callouts; then the budgets and the start, last. In Transit (ads-once.js GADS_LAUNCH): served only after the owner's yes
function launchOps() {
  const ops = [];
  let tmp = -1;
  for (const k of Object.keys(CITIES)) {
    const c = CITIES[k], at = madeAt(k), cr = R('campaigns', IDS[k].campaign), M = (i) => made(k, i);
    NEG_OFF.forEach((w) => ops.push({ campaignCriterionOperation: { remove: M(at.neg[w + '|PHRASE']) } }));
    uniq(NEG_ADD.concat(c.neg)).forEach((w) => ops.push(negOp(cr, w)));
    for (const g of groupsOf(k)) {
      if (g.added) {
        const ag = R('adGroups', tmp--);
        ops.push({ adGroupOperation: { create: { resourceName: ag, name: g.name, campaign: cr, status: 'ENABLED', type: 'SEARCH_STANDARD' } } });
        uniq(g.kw.map((w) => fill(w, k))).forEach((w) => ops.push(kwOp(ag, w)));
        ops.push(rsaOp(ag, g, k));
        continue;
      }
      const ag = M(at.ag[g.key]);
      (g.kwOff || []).forEach((w) => ops.push({ adGroupCriterionOperation: { update: { resourceName: M(at.kw[g.key][fill(w, k) + '|PHRASE']), status: 'PAUSED' }, updateMask: 'status' } }));
      uniq((g.kwAdd || []).map((w) => fill(w, k))).forEach((w) => ops.push(kwOp(ag, w)));
      ops.push(rsaOp(ag, g, k));
      ops.push({ adGroupAdOperation: { update: { resourceName: M(at.ad[g.key]), status: 'PAUSED' }, updateMask: 'status' } });
    }
    for (const f of SITELINKS_FIX.filter((x) => fixIn(x, k))) {
      ops.push({ campaignAssetOperation: { remove: M(at.sl[fill(f.was, k)] + 1) } });
      ops.push(...sitelinkOps(cr, tmp--, f, k));
    }
    for (const f of CALLOUTS_FIX.filter((x) => fixIn(x, k))) {
      ops.push({ campaignAssetOperation: { remove: M(at.co[f.was] + 1) } });
      ops.push(...calloutOps(cr, tmp--, fill(f.t, k)));
    }
    for (const s of SITELINKS_ADD.filter((x) => fixIn(x, k))) ops.push(...sitelinkOps(cr, tmp--, s, k));
    for (const t of CALLOUTS_ADD.filter((x) => !CALLOUT_ONLY[x] || CALLOUT_ONLY[x].includes(k))) ops.push(...calloutOps(cr, tmp--, fill(t, k), CALLOUT_BF.includes(t) ? bfDay() : ''));
  }
  return ops.concat(startOps());
}
// what the launch's Transit card lists (Admin → Transit reclame), counted from launchOps(): what it does, then the switches only
// Google Ads' own pages change, to turn off before „Aprobă” (they can add texts or calls nobody saw, in place of the site)
function launchShow() {
  const ops = launchOps(), n = (f) => ops.filter(f).length, de = (x) => x + (x % 100 === 0 || x % 100 >= 20 ? ' de ' : ' ');
  const ads = n((o) => o.adGroupAdOperation && o.adGroupAdOperation.create), negs = n((o) => o.campaignCriterionOperation && o.campaignCriterionOperation.create);
  const kwIn = n((o) => o.adGroupCriterionOperation && o.adGroupCriterionOperation.create), kwOut = n((o) => o.adGroupCriterionOperation && o.adGroupCriterionOperation.update);
  return ['Pornesc căutările spre site: Timișoara ' + CITIES.tm.budget + ' lei pe zi, Arad ' + CITIES.ar.budget + ' lei pe zi, cel mult 3 lei pe clic',
    de(ads) + 'reclame noi, câte una în fiecare grup, cele vechi oprite; în primul titlu oferta grupului (prețul cu cel tăiat, pachetul cu reducerea lui), spre pagina care arată prețul',
    'Lângă reclame: Programează online, Oferte -50% (doar până se termină reducerea), Pachet Gușă, Pachet Corp' + ', în Timișoara și Epilare laser cu garanție; mențiuni: programare în 1 minut, prețul final pe site, rezultate reale pe site',
    'În total, pe ambele orașe: ' + de(negs) + 'cuvinte negative noi, ' + de(kwIn) + 'cuvinte cheie noi, ' + de(kwOut) + 'cuvinte cheie oprite',
    'Nota reală a fiecărei clinici în toate textele: Timișoara ' + CITIES.tm.rating + ' (peste ' + CITIES.tm.reviews + ' de recenzii), Arad ' + CITIES.ar.rating + ' (peste ' + CITIES.ar.reviews + '); în Timișoara, extensia „Nota 5,0” și linkul clinicii de pe 1.12 sunt înlocuite',
    'Înainte de „Aprobă”, de oprit în Google Ads: Recomandări → Aplicare automată, tot',
    'De oprit: Elemente → ⋮ → Elemente automate la nivel de cont, tot',
    'De oprit: Administrator → Setările contului → Sugestii de anunțuri'];
}

// what counts (2.12): the paid purchase is the only goal (a paid booking fired both, the same sale twice; an unpaid one,
// paid at the clinic, carries no value); each click tagged with its campaign, for Admin → Site next to „Reclamă Google”
const suffix = (k) => 'utm_source=google&utm_medium=cpc&utm_campaign=c360-' + k + '-cautare';
const measureOps = () => [{ conversionActionOperation: { update: { resourceName: R('conversionActions', IDS.booking), primaryForGoal: false }, updateMask: 'primaryForGoal' } }]
  .concat(Object.keys(CITIES).map((k) => ({ campaignOperation: { update: { resourceName: R('campaigns', IDS[k].campaign), finalUrlSuffix: suffix(k) }, updateMask: 'finalUrlSuffix' } })));
// only our texts: Google writes no titles or descriptions of its own (off by default for Search made through the API; pinned)
const acaOffOps = () => Object.keys(CITIES).map((k) => ({ campaignOperation: { update: { resourceName: R('campaigns', IDS[k].campaign),
  assetAutomationSettings: [{ assetAutomationType: 'TEXT_ASSET_AUTOMATION', assetAutomationStatus: 'OPTED_OUT' }] }, updateMask: 'assetAutomationSettings' } }));
// while the site's discount is on at `at` (api/_lib/shop.js BF): „până la 50%” next to the ads of each clinic, to its offers
// page; it serves until the Bucharest day BF ends, then stops by itself. None once it is over (the job is then never served)
function promoOps(at) {
  const S = require('./shop');
  if (!S.bfOn(at)) return [];
  const end = roDate(Date.parse(S.BF.end));
  let tmp = -1;
  return Object.keys(CITIES).flatMap((k) => {
    const a = tmp--;
    return [{ assetOperation: { create: { resourceName: R('assets', a), finalUrls: [url('oferte', k)],
      promotionAsset: { promotionTarget: PROMO_TARGET, discountModifier: 'UP_TO', percentOff: String(S.BF.pct * 1e4), languageCode: 'ro', endDate: end } } } }, // 1.000.000 = 100%
    { campaignAssetOperation: { create: { campaign: R('campaigns', IDS[k].campaign), asset: R('assets', a), fieldType: 'PROMOTION' } } }];
  });
}
// the Card de Sărbători next to the ads (api/_lib/card-terms.js: 990 lei → 2.500 lei in treatments; on sale until
// card-sarbatori.js DEADLINE): what she pays, then what she gets (George's order); it stops serving after the last day of sale
function cardSitelink() {
  const T = require('./card-terms'), CS = require('./card-sarbatori');
  const pay = 990, get = T.CARD_TERMS.tiers[pay];
  return { t: 'Cardul de Sărbători', d1: 'Plătești ' + thousands(pay) + ' lei', d2: 'Primești ' + thousands(get) + ' lei în tratamente', full: SITE + '/card-sarbatori',
    end: roDate(Date.parse(CS.DEADLINE)), until: Date.parse(CS.DEADLINE) };
}
function cardOps(at) {
  const s = cardSitelink();
  if (!(at < s.until)) return [];
  let tmp = -1;
  return Object.keys(CITIES).flatMap((k) => sitelinkOps(R('campaigns', IDS[k].campaign), tmp--, s, k));
}
// 5.12, the owner: the Card de Sărbători out of every Google ad. gads-card-2026-12-02 linked its sitelink to both search campaigns
// (each city: the asset, then its link): those links removed, by their place in that job (made at a moment the card was on sale)
function cardOffOps() {
  const ops = (() => { const s = cardSitelink(); let tmp = -1; return Object.keys(CITIES).flatMap((k) => sitelinkOps(R('campaigns', IDS[k].campaign), tmp--, s, k)); })();
  return ops.map((o, i) => (o.campaignAssetOperation && o.campaignAssetOperation.create ? { campaignAssetOperation: { remove: '{made:gads-card-2026-12-02:' + i + '}' } } : null)).filter(Boolean);
}

// the prices next to the ads (2.12): per area, the entry treatments and the recommended package (tier 2 of LADDER), at the
// site's price at `at` (api/_lib/shop.js catalog: the Black Friday price, after it the usual online price; a package at its
// own price, the same after). Never typed here: a new price on the site is a new price job. Header and description carry no
// price and no promotional word (Google's rules for price assets). Linked to the area's ad groups, and to the campaign for the
// groups with none of their own (the name, „Clinică estetică”; a group's own link wins). Google's help (2.12) lists price
// assets in 10 languages, not Romanian, and RON is not among its currencies: Google may refuse the job, or the assets may
// never serve (PRICE_ASSET_UNSUPPORTED_LANGUAGE); nothing else waits on it
const PRICES = [
  { area: 'gusa', groups: ['hifu-gusa'], items: [
    { id: 'hifu', zone: 'Gușă', h: 'HIFU Gușă', d: 'Gușă și bărbie dublă', path: 'tratament-hifu' },
    { tier: 2, h: 'Pachet Gușă {n} Ședințe', d: 'Program pe gușă și contur', path: 'tratament-hifu' },
    { id: 'biolifting', h: 'BioLifting Gușă', d: 'Fermitate pe gușă', path: 'tratament-biolifting' }] },
  { area: 'fata', groups: ['lifting', 'riduri'], items: [
    { id: 'hifu-full-face', h: 'HIFU Full Face', d: 'Lifting pe toată fața', path: 'tratament-hifu-full-face' },
    { tier: 2, h: 'Pachet Față {n} Ședințe', d: 'Program pe toată fața', path: 'tratament-hifu-full-face' },
    { id: 'biolifting-full-face', h: 'BioLifting Full Face', d: 'Fermitate pe toată fața', path: 'tratament-biolifting-full-face' }] },
  { area: 'corp', groups: ['grasime', 'liposonix', 'celulita', 'red-sculpt', '40k-slim', 'ems'], items: [
    { id: 'liposonix', h: 'Liposonix', d: 'Grăsime, pe o zonă', path: 'tratament-liposonix' },
    { tier: 2, h: 'Pachet Corp {n} Ședințe', d: 'Program pe zona aleasă', path: 'tratament-liposonix' },
    { id: 'radiofrecventa', h: 'Red Sculpt', d: 'Piele lăsată, pe o zonă', path: 'tratament-radiofrecventa' },
    { id: 'cavitatie', h: '40K Slim', d: 'Ultrasunete, pe o zonă', path: 'tratament-cavitatie' },
    { id: 'ems', h: 'EMS', d: 'Tonifiere, pe o zonă', path: 'tratament-ems' }] },
];
function priceAssets(k, at) {
  const cat = require('./shop').catalog(CITIES[k].name, at);
  return PRICES.map((P) => ({ area: P.area, groups: P.groups, offerings: P.items.map((x) => {
    const p = x.tier ? cat.find((q) => q.ladder === P.area && q.tier === x.tier) : cat.find((q) => q.id === x.id && !q.bundle && !q.pack);
    // (a zone with a price of its own, the site's: HIFU on the gușă is 190, not the product's 145 of its other zones)
    const lei = p && x.zone && p.zp && p.zp[x.zone] ? p.zp[x.zone].price : p && p.price;
    return p && lei > 0 ? { header: x.h.replace('{n}', p.ses), description: x.d, price: { currencyCode: 'RON', amountMicros: String(Math.round(lei * 1e6)) }, finalUrl: url(x.path, k) } : null;
  }).filter(Boolean) }));
}
// per clinic: its three assets, their links to the area's ad groups, then to the campaign. The places stay the same at any
// moment (the end of the discount removes these links by their place: priceSwitchOps)
function priceOps(at) {
  const ops = [];
  let tmp = -1;
  for (const k of Object.keys(CITIES)) {
    const pos = madeAt(k), cr = R('campaigns', IDS[k].campaign);
    const list = priceAssets(k, at).map((A) => Object.assign(A, { asset: R('assets', tmp--) }));
    list.forEach((A) => ops.push({ assetOperation: { create: { resourceName: A.asset, priceAsset: { type: 'SERVICES', priceQualifier: 'FROM', languageCode: 'ro', priceOfferings: A.offerings } } } }));
    list.forEach((A) => A.groups.filter((g) => pos.ag[g] != null).forEach((g) => ops.push({ adGroupAssetOperation: { create: { adGroup: made(k, pos.ag[g]), asset: A.asset, fieldType: 'PRICE' } } })));
    list.forEach((A) => ops.push({ campaignAssetOperation: { create: { campaign: cr, asset: A.asset, fieldType: 'PRICE' } } }));
  }
  return ops;
}
// the end of the discount (api/_lib/shop.js BF.end): the links `job` made (priceOps, by their place) removed, then the same
// assets with the prices of a second after it, linked the same way. No ad ever shows a price lower than the site's
function priceSwitchOps(job) {
  const next = priceOps(Date.parse(require('./shop').BF.end) + 1000);
  const off = next.map((o, i) => (o.adGroupAssetOperation ? { adGroupAssetOperation: { remove: '{made:' + job + ':' + i + '}' } }
    : o.campaignAssetOperation ? { campaignAssetOperation: { remove: '{made:' + job + ':' + i + '}' } } : null)).filter(Boolean);
  return off.concat(next);
}

// every text against Google's limits and the owner's rules, every keyword against the negatives, the 1.12 map against the
// account (returns the problems; [] = ready; qa/api-checks.cjs holds it to [])
// every text a launch operation of this clinic writes (ads, sitelinks, callouts)
function launchTexts(k) {
  const cr = R('campaigns', IDS[k].campaign), out = [], own = new Set();
  const ops = launchOps(), groups = new Set();
  ops.forEach((o) => { const g = o.adGroupOperation && o.adGroupOperation.create; if (g && g.campaign === cr) groups.add(g.resourceName); });
  ops.forEach((o, i) => {
    const a = o.adGroupAdOperation && o.adGroupAdOperation.create, ca = o.campaignAssetOperation && o.campaignAssetOperation.create;
    if (a && (groups.has(a.adGroup) || String(a.adGroup).includes(':' + IDS[k].made + ':'))) { const r = a.ad.responsiveSearchAd; out.push(...r.headlines.map((x) => x.text), ...r.descriptions.map((x) => x.text)); }
    if (ca && ca.campaign === cr) own.add(ca.asset);
  });
  ops.forEach((o) => { const c = o.assetOperation && o.assetOperation.create; if (c && own.has(c.resourceName)) { const x = c.sitelinkAsset || {}; out.push(...[x.linkText, x.description1, x.description2, (c.calloutAsset || {}).calloutText].filter(Boolean)); } });
  return out;
}
function check() {
  const bad = [];
  const rateCheck = (k, x) => {
    const m = String(x).match(/(\d,\d) pe Google/), n = String(x).match(/(\d+)\+? de recenzii|(\d+)\+ recenzii/i);
    if (/\b300\b/.test(x)) bad.push(k + ': „300” in „' + x + '”');
    if (m && m[1] !== CITIES[k].rating) bad.push(k + ': another clinic’s rating in „' + x + '”');
    if (n && (n[1] || n[2]) !== CITIES[k].reviews && !(k === 'tm' && (n[1] || n[2]) === '360')) bad.push(k + ': another review count in „' + x + '”');
  };
  const len = (s) => [...String(s)].length;
  const RULES = [[/!/, '„!”'], [/[\u2013\u2014]/, 'a long dash'], [/cavita[tț]i/i, 'the old name (40K Slim)'], [/radiofrecven[tț][aă] corporal/i, 'the old name (Red Sculpt)'], [/prelungi/i, '„prelungit”'],
    // what the site doesn't say (2.12): a frequency, „2 minute”, HIFU in one session for sure, a package cheaper than one by one
    [/khz/i, 'a frequency the site does not state'], [/\b2 minute/i, '„2 minute”'], [/(^|\s)(?<!frecvent )o singur[ăa] ședinț/i, '„o singură ședință” without „frecvent”'],
    [/avantajos|una c[âa]te una/i, 'a package claim untrue while the -50% is on']];
  const copy = (where, s, max) => {
    if (!String(s || '').trim() || len(s) > max) bad.push(where + ' ' + len(s) + '/' + max + ': ' + s);
    RULES.forEach(([re, what]) => { if (re.test(s)) bad.push(where + ' has ' + what + ': ' + s); });
  };
  const words = (s) => ' ' + String(s).toLowerCase().trim().split(/\s+/).join(' ') + ' ';
  const card = cardSitelink();
  if (card.d1.indexOf('Plătești') !== 0 || card.d2.indexOf('Primești') !== 0) bad.push('card: Plătești first, then Primești');
  for (const k of Object.keys(CITIES)) {
    if (layoutLine(k) !== PIN[k]) bad.push(k + ': the 1.12 map moved (' + layoutLine(k) + '), {made:…} would name other objects');
    const live = [];
    for (const g of groupsOf(k)) {
      const t = adTexts(g, k);
      if (t.heads.length < 3 || t.heads.length > 15) bad.push(k + ' ' + g.key + ': ' + t.heads.length + ' titles (3 to 15)');
      if (t.descs.length < 2 || t.descs.length > 4) bad.push(k + ' ' + g.key + ': ' + t.descs.length + ' descriptions (2 to 4)');
      t.heads.forEach((h) => copy(k + ' ' + g.key + ' title', h, LIMITS.h));
      t.descs.forEach((d) => copy(k + ' ' + g.key + ' description', d, LIMITS.d));
      if (g.cases === false) t.heads.concat(t.descs).forEach((x) => { if (/rezultate|înainte/i.test(x)) bad.push(k + ' ' + g.key + ': results named, the page shows none of its own: ' + x); });
      [g.p1, CITIES[k].slug].forEach((p) => { if (len(p) > LIMITS.path) bad.push(k + ' ' + g.key + ' path ' + p); });
      (g.kwOff || []).forEach((w) => { if (!g.kw.includes(w)) bad.push(k + ' ' + g.key + ': paused „' + w + '” was never made'); });
      (g.kwAdd || []).forEach((w) => { if (g.kw.map((x) => fill(x, k)).includes(fill(w, k))) bad.push(k + ' ' + g.key + ': „' + w + '” is already made'); });
      const kws = g.added ? g.kw : g.kw.filter((w) => !(g.kwOff || []).includes(w)).concat(g.kwAdd || []);
      kws.forEach((w) => live.push({ g: g.key, w: fill(w, k), m: 'PHRASE' }));
      (g.exact || []).forEach((w) => live.push({ g: g.key, w: fill(w, k), m: 'EXACT' }));
    }
    const seen = new Set();
    live.forEach(({ g, w, m }) => {
      if (!/^[a-z0-9 ]+$/.test(w) || len(w) > LIMITS.kw || w.split(' ').length > 10) bad.push(k + ' ' + g + ' keyword „' + w + '”');
      if (seen.has(w + '|' + m)) bad.push(k + ' keyword twice: ' + w);
      seen.add(w + '|' + m);
    });
    const negs = uniq(NEGATIVES.filter((w) => !NEG_OFF.includes(w)).concat([CITIES[k].other], NEG_ADD, CITIES[k].neg));
    NEG_OFF.forEach((w) => { if (!NEGATIVES.includes(w)) bad.push('negative off „' + w + '” was never made'); });
    NEG_ADD.concat(CITIES[k].neg).forEach((w) => { if (NEGATIVES.includes(w) || w === CITIES[k].other || NEG_OFF.includes(w)) bad.push(k + ' negative made twice: ' + w); if (!/^[a-zăâîșț ]+$/.test(w)) bad.push(k + ' negative „' + w + '”'); });
    live.concat(BUYERS.map((w) => ({ g: 'buyer', w: fill(w, k) }))).forEach(({ g, w }) => {
      negs.forEach((n) => { if (words(w).includes(words(n))) bad.push(k + ' ' + g + ': „' + w + '” blocked by the negative „' + n + '”'); });
      NEG_EXACT.forEach((n) => { if (words(w) === words(n)) bad.push(k + ' ' + g + ': „' + w + '” blocked by the exact negative „' + n + '”'); });
    });
    // the sitelinks that serve after the launch: 1.12's but the ones it swaps, the swapped ones, the added ones, the card
    const g1 = gsearch(k), at1 = madeAt(k);
    SITELINKS_FIX.forEach((f) => { const i = at1.sl[fill(f.was, k)]; if (i == null || !((g1[i + 1] || {}).campaignAssetOperation || {}).create) bad.push(k + ' sitelink „' + f.was + '”: not where 1.12 made it'); });
    SITELINKS.filter((s) => !SITELINKS_FIX.some((f) => f.was === s.t)).concat(SITELINKS_FIX, SITELINKS_ADD)
      .forEach((s) => { copy('sitelink', PXF(s.t, k), LIMITS.sl); [s.d1, s.d2].forEach((x) => copy('sitelink line', PXF(x, k), LIMITS.sld)); });
    // 3.12 night: the launch's new lines by the push's rules (the offer, the guarantee only at the laser, results only where the
    // page shows cases, the discount only where it ends with it: a sitelink with its end date), each price the same after the discount
    { const GX = require('./gads-push'), rule = GX.lineRules(), after = Date.parse(require('./shop').BF.end) + 1000;
      for (const g of groupsOf(k)) {
        const t = adTexts(g, k), ctx = { cases: g.cases !== false };
        if (g.o && !t.heads.slice(0, 15).some((h) => t.pins.has(h))) bad.push(k + ' ' + g.key + ': the offer is not among the 15 titles');
        t.heads.forEach((h) => rule(k + ' ' + g.key + ' launch title', h, LIMITS.h, ctx, bad)); t.descs.forEach((d) => rule(k + ' ' + g.key + ' launch description', d, LIMITS.d, ctx, bad));
        if (g.o) g.o.h1.concat([g.o.d]).forEach((x) => { if (GX.tx(x, k) !== GX.tx(x, k, after)) bad.push(k + ' ' + g.key + ': its price changes when the discount ends: ' + x); });
      }
      SITELINKS_ADD.filter((x) => fixIn(x, k)).forEach((x) => [x.t, x.d1, x.d2].forEach((y) => {
        rule(k + ' sitelink', PXF(y, k), LIMITS.sld, { laser: x.path === 'tratament-epilare', bf: !!x.bf, cases: /rezultate/.test(x.full || '') }, bad);
        if (!x.bf && GX.tx(y, k) !== GX.tx(y, k, after)) bad.push(k + ' sitelink: its price changes when the discount ends: ' + y);
      }));
      CALLOUTS_ADD.filter((x) => !CALLOUT_ONLY[x] || CALLOUT_ONLY[x].includes(k)).forEach((x) => rule(k + ' callout', fill(x, k), LIMITS.co, { cases: true, laser: !!CALLOUT_ONLY[x], bf: CALLOUT_BF.includes(x) }, bad)); }
    // the clinic's own rating (3.12) in everything the launch makes or leaves serving: the ads, the sitelinks and callouts it
    // keeps, fixes or adds; never „300”, never another clinic's rating. What 1.12 made wrong must be paused or unlinked by it
    CALLOUTS_FIX.forEach((f) => { const i = at1.co[f.was]; if (fixIn(f, k) && (i == null || !((g1[i + 1] || {}).campaignAssetOperation || {}).create)) bad.push(k + ' callout „' + f.was + '”: not where 1.12 made it'); });
    const keptCo = CALLOUTS.map((t, i) => ({ made: OLD(t), now: fill(t, k) })).filter((c) => !CALLOUTS_FIX.some((f) => fixIn(f, k) && f.was === c.made)).map((c) => c.made)
      .concat(CALLOUTS_FIX.filter((f) => fixIn(f, k)).map((f) => fill(f.t, k)), CALLOUTS_ADD.filter((x) => !CALLOUT_ONLY[x] || CALLOUT_ONLY[x].includes(k)).map((t) => fill(t, k)));
    const keptSl = SITELINKS.filter((s) => !SITELINKS_FIX.some((f) => fixIn(f, k) && fill(f.was, k) === fill(s.t, k))).map((s) => Object.assign({}, s, { d2: OLD(s.d2) }))
      .concat(SITELINKS_FIX.filter((f) => fixIn(f, k)), SITELINKS_ADD).flatMap((s) => [s.t, s.d1, s.d2].map((x) => fill(x, k)));
    const served = groupsOf(k).flatMap((g) => { const t = adTexts(g, k); return t.heads.concat(t.descs); }).concat(keptCo, keptSl);
    served.forEach((x) => rateCheck(k, x));
    // the launch's own texts, all of them
    launchTexts(k).forEach((x) => rateCheck(k, x));
  }
  if (uniq(NEG_ADD).length !== NEG_ADD.length) bad.push('a negative twice in NEG_ADD');
  const co = CALLOUTS.concat(CALLOUTS_ADD.map((t) => fill(t, 'tm')));
  co.forEach((t) => copy('callout', t, LIMITS.co));
  if (uniq(co).length !== co.length) bad.push('a callout twice');
  copy('promotion', PROMO_TARGET, LIMITS.promo);
  // the prices, now and after the discount: 3 to 8 items an asset, header and description 1 to 25 characters with no price or
  // promotional word, each header once and never its own description; the links in the same places at both moments
  const after = Date.parse(require('./shop').BF.end) + 1000, kinds = (ops) => ops.map((o) => Object.keys(o)[0]).join();
  for (const at of [Date.now(), after]) {
    for (const k of Object.keys(CITIES)) {
      priceAssets(k, at).forEach((A) => {
        const w = k + ' prices ' + A.area + (at === after ? ' after' : '');
        if (A.offerings.length < 3 || A.offerings.length > 8) bad.push(w + ': ' + A.offerings.length + ' items (3 to 8)');
        if (uniq(A.offerings.map((o) => o.header)).length !== A.offerings.length) bad.push(w + ': a header twice');
        A.offerings.forEach((o) => {
          copy(w + ' header', o.header, LIMITS.price); copy(w + ' description', o.description, LIMITS.price);
          [o.header, o.description].forEach((x) => { if (/\blei\b|\bron\b|%|reducere|ofert|gratuit|promo|de la|până la/i.test(x)) bad.push(w + ': a price or promotional word in „' + x + '”'); });
          if (o.header.toLowerCase() === o.description.toLowerCase()) bad.push(w + ': header = description');
        });
      });
    }
  }
  if (kinds(priceOps(Date.now())) !== kinds(priceOps(after))) bad.push('prices: the links move between now and after the discount');
  // the push of 3.12 (gads-push.js: the laser, the other clinics' names, the prices and the countdown, Performance Max, Demand Gen)
  bad.push(...require('./gads-push').check());
  // the local search campaigns from zero (3.12 night, gads-local.js)
  bad.push(...require('./gads-local').check());
  return bad;
}

module.exports = { CALLOUTS_FIX, launchTexts, CITIES, IDS, GROUPS, NEGATIVES, NEG_ADD, NEG_OFF, BUYERS, SITELINKS_FIX, H_ALL, D_ALL, gsearch, conversions, madeAt, layoutLine, PIN, budgetOps, startOps, launchOps,
  launchShow, measureOps, acaOffOps,
  promoOps, cardOps, cardOffOps, PRICES, priceAssets, priceOps, priceSwitchOps, adTexts, check, url, fill, C };
