// The fast recovery message (the owner, 4.12: „mesaj rapid, fără apeluri, WhatsApp automat”): she reached the online payment
// with her phone (the cart, a held hour, an offer, a treatment), and 15 to 30 minutes after her last sign of life it is still
// not paid, not booked at the clinic and her phone got no recovery message that day → ONE WhatsApp from her clinic's number,
// an approved template with a button to her saved checkout (the same order, the same price: /api/pay-go?w=, the win-back's
// page). In the quiet hours (from quietFrom to quietTo, Romania; 21:00 to 9:00 unless the switch says otherwise) it waits for
// quietTo, like the first recovery message.
// ON since the owner's OK (4.12 ~12:15), with the facial massage gift in its text (TPL, its own template: sent only once Meta
// approved it in her clinic's account; never the first text without the gift, TPL_OLD). A switch file written before his OK
// (no v: 2) counts as on; one written after it (setOn, v: 2) is obeyed.
//   The gift is the win-back's own (api/_lib/pay-winback.js): a message sent here is written in its list (data/pay-winback.json
//   sent, by: 'rapid'), so a payment of her phone the same day (Romania, the text says „azi”) gets the gift on the order, in
//   her booking's note and at the desk (onPaid), her saved checkout shows the massage „Gratuit”, Admin → Site shows the message.
//   „Ți-am păstrat prețul … până diseară” is true: an order keeps the price it was made with (api/_lib/pay.js createOrder),
//   its link opens it again when the clock let it go (api/_lib/pay.js reopen), with no end of its own.
//   The orders whose 15-30 minutes passed before it could send (switched off, its template not approved yet: readyAt, the first
//   minute it was on with the template approved) get it then, while younger than a day (MAX_AGE), outside the quiet hours.
// Never twice to a phone in a day, across both recovery messages (api/_lib/pay-recovery.js): the same log (data/pay-recovery.json,
// a send here is written there too), the same per-order mark (order.recovery), the same per-phone lock, and the win-back's
// messages of that day (api/_lib/pay-winback.js) count too. The same guards as the first message before sending: myPOS asked word
// for word, any payment of her sum in the last hour, her other orders, a booking of hers, money of hers in Încasări.
//   data/pay-recovery-fast.json { on, v, quietFrom, quietTo, video, at, readyAt }   (video: an mp4 in the store, for the variant with a video
//   header, made only once a video is there: the cosmetician's clip, to come)
const crypto = require('crypto');
const { readJSON, writeJSON } = require('./store');
const R = require('./pay-recovery');

const SWITCH = 'data/pay-recovery-fast.json';
const KINDS = ['shop', 'hold', 'offer', 'treatment'];
const AFTER = 15 * 60e3, WINDOW = 15 * 60e3, MAX_AGE = 24 * 3600e3;
const SITE = 'https://www.centrul360.com';
// the owner's text (4.12 ~12:15), with the facial massage gift
const BODY = 'Bună, {prenume}! Sunt de la Centrul360 {locatie} 😊 Am văzut că ai vrut să-ți rezervi {serviciu}, dar plata nu s-a terminat.\n\n' +
  'Ți-am păstrat prețul de {suma} lei până diseară. Și dacă finalizezi azi, îți facem cadou un masaj facial la prima vizită 🎁\n\n' +
  'Poți termina de aici, durează câteva secunde 👇\nDacă te-a încurcat ceva la plată, scrie-mi și te ajut.';
const BUTTON = { type: 'URL', text: 'Finalizez plata', url: SITE + '/api/pay-go?w={{1}}', example: SITE + '/api/pay-go?w=C360-mwyo047577dbb70c.AbCdEfGh12345678' };
// with the gift's picture on top (the owner, 4.12: brand_asset/wa-offers/cadou-masaj-facial.jpg, kept in the store for Meta and
// for each message); if Meta refuses it, the same text without the picture (TPL_TEXT) goes instead
const PIC = '/brand_asset/wa-offers/cadou-masaj-facial.jpg';
const TPL = { purpose: 'pay-recovery-fast-gift', label: 'Plata site neterminata, masaj facial cadou, rapid', category: 'MARKETING', footer: 'Centrul360', body: BODY, button: BUTTON, headerType: 'IMAGE', pic: PIC, once: true };
const TPL_TEXT = { purpose: 'pay-recovery-fast-gift-text', label: 'Plata site neterminata, masaj facial cadou, rapid, text', category: 'MARKETING', footer: 'Centrul360', body: BODY, button: BUTTON, once: true };
// the first text, without the gift (made and sent to Meta before his OK): never sent any more
const TPL_OLD = { purpose: 'pay-recovery-fast', label: 'Plata site neterminata, pret pastrat', category: 'MARKETING', footer: 'Centrul360', button: BUTTON,
  body: 'Bună, {prenume}! 💛 Sunt de la Centrul360 {locatie}. Am văzut că ți-ai ales {serviciu}, dar plata nu s-a finalizat. Ți-am păstrat prețul de {suma} lei până azi la 23:59. Termini plata în 30 de secunde, de aici 👇 Dacă te-a încurcat ceva la card, răspunde-mi aici și te ajut eu pe loc.' };
// the same, with a short video on top (made only when the switch names the video)
const TPL_VIDEO = Object.assign({}, TPL_TEXT, { purpose: 'pay-recovery-fast-gift-video', label: 'Plata site neterminata, masaj facial cadou, rapid, video', headerType: 'VIDEO' });

const nowISO = () => new Date().toISOString();
const p9 = R.p9;
const dayRO = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms));
const roHour = (ms) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', hour: '2-digit', hour12: false }).format(new Date(ms))) % 24;
const what = (o) => String(o.title || 'comanda ta').replace(/^(Comandă online|Tratament online|Ofertă|Avans)\s*[·:]\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'comanda ta';
const sum = (n) => Math.round(Number(n) || 0).toLocaleString('ro-RO');
// her clinic's city, as the message says it („Sunt de la Centrul360 Arad”)
const cityWord = (c) => (c === 'Arad' || c === 'Timișoara' ? c : 'Timișoara');

// ---- the switch: on since the owner's OK (4.12); a switch written after it (v: 2) is obeyed
async function settings() {
  const d = (await readJSON(SWITCH, null).catch(() => null)) || {};
  const h = (v, dflt) => (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) <= 24 && v !== '' && v != null ? Number(v) : dflt);
  return { on: Number(d.v) >= 2 ? d.on === true : true, quietFrom: h(d.quietFrom, 21), quietTo: h(d.quietTo, 9), video: typeof d.video === 'string' && /^[\w./-]{3,200}\.mp4$/.test(d.video) ? d.video : '',
    readyAt: Number(d.v) >= 2 && d.readyAt ? String(d.readyAt) : '' };
}
async function setOn(v, more) {
  const was = await settings();
  const d = Object.assign((await readJSON(SWITCH, null).catch(() => null)) || {}, { on: !!v, v: 2, at: nowISO() });
  // switched on again: the orders missed while it was off get it (readyAt made again by the next run)
  if (!!v && !was.on) d.readyAt = '';
  else if (Number(d.v) >= 2 && was.readyAt) d.readyAt = was.readyAt;
  if (more && more.quietFrom != null) d.quietFrom = Number(more.quietFrom);
  if (more && more.quietTo != null) d.quietTo = Number(more.quietTo);
  if (more && more.video !== undefined) d.video = String(more.video || '');
  await writeJSON(SWITCH, d, { quiet: true });
  return settings();
}
// the first minute it could send (on, its template approved): the orders whose window ended before it get it then
async function markReady(ms) {
  const d = (await readJSON(SWITCH, null).catch(() => null)) || {};
  if (Number(d.v) >= 2 && d.readyAt) return d.readyAt;
  Object.assign(d, { v: 2, on: Number(d.v) >= 2 ? d.on === true : true, readyAt: new Date(ms).toISOString() });
  if (!d.at) d.at = nowISO();
  await writeJSON(SWITCH, d, { quiet: true });
  return d.readyAt;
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
  samplePath ? { samplePath } : {}, samplePath && def.headerType === 'IMAGE' ? { headerImagePath: samplePath, pic: def.pic } : {});
}
// the picture from the site into the store (Meta reviews it; each message carries it): its store path, '' when not there yet
async function picToStore(def) {
  for (const host of ['https://www.centrul360.com', 'https://admin.centrul360.com']) {
    const r = await fetch(host + def.pic).catch(() => null);
    const b = r && r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    if (b && b.length > 1000 && b.length < 5e6 && b[0] === 0xff && b[1] === 0xd8) {
      const p = 'wa-media/tpl-' + def.purpose + '-' + Date.now().toString(36) + '.jpg';
      await require('./store').writeBinary(p, b, 'image/jpeg');
      return p;
    }
  }
  return '';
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
  if (!t) {
    let sample = s && s.video;
    if (def.headerType === 'IMAGE') { sample = await picToStore(def); if (!sample) return { state: 'fără poză' }; } // the picture first
    t = make(def, sample); d.templates.push(t); changed = true;
  }
  let st = WT.overall(t);
  if (st === 'PENDING' && (force || !d.syncedAt || Date.now() - Date.parse(d.syncedAt) > 15 * 60e3)) { await WT.sync(d).catch(() => null); changed = true; t = d.templates.find((x) => x.purpose === def.purpose); st = WT.overall(t); }
  let sentNow = '';
  // (the gift's templates: refused by Meta, not sent again as they are: the text-only one goes instead, active())
  if (!(def.once && st === 'REJECTED') && (st === 'DRAFT' || st === 'REJECTED' || Object.keys(t.meta || {}).length < (await WT.accounts()).list.length)) {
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
// the template the messages use: the gift's, with its picture; the same text without it once Meta refused the picture one
async function active(force) {
  const im = await template(force, TPL).catch((e) => ({ state: 'eroare: ' + e.message }));
  if (im.state !== 'REJECTED') return Object.assign({ variant: 'poza' }, im);
  const tx = await template(force, TPL_TEXT).catch((e) => ({ state: 'eroare: ' + e.message }));
  return Object.assign({ variant: 'text', imageRejected: im.accounts }, tx);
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
  // only the gift's template (the video one when its video is there and it is approved); never the first text
  const getTpl = async () => {
    if (!tpl) {
      tpl = deps.template ? await deps.template() : null;
      if (!tpl && s.video) { const v = await template(false, TPL_VIDEO).catch(() => null); if (v && v.state === 'APPROVED') tpl = Object.assign({ video: s.video }, v); }
      if (!tpl) tpl = await active();
    }
    return tpl;
  };
  // readyAt: the first minute it was on with its template approved (an order whose window ended before it gets it now)
  const rs = s.readyAt || (deps.settings ? (await settings()).readyAt : '');
  let readyAt = rs ? Date.parse(rs) : 0;
  if (!readyAt && cands.length) {
    if ((await getTpl()).state === 'APPROVED') { readyAt = now; if (!dry) await markReady(now).catch(() => null); }
    else readyAt = Infinity;
  }
  out.readyAt = Number.isFinite(readyAt) && readyAt ? new Date(readyAt).toISOString() : '';
  for (const it of cands) {
    let { data: o } = await P.readOrder(it.id);
    if (!o || o.status !== 'open' || !KINDS.includes(o.kind) || o.test || o.recovery || !o.phone || o.provider !== 'requests' || o.probable || o.failWhy || Number(o.partsPaid) > 0) continue;
    const due = dueAt(P.lastActivity(o), s);
    if (now < due) continue;
    const skip = async (why) => { out.skipped++; item(o, { skip: why }); if (!dry) await P.markRecovery(o.id, { skipped: why, fast: true, at: nowISO() }, true); };
    // (15 to 30 minutes after her last sign of life; held by the quiet hours: the first half hour after they end)
    const late = due - P.lastActivity(o) > AFTER + 60e3 ? 2 * WINDOW : WINDOW;
    // (its window ended while it could not send: switched off, or the template waiting for Meta → it goes now)
    if (now > due + late && due + late >= readyAt) { await skip('prea_tarziu'); continue; }
    const k = p9(o.phone);
    if (k === '700000000' || k.length < 9) { await skip('numar_test'); continue; }
    // one recovery message a day per phone, across both messages and the win-back
    const log = (await readJSON(R.LOG, {})) || {};
    if ((log.sent || []).some((x) => x.p9 === k && (now - Date.parse(x.at) < 24 * 3600e3 || dayRO(Date.parse(x.at)) === dayRO(now)))) { await skip('azi'); continue; }
    if (!wdoc) wdoc = await W.load();
    if (W.sentDay(wdoc, o.phone) === dayRO(now)) { await skip('azi_winback'); continue; }
    if (quiet(now)) { out.waiting++; item(o, { wait: 'ora_' + s.quietTo }); continue; }
    out.due++;
    await getTpl();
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
    await record(P, o, k, x, now);
    if (x.sent) { out.sent++; wdoc = null; }
    item(o, { sent: !!x.sent, error: x.sent ? undefined : String(x.error || '').slice(0, 80) });
  }
  return out;
}
// after a message: the order's mark, the shared log (the first recovery message reads it: never a second one that day), the
// order's trace, and the gift: written in the win-back's list (its onPaid gives the massage to a payment of her phone the same day)
async function record(P, o, k, x, now, more) {
  await P.markRecovery(o.id, Object.assign({ state: x.sent ? 'sent' : 'failed', fast: true, at: nowISO(), city: x.city || o.city, error: x.sent ? undefined : String(x.error || '').slice(0, 160), msgId: x.id || undefined }, more || {}));
  const log2 = (await readJSON(R.LOG, {})) || {};
  log2.sent = (log2.sent || []).filter((y) => now - Date.parse(y.at) < 7 * 864e5);
  log2.counts = log2.counts || { sent: 0, skipped: 0, failed: 0 };
  if (x.sent) { log2.sent.push(Object.assign({ p9: k, at: nowISO(), id: o.id, fast: true }, more || {})); log2.counts.sent = log2.sent.length; log2.fast = (Number(log2.fast) || 0) + 1; }
  else log2.counts.failed = (Number(log2.counts.failed) || 0) + 1;
  await writeJSON(R.LOG, log2, { quiet: true });
  if (!x.sent) return;
  await P.trace(o.id, o.key, 'recovery', more && more.backlog ? 'fast-sent-backlog' : 'fast-sent').catch(() => null);
  const W = require('./pay-winback');
  const wd = await W.load();
  wd.sent.push({ p9: k, id: o.id, at: nowISO(), city: x.city || o.city || '', msgId: x.id || '', by: 'rapid' });
  await writeJSON(W.KEY, wd, { quiet: true });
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
    buttonUrl: { index: 0, text: w }, ...(tpl.video ? { headerVideoPath: tpl.video } : WT.imageOf(tpl.t) ? { headerImagePath: WT.imageOf(tpl.t) } : {}) });
  if (x.sent) await R.logChat(o.phone, x.fromCity || city, o.name, (WT.imageOf(tpl.t) && !tpl.video ? '[Poză: Cadou, masaj facial]\n' : '') + textOf(vars) + '\n[Buton: Finalizez plata]', x.id, o.id);
  return { sent: !!x.sent, error: x.error, id: x.id, city: x.fromCity || city };
}

// ---- the carts left before the owner's OK (4.12 ~12:15, „trimite la coșurile abandonate ce au fost până acum și de acum
// încolo”): ONCE, the gift message to each phone with an unfinished site order of the 7 days before his OK (her newest one),
// once the template is approved, outside the quiet hours, a few each minute (api/pay-tick.js). Never: a test order or number,
// a phone with a paid order since that order, a booking (made since, or from today on), money in Încasări since, a newer order
// after his OK (the minute flow's), a recovery or win-back message in the last 24 hours, myPOS not sure it is unpaid, the
// win-back's left-out order (EXCLUDE_ORDERS, George 27.11). Logged with order ids and counts only.
//   data/pay-recovery-fast-backlog.json { startedAt, done, doneAt, items: { [orderId]: { r, at, tries? } }, counts }
const BACKLOG = 'data/pay-recovery-fast-backlog.json';
const OK_AT = '2026-12-04T10:15:00Z', BACK_FROM = '2026-11-27T10:15:00Z', PER_TICK = 6;
const UNPAID = ['open', 'expired', 'failed'];
async function backlogList(P, now) {
  const idx = ((await readJSON(P.INDEX, [])) || []).filter((x) => x && String(x.at || '') >= BACK_FROM);
  const orders = [];
  for (let i = 0; i < idx.length; i += 16) {
    const part = await Promise.all(idx.slice(i, i + 16).map((x) => P.readOrder(x.id).then((r) => r.data, () => null)));
    part.forEach((o) => { if (o && !o.test && o.kind !== 'test') orders.push(o); });
  }
  const byPhone = new Map();
  for (const o of orders) { const k = p9(o.phone); if (!k) continue; if (!byPhone.has(k)) byPhone.set(k, []); byPhone.get(k).push(o); }
  const W = require('./pay-winback');
  const out = [];
  for (const [k, list] of byPhone) {
    const unpaid = list.filter((o) => UNPAID.includes(o.status) && KINDS.includes(o.kind) && Number(o.amount) >= 1).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
    if (!unpaid.length) continue;
    const o = unpaid[0], from = Date.parse(o.createdAt) || 0;
    const why = k.length < 9 || k === '700000000' ? 'numar_test'
      : (W.EXCLUDE_ORDERS || []).some((id) => list.some((x) => x.id === id)) ? 'exclusa_de_george'
      : String(o.createdAt || '') > OK_AT ? 'dupa_ok'
      : list.some((x) => x.status === 'paid' && Math.max(Date.parse(x.createdAt) || 0, Date.parse(x.paidAt) || 0) >= from - 60e3) ? 'a_platit'
      : ['double', 'partial', 'clinic'].includes(o.failWhy) || Number(o.partsPaid) > 0 ? 'plata_' + (o.failWhy || 'partiala')
      : o.probable ? 'probabil_platit' : '';
    out.push({ k, o, why });
  }
  return out;
}
async function backlog(P, opts) {
  opts = opts || {};
  const deps = opts.deps || {}, dry = !!opts.dry, now = deps.now || Date.now();
  const st = Object.assign({ items: {}, counts: {} }, (await readJSON(BACKLOG, null)) || {});
  if (st.done) return { done: true, doneAt: st.doneAt, counts: st.counts };
  const s = deps.settings || await settings();
  if (!s.on) return { wait: 'oprit' };
  if (quietOf(s)(now)) return { wait: 'ora_' + s.quietTo };
  const tpl = deps.template ? await deps.template() : await active();
  if (tpl.state !== 'APPROVED') return { wait: 'sablon_' + String(tpl.state).toLowerCase() };
  if (!st.startedAt && !dry) st.startedAt = nowISO();
  const W = require('./pay-winback'), store = require('./store');
  const list = await backlogList(P, now);
  const appts = (await readJSON('data/appointments.json', [])) || [], sales = (await readJSON('data/sales.json', [])) || [];
  const today = dayRO(now);
  const out = { dry, sent: 0, items: [] };
  const put = (id, r) => { out.items.push({ id: id, r }); if (!dry) st.items[id] = Object.assign({ r, at: nowISO() }, st.items[id] && st.items[id].tries ? { tries: st.items[id].tries } : {}); };
  const wait = (id, r) => { out.items.push({ id: id, wait: r }); if (!dry) { const t = ((st.items[id] && st.items[id].tries) || 0) + 1; st.items[id] = t >= 15 ? { r: 'nesigur_' + r, at: nowISO(), tries: t } : { wait: r, tries: t }; } };
  let sends = 0;
  for (const { k, o: o0, why } of list) {
    let o = o0;
    if (st.items[o.id] && st.items[o.id].r) continue;
    if (why) { put(o.id, why); continue; }
    const from = Date.parse(o.createdAt) || 0;
    if (appts.some((a) => a && p9(a.clientPhone) === k && !['anulata', 'concediu'].includes(a.status) && ((Date.parse(a.createdAt || a.updatedAt || '') || 0) >= from - 60e3 || String(a.date || '') >= today))) { put(o.id, 'programare'); continue; }
    if ((Array.isArray(sales) ? sales : []).some((x) => x && p9(x.clientPhone) === k && (Date.parse(x.createdAt) || 0) >= from - 60e3)) { put(o.id, 'incasare'); continue; }
    const log = (await readJSON(R.LOG, {})) || {};
    if ((log.sent || []).some((x) => x.p9 === k && (now - Date.parse(x.at) < 24 * 3600e3 || dayRO(Date.parse(x.at)) === today))) { put(o.id, 'mesaj_24h'); continue; }
    const wd = await W.load();
    if ((wd.sent || []).some((x) => x && x.p9 === k && (now - Date.parse(x.at) < 24 * 3600e3 || dayRO(Date.parse(x.at)) === today))) { put(o.id, 'winback_24h'); continue; }
    if (sends >= PER_TICK) { out.items.push({ id: o.id, wait: 'minutul_urmator' }); continue; }
    // myPOS word for word, the money of the last hour, her other ways (a newer order, her hour booked, a booking, Încasări)
    let rq;
    try { rq = deps.words ? await deps.words(o) : await P.requestWords(o); } catch (e) { wait(o.id, 'mypos_eroare'); continue; }
    if ((rq.words || []).some((w) => !R.NOT_PAID.includes(w))) {
      if ((rq.words || []).includes('Paid') && !dry) { await P.check(o.id, o.key).catch(() => null); put(o.id, 'platit_in_mypos'); continue; }
      wait(o.id, 'mypos_' + rq.words.join('_').toLowerCase()); continue;
    }
    let seen;
    try { seen = await R.moneySeen(o, now, deps); } catch (e) { wait(o.id, 'tranzactii_eroare'); continue; }
    if (seen) { wait(o.id, 'suma_vazuta'); continue; }
    o = (await P.readOrder(o.id)).data;
    if (!o || !UNPAID.includes(o.status) || o.probable) { put(o0.id, 'schimbata'); continue; }
    const done = await R.otherwiseDone(P, o, now);
    if (done) { put(o.id, done); continue; }
    if (dry) { out.items.push({ id: o.id, would: 'send' }); continue; }
    // the locks: once ever for this phone here, the phone's day (the minute flow and the first message share them)
    let lock = true;
    try {
      lock = await store.createOnce('locks/pay-fast-backlog/' + k + '.txt', o.id);
      if (lock) lock = await store.createOnce('locks/pay-recovery/' + k + '-' + Math.floor(now / (24 * 3600e3)) + '.txt', o.id);
      if (lock) lock = await store.createOnce('locks/pay-msg/' + k + '-' + today + '.txt', o.id);
    } catch (e) { lock = false; }
    if (!lock) { put(o.id, 'blocat_azi'); continue; }
    sends++;
    const vars = { prenume: R.first(o.name), locatie: cityWord(o.city), serviciu: what(o), suma: sum(o.amount) };
    const x = await (deps.send ? deps.send(o, vars, W.wOf(o.id)) : sendNow(o, vars, W.wOf(o.id), tpl));
    await record(P, o, k, x, now, { backlog: true });
    if (x.sent) out.sent++;
    put(o.id, x.sent ? 'trimis' : 'eroare');
  }
  if (!dry) {
    const all = Object.values(st.items);
    st.counts = all.reduce((c, v) => { const r = v.r || 'asteapta'; const key = r === 'trimis' || r === 'eroare' || r === 'asteapta' ? r : 'sarit_' + r; c[key] = (c[key] || 0) + 1; return c; }, {});
    st.counts.phones = list.length;
    if (!out.items.some((x) => x.wait) && list.every((r) => st.items[r.o.id] && st.items[r.o.id].r)) { st.done = true; st.doneAt = nowISO(); }
    st.at = nowISO();
    await writeJSON(BACKLOG, st, { quiet: true });
  }
  return Object.assign(out, { done: !!st.done, counts: st.counts });
}

async function status() {
  const s = await settings();
  const t = await active().catch((e) => ({ state: 'eroare: ' + e.message }));
  const v = s.video ? await template(false, TPL_VIDEO).catch((e) => ({ state: 'eroare: ' + e.message })) : { state: 'fără video' };
  const log = (await readJSON(R.LOG, {})) || {};
  const today = dayRO(Date.now());
  return { on: s.on, quietFrom: s.quietFrom, quietTo: s.quietTo, readyAt: s.readyAt, template: { state: t.state, variant: t.variant, imageRejected: t.imageRejected, sentNow: t.sentNow || undefined, name: t.name, accounts: t.accounts }, video: { state: v.state, name: v.name },
    backlog: await readJSON(BACKLOG, null).then((b) => (b ? { done: !!b.done, doneAt: b.doneAt || '', startedAt: b.startedAt || '', counts: b.counts || {} } : null), () => null),
    sent: Number(log.fast) || 0, sentToday: (log.sent || []).filter((x) => x.fast && dayRO(Date.parse(x.at)) === today).length, text: BODY, button: BUTTON.text };
}

module.exports = { SWITCH, TPL, TPL_TEXT, TPL_OLD, TPL_VIDEO, PIC, BODY, settings, setOn, dueAt, template, active, run, backlog, BACKLOG, status, textOf };
