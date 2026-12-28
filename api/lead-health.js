// GET /api/lead-health?days=3, the owner (portal session) or the Creative app server to server (CREATIVE_SSO_SECRET):
// how the leads and the automatic WhatsApp messages did over the last days, in counts and reasons only, never a name or a
// phone (the owner, 8.11: „verifică toate mesajele de lead nou și reamintire se trimit bine”).
//   leads: where the new ones are in the Pipeline, by source; the welcome message (sent / why not)
//   welcome: per ads offer and city, whether its new-lead template is approved by Meta for that city's number
//   reminders: the booking flows (on / off, their templates' approval per city) and what their runs did
//   delivery: per template, Meta's statuses of the messages sent (sent, delivered, read, failed and why)
//   ?wa=1: also the template messages one by one, newest first (time, template, status, why), no name or phone
//   ?voice=1: the voice notes' transcription (Gemini) works, in length and time only
//   ?sources=1&days=N: where the site's bookings, payments, leads and card orders come from, counts and lei per source
//   ?sources=paid&days=N: the paid checkout orders one by one, where each came from (page, first visit, app), no name or phone

const crypto = require('crypto');
const { readJSON } = require('./_lib/store');
const { getSession } = require('./_lib/auth');
const { loadOffers } = require('./_lib/offers');
const WT = require('./_lib/wa-templates');
const WA = require('./_lib/whatsapp');

function fromCreative(req) {
  const secret = process.env.CREATIVE_SSO_SECRET || '';
  const header = String((req.headers && req.headers.authorization) || '');
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!secret || !token) return false;
  const a = crypto.createHash('sha256').update(token).digest();
  const b = crypto.createHash('sha256').update(secret).digest();
  return crypto.timingSafeEqual(a, b);
}
const inc = (o, k, n) => { o[k] = (o[k] || 0) + (n || 1); };
const PHONE = /\+?\d[\d\s.-]{6,}\d/g; // never a phone in the answer
const CITIES = ['Timișoara', 'Arad'];
const cityOfLoc = (l) => (/arad/i.test(l) ? 'Arad' : 'Timișoara');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = getSession(req);
  if (!fromCreative(req) && !(session && session.role === 'admin')) { res.status(401).json({ error: 'unauthorized' }); return; }
  // POST ?regulament=1 { name, dataUrl }: a new version of the internal regulation, uploaded for the owner when he asks
  // (18.11); the same path as Meniu → Regulament intern → Versiune nouă (api/portal-regulament.js)
  // POST ?fastcash=templates { campaign, steps }: the owner's Fast Cash WhatsApp campaign made into templates and sent to Meta
  // (api/_lib/fastcash.js); GET ?fastcash=status: Meta's answers; GET ?fastcash=kpi: the campaign's numbers (counts only).
  if (req.query && req.query.fastcash) {
    const FC = require('./_lib/fastcash');
    // ?fastcash=pic&label=<template label>: the picture an existing template sends (to match the campaign's look to it)
    if (req.query.fastcash === 'pic') {
      const d = await WT.load(); const t = d.templates.find((x) => x.label === String(req.query.label || ''));
      const path = WT.imageOf(t); const buf = path ? await require('./_lib/store').readBinary(path) : null;
      if (!buf) { res.status(404).json({ error: 'no_picture', labels: d.templates.filter((x) => WT.imageOf(x)).map((x) => x.label) }); return; }
      res.setHeader('Content-Type', 'image/jpeg'); res.status(200).send(buf); return;
    }
    // ?fastcash=kpi: the campaign's numbers (api/_lib/fc-campaign.js), counts only, never a name or a phone
    if (req.query.fastcash === 'kpi') {
      const C = require('./_lib/fc-campaign');
      const agg = await C.kpi(req.query.fresh ? 0 : 120e3);
      const seats = {}; Object.keys(agg.seats || {}).forEach((c) => { const x = agg.seats[c]; seats[c] = { paid: x.paid, left: x.left, bonusGiven: (x.bonus || []).length }; });
      res.status(200).json(Object.assign({ ok: true, name: C.NAME, now: new Date().toISOString() }, agg, { seats })); return;
    }
    const r = req.method === 'POST' && req.query.fastcash === 'templates' ? await FC.templates(req.body || {}) : await FC.status();
    res.status(r.error ? 400 : 200).json(r);
    return;
  }
  // ?leadfilter=…: the lead filter (api/_lib/leadfilter.js), the owner's offer ladder in the Facebook forms. Counts only.
  //   GET  kpi | dryrun (the forms' payloads, nothing sent) | status (the templates' answers from Meta)
  //   POST content { packages, messages } | images { items } | templates { submit? } | forms { confirm: true, city?, zone? }
  if (req.query && req.query.leadfilter) {
    const LF = require('./_lib/leadfilter');
    const a = String(req.query.leadfilter);
    // ?leadfilter=recent: the last lead-filter leads, what each chose and from which ad (no name, no phone), for Claude
    if (a === 'recent') {
      const all = await readJSON('data/leads.json', []);
      const rows = (all || []).filter((l) => l && l.lf).sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt))).slice(0, Math.min(200, Number(req.query.n) || 50))
        .map((l) => ({ id: l.id, at: l.createdAt, city: l.location, zone: l.lf.zoneLabel || l.lf.zone, problem: l.lf.problemLabel, when: l.lf.whenLabel, tier: l.lf.tier, pack: l.lf.packName,
          ad: (((l.forms || []).slice(-1)[0]) || {}).ad || '', stage: l.stageId || '', messaged: !!(l.lfSent || (l.lf && l.lf.sentAt)), waNote: String((((l.activities || []).filter((y) => y && y.author === 'WhatsApp automat').slice(-1)[0]) || {}).text || '').replace(/\d{6,}/g, '…').slice(0, 200), test: /test/i.test(String(l.name || '')) }));
      res.status(200).json({ ok: true, n: rows.length, leads: rows });
      return;
    }
    let r;
    if (req.method === 'GET' && a === 'kpi') r = Object.assign({ ok: true }, await LF.kpi());
    else if (req.method === 'GET' && a === 'dryrun') r = await LF.dryRun();
    else if (req.method === 'POST' && a === 'resend') r = await LF.resend(String(req.query.id || ''));
    else if (req.method === 'GET' && a === 'tests') r = await LF.tests();
    else if (req.method === 'POST' && a === 'test') r = await LF.testForms();
    else if (req.method === 'GET' && a === 'status') {
      const d = await WT.load(); await WT.sync(d).catch(() => null); await WT.save(d);
      r = { ok: true, templates: d.templates.filter((t) => t.leadfilter).map((t) => ({ label: t.label, name: t.name, status: WT.overall(t), reason: Object.values(t.meta || {}).map((m) => m.reason).filter(Boolean)[0] || '' })) };
    }
    else if (req.method === 'POST' && a === 'content') r = await LF.saveContent(req.body || {});
    else if (req.method === 'POST' && a === 'images') r = await LF.saveImages(req.body || {});
    else if (req.method === 'POST' && a === 'templates') r = await LF.templates(req.body || {});
    else if (req.method === 'POST' && a === 'forms') r = req.body && req.body.confirm === true ? await LF.makeForms(req.body) : { error: 'confirm_required' };
    else r = { error: 'bad_action' };
    res.status(r.error ? 400 : 200).json(r);
    return;
  }
  // ?cardlinks=1: the Card de Sărbători's myPOS PayLinks, one per card; POST { 290, 490, 990, 9900 } sets them (9900: the VIP card); the 10% ones (paying online, 22.11): { "9900_online": url } or { "9900": { url, amount: 8910 } } (only https links of
  // mypos.com / mypos.eu; '' clears one), GET reads them (api/_lib/card-sarbatori.js)
  // ?cardembed=1: „Plătesc online” of the Card de Sărbători in the page (the site's myPOS checkout) instead of the PayLinks;
  // GET reads the switch, POST { on: true | false } sets it (api/_lib/card-sarbatori.js data/card-pay.json)
  if (req.query && req.query.cardembed) {
    const C = require('./_lib/card-sarbatori');
    let b = req.body || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    const r = req.method === 'POST' ? await C.setEmbedded(b.on === true, session ? session.employeeId : 'creative') : { embedded: await C.embedded() };
    res.status(200).json(r);
    return;
  }
  // ?cardbf=1: Black Friday of the Card de Sărbători (the owner, 24.11: the 990 card paid online gives 3.000 lei, until
  // Friday 27.11 23:59); GET reads the switch and the window, POST { on: true | false } sets it (api/_lib/card-terms.js,
  // data/card-bf.json; off until the owner confirms)
  if (req.query && req.query.cardbf) {
    const T = require('./_lib/card-terms');
    let b = req.body || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    const r = req.method === 'POST' ? await T.setBf(b.on === true, session ? session.employeeId : 'creative') : Object.assign(await T.bfInfo(), { switch: !!(await T.bfSwitch()).on });
    res.status(200).json(r);
    return;
  }
  if (req.query && req.query.cardlinks) {
    const C = require('./_lib/card-sarbatori');
    let b = req.body || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    const r = req.method === 'POST' ? await C.setLinks(b, session ? session.employeeId : 'creative') : { links: await C.links(), online: Object.fromEntries(Object.entries(await C.onlineLinks()).map(([t, u]) => [t, { link: u, amount: C.discOf(t) }])) };
    res.status(r.error ? 400 : 200).json(r);
    return;
  }
  if (req.method === 'POST' && req.query && req.query.regulament) {
    const r = await require('./portal-regulament').upload({ role: 'admin', employeeId: 'admin' }, req.body || {});
    res.status(r.error ? 400 : 200).json(r);
    return;
  }
  // POST ?costs=1 { month: 'YYYY-MM', lines: { credits, rentTm (€), rentAr (€), laser, accounting, salaries, claude } }:
  // the fixed costs of a month in Echipa → Costuri lunare, when the owner asks Claude to type them (16.11). Only the
  // fixed lines; the variable ones and anything already there stay as they are. The sums travel in the request, never
  // in this code.
  if (req.method === 'POST' && req.query && req.query.costs) {
    const MP = require('./_lib/manager-pay');
    const { writeJSON } = require('./_lib/store');
    const b = req.body || {};
    if (!MP.isMonth(b.month)) { res.status(400).json({ error: 'invalid_month' }); return; }
    const doc = await MP.loadCosts(readJSON);
    const old = doc.months[b.month] && typeof doc.months[b.month] === 'object' ? doc.months[b.month] : {};
    const lines = Object.assign({}, old.lines || {});
    let n = 0;
    MP.LINES.filter((l) => l.kind === 'fixed').forEach((l) => { const v = MP.amount(b.lines && b.lines[l.key]); if (v != null) { lines[l.key] = v; n++; } });
    doc.months[b.month] = Object.assign({}, old, { lines, over: old.over || {}, savedAt: new Date().toISOString(), savedBy: old.savedBy || 'admin' });
    await writeJSON(MP.COSTS_KEY, doc, { quiet: true });
    res.status(200).json({ ok: true, month: b.month, fixedSet: n });
    return;
  }
  // ?verify=1[&month=YYYY-MM]: the clinic's numbers checked twice, counts only (see verifyNumbers below)
  // ?commission=1&month=YYYY-MM: the upsell commission of a month under the old rule (the whole value, in the upsell's
  // month) and under the rule from November 2026 (4% of each payment received, minus the refunds: _lib/commission.js),
  // in total and per cosmetician id, approved and waiting; ids and sums only, never a name. Read only.
  // ?team=1: the team as Echipa has it, read only (the owner, 20.11: „ai tot sistemul la dispoziție”): who has an account,
  // the role, the clinic, active or not, the hours a day; never the pay, the phone or the papers
  // ?fcaudience=1: who a „Fast Cash” WhatsApp offer could go to (the owner, 20.11), counts only, per clinic: clients
  // with a finished visit in the last 6 months, older clients, and the leads of the last 90 days who never came;
  // with a phone, without a test name. Never a name or a number. Read only.
  // POST ?customers=sync: the clinic's own people (clients + the Transformarea 360 list) as a Meta custom audience,
  // hashed (api/_lib/meta-customers.js), to leave them out of the lead filter ads and reach them with the card
  // POST ?pixelshare=1: the site's pixel shared with the connected ad account (api/_lib/pixel-share-new.js); ids only
  if (req.method === 'POST' && req.query && req.query.pixelshare) { res.status(200).json(await require('./_lib/pixel-share-new').run()); return; }
  if (req.query && req.query.customers) {
    const MC = require('./_lib/meta-customers');
    const r = req.method === 'POST' && req.query.customers === 'sync' ? await MC.sync() : { ok: true, audience: await MC.current() };
    res.status(r.error ? 400 : 200).json(r);
    return;
  }
  // ?cardblast=status (GET): the Cardul de Sărbători to the warmest people of the Transformarea list (api/_lib/card-blast.js),
  // counts only; POST ?cardblast=pick&n=250 makes the list (and takes them out of Transformarea), =go sends, =stop stops
  // ?cardkpi=1: Admin → Campanii's „Cardul de Sărbători” view, computed here (counts only in the answer's summary) to see
  // why it fails; the error message, never the data of a person
  // ?pixelstats=1: what the site's pixel (2276074362800484) received per event, per hour, the last ?h hours (counts only),
  // straight from Meta, so the card's funnel (PageView → InitiateCheckout → Purchase) can be checked on Meta's side
  if (req.query && req.query.pixelstats) {
    const { loadConnection } = require('./_lib/facebook');
    const conn = await loadConnection(readJSON);
    const h = Math.min(168, Math.max(1, Number(req.query.h) || 24));
    const since = Math.floor(Date.now() / 1000) - h * 3600;
    const p = new URLSearchParams({ aggregation: 'event', start_time: String(since), access_token: conn.userToken || '' });
    const r = await fetch('https://graph.facebook.com/v25.0/2276074362800484/stats?' + p.toString()).then((x) => x.json()).catch((e) => ({ error: { message: e.message } }));
    if (r.error) { res.status(200).json({ ok: false, error: String(r.error.message || '').slice(0, 200) }); return; }
    const tot = {};
    (r.data || []).forEach((row) => (row.data || []).forEach((d) => { tot[d.value] = (tot[d.value] || 0) + (Number(d.count) || 0); }));
    res.status(200).json({ ok: true, hours: h, events: tot, byHour: (r.data || []).slice(0, 48).map((row) => ({ at: row.start_time, ev: Object.fromEntries((row.data || []).map((d) => [d.value, d.count])) })) });
    return;
  }
  if (req.query && req.query.cardkpi) {
    try {
      const v = await require('./_lib/card-kpi').view({ fresh: true });
      // per wave, counts only: sent, read, answered, orders by state and money (no names, no phones)
      const by = {};
      (v.people || []).forEach((p) => {
        const b = by[p.batch] = by[p.batch] || { list: 0, sent: 0, read: 0, answered: 0, orders: 0, paid: 0, reserved: 0, online: 0, lei: 0 };
        b.list++; if (p.sent) b.sent++; if (p.read) b.read++; if ((p.answers || []).length) b.answered++;
        (p.orders || []).forEach((o) => { b.orders++; if (o.status === 'platit') { b.paid++; b.lei += Number(o.amount) || 0; } else if (o.status === 'rezervat') b.reserved++; else if (o.status === 'asteptare' || o.status === 'lead') b.online++; });
      });
      res.status(200).json({ ok: true, at: v.at, byBatch: by, money: v.money && { campBy: v.money.campBy, all: v.money.all }, stock: v.stock, tracked: v.state && v.state.tracked,
        spend: v.spend, interested: v.interested, lots: (v.lots || []).map((l) => ({ b: l.b, sent: l.stats.sent, delivered: l.stats.delivered, spend: l.stats.spend })) });
    }
    catch (e) { res.status(200).json({ ok: false, error: String(e && e.message || e), stack: String(e && e.stack || '').split('\n').slice(0, 6) }); }
    return;
  }
  // ?optouts=scan: who wrote on WhatsApp since ?since (default the day before) something that reads as „no more offers”
  // (name, the phone's last 3 digits, the words); ?optouts=find&q=Magda: the people by that name who got a campaign message;
  // POST ?optouts=add&phones=07..,07.. : on the no-offers list (api/_lib/optout.js). For the owner, never logged.
  if (req.query && req.query.optouts) {
    const O = require('./_lib/optout');
    const op = String(req.query.optouts);
    if (req.method === 'POST' && op === 'forget') { res.status(200).json(await O.forget(String(req.query.phone || ''), req.query.dry === '1')); return; }
    if (req.method === 'POST' && op === 'add') { res.status(200).json(await O.add(String(req.query.phones || '').split(','), String(req.query.why || 'la cererea ei'))); return; }
    const convos = await readJSON('data/whatsapp-conversations.json', []);
    const off = await O.set();
    const mask = (p) => '…' + O.d9(p).slice(-3);
    if (op === 'find') {
      const q = String(req.query.q || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
      const out = convos.filter((c) => String(c.clientName || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().includes(q)).slice(0, 30)
        .map((c) => ({ name: c.clientName, phone: mask(c.phone), full: c.phone, off: off.has(O.d9(c.phone)), last: ((c.messages || []).filter((m) => m.direction === 'in').slice(-2).map((m) => String(m.text || '').slice(0, 120))) }));
      res.status(200).json({ ok: true, found: out }); return;
    }
    const since = String(req.query.since || new Date(Date.now() - 864e5).toISOString());
    const hits = [];
    convos.forEach((c) => (c.messages || []).forEach((m) => {
      if (m.direction !== 'in' || String(m.timestamp || '') < since) return;
      if (O.isStop(m.text)) hits.push({ name: c.clientName, phone: mask(c.phone), full: c.phone, at: m.timestamp, text: String(m.text || '').slice(0, 160), off: off.has(O.d9(c.phone)) });
    }));
    res.status(200).json({ ok: true, since, hits }); return;
  }
  // POST ?cardpaid=1 { phone, at }: a card paid in myPOS that reached no order (seen by the owner in myPOS): the online
  // payment of that time (±3 min, by the scan's own ref, so it is never matched twice) given to her newest waiting order;
  // her other waiting orders of the same phone closed (no reminders). Counts and ids back, never a name or phone.
  if (req.query && req.query.cardpaid && req.method === 'POST') {
    let b = req.body || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    const C = require('./_lib/card-sarbatori');
    const { writeJSON } = require('./_lib/store');
    const k = String(b.phone || '').replace(/\D/g, '').slice(-9), t = Date.parse(b.at);
    if (k.length !== 9 || !Number.isFinite(t)) { res.status(400).json({ error: 'phone_at' }); return; }
    const s = await C.scanMypos(3);
    if (!s.ok) { res.status(502).json({ error: s.error || 'scan' }); return; }
    const list = await readJSON(C.KEY, []);
    const used = new Set(list.filter((r) => r.match && r.match.ref).map((r) => r.match.ref));
    const mine = list.filter((r) => r && String(r.phone || '').replace(/\D/g, '').slice(-9) === k).sort((a, x) => Date.parse(x.created) - Date.parse(a.created));
    if (mine.some((r) => r.status === 'platit')) { res.status(200).json({ ok: true, already: mine.filter((r) => r.status === 'platit').map((r) => r.id) }); return; }
    const wait = mine.filter((r) => ['asteptare', 'anulat'].includes(r.status) && r.pay === 'online');
    const pays = s.pays.filter((x) => !used.has(x.ref) && Math.abs(Date.parse(x.at) - t) < 3 * 60e3);
    const r = wait.find((x) => pays.some((y) => C.sumOk(x, y.amount)));
    if (!r) { res.status(404).json({ error: 'no_match', orders: wait.map((x) => x.id), pays: pays.map((x) => x.amount) }); return; }
    const pay = pays.find((y) => C.sumOk(r, y.amount));
    const x = await C.confirm(r.id, 'online', { by: 'myPOS', byName: 'myPOS (verificat)', amount: pay.amount, match: { src: pay.src || 'mypos', ref: pay.ref, at: pay.at } });
    // her other waiting orders: closed, no reminders
    const l2 = await readJSON(C.KEY, []);
    const others = l2.filter((y) => y.id !== r.id && String(y.phone || '').replace(/\D/g, '').slice(-9) === k && y.status === 'asteptare');
    others.forEach((y) => { y.status = 'anulat'; y.cancelledBy = 'dublura'; y.cancelledAt = new Date().toISOString(); C.recOf(y).stop = 'paid'; C.mark(y, 'dup', r.id); });
    if (others.length) await writeJSON(C.KEY, l2);
    res.status(200).json({ ok: !!(x && x.row), order: r.id, amount: pay.amount, closed: others.map((y) => y.id), error: x && x.error });
    return;
  }
  // POST ?cardwave=<size>: the waves of the regular cards are <size> each from now, the one of now starting full
  if (req.query && req.query.cardwave && req.method === 'POST') { res.status(200).json(await require('./_lib/card-sarbatori').setWave(req.query.cardwave, 'claude', req.query.left)); return; }
  // POST ?cardtest=purge&id=<card id>: a test card paid for real (the owner's own test, 23.11) taken out of everything:
  // the order, its sale and refund lines in Încasări, its Club row, its card lead. Counts back, never a name or phone.
  if (req.query && req.query.cardtest === 'purge' && req.method === 'POST') {
    const { writeJSON } = require('./_lib/store');
    const C = require('./_lib/card-sarbatori');
    const id = String(req.query.id || '');
    if (!/^[0-9a-f-]{36}$/.test(id)) { res.status(400).json({ error: 'bad_id' }); return; }
    const list = await readJSON(C.KEY, []);
    const r = list.find((x) => x && x.id === id);
    if (!r) { res.status(404).json({ error: 'not_found' }); return; }
    const k = String(r.phone || '').replace(/\D/g, '').slice(-9);
    const codes = (r.cards || []).map((c) => c.code).filter(Boolean);
    await writeJSON(C.KEY, list.filter((x) => x !== r));
    const sales = await readJSON('data/sales.json', []);
    const s2 = sales.filter((x) => !(x && x.cardOrderId === id));
    if (s2.length !== sales.length) await writeJSON('data/sales.json', s2);
    const club = await readJSON(C.CLUB, []).catch(() => []);
    const c2 = club.filter((x) => !(x && (codes.includes(x.code) || (x.source === 'card' && k.length === 9 && String(x.phone || '').replace(/\D/g, '').slice(-9) === k))));
    if (c2.length !== club.length) await writeJSON(C.CLUB, c2);
    const others = list.some((x) => x !== r && k.length === 9 && String(x.phone || '').replace(/\D/g, '').slice(-9) === k);
    const leads = await readJSON('data/leads.json', []);
    const l2 = others ? leads : leads.filter((l) => !(l && k.length === 9 && String(l.phone || '').replace(/\D/g, '').slice(-9) === k && (l.createdBy === 'card-sarbatori' || /card de s/i.test(String(l.interest || '')))));
    if (l2.length !== leads.length) await writeJSON('data/leads.json', l2);
    res.status(200).json({ ok: true, order: 1, sales: sales.length - s2.length, club: club.length - c2.length, leads: leads.length - l2.length });
    return;
  }
  // POST ?cardtest=remove&phone=0700000000: a test order taken out of Carduri for good (only a not-paid one, only that
  // exact phone), with its lead in the Pipeline; counts back
  if (req.query && req.query.cardtest === 'remove' && req.method === 'POST') {
    const { writeJSON } = require('./_lib/store');
    const d9 = (p) => String(p || '').replace(/\D/g, '').slice(-9);
    const k = d9(req.query.phone);
    // &id=<card id>: one test order without a phone (only a not-paid one, that exact id)
    const tid = /^[0-9a-f-]{36}$/.test(String(req.query.id || '')) ? String(req.query.id) : '';
    if (k.length !== 9 && !tid) { res.status(400).json({ error: 'bad_phone' }); return; }
    const C = require('./_lib/card-sarbatori');
    const list = await readJSON(C.KEY, []);
    const keep = list.filter((r) => !(r && r.status !== 'platit' && (tid ? r.id === tid : d9(r.phone) === k)));
    if (keep.length !== list.length) await writeJSON(C.KEY, keep);
    const leads = await readJSON('data/leads.json', []);
    const lk = tid ? leads : leads.filter((l) => !(l && d9(l.phone) === k && /card de s/i.test(String(l.interest || ''))));
    if (lk.length !== leads.length) await writeJSON('data/leads.json', lk);
    res.status(200).json({ ok: true, orders: list.length - keep.length, leads: leads.length - lk.length });
    return;
  }
  // POST ?leadoffers=fix (&dry=1): leads that signed up again for ANOTHER offer before 22.11 show the newest one; the older
  // ones go to interestHistory (the owner, 22.11). Read from their own „A trimis din nou datele … · <oferta>” lines; only
  // offers we know (Admin → Oferte titles, the lead filter, the card). Counts back.
  if (req.query && req.query.leadoffers === 'fix' && req.method === 'POST') {
    const { writeJSON } = require('./_lib/store');
    const offers = await loadOffers(readJSON).catch(() => []);
    const titles = new Set((Array.isArray(offers) ? offers : Object.values(offers || {})).map((o) => o && o.title).filter(Boolean));
    const known = (t) => titles.has(t) || /^Lead filter · /.test(t) || /^Cardul de Sărbători/.test(t);
    const leads = await readJSON('data/leads.json', []);
    let changed = 0;
    leads.forEach((l) => {
      const ret = (l.activities || []).filter((a) => a && a.type === 'returned' && / · /.test(String(a.text || ''))).sort((a, b) => String(a.at).localeCompare(String(b.at)));
      if (!ret.length) return;
      const last = ret[ret.length - 1];
      const body = String(last.text).split(' - ')[0];
      const seg = body.split(' · ').pop().replace(/ \(înainte: .*\)$/, '').trim();
      if (!known(seg) || seg === l.interest) return;
      if (l.interest) l.interestHistory = (l.interestHistory || []).concat({ interest: l.interest, value: l.value || 0, until: last.at }).slice(-10);
      l.interest = seg; l.interestAt = last.at; changed++;
    });
    if (changed && req.query.dry !== '1') await writeJSON('data/leads.json', leads);
    res.status(200).json({ ok: true, changed, dry: req.query.dry === '1', offers: titles.size });
    return;
  }
  if (req.query && req.query.cardblast) {
    const CB = require('./_lib/card-blast');
    const op = String(req.query.cardblast);
    const r = req.method === 'POST' && op === 'pick' ? await CB.pick(req.query.n) : req.method === 'POST' && op === 'go' ? await CB.go(req.query.late === '1')
      : req.method === 'POST' && op === 'stop' ? await CB.stop() : req.method === 'POST' && op === 'taps' ? await CB.backfillTaps() : req.method === 'POST' && op === 'chats' ? await CB.backfillChats() : req.method === 'POST' && op === 'tpl' ? await CB.useTemplate(String(req.query.v || '')) : req.method === 'POST' && op === 'more' ? await CB.pickMore(req.query.n, { trans: req.query.trans === '1', batch: Number(req.query.batch) || 2, leads: req.query.leads === '1', only: String(req.query.only || ''), pres: String(req.query.pres || ''), dry: req.query.dry === '1', cold: req.query.cold === '1' })
      : req.method === 'POST' && op === 'bfpick' ? await CB.pickBf(req.query.n, { batch: Number(req.query.batch) || 2, dry: req.query.dry === '1' })
      : req.method === 'POST' && op === 'mktpl' ? await CB.makeTemplate(typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {}))
      : req.method === 'POST' && op === 'unresend' ? await CB.unresend(req.query.batch)
      : req.method === 'POST' && op === 'resend' ? await CB.resend(req.query.batch, String(req.query.pre || ''))
      : req.method === 'POST' && op === 'unpick' ? await CB.unpick(req.query.batch) : op === 'bfcount' ? await CB.bfAudience() : op === 'left' ? await CB.allLeft() : op === 'why' ? await CB.whyLeft() : await CB.status();
    res.status(200).json(r); return;
  }
  // ?fcleft=1: the Transformarea 360 list as it stands now (clients with a visit in the last 6 months and the leads of the
  // last 90 days), without the ones the card waves took and the opt-outs: counts per clinic and kind, never a name
  if (req.query && req.query.fcleft) {
    const FC = require('./_lib/fc-campaign');
    const [left, all] = await Promise.all([FC.buildAudience(), FC.buildAudience({ all: true })]);
    const by = (l) => { const o = {}; l.forEach((x) => { const c = o[x.city] = o[x.city] || { client: 0, lead: 0 }; c[x.seg] = (c[x.seg] || 0) + 1; }); return o; };
    res.status(200).json({ left: left.length, all: all.length, byCity: by(left) });
    return;
  }
  if (req.query && req.query.fcaudience) {
    const [clients, appts, leads] = await Promise.all([readJSON('data/clients.json', []), readJSON('data/appointments.json', []), readJSON('data/leads.json', [])]);
    const { normalizePhone } = require('./_lib/clients');
    const C = require('./_lib/clinic');
    const test = (n) => /^\s*test\b/i.test(String(n || ''));
    const now = Date.now(), d180 = new Date(now - 180 * 864e5).toISOString().slice(0, 10), d90 = new Date(now - 90 * 864e5).toISOString();
    const last = new Map();   // client id -> { date, city } of the last finished visit
    appts.forEach((a) => { if (!a || a.status !== 'finalizata' || !a.clientId) return; const p = last.get(a.clientId); if (!p || a.date > p.date) last.set(a.clientId, { date: a.date, city: C.clinicOf(a.location) || '?' }); });
    const phones = new Set(), out = {};
    const add = (city, seg) => { out[city] = out[city] || { recent: 0, older: 0, leads90: 0 }; out[city][seg]++; };
    clients.forEach((c) => {
      const ph = normalizePhone(c && c.phone); const v = c && last.get(c.id);
      if (!ph || !v || test(c.name) || phones.has(ph)) return;
      phones.add(ph); add(v.city, v.date >= d180 ? 'recent' : 'older');
    });
    leads.forEach((l) => {
      const ph = normalizePhone(l && l.phone);
      if (!ph || test(l.name) || phones.has(ph) || !(String(l.createdAt || '') >= d90)) return;
      phones.add(ph); add(C.clinicOf(l.location) || '?', 'leads90');
    });
    res.status(200).json({ ok: true, cities: out, clientsWithPhone: clients.filter((c) => c && normalizePhone(c.phone)).length, leadsTotal: leads.length });
    return;
  }
  if (req.query && req.query.team) {
    const [emps, sched] = await Promise.all([readJSON('data/employees.json', []), require('./_lib/team-schedule').load().catch(() => null)]);
    const TS = require('./_lib/team-schedule');
    const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
    const next = (n) => { const t = new Date(day + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
    res.status(200).json({ ok: true, team: emps.filter((e) => e && e.id && e.id !== 'admin').map((e) => ({ id: e.id, name: e.name || '', role: e.role || '', location: e.location || '',
      active: e.active !== false, leftAt: e.leftAt || '', hoursPerDay: e.contractedHoursPerDay != null ? e.contractedHoursPerDay : null, login: !!(e.username || e.pin || e.passwordHash || e.password),
      week: sched ? [0, 1, 2, 3, 4, 5, 6].map((i) => { const d = next(i); const w = TS.workingAt(sched, e.id, d, null, {}); return w ? d.slice(5) + ' ' + w.from + '-' + w.to : null; }).filter(Boolean) : [] })) });
    return;
  }
  // ?leave=1: each one's leave as the admin keeps it, read only: first name, role, clinic, days per year, the days she
  // brings from last year (leaveCarry, api/portal-attendance.js computeBalance) and her leave requests since 2026, dates
  // and days only. POST ?leave=1 { year: 'YYYY', carry: { <employeeId>: days }, annual: { <employeeId>: days } }: the days
  // she brings into that year (negative when she took more than she had) and her days per year, as the owner corrected
  // them (28.12: „bagă astea corectate în sistem”); the numbers travel in the request, never in this code.
  if (req.query && req.query.leave) {
    const emps = await readJSON('data/employees.json', []);
    if (req.method === 'POST') {
      let b = req.body || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      const year = String(b.year || '');
      if (!/^20\d\d$/.test(year)) { res.status(400).json({ error: 'invalid_year' }); return; }
      const num = (v, lo, hi) => { const n = Number(v); return v !== '' && v !== null && Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 100) / 100 : null; };
      const set = [];
      for (const [kind, map, lo, hi] of [['carry', b.carry, -60, 60], ['annual', b.annual, 0, 60]]) {
        for (const [id, v] of Object.entries(map && typeof map === 'object' ? map : {})) {
          const e = emps.find((x) => x && x.id === id && x.id !== 'admin' && x.role !== 'admin'), n = num(v, lo, hi);
          if (!e || n == null) { res.status(400).json({ error: 'invalid', kind, id }); return; }
          if (kind === 'carry') e.leaveCarry = Object.assign({}, e.leaveCarry && typeof e.leaveCarry === 'object' ? e.leaveCarry : {}, { [year]: n });
          else e.annualLeaveDays = n;
          set.push({ kind, id, days: n });
        }
      }
      if (set.length) await require('./_lib/store').writeJSON('data/employees.json', emps);
      res.status(200).json({ ok: true, year, set });
      return;
    }
    const reqs = await readJSON('data/leave-requests.json', []);
    res.status(200).json({ ok: true, team: emps.filter((e) => e && e.id && e.id !== 'admin' && e.role !== 'admin').map((e) => ({
      id: e.id, first: String(e.name || '').trim().split(/\s+/)[0], role: e.role || '', location: e.location || '', active: e.active !== false,
      annualLeaveDays: e.annualLeaveDays != null ? e.annualLeaveDays : null, leaveCarry: e.leaveCarry && typeof e.leaveCarry === 'object' ? e.leaveCarry : {},
      leave: (Array.isArray(reqs) ? reqs : []).filter((r) => r && r.employeeId === e.id && String(r.endDate || r.startDate || '') >= '2026-01-01')
        .map((r) => ({ type: r.type, startDate: r.startDate, endDate: r.endDate, workDays: r.workDays, status: r.status })) })) });
    return;
  }
  if (req.query && req.query.commission) {
    const CM = require('./_lib/commission');
    const month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? req.query.month : new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date()).slice(0, 7);
    const [sales, dues, emps] = await Promise.all([readJSON('data/sales.json', []), readJSON('data/client-dues.json', []), readJSON('data/employees.json', [])]);
    const C = CM.context(sales, dues, emps);
    const r2 = (n) => Math.round(n * 100) / 100;
    const people = {}, total = { old: 0, oldWaiting: 0, new: 0, newWaiting: 0, toCome: 0 };
    emps.filter((e) => e && e.role === 'cosmetician').forEach((e) => {
      let o = 0, ow = 0;
      sales.forEach((s) => {
        if (!CM.isUpsellReq(s) || s.employeeId !== e.id || String(s.date).slice(0, 7) !== month) return;
        if (s.status === 'approved') o += Number(s.commission) || 0;
        if (s.status === 'pending') ow += Number(s.commission) || 0;
      });
      const n = CM.monthOfPerson(sales, dues, e.id, month, true, C);
      const come = n.toCome.reduce((a, t) => a + t.lei, 0);
      if (!o && !ow && !n.commission && !n.waiting && !come) return;
      people[e.id] = { old: r2(o), oldWaiting: r2(ow), new: n.commission, newWaiting: n.waiting, toCome: r2(come), lines: req.query.detail === e.id ? n.lines : n.lines.length, ...(req.query.detail === e.id ? { toComeLines: n.toCome } : {}) };
      total.old += o; total.oldWaiting += ow; total.new += n.commission; total.newWaiting += n.waiting; total.toCome += come;
    });
    Object.keys(total).forEach((k) => { total[k] = r2(total[k]); });
    res.status(200).json({ month, rule: CM.NEW_FROM, total, people });
    return;
  }
  // POST ?moneyfix=1 { apply }: the money audit's cases put right in the data, counts only (apply false: what it would do):
  //   a refund that didn't close its package gives the package its value back (the rule from 16.11: „plătit 0 din 3.000”),
  //   an approved request without its payment's upsell goes, an approved one under the cash rule follows its package's
  //   value, a waiting one for someone who can't earn commission goes. Payments dated in a month before stay (counted only).
  if (req.method === 'POST' && req.query && req.query.moneyfix) {
    const { writeJSON } = require('./_lib/store');
    const D = require('./_lib/dues');
    const apply = !!(req.body && req.body.apply);
    const [sales, dues, emps] = await Promise.all([readJSON('data/sales.json', []), readJSON(D.KEY, []), readJSON('data/employees.json', [])]);
    const byId = new Map(sales.filter(Boolean).map((x) => [x.id, x]));
    const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
    const out = { packagesValueBack: 0, refundsUncut: 0, orphanDropped: 0, valueFollowed: 0, pendingDropped: 0 };
    sales.forEach((r) => { if (r && r.kind === 'refund' && !(r.restCut || []).length) (r.dues || []).forEach((x) => { if (Number(x.cut) > 0) { out.refundsUncut++; x.cut = 0; } }); });
    dues.forEach((d) => {
      const st = byId.get(d.saleId), value = st ? Number(st.packageTotal) || Number(st.upsell) || 0 : 0;
      if (!(value > 0) || !sales.some((r) => r && r.kind === 'refund' && (r.dues || []).some((x) => x.dueId === d.id))) return;
      const closing = sales.filter((r) => r && r.kind === 'refund').reduce((a, r) => a + (r.dues || []).filter((x) => x.dueId === d.id).reduce((b, x) => b + Number(x.cut || 0), 0), 0);
      const want = r2(Math.max(0, value - closing));
      if (Math.abs(want - Number(d.total)) < 0.005) return;
      out.packagesValueBack++; d.total = want; d.paid = r2((d.payments || []).reduce((a, q) => a + Number(q.amount || 0), 0));
      d.closedAt = D.rest(d) <= 0 ? d.closedAt || new Date().toISOString() : null;
    });
    const drop = new Set();
    sales.forEach((u) => {
      if (!u || u.source !== 'comision' || u.origin !== 'upsell' || !u.incasareId) return;
      const pay = byId.get(u.incasareId);
      if (u.status === 'approved' && String(u.date).slice(0, 7) >= '2026-11' && (!pay || !(Number(pay.upsell) > 0))) { drop.add(u.id); out.orphanDropped++; return; }
      if (u.status === 'approved' && String(u.date).slice(0, 7) >= '2026-11' && pay && Math.abs(Number(pay.upsell) - Number(u.amount)) > 0.005) { u.amount = r2(pay.upsell); out.valueFollowed++; }
      if (u.status === 'pending' && !emps.some((e) => e && e.id === u.employeeId && (e.role === 'cosmetician' || e.role === 'manager'))) { drop.add(u.id); out.pendingDropped++; }
    });
    if (apply) { await writeJSON('data/sales.json', sales.filter((x) => !(x && drop.has(x.id)))); await writeJSON(D.KEY, dues); }
    res.status(200).json(Object.assign({ applied: apply }, out));
    return;
  }
  // ?moneyaudit=1: counts only (never a name, an id or a sum) of the money audit's cases in the data (16.11):
  //   orphanApproved   approved upsell requests whose payment is gone or no longer carries an upsell (1)
  //   refundEdited     packages with a refund whose value was set back to the full package by a later correction (2)
  //   backDated        payments and refunds dated in a month before the one they were typed in (3)
  //   upsellBelowValue approved requests (cash rule) worth less than their payment's package value (5)
  //   pendingNotCosm   requests still waiting for someone who can't earn commission (9)
  //   refundsCutValue  refunds not closing their package that lowered its value (the rule before 16.11, evening)
  if (req.query && req.query.moneyaudit) {
    const [sales, dues, emps] = await Promise.all([readJSON('data/sales.json', []), readJSON('data/client-dues.json', []), readJSON('data/employees.json', [])]);
    const byId = new Map(sales.filter(Boolean).map((s) => [s.id, s]));
    const roDay = (iso) => { const t = Date.parse(iso || ''); return Number.isFinite(t) ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(t)) : ''; };
    const reqs = sales.filter((s) => s && s.source === 'comision' && s.origin === 'upsell' && s.incasareId);
    const cash = (u) => String(u.date).slice(0, 7) >= '2026-11';
    const cutsOf = (dueId) => sales.filter((r) => r && r.kind === 'refund').reduce((a, r) => a + (r.dues || []).filter((x) => x.dueId === dueId).reduce((b, x) => b + Number(x.cut || 0), 0), 0);
    const out = {
      orphanApproved: reqs.filter((u) => u.status === 'approved' && cash(u) && (!byId.get(u.incasareId) || !(Number(byId.get(u.incasareId).upsell) > 0))).length,
      refundEdited: dues.filter((d) => { const c = cutsOf(d.id), st = byId.get(d.saleId); return c > 0 && st && Number(st.upsell) > 0 && Math.abs(Number(d.total) - Number(st.upsell)) < 0.01; }).length,
      backDated: sales.filter((s) => s && s.source === 'incasare' && s.createdAt && String(s.date).slice(0, 7) < roDay(s.createdAt).slice(0, 7)).length,
      upsellBelowValue: reqs.filter((u) => u.status === 'approved' && cash(u) && byId.get(u.incasareId) && Number(byId.get(u.incasareId).upsell) - Number(u.amount) > 0.005).length,
      pendingNotCosm: reqs.filter((u) => u.status === 'pending' && !emps.some((e) => e && e.id === u.employeeId && (e.role === 'cosmetician' || e.role === 'manager'))).length,
      refundsCutValue: sales.filter((r) => r && r.kind === 'refund' && !(r.restCut || []).length && (r.dues || []).some((x) => Number(x.cut) > 0)).length,
    };
    res.status(200).json(out);
    return;
  }
  // ?viptop=1&city=Timișoara|Arad&n=30: the clinic's best clients for a personal call (the owner, 24.11), read only
  // (api/_lib/vip-top.js); the answer has names and phones, so it is never logged
  if (req.query && req.query.viptop) {
    try { res.status(200).json(await require('./_lib/vip-top').top({ city: String(req.query.city || ''), n: req.query.n })); } catch (e) { res.status(500).json({ error: 'viptop_failed' }); }
    return;
  }
  if (req.query && req.query.verify) {
    try { res.status(200).json(await verifyNumbers(req.query.month)); } catch (e) { res.status(500).json({ error: String(e.message || e).replace(PHONE, '…').slice(0, 200) }); }
    return;
  }
  const days = Math.max(1, Math.min(14, Number((req.query && req.query.days) || 3) || 3));
  // ?wahealth=1: what Meta itself says about each city's WhatsApp account right now (may it send, and if not, why and
  // what to do): the health of the number, of the account, of the firm and of the app, whether a payment method is
  // attached, the currency. No ids, no token, no phone in the answer (?wahealth=links adds the account's and the firm's
  // ids, for the owner's direct link to the account's payment page in Meta Business).
  // ?hours=1: the Instagram followers online per Bucharest hour (0..1, the whole week) and per weekday, read only, for
  // choosing the posting times (the owner, 15.11: „programul spot on, cu potențial de viralitate maxim”)
  // ?plan=1: the posting calendar, read only (the owner's rule, 15.11: after a big wave of approvals the whole calendar is
  // checked against our posting rules and fixed where it isn't optimal): every planned or posted entry, by time, with
  // the item's topic, review state and kind; plus the settings' times and quotas. No ids of people, nothing private.
  // ?fill=1: the calendar of the next days per clinic, read only (the owner, 16.11: the ads planned so the next 2 days
  // fill up to 100% plus the no-shows of the last 60 days): the target, the hours of the team, booked and free, day by
  // day, the same numbers as KPI → Clinică. Shares and hours only, never a name.
  if (req.query && req.query.fill) {
    const C = require('./_lib/clinic'), B = require('./_lib/booking');
    const [appts, sales, clients, emps, cfg] = await Promise.all([readJSON('data/appointments.json', []), readJSON('data/sales.json', []),
      readJSON('data/clients.json', []), readJSON('data/employees.json', []), B.settings({ team: true })]);
    const N = C.normalize({ leads: [], appts, sales, convos: [], emps });
    const today = B.roNow().date, n = Math.max(1, Math.min(14, Number(req.query.fill) || 7));
    const tg = C.fillTargets(N.appts, N.sales, C.CITIES, today, clients);
    const out = {};
    C.CITIES.forEach((city) => { out[city] = { target: tg[city], days: C.fillDays(cfg, city, today, n, N.appts, tg[city].target) }; });
    res.status(200).json({ today, cities: out });
    return;
  }
  // ?demand=90: when the clients of each clinic come, read only (the owner, 17.11: the cosmeticians' hours by the clients'
  // availability). Per weekday (1 Monday .. 7 Sunday) and start hour: came, missed, cancelled, still ahead, online (picked
  // by the client herself on the site), the booked minutes per hour; and the team's week as it is set, by index, no names.
  if (req.query && req.query.demand) {
    const C = require('./_lib/clinic'), T = require('./_lib/team-schedule'), B = require('./_lib/booking');
    const [appts, sales, emps, doc] = await Promise.all([readJSON('data/appointments.json', []), readJSON('data/sales.json', []), readJSON('data/employees.json', []), T.load()]);
    const today = B.roNow().date, n = Math.max(7, Math.min(180, Number(req.query.demand) || 90)), from = C.addDay(today, -n), to = C.addDay(today, 21), paid = C.paidDays(sales);
    const out = {};
    C.CITIES.forEach((city) => {
      const grid = {}, mins = {}, weeks = {};
      for (let d = from; d < today; d = C.addDay(d, 1)) { const w = T.isoDow(d); weeks[w] = (weeks[w] || 0) + 1; }
      appts.filter((a) => a && C.clinicOf(a.location) === city && !a.block && a.time && a.date >= from && a.date <= to && a.status !== 'concediu' && !/^\s*test\b/i.test(a.clientName || '')).forEach((a) => {
        const w = T.isoDow(a.date), s = C.toMin(a.time); if (s == null) return;
        const h = Math.floor(s / 60), k = w + '|' + h, g = grid[k] || (grid[k] = { came: 0, missed: 0, cancelled: 0, ahead: 0, online: 0 });
        const came = C.cameBy(a, paid);
        if (a.status === 'anulata') g.cancelled++; else if (a.date >= today) g.ahead++; else if (came) g.came++; else g.missed++;
        if (a.online) g.online++;
        if (a.status !== 'anulata') { let e = C.toMin(a.endTime); if (e == null || e <= s) e = s + 60; for (let m = s; m < e; m += 30) { const kk = w + '|' + Math.floor(m / 60); mins[kk] = (mins[kk] || 0) + 30; } }
      });
      const team = emps.filter((e) => e && e.role === 'cosmetician' && e.active !== false && C.clinicOf(e.location) === city).map((e, i) => {
        const wk = doc.weekly && doc.weekly[e.id];
        return { who: 'c' + (i + 1), days: wk && wk.days ? Object.keys(wk.days).sort().map((d) => d + ':' + (wk.days[d] && wk.days[d].on ? wk.days[d].from + '-' + wk.days[d].to : 'liber')).join(' ') : 'nesetat' };
      });
      out[city] = { weeks, grid, mins, team };
    });
    res.status(200).json({ today, from, to, cities: out });
    return;
  }
  // ?time=1: the Calendar's time problems as they are now (16.11), counts per clinic only, never a name or a phone. Read only.
  //   orphans    bookings to come left without a cosmetician, by why (a plecat, concediu, timp blocat, zi liberă, în alt oraș)
  //   offDay     bookings to come on a cosmetician who doesn't work that day in Program echipă (not marked by a change)
  //   unmarked   passed visits of the last 60 days neither finished, cancelled nor paid (each one a no-show today), and how
  //              many of them are package sessions
  //   movedAhead bookings „reprogramată” sitting on a day still ahead (moved; whether their old day passed without her can't
  //              be known for the ones moved before 16.11), missedOn: the moves that kept their no-show since
  // ?attfix=1: what the once fix of the manager's 19.11 pontaj found and did (times only; api/_lib/att-fix-once.js)
  // ?myposprobe=1: can the myPOS API Gateway keys make online payments (eCommerce API)? read only (api/_lib/mypos.js gwProbe)
  // ?cardpay=1: the Card de Sărbători's payments in myPOS: what the transactions API shows of the last 14 days, in counts and
  // field names only (type, POS or not, currency), the webhook events myPOS offers, the orders waiting, the WhatsApp templates
  if (req.query && req.query.cardpay) {
    const C = require('./_lib/card-sarbatori');
    // ?cardpay=templates: its WhatsApp templates made and sent to Meta now (the clock does it too, every 6 hours until approved)
    if (req.query.cardpay === 'templates') { res.status(200).json(await C.ensureTemplates().catch((e) => ({ error: e.message }))); return; }
    // ?cardpay=abandon: the orders started on the site and what became of them (the trail, the recovery WhatsApp, her
    // answers, the name asked after the payment, the payments waiting in „De verificat”): counts only, never a name or a phone
    if (req.query.cardpay === 'abandon') {
      const [list, checks, T] = await Promise.all([readJSON(C.KEY, []), readJSON(C.CHECK, []).catch(() => []), C.templates().catch(() => ({ t: {} }))]);
      res.status(200).json(Object.assign(C.abandonStats(list), {
        checks: { open: checks.filter((c) => c.state === 'open').length, pickedByDesk: checks.filter((c) => c.state === 'done' && c.by && c.by !== 'auto').length, resolvedAuto: checks.filter((c) => c.by === 'auto').length, noOrder: checks.filter((c) => c.state === 'none').length },
        templates: Object.fromEntries(Object.entries(T.t || {}).map(([k, t]) => [k, t ? WT.overall(t) : 'LIPSĂ'])) }));
      return;
    }
    const s = await C.scanMypos(Number(req.query.days) > 0 ? Math.min(60, Number(req.query.days)) : 14, { events: true }).catch((e) => ({ ok: false, error: e.code || e.message }));
    const list = await readJSON(C.KEY, []);
    const T = await C.templates().catch(() => ({ t: {} }));
    res.status(200).json({ probe: s.probe || null, error: s.error || '', online: (s.pays || []).map((p) => ({ amount: p.amount, at: p.at })), waiting: list.filter((r) => r.status === 'asteptare').map((r) => ({ amount: r.amount, created: r.created })),
      templates: Object.fromEntries(Object.entries(T.t || {}).map(([k, t]) => [k, t ? WT.overall(t) : 'LIPSĂ'])) });
    return;
  }
  if (req.query && req.query.myposprobe) { const { writeJSON } = require('./_lib/store'); res.status(200).json(await require('./_lib/mypos').gwProbe({ readJSON, writeJSON }).catch((e) => ({ error: String(e.message || e) }))); return; }
  if (req.query && req.query.attfix) {
    const [fix, dup, att, emps, adjs] = await Promise.all([readJSON(require('./_lib/att-fix-once').KEY, {}), readJSON(require('./_lib/att-dup-once').KEY, {}), readJSON('data/attendance.json', []), readJSON('data/employees.json', []), readJSON('data/time-adjust.json', [])]);
    const who = (id) => { const e = emps.find((x) => x.id === id) || {}; return { role: e.role || '', first: String(e.name || '').split(/\s+/)[0] }; };
    const days = att.filter((e) => e && e.date >= '2026-11-17').map((e) => Object.assign(who(e.employeeId), { id: e.id, date: e.date, in: e.checkIn, out: e.checkOut,
      hist: (e.history || []).slice(-3).map((h) => ({ at: h.at, by: h.byName, before: h.before && (h.before.checkIn + '-' + h.before.checkOut), after: h.after && (h.after.checkIn + '-' + h.after.checkOut) })) }));
    const adj = adjs.filter((a) => a && a.date >= '2026-11-17').map((a) => Object.assign(who(a.employeeId), { date: a.date, minutes: a.minutes, status: a.status, in: a.checkIn, out: a.checkOut }));
    res.status(200).json({ fix, dup, days, adj }); return;
  }
  if (req.query && req.query.time) {
    const C = require('./_lib/clinic'), L = require('./_lib/left'), T = require('./_lib/team-schedule'), B = require('./_lib/booking');
    const [appts, sales, emps, doc] = await Promise.all([readJSON('data/appointments.json', []), readJSON('data/sales.json', []), readJSON('data/employees.json', []), T.load()]);
    const today = B.roNow().date, from = C.addDay(today, -60), paid = C.paidDays(sales);
    const out = {};
    const orph = L.orphans(appts, emps, today, doc);
    C.CITIES.forEach((city) => {
      const here = (a) => a && C.clinicOf(a.location) === city;
      const o = {};
      orph.filter(here).forEach((a) => { o[a.orphanWhy] = (o[a.orphanWhy] || 0) + 1; });
      const ids = new Set(emps.filter((e) => e && e.role === 'cosmetician' && e.active !== false).map((e) => e.id));
      const offDay = appts.filter((a) => here(a) && L.open(a) && a.date >= today && a.cosmeticianId && ids.has(a.cosmeticianId) && !a.offShift && T.dayOf(doc, a.cosmeticianId, a.date) && !T.workingAt(doc, a.cosmeticianId, a.date, null, {})).length;
      const un = appts.filter((a) => here(a) && a.date >= from && a.date < today && ['programata', 'confirmata', 'reprogramata'].includes(a.status) && !a.block && !C.cameBy(a, paid) && !/^\s*test\b/i.test(a.clientName || ''));
      out[city] = { orphans: o, offDay, unmarked: { all: un.length, packages: un.filter((a) => a.package).length, yesterday: un.filter((a) => a.date === C.addDay(today, -1)).length },
        movedAhead: appts.filter((a) => here(a) && a.status === 'reprogramata' && a.date >= today).length, missedOn: appts.filter((a) => here(a) && Array.isArray(a.missedOn) && a.missedOn.length).length };
    });
    res.status(200).json({ today, cities: out });
    return;
  }
  if (req.query && req.query.plan) {
    const C = require('./_lib/content');
    const [list, st] = await Promise.all([C.items(), C.settings()]);
    const rows = [];
    list.filter((it) => !it.removed && !it.dropped).forEach((it) => (it.plan || []).forEach((e) => rows.push({ at: e.at, net: e.net, kind: e.kind, state: e.state, id: it.id.slice(0, 8), topic: it.topic || '', review: it.review || '', week: it.week, itemState: it.state })));
    rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
    res.status(200).json({ times: st.times, photoTime: st.photoTime, quotas: st.quotas, startWeek: st.startWeek, warmWeeks: st.warmWeeks, on: st.on, rows });
    return;
  }
  if (req.query && req.query.hours) {
    const CI = require('./_lib/content-insights');
    const aud = await CI.audience().catch(() => null);
    const g = aud && aud.ig && aud.ig.online ? CI.onlineGrid(aud.ig.online) : null;
    res.status(200).json({ at: aud && aud.at, days: aud && aud.ig && aud.ig.online && aud.ig.online.days ? aud.ig.online.days.length : 0, grid: g });
    return;
  }
  // ?cardrecent=1: the card orders of the last 2 days, no name and no phone (id, when, tier, clinic, status, how it came, the
  // page path it came from, the trail's kinds and times), to check a case without opening the portal
  // ?cardmsg=<card id>: did her card go out on WhatsApp: each card's sent note, and the messages to her number of the last
  // 2 days as Meta's statuses left them (id end, type, status, error, which clinic's number); never a text, name or phone.
  // POST ?cardmsg=<id>&resend=1: her cards sent again (the same message)
  if (req.query && req.query.cardmsg) {
    const C = require('./_lib/card-sarbatori');
    const list = await readJSON(C.KEY, []);
    const r = C.byId(list, String(req.query.cardmsg));
    if (!r) { res.status(404).json({ error: 'not_found' }); return; }
    if (req.method === 'POST' && req.query.resend) {
      if (r.status !== 'platit') { res.status(400).json({ error: 'not_paid' }); return; }
      const ok = await C.sendCards(r, 'retrimis');
      await require('./_lib/store').writeJSON(C.KEY, list);
      res.status(200).json({ ok, sent: r.cards.map((c) => c.sent) });
      return;
    }
    const d9 = (x) => String(x || '').replace(/\D/g, '').slice(-9);
    const convos = await readJSON('data/whatsapp-conversations.json', []);
    const since = Date.now() - 2 * 864e5;
    const msgs = convos.filter((c) => d9(c.phone) === d9(r.phone)).flatMap((c) => (c.messages || []).map((m) => Object.assign({ loc: c.location }, m)))
      .filter((m) => Date.parse(m.timestamp) > since)
      .map((m) => ({ at: m.timestamp, dir: m.direction, type: m.type, status: m.status, error: m.error || m.errorTitle || m.errors || '', id: String(m.id || '').slice(-10), loc: m.loc, auto: !!m.auto, tpl: m.template || m.templateName || '' }));
    res.status(200).json({ status: r.status, city: r.city, cards: (r.cards || []).map((c) => ({ sent: c.sent || null })), rec: Object.keys(C.recOf(r)), convos: convos.filter((c) => d9(c.phone) === d9(r.phone)).length, msgs });
    return;
  }
  // ?cardresv=<days>: the card reservations to pay in the clinic, not paid, of the last <days> days: counts and sums per
  // clinic and card (no names or phones)
  if (req.query && req.query.cardresv) {
    const C = require('./_lib/card-sarbatori');
    const days = Math.min(60, Math.max(1, Number(req.query.cardresv) || 7));
    const since = Date.now() - days * 864e5;
    const rows = (await readJSON(C.KEY, [])).filter((r) => r && r.status === 'rezervat' && Date.parse(r.convertedAt || r.created) > since);
    const out = { days, n: rows.length, lei: 0, byCity: {} };
    rows.forEach((r) => { C.norm(r); const c = out.byCity[r.city] = out.byCity[r.city] || { n: 0, lei: 0, tiers: {} }; const a = Number(r.amount) || Number(r.tier) * C.qtyOf(r); c.n++; c.lei += a; out.lei += a; c.tiers[r.tier] = (c.tiers[r.tier] || 0) + 1; });
    res.status(200).json(out);
    return;
  }
  // ?wflist=1: the automations as they are (name, on/off, trigger, steps: kind and template label), no people
  if (req.query && req.query.wflist) {
    const d = await readJSON('data/workflows.json', {});
    const WT = require('./_lib/wa-templates');
    const tp = await WT.load().catch(() => ({ templates: [] }));
    const lab = (id) => { const t = (tp.templates || []).find((x) => x.id === id); return t ? t.label : id || ''; };
    const flat = (steps) => (steps || []).map((x) => x.type + (x.templateId ? ':' + lab(x.templateId) : '') + (x.type === 'wait' ? ':' + JSON.stringify(x.wait || x.amount || x.until || x.minutes || x.hours || x.days || '') : '') + (x.yes || x.no ? ' [' + flat(x.yes).join(', ') + ' | ' + flat(x.no).join(', ') + ']' : ''));
    res.status(200).json((d.workflows || []).map((w) => ({ id: w.id, name: w.name, active: !!w.active, trigger: w.trigger, steps: flat(w.steps) })));
    return;
  }
  // ?payview=<employee id>&month=YYYY-MM: one person's month for a pay correction the owner asked for: her salaries, her
  // days (date, weekday, in, out), the time adjustments and payouts of that month, and Salariu's numbers (no clients)
  if (req.query && req.query.payview) {
    const id = String(req.query.payview), month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? req.query.month : new Date().toISOString().slice(0, 7);
    const [emps, att, adj, pays] = await Promise.all([readJSON('data/employees.json', []), readJSON('data/attendance.json', []), readJSON('data/time-adjust.json', []), readJSON('data/time-payouts.json', [])]);
    const e = emps.find((x) => x && x.id === id);
    if (!e) { res.status(404).json({ error: 'not_found' }); return; }
    const P = require('./_lib/payroll');
    const dow = (d) => ['du', 'lu', 'ma', 'mi', 'jo', 'vi', 'sa'][new Date(d + 'T12:00:00Z').getUTCDay()];
    res.status(200).json({ name: e.name, role: e.role, salaryHistory: P.salaryHistoryOf(e), salaryOfMonth: P.salaryOfMonth(e, month),
      days: att.filter((a) => a && a.employeeId === id && String(a.date || '').startsWith(month)).map((a) => ({ id: a.id, date: a.date, dow: dow(a.date), in: a.checkIn, out: a.checkOut })),
      adjust: adj.filter((a) => a && a.employeeId === id && String(a.date || '').startsWith(month)).map((a) => ({ id: a.id, date: a.date, dow: dow(a.date), worked: a.worked, expected: a.expected, minutes: a.minutes, weekend: a.weekend, status: a.status, approvedMinutes: a.approvedMinutes })),
      payouts: pays.filter((x) => x && x.employeeId === id),
      pay: await (async () => { const CM = require('./_lib/commission'); const [sales, dues] = await Promise.all([readJSON('data/sales.json', []), readJSON('data/client-dues.json', [])]);
        const r = P.monthPay({ emp: e, month, isCurrent: month === new Date().toISOString().slice(0, 7), sales, dues, cctx: CM.context(sales, dues, emps), payouts: pays, bank: null, attendance: [], appointments: [] });
        return { base: r.base, commission: r.commission, total: r.total, toPay: r.toPay, paidDaily: r.commissionPaidDaily, paidDay: r.commissionPaidDay,
          lines: (r.commissionLines || []).map((l) => ({ date: l.date, kind: l.kind, cash: l.cash, lei: l.lei, pack: l.pack || 0, extras: l.extras || null, status: l.status, paidCash: l.paidCash || '' })) }; })() });
    return;
  }
  // POST ?payfix=1 { employeeId, salaryHistory?: [{from,lei}], weekendDays?: [adjustment id] }: a pay correction the owner asked
  // for (24.11): her dated salaries replaced as given; each listed day she worked made all overtime (a scheduled Saturday
  // the owner counts as extra hours: expected 0, every minute worked approved as weekend overtime). Logged on the record.
  if (req.query && req.query.payfix && req.method === 'POST') {
    let b = req.body || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    const { writeJSON } = require('./_lib/store');
    const id = String(b.employeeId || '');
    const out = {};
    if (Array.isArray(b.salaryHistory)) {
      const emps = await readJSON('data/employees.json', []);
      const e = emps.find((x) => x && x.id === id);
      if (!e) { res.status(404).json({ error: 'not_found' }); return; }
      const hist = b.salaryHistory.filter((h) => h && /^\d{4}-\d{2}-\d{2}$/.test(String(h.from)) && Number(h.lei) >= 0).map((h) => ({ from: h.from, lei: Math.round(Number(h.lei)) }));
      e.salaryHistoryLog = (e.salaryHistoryLog || []).concat({ at: new Date().toISOString(), by: 'owner (prin Claude)', before: e.salaryHistory || null, after: hist });
      e.salaryHistory = hist;
      await writeJSON('data/employees.json', emps);
      out.salaryHistory = hist;
    }
    if (Array.isArray(b.weekendDays) && b.weekendDays.length) {
      const adj = await readJSON('data/time-adjust.json', []);
      out.days = [];
      b.weekendDays.forEach((aid) => {
        const a = adj.find((x) => x && x.id === aid && x.employeeId === id);
        if (!a) return;
        const before = { expected: a.expected, minutes: a.minutes, approvedMinutes: a.approvedMinutes, weekend: a.weekend };
        Object.assign(a, { expected: 0, minutes: a.worked, approvedMinutes: a.worked, weekend: true, ownerFix: { at: new Date().toISOString(), before, why: 'sâmbătă lucrată: ore suplimentare (proprietarul, 24.11)' } });
        out.days.push({ id: a.id, date: a.date, minutes: a.worked });
      });
      await writeJSON('data/time-adjust.json', adj);
    }
    res.status(200).json(Object.assign({ ok: true }, out));
    return;
  }
  // ?cardcalled=1: how many on the card lists the desk has already talked to, by how we know it (counts only, 24.11)
  if (req.query && req.query.cardcalled) {
    const W = require('./_lib/card-who'), C = require('./_lib/card-sarbatori');
    const called = await W.calledMap();
    const list = await readJSON(C.KEY, []);
    const d9x = (p) => String(p || '').replace(/\D/g, '').slice(-9);
    const open = list.filter((r) => r && r.phone && ['asteptare', 'rezervat', 'lead'].includes(r.status));
    const by = (l) => l.reduce((o, r) => { const c = called.get(d9x(r.phone)); const k = c ? c.how : 'nu'; o[k] = (o[k] || 0) + 1; return o; }, {});
    const I = await require('./_lib/card-interested').list({ noKpi: true }).catch(() => ({ people: [] }));
    res.status(200).json({ ok: true, total: called.size, orders: by(open), rezervat: by(open.filter((r) => r.status === 'rezervat')), interesate: by((I.people || []).filter((x) => !x.hidden)) });
    return;
  }
  // ?cardsrc=<card id>: where one order came from (the utm values and the referrer's host, the card message's lot and
  // personal-link token if any) and whether her card message went out; never a name or phone
  if (req.query && req.query.cardsrc) {
    const C = require('./_lib/card-sarbatori');
    const r = C.byId(await readJSON(C.KEY, []), String(req.query.cardsrc));
    if (!r) { res.status(404).json({ error: 'not_found' }); return; }
    const q = (u) => { try { const x = new URL(String(u || '')); const o = {}; x.searchParams.forEach((v, k) => { if (/^(utm_|fbclid|c$|gclid)/.test(k)) o[k] = /fbclid|gclid/.test(k) ? 'set' : v.slice(0, 80); }); return { path: x.pathname, q: o }; } catch (e) { return null; } };
    const t = r.track || {};
    const host = (u) => { try { return new URL(String(u || '')).host; } catch (e) { return ''; } };
    res.status(200).json({ status: r.status, created: r.created, page: q(r.page), trackUrl: q(t.url), referrer: host(r.referrer || t.referrer), utm: r.utm || null, batch: r.batch || r.lot || null, token: r.token ? 'set' : '',
      fbc: t.fbc ? 'set' : '', sent: Object.keys(C.recOf(r)), delivered: r.delivered || r.sentAt || (r.cards || []).map((c) => c.sentAt || c.delivered || '').filter(Boolean),
      trail: (r.trail || []).map((x) => [String(x.at || '').slice(11, 19), x.ev || x.kind || '', String(x.note || '').slice(0, 40)]) });
    return;
  }
  // ?cardsame=<order id>&with=<order id>: where one order's buyer came from, by her phone (never shown): the same phone as
  // the other order, on the WhatsApp wave's list (lot, message, sent when), her leads (source, form campaign id, when), and
  // the card messages to her number before the order (template purpose and time). Yes/no and times only (24.11).
  if (req.query && req.query.cardsame) {
    const C = require('./_lib/card-sarbatori');
    const list = await readJSON(C.KEY, []);
    const r = C.byId(list, String(req.query.cardsame)), w = req.query.with ? C.byId(list, String(req.query.with)) : null;
    if (!r) { res.status(404).json({ error: 'not_found' }); return; }
    const d9x = (p) => String(p || '').replace(/\D/g, '').slice(-9), k = d9x(r.phone);
    const [st, sent, leads, convos] = await Promise.all([readJSON('cardblast/state.json', null), readJSON('cardblast/sent.json', null), readJSON('data/leads.json', []), readJSON('data/whatsapp-conversations.json', [])]);
    const p = st && (st.list || []).find((x) => x.k === k), sm = sent && sent[k];
    const mine = (leads || []).filter((l) => d9x(l.phone) === k).map((l) => ({ at: l.createdAt, source: l.source || '', campaignId: (l.form && l.form.campaignId) || '', form: (l.form && l.form.name) || '', interest: String(l.interest || '').slice(0, 60) }));
    const msgs = [];
    (convos || []).filter((c) => d9x(c.phone) === k).forEach((c) => (c.messages || []).forEach((m) => { if (m && m.direction === 'out' && String(m.timestamp || '') <= String(r.created)) msgs.push({ at: m.timestamp, step: m.cardStep || '', order: m.cardOrder ? String(m.cardOrder).slice(0, 8) : '', type: m.type || '', start: String(m.text || '').slice(0, 50) }); }));
    const others = list.filter((x) => x !== r && d9x(x.phone) === k).map((x) => ({ id: String(x.id).slice(0, 8), created: x.created, via: x.via || '', status: x.status, tier: x.tier }));
    // after the order: our messages (delivered / read), hers (a button's words or „text”), and whether the desk talked to her
    const after = [];
    (convos || []).filter((c) => d9x(c.phone) === k).forEach((c) => (c.messages || []).forEach((m) => { if (m && String(m.timestamp || '') > String(r.created)) after.push(m.direction === 'out' ? { at: m.timestamp, out: true, type: m.type || '', status: m.status || '', step: m.cardStep || '', by: m.sentByName || '' } : { at: m.timestamp, in: true, what: m.type === 'button' || m.type === 'interactive' ? 'buton: ' + String(m.text || '').slice(0, 30) : 'text' }); }));
    const called = (await require('./_lib/card-who').calledMap().catch(() => new Map())).get(k) || null;
    res.status(200).json({ ok: true, status: r.status, pay: r.pay, after: after.sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-12), called, leadCall: r.leadCall || null, samePhoneAsWith: w ? d9x(w.phone) === k : null, wave: p ? { batch: p.batch || 1, pre: p.pre || st.pre || '', sentAt: sm && !sm.e ? sm.at : '', failed: sm && sm.e ? sm.code || 'err' : '' } : null,
      leads: mine, otherOrders: others, messagesBefore: msgs.sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(-8) });
    return;
  }
  // POST ?cardfailpay=<order id>: the owner's one message to a client whose online payment failed (24.11, template
  // „failpay”, his words, one link button to her signed pay link); only while the order still waits and only once
  if (req.query && req.query.cardfailpay && req.method === 'POST') {
    const C = require('./_lib/card-sarbatori'), WA = require('./_lib/whatsapp'), WT = require('./_lib/wa-templates');
    const list = await readJSON(C.KEY, []);
    const r = C.byId(list, String(req.query.cardfailpay));
    if (!r) { res.status(404).json({ error: 'not_found' }); return; }
    if (r.status !== 'asteptare') { res.status(409).json({ error: 'not_waiting', status: r.status }); return; }
    if (r.failpay) { res.status(409).json({ error: 'sent_already', at: r.failpay.at }); return; }
    const { t } = await C.templates();
    const tpl = t.failpay2;
    const cfg = await WA.loadConfig();
    const n = cfg.numbers[r.city];
    if (!tpl || !n || !WT.approvedFor(tpl, n.wabaId)) { res.status(409).json({ error: 'not_approved' }); return; }
    const link = require('./_lib/pay').cardLink(r.id), q = new URL(link).searchParams;
    const name = C.greetName(r) || 'dragă';
    const x = await WA.sendWhatsApp({ phone: r.phone, template: (tpl.meta[n.wabaId] || {}).name || tpl.name, language: 'ro', params: [name], from: r.city, buttonUrl: { index: 0, text: q.get('c') + '~' + q.get('t') } });
    const l2 = await readJSON(C.KEY, []), y = C.byId(l2, r.id);
    if (x.sent && y) { y.failpay = { at: new Date().toISOString() }; C.mark(y, 'failpay', 'mesaj trimis'); C.recOf(y).stop = C.recOf(y).stop || 'failpay'; await require('./_lib/store').writeJSON(C.KEY, l2); }
    if (x.sent) await C.logChat(r.phone, x.fromCity || r.city, r.name, tpl.body.replace('{{1}}', name), '', x.id, { cardOrder: r.id, cardStep: 'failpay', buttons: ['Linkul de plată'] }).catch(() => {});
    res.status(200).json({ ok: !!x.sent, error: x.sent ? '' : String(x.error || '').slice(0, 200) });
    return;
  }
  // ?cardpaylink=<order id (the whole id)>: her signed one-tap pay link, for the owner to send by hand (24.11); an order still
  // waiting only. The link pays only her own order.
  if (req.query && req.query.cardpaylink) {
    const C = require('./_lib/card-sarbatori');
    const id = String(req.query.cardpaylink);
    if (!/^[0-9a-f-]{36}$/.test(id)) { res.status(400).json({ error: 'bad_id' }); return; }
    const r = C.byId(await readJSON(C.KEY, []), id);
    if (!r || r.id !== id) { res.status(404).json({ error: 'not_found' }); return; }
    if (r.status === 'platit' || r.status === 'anulat') { res.status(409).json({ error: 'not_open', status: r.status }); return; }
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ ok: true, status: r.status, tier: r.tier, link: require('./_lib/pay').cardLink(r.id) });
    return;
  }
  // ?sitefunnel=YYYY-MM-DD: that day's site funnel (counts only): per source the steps, per card segment (utm_campaign or
  // the card page, phone / computer) the card's steps (24.11, to read what an ad's visitors did)
  if (req.query && req.query.sitefunnel) {
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.sitefunnel)) ? String(req.query.sitefunnel) : new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
    const doc = await readJSON('data/site/funnel-' + day + '.json', null).catch(() => null);
    const k = {}; Object.entries((doc && doc.k) || {}).forEach(([g, x]) => { k[g] = Object.fromEntries(Object.entries(x).filter(([n]) => n !== 'h')); });
    const camps = {}; Object.values((doc && doc.s) || {}).forEach((row) => { const c = (row && row[2]) || ''; if (c) camps[c] = (camps[c] || 0) + 1; });
    res.status(200).json({ ok: true, day, sources: (doc && doc.f) || {}, segments: k, campaigns: camps });
    return;
  }
  // ?fbform=card: the Meta lead forms the Cardul de Sărbători leads came from (the last 3 days), as Meta has them: the intro,
  // the questions, the end screen (title, text, button, where it goes), the privacy link (24.11, the owner)
  if (req.query && req.query.fbform) {
    const conn = await require('./_lib/facebook').loadConnection(readJSON);
    if (!conn.pageAccessToken) { res.status(200).json({ ok: false, error: 'no_page' }); return; }
    const leads = await readJSON('data/leads.json', []);
    const since = new Date(Date.now() - 3 * 864e5).toISOString();
    const orders = await readJSON('data/card-sarbatori.json', []);
    const forms = await readJSON('data/fb-forms.json', {}).catch(() => ({}));
    const fl = Array.isArray(forms) ? forms : Array.isArray(forms.forms) ? forms.forms : Object.entries(forms.forms || forms || {}).map(([id, f]) => Object.assign({ id }, f || {}));
    // ?fbform=active: every form of the page with a lead in the last 14 days (the treatments' forms: HIFU, Liposonix…)
    const act = String(req.query.fbform) === 'active';
    let actIds = [];
    if (act) {
      const lr = await fetch('https://graph.facebook.com/v25.0/' + encodeURIComponent(conn.pageId) + '/leadgen_forms?' + new URLSearchParams({ fields: 'id,name,status,leads.limit(1){created_time}', limit: '100', access_token: conn.pageAccessToken })).then((x) => x.json()).catch(() => ({}));
      const cut = Date.now() - 14 * 864e5;
      actIds = (lr.data || []).filter((f) => f.status === 'ACTIVE' && f.leads && f.leads.data && f.leads.data[0] && Date.parse(f.leads.data[0].created_time) > cut).map((f) => f.id);
    }
    const ids = act ? actIds : [...new Set([].concat(
      leads.filter((l) => l && l.form && l.form.id && String(l.createdAt || '') >= since && /card/i.test(String(l.interest || ''))).map((l) => l.form.id),
      orders.filter((r) => r && r.via === 'meta-form' && String(r.created || '') >= since && r.track && r.track.formId).map((r) => r.track.formId),
      fl.filter((f) => f && /card|sărb|sarb/i.test(String(f.name || '')) && String(f.lastAt || '') >= since).map((f) => f.id || f.formId)).filter(Boolean))];
    const fields = 'id,name,status,locale,questions,context_card{title,content,style,button_text},thank_you_page{title,body,button_text,button_type,website_url,business_phone_number,enable_messenger,gated_file},privacy_policy_url,follow_up_action_url,is_optimized_for_quality,leads_count';
    const out = [];
    for (const id of ids.slice(0, 12)) {
      const r = await fetch('https://graph.facebook.com/v25.0/' + encodeURIComponent(id) + '?' + new URLSearchParams({ fields, access_token: conn.pageAccessToken })).then((x) => x.json()).catch((e) => ({ error: { message: e.message } }));
      out.push(r.error ? { id, error: String(r.error.message || '').slice(0, 200) } : r);
    }
    res.status(200).json({ ok: true, forms: out });
    return;
  }
  // ?cardretier=<card code>: a paid card's order as it stands (tier, sums, how and when it was paid, its sale row), to fix a
  // card issued on the wrong tier (24.11: a 290 card entered as 990); POST &tier=290[&send=1]: the order, the card's credit,
  // the sale in Încasări and the picture made again on the right tier; with send=1 the card goes to her again with a short
  // apology (a plain message inside the 24 h window, else the card template with the apology in its free line)
  if (req.query && req.query.cardretier) {
    const C = require('./_lib/card-sarbatori'), { writeJSON } = require('./_lib/store');
    const list = await readJSON(C.KEY, []);
    const f = C.findCard(list, String(req.query.cardretier));
    if (!f) { res.status(404).json({ error: 'not_found' }); return; }
    const sales = await readJSON('data/sales.json', []);
    const sale = sales.find((x) => x && x.source === 'incasare' && x.cardOrderId === f.r.id && x.kind !== 'refund');
    const view = () => ({ status: f.r.status, tier: f.r.tier, qty: f.r.qty, amount: f.r.amount, paidAmount: f.r.paidAmount, credit: f.r.credit, paidVia: f.r.paidVia, payMethod: f.r.payMethod, paidAt: f.r.paidAt, via: f.r.via,
      match: f.r.match || null, card: { value: f.c.value, used: C.usedOf(f.c), gift: f.c.gift ? f.c.gift.state || 'open' : null }, sale: sale ? { amount: sale.amount, method: sale.method, date: sale.date, treatment: sale.treatment } : null,
      trail: (f.r.trail || []).slice(-8).map((e) => [String(e.at || '').slice(0, 16), e.ev, String(e.note || '').slice(0, 40)]) });
    if (req.method !== 'POST') { res.status(200).json(Object.assign({ ok: true }, view())); return; }
    const tier = Number(req.query.tier);
    if (!C.TIERS[tier] || C.usedOf(f.c) > 0 || f.r.qty > 1 || f.r.status !== 'platit') { res.status(409).json(Object.assign({ error: 'cannot' }, view())); return; }
    const before = view();
    const credit = C.TIERS[tier];
    Object.assign(f.r, { tier, amount: tier, paidAmount: tier, credit });
    f.c.value = credit; f.c.img = '';
    C.mark(f.r, 'retier', tier + ' lei, credit ' + credit + ' (corectat)');
    await writeJSON(C.KEY, list);
    if (sale) { sale.amount = tier; sale.treatment = 'Card de Sărbători · plătești ' + tier + ' lei, credit ' + credit.toLocaleString('ro-RO') + ' lei'; sale.note = String(sale.note || '') + ' · corectat din ' + before.amount + ' lei'; await writeJSON('data/sales.json', sales); }
    let sent = null;
    if (req.query.send === '1') {
      const l2 = await readJSON(C.KEY, []); const g = C.findCard(l2, String(req.query.cardretier));
      const sorry = 'Ne cerem scuze pentru greșeala din mesajul anterior: cardul tău corect este cel de mai sus, cu ' + credit.toLocaleString('ro-RO') + ' lei credit.';
      const inWin = await C.inWindow(g.r.phone, Date.now()).catch(() => false);
      if (inWin) {
        const png = await C.image(g.r, g.c);
        const WA = require('./_lib/whatsapp');
        const m = C.cardText(g.r, g.c);
        const y = await WA.sendMedia({ phone: g.r.phone, from: g.r.city, buf: png, mime: 'image/png', filename: 'Cardul de Sarbatori.png', caption: m.text + '\n\n' + sorry });
        sent = { how: y.sent ? 'direct' : '', error: y.sent ? '' : y.error };
        if (y.sent) await C.logChat(g.r.phone, y.fromCity || g.r.city, g.r.name, m.text + '\n\n' + sorry, '', y.id, { cardOrder: g.r.id, cardStep: 'card' });
      } else {
        const orig = C.cardText; // the card template, its free line carrying the apology
        const png = await C.image(g.r, g.c);
        const m = orig(g.r, g.c); m.vars.cadou = sorry + ' ' + (m.vars.cadou || '');
        const x = await C.say('card', g.r, m.vars, m.text + '\n\n' + sorry, png, g.c.code).catch((e) => ({ sent: false, error: e.message }));
        sent = { how: x.sent ? x.how : '', error: x.sent ? '' : x.error };
      }
      g.c.sent = { at: new Date().toISOString(), how: sent.how || '', error: sent.error || '' };
      C.mark(g.r, 'card_sent', sent.how ? 'ok, corectat' : 'netrimis');
      await writeJSON(C.KEY, l2);
    }
    res.status(200).json({ ok: true, before, after: view(), sent });
    return;
  }
  // POST ?cardvia=<order id>&via=clinica: a card paid on the POS but entered as paid online (25.11, Arad): the payment set to
  // the clinic's card (POS), so the POS list matches it; the card's credit and gift stay as they were (the owner's call)
  if (req.query && req.query.cardvia && req.method === 'POST') {
    const C = require('./_lib/card-sarbatori'), { writeJSON } = require('./_lib/store');
    const list = await readJSON(C.KEY, []);
    const r = list.find((x) => x && x.id === String(req.query.cardvia));
    if (!r || r.status !== 'platit') { res.status(404).json({ error: 'not_found' }); return; }
    r.paidVia = 'clinica'; r.payMethod = 'card';
    C.mark(r, 'via', 'plătit în clinică pe POS (corectat; creditul și cadoul rămân)');
    await writeJSON(C.KEY, list);
    const sales = await readJSON('data/sales.json', []);
    const sale = sales.find((x) => x && x.source === 'incasare' && x.cardOrderId === r.id && x.kind !== 'refund');
    if (sale) { sale.online = false; sale.method = 'card'; sale.note = String(sale.note || '').replace(/^Online \(myPOS\)/, 'În clinică (POS)'); await writeJSON('data/sales.json', sales); }
    res.status(200).json({ ok: true, sale: sale ? { online: sale.online, method: sale.method, note: sale.note, amount: sale.amount } : null });
    return;
  }
  if (req.query && req.query.cardrecent) {
    const C = require('./_lib/card-sarbatori');
    const list = await readJSON(C.KEY, []);
    const since = Date.now() - 2 * 864e5;
    const path = (u) => { try { const x = new URL(String(u || '')); return x.pathname + (x.search ? '?' + [...x.searchParams.keys()].join('&') : ''); } catch (e) { return ''; } };
    res.status(200).json((list || []).filter((r) => Date.parse(r.created) > since).map((r) => ({ id: r.id, created: r.created, tier: r.tier, amount: r.amount, city: r.city, status: r.status, via: r.via, pay: r.pay,
      page: path(r.page), ref: path(r.referrer || r.ref), utm: r.utm || null, batch: r.batch || r.lot || null, trail: (r.trail || r.log || []).map((t) => ({ at: t.at, kind: t.kind || t.what || t.type || '' })).slice(0, 20),
      checkout: r.checkout ? { opened: r.checkout.openedAt || r.checkout.at || '', back: r.checkout.backAt || '' } : null })));
    return;
  }
  // ?paylink=290: a myPOS payment link of that sum (the owner, 25.11: „vreau doar linkul de plată pentru 290 lei, trimite-mi tu”).
  // Only the sums he asked for; one link per sum and day (the same one again on a second call); no names or phones here
  // 1200 (George 29.11: „fă-mi un link de plată de 1200 lei să văd eu cu ochii mei dacă merge”): his test of myPOS's limit on
  // one payment, the whole sum on one page (no parts), not a sale when paid (api/_lib/pay.js custom, ref test-…)
  if (req.query && req.query.paylink) {
    const ASKED = { 290: {}, 1200: { test: true } };
    const amount = Number(req.query.paylink);
    if (!ASKED[amount]) { res.status(400).json({ error: 'sum_not_asked' }); return; }
    const isTest = !!ASKED[amount].test;
    const S = require('./_lib/store'), P = require('./_lib/pay');
    const day = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
    const ref = (isTest ? 'test-' : 'link-') + amount + '-' + day;
    const doc = 'data/pay/custom-' + ref + '.json';
    let had = await S.readJSON(doc, null);
    if (had && had.url) { res.status(200).json({ ok: true, amount, url: had.url, orderId: had.orderId, again: true }); return; }
    const list = (await S.readJSON('data/pay/custom.json', [])) || [];
    if (!list.some((x) => x && x.ref === ref)) await S.writeJSON('data/pay/custom.json', list.concat(Object.assign({ ref, amount, title: isTest ? 'Test limită myPOS Centrul360' : 'Plată Centrul360', at: new Date().toISOString() }, isTest ? { whole: true } : {})).slice(-200));
    const o = await P.createOrder({ kind: 'custom', ref, input: {}, host: 'www.centrul360.com', track: null });
    if (!o || o.error) { res.status(500).json({ error: (o && o.error) || 'order_failed' }); return; }
    const l = await P.link(o.orderId, o.key);
    if (!l || !l.url) { res.status(500).json({ error: (l && l.error) || 'link_failed', status: l && l.status, message: l && l.message, orderId: o.orderId }); return; }
    await S.writeJSON(doc, { ref, amount, orderId: o.orderId, url: l.url, at: new Date().toISOString() });
    res.status(200).json({ ok: true, amount, url: l.url, orderId: o.orderId });
    return;
  }
  // ?mypostx=6: myPOS's transactions of the last N hours (25.11: two clients' online payments „could not be processed”): type,
  // sum, status words and the keys myPOS sends; never a card number, a name, an email or a phone
  if (req.query && req.query.mypostx) {
    const M = require('./_lib/mypos'), ST = require('./_lib/store');
    const conn = await M.loadConn(ST.readJSON);
    const h = Math.min(72, Math.max(1, Number(req.query.mypostx) || 6));
    try {
      const list = await M.listTransactions(conn, Date.now() - h * 3600e3, Date.now());
      const SECRET = /pan|card|name|email|mail|phone|gsm|client|customer|holder|address|ip/i;
      const keys = [...new Set(list.flatMap((t) => Object.keys(t || {})))].filter((k) => !SECRET.test(k));
      const rows = list.slice(-60).map((t) => { const o = {}; keys.forEach((k) => { const v = t[k]; if (v !== null && v !== undefined && v !== '' && typeof v !== 'object') o[k] = String(v).slice(0, 60); }); return o; });
      res.status(200).json({ ok: true, hours: h, n: list.length, keys, rows });
    } catch (e) { res.status(200).json({ error: e.code || 'mypos_failed', status: e.status || 0, message: String(e.message || '').slice(0, 200) }); }
    return;
  }
  // ?winback=list|status|template, POST ?winback=send { go: true }: the win-back of the site's unfinished payments (George 27.11,
  // api/_lib/pay-winback.js): counts and kinds only, never a name or a phone. ?winback=testlink&id=<test order>: the saved
  // checkout's link of a test order (to look at the page)
  if (req.query && req.query.winback) {
    const W = require('./_lib/pay-winback');
    const q = String(req.query.winback);
    let r;
    if (q === 'send') {
      if (req.method !== 'POST') { res.status(405).json({ error: 'post_only' }); return; }
      let b = req.body || {}; if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
      r = await W.send({ go: b.go === true });
    } else if (q === 'template') { const t = await W.template(true); r = { state: t.state, sentNow: t.sentNow, name: t.name, accounts: t.accounts }; }
    else if (q === 'list') r = await W.send({ go: false });
    else if (q === 'testlink') {
      const { data: o } = await require('./_lib/pay').readOrder(String(req.query.id || ''));
      r = o && o.test ? { url: 'https://www.centrul360.com/api/pay-go?w=' + W.wOf(o.id) } : { error: 'only_test_orders' };
    } else r = await W.status();
    res.status(r && r.error && q !== 'send' && q !== 'list' ? 400 : 200).json(r);
    return;
  }
  // ?payopen=1: the checkout's open orders and what myPOS says of each payment request now (kind, sum, status as myPOS writes
  // it, the booking text match), no names or phones; ?payopen=sweep runs the sweep once
  if (req.query && req.query.payopen) {
    const P = require('./_lib/pay'), RQ = require('./_lib/mypos-requests'), ST = require('./_lib/store');
    // ?payopen=diag&days=7[&ask=1]: every checkout order of those days as the payment saw it (read only; no names, no phones):
    // its kind, sum and status, where she came from and in which app's browser, what the page did (the trace, in seconds from
    // the order), the myPOS request and the error kept; ask=1 asks myPOS again for the last word on the unpaid ones. One short
    // hash per phone, so one client's tries show together (and whether a later try was paid). The owner, 27.11: „dai un deep
    // dig pentru erori, ne-ar costa cei mai mulți bani”.
    if (req.query.payopen === 'diag') {
      const days = Math.min(30, Math.max(1, Number(req.query.days) || 7)), since = Date.now() - days * 864e5;
      const idx = ((await ST.readJSON('data/pay-index.json', [])) || []).filter((x) => x && Date.parse(x.at) >= since);
      const hp = (ph) => { const d = String(ph || '').replace(/\D/g, '').slice(-9); return d ? require('crypto').createHash('sha256').update('c360|' + d).digest('hex').slice(0, 8) : ''; };
      const ask = !!req.query.ask, rq = ask ? await RQ.active(ST).catch(() => null) : null;
      const out = [];
      for (const x of idx) {
        const o = await ST.readJSON('data/pay/' + x.id + '.json', null).catch(() => null);
        if (!o) continue;
        const t0 = Date.parse(o.createdAt) || 0, sec = (a) => (Date.parse(a) ? Math.round((Date.parse(a) - t0) / 1000) : null);
        let mp = '';
        if (rq && o.request && o.request.code && o.status !== 'paid') { try { mp = (await RQ.status(rq, o.request.code)).status; } catch (e) { mp = 'eroare ' + (e.status || e.code || ''); } }
        const src = o.src || {};
        out.push({ id: o.id, at: o.createdAt, kind: o.kind, amount: o.amount, status: o.status, test: !!o.test, provider: o.provider || '', who: hp(o.phone), contact: !!o.phone,
          app: src.app || '', from: src.from || '', land: src.land || '', request: o.request && o.request.code ? sec(o.request.at) : null, tried: o.requestTried ? sec(o.requestTried) : null,
          linkError: o.linkError ? [o.linkError.code, o.linkError.status, String(o.linkError.message || '').slice(0, 140)].join(' ') : '',
          trace: (o.trace || []).map((e) => sec(e.at) + 's ' + e.step + ':' + e.code), mypos: mp, paid: o.paidAt ? sec(o.paidAt) : null, method: (o.mypos || {}).method || '', fallback: o.fallback ? o.fallback.kind : '',
          refused: o.refusedAt ? sec(o.refusedAt) : null, refusedTold: !!o.refusedTold, probable: o.probable ? o.probable.ref + ' ' + sec(o.probable.at) + 's' : '', lead: !!o.leadId });
      }
      res.status(200).json({ days, n: out.length, orders: out });
      return;
    }
    // ?payopen=link&id=<order>: that order as the checkout left it (read only: it makes nothing at myPOS): contact given or
    // not, its request code, the last error myPOS gave (linkError) and what the page and the tap's tab saw (trace)
    if (req.query.payopen === 'link') {
      const o = await ST.readJSON('data/pay/' + String(req.query.id || '').replace(/[^\w-]/g, '') + '.json', null).catch(() => null);
      if (!o) { res.status(404).json({ error: 'not_found' }); return; }
      res.status(200).json({ kind: o.kind, ref: o.ref ? 'set' : 'none', phone: o.phone ? 'set' : 'none', name: o.name ? 'set' : 'none', status: o.status, provider: o.provider,
        code: (o.request && o.request.code) || null, requestAt: (o.request && o.request.at) || null, requestTried: o.requestTried || null, linkError: o.linkError || null, fallback: o.fallback || null, trace: o.trace || [] });
      return;
    }
    // ?payopen=ask&id=<order>: what myPOS says now of that order's payment request (read only)
    if (req.query.payopen === 'ask') {
      try { res.status(200).json(await P.requestState(String(req.query.id || '').replace(/[^\w-]/g, '')) || { error: 'no_request' }); }
      catch (e) { res.status(200).json({ error: e.code || 'mypos_failed', status: e.status || 0, message: String(e.message || '').slice(0, 200) }); }
      return;
    }
    // ?payopen=byref&ref=<card or booking id>: the checkout's orders for it (paid recently or open), no names or phones;
    // POST ?payopen=marktest&ref=…: those orders marked as a test (the owner's own payments: out of the checkout's counts)
    if (req.query.payopen === 'byref' || (req.query.payopen === 'marktest' && req.method === 'POST')) {
      const ref = String(req.query.ref || '').slice(0, 120);
      if (!ref) { res.status(400).json({ error: 'missing_ref' }); return; }
      const paid = (await ST.readJSON('data/pay-paid.json', [])) || [], open = (await ST.readJSON('data/pay-open.json', [])) || [];
      const ids = [...new Set(paid.map((x) => x.id).concat(open.map((x) => x.id)))].slice(-300);
      const out = [];
      for (const id of ids) {
        const o = await ST.readJSON('data/pay/' + id + '.json', null).catch(() => null);
        if (!o || o.ref !== ref) continue;
        if (req.query.payopen === 'marktest' && !o.test) { Object.assign(o, { test: true, testMarkedAt: new Date().toISOString(), testWhy: 'plata proprietarului (test)' }); await ST.writeJSON('data/pay/' + o.id + '.json', o, { quiet: true }); }
        out.push({ id: o.id, kind: o.kind, amount: o.amount, status: o.status, paidAt: o.paidAt || '', src: (o.mypos || {}).src || '', method: (o.mypos || {}).method || '', test: !!o.test, handled: !!o.handled });
      }
      if (req.query.payopen === 'marktest' && out.length) {
        const pl = (await ST.readJSON('data/pay-paid.json', [])) || [], set = new Set(out.map((x) => x.id));
        await ST.writeJSON('data/pay-paid.json', pl.map((x) => (set.has(x.id) ? Object.assign({}, x, { test: true }) : x)), { quiet: true });
      }
      res.status(200).json({ ok: true, orders: out });
      return;
    }
    // ?payopen=recovery: the recovery message (api/_lib/pay-recovery.js) as a dry run: what is due now and why each waits or is
    // skipped, nothing sent or written; its template's state at Meta (made and sent for approval the first time). POST
    // ?payopen=recoveryon with {"on": true|false}: switched on / off (it sends only with the template approved)
    if (req.query.payopen === 'recovery' || (req.query.payopen === 'recoveryon' && req.method === 'POST')) {
      const R = require('./_lib/pay-recovery');
      if (req.query.payopen === 'recoveryon') { const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}; res.status(200).json({ ok: true, on: await R.setOn(b.on === true) }); return; }
      const t = await R.template(!!req.query.fresh).catch((e) => ({ state: 'eroare: ' + e.message }));
      res.status(200).json({ on: await R.on(), template: { state: t.state, sentNow: t.sentNow || undefined, name: t.name, accounts: t.accounts }, counts: await R.counts(), dry: await R.run(P, { dry: true }).catch((e) => ({ error: e.message })) });
      return;
    }
    // ?payopen=fast: the fast recovery message (api/_lib/pay-recovery-fast.js, 4.12) as a dry run, its switch, its template's
    // state at Meta (made and sent the first time). POST ?payopen=faston with {"on": true|false, "quietFrom"?, "quietTo"?,
    // "video"?}: switched on / off (it sends only with the template approved)
    if (req.query.payopen === 'fast' || (req.query.payopen === 'faston' && req.method === 'POST')) {
      const F = require('./_lib/pay-recovery-fast');
      if (req.query.payopen === 'faston') { const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {}; res.status(200).json({ ok: true, settings: await F.setOn(b.on === true, b) }); return; }
      res.status(200).json({ status: await F.status().catch((e) => ({ error: e.message })), dry: await F.run(P, { dry: true }).catch((e) => ({ error: e.message })) });
      return;
    }
    // POST ?payopen=cleantest: the checkout's test orders out of the open list (cancelled, test): the ones with the test
    // number 0700000000 (the speed tests, 23.11) and the two card test orders made without a phone (23.11). Counts back.
    if (req.query.payopen === 'cleantest' && req.method === 'POST') {
      const TEST_IDS = ['C360-mwtea6st13ada332', 'C360-mwtf6k1u70e7b99d'];
      const open = (await ST.readJSON('data/pay-open.json', [])) || [], gone = new Set();
      for (const it of open) {
        const o = await ST.readJSON('data/pay/' + it.id + '.json', null).catch(() => null);
        if (!o || o.status !== 'open') continue;
        const t = String(o.phone || '').replace(/\D/g, '').slice(-9) === '700000000' || (TEST_IDS.includes(o.id) && !o.phone);
        if (!t) continue;
        Object.assign(o, { status: 'cancelled', test: true, cancelledBy: 'test', cancelledAt: new Date().toISOString() });
        await ST.writeJSON('data/pay/' + o.id + '.json', o, { quiet: true });
        gone.add(o.id);
      }
      if (gone.size) { const l = (await ST.readJSON('data/pay-open.json', [])) || []; await ST.writeJSON('data/pay-open.json', l.filter((x) => !gone.has(x.id)), { quiet: true }); }
      res.status(200).json({ ok: true, cancelled: gone.size, open: open.length - gone.size });
      return;
    }
    if (req.query.payopen === 'sweep') { res.status(200).json(await P.sweep().catch((e) => ({ error: e.message }))); return; }
    const open = await readJSON('data/pay-open.json', []), r = await RQ.active(ST), out = [];
    for (const it of (open || []).slice(0, 15)) {
      const o = (await ST.readJSON('data/pay/' + it.id + '.json', null).catch(() => null)) || {};
      let st = null; try { st = o.request && o.request.code && r ? await RQ.status(r, o.request.code) : null; } catch (e) { st = { error: e.code || e.message, status: e.status }; }
      out.push({ id: it.id, at: it.at, kind: o.kind, amount: o.amount, provider: o.provider, status: o.status, code: o.request && o.request.code, contact: !!o.phone, linkError: o.linkError || undefined, fallback: o.fallback ? o.fallback.kind : undefined, trace: (o.trace || []).slice(-6).map((t) => t.step + (t.code ? ':' + t.code : '')).join(' ') || undefined, mypos: st && { status: st.status, amount: st.amount, currency: st.currency, bookingMatch: st.bookingText === it.id, booking: String(st.bookingText || '').slice(0, 40), error: st.error } });
    }
    const R = require('./_lib/pay-recovery');
    res.status(200).json({ open: (open || []).length, tick: await ST.readJSON('data/pay-tick.json', null).catch(() => null), recovery: Object.assign({ on: await R.on().catch(() => false) }, await R.counts().catch(() => ({}))), out });
    return;
  }
  // ?mprlive=1: the payment requests route's state (no keys); POST {"on": true|false} switches it on the site (the owner)
  if (req.query && req.query.mprlive) {
    const RQ = require('./_lib/mypos-requests'), ST = require('./_lib/store');
    // the owner's 1 leu test was paid but its order lost the request's code (23.11): taken as passed when myPOS shows a real
    // 1 leu online payment in the last day (the account's own transactions)
    if (req.method === 'POST' && req.body && req.body.testSeen) {
      const pays = await require('./_lib/card-sarbatori').scanMypos(2).catch(() => null);
      const list = Array.isArray(pays) ? pays : (pays && (pays.pays || pays.online)) || [];
      const one = list.find((p) => Math.abs(Number(p.amount) - 1) < 0.01 && Date.now() - Date.parse(p.at) < 864e5);
      if (!one) { res.status(409).json({ error: 'no_1_leu_payment_seen' }); return; }
      await RQ.note(ST, { testPassedAt: new Date().toISOString(), testOrder: 'seen ' + one.at });
    }
    if (req.method === 'POST' && req.body && 'on' in req.body) { const r = await RQ.setLive(ST, !!req.body.on); res.status(r.error ? 400 : 200).json(Object.assign(r, { state: RQ.adminOf(await RQ.active(ST)) })); return; }
    if (req.method === 'POST') { res.status(200).json({ ok: true, state: RQ.adminOf(await RQ.active(ST)) }); return; }
    res.status(200).json(RQ.adminOf(await RQ.active(ST)));
    return;
  }
  // ?cardlink=<cardId>: the card's one-tap pay link (api/_lib/pay.js cardLink), only for a test card (phone 0700000000)
  if (req.query && req.query.cardlink) {
    const C = require('./_lib/card-sarbatori');
    const r = C.byId(await readJSON(C.KEY, []), String(req.query.cardlink));
    if (!r || String(r.phone || '').replace(/\D/g, '').slice(-9) !== '700000000') { res.status(404).json({ error: 'not_a_test_card' }); return; }
    res.status(200).json({ link: require('./_lib/pay').cardLink(r.id) });
    return;
  }
  // ?capilast=1: the Conversions API's last sends (when, kind, mode, event names, how many, ok), nothing about the people
  if (req.query && req.query.capilast) {
    const st = (await readJSON(require('./_lib/meta-capi').STATUS_KEY, {})) || {};
    res.status(200).json({ lastOk: st.lastOk || '', lastError: st.lastError || null, last: (st.last || []).map((e) => ({ at: e.at, kind: e.kind, mode: e.mode, names: e.names, n: e.n, ok: e.ok, error: e.error ? String(e.error).slice(0, 120) : undefined })) });
    return;
  }
  // ?mprprobe=1: myPOS payment requests, a few forms of a 1 leu request and myPOS's answers (api/_lib/mypos-requests.js)
  if (req.query && req.query.mprprobe) {
    res.status(200).json(await require('./_lib/mypos-requests').probeCreate(require('./_lib/store'), String(req.query.mprprobe)).catch((e) => ({ error: e.code || e.message, status: e.status || 0, message: e.message })));
    return;
  }
  // ?docfile=<path>: one of the owner's documents (Regulament intern, Fișa postului, „De făcut”'s print files) as a file,
  // for the owner's own copies outside the portal (same reach as the portal's owner; nothing else in the store)
  if (req.query && req.query.docfile) {
    const p = String(req.query.docfile);
    // the message templates' pictures too (what a wave sends, shown to the owner before it goes)
    const img = /^(?:wa-templates|fastcash)\/[\w.-]+\.(png|jpe?g|webp)$/.exec(p);
    if (!img && !/^(?:regulament|fise-post|todo)\/[\w-]+\.pdf$/.test(p)) { res.status(400).json({ error: 'invalid_path' }); return; }
    const buf = await require('./_lib/store').readBinary(p);
    if (!buf) { res.status(404).json({ error: 'not_found' }); return; }
    res.setHeader('Content-Type', img ? (img[1] === 'png' ? 'image/png' : img[1] === 'webp' ? 'image/webp' : 'image/jpeg') : 'application/pdf');
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).send(Buffer.from(buf));
    return;
  }
  // ?wamkt=<from Unix seconds>: the marketing messages' cost from then to now (api/_lib/wa-cost.js rangeMarketing), a check
  if (req.query && req.query.wamkt) {
    res.status(200).json(await require('./_lib/wa-cost').rangeMarketing(readJSON, Number(req.query.wamkt) || 0, Math.floor(Date.now() / 1000)).catch((e) => ({ error: e.message })));
    return;
  }
  // ?wacost=YYYY-MM (or 1: this month): what Meta says the WhatsApp messages cost, per city, read now (api/_lib/wa-cost.js)
  if (req.query && req.query.wacost) {
    const m = /^\d{4}-\d{2}$/.test(req.query.wacost) ? req.query.wacost : new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date()).slice(0, 7);
    res.status(200).json({ month: m, cities: await require('./_lib/wa-cost').probe(m).catch((e) => ({ error: e.message })) });
    return;
  }
  if (req.query && req.query.wahealth) {
    const cfg = await WA.loadConfig().catch(() => ({}));
    const get = async (path, token, fields) => {
      const r = await fetch(WA.GRAPH + '/' + encodeURIComponent(path) + '?' + new URLSearchParams({ fields, access_token: token })).catch((e) => ({ ok: false, json: async () => ({ error: { message: e.message } }) }));
      const j = await r.json().catch(() => ({}));
      return j && j.error ? { error: String(j.error.message || 'eroare').replace(/\d{8,}/g, '…').slice(0, 200) } : j;
    };
    const out = {};
    for (const city of Object.keys((cfg && cfg.numbers) || {})) {
      const n = cfg.numbers[city] || {};
      if (!n.token || !n.phoneId) { out[city] = { error: 'numărul nu e conectat' }; continue; }
      const ph = await get(n.phoneId, n.token, 'health_status,status,quality_rating,messaging_limit_tier');
      let wb = n.wabaId ? await get(n.wabaId, n.token, 'name,currency,timezone_id,account_review_status,ownership_type,owner_business_info,on_behalf_of_business_info,primary_funding_id,purchase_order_number') : {};
      // some accesses may not read the payment fields: the rest still helps
      const fundingError = wb.error;
      if (wb.error && n.wabaId) wb = await get(n.wabaId, n.token, 'name,currency,timezone_id,account_review_status,ownership_type,owner_business_info,on_behalf_of_business_info');
      const hs = ph.health_status || {};
      out[city] = {
        account: wb.name || '', owner: (wb.owner_business_info || {}).name || '', links: req.query.wahealth === 'links' && n.wabaId ? { waba: String(n.wabaId), owner: String((wb.owner_business_info || {}).id || '') } : undefined, onBehalfOf: (wb.on_behalf_of_business_info || {}).name || undefined,
        ownership: wb.ownership_type, review: wb.account_review_status, currency: wb.currency || '(nesetată)', timezone: wb.timezone_id || '(nesetat)',
        paymentAttached: fundingError ? 'nu pot citi: ' + fundingError : !!wb.primary_funding_id,
        number: { status: ph.status, quality: ph.quality_rating, tier: ph.messaging_limit_tier, error: ph.error },
        canSend: hs.can_send_message || '?',
        entities: (hs.entities || []).map((e) => ({ type: e.entity_type, canSend: e.can_send_message,
          errors: (e.errors || []).map((x) => ({ code: x.error_code, what: x.error_description, fix: x.possible_solution })),
          info: e.additional_info })),
        error: wb.error,
      };
    }
    out.resend = await readJSON(require('./_lib/wa-resend-once').KEY, null).then((r) => r && { phase: r.phase, sent: r.sent, failed: r.failed, total: r.total, skipped: r.skipped, why: r.why, at: r.at }).catch(() => null);
    if (req.query.wahealth === 'todo') out.todo = await require('./_lib/wa-resend-once').todo().then((t) => ({ n: t.list.length, skipped: t.skipped, items: t.list.map((x) => ({ tpl: x.tpl.label, failedAt: x.msg.timestamp, appt: x.appt.date + ' ' + x.appt.time })) })).catch((e) => ({ error: e.message }));
    res.status(200).json(out);
    return;
  }
  // ?leadq=1: the Facebook/Instagram leads' quality by week (booked, came), to compare the ad accounts (counts only)
  if (req.query && req.query.leadq) {
    const [leads, appts] = await Promise.all([readJSON('data/leads.json', []), readJSON('data/appointments.json', [])]);
    const d9 = (x) => String(x || '').replace(/\D/g, '').slice(-9);
    const byPh = new Map(); appts.forEach((a) => { const k = d9(a.clientPhone); if (k.length === 9) (byPh.get(k) || byPh.set(k, []).get(k)).push(a); });
    const wk = (iso) => { const t = new Date(iso); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day); return t.toISOString().slice(0, 10); };
    const out = {}; const keys = {};
    leads.forEach((l) => {
      const src = String(l.source || '').toLowerCase(); Object.keys(l).forEach((x) => { keys[x] = 1; });
      if (!/facebook|instagram|meta|fb|lead ?form|formular/.test(src + ' ' + String(l.formName || l.form || '')) && !l.adId && !l.formId) return;
      const w = wk(l.createdAt || ''); if (!w || w < '2026-09-29') return;
      const o = out[w] = out[w] || { leads: 0, booked: 0, came: 0, acct: {} };
      o.leads++; const a = (byPh.get(d9(l.phone)) || []).filter((x) => String(x.createdAt || x.date || '') >= String(l.createdAt || '').slice(0, 10) && x.status !== 'anulata' && x.status !== 'concediu');
      if (a.length) o.booked++; if (a.some((x) => x.status === 'finalizata' && !x.noShow)) o.came++;
      const ac = String(l.adAccount || l.accountId || (l.meta && l.meta.account) || '?'); o.acct[ac] = (o.acct[ac] || 0) + 1;
    });
    Object.values(out).forEach((o) => { o.bookedPct = Math.round(o.booked * 100 / o.leads); o.camePct = Math.round(o.came * 100 / o.leads); });
    res.status(200).json({ weeks: out, fields: Object.keys(keys).slice(0, 80) }); return;
  }
  // ?mxdiag=1: what Admin → Mesaje's list costs (sizes and read times of what it reads; counts only)
  if (req.query && req.query.mxdiag) {
    const t = {}, n = {}; const time = async (k, f) => { const a = Date.now(); const v = await f(); t[k] = Date.now() - a; return v; };
    const conv = await time('conversations', () => readJSON('data/whatsapp-conversations.json', []));
    n.conversations = conv.length; n.messages = conv.reduce((a, c) => a + ((c.messages || []).length), 0); n.bytes = JSON.stringify(conv).length;
    n.clients = (await time('clients', () => readJSON('data/clients.json', []))).length;
    n.leads = (await time('leads', () => readJSON('data/leads.json', []))).length;
    n.social = (await time('social', () => readJSON('data/social-conversations.json', []))).length;
    const rev = await readJSON('data/_rev.json', null);
    res.status(200).json({ ms: t, n, lastRev: rev }); return;
  }
  // ?ghldm=1: whether HighLevel still gets the Instagram and Messenger messages (its own Meta app has the access ours lacks):
  // per sub-account, the newest conversations' channel and date only (no names, no text)
  if (req.query && req.query.ghldm) {
    const G = require('./_lib/ghl'); const c = await readJSON(G.CONN, {}) || {}; const out = {};
    for (const [tag, a] of Object.entries((c.accounts) || {})) {
      if (!a || !a.token || !a.locationId) { out[tag] = 'fără conexiune'; continue; }
      try {
        const j = await G.call(a, '/conversations/search?' + new URLSearchParams({ locationId: a.locationId, limit: '40', sortBy: 'last_message_date', sort: 'desc' }), '2021-04-15');
        const rows = (j.conversations || []).map((x) => ({ type: x.lastMessageType || x.type || '', at: x.lastMessageDate ? new Date(Number(x.lastMessageDate) || x.lastMessageDate).toISOString() : '', dir: x.lastMessageDirection || '', unread: x.unreadCount || 0 }));
        const by = {}; rows.forEach((r) => { by[r.type] = by[r.type] || { n: 0, newest: '' }; by[r.type].n++; if (r.at > by[r.type].newest) by[r.type].newest = r.at; });
        out[tag] = { total: j.total || rows.length, byType: by, newest: rows.slice(0, 8) };
      } catch (e) { out[tag] = { error: e.code || e.message, status: e.status || 0 }; }
    }
    res.status(200).json(out); return;
  }
  // ?ig=1: where Instagram's and Facebook's messages stand (permissions, the Page's app, the webhooks; no token);
  // ?igsetup=1: the webhooks and the Page's app set for the messages (api/_lib/social-inbox.js setup), then the same
  // ?igimport=1: the Instagram and Messenger conversations from before the connection, brought into Mesaje once
  // (&ch=fb|ig, &after=<cursor> from the last answer's next, &pages=N: a few pages a call)
  if (req.query && req.query.igimport) { res.status(200).json(await require('./_lib/social-inbox').backfill({ channel: req.query.ch || '', after: req.query.after || '', maxPages: Math.min(5, Number(req.query.pages) || 1) }).catch((e) => ({ error: e.message }))); return; }
  if (req.query && (req.query.ig || req.query.igsetup)) {
    const SI = require('./_lib/social-inbox');
    const done = req.query.igsetup ? await SI.setup('https://admin.centrul360.com').catch((e) => ({ error: e.message })) : undefined;
    res.status(200).json({ setup: done, status: await SI.status({ newest: true }).catch((e) => ({ error: e.message })) });
    return;
  }
  // ?comments=1: the answers to the comments on posts and ads (api/_lib/social-comments.js): permissions, webhooks, the
  // switch and the last 10 (initials only); dm: the keyword guides sent in private, the last 7 days (api/_lib/content-dm.js)
  if (req.query && req.query.comments) {
    const SC = require('./_lib/social-comments');
    const [st, set, last, dm] = await Promise.all([require('./_lib/social-inbox').status().catch((e) => ({ error: e.message })), SC.settings(), SC.list(10),
      (async () => require('./_lib/content-dm').summary())().catch((e) => ({ error: e.message }))]);
    res.status(200).json({ on: set.on, status: st.error ? { error: st.error } : st.comments, last: last.map((c) => ({ id: c.id, channel: c.channel, from: SC.initials(c.from && c.from.name),
      text: String(c.text || '').replace(PHONE, '…'), state: c.state, reply: c.reply || '', why: c.why || '', at: c.at, repliedAt: c.repliedAt || '', tries: c.tries || 0 })), dm });
    return;
  }
  // ?content=1: Conținut (api/_lib/content.js): the settings, this week's and next week's batch (need, have, missing,
  // the owner's review), the items to redo, the entries per state, the next 5 planned, the last 5 posted with their
  // numbers, the permissions the posting needs, the insights in counts (no names)
  if (req.query && req.query.content) {
    const C = require('./_lib/content');
    const [list, status, access] = await Promise.all([C.items(), C.status(), require('./_lib/content-post').access(true).catch((e) => ({ error: e.message }))]);
    const rows = [];
    list.forEach((it) => (it.plan || []).forEach((e) => rows.push({ id: it.id, kind: it.kind, rubric: it.rubric, topic: it.topic, review: it.review || 'pending', net: e.net, at: e.at, state: e.state, url: e.url || '', error: e.error || '', hold: e.hold || '', stats: (it.stats || {})[e.net] || null, postedAt: e.postedAt || '' })));
    const next = rows.filter((r) => r.state === 'planned' || r.state === 'todo' || r.state === 'posting').sort((a, b) => a.at.localeCompare(b.at)).slice(0, 5).map((r) => ({ net: r.net, at: r.at, rubric: r.rubric, kind: r.kind, state: r.state, review: r.review, hold: r.hold || undefined }));
    const last = rows.filter((r) => r.state === 'posted').sort((a, b) => (b.postedAt || b.at).localeCompare(a.postedAt || a.at)).slice(0, 5).map((r) => ({ net: r.net, at: r.postedAt || r.at, rubric: r.rubric, kind: r.kind, url: r.url, stats: r.stats }));
    const errors = rows.filter((r) => r.state === 'error').slice(-5).map((r) => ({ net: r.net, at: r.at, rubric: r.rubric, error: r.error }));
    const wk = (w) => ({ week: w.week, n: w.n, need: w.need, have: w.have, missing: w.missing, approved: w.approved, pending: w.pending, redo: w.redo, drafts: w.drafts, short: w.short });
    // what the machine learned, the ideas waiting, next week's moments, the winners to make again, the last followers
    const L = require('./_lib/content-learn');
    const [growth, lst] = await Promise.all([L.growth(), L.readState ? L.readState() : null]);
    res.status(200).json({ settings: { on: status.on, nets: status.nets, times: status.times, photoTime: status.photoTime, startWeek: status.startWeek }, counts: status.counts,
      current: wk(status.current), nextWeek: wk(status.next), redo: status.redo.map((r) => ({ id: r.id, kind: r.kind, week: r.week, rubric: r.rubric, replacing: r.replacing })), drafts: status.drafts.length,
      access: access.error ? { error: access.error } : { connected: access.connected, instagram: !!access.igId, missing: access.missing,
        yt: access.yt ? { connected: !!access.yt.connected, configured: !!access.yt.configured, missing: access.yt.missing || [], lost: access.yt.lost || '' } : null,
        tt: access.tt ? { connected: !!access.tt.connected, configured: !!access.tt.configured, missing: access.tt.missing || [], lost: access.tt.lost || '' } : null }, next, last, errors,
      learn: { n: status.learn.n, rubrics: status.learn.rubrics, hooks: status.learn.hooks, hours: status.learn.hours }, ideas: status.ideas.length,
      season: status.season.map((x) => x.id), recycle: status.recycle.length, growth: growth.slice(-3), learnState: lst,
      // the insights in counts: snapshots, deep numbers, „Merge tare” this week, the last analysis, the voice, the audience, the month's funnel
      insights: await require('./_lib/content-insights').summary().catch((e) => ({ error: e.message })) });
    return;
  }
  // ?nuki=1: Nuki (api/portal-nuki.js) answers a sample question with the real offers and free hours
  // ?nuki=edit: the owner's edits, end to end without saving: Nuki reads a sheet and proposes a change (nothing is applied)
  // ?nuki=guide: the portal questions per role through the real chat, and whether the button is the right place (16.11;
  //   &role=<role> one role only, &texts=1 the failed answers' text too); read only, about 40 short answers
  if (req.query && req.query.nuki) {
    const N = require('./portal-nuki');
    res.status(200).json(req.query.nuki === 'edit' ? await N.pingEdit(req.query.q) : req.query.nuki === 'guide' ? await N.pingGuide({ role: req.query.role, texts: !!req.query.texts }) : await N.ping());
    return;
  }
  // ?voice=1: the newest stored voice note written out now by Gemini (api/_lib/media-read.js), nothing saved; only its
  // length in characters, the time, ok or the error, and the last 7 days' voice notes in counts. Never the text.
  if (req.query && req.query.voice) { res.status(200).json(await require('./_lib/media-read').probe().catch((e) => ({ ok: false, error: String((e && (e.code || e.name)) || 'error').slice(0, 60) }))); return; }
  // ?sources=1&days=N: where the site's customers come from, per kind (bookings, the checkout's orders paid / unpaid, the
  // forms' leads, the Card de Sărbători orders), counts and lei per `from` only (api/_lib/site-sources.js). Read only.
  if (req.query && req.query.sources === 'paid') { res.status(200).json({ ok: true, paid: await require('./_lib/site-sources').paid(req.query.days) }); return; }
  if (req.query && req.query.sources) { res.status(200).json(await require('./_lib/site-sources').report(req.query.days)); return; }
  // ?sitebook=1: where the site's own bookings come from (the owner, 13.11: „de unde vin toate?”). The site keeps no
  // source with a booking, so for each one: the page it was made on, what we had of her before it (a lead from an ad
  // form or the site's quiz, an earlier appointment, a WhatsApp talk, a message of ours with the site's link). No phones,
  // no names in the answer.
  if (req.query && req.query.sitebook) {
    const d9 = (p) => String(p || '').replace(/\D/g, '').slice(-9);
    const [appts, leads, convos, tdoc] = await Promise.all([readJSON('data/appointments.json', []), readJSON('data/leads.json', []), readJSON('data/whatsapp-conversations.json', []), WT.load()]);
    const label = (id) => ((tdoc.templates || []).find((t) => t.id === id) || {}).label || '';
    const site = appts.filter((a) => a && a.createdBy === 'site').sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    const ro = (iso) => new Date(iso).toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const linkTpls = (tdoc.templates || []).filter((t) => /centrul360\.com/i.test([t.header, t.body, t.footer, JSON.stringify(t.buttons || [])].join(' '))).map((t) => t.label);
    const rows = site.map((a) => {
      const k = d9(a.clientPhone), at = String(a.createdAt || '');
      const hers = leads.filter((l) => d9(l.phone) === k);
      const before = hers.filter((l) => String(l.createdAt || '') < at).sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt)));
      const forms = [].concat(...hers.map((l) => (l.forms || (l.form ? [l.form] : [])))).filter((f) => f && (f.sentAt || '') < at);
      const prior = appts.filter((b) => b.id !== a.id && d9(b.clientPhone) === k && String(b.createdAt || b.date) < at && !b.block);
      const c = convos.find((x) => d9(x.phone) === k);
      const msgs = ((c && c.messages) || []).filter((m) => String(m.timestamp || '') < at);
      const links = msgs.filter((m) => m.direction === 'out' && /centrul360\.com/i.test(String(m.text || '')));
      return {
        made: ro(at), from: a.src ? a.src.from : '', src: a.src || null, city: a.location, treatment: a.treatment, status: a.status, page: (String(a.note || '').split(' · ').slice(-1)[0] || '').replace('Programare online pe site', ''),
        lead: before.length ? { source: before[0].source, since: ro(before[0].createdAt), by: before[0].createdBy || '' } : null,
        forms: forms.map((f) => ({ campaign: f.campaign || '', ad: f.ad || '', form: f.name || '', at: f.sentAt ? ro(f.sentAt) : '' })).slice(-3),
        earlierAppts: prior.length, earlierBy: [...new Set(prior.map((b) => b.createdBy === 'site' ? 'site' : b.ghlId ? 'ghl' : 'portal'))],
        waIn: msgs.filter((m) => m.direction === 'in').length, waOut: msgs.filter((m) => m.direction === 'out').length,
        linkSent: links.length ? { at: ro(links[links.length - 1].timestamp), tpl: label(links[links.length - 1].templateId) || (links[links.length - 1].auto ? 'automat' : 'scris de mână') } : null,
      };
    });
    res.status(200).json({ n: rows.length, linkTemplates: linkTpls, rows });
    return;
  }
  // ?outdocs=1: the newest documents the clinic sent from Mesaje, as stored (size, pages, whether the PDF ends properly),
  // to tell a file cut short on the way from one sent whole (13.11: „i s-a trimis doar o pagină din catalog”). No phones.
  if (req.query && req.query.outdocs) {
    const { readBinary } = require('./_lib/store');
    const convos = await readJSON('data/whatsapp-conversations.json', []);
    const docs = [];
    convos.forEach((c) => (c.messages || []).forEach((m) => { if (m && m.direction === 'out' && m.media && m.media.kind === 'document') docs.push(m); }));
    docs.sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));
    const out = [];
    for (const m of docs.slice(0, 6)) {
      const md = m.media;
      let buf = null;
      try { buf = md.path ? await readBinary(md.path) : null; } catch (e) { buf = null; }
      const txt = buf ? buf.toString('latin1') : '';
      out.push({ at: m.timestamp, filename: md.filename || '', how: md.path ? 'stored' : md.href ? 'href' : '-', status: m.status || '', error: m.error || undefined,
        kb: buf ? Math.round(buf.length / 1024) : null, pages: buf ? (txt.match(/\/Type\s*\/Page[^s]/g) || []).length : null,
        count: buf ? ((txt.match(/\/Count\s+(\d+)/g) || []).map((x) => +x.replace(/\D/g, '')).sort((a, b) => b - a)[0] || null) : null,
        ends: buf ? /%%EOF\s*$/.test(txt.slice(-64)) : null });
    }
    res.status(200).json({ docs: out });
    return;
  }
  // ?staff=1: who a site booking goes to in each city (api/_lib/booking.js soleCosmetician), first names only, and the
  // site bookings ahead still on no one; &fill=1 puts those on the city's only cosmetician (the owner, 13.11: Arad → Andrea)
  if (req.query && req.query.staff) {
    const B = require('./_lib/booking');
    const { writeJSON } = require('./_lib/store');
    const cfg = await B.settings({ team: true });
    const first = (p) => (p ? String(p.name || '').split(/\s+/)[0] : '');
    let appts = await readJSON('data/appointments.json', []);
    const today = B.roNow().date;
    const open = (a) => a && a.createdBy === 'site' && !a.cosmeticianId && a.date >= today && !['anulata', 'concediu', 'finalizata'].includes(a.status) && !a.block;
    let filled = 0;
    if (req.query.fill) {
      const plan = appts.filter(open).map((a) => ({ id: a.id, who: B.soleCosmetician(cfg, a.location, a.date, a.time, appts) })).filter((x) => x.who);
      if (plan.length) {
        const list = await readJSON('data/appointments.json', []);
        plan.forEach((x) => { const row = list.find((a) => a.id === x.id); if (row && open(row)) { row.cosmeticianId = x.who.id; row.cosmeticianName = x.who.name; row.updatedAt = new Date().toISOString(); filled++; } });
        if (filled) await writeJSON('data/appointments.json', list);
        appts = list;
      }
    }
    const team = cfg.team.people;
    const out = CITIES.map((city) => {
      const days = B.days(cfg, city, 30, appts).filter((d) => d.slots.length).slice(0, 5);
      return {
        city, cosmeticians: team.filter((p) => p.location === city).map(first), schedule: require('./_lib/team-schedule').hasSchedule(cfg.team.doc, city, cfg.team.ids),
        goesTo: days.map((d) => ({ date: d.date, at: d.slots[0], who: first(B.soleCosmetician(cfg, city, d.date, d.slots[0], appts)) || null })),
        unassignedAhead: appts.filter((a) => open(a) && a.location === city).length,
      };
    });
    res.status(200).json({ noLocation: team.filter((p) => !p.location).length, filled, cities: out });
    return;
  }
  // ?roas=1&period=max|30d|7d: per ad, the spend since the forms are counted and what came after (bookings, clients,
  // payments), the same numbers as Reclame (api/ads-manager.js withFunnel): ROAS = payments / spend
  if (req.query && req.query.roas) {
    const AM = require('./ads-manager'), MA = require('./_lib/meta-ads');
    const { conn, problem } = await AM.connection();
    if (problem) { res.status(200).json({ problem }); return; }
    const D = /^\d{4}-\d{2}-\d{2}$/;
    const range = D.test(String(req.query.since || '')) && D.test(String(req.query.until || '')) ? { since: req.query.since, until: req.query.until } : null;
    const period = range ? 'custom' : MA.PERIODS[req.query.period] ? req.query.period : 'max';
    const recent = await MA.recentCampaigns(conn);
    const view = await MA.overview(conn, period, range, recent.ids || []);
    if (view.error) { res.status(200).json({ error: view.error }); return; }
    await AM.withFunnel(view, period, range, conn);
    const rows = [];
    view.campaigns.forEach((c) => c.adsets.forEach((st) => st.ads.forEach((a) => rows.push({ spendP: a.spend != null ? a.spend : null, leadsP: a.leads != null ? a.leads : null, campaign: c.name, campaignId: c.id, cStatus: (c.status || '') + '/' + (c.effective || ''), cDaily: c.daily || null, adsetId: st.id, sStatus: (st.status || '') + '/' + (st.effective || ''), sDaily: st.daily || null, ad: a.name, adId: a.id, status: (a.status || '') + '/' + (a.effective || ''), spend: a.spendNew, leads: a.pLeads, booked: a.booked, showed: a.showed, clients: a.clients, revenue: a.revenue, roas: a.spendNew ? Math.round((a.revenue / a.spendNew) * 100) / 100 : null }))));
    const g = await readJSON('data/ads-guard.json', {}).catch(() => ({}));
    const guard = ((g && g.log) || []).slice(-15).map((e) => ({ at: e.at, type: e.type || '', campaign: e.campaignName || '', ad: e.adName || '', why: String(e.why || '').slice(0, 140) }));
    res.status(200).json({ since: view.since, period, spendNote: view.spendNote || '', guard, rows });
    return;
  }
  // ?sales=1&month=YYYY-MM&q=<words>: the money received (Încasări, source 'incasare') that month, matching the words in
  // the treatment, per treatment and city (no names), read only
  if (req.query && req.query.sales) {
    const month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? req.query.month : new Date().toISOString().slice(0, 7);
    const fold = (t) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const words = fold(req.query.q).split(/[\s,]+/).filter(Boolean);
    const all = (await readJSON('data/sales.json', [])).filter((x) => x && x.source === 'incasare' && x.status !== 'rejected' && String(x.date || '').startsWith(month));
    const hit = all.filter((x) => words.every((w) => fold(x.treatment).includes(w)));
    const by = {}; hit.forEach((x) => { const k = (x.treatment || '-') + ' | ' + (x.location || '-'); by[k] = by[k] || { n: 0, lei: 0 }; by[k].n++; by[k].lei += Number(x.amount) || 0; });
    res.status(200).json({ month, words, total: hit.reduce((n, x) => n + (Number(x.amount) || 0), 0), count: hit.length, monthTotal: all.reduce((n, x) => n + (Number(x.amount) || 0), 0), by });
    return;
  }
  // ?trace=1: per lead from an ad form in these days, why Reclame counts her booked / came (no name, no phone)
  if (req.query && req.query.trace) {
    const F = require('./_lib/ads-funnel');
    const [allLeads, allAppts, allSales, stages] = await Promise.all([readJSON('data/leads.json', []), readJSON('data/appointments.json', []), readJSON('data/sales.json', []), readJSON('data/pipeline-stages.json', null)]);
    // exactly what Reclame counts (api/ads-manager.js withFunnel)
    const START = require('./_lib/kpi').cfg.start, at = (x) => Date.parse(x) || 0;
    const leads = allLeads.filter((l) => at(l.createdAt) >= START || (l.activities || []).some((a) => a.type === 'returned' && at(a.at) >= START));
    const appts = allAppts.filter((a) => at(a.createdAt) >= START && a.createdBy !== 'highlevel' && !a.importedAt && !a.ghlId);
    const fresh = new Set(appts.map((a) => a.id));
    const sales = allSales.filter((x) => (x.appointmentId ? fresh.has(x.appointmentId) : at(x.createdAt || x.date) >= START));
    const until = new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10), since = new Date(Date.now() - (days - 1) * 864e5 + 3 * 3600e3).toISOString().slice(0, 10);
    const trace = [];
    F.funnel({ leads, appointments: appts, sales, stages: Array.isArray(stages) && stages.length ? stages : await require('./portal-leads').loadStages(), ads: [], period: 'custom', range: { since, until }, trace });
    res.status(200).json({ since, until, leads: trace.filter((t) => !req.query.ad || t.campaign.includes(String(req.query.ad)) || t.ad.includes(String(req.query.ad))) });
    return;
  }
  const since = Date.now() - days * 864e5;
  const recent = (t) => Date.parse(t || '') > since;
  try {
    const [leads, stagesRaw, offers, wt, cfg, wfDoc, runsDoc, convos] = await Promise.all([
      readJSON('data/leads.json', []), readJSON('data/pipeline-stages.json', null), loadOffers(readJSON), WT.load(), WA.loadConfig(),
      readJSON('data/workflows.json', {}), readJSON('data/workflow-runs.json', {}), readJSON('data/whatsapp-conversations.json', []),
    ]);
    const stages = Array.isArray(stagesRaw) && stagesRaw.length ? stagesRaw : [];
    const stageName = (id) => (stages.find((s) => s.id === id) || { name: id || '-' }).name;
    const tpls = wt.templates || [];
    const tplById = new Map(tpls.map((t) => [t.id, t]));
    const statusFor = (t, city) => { const n = (cfg.numbers || {})[city] || {}; return t && n.wabaId && t.meta && t.meta[n.wabaId] ? t.meta[n.wabaId].status : (t ? 'netrimis la Meta' : 'lipsă'); };

    // 1. the new leads: their column now, their source, the welcome message
    const fresh = (Array.isArray(leads) ? leads : []).filter((l) => recent(l.createdAt));
    const out = { days, at: new Date().toISOString(), leads: { total: fresh.length, byStage: {}, bySource: {}, byOffer: {} }, welcome: { sent: 0, notSent: {}, noMessage: 0 } };
    fresh.forEach((l) => { inc(out.leads.byStage, stageName(l.stage)); inc(out.leads.bySource, l.source || '-'); inc(out.leads.byOffer, l.interest || '-'); });
    (Array.isArray(leads) ? leads : []).forEach((l) => (l.activities || []).forEach((a) => {
      if (!recent(a.at) || a.author !== 'WhatsApp automat') return;
      const t = String(a.text || '');
      if (/^WhatsApp de bun venit trimis/.test(t)) out.welcome.sent++;
      else if (/^Mesajul de bun venit n-a plecat:/.test(t)) inc(out.welcome.notSent, t.replace(/^Mesajul de bun venit n-a plecat:\s*/, '').replace(PHONE, '…').slice(0, 160));
    }));
    out.welcome.noMessage = fresh.filter((l) => ['facebook', 'site'].includes(l.source) && !(l.activities || []).some((a) => a.author === 'WhatsApp automat')).length;

    // 2. every ads offer: its new-lead template per city, approved or not
    out.welcomeTemplates = offers.filter((o) => o.ads && o.active !== false).map((o) => {
      const cities = [...new Set((o.locations || []).map(cityOfLoc))];
      const mine = tpls.filter((t) => (t.leadOffers || []).includes(o.key));
      return { offer: o.title, key: o.key, cities: Object.fromEntries(cities.map((c) => [c, mine.length ? mine.map((t) => t.label + ': ' + statusFor(t, c)).join(' · ') : 'niciun mesaj de bun venit'])) };
    });
    const site = tpls.filter((t) => (t.leadOffers || []).includes('site'));
    out.welcomeTemplates.push({ offer: 'Lead de pe site', key: 'site', cities: Object.fromEntries(CITIES.map((c) => [c, site.length ? site.map((t) => t.label + ': ' + statusFor(t, c)).join(' · ') : 'niciun mesaj de bun venit'])) });

    // 3. the booking flows and what their runs did
    const flows = (wfDoc.workflows || []).filter((w) => w.trigger && /^appointment_/.test(w.trigger.type));
    const walk = (list, acc) => { (list || []).forEach((s) => { if (s.type === 'whatsapp' && s.templateId) acc.push(s.templateId); if (s.type === 'if') { walk(s.yes, acc); walk(s.no, acc); (s.more || []).forEach((b) => walk(b.steps, acc)); } }); return acc; };
    out.reminders = flows.map((w) => {
      const ids = [...new Set(walk(w.steps, []))];
      const runs = (runsDoc.runs || []).filter((r) => r.wf === w.id && recent(r.updatedAt || r.createdAt));
      const did = { runs: runs.length, sent: 0, notSent: {}, skipped: 0, statuses: {} };
      runs.forEach((r) => { inc(did.statuses, r.status || '-'); (r.log || []).forEach((x) => {
        if (!recent(x.at)) return;
        const t = String(x.text || '');
        if (/^WhatsApp de pe /.test(t)) did.sent++;
        else if (/mesajul n-a plecat$/.test(t)) inc(did.notSent, t.replace(/, mesajul n-a plecat$/, '').replace(PHONE, '…').slice(0, 160));
        else if (/^Sărit|e sărit/.test(t)) did.skipped++;
      }); });
      return { flow: w.name, active: !!w.active, trigger: w.trigger.type, templates: ids.map((id) => { const t = tplById.get(id); return (t ? t.label : id) + ': ' + CITIES.map((c) => c + ' ' + statusFor(t, c)).join(', '); }), last: did };
    });

    // 4. what Meta said about every template message sent
    const delivery = {};
    const timeline = [];
    (Array.isArray(convos) ? convos : []).forEach((c) => (c.messages || []).forEach((m) => {
      if (m.direction !== 'out' || m.type !== 'template' || !recent(m.timestamp)) return;
      const t = tplById.get(m.templateId);
      const k = t ? t.label : 'alt șablon';
      const d = delivery[k] = delivery[k] || { sent: 0, delivered: 0, read: 0, failed: 0, why: {} };
      d.sent++;
      // ?wa=1: the template messages one by one, newest first (time, template, status, Meta's reason), no name or phone
      if (req.query && req.query.wa) timeline.push({ at: m.timestamp, template: k, status: m.status || '-', why: m.status === 'failed' ? String(m.error || m.errorCode || '').slice(0, 120) : undefined });
      if (m.status === 'failed') { d.failed++; inc(d.why, String(m.error || m.errorCode || 'nelivrat').slice(0, 120)); }
      else if (m.status === 'read') { d.read++; d.delivered++; }
      else if (m.status === 'delivered') d.delivered++;
    }));
    out.delivery = delivery;
    if (req.query && req.query.wa) out.timeline = timeline.sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 60);
    res.status(200).json(out);
  } catch (e) {
    res.status(500).json({ error: String(e.message || e).slice(0, 200) });
  }
};

// ?verify=1: the numbers the owner pays and plans by, each one as production counts it and again by a second, separate
// reading written from the definitions (it calls none of the production formulas), with `agree`. Counts, shares and lei
// totals only: never a name, a phone, an id or a client's record (a cosmetician is TM1, AR2… by her clinic, highest lei a
// day first). Writes nothing of its own (the euro rate and Meta's spend may refresh their caches, as Costuri lunare does).
//   visits    the last 60 days per clinic (from 17.10 at the earliest): due / came / no-show, the calendar's target
//   month     per clinic: the cosmeticians in the bonus condition and over 1.500 lei a day worked, consultations with an
//             upsell or package within 7 days, the collections
//   checks    what could bend the numbers: HighLevel bookings marked finished in the window, „reprogramată” left on a
//             passed day, records without a clinic, etc.
async function verifyNumbers(monthQ) {
  const CL = require('./_lib/clinic'), K = require('./_lib/kpi'), MP = require('./_lib/manager-pay');
  const [appts, sales, clients, emps, attendance] = await Promise.all([readJSON('data/appointments.json', []), readJSON('data/sales.json', []),
    readJSON('data/clients.json', []), readJSON('data/employees.json', []), readJSON('data/attendance.json', [])]);
  // ---------------------------------------------------------------- the second reading (own helpers only)
  const FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const ro = (ms) => { const p = {}; FMT.formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; }); return { day: p.year + '-' + p.month + '-' + p.day, min: (+p.hour % 24) * 60 + +p.minute }; };
  const shift = (d, n) => { const t = new Date(d + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const plain = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const clinic = (s) => { const t = plain(s); return t.includes('arad') ? 'Arad' : t.includes('timi') ? 'Timișoara' : ''; };
  const last9 = (p) => String(p || '').replace(/\D/g, '').slice(-9);
  const hm = (t) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? +m[1] * 60 + +m[2] : null; };
  const round2 = (n) => Math.round(n * 100) / 100;
  const nowRo = ro(Date.now()), today = nowRo.day;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(monthQ || '')) && monthQ <= today.slice(0, 7) ? monthQ : today.slice(0, 7);
  const mFrom = month + '-01';
  const mLast = (() => { const [y, m] = month.split('-').map(Number); return month + '-' + String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0'); })();
  const mTo = mLast < today ? mLast : today;
  const home = new Map(emps.filter(Boolean).map((e) => [e.id, clinic(e.location)]));
  const phoneOfClient = new Map(clients.filter(Boolean).map((c) => [c.id, last9(c.phone)]));
  const apptById = new Map(appts.filter(Boolean).map((a) => [a.id, a]));
  const apptClinic = (a) => clinic(a.location) || home.get(a.cosmeticianId) || '';
  const saleClinic = (s) => { if (clinic(s.location)) return clinic(s.location); const a = s.appointmentId && apptById.get(s.appointmentId); return (a && apptClinic(a)) || home.get(s.performedBy) || ''; };
  const keysOf = (clientId, phone, name) => {
    const out = []; if (clientId) out.push('c:' + clientId);
    const p = last9(phone) || phoneOfClient.get(clientId) || ''; if (p.length === 9) out.push('p:' + p);
    const n = plain(name).trim().replace(/\s+/g, ' '); if (n) out.push('n:' + n);
    return out;
  };
  // every money row (a refund, 16.11: a row of its own with a minus sum, in the sums) and the payments alone (a refund is
  // never a visit, a day worked or a package)
  const pays = sales.filter((s) => s && s.source === 'incasare' && /^\d{4}-\d{2}-\d{2}$/.test(String(s.date || '')));
  const paysIn = pays.filter((s) => s.kind !== 'refund');
  const first = shift(ro(K.cfg.start).day, 1); // the portal's first whole day (17.10)
  const wFrom = shift(today, -60) < first ? first : shift(today, -60), wTo = shift(today, -1);
  const paidAt = new Set(); // clinic|key|day
  paysIn.forEach((s) => { const c = saleClinic(s); keysOf(s.clientId, s.clientPhone, s.client).forEach((k) => paidAt.add(c + '|' + k + '|' + s.date)); });
  const cameOf = (a, c) => a.status === 'finalizata' || !!a.paidSaleId || keysOf(a.clientId, a.clientPhone, a.clientName).some((k) => paidAt.has(c + '|' + k + '|' + a.date));
  // late: HighLevel's no-show, or cancelled (cancelledAt) at or after its hour; a record without cancelledAt: from the
  // portal and made before the fix (16.11, 08:00 in Bucharest), its last change on the visit's own day at or after its hour; else ahead
  const atOrAfter = (ms, a, sameDay) => { if (!Number.isFinite(ms)) return false; const r = ro(ms), s = hm(a.time); return (!sameDay && r.day > a.date) || (r.day === a.date && (s == null || r.min >= s)); };
  const late = (a) => {
    if (a.noShow) return true;
    if (a.cancelledAt) return atOrAfter(Date.parse(a.cancelledAt), a, false);
    if (a.createdBy === 'highlevel' || a.ghlId || a.importedAt) return false;
    if (!(Date.parse(a.createdAt || '') < Date.parse('2026-11-16T06:00:00Z'))) return false;
    return atOrAfter(Date.parse(a.updatedAt || ''), a, true);
  };
  const isTest = (a) => /^\s*test\b/i.test(a.clientName || '');
  // KPI's „came” (any clinic, her card id or her phone as written on the booking and the payment)
  const paidKpi = new Set();
  paysIn.forEach((s) => { if (s.clientId) paidKpi.add('c|' + s.clientId + '|' + s.date); const p = last9(s.clientPhone); if (p.length === 9) paidKpi.add('p|' + p + '|' + s.date); });
  const cameKpi = (a) => a.status === 'finalizata' || !!a.paidSaleId || (!!a.clientId && paidKpi.has('c|' + a.clientId + '|' + a.date)) || (last9(a.clientPhone).length === 9 && paidKpi.has('p|' + last9(a.clientPhone) + '|' + a.date));
  const ghl = (a) => a.createdBy === 'highlevel' || !!a.ghlId || !!a.importedAt;
  const v2 = {}, checks = {};
  CITIES.forEach((city) => {
    const seen = new Map(), ex = { leave: 0, test: 0, cancelledAhead: 0, moved: 0, duplicate: 0 };
    const ck = { ghlInWindow: 0, ghlFinishedNoPay: 0, ghlFinishedAtImport: 0, finishedNoPay: 0, movedPassedNotCame: 0, lateCancelNoShow: 0, plainNoShow: 0, cameByPaymentOnly: 0, plainNoShowBy: { packageFlag: 0, clientHadPackage: 0, noPrice: 0, other: 0, paidOnALaterDay: 0, highLevel: 0 }, lateCancelBy: { noShowFlag: 0, highLevel: 0, highLevelChangedOnlyByImport: 0, automatic: 0, portal: 0, portalChangedDayAfterOrLater: 0 } };
    appts.forEach((a) => {
      if (!a || !a.date || a.date < wFrom || a.date > wTo || apptClinic(a) !== city) return;
      if (a.status === 'concediu' || a.block) { ex.leave++; return; }
      if (isTest(a)) { ex.test++; return; }
      const came = cameOf(a, city);
      if (ghl(a)) {
        ck.ghlInWindow++;
        if (a.status === 'finalizata' && !a.paidSaleId) { ck.ghlFinishedNoPay++; const imp = Date.parse(a.importedAt || a.createdAt || ''); if (Number.isFinite(imp) && ro(imp).day > a.date) ck.ghlFinishedAtImport++; }
      } else if (a.status === 'finalizata' && !a.paidSaleId) ck.finishedNoPay++;
      if (came && a.status !== 'finalizata' && !a.paidSaleId) ck.cameByPaymentOnly++;
      if (a.status === 'anulata' && !came) {
        if (!late(a)) { ex.cancelledAhead++; return; }
        ck.lateCancelNoShow++;
        // what the „late” rests on: HighLevel's no-show, the cancellation's own time (cancelledAt, from 16.11), or the record's last change
        const lc = ck.lateCancelBy, upd = Date.parse(a.updatedAt || ''), imp = Date.parse(a.importedAt || '');
        if (a.noShow) lc.noShowFlag++;
        else if (ghl(a)) { lc.highLevel++; if (Number.isFinite(upd) && Number.isFinite(imp) && Math.abs(upd - imp) < 120e3) lc.highLevelChangedOnlyByImport++; }
        else if (a.cancelledAt) lc.cancelledAt = (lc.cancelledAt || 0) + 1;
        else if (/^Automat/.test(String(a.statusBy || ''))) lc.automatic++;
        else { lc.portal++; const start = Date.parse(a.date + 'T' + (a.time || '12:00') + ':00Z') - 2 * 3600e3; if (Number.isFinite(upd) && upd - start > 864e5) lc.portalChangedDayAfterOrLater++; }
      }
      // „reprogramată” left on a passed day without her: a no-show (stays in due), counted apart
      if (a.status === 'reprogramata' && !came) { ex.moved++; ck.movedPassedNotCame++; }
      if (!came && a.status !== 'anulata' && a.status !== 'reprogramata') {
        ck.plainNoShow++;
        // a passed booking left „programată” / „confirmată” with no payment: a no-show, or a package session nobody closed?
        const pb = ck.plainNoShowBy, ks = keysOf(a.clientId, a.clientPhone, a.clientName);
        const pkgBefore = paysIn.some((s) => (Number(s.upsell) > 0 || Number(s.packageTotal) > 0 || s.dueId) && s.date <= a.date && keysOf(s.clientId, s.clientPhone, s.client).some((k) => ks.includes(k)));
        if (a.package) pb.packageFlag++; else if (pkgBefore) pb.clientHadPackage++; else if (!(Number(a.amount) > 0)) pb.noPrice++; else pb.other++;
        if (paysIn.some((s) => s.date > a.date && keysOf(s.clientId, s.clientPhone, s.client).some((k) => ks.includes(k)))) pb.paidOnALaterDay++;
        if (ghl(a)) pb.highLevel++;
      }
      const k = (keysOf(a.clientId, a.clientPhone, a.clientName)[0] || 'id:' + a.id) + '|' + a.date + '|' + plain(a.treatment).trim();
      if (seen.has(k)) { ex.duplicate++; if (came) seen.set(k, true); return; }
      seen.set(k, came);
    });
    // a booking moved after its day had passed without her (missedOn): that day stays a no-show
    appts.forEach((a) => {
      if (!a || apptClinic(a) !== city || !Array.isArray(a.missedOn) || a.block || isTest(a)) return;
      a.missedOn.forEach((d) => {
        if (d < wFrom || d > wTo || d === a.date) return;
        const came = cameOf(Object.assign({}, a, { date: d, status: 'programata', paidSaleId: '' }), city);
        const k = (keysOf(a.clientId, a.clientPhone, a.clientName)[0] || 'id:' + a.id) + '|' + d + '|' + plain(a.treatment).trim();
        if (seen.has(k)) { ex.duplicate++; if (came) seen.set(k, true); return; }
        ex.moved++; ck.movedPassedNotCame++;
        seen.set(k, came);
      });
    });
    const due = seen.size, came = [...seen.values()].filter(Boolean).length;
    v2[city] = { due, came, excluded: ex };
    checks[city] = ck;
  });
  const both = { due: v2['Timișoara'].due + v2.Arad.due, came: v2['Timișoara'].came + v2.Arad.came };
  CITIES.forEach((city) => {
    const v = v2[city], base = v.due >= 20 ? v : both.due >= 20 ? both : null;
    v.from = v.due >= 20 ? 'clinic' : base ? 'both' : 'default';
    v.noShowPct = base ? Math.round(100 - (base.came / base.due) * 100) : null;
    v.target = base ? 100 + v.noShowPct : 150;
  });
  // the month: cosmeticians, consultations, collections
  const m2 = {};
  CITIES.forEach((city) => {
    const people = emps.filter((e) => e && e.role === 'cosmetician' && clinic(e.location) === city).filter((e) => {
      if (e.active !== false) return true;
      const leftMonth = /^\d{4}-\d{2}-\d{2}$/.test(String(e.leftAt || '')) ? e.leftAt.slice(0, 7) : '2026-11';
      return month < leftMonth;
    }).map((e) => {
      const mine = pays.filter((s) => s.performedBy === e.id && s.date >= mFrom && s.date <= mTo);
      const lei = mine.reduce((n, s) => n + (Number(s.amount) || 0), 0);
      const daySet = new Set(attendance.filter((x) => x && x.employeeId === e.id && x.checkIn && x.date >= mFrom && x.date <= mTo).map((x) => x.date));
      mine.filter((s) => s.kind !== 'refund').forEach((s) => daySet.add(s.date));
      return { e, days: daySet.size, lei, trainee: e.trainedOfficial === false };
    }).filter((p) => p.e.active !== false || p.days > 0);
    const inCond = people.filter((p) => !p.trainee && p.days > 0);
    // the consultations she came to (KPI's rule: finished, paid, or a payment that day with her card id or her phone)
    const passed = appts.filter((a) => a && a.status !== 'anulata' && a.status !== 'concediu' && !a.block && plain(a.treatment).includes('consulta') && apptClinic(a) === city &&
      a.date >= mFrom && a.date <= mTo && a.date <= today);
    const consult = passed.filter(cameKpi);
    const pkg = pays.filter((s) => Number(s.upsell) > 0 || Number(s.packageTotal) > 0);
    const match = (a, s) => (a.clientId && s.clientId && a.clientId === s.clientId) || (last9(a.clientPhone).length === 9 && s.clientPhone && last9(s.clientPhone) === last9(a.clientPhone)) ||
      (!a.clientId && a.clientName && s.client && plain(a.clientName).replace(/\s+/g, ' ').trim() === plain(s.client).replace(/\s+/g, ' ').trim());
    const withUp = consult.filter((a) => pkg.some((s) => match(a, s) && s.date >= a.date && s.date <= shift(a.date, 7)));
    const collected = pays.filter((s) => saleClinic(s) === city && s.date >= mFrom && s.date <= mTo).reduce((n, s) => n + (Number(s.amount) || 0), 0);
    m2[city] = { people, inCond, consults: consult.length, withUpsell: withUp.length, consultsNotCame: passed.filter((a) => !cameKpi(a)).length, consultsNotCameByStatus: passed.filter((a) => !cameKpi(a)).reduce((o, a) => { o[a.status || '-'] = (o[a.status || '-'] || 0) + 1; return o; }, {}), collected: round2(collected) };
  });

  // ---------------------------------------------------------------- production
  const N = CL.normalize({ leads: [], appts, sales, convos: [], emps });
  const tg = CL.fillTargets(N.appts, N.sales, CITIES, today, clients);
  const M = K.model({ leads: [], appointments: N.appts, sales: N.sales, clients, conversations: [] });
  const out = { at: new Date().toISOString(), today, window: { from: wFrom, to: wTo, days: Math.round((Date.parse(wTo) - Date.parse(wFrom)) / 864e5) + 1, asked: 60, firstDay: first }, month: { month, from: mFrom, to: mTo }, cities: {} };
  CITIES.forEach((city) => {
    const p = tg[city], v = v2[city], vs = CL.visitStats(N.appts, N.sales, city, today, 60, clients);
    // the KPI page's own show rate (bookings made in the portal from START on), over the same window, for comparison
    const kv = M.A.filter((a) => a.fresh && a.city === city && a.date >= wFrom && a.date <= wTo && a.due);
    // the cosmeticians: the Manager page (clinic.js cosmeticians) and the pay (manager-pay.js conditionOf)
    const team = CL.cosmeticians(emps, N.sales, attendance, city, mFrom, mTo, N.appts).filter((x) => x.days > 0 && !x.trainee);
    const cond = MP.conditionOf(emps, sales, attendance, [city], month, mTo);
    const condPeople = cond.people.filter((x) => x.days > 0);
    const mm = m2[city];
    const pageOk = new Set(team.filter((x) => x.ok).map((x) => x.id)), payOk = new Set(condPeople.filter((x) => x.ok).map((x) => x.id));
    const rows = mm.people.filter((x) => x.days > 0).sort((a, b) => b.lei / b.days - a.lei / a.days).map((x, i) => {
      const exact = x.lei / x.days, pg = team.find((t) => t.id === x.e.id), py = condPeople.find((t) => t.id === x.e.id);
      return { label: (city === 'Arad' ? 'AR' : 'TM') + (i + 1), days: x.days, perDay: Math.round(exact), trainee: x.trainee, over1500: exact > 1500, edge: Math.abs(exact - 1500) <= 15,
        managerPage: pg ? { days: pg.days, perDay: pg.perDay, ok: pg.ok } : null, pay: py ? { days: py.days, perDay: py.perDay, ok: py.ok } : x.trainee ? 'în formare (în afara condiției)' : null };
    });
    const cons = CL.consults(N.appts, N.sales, city, mFrom, mTo);
    const prodColl = round2(N.sales.filter((s) => s && s.source === 'incasare' && s.location === city && s.date >= mFrom && s.date <= mTo).reduce((n, s) => n + (Number(s.amount) || 0), 0));
    const payColl = MP.collectionsOf(sales, appts, emps, [city], month, mTo);
    const kpiColl = round2(M.P.filter((x) => x.counts && x.city === city && x.day >= mFrom && x.day <= mTo).reduce((n, x) => n + x.amount, 0));
    out.cities[city] = {
      visits60: {
        production: { due: vs.due, came: vs.came, noShow: vs.noShow, from: vs.from, to: vs.to, excluded: vs.excluded, target: p.target, noShowPct: p.noShow, targetFrom: p.from },
        second: { due: v.due, came: v.came, noShow: v.due - v.came, excluded: v.excluded, target: v.target, noShowPct: v.noShowPct, targetFrom: v.from },
        agree: vs.due === v.due && vs.came === v.came && p.target === v.target,
        kpiPageShowRate: { due: kv.length, came: kv.filter((a) => a.came).length, note: 'Panou → KPI „au venit”: doar programările făcute în portal (aceleași reguli: „reprogramată” trecută e neprezentare)' },
        checks: checks[city],
      },
      month: {
        cosmeticians: {
          second: { inCondition: mm.inCond.length, over1500: mm.inCond.filter((x) => x.lei / x.days > 1500).length, trainees: mm.people.filter((x) => x.trainee && x.days > 0).length, conditionMet: mm.inCond.length > 0 && mm.inCond.every((x) => x.lei / x.days > 1500) },
          managerPage: { counted: team.length, ok: pageOk.size, conditionMet: team.length > 0 && team.every((x) => x.ok) },
          pay: { counted: condPeople.length, ok: payOk.size, trainees: cond.training.length, conditionMet: cond.ok },
          agreePay: condPeople.length === mm.inCond.length && payOk.size === mm.inCond.filter((x) => x.lei / x.days > 1500).length && cond.ok === (mm.inCond.length > 0 && mm.inCond.every((x) => x.lei / x.days > 1500)),
          agreeManagerPage: team.length === mm.inCond.length && pageOk.size === mm.inCond.filter((x) => x.lei / x.days > 1500).length,
          rows,
        },
        consults: { production: { total: cons.total, withUpsell: cons.withPackage, pct: cons.pct }, second: { total: mm.consults, withUpsell: mm.withUpsell, passedNotCame: mm.consultsNotCame, notCameByStatus: mm.consultsNotCameByStatus }, agree: cons.total === mm.consults && cons.withPackage === mm.withUpsell },
        collections: { production: prodColl, pay: payColl, kpi: kpiColl, second: mm.collected, agree: Math.abs(prodColl - mm.collected) < 0.01 && Math.abs(payColl - mm.collected) < 0.01 && Math.abs(kpiColl - mm.collected) < 0.01 },
      },
    };
  });
  // both clinics together (the manager's bonus condition is judged on all the clinics she runs)
  const cAll = MP.conditionOf(emps, sales, attendance, CITIES, month, mTo);
  const inAll = CITIES.flatMap((c) => m2[c].inCond);
  out.bothClinics = { pay: { counted: cAll.people.filter((x) => x.days > 0).length, ok: cAll.people.filter((x) => x.days > 0 && x.ok).length, conditionMet: cAll.ok },
    second: { counted: inAll.length, ok: inAll.filter((x) => x.lei / x.days > 1500).length, conditionMet: inAll.length > 0 && inAll.every((x) => x.lei / x.days > 1500) } };
  out.bothClinics.agree = out.bothClinics.pay.conditionMet === out.bothClinics.second.conditionMet && out.bothClinics.pay.ok === out.bothClinics.second.ok;
  // the data itself
  const winAppts = appts.filter((a) => a && a.date >= wFrom && a.date <= wTo && !a.block && a.status !== 'concediu');
  const monthPays = pays.filter((s) => s.date >= mFrom && s.date <= mTo);
  out.data = {
    apptsWithoutClinic: winAppts.filter((a) => !apptClinic(a)).length, apptsWithoutClientId: winAppts.filter((a) => !a.clientId).length,
    paysWithoutClinic: monthPays.filter((s) => !saleClinic(s)).length, paysWithoutClientId: monthPays.filter((s) => !s.clientId).length, paysWithoutPerformer: monthPays.filter((s) => !s.performedBy || !home.has(s.performedBy)).length,
    paysPerformerNotCosmetician: monthPays.filter((s) => { const e = emps.find((x) => x && x.id === s.performedBy); return e && e.role !== 'cosmetician'; }).length,
    paysNonPositive: monthPays.filter((s) => s.kind !== 'refund' && !(Number(s.amount) > 0)).length, paysFutureDate: pays.filter((s) => s.date > today).length,
    paysDatedOtherThanTyped: monthPays.filter((s) => { const t = Date.parse(s.createdAt || ''); return Number.isFinite(t) && ro(t).day !== s.date; }).length,
    cosmeticiansLocationSpelledOtherwise: emps.filter((e) => e && e.role === 'cosmetician' && clinic(e.location) && e.location !== clinic(e.location)).length,
    cosmeticiansWithoutClinic: emps.filter((e) => e && e.role === 'cosmetician' && !clinic(e.location)).length,
    statuses: winAppts.reduce((o, a) => { o[a.status || '-'] = (o[a.status || '-'] || 0) + 1; return o; }, {}),
  };
  // the manager's 5% (no sums): is the month's cost sheet complete, and does the bonus follow from collections - costs
  try {
    const ctx = await MP.loadCtx(readJSON);
    const mgrs = ctx.employees.filter((e) => e && e.role === 'manager' && e.active !== false);
    out.managerBonus = [];
    for (const [i, e] of mgrs.entries()) {
      const r = await MP.monthOf(readJSON, ctx, e, month, { full: true });
      const clin = r.clinics;
      const coll = Math.round(clin.reduce((n, c) => n + (m2[c] ? m2[c].collected : 0), 0)); // whole lei, as the sheet
      const costSum = r.costs ? round2(r.costs.rows.reduce((n, x) => n + (Number(x.lei) || 0), 0)) : null;
      const cond = (() => { const ppl = clin.flatMap((c) => (m2[c] ? m2[c].inCond : [])); return ppl.length > 0 && ppl.every((x) => x.lei / x.days > 1500); })();
      const bonus2 = r.filled ? (cond ? Math.round(Math.max(0, coll - costSum) * 0.05) : 0) : null;
      out.managerBonus.push({ label: 'M' + (i + 1), clinics: clin.length, filled: r.filled, missingLines: r.costs ? r.costs.missing : null, conditionMet: r.condition.ok, secondConditionMet: cond,
        collectionsAgree: r.collections != null && Math.abs(r.collections - coll) < 0.01, costsAddUp: r.costs ? Math.abs(costSum - r.costs.total) < 0.01 : null,
        bonusAgree: r.filled ? (r.estimate && r.estimate.bonus) === bonus2 : null, profitPositive: r.filled ? r.profit > 0 : null, final: !!r.final });
    }
  } catch (e) { out.managerBonus = { error: String(e.message || e).replace(PHONE, '…').slice(0, 160) }; }
  // the commission: what every screen shows against Salariu (_lib/payroll.js), and a second reading from the definitions
  try { out.commission = await commissionAgree(month, today); } catch (e) { out.commission = { error: String(e.message || e).replace(PHONE, '…').slice(0, 160), agree: false }; }
  out.agree = CITIES.every((c) => out.cities[c].visits60.agree && out.cities[c].month.cosmeticians.agreePay && out.cities[c].month.consults.agree && out.cities[c].month.collections.agree) && out.bothClinics.agree && out.commission.agree === true;
  return out;
}

// The month's commission per cosmetician (C1, C2… by the sum: never a name or an id), as each screen reads it:
//   salariu     Salariu (payroll.js monthPay, the way portal-data builds it)
//   vanzari     Echipa → the person → Vânzări „Comision luna” and her card (the payroll row of Echipa → Salarii)
//   goal        the Panou goal „comision aprobat luna” (the commission plus what was added by hand)
//   tags        Aprobări's tags („Aprobată · X lei”, commission.js summaryOf) summed over all her approved upsells, against
//               Salariu summed over every month they have lines in
//   second      written again from the definitions: 4% (minus 60% costs, 10% of the profit) of each payment that came in for an
//               approved upsell from November 2026 (in the payment's month, up to the upsell's value, none after her last
//               day), the whole value's commission before, minus 4% of each refund in its month
async function commissionAgree(month, today) {
  const PAY = require('./_lib/payroll'), CM = require('./_lib/commission'), L = require('./_lib/left');
  const [sales, dues, emps] = await Promise.all([readJSON('data/sales.json', []), readJSON('data/client-dues.json', []), readJSON('data/employees.json', [])]);
  const cctx = CM.context(sales, dues, emps);
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const c4 = (lei) => Math.round((Number(lei) || 0) * 40 / 100 * 10) / 100; // minus 60% costs, 10% of the profit left
  const mOf = (d) => String(d || '').slice(0, 7);
  const byId = new Map(sales.filter(Boolean).map((s) => [s.id, s]));
  const isReq = (s) => s && s.source !== 'incasare' && s.source !== 'manual';
  const second = (e, m) => {
    const until = L.leftAt(e);
    let lei = 0;
    sales.forEach((u) => {
      if (!isReq(u) || u.employeeId !== e.id || u.status !== 'approved') return;
      const cash = u.origin === 'upsell' && u.incasareId && mOf(u.date) >= '2026-11';
      if (cash) {
        const due = dues.find((d) => d && d.saleId === u.incasareId);
        const pay = byId.get(u.incasareId);
        // what came in and what went back (a refund lowers what was received: later money can earn again, up to the value)
        const parts = due ? (due.payments || []).filter((p) => Number(p.amount) !== 0).map((p) => ({ date: (byId.get(p.saleId) || {}).date || '', at: p.at || '', lei: Number(p.amount) }))
          : pay ? [{ date: pay.date, lei: pay.parts ? Number(pay.parts.upsell) : Math.min(Number(pay.upsell) || 0, Number(pay.amount) || 0) }] : [];
        let sofar = 0;
        parts.sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : String(a.at || '') < String(b.at || '') ? -1 : 1)).forEach((p) => {
          if (p.lei < 0) { sofar = Math.max(0, sofar + p.lei); return; }
          const c = Math.max(0, Math.min(p.lei, Number(u.amount) - sofar)); sofar += c; if (c > 0 && mOf(p.date) === m && !(until && p.date > until)) lei += c4(c);
        });
      } else if (mOf(u.date) === m && !(until && u.date > until)) lei += Number(u.commission) || 0;
      sales.forEach((r) => {
        if (!r || r.kind !== 'refund' || mOf(r.date) !== m || (until && r.date > until)) return;
        (r.from || []).forEach((x) => { if (x.upsellId === u.id && x.lei > 0) lei -= c4(x.lei); });
        if (!cash) (r.restCut || []).forEach((x) => { if (x.upsellId === u.id && x.lei > 0) lei -= c4(x.lei); });
      });
    });
    return r2(lei);
  };
  // every month a line can fall in: the months of all the payments, refunds and requests
  const allMonths = [...new Set(sales.filter(Boolean).map((s) => mOf(s.date)).concat([month]))].filter((m) => /^\d{4}-\d{2}$/.test(m));
  const months = () => allMonths;
  const rows = [];
  emps.filter((e) => e && e.role === 'cosmetician').forEach((e) => {
    const pay = PAY.monthPay({ emp: e, month, isCurrent: month === mOf(today), sales, dues, cctx, payouts: [], bank: null, attendance: [], appointments: [] });
    const cm = PAY.commissionMonth({ emp: e, month, isCurrent: true, sales, dues, cctx });
    const tags = r2(sales.filter((u) => CM.isUpsellReq(u) && u.employeeId === e.id && u.status === 'approved').reduce((a, u) => a + CM.summaryOf(u, cctx).lei, 0));
    const lifetime = r2(months(e).reduce((a, m) => a + PAY.commissionMonth({ emp: e, month: m, isCurrent: false, sales, dues, cctx }).commission, 0));
    const sec = second(e, month);
    if (!pay.commission && !sec && !tags && !cm.manual) return;
    rows.push({ salariu: pay.commission, vanzari: cm.commission, goal: r2(cm.commission + cm.manual), goalSalariu: r2(pay.commission + pay.manual), tags, tagsSalariu: lifetime, second: sec,
      agree: Math.abs(pay.commission - cm.commission) < 0.01 && Math.abs(r2(cm.commission + cm.manual) - r2(pay.commission + pay.manual)) < 0.01 && Math.abs(tags - lifetime) < 0.01 && Math.abs(sec - pay.commission) < 0.01 });
  });
  rows.sort((a, b) => b.salariu - a.salariu);
  const people = rows.map((r, i) => Object.assign({ label: 'C' + (i + 1) }, r));
  return { month, people, agree: people.every((r) => r.agree) };
}
