// The owner's second channel for every lead (George, 3.12: „să fiu anunțat mereu de fiecare lead”; that evening two leads
// rang on no phone of his): besides the push (api/_lib/push.js), one WhatsApp from the clinic's number to the owner's own
// number, the one in his account (Contul meu → telefon; the admin accounts named George and the shared admin login).
// A message the clinic writes first needs a template approved by Meta: made here once (UTILITY, hidden from the team's
// list of templates), sent to Meta for approval and read back from the automations' clock; until Meta approves it nothing
// goes on WhatsApp and the push stays the only channel (the report says so: /api/claude-report?what=leads).
// Once per lead and submission and number (a lead read twice does not write twice). Never throws.
//   data/owner-alert.json { log: [{ at, lead (8 characters), sent, why }] }   (no name, no phone)
const { readJSON, writeJSON } = require('./store');

const LOG = 'data/owner-alert.json';
const TPL = { purpose: 'owner-lead', label: 'Alerta lead nou pentru proprietar', category: 'UTILITY', footer: 'Centrul360',
  body: 'Lead nou pentru {interes} în {locatie}. Nume: {nume}. Telefon: {telefon}. Îl găsești în portal, la Pipeline.' };
const p9 = (p) => String(p || '').replace(/\D/g, '').slice(-9);

// the template: made once, sent to Meta (every number's account), its state read back now and then
let memo = { at: 0, v: null };
async function template(force) {
  if (!force && memo.at && Date.now() - memo.at < 10 * 60e3) return memo.v;
  const WT = require('./wa-templates');
  const d = await WT.load();
  let t = d.templates.find((x) => x.purpose === TPL.purpose);
  let changed = false;
  if (!t) {
    const c = WT.clean({ label: TPL.label, category: TPL.category, body: TPL.body, footer: TPL.footer, buttons: [] });
    if (c.error) return { state: 'eroare: ' + c.error };
    t = Object.assign(c.t, { id: 'owner-lead-' + require('crypto').randomUUID().slice(0, 6), purpose: TPL.purpose, hidden: true });
    d.templates.push(t); changed = true;
  }
  let st = WT.overall(t);
  if (st === 'PENDING' && (!d.syncedAt || Date.now() - Date.parse(d.syncedAt) > 15 * 60e3)) { await WT.sync(d).catch(() => null); changed = true; t = d.templates.find((x) => x.purpose === TPL.purpose); st = WT.overall(t); }
  let sentNow = '';
  if (st === 'DRAFT' || st === 'REJECTED' || Object.keys(t.meta || {}).length < (await WT.accounts()).list.length) {
    const s = await WT.submit(d, t.id).catch((e) => ({ error: e.message }));
    if (!s.error || s.partial) changed = true;
    sentNow = s.error ? 'eroare: ' + s.error : 'trimis la Meta';
    st = WT.overall(t);
  }
  if (changed) await WT.save(d);
  const v = { state: st, sentNow, accounts: Object.values(t.meta || {}).map((m) => ({ status: m.status, reason: m.reason || undefined })), id: t.id };
  memo = { at: Date.now(), v };
  return v;
}

// the owner's numbers: his admin accounts (by name, _lib/notify.js ownerIds) and the shared admin login's profile, each once
async function ownerPhones() {
  const N = require('./notify');
  const ids = new Set(await N.ownerIds({ readJSON, writeJSON }).catch(() => ['admin']));
  ids.add('admin');
  const emps = (await readJSON('data/employees.json', [])) || [];
  const admin = (await readJSON('data/admin-profile.json', {})) || {};
  const out = [];
  ids.forEach((id) => {
    const ph = id === 'admin' ? admin.phone : ((emps.find((e) => e && e.id === id && e.active !== false) || {}).phone);
    if (p9(ph).length === 9 && !out.some((x) => p9(x) === p9(ph))) out.push(String(ph));
  });
  return out;
}

async function note(entry) {
  try {
    const d = (await readJSON(LOG, {})) || {};
    d.log = [Object.assign({ at: new Date().toISOString() }, entry)].concat(d.log || []).slice(0, 100);
    await writeJSON(LOG, d, { quiet: true });
  } catch (e) { console.error('owner-alert log:', e.message); }
}

// one lead (new or back): the WhatsApp to the owner's number(s). returning: she filled a form again. deps (tests): { send }
async function leadAlert(lead, returning, deps) {
  try {
    if (!lead || !lead.id) return { sent: 0 };
    const cfg = await readJSON('data/owner-alert-settings.json', {}).catch(() => ({}));
    // OFF (George, 3.12 seara: „nu-mi trimite notificările pe WhatsApp, că le primesc pe normal”): the push alone; on again
    // only with data/owner-alert-settings.json { whatsapp: true }
    if (!cfg || cfg.whatsapp !== true) return { sent: 0, why: 'oprit' };
    const phones = await ownerPhones();
    if (!phones.length) { await note({ lead: String(lead.id).slice(0, 8), sent: 0, why: 'fără numărul proprietarului (Contul meu → telefon)' }); return { sent: 0, why: 'no_phone' }; }
    const WF = require('./workflows'), WT = require('./wa-templates'), WA = require('./whatsapp');
    const t = deps && deps.template ? deps.template : await template();
    if (!t || t.state !== 'APPROVED') { await note({ lead: String(lead.id).slice(0, 8), sent: 0, why: 'șablonul nu e aprobat de Meta încă (' + ((t && t.state) || '?') + ')' }); return { sent: 0, why: 'template' }; }
    const wa = deps && deps.wa ? deps.wa : { tpls: (await WT.load()).templates, cfg: await WA.loadConfig() };
    const settings = (await WF.loadDoc()).settings || {};
    const v = WF.vars({ lead: Object.assign({}, lead, { interest: (lead.interest || 'tratament') + (returning ? ' (a revenit)' : '') }) }, settings);
    const when = (((lead.forms || []).slice(-1)[0] || {}).sentAt) || lead.createdAt || '';
    let sent = 0, why = '';
    for (const ph of phones) {
      const send = () => (deps && deps.send ? deps.send(t.id, lead.location, ph, v) : WF.sendTemplate(wa, t.id, lead.location || 'Timișoara', ph, v, { nolog: true }));
      const r = await WF.sendOnce('owner-lead|' + lead.id + '|' + when + '|' + (returning ? 'again' : 'new') + '|' + p9(ph), send);
      if (r.dup) continue;
      if (r.sent) sent++; else why = r.why || 'nu a plecat';
    }
    await note({ lead: String(lead.id).slice(0, 8), sent, why: why || undefined });
    return { sent, why };
  } catch (err) { console.error('owner-alert:', err.message); return { sent: 0, why: err.message }; }
}

module.exports = { template, leadAlert, ownerPhones, LOG, TPL };
