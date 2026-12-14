// Once (14.12, George: the old winner „ARAD · elimină complet ridurile fine în 15 min · 290 → 179 RON” restarted, with a
// form of its own, „ai grijă la formulare și la mesajele de lead nou”): like o145-msg-once.js, once:
//   1. the offer „HIFU · Riduri fine · Arad” in Oferte (HIFU on the eyes' zone, 179 lei instead of 290, Arad only), kept off
//      the site (site: false) and off the ads' feed (ads: false)
//   2. its new-lead message (the owner's words of the 145 one, this price, the Arad number), sent to Meta, its status read back
//   3. the form the ads job makes for it (formSite offerId hifu-ochi-ar-179, „HIFU Riduri fine 179 · Arad · formular”) tied to
//      the offer, in case the job's own tie did not hold
//   4. a lead of that form that came in before Meta approved the message gets it once approved (workflows.welcome, never twice)
// Run by the minute clock (api/leads-tick.js) until done; the state in data/o179-msg-once.json (ids, statuses, reasons only).
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/o179-msg-once.json';
const FROM = '2026-12-14T19:00:00Z'; // the form is made 14.12 evening
const UNTIL = '2026-12-24T00:00:00Z'; // waiting for Meta past this: given up (the state says why)
const NAME = /Riduri fine 179/i;
const OFFER = {
  id: 'hifu-ochi-ar-179', key: 'hifu-ochi-ar-179', title: 'HIFU · Riduri fine · Arad', description: 'O ședință de HIFU pe zona ochilor, pentru ridurile fine, în Arad.',
  priceNew: 179, priceOld: 290, category: 'faciale', featured: false, imageKey: 'concern-riduri', active: true, order: 32, site: false,
  ads: false, locations: ['arad'], short: 'HIFU Ochi', adName: 'HIFU riduri fine Arad',
  mechanic: 'o ședință de HIFU pe zona ochilor', dreamOutcome: '',
  mechanism: 'ultrasunete focalizate (HIFU) pe zona ochilor', objections: ['fără ace', 'fără operație', '15 minute'],
  zones: ['riduri fine', 'zona ochilor'], notes: 'Reclama veche reluată de George pe 14.12 („ARAD · elimină complet ridurile fine în 15 min”), cu formularul ei. Doar Arad. Nu e pe site (site: false).',
};
const LABEL = 'Lead nou · ' + OFFER.title;
const TEXT = 'Bună {prenume}! 👋 Mai avem câteva locuri disponibile săptămâna aceasta la oferta HIFU pentru ridurile fine din jurul ochilor, la 179 LEI, în loc de 290 LEI, la clinica noastră din Arad. 🔥\n\nCa să îți verificăm disponibilitatea, apasă mai jos și te sunăm noi. ❤️';
const BUTTONS = [{ type: 'QUICK_REPLY', text: 'Arad' }];
const CITIES = ['Arad'];

const nowISO = () => new Date().toISOString();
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

  // 2. its new-lead message, sent to Meta for the Arad number (again on the next tick if Meta did not take it)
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
  if (WT.overall(t) === 'DRAFT') {
    const s = await WT.submit(d, t.id, CITIES);
    dirty = true;
    st.submitError = s.error ? String(s.error).slice(0, 300) : '';
    if (!s.error || s.partial) st.submittedAt = st.submittedAt || nowISO();
  } else if (WT.overall(t) !== 'APPROVED' && (!d.syncedAt || Date.now() - Date.parse(d.syncedAt) > 2 * 60e3)) {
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

  // 3. its form(s): the one the ads job makes (offerId set by the job, or found by its name) tied to the offer
  const fdoc = await readJSON('data/fb-forms.json', {});
  fdoc.forms = fdoc.forms || {};
  st.forms = st.forms || {};
  let fchanged = false;
  const mineIds = Object.keys(fdoc.forms).filter((id) => { const f = fdoc.forms[id] || {}; return f.offerId === offer.id || NAME.test(String(f.name || '')); });
  for (const id of mineIds) {
    const f = fdoc.forms[id];
    if (f.offerId === offer.id) { st.forms[id] = st.forms[id] && /legat/.test(st.forms[id]) ? st.forms[id] : 'legat de ' + offer.id; continue; }
    if (f.offerId) { st.forms[id] = 'are altă ofertă, aleasă de mână: ' + f.offerId; continue; }
    f.offerId = offer.id;
    delete f.noDetect;
    f.detected = null;
    if (!f.location) f.location = 'Arad';
    fchanged = true;
    st.forms[id] = 'legat de ' + offer.id + ' ' + nowISO();
  }
  if (fchanged) await writeJSON('data/fb-forms.json', fdoc);
  const FORMS = new Set(mineIds);
  const formOf = (l) => (l.forms || []).filter((f) => f && FORMS.has(String(f.id))).slice(-1)[0] || null;
  const sinceOf = (l) => { const f = formOf(l); return String((f && (f.sentAt || f.at)) || l.createdAt || ''); };

  // 4. the leads that came in before: the message once Meta approved it for the Arad number
  const leads = (await readJSON('data/leads.json', [])) || [];
  const mine = leads.filter((l) => l && formOf(l) && sinceOf(l) >= FROM);
  let open = 0;
  for (const l of mine) {
    const k = String(l.id).slice(0, 8), s = st.leads[k] || {};
    if (s.sent || s.had || (s.tries || 0) >= 3) continue;
    if (welcomed(l, sinceOf(l))) { st.leads[k] = Object.assign(s, { had: true }); continue; }
    const n = (cfg.numbers || {}).Arad || {};
    if (!WT.approvedFor(t, n.wabaId)) { open++; st.leads[k] = Object.assign(s, { waiting: 'mesajul nu e încă aprobat pentru Arad' }); continue; }
    if (l.interest !== offer.title) {
      const all = (await readJSON('data/leads.json', [])) || [];
      const x = all.find((y) => y && y.id === l.id);
      if (x && x.interest !== offer.title && (!x.interest || /riduri|179/i.test(String(x.interest)))) { x.interest = offer.title; await writeJSON('data/leads.json', all); }
    }
    try {
      const r = await require('./workflows').welcome(Object.assign({}, l, { interest: offer.title }), { source: 'facebook' });
      st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, at: nowISO(), sent: r.sent || 0, ids: r.ids || [], why: r.sent ? '' : r.why || 'nu a plecat', waiting: undefined });
      if (!r.sent) open++;
    } catch (e) { open++; st.leads[k] = Object.assign(s, { tries: (s.tries || 0) + 1, error: String(e.message).slice(0, 160) }); }
    await writeJSON(KEY, st);
  }

  // done: the message approved, the form tied, no lead left waiting; or past UNTIL
  const linked = mineIds.length > 0 && mineIds.every((id) => /^legat|^are altă/.test(st.forms[id] || ''));
  st.checkedAt = nowISO();
  if ((WT.overall(t) === 'APPROVED' && linked && !open) || Date.now() > Date.parse(UNTIL)) st.done = st.checkedAt;
  await writeJSON(KEY, st);
  return { done: !!st.done, template: st.template.overall, open };
}

module.exports = { run, KEY };
