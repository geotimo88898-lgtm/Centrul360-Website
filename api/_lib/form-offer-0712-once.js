// Once (7.12): the two new double-chin forms of 7.12 (Timișoara, Arad; ads-once FORM_SG_TM / FORM_SG_AR) were registered with
// the offer id 'hifu-gusa-1sedinta', which is not in Oferte (the live HIFU Gușă offer is 'seed-hifu-gusa-1sedinta'), so their
// leads came in with no offer and no welcome message. Each is tied here to the live offer, only while it still has the wrong id
// (a choice made by hand stays). Run by the minute clock (api/leads-tick.js) and the hourly one until done; the result in
// data/form-offer-0712-once.json (ids and offers only).
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/form-offer-0712-once.json';
const WRONG = 'hifu-gusa-1sedinta', RIGHT = 'seed-hifu-gusa-1sedinta';
const FORMS = ['2062860607595462', '2987449834946161'];

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  const doc = await readJSON('data/fb-forms.json', {});
  doc.forms = doc.forms || {};
  const out = {};
  let changed = false;
  for (const id of FORMS) {
    const f = doc.forms[id];
    if (!f) { out[id] = 'nu e în listă'; continue; }
    if (f.offerId !== WRONG) { out[id] = 'are deja oferta: ' + (f.offerId || '-'); continue; }
    f.offerId = RIGHT; delete f.noDetect; f.detected = null; changed = true;
    out[id] = WRONG + ' → ' + RIGHT;
  }
  if (changed) await writeJSON('data/fb-forms.json', doc);
  await writeJSON(KEY, { done: true, at: new Date().toISOString(), forms: out });
  return { done: true, forms: out };
}

module.exports = { run, KEY, FORMS };
