// Once (George 9.12: „la fiecare video să am concret scriptul… să țin tableta cu cazul X deschis… regie, replică, plus…
// scurt și la obiect”): the six filming lists of api/_lib/shoot-0912-once.js written again shot by shot: the title is the
// direction (what to do, in a few words) and the line is what to say, filled in with the truth of each case (its zone and
// its sessions, as the site shows them); every tablet shot carries its case's picture (tap: big), so the tablet shows the
// right case. A shot already filmed keeps its id and its clips. Run by the minute clock (api/leads-tick.js) until done.
const { readJSON, writeJSON } = require('./store');
const KEY = 'data/shoot-0912-text-once.json';
const SHOOT_KEY = 'data/content/shoots.json';
const TM = 'Timișoara', AR = 'Arad';
const SITE = 'https://www.centrul360.com/brand_asset/catalog/';

const s = (code, regie, say, secs) => ({ code, what: code + ' · ' + regie, say, secs: secs || 5, orient: 'v' });
const both = (code, regie, line) => [s(code + '-TM', regie, line.split('{city}').join(TM)), s(code + '-AR', regie, line.split('{city}').join(AR))];

// the background, said where it matters (George 9.12: „dacă vrei ceva neapărat în fundal, să-mi spui”): the openings at the
// reception (the clinic's name behind), the result openings and what the treatment does next to the real HIFU machine,
// the treatment openings with the bed of the room, prices and endings at the reception again
const REC = 'Fundal: recepția, cu numele clinicii în spate. ', APA = 'Fundal: cabinetul, cu aparatul HIFU lângă tine. ', PAT = 'Fundal: cabinetul, cu patul de tratament. ';
const EYE = PAT + 'Privești în cameră, zâmbești, spui rar și clar.';
const HOOKS = [
  ...both('I1', REC + 'Privești direct în cameră și zâmbești. Spui calm, ca unei prietene.', '{city}, vorbesc direct cu tine.'),
  ...both('I2', REC + 'Privești în cameră și zâmbești. Spui prenumele tău.', 'Bună, sunt [prenumele tău] de la Centrul360 din {city}.'),
  s('I3', APA + 'Privești în cameră. La sfârșit arăți cu mâna deschisă spre dreapta jos (acolo pun poza).', 'Cum să ai așa rezultat după o singură ședință?'),
  s('I4', APA + 'La „aici e înainte” arăți cu mâna spre dreapta jos, la „aici e după” puțin mai la dreapta.', 'Asta e aceeași clientă. Aici e înainte, aici e după.'),
  s('I5', APA + 'Privești în cameră. La „Uite” arăți cu mâna spre dreapta jos.', 'Ai bărbie dublă și nu vrei ace sau operație? Uite.'),
  s('I6', APA + 'Privești în cameră. La „Uite” arăți cu mâna spre dreapta jos.', 'Ai burtică și nu vrei sală sau diete stricte? Uite.'),
  ...both('I7', EYE, 'Dacă ești din {city} și te deranjează bărbia dublă, ascultă asta.'),
  s('I8', EYE, 'Am deschis săptămâna asta câteva locuri pentru bărbia dublă, fără ace.'),
  s('I9', EYE, 'Dacă ești din Timișoara și te deranjează burtica, ascultă asta.'),
  s('I10', EYE, 'Am deschis săptămâna asta câteva locuri pentru burtică, fără sală și fără diete stricte.'),
  s('I11', EYE, 'Dacă ești din Arad și vrei un gât mai neted, ascultă asta.'),
  ...both('I12', EYE, 'Dacă ești din {city} și vrei să arăți odihnită de sărbători, ascultă asta.'),
  ...both('S1', REC + 'Privești în cameră și zâmbești. Apăsat pe „jumătate de preț”.', 'Dacă ești din {city}: toate tratamentele noastre sunt acum la jumătate de preț.'),
  s('S2', REC + 'Privești în cameră. Apăsat pe „jumătate de preț”.', 'Dacă tot amânai bărbia dublă sau burtica, acum le ai la jumătate de preț.'),
  s('S3', REC + 'Privești în cameră, ca și cum ai spune un secret.', 'Știai că te poți programa singură, de pe telefon, la jumătate de preț?'),
];
const BODY = [
  s('C1', APA + 'Privești în cameră. Explici liniștit; poți arăta bărbia pe tine.', 'Folosim ultrasunete care strâng pielea și reduc grăsimea de sub bărbie. Fără ace și fără operație: stai întinsă 30 de minute și te întorci la treabă în aceeași zi. Se vede de la prima ședință, iar cel mai bine după 4-6 săptămâni.', 15),
  s('C2', APA + 'Privești în cameră. Explici liniștit; poți arăta burtica pe tine.', 'Folosim ultrasunete care reduc stratul de grăsime de pe abdomen și strâng pielea. Fără sală și fără diete stricte: stai întinsă, iar după ședință îți vezi de treabă. Se vede de la prima ședință, iar cel mai bine după 4-6 săptămâni.', 15),
  s('C3', APA + 'Privești în cameră. Explici liniștit; poți arăta gâtul pe tine.', 'Folosim ultrasunete care strâng pielea de pe gât, ca să arate mai neted. Fără ace și fără operație, o singură ședință, și te întorci la ale tale în aceeași zi.', 12),
  s('C4', PAT + 'Privești în cameră. Numeri pe degete cele trei tratamente.', 'Plătești 299 de lei și primești trei tratamente: unul pentru bărbia dublă, unul pentru ochi mai odihniți și un masaj facial cadou. Fără ace și fără operație.', 12),
  s('O1', REC + 'Privești în cameră, spui prețul rar.', 'Acum e 190 de lei în loc de 290, și sunt doar câteva locuri.'),
  s('O2', REC + 'Privești în cameră, spui prețul rar.', 'Acum e 397 de lei în loc de 620, și sunt doar câteva locuri.'),
  s('O3', REC + 'Privești în cameră, spui prețul rar.', 'Acum e 249 de lei în loc de 350, și sunt doar câteva locuri.'),
  s('O4', REC + 'Privești în cameră.', 'Oferta ține până pe 23 decembrie și sunt doar câteva locuri.'),
  s('O5', REC + 'Privești în cameră. Bonusul îl spune George înainte.', 'Pe site, toate sunt acum la jumătate de preț, iar dacă plătești online primești în plus [bonusul].'),
  s('F1', REC + 'Privești în cameră; la sfârșit arăți cu degetul în jos, spre buton.', 'Completează formularul și hai să vedem împreună dacă ți se potrivește, sau sună-ne direct la numărul de pe ecran.', 7),
  s('F2', REC + 'Privești în cameră; la sfârșit arăți cu degetul în jos, spre buton.', 'Apasă mai jos, alege-ți ziua și ora pe site și programează-te singură.', 6),
];

// the cases: picture, what it was for, sessions (as the site shows them; 0: not written anywhere, so not said)
const CASES = {
  '02': ['cazul-02-hifu-gusa-800.webp', 'gusa', 1], '03': ['cazul-03-hifu-gusa-tm.webp', 'gusa', 1], '15': ['cazul-15-hifu-gusa-tm-3.webp', 'gusa', 0],
  '16': ['cazul-16-hifu-gusa-tm-4-800.webp', 'contur', 1], '18': ['cazul-18-hifu-gusa-tm-5-800.webp', 'gusa', 1, 'o lună'], '27': ['cazul-27-hifu-gusa-tm-6-800.webp', 'gusa', 1],
  '29': ['cazul-29-hifu-gusa-contur-tm-800.webp', 'contur', 1], '33': ['cazul-33-hifu-gusa-tm-7-800.webp', 'gusa', 2], '36': ['cazul-36-hifu-gusa-contur-arad-800.webp', 'contur', 1],
  '42': ['cazul-42-hifu-gusa-contur-tm.webp', 'contur', 1],
  '01': ['cazul-01-hifu-abdomen-total.webp', 'burtica', 0], '09': ['cazul-09-hifu-laxitate-abdomen-tm.webp', 'laxitate', 0], '12': ['cazul-12-hifu-abdomen-inferior-arad.webp', 'jos', 0],
  '19': ['cazul-19-hifu-abdomen-arad.webp', 'burtica', 0], '21': ['cazul-21-hifu-abdomen-arad-2.webp', 'burtica', 0], '26': ['cazul-26-hifu-abdomen-inferior-tm.webp', 'jos', 0],
  '38': ['cazul-38-hifu-abdomen-arad-3.webp', 'burtica', 0], '39': ['cazul-39-hifu-abdomen-tm-800.webp', 'burtica', 1],
  '04': ['cazul-04-liposonix-abdomen.webp', 'lipo', 0], '05': ['cazul-05-liposonix-solduri-800.webp', 'solduri', 1], '10': ['cazul-10-liposonix-abdomen-profil.webp', 'lipo', 0],
  '14': ['cazul-14-liposonix-abdomen-total-arad.webp', 'lipo', 0], '20': ['cazul-20-liposonix-abdomen-tm-2.webp', 'lipo', 0],
  '24': ['cazul-24-hifu-gat-arad-800.webp', 'gat', 1], '22': ['cazul-22-hifu-periocular-arad.webp', 'ochi', 0], '23': ['cazul-23-hifu-periocular-tm-800.webp', 'ochi', 1],
  '28': ['cazul-28-hifu-periocular-tm-2.webp', 'ochi', 0], '06': ['cazul-06-hifu-full-face-tm.webp', 'fata', 0], '07': ['cazul-07-hifu-full-face-arad.webp', 'fata', 0],
};
const Z = {
  gusa: { for: 'bărbia dublă', no: 'fără ace și fără operație', see: 'bărbia mai definită și pielea mai strânsă', q: 'Ai bărbie dublă și nu vrei ace sau operație? Uite.' },
  contur: { for: 'bărbia dublă și conturul feței', no: 'fără ace și fără operație', see: 'bărbia mai definită și conturul mai clar', q: 'Ai bărbie dublă și nu vrei ace sau operație? Uite.' },
  burtica: { for: 'burtică', no: 'fără sală și fără diete stricte', see: 'burtica mai plată și pielea mai strânsă', q: 'Ai burtică și nu vrei sală sau diete stricte? Uite.' },
  laxitate: { for: 'pielea lăsată de pe abdomen', no: 'fără sală și fără operație', see: 'pielea mai strânsă', q: 'Ai pielea de pe burtă lăsată și nu vrei operație? Uite.' },
  jos: { for: 'burtica de jos', no: 'fără sală și fără diete stricte', see: 'burtica mai plată', q: 'Ai burtică și nu vrei sală sau diete stricte? Uite.' },
  lipo: { for: 'grăsimea de pe abdomen', no: 'fără sală și fără diete stricte', see: 'abdomenul mai plat', q: 'Ai grăsime pe abdomen și nu vrei sală sau diete stricte? Uite.' },
  solduri: { for: 'grăsimea de pe șolduri', no: 'fără sală și fără diete stricte', see: 'talia mai subțire', q: 'Ai grăsime pe șolduri și nu vrei sală sau diete stricte? Uite.' },
  gat: { for: 'gât', no: 'fără ace și fără operație', see: 'gâtul mai neted', q: 'Ai pielea de pe gât lăsată și nu vrei ace sau operație? Uite.' },
  ochi: { for: 'zona ochilor', no: 'fără ace', see: 'ochii mai odihniți', q: 'Ai ochii obosiți și nu vrei ace? Uite.' },
  fata: { for: 'toată fața', no: 'fără ace și fără operație', see: 'fața mai fermă', q: 'Vrei o față mai fermă, fără ace și fără operație? Uite.' },
};
function tablet(list) {
  const out = [];
  for (const n of list) {
    const [pic, zone, ses, after] = CASES[n], z = Z[zone];
    const sesTxt = ses === 1 ? 'a făcut o singură ședință' : ses === 2 ? 'a făcut două ședințe' : 'a făcut tratamentul la noi';
    const hook1 = ses === 1 ? 'Cum să ai așa rezultat după o singură ședință?' : ses === 2 ? 'Cum să ai așa rezultat după doar două ședințe?' : 'Uite ce rezultat a avut clienta asta.';
    const t = (k, regie, say, secs) => Object.assign(s('T' + n + '-' + k, regie, say, secs), { pic });
    out.push(t('1', 'Pe tabletă cazul ' + n + ' (poza de aici, apasă pe ea). Telefonul peste umăr, tableta umple cadrul. Degetul pe „înainte”.', hook1));
    out.push(t('2', 'Același cadru. La „aici e înainte” degetul pe poza din stânga, la „aici e după” pe cea din dreapta.', 'Asta e aceeași clientă. Aici e înainte, aici e după.'));
    out.push(t('3', 'Același cadru. La „Uite” degetul pe poza „după”.', z.q));
    out.push(t('C', 'Același cadru. Degetul pe „înainte”, apoi pe „după”, apoi arăți zona.', 'Clienta a venit pentru ' + z.for + ' și ' + sesTxt + ', ' + z.no + '. Aici e înainte, iar aici e după' + (after ? ' ' + after : '') + '. Se vede ' + z.see + '.', 15));
  }
  return out;
}
const PLAN = {
  'Locul 1 · Specialista · începuturile': HOOKS,
  'Locul 1 · Specialista · ce face, oferta, finalul': BODY,
  'Locul 2 · Tableta · bărbia dublă': tablet(['02', '03', '15', '16', '18', '27', '29', '33', '36', '42']),
  'Locul 2 · Tableta · burtica': tablet(['01', '09', '12', '19', '21', '26', '38', '39']),
  'Locul 2 · Tableta · abdomen și șolduri': tablet(['04', '05', '10', '14', '20']),
  'Locul 2 · Tableta · gât, ochi, față': tablet(['24', '22', '23', '28', '06', '07']),
};
const TIPS = {
  'Locul 1': 'Specialista în uniformă, în cabinet. Telefonul vertical la nivelul ochilor, cadru de la piept în sus. Același loc și aceeași haină la toate.',
  'Locul 2': 'Telefonul vertical, peste umăr, pe tabletă. Tableta pe luminozitate maximă. La un caz, tableta și telefonul nu se mișcă.',
};
// the code of a shot as the first list wrote it („I1 · Timișoara”, „Cazul 18 · T18-1”, „T18-C (cazul)”) or as this one does
function codeOf(what) {
  const w = String(what || '');
  const t = /\bT(\d{2})-(\d|C)\b/.exec(w); if (t) return 'T' + t[1] + '-' + t[2];
  const m = /^([ICOFS]\d{1,2})(-(?:TM|AR))?\b/.exec(w); if (!m) return '';
  if (m[2]) return m[1] + m[2];
  return m[1] + (/Arad/.test(w) && /^(I1|I2|I7|I12|S1)$/.test(m[1]) ? '-AR' : /Timișoara/.test(w) && /^(I1|I2|I7|I12|S1)$/.test(m[1]) ? '-TM' : '');
}

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  const made = ((await readJSON('data/shoot-0912-once.json', {})) || {}).made || {};
  if (Object.keys(made).length < 6) return { skipped: true, why: 'the lists are not all made yet' };
  const C = require('./content'), S = require('./content-shoots');
  const refs = [];
  await C.updateKey(SHOOT_KEY, (l) => {
    for (const [idea, id] of Object.entries(made)) {
      const sh = l.find((x) => x.id === id); if (!sh || !PLAN[idea]) continue;
      sh.tip = TIPS[idea.slice(0, 7)] || sh.tip;
      const old = new Map((sh.shots || []).map((y) => [codeOf(y.what), y]));
      let max = (sh.shots || []).reduce((a, y) => Math.max(a, Number(String(y.id).slice(1)) || 0), 0);
      sh.shots = PLAN[idea].map((d) => {
        const o = old.get(d.code);
        const shot = { id: o ? o.id : 's' + (++max), what: d.what.slice(0, 300), secs: d.secs, orient: 'v', say: d.say.slice(0, 300), ref: o ? o.ref : null, files: o ? o.files || [] : [], links: o ? o.links || [] : [] };
        if (d.pic) refs.push({ id, shot: shot.id, pic: d.pic });
        return shot;
      });
    }
  });
  // the case's picture on each tablet shot (the tablet shows it big)
  const cache = new Map();
  let n = st.refs || 0;
  for (const r of refs.slice(n)) {
    try {
      let buf = cache.get(r.pic);
      if (!buf) { const res = await fetch(SITE + r.pic); if (!res.ok) throw new Error('HTTP ' + res.status); buf = Buffer.from(await res.arrayBuffer()); cache.set(r.pic, buf); }
      await S.setRef(r.id, r.shot, 'image/webp', buf);
    } catch (e) { console.error('shoot text ref', r.pic, e.message); }
    n++;
    if (n % 20 === 0) await writeJSON(KEY, { refs: n });
  }
  await writeJSON(KEY, { done: true, at: new Date().toISOString(), refs: n });
  return { done: true, refs: n };
}

module.exports = { run, KEY, PLAN, codeOf };
