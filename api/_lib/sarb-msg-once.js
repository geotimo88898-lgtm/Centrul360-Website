// Once (4.12 evening, George approved the December lead-form ads „Pregătită de sărbători”): the four offers those ads sell
// were not in Oferte, so their leads would get no new-lead WhatsApp (his rule: every lead gets it). Here, once:
//   1. the offers in Oferte, as the ads say them, kept off the site (site: false), on the ads (ads: true):
//      Fața de sărbători (TM and AR: plătești 299, primești HIFU gușă + HIFU laba gâștei + masaj facial cadou, valoare 740,
//      până pe 23.12), HIFU gât (Arad, 249 în loc de 350), BioLifting gușă (Timișoara, 119 ședința în loc de 170), HIFU abdomen
//      (Timișoara, 397 în loc de 620)
//   2. each one's new-lead message (thanks, we call her soon to pick the hour, the offer and its price), text only, sent to
//      Meta for its clinic's number(s); its status read back while Meta reviews it
//   3. the new forms of ads-once.js (formSite jobs below) tied to their offer, and the offer's form per city (only while the
//      form has no offer: a choice made by hand stays)
//   4. a lead of these forms that came in before her message was approved gets it once Meta approves it (workflows.welcome,
//      the usual lock: never twice), at most 3 tries
// Run by the minute clock (api/leads-tick.js) and at the top of every ads-once run (so the offers exist before the forms are
// made) until done; the state in data/sarb-msg-once.json (ids, statuses, reasons only), shown in the leads' audit (once.sarb).
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/sarb-msg-once.json';
const FROM = '2026-12-04T20:00:00Z'; // the forms are made after this
const UNTIL = '2026-12-24T00:00:00Z'; // the offers end 23.12: waiting for Meta past this is given up
const TAIL = '\n\nTe sunăm în curând să alegem împreună ora potrivită. ❤️';
const base = { category: 'faciale', featured: false, active: true, site: false, ads: true, dreamOutcome: '', zones: [] };
const ITEMS = [
  { offer: Object.assign({}, base, { id: 'fata-de-sarbatori', key: 'fata-de-sarbatori', title: 'Fața de sărbători',
      description: 'Plătești 299 lei și primești 740 lei în tratamente: HIFU pe gușă (290 lei), HIFU pe laba gâștei (290 lei) și un masaj facial cadou (160 lei). Până pe 23.12.',
      priceNew: 299, priceOld: 740, imageKey: 'gusa-ba-premium', order: 32, locations: ['timisoara', 'arad'], short: 'Fața de sărbători', adName: 'Fața de sărbători',
      mechanic: 'plătești 299 lei, primești HIFU gușă + HIFU laba gâștei + masaj facial cadou (valoare 740 lei)', mechanism: 'ultrasunete focalizate (HIFU) pe gușă și pe zona ochilor',
      objections: ['fără ace', 'fără operație'], notes: 'Reclamele de sărbători din 5.12 (formular). Valabilă până pe 23.12. Nu e pe site (site: false).' }),
    cities: ['Timișoara', 'Arad'], jobs: ['form-sarb-tm-2026-12-05', 'form-sarb-ar-2026-12-05'],
    text: 'Bună {prenume}! 👋 Mulțumim pentru interes! La oferta Fața de sărbători plătești 299 LEI și primești HIFU pe gușă, HIFU pe laba gâștei și un masaj facial cadou, în valoare de 740 LEI. 🎁' + TAIL },
  { offer: Object.assign({}, base, { id: 'hifu-gat-arad', key: 'hifu-gat-arad', title: 'HIFU · Gât', description: 'O ședință de HIFU pe gât.',
      priceNew: 249, priceOld: 350, imageKey: 'concern-riduri', order: 33, locations: ['arad'], short: 'HIFU Gât', adName: 'HIFU gât',
      mechanic: 'o ședință de HIFU pe gât', mechanism: 'ultrasunete focalizate (HIFU) care strâng pielea gâtului', objections: ['fără ace', 'fără operație'],
      notes: 'DOAR Arad. Reclamele de sărbători din 5.12 (formular). Nu e pe site (site: false).' }),
    cities: ['Arad'], jobs: ['form-gat-ar-2026-12-05'],
    text: 'Bună {prenume}! 👋 Mulțumim pentru interes! Oferta HIFU pe gât e 249 LEI în loc de 350 LEI, la clinica din Arad. 🔥' + TAIL },
  { offer: Object.assign({}, base, { id: 'biolifting-gusa-tm', key: 'biolifting-gusa-tm', title: 'BioLifting · Gușă', description: 'O ședință de BioLifting (radiofrecvență facială) pe gușă, 15 minute.',
      priceNew: 119, priceOld: 170, imageKey: 'gusa-ba-premium', order: 34, locations: ['timisoara'], short: 'BioLifting Gușă', adName: 'BioLifting gușă',
      mechanic: 'o ședință de BioLifting pe gușă', mechanism: 'radiofrecvență facială care strânge pielea de sub bărbie', objections: ['fără ace', '15 minute'],
      notes: 'DOAR Timișoara. Prețul e pe ședință. Reclamele de sărbători din 5.12 (formular). Nu e pe site (site: false).' }),
    cities: ['Timișoara'], jobs: ['form-biol-tm-2026-12-05'],
    text: 'Bună {prenume}! 👋 Mulțumim pentru interes! Oferta BioLifting pe gușă e 119 LEI ședința, în loc de 170 LEI, la clinica din Timișoara. 🔥' + TAIL },
  { offer: Object.assign({}, base, { id: 'hifu-abdomen-tm', key: 'hifu-abdomen-tm', title: 'HIFU · Abdomen', description: 'O ședință de HIFU pe abdomen.', category: 'remodelare',
      priceNew: 397, priceOld: 620, imageKey: 'concern-grasime', order: 35, locations: ['timisoara'], short: 'HIFU Abdomen', adName: 'HIFU abdomen',
      mechanic: 'o ședință de HIFU pe abdomen', mechanism: 'ultrasunete focalizate (HIFU) pe abdomen', objections: ['fără operație', 'fără diete stricte'],
      notes: 'DOAR Timișoara. Reclamele de sărbători din 5.12 (formular). Nu e pe site (site: false).' }),
    cities: ['Timișoara'], jobs: ['form-abd-tm-2026-12-05'],
    text: 'Bună {prenume}! 👋 Mulțumim pentru interes! Oferta HIFU pe abdomen e 397 LEI în loc de 620 LEI, la clinica din Timișoara. 🔥' + TAIL },
];
const cityOf = (x) => (/arad/i.test(String(x || '')) ? 'Arad' : 'Timișoara');
const nowISO = () => new Date().toISOString();
const welcomed = (l, since) => (l.activities || []).some((a) => a.author === 'WhatsApp automat' && /^WhatsApp de bun venit trimis/.test(a.text || '') && String(a.at || '') >= since);

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  st.offers = st.offers || {}; st.templates = st.templates || {}; st.forms = st.forms || {}; st.leads = st.leads || {};
  const WT = require('./wa-templates');
  const WA = require('./whatsapp');

  // 1. the offers
  const offers = await require('./offers').loadOffers(readJSON, writeJSON);
  let added = false;
  for (const it of ITEMS) {
    if (!offers.some((o) => o.key === it.offer.key)) { offers.push(Object.assign({ forms: {} }, it.offer)); added = true; st.offers[it.offer.key] = 'adăugată ' + nowISO(); }
    else if (!st.offers[it.offer.key]) st.offers[it.offer.key] = 'era deja';
  }
  if (added) await writeJSON('data/offers.json', offers);

  // 2. the new-lead messages, sent to Meta (again on the next tick if Meta did not take one)
  const d = await WT.load();
  const cfg = await WA.loadConfig();
  let dirty = false;
  const tpl = {};
  for (const it of ITEMS) {
    let t = d.templates.find((x) => (x.leadOffers || []).includes(it.offer.key));
    if (!t) {
      const r = WT.clean({ label: 'Lead nou · ' + it.offer.title, category: 'MARKETING', headerType: '', body: it.text, footer: '', buttons: [], leadOffers: [it.offer.key], only: it.cities });
      if (r.error) { st.templates[it.offer.key] = { error: r.error }; continue; }
      t = r.t;
      d.templates.push(t);
      dirty = true;
    }
    tpl[it.offer.key] = t;
    const s0 = st.templates[it.offer.key] || {};
    if (WT.overall(t) === 'DRAFT') {
      const s = await WT.submit(d, t.id, it.cities);
      dirty = true;
      s0.submitError = s.error ? String(s.error).slice(0, 300) : '';
      if (!s.error || s.partial) s0.submittedAt = s0.submittedAt || nowISO();
    }
    st.templates[it.offer.key] = s0;
  }
  // Meta's answers read back (its webhook does not carry the templates' statuses here), at most every 2 minutes
  if (Object.values(tpl).some((t) => WT.overall(t) !== 'APPROVED' && WT.overall(t) !== 'DRAFT') && (!d.syncedAt || Date.now() - Date.parse(d.syncedAt) > 2 * 60e3)) {
    await WT.sync(d).catch((e) => { st.syncError = String(e.message).slice(0, 160); });
    dirty = true;
    Object.keys(tpl).forEach((k) => { tpl[k] = d.templates.find((x) => x.id === tpl[k].id) || tpl[k]; });
  }
  if (dirty) await WT.save(d);
  for (const it of ITEMS) {
    const t = tpl[it.offer.key];
    if (!t) continue;
    const status = {};
    it.cities.forEach((c) => { const n = (cfg.numbers || {})[c] || {}; status[c] = n.wabaId ? (((t.meta || {})[n.wabaId] || {}).status || 'DRAFT') : 'fără număr'; });
    st.templates[it.offer.key] = Object.assign(st.templates[it.offer.key] || {}, { id: t.id, label: t.label, name: t.name || '', overall: WT.overall(t), status,
      reason: Object.values(t.meta || {}).map((m) => m.reason).filter(Boolean)[0] || '' });
  }

  // 3. the new forms (made by ads-once.js) tied to their offer, and each offer's form per city
  const once = (await readJSON('data/ads-once.json', {})) || {};
  const fdoc = await readJSON('data/fb-forms.json', {});
  fdoc.forms = fdoc.forms || {};
  const mine = {}; // form id → { offer, city }
  let fchanged = false, ochanged = false;
  const offers2 = await require('./offers').loadOffers(readJSON);
  for (const it of ITEMS) {
    const offer = offers2.find((o) => o.key === it.offer.key);
    it.jobs.forEach((job, k) => {
      const id = String((((once.forms || {})[job]) || {}).newId || '');
      if (!id) { st.forms[job] = 'formularul nu e făcut încă'; return; }
      const city = it.cities[k] || it.cities[0];
      mine[id] = { offer: it.offer, city };
      const f = fdoc.forms[id];
      if (!f) { st.forms[job] = id + ': nu e în listă'; return; }
      if (offer && f.offerId !== offer.id && !f.offerId) { f.offerId = offer.id; delete f.noDetect; f.detected = null; fchanged = true; }
      if (!f.location) { f.location = city; fchanged = true; }
      st.forms[job] = f.offerId === it.offer.id ? id + ': legat de ' + it.offer.id : id + ': are altă ofertă, aleasă de mână: ' + f.offerId;
      if (offer && String((offer.forms || {})[city] || '') !== id) { offer.forms = Object.assign({}, offer.forms, { [city]: id }); ochanged = true; }
    });
  }
  if (fchanged) await writeJSON('data/fb-forms.json', fdoc);
  if (ochanged) await writeJSON('data/offers.json', offers2);

  // 4. the leads that came in before their message was approved: the message once Meta approved it for her clinic's number
  const leads = (await readJSON('data/leads.json', [])) || [];
  const formOf = (l) => (l.forms || []).filter((f) => f && mine[String(f.id)]).slice(-1)[0] || null;
  const sinceOf = (l) => { const f = formOf(l); return String((f && (f.sentAt || f.at)) || l.createdAt || ''); };
  let open = 0;
  for (const l of leads.filter((x) => x && formOf(x) && sinceOf(x) >= FROM)) {
    const k = String(l.id).slice(0, 8), s = st.leads[k] || {};
    if (s.sent || s.had || (s.tries || 0) >= 3) continue;
    if (welcomed(l, sinceOf(l))) { st.leads[k] = Object.assign(s, { had: true }); continue; }
    const m = mine[String(formOf(l).id)];
    const t = tpl[m.offer.key];
    const city = l.location ? cityOf(l.location) : m.city;
    const n = (cfg.numbers || {})[city] || {};
    if (!t || !WT.approvedFor(t, n.wabaId)) { open++; st.leads[k] = Object.assign(s, { waiting: 'mesajul nu e încă aprobat pentru ' + city }); continue; }
    // the first welcome may still be on its way (the lead came in this minute): left to it for 3 minutes
    if (Date.now() - Date.parse(sinceOf(l) || 0) < 3 * 60e3) { open++; continue; }
    if (l.interest !== m.offer.title) {
      const all = (await readJSON('data/leads.json', [])) || [];
      const x = all.find((y) => y && y.id === l.id);
      if (x && x.interest !== m.offer.title && !x.interest) { x.interest = m.offer.title; await writeJSON('data/leads.json', all); }
    }
    try {
      const r = await require('./workflows').welcome(Object.assign({}, l, { interest: m.offer.title }), { source: 'facebook' });
      st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, at: nowISO(), sent: r.sent || 0, why: r.sent ? '' : r.why || 'nu a plecat', waiting: undefined });
      if (!r.sent) open++;
    } catch (e) { open++; st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, error: String(e.message).slice(0, 160) }); }
    await writeJSON(KEY, st);
  }

  // done: every message approved, every form made and tied, no lead left waiting; or past UNTIL
  const allApproved = ITEMS.every((it) => tpl[it.offer.key] && WT.overall(tpl[it.offer.key]) === 'APPROVED');
  const linked = ITEMS.every((it) => it.jobs.every((j) => /legat de|are altă/.test(st.forms[j] || '')));
  st.checkedAt = nowISO();
  if ((allApproved && linked && !open) || Date.now() > Date.parse(UNTIL)) st.done = st.checkedAt;
  await writeJSON(KEY, st);
  return { done: !!st.done, approved: allApproved, linked, open };
}

module.exports = { run, KEY, ITEMS };
