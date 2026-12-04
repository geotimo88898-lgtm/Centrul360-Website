// The fast recovery message (the owner, 4.12: „mesaj rapid, fără apeluri, WhatsApp automat”): she reached the online payment
// with her phone (the cart, a held hour, an offer, a treatment), and 15 to 30 minutes after her last sign of life it is still
// not paid, not booked at the clinic and her phone got no recovery message that day → ONE WhatsApp from her clinic's number,
// an approved template with a button to her saved checkout (the same order, the same price: /api/pay-go?w=, the win-back's
// page). In the quiet hours (from quietFrom to quietTo, Romania; 21:00 to 9:00 unless the switch says otherwise) it waits for
// quietTo, like the first recovery message. Its text waits for the owner's OK: OFF until he switches it on
// (data/pay-recovery-fast.json { on: true }); meanwhile the minute clock makes the template and sends it to Meta for approval.
//   „Ți-am păstrat prețul … până azi la 23:59” is true: an order keeps the price it was made with (api/_lib/pay.js createOrder),
//   its link opens it again when the clock let it go (api/_lib/pay.js reopen), with no end of its own.
// Never twice to a phone in a day, across both recovery messages (api/_lib/pay-recovery.js): the same log (data/pay-recovery.json,
// a send here is written there too), the same per-order mark (order.recovery), the same per-phone lock, and the win-back's
// messages of that day (api/_lib/pay-winback.js) count too. The same guards as the first message before sending: myPOS asked word
// for word, any payment of her sum in the last hour, her other orders, a booking of hers, money of hers in Încasări.
//   data/pay-recovery-fast.json { on, quietFrom, quietTo, video, at }   (video: an mp4 in the store, for the variant with a video
//   header, made only once a video is there: the cosmetician's clip, to come)
const crypto = require('crypto');
const { readJSON, writeJSON } = require('./store');
const R = require('./pay-recovery');

const SWITCH = 'data/pay-recovery-fast.json';
const KINDS = ['shop', 'hold', 'offer', 'treatment'];
const AFTER = 15 * 60e3, WINDOW = 15 * 60e3, MAX_AGE = 24 * 3600e3;
const SITE = 'https://www.centrul360.com';
const BODY = 'Bună, {prenume}! 💛 Sunt de la Centrul360 {locatie}. Am văzut că ți-ai ales {serviciu}, dar plata nu s-a finalizat. Ți-am păstrat prețul de {suma} lei până azi la 23:59. Termini plata în 30 de secunde, de aici 👇 Dacă te-a încurcat ceva la card, răspunde-mi aici și te ajut eu pe loc.';
const BUTTON = { type: 'URL', text: 'Finalizez plata', url: SITE + '/api/pay-go?w={{1}}', example: SITE + '/api/pay-go?w=C360-mwyo047577dbb70c.AbCdEfGh12345678' };
const TPL = { purpose: 'pay-recovery-fast', label: 'Plata site neterminata, pret pastrat', category: 'MARKETING', footer: 'Centrul360', body: BODY, button: BUTTON };
// the same, with a short video on top (made only when the switch names the video)
const TPL_VIDEO = Object.assign({}, TPL, { purpose: 'pay-recovery-fast-video', label: 'Plata site neterminata, pret pastrat, video', headerType: 'VIDEO' });

const nowISO = () => new Date().toISOString();
const p9 = R.p9;
const dayRO = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
const roHour = (ms) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', hour: '2-digit', hour12: false }).format(new Date(ms))) % 24;
const what = (o) => String(o.title || 'comanda ta').replace(/^(Comandă online|Tratament online|Ofertă|Avans)\s*[·:]\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'comanda ta';
const sum = (n) => Math.round(Number(n) || 0).toLocaleString('ro-RO');
// her clinic's city, as the message says it („Sunt de la Centrul360 Arad”)
const cityWord = (c) => (c === 'Arad' || c === 'Timișoara' ? c : 'Timișoara');

// ---- the switch: off unless the file says on
async function settings() {
  const d = (await readJSON(SWITCH, null).catch(() => null)) || {};
  const h = (v, dflt) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 24 && v !== '' && v != null ? Number(v) : dflt);
  return { on: d.on === true, quietFrom: h(d.quietFrom, 21), quietTo: h(d.quietTo, 9), video: typeof d.video === 'string' && /^[\w./-]{3,200}\.mp4$/.test(d.video) ? d.video : '' };
}
async function setOn(v, more) {
  const d = Object.assign((await readJSON(SWITCH, null).catch(() => null)) || {}, { on: !!v, at: nowISO() });
  if (more && more.quietFrom != null) d.quietFrom = Number(more.quietFrom);
  if (more && more.quietTo != null) d.quietTo = Number(more.quietTo);
  if (more && more.video !== undefined) d.video = String(more.video || '');
  await writeJSON(SWITCH, d, { quiet: true });
  return settings();
}
const quietOf = (s) => (ms) => { const hr = roHour(ms); return s.quietFrom > s.quietTo ? hr >= s.quietFrom || hr < s.quietTo : hr >= s.quietFrom && hr < s.quietTo; };
// when it is due: 15 minutes after her last sign of life; in the quiet hours, at their end
function dueAt(last, s) {
  const quiet = quietOf(s);
  let t = last + AFTER;
  for (let i = 0; i < 80 && quiet(t); i++) t = Math.ceil((t + 1) / (15 * 60e3)) * 15 * 60e3;
  return t;
}

// ---- the template (made once in our list, sent to Meta for approval in both clinics' accounts, its state read back)
// Made by hand, not with the editor's rules: {suma} is not one of the editor's words (WT.VARS); its example is WT.SAMPLE.suma
function make(def, samplePath) {
  const map = [], body = def.body.replace(/\{(\w+)\}/g, (x, k) => (['prenume', 'locatie', 'serviciu', 'suma'].includes(k) ? (map.push(k), '{{' + map.length + '}}') : x));
  return Object.assign({ id: def.purpose + '-' + crypto.randomUUID().slice(0, 6), purpose: def.purpose, label: def.label, name: '', category: def.category, language: 'ro',
    header: '', headerType: def.headerType || '', body, map, footer: def.footer, buttons: [{ type: 'URL', text: def.button.text, url: def.button.url, example: def.button.example }], meta: {}, updatedAt: nowISO() },
  samplePath ? { samplePath } : {});
}
const memo = {};
async function template(force, def) {
  def = def || TPL;
  const s = def === TPL_VIDEO ? await settings() : null;
  if (def === TPL_VIDEO && !s.video) return { state: 'fără video' }; // never a video template without its video
  const mk = def.purpose;
  if (!force && memo[mk] && Date.now() - memo[mk].at < 60e3) return memo[mk].v;
  const WT = require('./wa-templates');
  const d = await WT.load();
  let t = d.templates.find((x) => x.purpose === def.purpose);
  let changed = false;
  if (!t) { t = make(def, s && s.video); d.templates.push(t); changed = true; }
  let st = WT.overall(t);
  if (st === 'PENDING' && (force || !d.syncedAt || Date.now() - Date.parse(d.syncedAt) > 15 * 60e3)) { await WT.sync(d).catch(() => null); changed = true; t = d.templates.find((x) => x.purpose === def.purpose); st = WT.overall(t); }
  let sentNow = '';
  if (st === 'DRAFT' || st === 'REJECTED' || Object.keys(t.meta || {}).length < (await WT.accounts()).list.length) {
    const r = await WT.submit(d, t.id).catch((e) => ({ error: e.message }));
    if (!r.error || r.partial) changed = true;
    sentNow = r.error ? 'eroare: ' + r.error : 'trimis la Meta';
    st = WT.overall(t);
  }
  if (changed) await WT.save(d);
  const v = { state: st, sentNow, name: t.name, accounts: Object.values(t.meta || {}).map((x) => ({ status: x.status, reason: x.reason || undefined })), t };
  memo[mk] = { at: Date.now(), v };
  return v;
}
// what she reads (for the chat line in Mesaje and the admin): the text with her words in it
const textOf = (vars) => BODY.replace('{prenume}', vars.prenume).replace('{locatie}', vars.locatie).replace('{serviciu}', vars.serviciu).replace('{suma}', vars.suma);

// ---- the orders due now (dry: what would happen, nothing sent or written). P: api/_lib/pay.js. deps (tests): { now, send,
// template, transactions, words }
async function run(P, opts) {
  opts = opts || {};
  const deps = opts.deps || {}, dry = !!opts.dry, now = deps.now || Date.now();
  const s = deps.settings || await settings();
  const quiet = quietOf(s);
  const W = require('./pay-winback');
  const open = (await readJSON('data/pay-open.json', [])) || [];
  const out = { due: 0, sent: 0, skipped: 0, waiting: 0, dry, items: [] };
  const cands = open.filter((it) => now - Date.parse(it.at) >= AFTER && now - Date.parse(it.at) < MAX_AGE).slice(-40);
  const item = (o, x) => out.items.push(Object.assign({ id: o.id, kind: o.kind }, x));
  let tpl = null, wdoc = null;
  for (const it of cands) {
    let { data: o } = await P.readOrder(it.id);
    if (!o || o.status !== 'open' || !KINDS.includes(o.kind) || o.test || o.recovery || !o.phone || o.provider !== 'requests' || o.probable || o.failWhy || Number(o.partsPaid) > 0) continue;
    const due = dueAt(P.lastActivity(o), s);
    if (now < due) continue;
    const skip = async (why) => { out.skipped++; item(o, { skip: why }); if (!dry) await P.markRecovery(o.id, { skipped: why, fast: true, at: nowISO() }, true); };
    // (15 to 30 minutes after her last sign of life; held by the quiet hours: the first half hour after they end)
    const late = due - P.lastActivity(o) > AFTER + 60e3 ? 2 * WINDOW : WINDOW;
    if (now > due + late) { await skip('prea_tarziu'); continue; }
    const k = p9(o.phone);
    if (k === '700000000' || k.length < 9) { await skip('numar_test'); continue; }
    // one recovery message a day per phone, across both messages and the win-back
    const log = (await readJSON(R.LOG, {})) || {};
    if ((log.sent || []).some((x) => x.p9 === k && (now - Date.parse(x.at) < 24 * 3600e3 || dayRO(Date.parse(x.at)) === dayRO(now)))) { await skip('azi'); continue; }
    if (!wdoc) wdoc = await W.load();
    if (W.sentDay(wdoc, o.phone) === dayRO(now)) { await skip('azi_winback'); continue; }
    if (quiet(now)) { out.waiting++; item(o, { wait: 'ora_' + s.quietTo }); continue; }
    out.due++;
    if (!tpl) {
      tpl = deps.template ? await deps.template() : null;
      if (!tpl && s.video) { const v = await template(false, TPL_VIDEO).catch(() => null); if (v && v.state === 'APPROVED') tpl = Object.assign({ video: s.video }, v); }
      if (!tpl) tpl = await template().catch((e) => ({ state: 'eroare: ' + e.message }));
    }
    if (tpl.state !== 'APPROVED') { out.waiting++; item(o, { wait: 'sablon_' + String(tpl.state).toLowerCase() }); continue; }
    // ---- right before the message: everything asked again; any doubt → not now (the next minute asks again)
    let rq;
    try { rq = deps.words ? await deps.words(o) : await P.requestWords(o); } catch (e) { out.waiting++; item(o, { wait: 'mypos_eroare' }); continue; }
    if ((rq.words || []).some((w) => !R.NOT_PAID.includes(w))) {
      if ((rq.words || []).includes('Paid') && !dry) await P.check(o.id, o.key).catch(() => null);
      out.waiting++; item(o, { wait: 'mypos_' + rq.words.join('_').toLowerCase() }); continue;
    }
    let seen;
    try { seen = await R.moneySeen(o, now, deps); } catch (e) { out.waiting++; item(o, { wait: 'tranzactii_eroare' }); continue; }
    if (seen) { out.waiting++; item(o, { wait: 'suma_vazuta' }); continue; }
    o = (await P.readOrder(o.id)).data;
    if (!o || o.status !== 'open' || o.test || o.recovery || o.failWhy) { item({ id: it.id, kind: '' }, { wait: 'schimbata' }); continue; }
    const done = await R.otherwiseDone(P, o, now);
    if (done) { await skip(done); continue; }
    if (dry) { item(o, { would: 'send', city: o.city }); continue; }
    // ---- the locks: the order (both messages share its mark), the phone for the day (both messages share them)
    const token = crypto.randomUUID();
    if (!(await P.markRecovery(o.id, { state: 'sending', fast: true, at: nowISO(), by: token }, true))) { item(o, { wait: 'blocat' }); continue; }
    const back = (await P.readOrder(o.id)).data;
    if (!back || !back.recovery || back.recovery.by !== token) { item(o, { wait: 'blocat' }); continue; }
    const store = require('./store');
    let lock = true;
    try {
      lock = await store.createOnce('locks/pay-recovery/' + k + '-' + Math.floor(now / (24 * 3600e3)) + '.txt', o.id);
      if (lock) lock = await store.createOnce('locks/pay-msg/' + k + '-' + dayRO(now) + '.txt', o.id);
    } catch (e) { lock = false; }
    if (!lock) { await P.markRecovery(o.id, { state: 'skipped', skipped: 'azi', fast: true, at: nowISO() }); out.skipped++; item(o, { skip: 'azi' }); continue; }
    const vars = { prenume: R.first(o.name), locatie: cityWord(o.city), serviciu: what(o), suma: sum(o.amount) };
    const w = W.wOf(o.id);
    const x = await (deps.send ? deps.send(o, vars, w) : sendNow(o, vars, w, tpl));
    await P.markRecovery(o.id, { state: x.sent ? 'sent' : 'failed', fast: true, at: nowISO(), city: x.city || o.city, error: x.sent ? undefined : String(x.error || '').slice(0, 160), msgId: x.id || undefined });
    // the shared log (the first recovery message reads it: never a second one that day)
    const log2 = (await readJSON(R.LOG, {})) || {};
    log2.sent = (log2.sent || []).filter((y) => now - Date.parse(y.at) < 7 * 864e5);
    log2.counts = log2.counts || { sent: 0, skipped: 0, failed: 0 };
    if (x.sent) { out.sent++; log2.sent.push({ p9: k, at: nowISO(), id: o.id, fast: true }); log2.counts.sent = log2.sent.length; log2.fast = (Number(log2.fast) || 0) + 1; }
    else log2.counts.failed = (Number(log2.counts.failed) || 0) + 1;
    await writeJSON(R.LOG, log2, { quiet: true });
    if (x.sent) await P.trace(o.id, o.key, 'recovery', 'fast-sent').catch(() => null);
    item(o, { sent: !!x.sent, error: x.sent ? undefined : String(x.error || '').slice(0, 80) });
  }
  return out;
}
// the message: the approved template (the video one when it is there and approved), from her clinic's number, the button to her
// saved checkout
async function sendNow(o, vars, w, tpl) {
  const WA = require('./whatsapp'), WT = require('./wa-templates');
  const cfg = await WA.loadConfig(), ready = WA.readyNumbers(cfg);
  const city = ready.includes(o.city) ? o.city : ready[0];
  const n = city && cfg.numbers[city];
  if (!n || !WT.approvedFor(tpl.t, n.wabaId)) return { sent: false, error: 'șablonul nu e aprobat pentru ' + (city || 'niciun număr'), city };
  const x = await WA.sendWhatsApp({ phone: o.phone, template: (tpl.t.meta[n.wabaId] || {}).name || tpl.t.name, language: 'ro', params: tpl.t.map.map((k) => vars[k] || '-'), from: city,
    buttonUrl: { index: 0, text: w }, ...(tpl.video ? { headerVideoPath: tpl.video } : {}) });
  if (x.sent) await R.logChat(o.phone, x.fromCity || city, o.name, textOf(vars) + '\n[Buton: Finalizez plata]', x.id, o.id);
  return { sent: !!x.sent, error: x.error, id: x.id, city: x.fromCity || city };
}

async function status() {
  const s = await settings();
  const t = await template().catch((e) => ({ state: 'eroare: ' + e.message }));
  const v = s.video ? await template(false, TPL_VIDEO).catch((e) => ({ state: 'eroare: ' + e.message })) : { state: 'fără video' };
  const log = (await readJSON(R.LOG, {})) || {};
  return { on: s.on, quietFrom: s.quietFrom, quietTo: s.quietTo, template: { state: t.state, sentNow: t.sentNow || undefined, name: t.name, accounts: t.accounts }, video: { state: v.state, name: v.name },
    sent: Number(log.fast) || 0, text: BODY, button: BUTTON.text };
}

module.exports = { SWITCH, TPL, TPL_VIDEO, BODY, settings, setOn, dueAt, template, run, status, textOf };
