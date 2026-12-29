// The legal withdrawal from what was bought online (George, 29.12: „o politică de returnare foarte bună, care să ne apere și să
// fie corectă legal”; OUG 34/2014 art. 11^1, in force since 19.06.2026): the page /retragere takes it in two steps, the server
// saves it (api/garantie.js, kind 'retragere') and the client gets at once its confirmation of receipt on WhatsApp: what she
// asked, with the date and the hour. The template is made once here and sent to Meta for approval (run, on the clock); until Meta approves it the team is told to write to her by hand.
const crypto = require('crypto');

const PURPOSE = 'retragere-confirmare';
const BODY = 'Bună, {prenume}! Am primit cererea ta de retragere din contract.\n\nCe ai cumpărat: {serviciu}\nTrimisă pe: {data}, ora {ora}\nNumărul cererii: {cod}\n\nÎți returnăm banii pe cardul cu care ai plătit, în cel mult 14 zile de la această dată. Păstrează mesajul ca dovadă.';
const WORDS = ['prenume', 'serviciu', 'data', 'ora', 'cod'];
const TERM_DAYS = 14;

// the moment as the client reads it, in Romania's hour
function moment(iso) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { data: p.day + '.' + p.month + '.' + p.year, ora: p.hour + ':' + p.minute };
}
const dueBy = (iso) => moment(new Date(Date.parse(iso) + TERM_DAYS * 864e5).toISOString()).data;
const code = (id) => 'R' + String(id).replace(/-/g, '').slice(0, 6).toUpperCase();
const oneLine = (s, n) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

function make() {
  const map = [], body = BODY.replace(/\{(\w+)\}/g, (x, k) => (WORDS.includes(k) ? (map.push(k), '{{' + map.length + '}}') : x));
  return { id: PURPOSE + '-' + crypto.randomUUID().slice(0, 6), purpose: PURPOSE, label: 'Retragere · Confirmarea cererii', name: '', category: 'UTILITY', language: 'ro',
    header: '', headerType: '', body, map, footer: 'Centrul360', buttons: [], meta: {}, updatedAt: new Date().toISOString() };
}

// the template in our list and at Meta: made and sent when missing, its state read back while it waits
async function ensure() {
  const WT = require('./wa-templates');
  const d = await WT.load();
  let t = d.templates.find((x) => x.purpose === PURPOSE), changed = false;
  if (!t) { t = make(); d.templates.push(t); changed = true; }
  let st = WT.overall(t);
  if (st === 'PENDING' && (!d.syncedAt || Date.now() - Date.parse(d.syncedAt) > 15 * 60e3)) { await WT.sync(d).catch(() => null); changed = true; t = d.templates.find((x) => x.purpose === PURPOSE) || t; st = WT.overall(t); }
  if (st === 'DRAFT') { const r = await WT.submit(d, t.id).catch((e) => ({ error: e.message })); changed = changed || !r.error || !!r.partial; st = WT.overall(t); }
  if (changed) await WT.save(d);
  return { state: st, t, templates: d.templates };
}

// the confirmation of receipt → { sent } | { why }
async function confirm(row) {
  const x = await ensure();
  if (x.state !== 'APPROVED') return { why: 'șablonul de confirmare nu e încă aprobat de Meta' };
  const WF = require('./workflows');
  const cfg = await require('./whatsapp').loadConfig();
  const m = moment(row.at);
  const r = await WF.sendOnce('retragere|' + row.id, () => WF.sendTemplate({ tpls: x.templates, cfg }, x.t.id, row.city, row.phone,
    { prenume: WF.firstName(row.name), serviciu: oneLine(row.package, 160), data: m.data, ora: m.ora, cod: code(row.id) }));
  return r && r.sent ? { sent: true } : { why: (r && r.why) || 'netrimis' };
}

// the clock (api/_lib/ads-once.js): the template made and followed until Meta approves it, before the first request comes
let ready = false;
async function run() { if (ready) return; const x = await ensure(); ready = x.state === 'APPROVED'; }

module.exports = { run, PURPOSE, BODY, TERM_DAYS, moment, dueBy, code, make, ensure, confirm };
