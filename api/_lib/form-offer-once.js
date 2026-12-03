// Once (3.12, the forms audit): three new forms made today from the HIFU gușă forms for other offers (epilare laser Full
// Body in Timișoara, HIFU laba gâștei in Timișoara and Arad) were registered with the gușă form's offer (api/_lib/fb-form-
// copy.js gave a copy its source's offer). Their leads would have come in as HIFU Gușă, with the gușă welcome message.
// Each is tied here to the offer its own name says (fb-form-copy resolveOffer), or to none (noDetect: its leads keep the
// form's name, no guessed offer), only while it still has the inherited offer (or none): a choice made by hand stays.
// Run by the minute clock (api/leads-tick.js) until done; the result in data/form-offer-once.json (ids and offers only).
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/form-offer-once.json';
const FORMS = ['2897897367258806', '1422835826597323', '4450331578562312'];

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  const doc = await readJSON('data/fb-forms.json', {});
  doc.forms = doc.forms || {};
  const FC = require('./fb-form-copy');
  const out = {};
  let changed = false, waiting = false;
  for (const id of FORMS) {
    const f = doc.forms[id];
    if (!f) { out[id] = 'nu e încă în listă'; waiting = true; continue; }
    const parent = f.copyOf ? doc.forms[f.copyOf] || {} : {};
    if (f.offerId && f.offerId !== parent.offerId) { out[id] = 'are deja oferta ei: ' + f.offerId; continue; }
    if (!f.offerId && f.noDetect) { out[id] = 'fără ofertă (deja hotărât)'; continue; }
    const r = await FC.resolveOffer({ readJSON, writeJSON }, f.name, f.location);
    const was = f.offerId || '';
    f.offerId = r.id || '';
    if (r.id) delete f.noDetect; else f.noDetect = true;
    f.detected = null;
    changed = true;
    out[id] = (was || '-') + ' → ' + (r.id ? r.id + ' (' + r.title + ')' : 'nicio ofertă în Oferte (leadul păstrează numele formularului)');
  }
  if (changed) await writeJSON('data/fb-forms.json', doc);
  // a form never registered (deleted on the Page) does not keep the clock busy: given up after two days
  const done = !waiting || Date.now() > Date.parse('2026-12-06T00:00:00Z');
  if (changed || done || !st.at || Date.now() - Date.parse(st.at) > 3600e3) await writeJSON(KEY, { done, at: new Date().toISOString(), forms: out });
  return { done, forms: out };
}

module.exports = { run, KEY, FORMS };
