// Once (4.12, the leads' audit: „nicio ofertă în Oferte pentru acest formular: fără mesaj automat”): the two HIFU laba gâștei
// lead forms made 3.12 (Timișoara 1422835826597323, Arad 4450331578562312) had no offer in Oferte, so their leads got no
// new-lead WhatsApp (George's rule: every lead gets it). Here, once:
//   1. the offer „HIFU · Laba gâștei” in Oferte, as the ads say it (HIFU on the eyes' zone, 145 lei instead of 290, Timișoara
//      and Arad), kept off the site (site: false: not on the site's offers, the shop or the online booking) and off the ads'
//      feed (ads: false), as rf-gusa-once.js did for RF gușă
//   2. its new-lead message, the same as every offer's (portal-automations.js leadText: the owner's words, the prices from
//      the offer, quick replies Timișoara / Arad), text only, sent to Meta for both numbers; its status read back while Meta
//      reviews it
//   3. both forms tied to the offer (only while they have none: a choice made by hand stays)
//   4. a lead of these forms that came in before the message was approved gets it once Meta approves it (the same message
//      her form sends now, workflows.welcome, under the usual lock: never twice); her interest, still the form's name, becomes
//      the offer
// Run by the minute clock (api/leads-tick.js) until done; the state in data/o145-msg-once.json (ids, statuses, reasons only),
// shown in the leads' audit (api/_lib/lead-audit.js, once.o145).
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/o145-msg-once.json';
const FORMS = { '1422835826597323': 'Timișoara', '4450331578562312': 'Arad' };
const FROM = '2026-12-03T15:00:00Z'; // the forms were made 3.12 ~15:30 UTC
const UNTIL = '2026-12-12T00:00:00Z'; // waiting for Meta past this: given up (the state says why)
const OFFER = {
  id: 'hifu-laba-gastei', key: 'hifu-laba-gastei', title: 'HIFU · Laba gâștei', description: 'O ședință de HIFU pe zona ochilor (laba gâștei).',
  priceNew: 145, priceOld: 290, category: 'faciale', featured: false, imageKey: 'concern-riduri', active: true, order: 31, site: false,
  ads: false, locations: ['timisoara', 'arad'], short: 'HIFU Ochi', adName: 'HIFU laba gâștei',
  mechanic: 'o ședință de HIFU pe zona ochilor', dreamOutcome: '',
  mechanism: 'ultrasunete focalizate (HIFU) pe zona ochilor', objections: ['fără ace', 'fără operație', '10-15 minute'],
  zones: ['laba gâștei', 'zona ochilor'], notes: 'Formularele HIFU Laba gâștei 145 (TM, AR) din 3.12. Nu e pe site (site: false).',
};
const LABEL = 'Lead nou · ' + OFFER.title;
const TEXT = 'Bună {prenume}! 👋 Mai avem câteva locuri disponibile săptămâna aceasta la oferta HIFU laba gâștei (zona ochilor) la 145 LEI, în loc de 290 LEI. 🔥\n\nCa să îți verificăm disponibilitatea, unde ți-ar fi mai ușor să ajungi? ❤️';
const BUTTONS = [{ type: 'QUICK_REPLY', text: 'Timișoara' }, { type: 'QUICK_REPLY', text: 'Arad' }];
const CITIES = ['Timișoara', 'Arad'];

const nowISO = () => new Date().toISOString();
const cityOf = (x) => (/arad/i.test(String(x || '')) ? 'Arad' : 'Timișoara');
const formOf = (l) => (l.forms || []).filter((f) => f && FORMS[String(f.id)]).slice(-1)[0] || null;
const sinceOf = (l) => { const f = formOf(l); return String((f && (f.sentAt || f.at)) || l.createdAt || ''); };
const welcomed = (l, since) => (l.activities || []).some((a) => a.author === 'WhatsApp automat' && /^WhatsApp de bun venit trimis/.test(a.text || '') && String(a.at || '') >= since);

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  st.leads = st.leads || {};
  const WT = require('./wa-templates');
  const WA = require('./whatsapp');

  // 1. the offer
  const offers = await require('./offers').loadOffers(readJSON, writeJSON);
  let offer = offers.find((o) => o.key === OFFER.key);
  if (!offer) {
    offer = Object.assign({}, OFFER);
    offers.push(offer);
    await writeJSON('data/offers.json', offers);
    st.offer = 'adăugată ' + nowISO();
  } else if (!st.offer) st.offer = 'era deja';

  // 2. its new-lead message, sent to Meta for both numbers (again on the next tick if Meta did not take it)
  const d = await WT.load();
  let t = d.templates.find((x) => (x.leadOffers || []).includes(OFFER.key));
  let dirty = false;
  if (!t) {
    const r = WT.clean({ label: LABEL, category: 'MARKETING', headerType: '', body: TEXT, footer: '', buttons: BUTTONS, leadOffers: [OFFER.key], only: CITIES });
    if (r.error) { st.error = r.error; st.at = nowISO(); await writeJSON(KEY, st); return { error: r.error }; }
    t = r.t;
    d.templates.push(t);
    dirty = true;
  }
  // refused by Meta: not sent again by itself (the state says why; a new text is a person's call)
  if (WT.overall(t) === 'REJECTED') st.rejected = st.rejected || nowISO();
  if (WT.overall(t) === 'DRAFT') {
    const s = await WT.submit(d, t.id, CITIES);
    dirty = true;
    st.submitError = s.error ? String(s.error).slice(0, 300) : '';
    if (!s.error || s.partial) st.submittedAt = st.submittedAt || nowISO();
  } else if (WT.overall(t) !== 'APPROVED' && (!d.syncedAt || Date.now() - Date.parse(d.syncedAt) > 2 * 60e3)) {
    // Meta's answer read back (its webhook does not carry the templates' statuses here)
    await WT.sync(d).catch((e) => { st.syncError = String(e.message).slice(0, 160); });
    dirty = true;
    t = d.templates.find((x) => x.id === t.id) || t;
  }
  if (dirty) await WT.save(d);
  const cfg = await WA.loadConfig();
  const status = {};
  CITIES.forEach((c) => { const n = (cfg.numbers || {})[c] || {}; status[c] = n.wabaId ? (((t.meta || {})[n.wabaId] || {}).status || 'DRAFT') : 'fără număr'; });
  st.template = { id: t.id, label: t.label, name: t.name || '', overall: WT.overall(t), status, reason: Object.values(t.meta || {}).map((m) => m.reason).filter(Boolean)[0] || '' };
  if (WT.overall(t) === 'REJECTED') st.rejected = st.rejected || nowISO();
  else delete st.rejected;

  // 3. both forms tied to the offer
  const fdoc = await readJSON('data/fb-forms.json', {});
  fdoc.forms = fdoc.forms || {};
  st.forms = st.forms || {};
  let fchanged = false;
  for (const id of Object.keys(FORMS)) {
    const f = fdoc.forms[id];
    if (!f) { st.forms[id] = 'nu e în listă'; continue; }
    if (f.offerId === offer.id) { st.forms[id] = st.forms[id] && /legat/.test(st.forms[id]) ? st.forms[id] : 'legat de ' + offer.id; continue; }
    if (f.offerId) { st.forms[id] = 'are altă ofertă, aleasă de mână: ' + f.offerId; continue; }
    f.offerId = offer.id;
    delete f.noDetect;
    f.detected = null;
    if (!f.location) f.location = FORMS[id];
    fchanged = true;
    st.forms[id] = 'legat de ' + offer.id + ' ' + nowISO();
  }
  if (fchanged) await writeJSON('data/fb-forms.json', fdoc);

  // 4. the leads that came in before: the message once Meta approved it for her clinic's number
  const leads = (await readJSON('data/leads.json', [])) || [];
  const mine = leads.filter((l) => l && formOf(l) && sinceOf(l) >= FROM && !/^aparate\b/i.test(String(l.interest || '')));
  let open = 0;
  for (const l of mine) {
    const k = String(l.id).slice(0, 8), s = st.leads[k] || {};
    if (s.sent || s.had || (s.tries || 0) >= 3) continue;
    if (welcomed(l, sinceOf(l))) { st.leads[k] = Object.assign(s, { had: true }); continue; }
    const city = l.location ? cityOf(l.location) : FORMS[String(formOf(l).id)];
    const n = (cfg.numbers || {})[city] || {};
    if (!WT.approvedFor(t, n.wabaId)) { open++; st.leads[k] = Object.assign(s, { waiting: 'mesajul nu e încă aprobat pentru ' + city }); continue; }
    // her interest still the form's name (she came in before the form had its offer): the offer, as a new lead of it has
    if (l.interest !== offer.title) {
      const all = (await readJSON('data/leads.json', [])) || [];
      const x = all.find((y) => y && y.id === l.id);
      if (x && x.interest !== offer.title && (!x.interest || /laba/i.test(String(x.interest)))) { x.interest = offer.title; await writeJSON('data/leads.json', all); }
    }
    try {
      const r = await require('./workflows').welcome(Object.assign({}, l, { interest: offer.title }), { source: 'facebook' });
      st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, at: nowISO(), sent: r.sent || 0, ids: r.ids || [], why: r.sent ? '' : r.why || 'nu a plecat', waiting: undefined });
      if (!r.sent) open++;
    } catch (e) { open++; st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, error: String(e.message).slice(0, 160) }); }
    await writeJSON(KEY, st);
  }

  // done: the message approved in both numbers, both forms tied, no lead left waiting; or past UNTIL
  const linked = Object.keys(FORMS).every((id) => /^legat|^are altă/.test(st.forms[id] || ''));
  st.checkedAt = nowISO();
  if ((WT.overall(t) === 'APPROVED' && linked && !open) || Date.now() > Date.parse(UNTIL)) st.done = st.checkedAt;
  await writeJSON(KEY, st);
  return { done: !!st.done, template: st.template.overall, open };
}

module.exports = { run, KEY, OFFER, FORMS };
