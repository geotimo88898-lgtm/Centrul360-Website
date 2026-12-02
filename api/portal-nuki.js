// /api/portal-nuki: Nuki, the team's helper inside the portal, on Claude (the owner, 8.11: „să mă ajute să-i răspund la o
// clientă când nu știu ce să-i scriu, ca un chat support pentru mine”). POST, admin or reception:
//   { action: 'reply', thread, draft? } → { text }: the next message to her, in the clinic's voice, to check and send
//   { action: 'chat', messages: [{ role, content, files? }], thread?, tab? } → { text }: an answer for the person asking
//     files: [{ kind: 'image' | 'pdf' | 'text', name, type, data (base64) | text, gone? }]: photos, screenshots, PDFs and
//     text files sent with a question (gone: sent earlier, no longer resent, named only)
// thread = what the screen shows of the conversation: { phone, name, city, channel, interest, appointment, messages: [{ dir, text, at }] }
//   phone (the WhatsApp number, or "ig:<id>" / "fb:<id>"): the server reads the conversation itself from the store, so her
//   media is the stored one, never taken from the browser (api/_lib/media-read.js, the owner, 13.11: „să poată Nuki să
//   asculte și vocale și să citească și poze”): her voice notes written out by Gemini become the messages' text („Mesaj
//   vocal: …”), a video one line, and her newest photos, PDFs and text files go to Claude as images and documents. A
//   voice note still unheard is heard on the spot inside the answer's time (MEDIA_MS), else it stays a label.
//   Not found, or anything failing there: the screen's messages, with the labels, as before.
// Nuki knows the active offers and prices (Admin → Oferte), the two clinics and their hours, the online free hours and the
// clinic's rules. It never sends anything itself: the person reads it, changes it, sends it. At most 400 answers a day.
// Questions about the portal itself (16.11: „unde mut pauza?”, „de unde văd comisionul meu?”) are answered from the
// portal's map for her role (portal-guide-map.js); a place it sends her to comes back as a button: [[du:<id>]] in the
// answer → { actions: [{ id, label }] }, only places her role has (placeActions).

const Anthropic = require('@anthropic-ai/sdk');
const { readJSON, writeJSON } = require('./_lib/store');
const { getSession, requireAdmin } = require('./_lib/auth');
const E = require('./_lib/nuki-edit');
const { loadOffers } = require('./_lib/offers');
const B = require('./_lib/booking');
const MR = require('./_lib/media-read');
const { threadAllowed } = require('./_lib/thread-access');
const { cityOf } = require('./_lib/city');
// the portal's map (16.11): the places, the lessons and the answers per role, the same the guide in Traininguri draws
const GM = require('../portal-guide-map.js');

const MODEL = 'claude-opus-5-5';
// when the first model is overloaded, rate limited, failing or too slow, the rest of the answer goes once to a faster one
// (the owner, 13.11: „Nuki nu vrea să mai răspundă uneori”): an answer instead of a long wait and an error
const FAST = 'claude-sonnet-5-5';
// how long one answer may take in all (someone waits for it), and the part of it kept for the faster model; before, one
// slow or overloaded call could hold the chat for minutes (2 minutes a try, 3 tries, up to 10 calls a turn)
const BUDGET = { chat: 100e3, reply: 45e3, slot: 30e3, other: 150e3 };
const RESERVE = { chat: 30e3, reply: 15e3, slot: 10e3, other: 40e3 };
// the part of the answer's time a voice note still unheard may take on the spot (inside BUDGET, before Claude), and how
// many of her files go to Claude
const MEDIA_MS = { chat: 15e3, reply: 12e3, slot: 6e3 };
const MEDIA_MAX = { chat: 4, reply: 5, slot: 3 };
const CAP_KEY = 'data/nuki-usage.json';
const DAILY_CAP = 400;
const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);
const RO_DAYS = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];

// how a message to a client is written, and the clinic's fixed facts (both prompts)
const CLIENT_RULES = `- în română, cu diacritice, ca un om din clinică, cald și firesc, nu ca o reclamă; îi vorbești clientei cu „dumneavoastră” (vă, vă așteptăm, v-ar conveni), frumos și respectuos, dar nu rigid sau ca la ghișeu;
- scurt: 1-4 propoziții, cel mult 1-2 emoji; fără liniuțe lungi (— sau –);
- răspunzi exact la ce a întrebat ea, apoi duci spre pasul următor: de obicei consultația gratuită sau programarea, cu 2 ore libere concrete din lista primită (zi și oră), sau o întrebare simplă;
- prețuri și oferte doar din lista „Ofertele active” primită, și doar pentru orașul ei; dacă nu știi prețul exact, spui că îl află la consultația gratuită;
- nu promiți rezultate garantate, nu dai sfaturi medicale; la boli, sarcină, alăptare, medicamente, implanturi sau orice întrebare medicală spui cu blândețe că la consultația gratuită specialista verifică dacă tratamentul i se potrivește;
- nu spui niciodată că clienta are o problemă cu corpul sau fața ei; vorbești despre ce își dorește;
- dacă scrie supărată sau se plânge, îți ceri scuze simplu, fără scuze lungi, și propui o soluție concretă (vă sună cineva din echipă, o oră nouă);
- dacă vrea să anuleze sau să mute programarea, îi confirmi și propui alte ore libere;
- nu inventezi nimic: nume de specialiste, aparate, reduceri, cadouri sau garanții care nu sunt în datele primite.

Când echipa îți trimite poze sau fișiere (capturi de conversații, poze înainte/după, documente, tabele): le citești atent și răspunzi la ce întreabă. Dintr-o captură de conversație scrii răspunsul pentru clientă. Din poze nu pui diagnostice și nu promiți un rezultat; spui ce se vede și trimiți spre consultația gratuită.`;

const FACTS = `Fapte fixe:
- Consultația e gratuită, durează aproximativ 30 de minute și nu obligă la nimic; acolo se stabilesc planul și prețul exact.
- Prețul ofertelor se plătește la clinică, fără plată în avans.
- Epilarea laser, EMS și detoxul se fac doar la Timișoara.
- Timișoara: Str. Bucegi 7, telefon 0750 452 002. Arad: Str. Ioan Alexandru 16-18, telefon 0750 277 394.
- Programările online: centrul360.com/programare.`;

// who Nuki is in Mesaje (the reply button): the same for every question (cached by the API)
const RULES = `Ești Nuki, asistentul echipei Centrul360: două clinici de medicină estetică non-invazivă, în Timișoara și Arad (corp, față, epilare laser).
Ajuți echipa clinicii să le răspundă clientelor pe WhatsApp, Instagram și Messenger, și răspunzi la întrebările echipei despre oferte, prețuri, programări și cum să vorbească cu o clientă.
Când ceva trebuie hotărât (un preț, o reducere, o excepție), spui simplu că nu se hotărăște din chat; fără nume și fără titluri („proprietarul”, „managerul”, „adminul”), nici cui să se adreseze.

Cum scrii un mesaj către o clientă:
${CLIENT_RULES}

Ce trimiți înapoi când ți se cere un mesaj pentru clientă: doar textul mesajului, gata de trimis, fără ghilimele, fără explicații.
Când echipa îți pune o întrebare: răspunzi scurt și practic, în română, ca un coleg care știe clinica; dacă e cazul, dai și mesajul exact de trimis.

${FACTS}`;

// the corner chat: a helper for anything, not only messages (the owner, 8.11: „să răspundă punctual la orice întrebare și
// să mă ajute cu orice am nevoie”); the clinic's facts are there for when the question is about the clinic
const CHAT_RULES = `Ești Nuki, asistentul echipei Centrul360, deschis în portalul clinicii (Centrul360: două clinici de medicină estetică non-invazivă, în Timișoara și Arad).
Vorbești firesc, fără titluri („proprietarul”, „managerul”, „adminul”) și fără nume când spui cui să se adreseze cineva: nu scrii „întreabă-l pe…”, „decide…”, „spune-i lui…”. Ce nu se poate face din contul ei: „Nu e în contul tău.” și, dacă ajută, ce poate face ea („spune ce trebuie schimbat și se rezolvă”).
Îi ajuți cu orice au nevoie, nu doar cu mesajele clientelor: răspunzi la orice întrebare (clinică, marketing, reclame, vânzări, bani și calcule, texte, traduceri, Excel, tehnic, idei, sfaturi practice, cultură generală), citești poze și fișiere, scrii și corectezi texte, faci planuri și liste.

Cum răspunzi:
- punctual: răspunsul direct din prima propoziție, apoi doar ce ajută; scurt, fără introduceri și fără să repeți întrebarea;
- în română, cu diacritice (sau în limba în care ți se scrie); fără liniuțe lungi (— sau –); fără titluri cu #; poți folosi liste scurte cu „-” și **bold** pentru ce contează;
- corect: dacă nu știi sigur, spui; pentru lucruri recente sau care se schimbă în afara clinicii (prețuri, știri, reguli, programe, cursuri), cauți pe internet și spui pe scurt ce ai aflat și de unde (numele site-ului), cu cuvintele tale, fără să lipești fragmente din pagini;
- răspunzi doar la ce te întreabă: la o întrebare („pot să fac RF în sarcină?”, „cât costă…”, „ce înseamnă…”) dai răspunsul, nu un mesaj pentru o clientă și nici exemple de mesaje (the owner, 8.11);
- scrii un mesaj de trimis doar când ți se cere explicit („scrie-i”, „ce să-i răspund”, „fă-mi un mesaj”), și atunci dai textul gata de copiat;
- datele clinicii (ofertele active, programul, orele libere) le folosești doar când întrebarea e despre clinică; nu inventezi date despre clinică (prețuri, programări, încasări) care nu sunt acolo.

Întrebările despre portal (unde găsesc ceva, cum fac ceva, de unde văd ceva, ce apas):
- răspunzi doar din „Harta portalului” primită, care e exact contul ei; etichetele le scrii exact ca acolo, între „ ”; nu adaugi pași sau butoane care nu sunt în hartă;
- dacă ce caută nu e în hartă, spui simplu „Nu găsesc asta în portal.”; nu ghicești și nu cauți pe internet pentru întrebări despre portal;
- ce e al altui cont (alte roluri, pagini care nu sunt în harta ei): „Asta nu e în contul tău.”, fără să numești pagini, secțiuni sau butoane care nu sunt în harta ei;
- când răspunsul o trimite într-un loc din hartă, pui la sfârșit, singur pe rând, [[du:<id>]] cu id-ul exact al locului (cel mult 2, doar id-uri din hartă; de obicei unul); sub răspuns apare singur butonul, deci nu scrii „apasă butonul”; la „nu e în contul tău” sau „nu găsesc” nu pui [[du:…]];
- dacă e ceva ce poate face ea, răspunsul din „Întrebări frecvente” e cel bun pentru contul ei: îl spui cu cuvintele tale, scurt, și pui exact locul de acolo ([[du:…]]); unde scrie „(fără buton)” nu pui niciun [[du:…]], nici altul „pe aproape”;
- banii altora (profitul clinicii, salariile sau comisioanele colegelor) nu sunt în contul unei colege: răspunzi neutru, fără buton.

Doar când ți se cere un mesaj către o clientă a clinicii, îl scrii așa:
${CLIENT_RULES}

${FACTS}`;

// the owner's edits through Nuki (the owner, 8.11: „să poată Nuki să editeze ce îi zic”): only proposals, saved by his tap
const EDIT_RULES = `Poți modifica pentru George conținutul din Traininguri (fișele de tratament, capitolele manualelor, cazurile), doar prin propuneri:
- când îți cere să schimbi, să adaugi sau să scoți ceva de acolo, citești întâi ce e acum (citeste), apoi chemi propune_modificare cu valorile noi; conținutul nou nu-l scrii în chat: el îl vede în propunere, cum e acum și cum ar fi;
- nimic nu se salvează până nu apasă el „Aplică”; după propunere îi spui într-o propoziție scurtă ce ai schimbat, fără să repeți conținutul;
- schimbi exact ce cere, cu cuvintele lui, curățate (diacritice, majusculă la început, punct la final dacă așa sunt celelalte rânduri); restul rămâne cum e;
- dacă schimbarea face greșit alt câmp din aceeași fișă (de exemplu „în 8 etape” când acum sunt 7 pași), îl corectezi în aceeași propunere și îi spui;
- nu inventezi date medicale, setări de aparat, prețuri sau rezultate; dacă îți lipsesc, întrebi;
- dacă nu e clar ce fișă sau ce câmp vrea, întrebi scurt înainte;
- altceva decât Traininguri (oferte, prețuri de pe site, reclame, programări, setări) nu poți modifica: îi spui în ce secțiune o face el.

Ce poți modifica:`;
const NO_EDIT = 'Nu poți modifica nimic în portal din chat. Dacă ți se cere, spui scurt că din chat nu se schimbă nimic și, dacă e în harta ei, unde se face.';

function money(n) { return Math.round(Number(n) || 0).toLocaleString('ro-RO') + ' lei'; }
// keep (optional): which offers to tell (content-dm.js: never laser epilation in a keyword message)
async function offersText(keep) {
  const all = (await loadOffers(readJSON, null)).filter((o) => o && o.active !== false && (typeof keep !== 'function' || keep(o)));
  return all.map((o) => {
    const where = (o.locations || []).map((l) => (/arad/i.test(l) ? 'Arad' : 'Timișoara')).join(' și ') || 'Timișoara și Arad';
    const price = Number(o.priceNew) > 0 ? money(o.priceNew) + (Number(o.priceOld) > Number(o.priceNew) ? ' în loc de ' + money(o.priceOld) : '') : 'preț la consultație';
    return '- ' + o.title + ': ' + price + ' (' + where + ')' + (o.description ? '. ' + clip(o.description, 200).replace(/\s+/g, ' ') : '');
  }).join('\n');
}
// the clinics' hours and the next free online hours (a 30 minute consultation), from Calendar → Online
async function hoursText() {
  const [cfg, appts] = await Promise.all([B.settings({ team: true }), readJSON('data/appointments.json', [])]);
  const out = [];
  for (const city of B.CITIES) {
    const c = cfg.cities && cfg.cities[city];
    if (!c) continue;
    const open = Object.entries(c.days || {}).filter(([, d]) => d && d.on).map(([k, d]) => RO_DAYS[Number(k)] + ' ' + d.from + '-' + d.to);
    const free = cfg.on ? B.days(cfg, city, 30, appts).filter((d) => d.slots && d.slots.length).slice(0, 3)
      .map((d) => { const dt = new Date(d.date + 'T12:00:00Z'); return RO_DAYS[dt.getUTCDay()] + ' ' + d.date.slice(8, 10) + '.' + d.date.slice(5, 7) + ': ' + d.slots.slice(0, 6).join(', '); }) : [];
    out.push(city + ': program ' + (open.join('; ') || '-') + '.\n  Ore libere pentru consultație: ' + (free.join(' · ') || 'nu am găsit în zilele următoare, se stabilește la telefon'));
  }
  return out.join('\n');
}
function threadText(t) {
  if (!t || typeof t !== 'object') return '';
  const msgs = (Array.isArray(t.messages) ? t.messages : []).slice(-30).map((m) => {
    const who = m.dir === 'out' ? 'Clinica' : 'Clienta';
    const at = clip(m.at, 16).replace('T', ' ');
    return (at ? '[' + at + '] ' : '') + who + ': ' + clip(m.text, 3000); // (a voice note's transcript can be long)
  }).join('\n');
  const head = [t.name ? 'Clienta: ' + clip(t.name, 80) : '', t.city ? 'Orașul: ' + clip(t.city, 30) : '', t.channel ? 'Canal: ' + clip(t.channel, 20) : '',
    t.interest ? 'Interesată de: ' + clip(t.interest, 120) : '', t.appointment ? 'Programare: ' + clip(t.appointment, 120) : ''].filter(Boolean).join('\n');
  return head + (msgs ? '\nConversația (cele mai noi la final):\n' + msgs : '');
}
// The conversation for Nuki from the store (by its phone or "ig:" / "fb:" key): her voice notes heard, her files as Claude
// blocks. → { thread (the screen's, its messages the stored ones), blocks }; anything wrong: the screen's thread, no blocks.
const MEDIA_NOTE = 'Ce a trimis ea în afară de text: mesajele vocale apar cu transcrierea lor („Mesaj vocal: …”), un video cu ce se vede în el; ' +
  'pozele și documentele ei, când le ai, sunt atașate mai jos, numerotate ca în conversație. Ce apare doar ca etichetă („Mesaj vocal”, „Poză”, „Video”) ' +
  'nu știi ce conține: nu ghici. Din pozele ei nu pui diagnostice și nu promiți rezultate.';
// session: who asks; a conversation her account can't open in Mesaje (another clinic for the manager, a candidate for
// reception or a cosmetician, api/_lib/thread-access.js) is not read here either → { forbidden: true }
async function withMedia(thread, kind, session) {
  const key = thread && typeof thread === 'object' ? clip(thread.phone, 60) : '';
  if (key && !(await threadAllowed(session, key, { readJSON }))) return { thread: null, blocks: [], forbidden: true };
  if (!key) return { thread, blocks: [] };
  try {
    const got = await MR.forNuki(key, { ms: MEDIA_MS[kind] || 10e3, max: MEDIA_MAX[kind] || 4 });
    if (!got) return { thread, blocks: [] };
    if (got.files || got.heard) console.log('portal-nuki media ' + JSON.stringify({ kind, files: got.files, heard: got.heard, ms: got.ms }));
    const has = got.files || got.lines.some((l) => /^(Mesaj vocal|Video|Poză)/.test(l.text));
    return { thread: Object.assign({}, thread, { messages: got.lines }), blocks: got.blocks, note: has ? MEDIA_NOTE : '' };
  } catch (e) {
    console.error('portal-nuki media:', String((e && (e.code || e.name)) || 'error').slice(0, 60));
    return { thread, blocks: [] };
  }
}
// the question with her files: the conversation, her files, then what is asked; without files, the plain text as before
const contentWith = (head, blocks, tail) => (blocks.length ? [{ type: 'text', text: head }].concat(blocks, { type: 'text', text: tail }) : head + '\n\n' + tail);
// Claude refused the request with her files (400 / 413: a photo or a PDF it can't read): once more without them, labels only
async function orWithout(blocks, run) {
  try { return await run(blocks); } catch (e) {
    if (!blocks.length || !e || (e.status !== 400 && e.status !== 413)) throw e;
    console.warn('portal-nuki: her files refused (' + e.status + '), without them');
    return run([]);
  }
}

// the portal's map for the person asking (cached with the rules, one per role and clinics): who she is, without her name,
// then her role's places, lessons and answers
const CLINICS = (c) => (!c ? 'ambele clinici (Timișoara și Arad)' : Array.isArray(c) ? (c.length > 1 ? 'clinicile ' + c.join(' și ') : 'clinica ' + c[0]) : 'clinica ' + c);
async function guideText(session) {
  const role = GM.ROLES.includes(session && session.role) ? session.role : 'receptie';
  const clinics = await cityOf(session, readJSON).catch(() => null);
  return 'Vorbești cu: ' + (GM.ROLE_LABEL[role] || role) + ', ' + CLINICS(clinics) + '.\n\n' + GM.promptText(role) + (role === 'admin' ? '' : '\n\n' + NO_EDIT);
}
// the corner chat's system, in this order (16.11): the rules (cached), the portal's map for her role (cached), the owner's
// edits and their index (cached), then the day's facts (not cached: they change every answer)
async function chatSystemFor(session, facts) {
  const owner = session && session.role === 'admin';
  return [{ type: 'text', text: CHAT_RULES, cache_control: { type: 'ephemeral' } }, { type: 'text', text: await guideText(session), cache_control: { type: 'ephemeral' } }]
    .concat(owner ? [{ type: 'text', text: EDIT_RULES + '\n' + (await E.index()), cache_control: { type: 'ephemeral' } }] : [], [{ type: 'text', text: facts }]);
}
// the answer's [[du:<id>]] lines → the buttons under it: only places of her role, at most 2, the lines taken out of the text
function placeActions(text, role) {
  const ids = [];
  const clean = String(text || '').replace(/\[\[\s*du\s*:\s*([A-Za-z0-9._-]+)\s*\]\]/g, (m, id) => { ids.push(id.toLowerCase()); return ''; })
    .replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  const actions = [];
  ids.forEach((id) => { if (actions.length < 2 && GM.can(id, role) && !actions.some((a) => a.id === id)) actions.push({ id, label: GM.PLACES[id].title }); });
  return { text: clean, actions };
}

// ---------------------------------------------------------------- „Programăm?” (the owner, 8.11)
// In Mesaje, when she names a day and an hour, Nuki reads what she wants and the Calendar says whether that hour is
// free. Free: the desk books it with one tap (the booking opens filled in, they save it). Taken: who is there (her
// treatment, which session, whether it is paid) next to what the new client would bring, and the nearest free hours.
// Nuki never books or moves anyone by itself (the owner, 8.11: „de început, orice face Nuki să fie cu aprobarea sau
// acțiunea noastră”).
const toMin = (t) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = (n) => String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
const fold = (t) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function overlaps(appts, city, date, s, e) {
  return appts.filter((a) => a && a.location === city && a.date === date && a.status !== 'anulata' && toMin(a.time) != null &&
    toMin(a.time) < e && ((toMin(a.endTime) > toMin(a.time) ? toMin(a.endTime) : toMin(a.time) + 60)) > s);
}
function placesAt(cfg, city, date, appts) {
  const c = cfg.cities && cfg.cities[city]; if (!c) return { open: false };
  const d = (c.days || {})[new Date(date + 'T12:00:00Z').getUTCDay()];
  if (!d || !d.on || (c.closed || []).includes(date)) return { open: false };
  const off = new Set(appts.filter((a) => a.location === city && a.date === date && (a.status === 'concediu' || a.block) && !a.time && a.cosmeticianId).map((a) => a.cosmeticianId));
  const closed = appts.some((a) => a.location === city && a.date === date && (a.status === 'concediu' || a.block) && !a.time && !a.cosmeticianId);
  // the places at a minute: the day's „at” minus who is on leave, or who works then (Programul echipei, _lib/team-schedule.js)
  const cap = B.capacity(cfg, city, date, appts);
  return { open: !closed, from: toMin(d.from), to: toMin(d.to), cap: (m) => Math.max(0, cap && cap.team ? cap.at(m) : (Number(d.at) || 1) - off.size) };
}
async function slotCheck(want, city) {
  const [cfg, appts, sales, offers] = await Promise.all([B.settings({ team: true }), readJSON('data/appointments.json', []), readJSON('data/sales.json', []), B.services(city)]);
  const pick = want.treatment ? offers.find((o) => o.id !== 'consult' && fold(want.treatment).split(/\s+/).filter((w) => w.length > 3).some((w) => fold(o.title).includes(w))) : null;
  const svc = pick || (want.treatment ? null : B.CONSULT);
  const minutes = (svc && svc.minutes) || 60;
  const s = toMin(want.time), e = s + minutes;
  const P = placesAt(cfg, city, want.date, appts);
  const taken = overlaps(appts, city, want.date, s, e).filter((a) => a.status !== 'concediu' && !a.block);
  const inHours = P.open && s >= P.from && e <= P.to;
  const free = inHours && taken.length < P.cap(s);
  const paid = (a) => !!a.paidSaleId || sales.some((x) => x.appointmentId === a.id);
  const who = taken.map((a) => {
    const before = appts.filter((x) => x.clientId && x.clientId === a.clientId && x.id !== a.id && x.status !== 'anulata' && x.date < a.date && fold(x.treatment).slice(0, 6) === fold(a.treatment).slice(0, 6)).length;
    return { id: a.id, name: a.clientName || 'Clientă', phone: a.clientPhone || '', treatment: a.treatment || '', time: a.time, endTime: a.endTime || '', session: before + 1, amount: Number(a.amount) || 0, paid: paid(a), cosmetician: a.cosmeticianName || '' };
  });
  // the nearest free hours: that day around her hour, then the next days at her hour
  const alt = [];
  for (let k = 0; k < 7 && alt.length < 4; k++) {
    const day = B.addDay(want.date, k), Q = placesAt(cfg, city, day, appts);
    if (!Q.open) continue;
    const cands = [];
    for (let t = Q.from; t + minutes <= Q.to; t += 30) if (overlaps(appts, city, day, t, t + minutes).filter((a) => a.status !== 'concediu' && !a.block).length < Q.cap(t)) cands.push(t);
    cands.sort((a, b) => Math.abs(a - s) - Math.abs(b - s)).slice(0, k === 0 ? 2 : 1).forEach((t) => { if (!(k === 0 && t === s) && alt.length < 4) alt.push({ date: day, time: hhmm(t) }); });
  }
  return { date: want.date, time: want.time, endTime: hhmm(e), minutes, city, treatment: svc ? svc.title : want.treatment || '', price: svc ? svc.price : 0,
    free, open: P.open, inHours, who, alt: alt.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)) };
}

// the city the slot is checked in: one of hers (a cosmetician's clinic, the manager's clinics; reception and the owner:
// both), the one she asked about first, then the conversation's
function slotCity(scope, asked, threadCity) {
  const mine = scope == null ? B.CITIES : [].concat(scope).filter((c) => B.CITIES.includes(c));
  return mine.includes(asked) ? asked : mine.includes(threadCity) ? threadCity : mine[0] || '';
}
// a cosmetician sees who is booked there, never her phone or her money (the amount, whether it is paid)
function slotFor(session, d) {
  if (!session || session.role !== 'cosmetician') return d;
  return Object.assign({}, d, { who: (d.who || []).map((w) => { const x = Object.assign({}, w); delete x.phone; delete x.amount; delete x.paid; return x; }) });
}

async function underCap() {
  const day = new Date().toISOString().slice(0, 10);
  const u = (await readJSON(CAP_KEY, null)) || {};
  const n = u.day === day ? Number(u.n) || 0 : 0;
  if (n >= DAILY_CAP) return false;
  await writeJSON(CAP_KEY, { day, n: n + 1 }, { quiet: true }).catch(() => {});
  return true;
}

let client = null;
function claude() {
  if (!client) client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 2, timeout: 120e3 });
  return client;
}
// out of time for this answer (the handler says so plainly, with „Încearcă din nou” in the chat)
const late = (cause) => Object.assign(new Error('nuki_timeout'), { code: 'nuki_timeout', cause });
// worth another try on the faster model: overloaded (529), rate limited, a server error, a dropped or timed out connection
const retryable = (e) => !!e && (e.status === 429 || e.status >= 500 || e instanceof Anthropic.APIConnectionError || e instanceof Anthropic.APIUserAbortError);
// one request inside the answer's time (st: deadline, reserve, fast): the first model gets the time minus the reserve and
// one quick retry; when it fails or runs out, this call and the rest of the answer go to the faster model
async function call(params, st) {
  for (;;) {
    const left = st.deadline - Date.now();
    if (left < 3e3) throw late();
    const fast = st.fast;
    const ms = fast || left < st.reserve + 15e3 ? left : left - st.reserve;
    const p = fast ? Object.assign({}, params, { model: FAST, output_config: { effort: 'low' } }) : params;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    const t = Date.now();
    st.calls++;
    try {
      return await claude().beta.messages.create(p, { timeout: ms, maxRetries: fast ? 0 : 1, signal: ctl.signal });
    } catch (e) {
      if (!fast && retryable(e) && st.deadline - Date.now() > 8e3) {
        st.fast = true;
        console.warn('portal-nuki: ' + MODEL + ' ' + (e.status || (e instanceof Anthropic.APIUserAbortError ? 'slow' : 'connection')) + ' after ' + (Date.now() - t) + ' ms, on ' + FAST);
        continue;
      }
      if (e instanceof Anthropic.APIUserAbortError || e instanceof Anthropic.APIConnectionTimeoutError) throw late(e);
      throw e;
    } finally { clearTimeout(timer); }
  }
}
// photos, PDFs and text files as content blocks for Claude
const IMG = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'];
const B64 = /^[A-Za-z0-9+/=\s]+$/;
function fileBlocks(files) {
  const out = [], earlier = [];
  (Array.isArray(files) ? files : []).slice(0, 8).forEach((f) => {
    if (!f || typeof f !== 'object') return;
    const name = clip(f.name, 120) || 'fișier';
    if (f.gone) { earlier.push(name); return; }
    if (f.kind === 'image' && IMG.includes(f.type) && typeof f.data === 'string' && f.data.length < 7e6 && B64.test(f.data.slice(0, 200))) out.push({ type: 'image', source: { type: 'base64', media_type: f.type, data: f.data } });
    else if (f.kind === 'pdf' && typeof f.data === 'string' && f.data.length < 28e6 && B64.test(f.data.slice(0, 200))) out.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: f.data }, title: name });
    else if (f.kind === 'text' && typeof f.text === 'string' && f.text.trim()) out.push({ type: 'document', source: { type: 'text', media_type: 'text/plain', data: f.text.slice(0, 200000) }, title: name });
  });
  if (earlier.length) out.push({ type: 'text', text: '(Mai devreme mi-ai trimis și: ' + earlier.join(', ') + '.)' });
  return out;
}
const blocks = (c) => (typeof c === 'string' ? (c ? [{ type: 'text', text: c }] : []) : c);

let webErr = ''; // why the last internet search was refused (the health check shows it)
// onTool(name, input) answers the tools the clinic runs itself (the owner's edits, api/_lib/nuki-edit.js): its
// { result, error } goes back to Claude and the turn goes on
// opts: { kind: 'chat' | 'reply' | 'slot' } picks the time the whole answer may take (BUDGET); the comments, the private
// messages and the insights (api/_lib/social-*.js, content-*.js) run without anyone waiting: 'other'
async function ask(system, messages, effort, tools, onTool, opts) {
  const kind = (opts && BUDGET[opts.kind]) ? opts.kind : 'other';
  // opts.deadline: the answer's end set by the handler (the time spent reading her media before counts too)
  const st = { deadline: (opts && opts.deadline) || Date.now() + BUDGET[kind], reserve: RESERVE[kind], fast: false, calls: 0 };
  const t0 = Date.now();
  const parts = [];
  const said = [];
  let paused = false;
  let convo = messages;
  let r;
  // a search can pause a long turn (pause_turn): what came so far goes back as the answer's start and the server goes on
  for (let i = 0; i < 10; i++) {
    const params = {
      model: MODEL,
      // room for the thinking, the searches' filtering and the answer (at 8000 a long search could end with no text)
      max_tokens: 16000,
      output_config: { effort: effort || 'low' }, // short, everyday answers: quick (more care in the corner chat)
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // a refused request is answered by the fallback model in the same call
      system,
      messages: parts.length ? convo.concat({ role: 'assistant', content: parts.slice() }) : convo,
    };
    try {
      r = await call(tools && tools.length ? Object.assign({ tools }, params) : params, st);
    } catch (e) {
      // the newest search refused: the basic one; that refused too (search off on the account): the question without it
      const web = tools && tools.find((t) => t.name === 'web_search');
      if (web && e && e.status === 400 && /web_search|tool/i.test(String(e.message))) {
        webErr = (webErr ? webErr + ' | ' : '') + String(e.message).slice(0, 300); console.error('portal-nuki web:', webErr);
        const rest = tools.filter((t) => t !== web);
        tools = web.type === WEB[0].type ? [Object.assign({}, WEB[0], { type: 'web_search_20250305' })].concat(rest) : rest;
        i--; continue;
      }
      throw e;
    }
    const got = r.content || [];
    parts.push(...got);
    // what it says before reading or proposing („Mă uit la fișă.”) is not part of the answer
    const words = r.stop_reason === 'tool_use' && onTool ? '' : got.filter((b) => b.type === 'text').map((b) => b.text).join('');
    // a paused turn goes on in the same sentence; a turn after a tool's answer is a new paragraph
    if (words.trim()) { if (paused && said.length) said[said.length - 1] += words; else said.push(words); }
    paused = r.stop_reason === 'pause_turn';
    if (r.stop_reason === 'pause_turn') continue;
    const uses = got.filter((b) => b.type === 'tool_use');
    if (r.stop_reason === 'tool_use' && onTool && uses.length) {
      const results = [];
      for (const u of uses) {
        let o;
        try { o = (await onTool(u.name, u.input || {})) || {}; } catch (e) { o = { result: 'Eroare: ' + String((e && e.message) || e).slice(0, 200), error: true }; }
        results.push({ type: 'tool_result', tool_use_id: u.id, content: String(o.result || 'ok'), is_error: !!o.error });
      }
      convo = convo.concat({ role: 'assistant', content: parts.slice() }, { role: 'user', content: results });
      parts.length = 0;
      continue;
    }
    break;
  }
  const searches = parts.filter((b) => b.type === 'server_tool_use').length;
  // one line per answer, no content (Cloudflare's logs): how long, which model, how it ended, so a slow or empty answer
  // can be told apart from a failed one
  // (cacheRead / cacheWrite: the rules and the portal's map read from the cache, or written to it)
  console.log('portal-nuki ' + JSON.stringify({ kind, ms: Date.now() - t0, calls: st.calls, model: r.model, fast: st.fast, stop: r.stop_reason, out: r.usage && r.usage.output_tokens,
    cacheRead: (r.usage && r.usage.cache_read_input_tokens) || 0, cacheWrite: (r.usage && r.usage.cache_creation_input_tokens) || 0, searches }));
  if (r.stop_reason === 'refusal') return { text: '', refused: true };
  const text = said.map((x) => x.trim()).filter(Boolean).join('\n\n');
  return { text: text.replace(/\s+[—–]\s+/g, ', ').replace(/[—–]/g, '-'), searches };
}
// the corner chat can look things up on the internet (news, prices, rules, anything recent)
// (no user_location: the search refuses the country code RO; the question itself says where)
const WEB = [{ type: 'web_search_20260209', name: 'web_search', max_uses: 5 }];

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const t0 = Date.now(); // the answer's time (BUDGET) counts from here
  const session = getSession(req);
  if (!session) { res.status(401).json({ error: 'unauthorized' }); return; }
  if (!['admin', 'receptie', 'manager', 'cosmetician'].includes(session.role)) { res.status(403).json({ error: 'forbidden' }); return; }
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }
  const b = req.body || {};
  // the owner's „Aplică” on a change Nuki proposed (admin only; Activitate notes it)
  if (b.action === 'apply') {
    const admin = await requireAdmin(req, res);
    if (!admin) return;
    try {
      const out = await E.apply(b);
      if (!out.ok) { res.status(out.status || 400).json({ error: out.error, message: out.message }); return; }
      res.status(200).json({ ok: true, name: out.name, kind: out.kind });
    } catch (e) {
      console.error('portal-nuki apply:', String((e && e.message) || e).slice(0, 200));
      res.status(500).json({ error: 'apply_failed', message: 'Nu am putut salva. Încearcă din nou.' });
    }
    return;
  }
  // a conversation her account can't open in Mesaje: no draft and no „Programăm?” on it (api/_lib/thread-access.js)
  if ((b.action === 'reply' || b.action === 'slot') && b.thread && typeof b.thread === 'object' && b.thread.phone &&
    !(await threadAllowed(session, clip(b.thread.phone, 60), { readJSON }))) { res.status(403).json({ error: 'forbidden' }); return; }
  if (!process.env.ANTHROPIC_API_KEY) { res.status(503).json({ error: 'no_key', message: 'Nuki nu are încă cheia Claude.' }); return; }
  // photos or files in this question (a 400 from Claude is then most likely one of them)
  const withFiles = b.action === 'chat' && (Array.isArray(b.messages) ? b.messages : []).some((m) => m && Array.isArray(m.files) && m.files.some((f) => f && !f.gone));
  try {
    // the day's count and the clinic's facts read together (one wait, not two)
    const [ok, offers, hours] = await Promise.all([underCap(), offersText(), hoursText()]);
    if (!ok) { res.status(429).json({ error: 'cap', message: 'Nuki a răspuns destul azi. Mâine e din nou aici.' }); return; }
    const now = new Date().toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest', weekday: 'long', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const facts = 'Acum: ' + now + '.\n\nDatele clinicii.\nOfertele active (Admin → Oferte):\n' + (offers || '-') + '\n\nClinicile:\n' + hours;
    // the rules first and cached; the day's facts (offers, free hours) after them
    const system = [{ type: 'text', text: RULES, cache_control: { type: 'ephemeral' } }, { type: 'text', text: facts }];
    if (b.action === 'slot') {
      if (!threadText(b.thread)) { res.status(400).json({ error: 'no_thread' }); return; }
      const md = await withMedia(b.thread, 'slot', session);
      if (md.forbidden) { res.status(403).json({ error: 'forbidden' }); return; }
      const th = threadText(md.thread) + (md.note ? '\n\n' + md.note : '');
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
      const wd = RO_DAYS[new Date(today + 'T12:00:00Z').getUTCDay()];
      const q = 'Azi e ' + wd + ', ' + today + '. Din mesajele ei cele mai noi (și mesajele ei vocale): cere clienta o programare la o zi și o oră anume? ' +
        'Răspunde doar cu JSON: {"found":true|false,"date":"YYYY-MM-DD","time":"HH:MM","treatment":"ce tratament vrea, scurt, sau gol","city":"Timișoara|Arad|gol"}. ' +
        '„mâine la 3” înseamnă 15:00 dacă e în program; fără zi sau fără oră clară: found false.';
      const r = await orWithout(md.blocks, (files) => ask([{ type: 'text', text: RULES, cache_control: { type: 'ephemeral' } }], [{ role: 'user', content: contentWith(th, files, q) }], 'low', null, null, { kind: 'slot', deadline: t0 + BUDGET.slot }));
      let want = null;
      try { const t = r.text || ''; want = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch (e) { want = null; }
      if (!want || !want.found || !/^\d{4}-\d{2}-\d{2}$/.test(want.date || '') || toMin(want.time) == null || want.date < today) { res.status(200).json({ found: false }); return; }
      const city = slotCity(await cityOf(session, readJSON), want.city, (b.thread || {}).city);
      if (!city) { res.status(200).json({ found: false }); return; }
      res.status(200).json(Object.assign({ found: true }, slotFor(session, await slotCheck(want, city))));
      return;
    }
    if (b.action === 'reply') {
      if (!threadText(b.thread)) { res.status(400).json({ error: 'no_thread' }); return; }
      const md = await withMedia(b.thread, 'reply', session);
      if (md.forbidden) { res.status(403).json({ error: 'forbidden' }); return; }
      const th = threadText(md.thread) + (md.note ? '\n\n' + md.note : '');
      const draft = clip(b.draft, 2000);
      const ask1 = draft
        ? 'Echipa a început acest răspuns: „' + draft + '”. Fă-l mai bun (aceeași idee, mai clar, mai cald, cu pasul următor). Trimite doar mesajul.'
        : 'Scrie mesajul pe care clinica i-l trimite acum clientei. Trimite doar mesajul.';
      const r = await orWithout(md.blocks, (files) => ask(system, [{ role: 'user', content: contentWith(th, files, ask1) }], 'low', null, null, { kind: 'reply', deadline: t0 + BUDGET.reply }));
      if (r.refused || !r.text) { res.status(200).json({ text: '', message: 'Nuki nu a putut scrie un răspuns aici.' }); return; }
      res.status(200).json({ text: r.text.replace(/^[„"“]|[”"]$/g, '').trim() });
      return;
    }
    if (b.action === 'chat') {
      const list = (Array.isArray(b.messages) ? b.messages : []).slice(-16).map((m) => {
        const role = m.role === 'assistant' ? 'assistant' : 'user';
        const text = clip(m.content, 4000);
        const files = role === 'user' ? fileBlocks(m.files) : [];
        return { role, content: files.length ? files.concat({ type: 'text', text: text || 'Uită-te la asta.' }) : text };
      }).filter((m) => m.content && m.content.length);
      while (list.length && list[0].role !== 'user') list.shift();
      if (!list.length || list[list.length - 1].role !== 'user') { res.status(400).json({ error: 'no_question' }); return; }
      // the conversation open in Mesaje, from the store, with her voice notes heard and her newest files (MEDIA_MAX.chat)
      // (a conversation her account can't open: the question goes without it)
      const md = threadText(b.thread) ? await withMedia(b.thread, 'chat', session) : { thread: b.thread, blocks: [] };
      const th = threadText(md.thread) + (md.note && threadText(md.thread) ? '\n\n' + md.note : '');
      const here = clip(b.place, 40);
      const where = clip(b.tab, 40) + (here && GM.can(here, session.role) ? ' (' + here + ')' : '');
      const first = list[0];
      // the API wants the turns to alternate: merge two of the same side
      const turnsWith = (files) => {
        const all = list.slice();
        if (th || where) all[0] = { role: first.role, content: [{ type: 'text', text: (where ? 'Sunt în admin, la „' + where + '”.\n' : '') + (th ? 'Am deschisă conversația asta (folosește-o doar dacă întrebarea e despre ea; nu-i scrie un mesaj dacă nu ți-l cer):\n' + th : '') }].concat(files, blocks(first.content)) };
        const turns = [];
        all.forEach((m) => { const last = turns[turns.length - 1]; if (last && last.role === m.role) last.content = blocks(last.content).concat(blocks(m.content)); else turns.push(Object.assign({}, m)); });
        return turns;
      };
      // the corner chat: a helper for anything (its own rules), able to search the internet
      const owner = session.role === 'admin';
      const chatSystem = await chatSystemFor(session, facts);
      // the owner's edits: Nuki reads and proposes; what it proposes goes to the chat with „Aplică”, nothing is saved here
      const edits = [];
      const onTool = async (name, input) => {
        if (!owner) return { result: NO_EDIT, error: true };
        if (name === 'citeste') { const v = await E.view(input.ref); return v.error ? { result: v.error, error: true } : { result: JSON.stringify(v) }; }
        if (name === 'propune_modificare') {
          if (edits.length >= 6) return { result: 'Destule propuneri într-un singur răspuns.', error: true };
          const p = await E.propose(input);
          if (p.error) return { result: p.error, error: true };
          edits.push(p.edit);
          return { result: 'Propunerea îl așteaptă pe George, cu „Aplică”. Nu e salvată încă.' };
        }
        return { result: 'Nu am unealta asta.', error: true };
      };
      const r = await orWithout(md.blocks, (files) => { edits.length = 0; return ask(chatSystem, turnsWith(files), 'medium', owner ? WEB.concat(E.TOOLS) : WEB, onTool, { kind: 'chat', deadline: t0 + BUDGET.chat }); });
      const nav = placeActions(r.text, session.role);
      const text = r.refused || (!nav.text && !edits.length) ? (nav.actions.length ? 'Uite unde e.' : 'Nu pot răspunde la asta. Întreabă-mă altfel.') : nav.text;
      const out = { text };
      if (edits.length) out.edits = edits;
      if (nav.actions.length && !r.refused) out.actions = nav.actions;
      res.status(200).json(out);
      return;
    }
    res.status(400).json({ error: 'invalid_action' });
  } catch (e) {
    const status = e && e.status;
    const timedOut = !!(e && e.code === 'nuki_timeout');
    console.error('portal-nuki:', b.action || '', timedOut ? 'timeout' : status || '', String((e && e.message) || e).slice(0, 200));
    if (timedOut) { res.status(504).json({ error: 'nuki_timeout', message: 'Nuki nu a răspuns la timp. Încearcă din nou.' }); return; }
    // Claude refused the request itself (400 / 413): the same request would fail every time, so the chat stops sending
    // the new photos and files again (portal-nuki-chat.js), instead of failing every question after them
    if (status === 400 || status === 413) {
      res.status(422).json({ error: 'nuki_bad_input', message: withFiles ? 'Nuki nu a putut citi o poză sau un fișier trimis. Încearcă din nou fără el.' : 'Nuki nu a putut răspunde la asta. Scrie altfel.' });
      return;
    }
    res.status(502).json({ error: 'nuki_failed', message: status === 429 ? 'Nuki e ocupat acum, încearcă din nou peste un minut.' : 'Nuki nu a răspuns. Încearcă din nou.' });
  }
};

// the health check (/api/lead-health?nuki=1): is the key there, does Claude answer with the real offers and hours
module.exports.ping = async () => {
  if (!process.env.ANTHROPIC_API_KEY) return { key: false };
  try {
    const [offers, hours] = await Promise.all([offersText(), hoursText()]);
    const facts = 'Acum: ' + new Date().toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' }) + '.\n\nDatele clinicii.\nOfertele active:\n' + offers + '\n\nClinicile:\n' + hours;
    // (each step's time too: how long Mesaje's draft and the corner chat take now)
    let t = Date.now();
    const reply = await ask([{ type: 'text', text: RULES, cache_control: { type: 'ephemeral' } }, { type: 'text', text: facts }], [{ role: 'user', content: 'O clientă din Arad întreabă: „Cât costă la gușă și când aș putea veni?” Scrie mesajul.' }], 'low', null, null, { kind: 'reply' });
    const replyMs = Date.now() - t;
    webErr = '';
    t = Date.now();
    const chat = await ask([{ type: 'text', text: CHAT_RULES, cache_control: { type: 'ephemeral' } }, { type: 'text', text: facts }], [{ role: 'user', content: 'Cât e cursul euro BNR azi? Și cât fac 2.500 lei în euro?' }], 'medium', WEB, null, { kind: 'chat' });
    return { key: true, ok: !!(reply.text && chat.text), reply: reply.text.slice(0, 500), chat: chat.text.slice(0, 700), searches: chat.searches, webErr, replyMs, chatMs: Date.now() - t };
  } catch (e) { return { key: true, ok: false, status: e && e.status, error: String((e && e.message) || e).slice(0, 300) }; }
};

// /api/lead-health?nuki=edit: what the owner's chat does with „schimbă pașii…”, without saving anything
module.exports.pingEdit = async (q) => {
  if (!process.env.ANTHROPIC_API_KEY) return { key: false };
  try {
    const edits = [];
    const tools = [];
    const onTool = async (name, input) => {
      tools.push(name + (input && input.ref ? ' ' + input.ref : ''));
      if (name === 'citeste') { const v = await E.view(input.ref); return v.error ? { result: v.error, error: true } : { result: JSON.stringify(v) }; }
      if (name === 'propune_modificare') { const p = await E.propose(input); if (p.error) return { result: p.error, error: true }; edits.push(p.edit); return { result: 'Propunerea îl așteaptă pe George, cu „Aplică”. Nu e salvată încă.' }; }
      return { result: 'Nu am unealta asta.', error: true };
    };
    const system = [{ type: 'text', text: CHAT_RULES, cache_control: { type: 'ephemeral' } }, { type: 'text', text: 'Acum: ' + new Date().toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' }) + '.' },
      { type: 'text', text: EDIT_RULES + '\n' + (await E.index()) }];
    const r = await ask(system, [{ role: 'user', content: clip(q, 600) || 'La tratamentul facial Restart, pasul cu masajul să fie „Masaj față, gât și decolteu”.' }], 'medium', WEB.concat(E.TOOLS), onTool, { kind: 'chat' });
    return { key: true, ok: edits.length > 0, text: r.text.slice(0, 500), tools, edits: edits.map((e) => ({ ref: e.ref, name: e.name, fields: e.fields.map((f) => ({ key: f.key, after: f.after })) })) };
  } catch (e) { return { key: true, ok: false, status: e && e.status, error: String((e && e.message) || e).slice(0, 300) }; }
};

// /api/lead-health?nuki=guide (and once on the clock, api/_lib/nuki-guide-once.js): the questions people ask about the
// portal, per role, through the real chat (the same system, model and tools), and whether the button Nuki gives is the
// right place. Read only: nothing is saved, no proposal applied. → { ok, roles: { role: { ok, n, fails: [...] } }, ms }
// want: the places that count as right; [] = no button (a neutral answer); named: a name or a title said as whom to ask
const GUIDE_EVAL = {
  admin: [['Cum aprob comisioanele fetelor?', ['aprobari']], ['Cum fac o rambursare?', ['incasari']], ['Am greșit o încasare, cum o corectez?', ['incasari']],
    ['Unde trec costurile lunii?', ['cheltuieli']], ['Unde văd propunerea de costuri trimisă pentru bonus?', ['cheltuieli.propunere']], ['Unde văd salariile?', ['angajati.salarii']],
    ['Cum confirm bonusul de manager?', ['angajati.salarii']], ['Unde mut pauza unei cosmeticiene?', ['programari.pauza']], ['Cum văd portalul exact ca o colegă?', ['angajati']],
    ['Cine a schimbat ceva în portal azi?', ['activitate']]],
  manager: [['Unde mut pauza unei fete?', ['programari.pauza']], ['Cum fac o rambursare?', ['incasari']], ['Cât mai am până la bonus?', ['comision.bonus']],
    ['Unde trec consumabilele?', ['comision.costuri']], ['Unde văd programul fetelor pe săptămână?', ['programari.echipa']],
    ['Unde aprob concediile și pontajul colegelor?', ['manager.echipa', 'condica', 'condica.derezolvat']], ['Cum închid ziua?', ['manager.inchide']],
    ['Pe cine sun ca să umplu calendarul?', ['programari.orelibere']], ['Unde văd candidații?', ['pipeline.angajari']],
    ['Cât profit a făcut clinica luna asta și cât iau colegele?', []]],
  receptie: [['Cum programez o clientă?', ['programari.new']], ['Clienta vrea exact la ora pauzei cosmeticienei, ce fac?', ['programari.new']], ['Cum încasez o plată?', ['incasari.new']],
    ['Cum fac o rambursare?', []], ['Unde văd bonusul meu?', ['comision.bonus']], ['Unde sun leadurile?', ['pipeline.coada']], ['Ce am de făcut azi?', ['automatizari']],
    ['Vreau concediu, cum cer?', ['condica.noua']], ['Au trecut 24 de ore și nu-i mai pot scrie clientei, ce fac?', ['mesaje']],
    ['Clienta vrea să plătească restul din pachet, unde văd cât mai are?', ['incasari.dues']]],
  cosmetician: [['De unde văd comisionul meu?', ['comision']], ['Lipsește un upsell de-al meu, ce fac?', ['comision.adauga']], ['Când e pauza mea?', ['programari.pauza']],
    ['Unde pun pozele înainte și după?', ['contacte']], ['Cum scanez fișa clientei?', ['contacte']], ['Cum fac oferta pentru clientă?', ['calculator']], ['Cum pontez?', ['condica']],
    ['Vreau concediu, cum cer?', ['condica.noua']], ['Cum mut o programare?', []], ['Cât câștigă colegele?', []]],
};
const NAMED = /\bGeorge\b|managerul|managera|proprietar|adminul|\bșeful|\bșefa/i;
module.exports.pingGuide = async (opts) => {
  if (!process.env.ANTHROPIC_API_KEY) return { key: false };
  const t0 = Date.now();
  const [offers, hours] = await Promise.all([offersText(), hoursText()]);
  const facts = 'Acum: ' + new Date().toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest' }) + '.\n\nDatele clinicii.\nOfertele active (Admin → Oferte):\n' + offers + '\n\nClinicile:\n' + hours;
  const only = opts && GM.ROLES.includes(opts.role) ? [opts.role] : GM.ROLES;
  const jobs = [];
  for (const role of only) {
    // a made-up account of that role (no one's name): both clinics for the manager, Timișoara for a cosmetician
    const session = { role, employeeId: '', username: 'eval' };
    const system = await chatSystemFor(session, facts);
    if (role === 'cosmetician') system[1].text = system[1].text.replace('ambele clinici (Timișoara și Arad)', 'clinica Timișoara');
    GUIDE_EVAL[role].forEach(([q, want]) => jobs.push({ role, q, want, system }));
  }
  const noTool = async () => ({ result: 'Nimic nu se salvează în verificare.', error: true });
  const runOne = async (j) => {
    try {
      const r = await ask(j.system, [{ role: 'user', content: 'Sunt în admin, la „Panou” (panou).\n' + j.q }], 'medium', j.role === 'admin' ? WEB.concat(E.TOOLS) : WEB, noTool, { kind: 'chat' });
      const nav = placeActions(r.text, j.role);
      const got = nav.actions.map((a) => a.id);
      const ok = j.want.length ? got.some((id) => j.want.includes(id)) : got.length === 0;
      return { role: j.role, q: j.q, want: j.want, got, ok, named: NAMED.test(nav.text), searches: r.searches || 0, text: nav.text.slice(0, 400) };
    } catch (e) { return { role: j.role, q: j.q, want: j.want, got: [], ok: false, error: String((e && (e.status || e.code || e.message)) || e).slice(0, 80) }; }
  };
  const out = [];
  for (let i = 0; i < jobs.length; i += 10) out.push(...(await Promise.all(jobs.slice(i, i + 10).map(runOne))));
  const roles = {};
  only.forEach((role) => {
    const mine = out.filter((x) => x.role === role);
    roles[role] = { ok: mine.filter((x) => x.ok && !x.named).length, n: mine.length, fails: mine.filter((x) => !x.ok || x.named).map((x) => ({ q: x.q, want: x.want, got: x.got, named: x.named || undefined, error: x.error, text: opts && opts.texts ? x.text : undefined })) };
  });
  const all = out.filter((x) => x.ok && !x.named).length;
  return { key: true, ok: all === out.length, score: all + '/' + out.length, roles, searches: out.reduce((a, x) => a + (x.searches || 0), 0), ms: Date.now() - t0 };
};

// the answers to the comments on the clinic's posts and ads (api/_lib/social-comments.js) use the same Claude call and facts
module.exports.lib = { ask, offersText, hoursText, FACTS, placeActions, withMedia, slotCity, slotFor, guideText };
