// Once (George 9.12: „fă-mi o secțiune… fiecare titlu pe care mi l-ai pus în document să-l am acolo și cu un plus… filmează
// video… retake… upload… tu le iei direct de acolo”): the shoot on pieces as filming requests in Content → Filmări, one
// shot per line of the filming sheet (centrul360-creative-machine/output/2026-12-09_filmari), each with its code in the
// title and the exact line to say. „Filmează” under each opens the phone's camera (portal-continut-cereri.js). The clips
// are read back by their shot, so nobody names a file. Run by the minute clock (api/leads-tick.js) until done.
const { readJSON, writeJSON } = require('./store');
const KEY = 'data/shoot-0912-once.json';

const TM = 'Timișoara', AR = 'Arad';
// (every title at least 3 letters: content-shoots.create refuses a shorter one; „I5” alone stopped the first list on 9.12)
const v = (what, say, secs) => ({ what, say, secs: secs || 5, orient: 'v' });
const both = (code, line) => [v(code + ' · ' + TM, line.replace('{city}', TM)), v(code + ' · ' + AR, line.replace('{city}', AR))];

const HOOKS = [
  ...both('I1', '{city}, vorbesc direct cu tine.'),
  ...both('I2', 'Bună, sunt [prenumele tău] de la Centrul360 din {city}.'),
  v('I3 · arată cu mâna spre dreapta jos', 'Cum să ai așa rezultat după o singură ședință?'),
  v('I4 · arată cu mâna spre dreapta jos', 'Asta e aceeași clientă. Aici e înainte, aici e după.'),
  v('I5 · bărbia dublă', 'Ai bărbie dublă și nu vrei ace sau operație? Uite.'),
  v('I6 · burtica', 'Ai burtică și nu vrei sală sau diete stricte? Uite.'),
  ...both('I7', 'Dacă ești din {city} și te deranjează bărbia dublă, ascultă asta.'),
  v('I8 · bărbia dublă', 'Am deschis săptămâna asta câteva locuri pentru bărbia dublă, fără ace.'),
  v('I9 · burtica · Timișoara', 'Dacă ești din Timișoara și te deranjează burtica, ascultă asta.'),
  v('I10 · burtica', 'Am deschis săptămâna asta câteva locuri pentru burtică, fără sală și fără diete stricte.'),
  v('I11 · gâtul · Arad', 'Dacă ești din Arad și vrei un gât mai neted, ascultă asta.'),
  ...both('I12', 'Dacă ești din {city} și vrei să arăți odihnită de sărbători, ascultă asta.'),
  ...both('S1 · site', 'Dacă ești din {city}: toate tratamentele noastre sunt acum la jumătate de preț.'),
  v('S2 · site', 'Dacă tot amânai bărbia dublă sau burtica, acum le ai la jumătate de preț.'),
  v('S3 · site', 'Știai că te poți programa singură, de pe telefon, la jumătate de preț?'),
];
const BODY = [
  v('C1 · bărbia dublă', 'Folosim ultrasunete care strâng pielea și reduc grăsimea de sub bărbie. Fără ace și fără operație: stai întinsă 30 de minute și te întorci la treabă în aceeași zi. Se vede de la prima ședință, iar cel mai bine după 4-6 săptămâni.', 15),
  v('C2 · burtica', 'Folosim ultrasunete care reduc stratul de grăsime de pe abdomen și strâng pielea. Fără sală și fără diete stricte: stai întinsă, iar după ședință îți vezi de treabă. Se vede de la prima ședință, iar cel mai bine după 4-6 săptămâni.', 15),
  v('C3 · gâtul', 'Folosim ultrasunete care strâng pielea de pe gât, ca să arate mai neted. Fără ace și fără operație, o singură ședință, și te întorci la ale tale în aceeași zi.', 12),
  v('C4 · fața de sărbători', 'Plătești 299 de lei și primești trei tratamente: unul pentru bărbia dublă, unul pentru ochi mai odihniți și un masaj facial cadou. Fără ace și fără operație.', 12),
  v('O1 · oferta bărbia dublă', 'Acum e 190 de lei în loc de 290, și sunt doar câteva locuri.'),
  v('O2 · oferta burtica', 'Acum e 397 de lei în loc de 620, și sunt doar câteva locuri.'),
  v('O3 · oferta gâtul', 'Acum e 249 de lei în loc de 350, și sunt doar câteva locuri.'),
  v('O4 · oferta fața de sărbători', 'Oferta ține până pe 23 decembrie și sunt doar câteva locuri.'),
  v('O5 · oferta site', 'Pe site, toate sunt acum la jumătate de preț, iar dacă plătești online primești în plus [bonusul].'),
  v('F1 · final formular (degetul în jos)', 'Completează formularul și hai să vedem împreună dacă ți se potrivește, sau sună-ne direct la numărul de pe ecran.', 7),
  v('F2 · final site (degetul în jos)', 'Apasă mai jos, alege-ți ziua și ora pe site și programează-te singură.', 6),
];
const hook3 = { gusa: 'Ai bărbie dublă și nu vrei ace sau operație? Uite.', burtica: 'Ai burtică și nu vrei sală sau diete stricte? Uite.' };
const CASE_BODY = 'Clienta a venit pentru [zona]. A făcut [o ședință]. Aici e înainte, iar aici e după [o lună]. Se vede [ce se vede].';
function tablet(cases, zone) {
  const out = [];
  for (const n of cases) {
    out.push(v('Cazul ' + n + ' · T' + n + '-1', 'Cum să ai așa rezultat după o singură ședință?'));
    out.push(v('Cazul ' + n + ' · T' + n + '-2', 'Asta e aceeași clientă. Aici e înainte, aici e după.'));
    if (hook3[zone]) out.push(v('Cazul ' + n + ' · T' + n + '-3', hook3[zone]));
    out.push(v('Cazul ' + n + ' · T' + n + '-C (cazul)', CASE_BODY, 15));
  }
  return out;
}
const TIP_SPEC = 'Specialista în uniformă, în cabinet, telefonul vertical la nivelul ochilor. Același loc și aceeași haină la toate. 2 secunde de liniște înainte și după.';
const TIP_TAB = 'Telefonul peste umăr pe tabletă, degetul arată „înainte”, apoi „după”. Tableta și telefonul nu se mișcă la un caz. Ce e între paranteze: adevărul despre caz (de la Giovanna).';
// shown newest first: made last to first, so the first one is on top
const SHOOTS = [
  { idea: 'Locul 1 · Specialista · începuturile', tip: TIP_SPEC, shots: HOOKS },
  { idea: 'Locul 1 · Specialista · ce face, oferta, finalul', tip: TIP_SPEC, shots: BODY },
  { idea: 'Locul 2 · Tableta · bărbia dublă', tip: TIP_TAB, shots: tablet(['02', '03', '15', '16', '18', '27', '29', '33', '36', '42'], 'gusa') },
  { idea: 'Locul 2 · Tableta · burtica', tip: TIP_TAB, shots: tablet(['01', '09', '12', '19', '21', '26', '38', '39'], 'burtica') },
  { idea: 'Locul 2 · Tableta · abdomen și șolduri', tip: TIP_TAB, shots: tablet(['04', '05', '10', '14', '20'], 'burtica') },
  { idea: 'Locul 2 · Tableta · gât, ochi, față', tip: TIP_TAB, shots: tablet(['24', '22', '23', '28', '06', '07'], '') },
];

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  const S = require('./content-shoots');
  const made = Object.assign({}, st.made || {});
  for (const x of SHOOTS.slice().reverse()) {
    if (made[x.idea]) continue;
    const sh = await S.create(x, 'Claude');
    made[x.idea] = sh.id;
    await writeJSON(KEY, { made });
  }
  await writeJSON(KEY, { done: true, at: new Date().toISOString(), made });
  return { done: true, made };
}

module.exports = { run, KEY, SHOOTS };
