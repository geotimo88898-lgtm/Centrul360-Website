// The site's shop (the owner, 24.11: „site-ul devine strict un magazin online”). She puts the treatments she wants in a cart,
// books the free consultation or her first session, pays by card on the site; the booking is confirmed only when it is paid.
//
// Everything is decided here, never by the page:
//   the catalog  the price list (price-list.gen.json, made from Prețuri): one session of each treatment
//   the price    Black Friday (BF): 50% off the price list, paid online by card, until Tuesday 1.12.2026 23:59:59 (Romania);
//                the same end for every visitor (the timer on the page counts down to it). After it: the list price minus
//                the site's usual online bonus (pay.js BONUS_PCT). Nothing else adds up on top (the owner, 24.11).
//                The Card de Sărbători keeps its own offer and is not sold in this cart.
//   the bonuses  TIERS: what she pays (after the discount) reaches a step → the gifts of that step (each step adds to the ones
//                under it). data/shop-bonus.json can replace them (the owner's numbers), else the defaults below.
//   the booking  the free consultation (30 min) or her first session (the main treatment's minutes), an hour held while she
//                pays (booking-holds.js, 15 min); paid on myPOS's signed word (pay.js kind 'shop', the same way as 'hold'):
//                the booking is made, confirmed and paid (booking-pay.js markPaid: Încasări, the desk, the Purchase to Meta).
//
//   data/booking-holds.json  the hold carries the cart: cart { items: [{ id, qty, zone }], visit: 'consult' | 'first', at }
const { readJSON } = require('./store');

const BF = {
  start: '2026-11-24T08:00:00.000Z', // Tuesday 24.11, 10:00 in Romania (the same start as the card's)
  end: '2026-12-23T21:59:59.000Z', // Wednesday 23.12, 23:59:59 in Romania (George 13.12: „da, mută pe 23.12”, the Christmas reductions; before: Tuesday 15.12 23:59, Friday 11.12 23:59, Thursday 10.12 12:00, Tuesday 8.12 12:00, Sunday 6.12 23:59, Friday 4.12)
  pct: 50,
};
const bfOn = (t) => { const x = t || Date.now(); return x >= Date.parse(BF.start) && x <= Date.parse(BF.end); };

// the steps (the owner, 24.11: 550, 990, 4990). value: what the gift is worth at the price list, for the page's value stack
// none for now (the owner, 24.11 evening: „pentru moment ștergem bonusurile de volum”); data/shop-bonus.json can bring them back,
// e.g. { tiers: [{ at: 550, title: 'Card cadou de 200 lei', sub: 'pentru o prietenă', value: 200 }] }
const TIERS_DEFAULT = [];
async function tiers() {
  const d = await readJSON('data/shop-bonus.json', null).catch(() => null);
  const l = d && Array.isArray(d.tiers) ? d.tiers.filter((x) => x && Number(x.at) > 0 && x.title) : null;
  return (l && l.length ? l : TIERS_DEFAULT).map((x) => ({ at: Number(x.at), id: String(x.id || x.at), title: String(x.title), sub: String(x.sub || ''), value: Number(x.value) || 0 })).sort((a, b) => a.at - b.at);
}

// ---- the catalog (the owner, 24.11 night): one session of each treatment of the price list, at -50%; no packages, no
// combined offers (they come back as „transformă în pachet” only with the packages he gives). Short names („HIFU Gușă”,
// „Liposonix Abdomen”: the zone she picks completes the name), and what the session does, in plain words.
const NEEDS = [
  { id: 'corp', title: 'Corp' },
  { id: 'gusa', title: 'Gușă' },
  { id: 'fata', title: 'Față' },
  { id: 'epilare', title: 'Epilare' },
];
// one zone of Liposonix and of HIFU corporal (the owner, 27.11: „o zonă înseamnă abdomen inferior sau superior, coapse interior
// sau exterior; la 320 nu e tot abdomenul; asta doar la Lipo și HIFU”): the whole abdomen is 2 zones, the thighs too
const ZB = ['Abdomen inferior', 'Abdomen superior', 'Flancuri', 'Coapse interior', 'Coapse exterior', 'Brațe', 'Zona lombară'];
const ZHB = ['Abdomen inferior', 'Abdomen superior', 'Brațe', 'Coapse interior', 'Coapse exterior', 'Gambe', 'Zona lombară'];
// a half zone belongs to its whole one (a package of Liposonix with EMS on „Abdomen”, a link or a cart of before 27.11)
const famOf = (z) => (/^Abdomen /.test(z) ? 'Abdomen' : /^Coapse /.test(z) ? 'Coapse' : z);
const zoneIn = (zones, z) => (zones.includes(z) ? z : zones.find((x) => famOf(x) === z || x === famOf(z) || famOf(x) === famOf(z)) || '');
const ZF = ['Gușă', 'Gât', 'Contur mandibular', 'Pomeți', 'Frunte'];
// HIFU on the face also on the décolleté (the owner, 2.12: „decolteu să fie 400 lei”, then 249 reduced from 400), a zone of its own:
// BioLifting and the packages keep ZF
// HIFU on the eyes and on the mouth too (the owner, 3.12: „Zona ochilor (laba gâștei)”, „Zona gurii (riduri cod de bare)”), zones of
// their own, apart from Full Face like Gât and Decolteu; their price (the owner, 3.12): 145 lei online, crossed 290, in
// shop-prices.json zones
const ZH_EYES_MOUTH = ['Zona ochilor (laba gâștei)', 'Zona gurii (riduri cod de bare)'];
const ZH = ZF.concat(ZH_EYES_MOUTH, ['Decolteu']);
// the price list row's id (its 1 session) → the product
const P = {
  'liposonix-o-zona-corporala-1-sedinta': { id: 'liposonix', name: 'Liposonix', zones: ZB, need: 'corp', ph: 'concern-grasime.webp', b: ['Distruge celulele de grăsime', 'Fără ace, fără recuperare'] },
  'cavitatie-o-zona-corporala-1-sedinta': { id: 'cavitatie', name: '40K Slim', zones: ['Abdomen', 'Coapse', 'Brațe'], need: 'corp', ph: 'oferte/cavitatie.webp', b: ['Reduce grăsimea localizată', 'Fără durere, fără recuperare'] },
  'ems-o-zona-1-sedinta': { id: 'ems', name: 'EMS', zones: ['Abdomen', 'Coapse', 'Brațe'], need: 'corp', ph: 'concern-tonifiere.webp', b: ['20.000 de contracții într-o ședință', 'Tonifiază mușchii, fără efort'] },
  'radiofrecventa-o-zona-corporala-1-sedinta': { id: 'radiofrecventa', name: 'Red Sculpt', zones: ['Abdomen', 'Coapse', 'Brațe'], need: 'corp', ph: 'concern-cellulite-2.webp', b: ['Reduce aspectul de celulită', 'Strânge pielea'] },
  'hifu-o-zona-corporala-1-sedinta': { id: 'hifu-corp', name: 'HIFU', zones: ZHB, need: 'corp', ph: 'concern-belly-2.webp', b: ['Strânge pielea lăsată', 'Lifting fără operație'] },
  'impachetare-impachetare-la-cald-1-sedinta': { id: 'impachetare', name: 'Împachetare la cald', need: 'corp', ph: 'concern-detox.webp', b: ['Detoxifiere și drenaj', 'Piele mai netedă'] },
  'hifu-o-zona-mica-faciala-1-sedinta': { id: 'hifu', name: 'HIFU', zones: ZH, need: 'gusa', ph: 'concern-gusa.webp', b: ['Strânge pielea de sub bărbie', 'Fără ace, fără pauză'] },
  'radiofrecventa-o-zona-mica-faciala-1-sedinta': { id: 'biolifting', name: 'BioLifting', zones: ZF, need: 'gusa', ph: 'concern-chin-3.webp', b: ['Stimulează colagenul', 'Piele mai fermă'] },
  'hifu-full-face-1-sedinta': { id: 'hifu-full-face', name: 'HIFU Full Face', need: 'fata', ph: 'concern-face-1.webp', b: ['Strânge pielea lăsată a feței', 'Lifting fără operație'] },
  'radiofrecventa-full-face-1-sedinta': { id: 'biolifting-full-face', name: 'BioLifting Full Face', need: 'fata', ph: 'concern-riduri.webp', b: ['Reduce ridurile fine', 'Piele mai fermă'] },
  'faciale-tratament-restart-1-sedinta': { id: 'restart', name: 'Tratament Restart', need: 'fata', ph: 'restart-ba-premium.webp', b: ['Ten luminos imediat', 'Fără timp de recuperare'] },
  'faciale-masaj-facial-clasic-1-sedinta': { id: 'masaj-facial', name: 'Masaj facial clasic', need: 'fata', ph: 'offer-facial.webp', b: ['Scalp, față, gușă, gât, decolteu', 'Relaxare profundă'] },
  'faciale-tratament-de-hidratare-profunda-1-sedinta': { id: 'hidratare', name: 'Hidratare profundă', need: 'fata', ph: 'concern-stralucire.webp', b: ['Hidratează în profunzime', 'Întărește bariera pielii'] },
  'faciale-tratament-intensiv-antirid-1-sedinta': { id: 'antirid', name: 'Tratament antirid', need: 'fata', ph: 'faciale-closeup.webp', b: ['Diminuează ridurile', 'Regenerează pielea'] },
  'faciale-redness-relief-protocol-1-sedinta': { id: 'redness', name: 'Redness Relief', need: 'fata', ph: 'concern-pete.webp', b: ['Calmează roșeața', 'Pentru pielea sensibilă'] },
  'faciale-sebum-off-protocol-1-sedinta': { id: 'sebum-off', name: 'Sebum Off', need: 'fata', ph: 'concern-ten-problematic.webp', b: ['Curăță porii', 'Reduce imperfecțiunile'] },
};
// „Merge bine cu” (the owner: „procedurile se completează între ele”): what goes with each one, best first
const PAIRS = {
  liposonix: ['ems', 'radiofrecventa', 'cavitatie'], cavitatie: ['ems', 'radiofrecventa', 'liposonix'], ems: ['liposonix', 'cavitatie', 'impachetare'],
  radiofrecventa: ['liposonix', 'impachetare', 'hifu-corp'], 'hifu-corp': ['radiofrecventa', 'ems', 'liposonix'], impachetare: ['radiofrecventa', 'cavitatie'],
  hifu: ['biolifting', 'masaj-facial'], biolifting: ['hifu', 'masaj-facial'],
  'hifu-full-face': ['biolifting-full-face', 'restart'], 'biolifting-full-face': ['hifu-full-face', 'restart'],
  restart: ['masaj-facial', 'biolifting-full-face', 'hidratare'], 'masaj-facial': ['restart', 'hidratare'], hidratare: ['masaj-facial', 'restart'],
  antirid: ['biolifting-full-face', 'hifu-full-face'], redness: ['hidratare', 'masaj-facial'], 'sebum-off': ['restart', 'hidratare'],
};
const EPIL_PAIRS = ['epilare-axile', 'epilare-inghinal-total', 'epilare-picior-lung', 'epilare-linie-bikini'];
// the problem packages (the owner, 25.11: „pachete pe probleme, pentru toate procedurile, ca să avem upsell power”): the treatments
// that solve one problem together. Every part at its price list price (the price list's package where there is one), the sum
// at the same -50%: no price of their own. for: the treatments in the cart that offer it. A proposal until the owner's „da”.
// the problem packages (the owner, 25.11: „pachete pe probleme, pentru toate bugetele, până la 4.000+ lei; numele vinde rezultatul și
// timpul, la epilare TEST și COMPLET cu rezultat garantat”). tier: 1 the first step, 2 the solution (the one recommended), 3 the
// complete one (for who wants more: „să nu-i oferim 500 de lei unei cliente care poate 5.000, dar nici să le împingem pe toate”).
// only: the zones it is made for. „for” (the treatments it is offered with) comes from its parts.
const BUNDLES = [
  // gușă și contur
  { id: 'pachet-gusa-start', tier: 1, name: 'Primul contur în 30 de zile', need: 'gusa', b: 'Prima dată la noi: vezi efectul pe zona ta', parts: [['hifu', 1], ['biolifting', 1]], only: ['Gușă', 'Contur mandibular', 'Gât'] },
  { id: 'pachet-gusa', tier: 2, name: 'Contur definit în 28 de zile', need: 'gusa', b: 'HIFU strânge, BioLifting fermizează, o dată pe săptămână', parts: [['hifu', 1], ['biolifting-x4', 1]], only: ['Gușă', 'Contur mandibular', 'Gât'] },
  { id: 'pachet-gusa-pro', tier: 3, name: 'Profil nou în 90 de zile', need: 'gusa', b: 'Gușă pronunțată: două HIFU, 4 BioLifting și un masaj', parts: [['hifu', 2], ['biolifting-x4', 1], ['masaj-facial', 1]], only: ['Gușă', 'Contur mandibular'] },
  // față
  { id: 'pachet-ten-start', tier: 1, name: 'Ten luminos din prima zi', need: 'fata', b: 'Ten tern, obosit: Restart și masaj, rezultat pe loc', parts: [['restart', 1], ['masaj-facial', 1]] },
  { id: 'pachet-relaxare', tier: 2, name: 'Ten odihnit în 4 săptămâni', need: 'fata', b: 'Un masaj pe săptămână și o hidratare profundă', parts: [['masaj-facial', 4], ['hidratare', 1]] },
  { id: 'pachet-rosu-start', tier: 1, name: 'Piele calmă în 21 de zile', need: 'fata', b: 'Piele sensibilă, roșeață', parts: [['redness-x2', 1], ['hidratare', 1]] },
  { id: 'pachet-curat-start', tier: 1, name: 'Pori curați în 21 de zile', need: 'fata', b: 'Pori dilatați, sebum, ten încărcat', parts: [['sebum-off-x2', 1], ['restart', 1]] },
  { id: 'pachet-ten', tier: 2, name: 'Ten luminos în 28 de zile', need: 'fata', b: 'Strălucire care ține, nu doar o zi', parts: [['restart-x2', 1], ['hidratare-x2', 1]] },
  { id: 'pachet-antiage-start', tier: 1, name: 'Piele mai fermă în 28 de zile', need: 'fata', b: 'Primele riduri, piele obosită', parts: [['antirid-x2', 1], ['hidratare-x2', 1]] },
  { id: 'pachet-acnee', tier: 2, name: 'Ten curat în 6 săptămâni', need: 'fata', b: 'Sebum sub control, ten hidratat', parts: [['sebum-off-x4', 1], ['hidratare-x2', 1]] },
  { id: 'pachet-rosu', tier: 2, name: 'Roșeață calmată în 6 săptămâni', need: 'fata', b: 'Roșeață, cuperoză: protocolul complet', parts: [['redness-x4', 1], ['hidratare-x2', 1]] },
  { id: 'pachet-glow', tier: 3, name: 'Ten de revistă în 8 săptămâni', need: 'fata', b: 'Ten luminos și hidratat, o ședință la 2 săptămâni', parts: [['restart-x2', 1], ['hidratare-x4', 1], ['masaj-facial', 2]] },
  { id: 'pachet-lifting', tier: 2, name: 'Față liftată în 8 săptămâni', need: 'fata', b: 'Piele lăsată pe față: HIFU Full Face și 4 BioLifting', parts: [['hifu-full-face', 1], ['biolifting-full-face-x4', 1]] },
  { id: 'pachet-riduri', tier: 2, name: 'Riduri estompate în 8 săptămâni', need: 'fata', b: 'Riduri vizibile: antirid și fermitate', parts: [['antirid-x4', 1], ['biolifting-full-face-x4', 1]] },
  { id: 'pachet-lifting-an', tier: 3, name: 'Față tânără 12 luni', need: 'fata', b: 'Tot anul: 2 HIFU Full Face (la 6 luni), fermitate, strălucire', parts: [['hifu-full-face-x2', 1], ['biolifting-full-face-x4', 1], ['restart-x2', 1]] },
  // complete: more than one problem solved at once (the owner, 25.11: „la HIFU gușă putem recomanda și BioLifting Full Face, pachete
  // mai complete care rezolvă mai multe probleme”)
  { id: 'pachet-gusa-fata', tier: 3, name: 'Gușă și față liftată în 90 de zile', need: 'gusa', b: 'Bărbia dublă și toată fața: HIFU pe zonă, HIFU Full Face, 4 BioLifting Full Face', parts: [['hifu', 1], ['hifu-full-face', 1], ['biolifting-full-face-x4', 1]] },
  { id: 'pachet-gusa-360', tier: 3, name: 'Față și gât 360 în 6 luni', need: 'gusa', b: 'Contur, lifting, fermitate și strălucire: tot ce ține de față și gât', parts: [['hifu', 2], ['hifu-full-face', 1], ['biolifting-full-face-x4', 1], ['restart-x2', 1]] },
  { id: 'pachet-ten-lifting', tier: 3, name: 'Ten luminos și liftat în 8 săptămâni', need: 'fata', b: 'Strălucire și lifting: HIFU Full Face, 2 Restart, 2 hidratări', parts: [['hifu-full-face', 1], ['restart-x2', 1], ['hidratare-x2', 1]] },
  { id: 'pachet-riduri-pro', tier: 3, name: 'Riduri și lifting în 12 săptămâni', need: 'fata', b: 'Riduri estompate și față liftată: antirid, HIFU Full Face, BioLifting', parts: [['antirid-x4', 1], ['hifu-full-face', 1], ['biolifting-full-face-x4', 1]] },
  { id: 'pachet-ten-perfect', tier: 3, name: 'Ten perfect în 12 săptămâni', need: 'fata', b: 'Pori curați, roșeață calmată, ten luminos și hidratat', parts: [['sebum-off-x4', 1], ['redness-x2', 1], ['restart-x2', 1], ['hidratare-x4', 1]] },
  { id: 'pachet-picioare-vara', tier: 3, name: 'Picioare de vară în 90 de zile', need: 'corp', b: 'Grăsime, celulită și retenție pe aceeași zonă', parts: [['liposonix-x2', 1], ['radiofrecventa-x6', 1], ['cavitatie', 6], ['impachetare-x6', 1]], only: ['Coapse'] },
  { id: 'pachet-corp-ferm', tier: 3, name: 'Corp ferm 360 în 90 de zile', need: 'corp', b: 'Piele strânsă, mușchi tonifiați, fermitate', parts: [['hifu-corp-x2', 1], ['radiofrecventa-x6', 1], ['ems-x8', 1]] },
  { id: 'pachet-fata-360', tier: 3, name: 'Transformare 360 · Față în 6 luni', need: 'fata', b: 'Lifting, fermitate, strălucire și hidratare', parts: [['hifu-full-face-x2', 1], ['biolifting-full-face-x4', 1], ['restart-x2', 1], ['hidratare-x4', 1]] },
  // corp
  { id: 'pachet-corp-start', tier: 1, name: 'Zonă mai suplă · Start în 30 de zile', need: 'corp', b: 'Prima ședință de Liposonix și fermitate, pe zona ta', parts: [['liposonix', 1], ['radiofrecventa', 1]] },
  { id: 'pachet-detox-start', tier: 1, name: 'Corp mai ușor în 6 săptămâni', need: 'corp', b: 'Retenție de apă, umflături', parts: [['impachetare-x6', 1], ['radiofrecventa', 1]] },
  { id: 'pachet-fermitate-start', tier: 1, name: 'Piele strânsă în 30 de zile', need: 'corp', b: 'Piele lăsată după slăbit', parts: [['hifu-corp', 1], ['radiofrecventa', 2]] },
  { id: 'pachet-tonus-start', tier: 1, name: 'Mușchi tonifiați în 21 de zile', need: 'corp', b: '6 EMS, de două ori pe săptămână, și o împachetare', parts: [['ems-x6', 1], ['impachetare', 1]] },
  { id: 'pachet-brate', tier: 2, name: 'Brațe ferme în 8 săptămâni', need: 'corp', b: 'Brațe cu grăsime și piele lăsată', parts: [['liposonix-x2', 1], ['hifu-corp', 1]], only: ['Brațe'] },
  { id: 'pachet-celulita-start', tier: 1, name: 'Piele mai netedă în 28 de zile', need: 'corp', b: 'Coajă de portocală, la început', parts: [['radiofrecventa-x4', 1], ['cavitatie', 3]] },
  { id: 'pachet-detox', tier: 2, name: 'Picioare ușoare în 6 săptămâni', need: 'corp', b: 'Celulită apoasă, picioare grele', parts: [['impachetare-x6', 1], ['cavitatie', 4]], only: ['Coapse'] },
  { id: 'pachet-grasime', tier: 2, name: 'Zonă mai suplă în 8 săptămâni', need: 'corp', b: 'Grăsimea care nu pleacă cu dieta: Liposonix și fermitate', parts: [['liposonix-x2', 1], ['radiofrecventa-x4', 1]] },
  { id: 'pachet-tonifiere', tier: 2, name: 'Abdomen tonifiat în 8 săptămâni', need: 'corp', b: 'Mai puțină grăsime, mușchi definit', parts: [['liposonix-x2', 1], ['ems-x6', 1]], only: ['Abdomen'] },
  { id: 'pachet-fermitate', tier: 2, name: 'Piele strânsă în 90 de zile', need: 'corp', b: 'Piele lăsată: protocolul complet', parts: [['hifu-corp-x2', 1], ['radiofrecventa-x4', 1]] },
  { id: 'pachet-corp-definit', tier: 2, name: 'Corp definit în 6 săptămâni', need: 'corp', b: 'Corp ferm, fără sală', parts: [['ems-x8', 1], ['radiofrecventa-x4', 1]] },
  { id: 'pachet-mami', tier: 3, niche: true, name: 'Mami · burtică nouă în 90 de zile', need: 'corp', b: 'Burtica de după sarcină: grăsime, piele lăsată, mușchi', parts: [['liposonix-x2', 1], ['hifu-corp', 1], ['ems-x6', 1]], only: ['Abdomen'] },
  { id: 'pachet-celulita', tier: 2, name: 'Piele netedă în 6 săptămâni', need: 'corp', b: 'Celulită vizibilă: protocolul complet', parts: [['radiofrecventa-x6', 1], ['cavitatie', 6]] },
  { id: 'pachet-body-reset', tier: 3, name: 'Body Reset în 90 de zile', need: 'corp', b: 'Grăsime, tonus și fermitate pe aceeași zonă', parts: [['liposonix-x2', 1], ['ems-x8', 1], ['radiofrecventa-x6', 1]] },
  { id: 'pachet-complet-360', tier: 3, name: 'Transformare 360 în 90 de zile', need: 'corp', b: 'O zonă a corpului și toată fața', parts: [['liposonix-x2', 1], ['radiofrecventa-x6', 1], ['hifu-full-face', 1], ['biolifting-full-face-x4', 1], ['restart-x2', 1]] },
  { id: 'pachet-corp-360', tier: 3, name: 'Transformare 360 · tot corpul în 90 de zile', need: 'corp', b: 'Liposonix pe tot corpul de două ori, plus tonus și fermitate pe zona ta', parts: [['liposonix-toate', 2], ['ems-x8', 1], ['radiofrecventa-x6', 1]] },
];
// ---- the three packages of every page and every cart (the owner, 2.12: „să le facem tip bannere… o siluetă diferită la fiecare
// pachet… cel pe care îl recomandăm mai evidențiat… primul 550, următorul 990, ultimul 5500 (în range-ul ăla)… tot timpul
// recomandat cel de 990… ancora de preț logică”; „la pachete nu trebuie să fie 50% reducere fix… să împingem spre cel de 990”).
// The prices (the owner, 2.12: „să nu fie toate 990, să fie și 960 și 920… la cele mai mari la fel și la cele mai mici la
// fel”): each its own, by its real value (more value, a higher price), the recommended one always the best discount of its
// area: gușă 560 / 920 / 4.760, față 490 / 990 / 4.870, corp 530 / 960 / 4.990.
// One ladder per area (gușă, față, corp), each package its own price; the crossed price is its sessions one by one at the
// price list (real). Only treatments of both clinics; the zone she picked goes with it, the desk plans the rest. pic: the
// banner's picture, brand_asset/pachete/<pic>.webp (v2/tools/pack-pics.py: one clean picture per package, the owner, 2.12).
// The laser has one package of its own, in its one clinic (epilare, below). The older problem packages stay priced for a cart
// that has one, never offered again (the old laser ones are gone: the laser was not sold from 25.11, no cart holds them).
const BODYZ = [...new Set(ZB.concat(ZHB))];
// the laser's inghinal total and axile package, 8 sessions: its price in one place (the owner, 2.12: „un pachet cu 190 de lei per
// ședință la inghinal plus axile, 8 ședințe”: 1.520 lei)
const EPI_IA = 1520;
// under every laser name (the owner, 3.12: „oriunde avem epilare laser să fie scris epilare laser și mai jos certificat medical”):
// the packages carry it (cert), the pages show it under the name
const CERT = 'Aparat certificat medical';
const LADDER = [
  // (2.12, the check of the cart: 1 HIFU and 4 BioLifting cost 485 in the cart, BioLifting × 4 being its 340 lei package: one more
  // BioLifting, so the package is always the better deal; never dearer than its contents bought in the cart, catalog's guard)
  { id: 'scara-gusa-1', area: 'gusa', tier: 1, price: 560, name: 'Primul contur în 30 de zile', b: 'HIFU și fermitate, pe zona ta', parts: [['hifu', 1], ['biolifting', 5]], zones: ZF, pic: 'gusa-1' },
  { id: 'scara-gusa-2', area: 'gusa', tier: 2, price: 920, name: 'Bărbie definită în 45 de zile', b: 'Programul complet pe gușă și contur', parts: [['hifu', 3], ['biolifting', 5], ['restart', 1]], zones: ZF, pic: 'gusa-2' },
  // (the owner, 2.12: „la pachetul ăla pune 3× HIFU Full Face, 12 BioLifting Full Face, 3 antiage-uri și 3 HIFU gât și 3 HIFU
  // decolteu”): a part on a zone of its own is [id, n, zone], HIFU on the neck and on the décolleté, at those zones' prices; no zone
  // to choose
  { id: 'scara-gusa-3', area: 'gusa', tier: 3, price: 4760, name: 'Contur nou în 90 de zile', b: 'Toată fața, gâtul și decolteul', parts: [['hifu-full-face', 3], ['biolifting-full-face', 12], ['antirid', 3], ['hifu', 3, 'Gât'], ['hifu', 3, 'Decolteu']], zones: [], pic: 'gusa-3' },
  // (2.12: „fă toate pachetele să aibă sens”: never dearer than its contents in the cart, where 2 Restart are their 300 lei
  // package: 2 Restart and 2 BioLifting Full Face)
  { id: 'scara-fata-1', area: 'fata', zones: [], tier: 1, price: 490, name: 'Ten luminos din prima lună', b: 'Strălucire și fermitate', parts: [['restart', 2], ['biolifting-full-face', 2]], pic: 'fata-1' },
  { id: 'scara-fata-2', area: 'fata', zones: [], tier: 2, price: 990, name: 'Ten luminos și ferm în 4 săptămâni', b: 'Lifting, strălucire și hidratare', parts: [['hifu-full-face', 1], ['restart', 2], ['biolifting-full-face', 2], ['hidratare', 1]], pic: 'fata-2' },
  { id: 'scara-fata-3', area: 'fata', zones: [], tier: 3, price: 4870, name: 'Față mai fermă în 90 de zile', b: 'Lifting, riduri, strălucire și gușă', parts: [['hifu-full-face', 3], ['biolifting-full-face', 6], ['restart', 6], ['hidratare', 4], ['antirid', 4], ['hifu', 2, 'Gușă']], pic: 'fata-3' },
  // (2.12: „dai o ședință de Liposonix o zonă și o ședință de Red Sculpt. Asta e pachetul Start”)
  { id: 'scara-corp-1', area: 'corp', tier: 1, price: 530, name: 'Primul pas spre o zonă mai suplă', b: 'Liposonix și 2 Red Sculpt, pe zona ta', parts: [['liposonix', 1], ['radiofrecventa', 2]], zones: BODYZ, pic: 'corp-1' },
  { id: 'scara-corp-2', area: 'corp', tier: 2, price: 960, name: 'Zonă mai suplă în 4 săptămâni', b: 'Liposonix și 40K Slim, o lună, pe aceeași zonă', parts: [['liposonix', 2], ['cavitatie', 4]], zones: BODYZ, pic: 'corp-2' },
  { id: 'scara-corp-3', area: 'corp', tier: 3, price: 4990, name: 'Corpul tău nou în 90 de zile', b: 'Grăsime, celulită și piele lăsată', parts: [['liposonix', 6], ['cavitatie', 12], ['radiofrecventa', 12], ['hifu-corp', 2]], zones: BODYZ, pic: 'corp-3' },
  // laser epilation, one package and nothing else (the owner, 2.12: „la prețul de 390 de lei ședința, 8 ședințe, care vine 3120 de
  // lei tot pachetul de epilare laser full body. Aici e valabil doar la plata pe site”, then „pornește”): Full Body × 8, 3.120 lei,
  // the crossed price its 8 sessions at the price list (8 × 920 = 7.360). Only in Timișoara (the laser's clinic) and only here, in
  // the online shop, paid on the site like every cart
  { id: 'scara-epilare', area: 'epilare', tier: 2, price: 3120, name: 'Epilare laser Full Body · 8 ședințe', cert: CERT, b: 'Tot corpul, fără față', parts: [['epilare-full-body', 8]], zones: [], pic: 'epilare-1' },
  // the second laser package (the owner, 2.12: „să vindem doar pachete. Pachete la full body și la înghinar plus axilă”; the price:
  // „190 de lei per ședință la inghinal plus axile, 8 ședințe”): both zones in the same visit, 8 visits, EPI_IA lei,
  // crossed 2.720 (8 × (220 + 120), the price list). oneVisit: its parts are done together, so its sessions are 8 (not 16) and its
  // first visit lasts both zones
  { id: 'scara-epilare-ia', area: 'epilare', tier: 1, price: EPI_IA, name: 'Epilare laser inghinal total și axile · 8 ședințe', cert: CERT, b: 'Inghinal total și axile, în aceeași vizită', parts: [['epilare-inghinal-total', 8], ['epilare-axile', 8]], zones: [], pic: 'epilare-2', oneVisit: true },
];
for (const L of LADDER) BUNDLES.push(Object.assign({ need: L.area, ladder: L.area }, L));
// laser epilation: not sold from 25.11 (the owner: „probabil o să vând aparatul”), sold again from 2.12 (the owner: „pornește”,
// the device stays): its sessions per zone from the price list and its one package above (scara-epilare), only in Timișoara.
// false takes it off again: no product, no package, no booking
const EPI_SALE = true;
// (the laser sells only its packages from 2.12, the owner: „nu vreau să mai vindem ședințe singulare pe site”: no laser session as the
// cart's small add-on, none on the first screen's slider)
const IMPULSE = { 'Timișoara': 'masaj-facial', Arad: 'masaj-facial' };
// the first screen's slider (the owner, 24.11): these, in this order
// (RF Sculpt is no longer offered, the owner 25.11: BioLifting in its place)
const ALLZ = new Set(['liposonix', 'cavitatie', 'radiofrecventa', 'hifu-corp', 'ems']), ALLZ_NAME = 'Full Body'; // (the owner, 25.11: „în loc de toate zonele scrie Full Body / Full Face, e mai powerful”)
const SHOW = ['liposonix', 'hifu', 'restart', 'biolifting', 'hifu-full-face', 'ems'];
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const lst = () => require('./pay').priceList();
// the picture of the live Black Friday cards (v2/kit.js PIC): a cut-out of the treated area
const picOf = (m) => (m.need === 'gusa' ? 'hifu-gusa' : m.need === 'fata' ? 'facial' : /^(cavitatie|ems)$/.test(m.id) ? 'cavitatie' : 'liposonix');
// a price list row (one session) → its product, or null (packages, the 2-zone EMS: not sold one by one here)
function productOf(t) {
  if (!t || t.sessions !== 1) return null;
  if (t.group === 'epilare') {
    if (!EPI_SALE) return null;
    const parts = t.title.split(' · '); // Epilare laser · [Elysion Pro U ·] Zona · femei|bărbați · 1 ședință
    const men = parts.includes('bărbați');
    const zone = parts.filter((x) => !/^(Epilare laser|Elysion Pro U|femei|bărbați|1 ședință)$/.test(x))[0] || '';
    const z = zone.replace(/ \(.*\)/, '');
    return { id: fold('epilare ' + z + (men ? ' barbati' : '')), name: 'Epilare ' + z + (men ? ' bărbați' : ''), need: 'epilare', zones: [],
      // (the owner, 25.11: „la epilare scrie aparat certificat medical”)
      b: ['Aparat certificat medical', /Full Body/.test(z) ? 'Tot corpul, fără față' : 'Distruge foliculul firului de păr'],
      // (no guarantee: the owner took it off the site on 1.12)
      photo: '/brand_asset/oferte/epilare.webp?v=3' };
  }
  const m = P[t.id];
  if (!m) return null;
  // the zones an all-zones option holds (HIFU Full Face: gușa, conturul, pomeții și fruntea; Gât and Decolteu go on top of it)
  const cv = COVERS[m.id];
  return Object.assign({ id: m.id, name: m.name, need: m.need, zones: m.zones || [], b: m.b, photo: '/brand_asset/oferte/' + picOf(m) + '.webp?v=3' },
    cv && Array.isArray(cv.zones) && cv.zones.length ? { covers: cv.zones.slice(), coverText: String(cv.text || '') } : {});
}
// the deposit (the owner, 26.11: new clients reached the payment and did not pay the whole treatment online; „avans mic
// online”): 49 lei, the clinic's own deposit (the confirmation's „avansul de 49 RON”, not given back on a no-show). Paid
// online, it keeps the cart's price (Black Friday -50% included) on the booking; the rest is paid at the clinic. Not with
// the Card de Sărbători in the cart (the card is paid whole), not on a sum of 49 lei or less
// OFF since 26.11 ~18:00 (the owner: „șterge asta cu avansul, vreau înapoi cu plata integral”): no new hold takes a deposit;
// a booking already reserved with one keeps it (the Calendar, Încasări and the desk still show what is left to cash)
const DEPOSIT_ON = false;
const DEPOSIT = 49;
const depositOf = (amount, withCard) => (DEPOSIT_ON && !withCard && Number(amount) > DEPOSIT ? DEPOSIT : 0);
// a cart above 990 lei is paid whole, in one payment; when that payment is refused (George 29.11: „lasă așa o plată, dacă nu
// merge zicem să lase un avans de 990”), her page offers to reserve the hour with a 990 lei deposit, the rest at the clinic
const BIG = 990;
const priceOf = (full, at) => (bfOn(at) ? Math.round(full * (100 - BF.pct) / 100) : require('./pay').bonusPrice(full, require('./pay').BONUS_PCT));
// a price of its own while Black Friday is on (the owner, 2.12: „la acesta nu o să mai fie 50% reducere”), shop-prices.json:
// never above the list price; after Black Friday, the usual online price like every other
const OWN = (() => { try { return require('./shop-prices.json').bf || {}; } catch (e) { return {}; } })();
// (and one that stays after it, shop-prices.json fixed: one laser Full Body session, 490 lei crossed 920, the owner 3.12)
const FIXED = (() => { try { return require('./shop-prices.json').fixed || {}; } catch (e) { return {}; } })();
const ownPrice = (id, full, at) => (Number(FIXED[id]) > 0 && Number(FIXED[id]) < full ? Number(FIXED[id]) : bfOn(at) && Number(OWN[id]) > 0 && Number(OWN[id]) < full ? Number(OWN[id]) : priceOf(full, at));
// a zone's own price, during Black Friday and after it (shop-prices.json zones; the owner, 2.12: HIFU Gușă and Contur 190 from 290,
// Gât 249 from 350, Decolteu 249 from 400; Pomeți and Frunte keep the product's price): product id → zone → { price, full }, never
// above its crossed price. The catalog gives it to the pages as zp; the cart's quote and the payment take it, N sessions of the
// zone = N × its price (no price list package of a HIFU zone)
const ZONEP = (() => { try { return require('./shop-prices.json').zones || {}; } catch (e) { return {}; } })();
// a zone's price while the discount lasts (shop-prices.json bfzones; the owner, 3.12, Liposonix and HIFU corporal: „să fie o varietate
// de preț… par calculate și mult mai trustworthy”): product id → zone → what she pays, crossed the treatment's list price; „Full Body”:
// its all-zones option's price (2.100). After the discount the usual online price, like every other
const BFZ = (() => { try { return require('./shop-prices.json').bfzones || {}; } catch (e) { return {}; } })();
const bfAll = (id, at) => { const b = bfOn(at) && BFZ[id], v = b && Number(b[ALLZ_NAME]); return v > 0 ? v : 0; };
const COVERS = (() => { try { return require('./shop-prices.json').covers || {}; } catch (e) { return {}; } })();
function zonePrices(id, zones, at, list) {
  const z = ZONEP[id], b = bfOn(at) ? BFZ[id] : null, out = {};
  if (!z && !b) return null;
  for (const k of zones || []) {
    const o = z && z[k], price = o && Number(o.price), full = o && Number(o.full);
    if (price > 0 && full >= price) { out[k] = { price, full }; continue; }
    const bp = b && Number(b[k]);
    if (bp > 0 && bp < list) out[k] = { price: bp, full: list };
  }
  return Object.keys(out).length ? out : null;
}
// one session of a product on a zone: its zone's own price, else the product's
const zoneUnit = (p, zone) => (p && !p.pack && !p.bundle && p.zp && p.zp[zone]) || { price: p.price, full: p.full };
// the discount a price really is, never rounded up (the badge on a card, the cart's line)
const pctOf = (full, price) => (full > 0 && price < full ? Math.floor((full - price) * 100 / full + 1e-6) : 0);
// ---- more in the cart, a little less on each (the owner, 3.12: „să adăugăm reduceri dacă iau mai multe… nu cu mult, dar să se
// vadă, să împingem omul dacă adaugă mai multe proceduri în coș să primească reducere extra”): each zone of each treatment in the
// cart counts once (its sessions do not; a Full Body counts its zones, HIFU Full Face the four it holds): 2 → -10%, 3 → -15%,
// 4 or more → -20% off those lines, during the site's discount and after it. The packages (the posters, the older problem
// packages) and the Card de Sărbători neither count nor get it: they have their own price. Never more than 50% off a line's list
// price (its sessions one by one at the price list) in all (the owner, 26.11). The quote decides; terms().extra gives the steps
// to the pages (v2/shop.js extraOf, the same rule, only to show it)
// 10.12 (Teo, sent by George: „să nu mai dea extra 10% la 2 zone, că-i mult prea ieftin”): no steps, no extra for more zones
const EXTRA = { steps: [], cap: 50 };
const extraPct = (n) => EXTRA.steps.reduce((p, s) => (n >= s[0] ? s[1] : p), 0);
// the zones a line holds, for the count: '<treatment>|<zone>'; none for a package
function unitsOf(p, zone, by) {
  // (the laser's single session has its own price, 490, like its packages: it neither counts nor gets the extra)
  if (!p || p.bundle || p.need === 'epilare') return [];
  const b = p.pack ? by.get(p.base) || p : p, root = FULL_OF[b.base || b.id] || b.base || b.id;
  return (b.allOf || b.covers || [zone || '']).map((z) => root + '|' + z);
}
// a line's list price, its sessions one by one (a package of the price list: its sessions at the session's list price)
const listOfLine = (p, l, by) => (p && p.pack ? (by.get(p.base) || p).full * p.pack * l.qty : l.full);
// what the extra takes off one line at pct, never past half its list price (not rounded: the cart's sum is, once)
const offOf = (price, list, pct) => Math.max(0, Math.min(price * pct / 100, price - list * (100 - EXTRA.cap) / 100));
// a cart's extra: lines [{ id, zone, qty, price, full }] → { n: the zones counted, pct, off: lei, word: „2 zone”, next: the next step }
const roN = (n, w) => n + (n % 100 === 0 || n % 100 >= 20 ? ' de ' : ' ') + w;
function extraOf(lines, by) {
  const keys = new Set(), on = [];
  for (const l of lines) { const p = by.get(l.id), u = unitsOf(p, l.zone, by); if (!u.length) continue; u.forEach((k) => keys.add(k)); on.push([l, p]); }
  const n = keys.size, pct = extraPct(n), nx = EXTRA.steps.find((s) => s[0] > n);
  const off = Math.floor(on.reduce((s, [l, p]) => s + offOf(l.price, listOfLine(p, l, by), pct), 0) + 1e-6);
  return { n, pct, off, word: roN(n, [...keys].every((k) => !/\|$/.test(k)) ? 'zone' : 'tratamente'), next: n && nx ? { n: nx[0], pct: nx[1] } : null };
}

// the catalog of a city (or both), at this moment's prices: one session each
function catalog(city, at) {
  const out = new Map();
  for (const t of lst()) {
    if (city && !t.cities.includes(city)) continue;
    const p = productOf(t);
    if (!p || out.has(p.id)) continue;
    // half: what it counts for in a problem package while it has a price of its own (the packages keep their -50%)
    const own = ownPrice(p.id, t.price, at), half = priceOf(t.price, at), zp = zonePrices(p.id, p.zones, at, t.price);
    out.set(p.id, Object.assign(p, { ref: t.id, cities: t.cities.slice(), minutes: t.minutes, full: t.price, price: own }, own !== half ? { half } : {}, zp ? { zp } : {}));
  }
  // an all-zones option is never dearer than the zones it holds (HIFU Full Face after Black Friday: 918 against Gușă 190 + Contur
  // 190 + Pomeți 261 + Frunte 261 = 902): its price is the lower of the two, at this moment, and N sessions of it N times that
  const coverSum = (p) => { const b = p.covers && out.get(FULL_OF[p.id]); return b ? p.covers.reduce((s, z) => s + zoneUnit(b, z).price, 0) : Infinity; };
  for (const p of out.values()) { const cs = coverSum(p); if (cs < p.price) p.price = cs; }
  const list = [];
  // „Toate zonele” (the owner, 25.11: „la Liposonix să avem și opțiunea toate zonele, lucruri mai costisitoare, mai simplu de ales”): a body
  // treatment with zones is also sold for all its zones at once, as its own product <id>-toate (one session on every zone, the sum of
  // the zones' prices); its first visit is booked at most 90 minutes, the desk plans the rest
  // (its price: its zones' sum, or its own while the discount lasts, never dearer than its zones: Liposonix and HIFU corporal
  // Full Body 2.100, 3.12)
  const allPrice = (p, at) => { const sum = p.zones.reduce((s, z) => s + zoneUnit(p, z).price, 0), own = bfAll(p.id, at); return own && own < p.full * p.zones.length ? Math.min(own, sum) : sum; };
  for (const p of out.values()) {
    list.push(p);
    if (!ALLZ.has(p.id) || p.zones.length < 2) continue;
    const n = p.zones.length;
    list.push(Object.assign({}, p, { id: p.id + '-toate', base: p.id, name: p.name + ' ' + ALLZ_NAME, zones: [], allOf: p.zones.slice(), b: ['Toate cele ' + n + ' zone, o ședință', p.b[0]],
      minutes: Math.min(p.minutes * n, 90), full: p.full * n, price: allPrice(p, at), half: p.half ? p.half * n : undefined, zp: undefined }));
  }
  // the price list's packages (the owner, 25.11: „-50% și la pachete”; in the cart „în ce pachet se regăsește ședința”, instead of
  // „merge super cu”): N sessions of a treatment, at the package's list price minus the same discount, as its own product
  // <id>-x<N> (pack: N, base: the session's product, the same zones). Not in the shop's grid (api/shop.js gives them apart):
  // the cart offers them under the session they contain. Her first session is booked like a session's (the package's row
  // carries a session's minutes). Not the RF Sculpt (no longer offered) nor the 2-zone EMS (not sold one by one)
  for (const t of lst()) {
    if (!t || !(t.sessions > 1) || /^(rfsculpt-|ems-2-zone)/.test(t.id) || (city && !t.cities.includes(city))) continue;
    const m = t.id === 'epilare-full-body-pachet-6-sedinte' ? out.get('epilare-full-body') : P[t.id.replace(/-\d+-sedinte$/, '-1-sedinta')] && out.get(P[t.id.replace(/-\d+-sedinte$/, '-1-sedinta')].id);
    if (!m) continue;
    // never more than 50% off (the owner, 26.11, after a 2-session Liposonix sold at 490 in place of 640: „nu vreau să fie
    // reduceri mai mari de 50%”): the package's own list price is already lower than its sessions one by one, so during Black
    // Friday it costs half of its sessions' full price (the same as the sessions one by one), never -50% on top of it
    const n = t.sessions, bf = bfOn(at), fx = Number(FIXED[m.id + '-x' + n]);
    // (a price of its own that stays, shop-prices.json fixed: the laser's 6 Full Body sessions, 2.890 crossed their 5.520)
    const full = bf || fx > 0 ? m.full * n : t.price;
    const price = fx > 0 && fx < full ? fx : Math.min(Math.max(priceOf(t.price, at), Math.round(m.full * n * (100 - BF.pct) / 100)), n * coverSum(m));
    list.push(Object.assign({}, m, { id: m.id + '-x' + n, base: m.id, pack: n, name: m.name + ' · ' + n + ' ședințe', ref: t.id, cities: t.cities.slice(),
      minutes: t.minutes || m.minutes, full, price, half: undefined, zp: undefined, b: [n + ' ședințe, ' + Math.round(price / n) + ' lei ședința', m.b[0]] }));
  }
  // the problem packages, from the products above (a part missing in this city: no package)
  const byId = new Map(list.map((p) => [p.id, p]));
  for (const B of BUNDLES) {
    // (a part on a zone of its own, [id, n, zone]: HIFU Gât in the big gușă package, at that zone's price; never the zone she picks)
    const parts = B.parts.map(([id, n, z]) => ({ p: byId.get(id), n, z: z && byId.get(id) && byId.get(id).zones.includes(z) ? z : '' }));
    if (parts.some((x) => !x.p)) continue;
    // its zones: the finest list of its parts (Liposonix's halves), each one every part can do (by the whole zone, famOf)
    const zoned = parts.filter((x) => x.p.zones.length && !x.z), fine = zoned.slice().sort((a, b) => b.p.zones.length - a.p.zones.length)[0];
    const zones = B.zones ? B.zones.slice() : (fine ? fine.p.zones.filter((z) => zoned.every((x) => zoneIn(x.p.zones, z))) : []).filter((z) => !B.only || B.only.includes(z) || B.only.includes(famOf(z)));
    if (!B.zones && zoned.length && !zones.length) continue;
    const forIds = [...new Set(parts.map((x) => (x.p.base || x.p.id).replace(/-toate$/, '')))];
    const cities = parts.reduce((c, x) => c.filter((y) => x.p.cities.includes(y)), parts[0].p.cities.slice());
    if (!cities.length) continue;
    // (a package whose parts are done in the same visit, the laser's zones: its sessions are the visits, its first visit all of them)
    const first = parts[0].p, ses = B.oneVisit ? Math.max(...parts.map((x) => x.n * (x.p.pack || 1))) : parts.reduce((s, x) => s + x.n * (x.p.pack || 1), 0);
    const minutes = B.oneVisit ? Math.min(90, parts.reduce((s, x) => s + (Number(x.p.minutes) || 0), 0)) : first.minutes;
    const word = (x) => { const k = x.n * (x.p.pack || 1); return (x.p.base ? (out.get(x.p.base) || x.p).name : x.p.name) + (x.z ? ' ' + x.z : '') + ', ' + (k === 1 ? '1 ședință' : k + ' ședințe'); };
    // one session of a part: on its own zone at that zone's price (HIFU Gât 249 from 350)
    const u1 = (x) => (x.z ? zoneUnit(x.p, x.z) : { price: x.p.half || x.p.price, full: x.p.full });
    // a ladder package: its own price, never above its sessions one by one
    const fullB = parts.reduce((t, x) => t + u1(x).full * x.n, 0);
    if (B.price && !(B.price < fullB)) continue;
    const k = { id: B.id, name: B.name, need: B.need, bundle: true, tier: B.tier || 2, niche: !!B.niche, home: first.base || first.id, for: forIds, zones, cities, ref: first.ref, minutes, ses,
      ...(B.ladder ? { ladder: B.ladder, pic: B.pic || '' } : {}), ...(B.cert ? { cert: B.cert } : {}),
      inc: parts.map(word).join(' + '), parts: parts.map((x) => Object.assign({ id: x.p.id, n: x.n }, x.z ? { z: x.z } : {})), full: fullB, price: B.price || parts.reduce((s, x) => s + u1(x).price * x.n, 0),
      b: [B.b, ses + ' ședințe în total'], photo: first.photo, pairs: [] };
    // a poster is never dearer than what it holds bought in the cart, on any zone it allows (cartFloor): else it is not sold. (The
    // laser's packages, 2.12: their sessions are not sold alone, so no cart is cheaper; under their list value, as every poster)
    if (B.ladder && parts.every((x) => sold(x.p)) && !(k.price < cartFloor(k, list).cost)) continue;
    list.push(k);
  }
  const ids = new Set(list.map((p) => p.id));
  list.forEach((p) => { if (p.bundle) return; p.pairs = p.pack ? [] : (p.need === 'epilare' ? EPIL_PAIRS : PAIRS[p.base || p.id] || []).filter((id) => id !== p.id && id !== p.base && ids.has(id)).slice(0, 3); });
  return list;
}

async function terms(at) {
  const now = at || Date.now();
  return { now, bf: bfOn(now), end: BF.end, start: BF.start, pct: bfOn(now) ? BF.pct : require('./pay').BONUS_PCT, tiers: await tiers(), needs: NEEDS, impulse: IMPULSE, show: SHOW, epiStock: await epiStock(),
    extra: { steps: EXTRA.steps.map((s) => s.slice()), cap: EXTRA.cap },
    // the pay step with two ways (George, 4.12, api/_lib/pay-two.js), on for every page: the cart's pages read it here
    ...(require('./pay-two').LIVE ? { two: true } : {}) };
}

// the cart, priced here. items: [{ id: product id, qty: 1-10, zone }] → { lines, full, amount, saved, main }
function clean(items) {
  const seen = new Map();
  (Array.isArray(items) ? items : []).slice(0, 20).forEach((x) => {
    const o = typeof x === 'string' ? { id: x } : x || {};
    const id = String(o.id || '').slice(0, 80), zone = String(o.zone || '').slice(0, 40), qty = Math.max(1, Math.min(10, Math.floor(Number(o.qty) || 1)));
    if (id) seen.set(id + '|' + zone, { id, zone, qty });
  });
  return [...seen.values()].slice(0, 12);
}
async function quote(city, items, at) {
  const now = at || Date.now();
  const all = new Map(catalog('', now).map((p) => [p.id, p]));
  const lines = [];
  for (const it0 of clean(items)) {
    // N sessions that are a package of the price list: the package, at its price (25.11, the audit; v2/shop.js does the same)
    const pk = it0.qty > 1 && all.get(it0.id + '-x' + it0.qty);
    const it = pk && pk.pack === it0.qty && pk.base === it0.id ? Object.assign({}, it0, { id: pk.id, qty: 1 }) : it0;
    const p = all.get(it.id);
    if (!p) return { error: 'not_found', id: it.id };
    // the laser only in its packages (the owner, 2.12): a session of it alone, or a package of the price list, is not sold
    if (!sold(p)) return { error: 'not_found', id: it.id };
    if (!p.cities.includes(city)) return { error: 'not_in_city', id: it.id };
    const zone = p.zones.length ? (zoneIn(p.zones, it.zone) || p.zones[0]) : '';
    // (a zone with its own price: N sessions of it = N × that price, 2.12)
    const u = zoneUnit(p, zone);
    // (a package says what it holds, for the desk: „HIFU Gât, 3 ședințe”, never merged into „HIFU”, 2.12)
    lines.push(Object.assign({ id: p.id, ref: p.ref, zone, qty: it.qty, name: p.bundle ? p.name + (zone ? ', ' + zone : '') : p.pack && zone ? p.name.replace(' · ', ' ' + zone + ' · ') : p.name + (zone ? ' ' + zone : ''), minutes: p.minutes, unit: u.full, unitPrice: u.price, full: u.full * it.qty, price: u.price * it.qty }, p.bundle && p.inc ? { inc: p.inc } : {}));
  }
  if (!lines.length) return { error: 'empty' };
  // (the laser's packages: only while the 30 last, 2.12)
  const en = epiN(lines);
  if (en) { const st = await epiStock(); if (en > st.left) return { error: 'sold_out', id: lines.find((l) => isEpiPack(l.id)).id, left: st.left }; }
  // (the extra for more in the cart, 3.12: sub the lines' sum, amount what she pays)
  const full = lines.reduce((s, l) => s + l.full, 0), sub = lines.reduce((s, l) => s + l.price, 0), extra = extraOf(lines, all), amount = sub - extra.off;
  const tl = await tiers();
  const reached = tl.filter((x) => amount >= x.at), next = tl.find((x) => amount < x.at) || null;
  // the visit she books: the main treatment (the dearest session) is her first session, with the other zones of its procedure
  // (one card in her cart, v2/shop.js: HIFU Gușă + Gât + Contur mandibular), one session on each zone, at most 90 minutes like a
  // Full Body (the desk plans the rest)
  const main = lines.slice().sort((a, b) => b.unit - a.unit)[0];
  const procOf = (id) => { const p = all.get(id) || {}; if (p.bundle) return 'k:' + p.id; const b = p.base || p.id; return 'p:' + (FULL_OF[b] || b); };
  const zoneMin = lines.filter((l) => procOf(l.id) === procOf(main.id)).reduce((s, l) => s + (Number(l.minutes) || 0), 0);
  const minutes = Math.max(Number(main.minutes) || 0, Math.min(90, zoneMin));
  // the discount this cart really has (some sessions have a price of their own, 2.12): -50% only when it is; its lines' (the extra
  // apart, said on its own)
  return { city, lines, full, sub, extra, amount, saved: full - amount, bf: bfOn(now), pct: bfOn(now) ? pctOf(full, sub) : require('./pay').BONUS_PCT, end: BF.end, reached, next: next ? Object.assign({ missing: next.at - amount }, next) : null, main: { id: main.ref, name: main.name, minutes } };
}
// the least a cart costs for what a package holds, as the cart prices it (quote: N sessions of a treatment on a zone are single
// sessions at that zone's price or the price list's packages of it; any mix, the cheapest), on the cheapest zone the package allows:
// a part on a zone of its own on that zone, a part on her zone on the package's zone, a part of a package with no zone on its own
// cheapest zone. → { cost, zone }
// The extra for more in the cart (3.12) counted too: every part is at least one line, so the zones counted (and the extra's step)
// are the package's own; each line gets its share, never past half its list price. A part's n sessions on a zone are packages of
// the price list (lines of their own) and at most one line of r single sessions (r a size no package has: N sessions that are a
// package become it, quote); the cart's sum is rounded once, as the quote does.
function cartFloor(k, list) {
  const by = new Map(list.map((p) => [p.id, p]));
  // → { price, off } of n sessions of q on a zone at pct, the cheapest way
  const cost = (q, n, zone, pct) => {
    const u = zoneUnit(q, zone), ks = list.filter((y) => y.pack && y.base === q.id), c = [{ price: 0, off: 0 }];
    const val = (x) => x.price - x.off;
    for (let m = 1; m <= n; m++) {
      c[m] = { price: Infinity, off: 0 };
      for (const y of ks) if (y.pack <= m && c[m - y.pack].price < Infinity) {
        const v = { price: c[m - y.pack].price + y.price, off: c[m - y.pack].off + offOf(y.price, q.full * y.pack, pct) };
        if (val(v) < val(c[m])) c[m] = v;
      }
    }
    let best = { price: Infinity, off: 0 };
    for (let r = 0; r <= n; r++) {
      if ((r && ks.some((y) => y.pack === r)) || c[n - r].price === Infinity) continue;
      const v = { price: c[n - r].price + u.price * r, off: c[n - r].off + offOf(u.price * r, u.full * r, pct) };
      if (val(v) < val(best)) best = v;
    }
    return best;
  };
  let best = Infinity, at = '';
  for (const Z of k.zones.length ? k.zones : ['']) {
    const ps = k.parts.map((x) => {
      let q = by.get(x.id), n = x.n;
      if (q && q.pack) { n = x.n * q.pack; q = by.get(q.base); }
      return q ? { q, n, zs: x.z ? [x.z] : !q.zones.length ? [''] : Z ? [zoneIn(q.zones, Z) || q.zones[0]] : q.zones } : null;
    });
    if (ps.some((x) => !x)) continue;
    const keys = new Set();
    ps.forEach((x) => unitsOf(x.q, x.zs[0], by).forEach((u) => keys.add(u)));
    const pct = extraPct(keys.size);
    const t = ps.reduce((s, x) => {
      const o = x.zs.map((z) => cost(x.q, x.n, z, pct)).sort((a, b) => (a.price - a.off) - (b.price - b.off))[0];
      return { price: s.price + o.price, off: s.off + o.off };
    }, { price: 0, off: 0 });
    const v = t.price - Math.floor(t.off + 1e-6);
    if (v < best) { best = v; at = Z; }
  }
  return { cost: best, zone: at };
}
// the posters with the least their contents cost in the cart (qa/shop.cjs prints them, now and after Black Friday)
function ladderCart(city, at) { const l = catalog(city, at); return l.filter((p) => p.ladder).map((k) => Object.assign({ id: k.id, tier: k.tier, price: k.price, full: k.full }, cartFloor(k, l))); }
// Full Face is the all-zones option of a procedure (HIFU Full Face: HIFU on every zone of the face), on the same card in her cart
const FULL_OF = { 'hifu-full-face': 'hifu', 'biolifting-full-face': 'biolifting' };
const summary = (q) => q.lines.map((l) => l.name + (l.qty > 1 ? ' × ' + l.qty : '')).join(' + ');
// the extra in words, after the discount's: „, -79 lei pentru 2 zone” (none: '')
const extraWords = (q) => (q && q.extra && q.extra.off > 0 ? ', -' + q.extra.off.toLocaleString('ro-RO') + ' lei pentru ' + q.extra.word : '');
// the line of the desk's order list: „Reducere pentru 2 zone: -79 lei”
const extraLine = (q) => (q && q.extra && q.extra.off > 0 ? 'Reducere pentru ' + q.extra.word + ': -' + q.extra.off.toLocaleString('ro-RO') + ' lei' : '');
const giftsOf = (q) => q.reached.map((x) => x.title + (x.sub ? ' ' + x.sub : '')).join('; ');

// pay.js kind 'shop' (ref = the hold): the sum, from the cart the hold carries, at this moment's prices
async function payQuote({ ref, input }) {
  const H = require('./booking-holds');
  const h = await H.get(ref);
  if (!h || !h.cart) return { error: 'not_found' };
  if (h.bookingId) return { error: 'already_paid' };
  if (!H.live(h)) return { error: 'expired' };
  const q = await quote(h.city, h.cart.items);
  if (q.error) return { error: q.error };
  const gifts = giftsOf(q);
  // the Card de Sărbători in the same cart (the owner, 25.11), h.cart.card = { tier, qty: 1 }: its order made by the card's
  // module (card-sarbatori.js shopOrder, its id kept on the hold), its own price on top (no -50%, not counted for the gifts'
  // steps); paid → api/_lib/pay.js shop.paid gives the card its share
  let card = null;
  if (h.cart.card && Number(h.cart.card.tier)) {
    const C = require('./card-sarbatori');
    const x = await C.shopOrder({ tier: h.cart.card.tier, city: h.city, holdId: h.id, page: h.page, src: h.src, id: h.cart.cardOrder });
    if (!x || x.error) return { error: x && x.error === 'closed' ? 'closed' : x && x.error === 'already_paid' ? 'already_paid' : 'sold_out' };
    if (x.id !== h.cart.cardOrder) await H.patch(h.id, (y) => { y.cart = Object.assign({}, y.cart, { cardOrder: x.id }); });
    card = x;
  }
  // the deposit on the hold (never more than the cart's sum), the rest at the clinic: the 990 lei one she asks for after the
  // whole sum was refused (input.deposit, a cart above 990 without the card), kept on the hold for its booking; the old 49 lei one
  let dep = !card && Number(h.deposit) > 0 && q.amount > Number(h.deposit) ? Number(h.deposit) : 0;
  if (!dep && !card && input && input.deposit === true && q.amount > BIG) { dep = BIG; await H.patch(h.id, (y) => { y.deposit = BIG; }); }
  if (dep) {
    return {
      amount: dep, full: dep, title: ('Avans · ' + summary(q)).slice(0, 120), city: h.city, deposit: { paid: dep, total: q.amount, rest: q.amount - dep },
      name: (h.contact || {}).name || '', phone: (h.contact || {}).phone || '', src: h.src, cookie: h.cookie, app: h.app,
      bonus: { type: 'pct', pct: q.pct, line: (q.bf ? '-' + q.pct + '% Reduceri de Crăciun' : '-' + q.pct + '% la plata online') + extraWords(q) },
      bonusText: 'Avans · restul de ' + (q.amount - dep).toLocaleString('ro-RO') + ' lei la clinică',
    };
  }
  // (the extra for more in the cart, 3.12: said on the payment, the order and the booking, „-79 lei pentru 2 zone”)
  const xw = extraWords(q);
  // paying online while the offer runs (George 9.12): EXTRA % more off the offer price, the clinic keeps the offer price
  const PT = require('./pay-two');
  if (!card && q.bf && PT.extraOn(h)) {
    const amt = PT.lessExtra(q.amount), line = '-' + q.pct + '% Reduceri de Crăciun, încă -' + PT.EXTRA + '% online' + xw;
    return {
      amount: amt, full: q.full, clinic: q.amount, title: ('Comandă online: ' + summary(q)).slice(0, 120), city: h.city,
      name: (h.contact || {}).name || '', phone: (h.contact || {}).phone || '', src: h.src, cookie: h.cookie, app: h.app,
      bonus: { type: 'pct', pct: PT.EXTRA, line }, bonusText: line,
      ...(amt > BIG ? { canDeposit: true } : {}),
    };
  }
  return {
    amount: q.amount + (card ? card.amount : 0), full: q.full + (card ? card.full : 0), title: ('Comandă online: ' + summary(q) + (card ? ' + ' + card.title : '')).slice(0, 120), city: h.city,
    name: (h.contact || {}).name || '', phone: (h.contact || {}).phone || '', src: h.src, cookie: h.cookie, app: h.app,
    bonus: gifts ? { type: 'gift', gift: gifts, line: (q.bf ? '-' + q.pct + '% Reduceri de Crăciun + cadouri' : '-' + q.pct + '% la plata online') + xw } : { type: 'pct', pct: q.pct, line: (q.bf ? '-' + q.pct + '% Reduceri de Crăciun' : '-' + q.pct + '% la plata online') + xw },
    // (the pay step with two ways, 4.12, api/_lib/pay-two.js: the same price at the clinic, so not „plătit online” there)
    bonusText: (q.bf ? '-' + q.pct + '% Reduceri de Crăciun' + (xw || require('./pay-two').holdOn(h) ? '' : ', plătit online') : '-' + q.pct + '% la plata online') + xw,
    // her page may offer the 990 lei deposit if this whole payment is refused
    ...(!card && q.amount > BIG ? { canDeposit: true } : {}),
  };
}

// the sessions that bring a visible result (the owner, 25.11: the same table as REC in v2/shop.js); HIFU: one is enough
const REC_MIN = { liposonix: 2, cavitatie: 6, ems: 6, radiofrecventa: 6, biolifting: 4, 'biolifting-full-face': 4, restart: 3, hidratare: 3, 'sebum-off': 4,
  microneedling: 3, periocular: 3, antirid: 4, redness: 4, impachetare: 4 };
// the packages the site offers (the owner, 30.11: „pachete prea mici / slabe / fără potențial de rezultate, adică 200 lei… mult prea
// mici pentru a oferi rezultate”): no first-step package (tier 1: single sessions, 230-475 lei at -50%), and no price-list package
// with fewer sessions than its treatment needs for a result (Restart, Redness, Sebum Off, Antirid, Hidratare ×2, Red Sculpt ×4).
// They stay in the catalog, so a cart or a link made before still prices; the cart only stops offering them (api/shop.js `held`)
// the laser only in its packages (the owner, 2.12: „la epilare laser nu vreau să mai vindem ședințe singulare pe site… să vindem
// doar pachete”): its sessions and the price list's laser package stay in the catalog (the posters are priced from them), never sold
// (and one Full Body session on its own, the owner 3.12: „să se poată cumpăra și o singură ședință, 490 lei în loc de 920”)
// (and 6 Full Body sessions, 2.890 lei crossed 5.520, the owner 3.12: the laser page's three choices, 1, 6 or 8 sessions)
const EPI_ONE = new Set(['epilare-full-body', 'epilare-full-body-x6']);
const sold = (p) => !!p && (p.need !== 'epilare' || !!p.ladder || EPI_ONE.has(p.id));
// ---- the laser's packages, a true stock (the owner, 2.12: „doar 30 de pachete la prețurile astea”, both packages together): the
// packages paid from their launch on (data/shop-epil-stock.json { orders: { <order id>: <its packages> } }, written once per order
// when its payment is handled, api/_lib/pay.js KINDS.shop.paid); at 30 the quote refuses them (the cart, the hold, the payment) and
// the pages say „S-au terminat”, until then „Mai sunt N din 30” (terms().epiStock). No document yet: counted from the paid orders
const EPI_STOCK = { max: 30, key: 'data/shop-epil-stock.json', since: '2026-12-02T19:00:00.000Z' };
const isEpiPack = (id) => /^scara-epilare/.test(String(id || ''));
const epiN = (items) => (Array.isArray(items) ? items : []).reduce((s, x) => s + (x && isEpiPack(x.id) ? Math.max(1, Math.floor(Number(x.qty) || 1)) : 0), 0);
const soldOf = (d) => Object.values((d && d.orders) || {}).reduce((s, n) => s + (Number(n) || 0), 0);
// (the fallback: the site's paid shop orders since the launch, their packages read from the order's title, „… · 8 ședințe × 2”)
async function epiRecount() {
  const idx = await readJSON('data/pay-index.json', []).catch(() => []), orders = {};
  for (const x of (Array.isArray(idx) ? idx : []).filter((y) => y && y.kind === 'shop' && Date.parse(y.at) >= Date.parse(EPI_STOCK.since))) {
    const o = await readJSON('data/pay/' + x.id + '.json', null).catch(() => null);
    if (!o || o.status !== 'paid') continue;
    const t = String(o.title || '');
    const n = LADDER.filter((k) => k.area === 'epilare').reduce((s, k) => {
      const re = new RegExp(k.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?: × (\\d+))?', 'g');
      let m, c = 0; while ((m = re.exec(t))) c += Number(m[1]) || 1;
      return s + c;
    }, 0);
    if (n) orders[x.id] = n;
  }
  return { orders, recountAt: new Date().toISOString() };
}
async function epiDoc() {
  const S = require('./store');
  const r = await S.readJSONTagged(EPI_STOCK.key, null);
  if (r.data && r.data.orders) return r.data;
  const d = await epiRecount();
  await S.writeJSON(EPI_STOCK.key, d);
  return d;
}
// → { max, sold, left } (a store that does not answer: the whole stock, the payment's own checks stay)
async function epiStock() {
  try { const n = soldOf(await epiDoc()); return { max: EPI_STOCK.max, sold: n, left: Math.max(0, EPI_STOCK.max - n) }; } catch (e) { return { max: EPI_STOCK.max, sold: 0, left: EPI_STOCK.max }; }
}
// a paid order: its laser packages counted, once (safe to call again)
async function epiMark(orderId, items) {
  const n = epiN(items);
  if (!n || !orderId) return false;
  const S = require('./store');
  await epiDoc();
  for (let i = 0; i < 6; i++) {
    const { data, etag } = await S.readJSONTagged(EPI_STOCK.key, null);
    const d = data && data.orders ? data : { orders: {} };
    if (d.orders[orderId]) return true;
    d.orders[orderId] = n;
    if (await S.writeJSONIf(EPI_STOCK.key, d, etag)) return true;
  }
  throw new Error('epil_stock_busy');
}
function offered(p) {
  if (!sold(p)) return false;
  // the packages offered are the three posters of each area (2.12); the older ones only priced for a cart that has one
  if (p.bundle) return !!p.ladder;
  if (p.pack) { const need = REC_MIN[String(p.base || '').replace(/-toate$/, '')]; return !need || p.pack >= need; }
  return true;
}

// ---- the package after the payment (the owner, 3.12: „da”): on her page right after paying online for a single treatment (one
// procedure, any zones and sessions of it), the recommended package of that treatment's area (gușă, față, corp; the laser its
// own: the ladder's tier 2), paying only the difference: what she paid is her credit, once, within 7 days of that payment. Only
// her own order proves it (its id and its key, the same proof as the payment's „is it paid?”); the cart with the card, a
// deposit or a package does not get it. The difference is paid like any order (api/_lib/pay.js kind 'upgrade', ref = the paid
// order, input.upKey = its key); paid → the original order and its booking say „trecută la pachet” (pay.js KINDS.upgrade.paid).
const UP = { days: 7, tier: 2 };
const upPackOf = (area) => LADDER.find((k) => k.area === area && k.tier === UP.tier) || null;
const r2u = (n) => Math.round((Number(n) || 0) * 100) / 100;
// → { ok, order, hold, offer: { id, name, inc, ses, b, zone, line, price, full, credit, diff, city, from, until } } | { error }
async function upOffer(orderId, key, at) {
  const P = require('./pay');
  if (!P.validId(orderId) || !key) return { error: 'not_found' };
  const { data: o } = await P.readOrder(orderId);
  if (!o || !P.safeEq(o.key, String(key))) return { error: 'not_found' };
  if (o.kind !== 'shop') return { error: 'up_none' };
  if (o.status !== 'paid') return { error: 'up_not_paid' };
  if (o.upgrade && o.upgrade.orderId) return { error: 'up_used' };
  const now = at || Date.now(), paidMs = Date.parse(o.paidAt) || 0;
  if (!paidMs || now - paidMs > UP.days * 86400e3) return { error: 'up_expired' };
  const h = await require('./booking-holds').get(o.ref);
  const items = h && h.cart && Array.isArray(h.cart.items) ? h.cart.items : [];
  if (!items.length || h.cart.card || h.cart.cardOrder || Number(h.deposit) > 0) return { error: 'up_none' };
  // (her booking cancelled: nothing to move into a package)
  if (h.bookingId) { const a = (await readJSON('data/appointments.json', []).catch(() => [])).find((x) => x && x.id === h.bookingId); if (a && ['anulata', 'concediu'].includes(a.status)) return { error: 'up_none' }; }
  const all = new Map(catalog('', now).map((p) => [p.id, p]));
  const ps = items.map((x) => all.get(x.id));
  if (ps.some((p) => !p || p.bundle)) return { error: 'up_none' };
  const procs = new Set(ps.map((p) => { const b = p.pack ? all.get(p.base) || p : p; return FULL_OF[b.base || b.id] || b.base || b.id; }));
  if (procs.size !== 1) return { error: 'up_none' };
  const base = ps[0].pack ? all.get(ps[0].base) || ps[0] : ps[0], L = upPackOf(base.need);
  if (!L) return { error: 'up_none' };
  const city = o.city || h.city, zone = (items.find((x) => x.zone) || {}).zone || '';
  const q = await quote(city, [{ id: L.id, zone, qty: 1 }], now);
  if (q.error) return { error: q.error === 'sold_out' ? 'sold_out' : 'up_none' };
  const k = all.get(L.id), line = q.lines[0], credit = r2u(o.amount), diff = r2u(q.amount - credit);
  if (!(diff > 0)) return { error: 'up_none' };
  return { ok: true, order: o, hold: h, offer: { id: k.id, name: k.name, pic: k.pic || '', inc: k.inc, ses: k.ses, b: k.b[0], zone: line.zone, line: line.name, price: q.amount, full: q.full, credit, diff, city, from: o.id, until: new Date(paidMs + UP.days * 86400e3).toISOString() } };
}
// pay.js kind 'upgrade' (ref = the paid order, input.upKey = its key): the difference, at this moment's package price
async function upQuote({ ref, input }) {
  const u = await upOffer(String(ref || ''), input && input.upKey);
  if (u.error) return { error: u.error };
  const f = u.offer, o = u.order;
  return { amount: f.diff, full: f.diff, title: ('Trecere la pachet: ' + f.line).slice(0, 120), city: f.city, name: o.name || '', phone: o.phone || '', src: (u.hold && u.hold.src) || null, cookie: u.hold && u.hold.cookie, app: u.hold && u.hold.app,
    bonusText: ('Ai plătit deja ' + f.credit.toLocaleString('ro-RO') + ' lei').slice(0, 80), upgrade: { from: f.from, pack: f.id, name: f.name, line: f.line, inc: f.inc, price: f.price, full: f.full, credit: f.credit, diff: f.diff } };
}

module.exports = { EPI_ONE, FIXED, CERT, ZH_EYES_MOUTH, BFZ, DEPOSIT_ON, DEPOSIT, BIG, depositOf, BF, bfOn, TIERS_DEFAULT, tiers, NEEDS, catalog, terms, quote, clean, summary, extraWords, extraLine, EXTRA, giftsOf, payQuote, productOf, priceOf, ownPrice, pctOf, OWN, ZONEP, COVERS, zoneUnit, cartFloor, ladderCart, REC_MIN, offered, sold, EPI_IA, EPI_STOCK, epiStock, epiMark, epiRecount, UP, upPackOf, upOffer, upQuote };
// the card and the treatments in one payment work on the server (payQuote above, api/_lib/pay.js shop.paid): the cart may mix them
module.exports.CARD_MIX = true;
