// POST /api/portal-sale, records a money entry in data/sales.json. Two independent
// flows share this one endpoint, distinguished by body.source:
//
//   source: 'comision' (default, back-compat with the original "Vânzările mele" form)
// - an employee logs HER OWN sale for commission purposes. Always created as
//     status: 'pending' - only an admin approval (api/portal-approve.js) computes
//     commission and makes it count toward the company goal / race bonus. Unchanged
//     from the first portal build.
//
//   source: 'incasare' ("Încasează client" - the shared cash-register replacement), dated the day the money came in
//   (a visit of a month before: today, the visit's day kept as visitDate)
// - a factual record that money was received, available to any role (mainly the
//     receptionist). Written with status: 'recorded' immediately, no approval queue,
//     no commission math, and never attributed as anyone's personal commission claim.
//     It appears right away in the shared "Tabel de încasări" (api/portal-data.js
//     exposes it to every authenticated role) and is excluded from admin.pendingSales /
//     admin.allSales, which stay scoped to 'comision' entries for the approval workflow.

const crypto = require('crypto');
const { readJSON, writeJSON } = require('./_lib/store');
const { requireAuth } = require('./_lib/auth');
const { upsertClient } = require('./_lib/clients');
const { CATEGORIES, normalizeCategories, categoriesOf, commissionOf, profitOf } = require('./_lib/cats');
const workflows = require('./_lib/workflows');
const { cityOf, inCity } = require('./_lib/city');
const N = require('./_lib/notify');
const capi = require('./_lib/meta-capi'); // Conversions API: a Facebook lead's CRM steps back to Meta

// The three treatment categories (see _lib/cats.js); kept under this name for older importers.
const VALID_CATEGORIES = CATEGORIES;

const VALID_METHODS = ['card', 'cash', 'transfer', 'cash_card'];
const METHOD_WORD = { card: 'card', cash: 'cash', transfer: 'transfer', cash_card: 'cash + card' };

const todayISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());

function isValidDate(date) {
  return /^\d{4}-\d{2}-\d{2}$/.test(date || '');
}

async function handleComision(req, res, session) {
  const { date, treatment, amount, note, clientId, clientName, clientPhone } =
    req.body || {};
  // one category or several (Salariu → "+ Adaugă comision" sends the list)
  const category = Array.isArray(req.body && req.body.categories) && req.body.categories.length ? req.body.categories : req.body && req.body.category;

  if (!date || !category || !String(treatment || '').trim() || amount === undefined) {
    res.status(400).json({ error: 'missing_fields' });
    return;
  }
  if (!normalizeCategories(category).length) {
    res.status(400).json({ error: 'invalid_category' });
    return;
  }
  const numAmount = Number(amount);
  if (!Number.isFinite(numAmount) || numAmount <= 0) {
    res.status(400).json({ error: 'invalid_amount' });
    return;
  }
  if (!isValidDate(date) || date > todayISO()) {
    res.status(400).json({ error: 'invalid_date' });
    return;
  }

  try {
    const sales = await readJSON('data/sales.json', []);

    // Client attribution is entirely optional for a commission entry, unchanged
    // behavior when none is given. An employee can either point at an existing
    // client (clientId, picked from the shared autocomplete) or quick-add a new
    // one inline (clientName + clientPhone), reusing the same upsertClient() the
    // cash-register flow uses, so there's still only one place clients get written.
    let linkedClientId = '';
    let linkedClientName = '';
    if (clientId) {
      const clients = await readJSON('data/clients.json', []);
      const found = clients.find((c) => c.id === clientId);
      if (found) {
        linkedClientId = found.id;
        linkedClientName = found.name;
      }
    } else if (clientName && clientPhone) {
      const client = await upsertClient(
        { name: clientName, phone: clientPhone },
        { readJSON, writeJSON }
      );
      linkedClientId = client.id;
      linkedClientName = client.name;
    } else if (clientName) {
      linkedClientName = String(clientName).trim().slice(0, 150); // only her name: shown, no client record made
    }

    // the same sale asked for twice (ticked at the payment, then added here): one request is enough
    const sameClient = (x) => (linkedClientId && x.clientId === linkedClientId) || (linkedClientName && String(x.client || '').trim().toLowerCase() === linkedClientName.trim().toLowerCase());
    if (sales.some((x) => x.source === 'comision' && x.employeeId === session.employeeId && x.date === date && x.status !== 'rejected' && Math.abs(Number(x.amount) - numAmount) < 0.01 && sameClient(x))) { res.status(409).json({ error: 'duplicate_commission' }); return; }
    const entry = {
      id: crypto.randomUUID(),
      source: 'comision',
      employeeId: session.employeeId,
      date,
      categories: normalizeCategories(category),
      category: normalizeCategories(category)[0],
      treatment: String(treatment).slice(0, 200),
      amount: numAmount,
      note: note ? String(note).slice(0, 500) : '',
      clientId: linkedClientId,
      client: linkedClientName,
      status: 'pending',
      // added by hand (not from a payment): what she'd get, shown while it waits; approving fixes it
      origin: 'manual',
      profit: profitOf(numAmount),
      commission: commissionOf(numAmount),
      createdAt: new Date().toISOString(),
      decidedAt: null,
    };

    sales.push(entry);
    await writeJSON('data/sales.json', sales);

    // the owner hears there is one to approve (bell + phone)
    if (!N.isOwner(session)) {
      try {
        const store = { readJSON, writeJSON };
        const emp = (await readJSON('data/employees.json', [])).find((e) => e.id === session.employeeId);
        await N.notifyMany(store, await N.adminIds(store), {
          kind: 'approval', tone: 'info', go: 'aprobari', tag: 'comm-' + entry.id,
          title: 'COMISION DE APROBAT 🧾 - ' + (emp ? emp.name : 'Cosmeticiana'),
          text: entry.treatment + ' · upsell ' + N.leiTxt(numAmount) + (entry.client ? ' · ' + entry.client : ''),
        });
      } catch (e) { /* a notification never blocks the request */ }
    }

    res.status(200).json({ ok: true, entry });
  } catch (err) {
    console.error('portal-sale (comision) error:', err.message);
    res.status(500).json({ error: 'sale_failed' });
  }
}

// The owner adds one or several upsells for a team member by hand (Echipa → the person → Vânzări), already
// approved: they count in her commission and in the goals at once. body: { employeeId, items: [{ date, treatment,
// categories|category, amount, clientName?, note? }] }
async function handleComisionAdmin(req, res, session) {
  if (session.role !== 'admin' || session.viewer) { res.status(403).json({ error: 'forbidden' }); return; }
  const b = req.body || {};
  const employeeId = String(b.employeeId || '');
  const items = Array.isArray(b.items) ? b.items.slice(0, 30) : [];
  if (!employeeId || !items.length) { res.status(400).json({ error: 'missing_fields' }); return; }
  const today = todayISO();
  const clean = [];
  for (const it of items) {
    const cats = normalizeCategories(Array.isArray(it.categories) && it.categories.length ? it.categories : it.category);
    const amount = Number(it.amount);
    const treatment = String(it.treatment || '').trim();
    if (!treatment) { res.status(400).json({ error: 'missing_treatment' }); return; }
    if (!cats.length) { res.status(400).json({ error: 'invalid_category' }); return; }
    if (!Number.isFinite(amount) || amount <= 0) { res.status(400).json({ error: 'invalid_amount' }); return; }
    if (!isValidDate(it.date) || it.date > today) { res.status(400).json({ error: 'invalid_date' }); return; }
    clean.push({ date: it.date, treatment: treatment.slice(0, 200), cats, amount: Math.round(amount * 100) / 100, client: String(it.clientName || '').trim().slice(0, 150), note: String(it.note || '').trim().slice(0, 500) });
  }
  try {
    const employees = await readJSON('data/employees.json', []);
    const emp = employees.find((e) => e.id === employeeId && e.id !== 'admin');
    if (!emp) { res.status(404).json({ error: 'employee_not_found' }); return; }
    const sales = await readJSON('data/sales.json', []);
    const now = new Date().toISOString();
    const made = clean.map((c) => ({
      id: crypto.randomUUID(), source: 'comision', employeeId: emp.id, date: c.date,
      categories: c.cats, category: c.cats[0], treatment: c.treatment, amount: c.amount, note: c.note, clientId: '', client: c.client,
      status: 'approved', origin: 'manual', addedBy: session.employeeId,
      profit: profitOf(c.amount), commission: commissionOf(c.amount),
      createdAt: now, decidedAt: now, decisionNote: '',
    }));
    sales.push(...made);
    await writeJSON('data/sales.json', sales);
    const total = made.reduce((a, x) => a + x.commission, 0);
    // a commission added to a month whose salaries are closed: the owner hears it (_lib/month-close.js)
    for (const m of [...new Set(made.map((x) => x.date.slice(0, 7)))]) await require('./_lib/month-close').changed({ readJSON, writeJSON }, m, 'Comision adăugat pentru ' + emp.name.split(' ')[0] + ' pe ' + m);
    try {
      await N.notify({ readJSON, writeJSON }, emp.id, { kind: 'commission', tone: 'good', go: 'comision',
        title: 'COMISION ✅ - +' + N.leiTxt(Math.round(total * 100) / 100),
        text: made.length === 1 ? made[0].treatment + (made[0].client ? ', ' + made[0].client : '') + ', upsell ' + N.leiTxt(made[0].amount) : made.length + ' upselluri adăugate: ' + made.map((x) => x.treatment).join(', ') });
    } catch (e) { /* a notification never blocks the request */ }
    res.status(200).json({ ok: true, entries: made, commission: total });
  } catch (err) {
    console.error('portal-sale (comision_admin) error:', err.message);
    res.status(500).json({ error: 'sale_failed' });
  }
}

// "Încasare" = an appointment gets paid. The desk picks WHICH appointment, HOW it was paid (card /
// cash / transfer / cash + card) and WHO did the treatment, and (since 5.11) what the sum is made of: the session she
// came for, or a cross-sell (what she did instead), an upsell (its whole value, what she paid of it now: the rest is
// owed, _lib/dues.js) and a payment on an older package's rest. The upsell earns whoever did the treatment a commission
// on its whole value: value - 60% costs, then 10% of the profit (_lib/cats.js). It goes to the owner's Aprobări first
// and counts only once approved; until then she sees it as "în așteptare".
async function handleIncasare(req, res, session) {
  const { appointmentId, method, performedBy } = req.body || {};
  if (!appointmentId) { res.status(400).json({ error: 'missing_appointment' }); return; }
  if (!VALID_METHODS.includes(method)) { res.status(400).json({ error: 'invalid_method' }); return; }
  // 5.11 (the owner): the payment in parts: the session she came for (or what she did instead, the cross-sell), the
  // upsell (its whole value: the commission's base; and what she paid of it now: the rest is owed), a payment on what
  // she still owes for an older package. The total is their sum. Without `parts`: the older single sum.
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const P = req.body.parts && typeof req.body.parts === 'object' ? req.body.parts : null;
  let parts = null, cross = null, upsellWhat = '';
  if (P) {
    const ups = P.upsell === true || P.upsell === 'true';
    parts = { session: r2(P.session), upsellValue: ups ? r2(P.upsellValue) : 0, upsellPaid: ups ? r2(P.upsellPaid) : 0, due: r2(P.duePaid) };
    if (parts.session < 0 || parts.upsellPaid < 0 || parts.due < 0) { res.status(400).json({ error: 'invalid_amount' }); return; }
    if (ups && !(parts.upsellValue > 0)) { res.status(400).json({ error: 'invalid_upsell' }); return; }
    if (parts.upsellPaid > parts.upsellValue) { res.status(400).json({ error: 'invalid_package' }); return; }
    const to = String(P.crossTo || '').trim().slice(0, 120);
    if (to) cross = { to };
    upsellWhat = ups ? String(P.upsellWhat || '').trim().slice(0, 120) : '';
  }
  const amount = parts ? r2(parts.session + parts.upsellPaid + parts.due) : Math.round(Number(req.body.amount) * 100) / 100;
  // 20.11 (the owner): a package sold at the visit with nothing paid now (e.g. at the free consultation) is recorded at
  // 0 lei: the upsell's whole value is owed (_lib/dues.js) and its commission comes with each later payment
  const nothingNow = !!parts && amount === 0 && parts.upsellValue > 0;
  if (!Number.isFinite(amount) || amount < 0 || (amount === 0 && !nothingNow)) { res.status(400).json({ error: 'invalid_amount' }); return; }
  let split = null;
  if (method === 'cash_card' && !nothingNow) {
    const cash = Math.round(Number(req.body.cashAmount) * 100) / 100;
    const card = Math.round(Number(req.body.cardAmount) * 100) / 100;
    if (!(cash > 0) || !(card > 0) || Math.abs(cash + card - amount) > 0.01) { res.status(400).json({ error: 'invalid_split' }); return; }
    split = { cash, card };
  }

  try {
    const [appointments, sales, employees] = await Promise.all([
      readJSON('data/appointments.json', []),
      readJSON('data/sales.json', []),
      readJSON('data/employees.json', []),
    ]);
    const appt = appointments.find((x) => x.id === appointmentId);
    if (!appt) { res.status(404).json({ error: 'appointment_not_found' }); return; }
    if (!inCity(await cityOf(session, readJSON, employees), appt.location)) { res.status(403).json({ error: 'forbidden' }); return; }
    if (appt.paidSaleId && sales.some((x) => x.id === appt.paidSaleId)) { res.status(409).json({ error: 'already_paid' }); return; }
    const performer = performedBy ? employees.find((e) => e.id === performedBy) : null;
    if (!performer) { res.status(400).json({ error: 'missing_performer' }); return; }

    const today = todayISO();
    // the day the money came in: the visit's day when it is this month (a payment typed a day late), today when the visit
    // is in a month before (that month is closed: its salaries and bonus are paid); the visit's day stays as visitDate
    const date = appt.date && appt.date <= today && appt.date.slice(0, 7) === today.slice(0, 7) ? appt.date : today;
    // someone who left is credited only with what she did up to her last day (_lib/left.js)
    if (!require('./_lib/left').worksOn(performer, date)) { res.status(400).json({ error: 'performer_left' }); return; }
    const booked = Number(appt.amount) || 0;
    // a cross-sell: she came for one treatment and did another; the payment carries what she did
    if (cross) Object.assign(cross, { from: String(appt.treatment || '').slice(0, 200), fromAmount: booked, amount: parts.session });
    const categories = cross ? normalizeCategories(require('./_lib/booking').catOf({ title: cross.to })) : categoriesOf(appt);
    // "Upsell efectuat": ticked by the desk; the upsell is the amount paid (or a given part of it).
    // a package paid in parts, sold now or booked that way: its whole value (above what she pays now) is kept, the rest
    // shows at her next payments (_lib/dues.js)
    const packageTotal = parts ? (parts.upsellValue > parts.upsellPaid ? parts.upsellValue : 0) : Math.round((Number(req.body.packageTotal) || 0) * 100) / 100;
    if (!parts && packageTotal && packageTotal < amount) { res.status(400).json({ error: 'invalid_package' }); return; }
    const D = require('./_lib/dues');
    const store = { readJSON, writeJSON };
    // this payment pays down what she still owes for a package (at most what is left)
    const dueId = String(req.body.dueId || '');
    const owed = dueId ? await D.find(store, dueId) : null;
    if (dueId && (!owed || (appt.clientId && owed.clientId !== appt.clientId))) { res.status(400).json({ error: 'invalid_due' }); return; }
    if (parts && parts.due > 0 && (!owed || parts.due > D.rest(owed) + 0.01)) { res.status(400).json({ error: 'invalid_due' }); return; }
    // "Upsell efectuat": ticked by the desk; the upsell is the amount paid (or a given part of it); a package sold now and
    // paid in parts earns its one commission on the package's whole value, so a later part of it earns none
    const upsellDone = parts ? parts.upsellValue > 0 : !owed && (req.body.upsell === true || req.body.upsell === 'true' || req.body.upsell === 1);
    const upsell = parts ? parts.upsellValue : upsellDone ? (Number(req.body.upsellAmount) > 0 ? Math.round(Number(req.body.upsellAmount) * 100) / 100 : packageTotal > amount ? packageTotal : amount) : 0;
    if (!parts && upsellDone && !(upsell > 0 && upsell <= Math.max(amount, packageTotal))) { res.status(400).json({ error: 'invalid_upsell' }); return; }
    // who sold the upsell (George, 20.11): by default the one who did the treatment; the desk can pick another cosmetician
    // or the manager (a package she sold herself, on the phone): the commission request is hers, under the same rules
    // (_lib/commission.js), approved only by the owner (api/portal-approve.js). The treatment stays the performer's.
    const sellerErr = upsell > 0 ? sellerError(employees, req.body.upsellBy, appt.location, date) : '';
    if (sellerErr) { res.status(400).json({ error: sellerErr }); return; }
    const seller = upsell > 0 && req.body.upsellBy ? employees.find((e) => e.id === String(req.body.upsellBy)) : null;
    // the same sum for the same visit a moment ago: the first try did go through (its second write failed), not a second visit
    if (sales.some((x) => x.source === 'incasare' && x.appointmentId === appt.id && Math.abs(Number(x.amount) - amount) < 0.01 && Date.now() - Date.parse(x.createdAt || 0) < 10 * 60e3)) { res.status(409).json({ error: 'already_paid' }); return; }

    const entry = {
      id: crypto.randomUUID(),
      source: 'incasare',
      employeeId: session.employeeId, // who recorded it
      performedBy: performer.id,
      appointmentId: appt.id,
      clientId: appt.clientId || '',
      client: appt.clientName || '',
      date,
      ...(appt.date && appt.date !== date ? { visitDate: appt.date } : {}),
      location: appt.location || performer.location || '',
      categories,
      category: categories[0] || '',
      treatment: cross ? cross.to : String(appt.treatment || '').slice(0, 200),
      amount,
      bookedAmount: booked,
      upsell,
      ...(parts ? { parts: { session: parts.session, upsell: parts.upsellPaid, due: parts.due } } : {}),
      ...(upsellWhat ? { upsellWhat } : {}),
      ...(seller && seller.id !== performer.id ? { upsellBy: seller.id } : {}),
      ...(cross ? { crossSell: cross } : {}),
      ...(parts ? (packageTotal ? { packageTotal } : {}) : packageTotal > amount ? { packageTotal } : {}),
      ...(owed && (!parts || parts.due > 0) ? { dueId: owed.id, toDue: parts ? parts.due : Math.min(amount, D.rest(owed)) } : {}),
      method,
      split,
      status: 'recorded',
      commission: 0,
      note: '',
      createdAt: new Date().toISOString(),
      decidedAt: null,
    };
    sales.push(entry);

    let upsellEntry = null;
    const earner = seller || (performer.role === 'cosmetician' ? performer : null);
    if (upsell > 0 && earner) {
      upsellEntry = upsellFor(entry, earner.id);
      sales.push(upsellEntry);
    }
    await writeJSON('data/sales.json', sales);
    // (9.12) the program behind the upsell, for the package bonus (_lib/commission.js syncPrograms)
    if (upsellEntry) await require('./_lib/commission').syncPrograms().catch((e) => console.error('portal-sale programs', e.message));
    let due = null;
    if (entry.packageTotal) due = parts ? await D.start(store, entry, entry.packageTotal, parts.upsellPaid, upsellWhat || 'Upsell · ' + entry.treatment) : await D.start(store, entry, entry.packageTotal);
    if (owed && entry.toDue > 0) {
      const CM = require('./_lib/commission');
      // what this part brings her: 4% of it, never above what is left of the upsell's value (the same cap as „încă X lei”)
      const u = sales.find((x) => x.source === 'comision' && x.incasareId === owed.saleId && x.status === 'approved');
      const gain = u && CM.cashRule(u) ? CM.nextPayLei(u, CM.context(sales, await store.readJSON(D.KEY, []), employees), entry.toDue) : 0;
      const p = await D.pay(store, owed.id, appt.clientId, entry, entry.toDue); due = (p && p.due) || due;
      // a part of a package whose upsell is approved: its commission comes with it (_lib/commission.js), she hears it
      if (p && p.applied > 0 && gain > 0) {
        const lei = Math.min(gain, commissionOf(p.applied));
        try { await N.notify(store, u.employeeId, { kind: 'commission', tone: 'good', go: 'comision', title: 'COMISION ✅ - +' + N.leiTxt(lei), text: 'Din restul pachetului: ' + N.leiTxt(p.applied) + ' încasați' + (entry.client ? ', ' + entry.client : '') }); } catch (e) { /* never blocks a payment */ }
      }
    }

    // Paid = done: the appointment is closed in the Calendar (and the "after treatment"
    // automations, like the review request, can start).
    const before = appt.status;
    Object.assign(appt, { status: 'finalizata', paidSaleId: entry.id, paidAt: entry.createdAt, updatedAt: entry.createdAt });
    await writeJSON('data/appointments.json', appointments);
    if (before !== 'finalizata') { try { await workflows.emit('appointment_status', { appointment: appt, status: 'finalizata' }); } catch (e) { /* never blocks a payment */ } }
    // her lead follows (16.11): the visit and the payment in its history, the lead in the won column („Client fidel”)
    await require('./portal-leads').visitLead({ appt, came: before !== 'finalizata', paid: { amount, treatment: entry.treatment, saleId: entry.id }, author: whoOf(employees, session) });
    // paid: "Venit" and "Client" (with what she paid) for her Facebook lead (Conversions API); never blocks a payment
    await capi.soon(() => capi.crmSync({ appointment: appt }));
    // every payment the desk records rings for the owner; the card part may have rung already from the POS
    // (api/mypos-webhook.js): this line, with the client and the upsell, takes that one's place (_lib/notify.js claim)
    if (!N.isOwner(session)) {
      try {
        const store = { readJSON, writeJSON };
        const cardIn = method === 'card' ? amount : method === 'cash_card' && split ? split.card : 0;
        const pos = cardIn > 0 ? await N.claim(store, N.payRef('pos', cardIn), true) : null;
        await N.notifyMany(store, await N.adminIds(store), {
          kind: 'money', tone: 'good', go: 'incasari', tag: pos ? pos.tag : 'pay-' + entry.id, quiet: !!pos,
          ref: cardIn > 0 ? N.payRef('desk', cardIn) : '',
          title: nothingNow ? 'UPSELL' + N.cityTag(entry.location) + ' 💵💵 - ' + N.leiTxt(upsell) + ', 0 lei acum' // a package sold, nothing paid yet
            : 'ÎNCASARE' + N.cityTag(entry.location) + ' ' + (upsell > 0 ? '💵💵' : '💵') + ' - ' + N.leiTxt(amount) + ' ' + METHOD_WORD[method], // an upsell: two banknotes
          text: (upsell > 0 ? 'Upsell' + (parts ? ' ' + N.leiTxt(upsell) + (parts.upsellPaid < upsell ? ', avans ' + N.leiTxt(parts.upsellPaid) : '') : upsell < amount ? ' ' + N.leiTxt(upsell) : '') : 'Fără upsell') +
            (entry.upsellBy && seller ? ' · vândut de ' + String(seller.name || '').split(' ')[0] : '') +
            (cross ? ' · cross-sell: ' + cross.to + ' în loc de ' + cross.from : '') + (entry.toDue > 0 && parts ? ' · ' + N.leiTxt(entry.toDue) + ' din restul pachetului' : '') + (entry.client ? ' · ' + entry.client : ''),
        });
      } catch (e) { /* never blocks a payment */ }
    }

    // what the upsell brings her (the toast at the desk): 4% of what was paid now, and of the rest when it comes
    let commission = null;
    if (upsellEntry) {
      const CM = require('./_lib/commission');
      const sum = CM.summaryOf(upsellEntry, CM.context(sales, await store.readJSON(D.KEY, []), employees));
      if (sum) commission = { now: sum.lei, later: sum.restLei, rule: sum.rule };
    }
    res.status(200).json({ ok: true, entry, upsell: upsellEntry, due, commission });
  } catch (err) {
    console.error('portal-sale (incasare) error:', err.message);
    res.status(500).json({ error: 'sale_failed' });
  }
}

const whoOf = (employees, session) => (session.employeeId === 'admin' ? 'Admin' : ((employees.find((e) => e.id === session.employeeId) || {}).name || 'Încasări'));

// „Încasează restul” (16.11, the audit): a payment on what she still owes for a package, with no visit that day (she
// pays at the desk, by transfer, between sessions). Nobody's treatment: it counts for no one's day (performedBy empty),
// only for the package and its upsell's commission (4% of each payment, _lib/commission.js), the same as a part paid
// at a visit. { source: 'incasare', dueId, amount, method, cashAmount?, cardAmount? }
async function handleRest(req, res, session) {
  const b = req.body || {};
  const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  const method = b.method;
  if (!VALID_METHODS.includes(method)) { res.status(400).json({ error: 'invalid_method' }); return; }
  const amount = r2(b.amount);
  if (!Number.isFinite(amount) || amount <= 0) { res.status(400).json({ error: 'invalid_amount' }); return; }
  let split = null;
  if (method === 'cash_card') {
    const cash = r2(b.cashAmount), card = r2(b.cardAmount);
    if (!(cash > 0) || !(card > 0) || Math.abs(cash + card - amount) > 0.01) { res.status(400).json({ error: 'invalid_split' }); return; }
    split = { cash, card };
  }
  try {
    const D = require('./_lib/dues');
    const store = { readJSON, writeJSON };
    const [sales, employees] = await Promise.all([readJSON('data/sales.json', []), readJSON('data/employees.json', [])]);
    const owed = await D.find(store, String(b.dueId || ''));
    if (!owed || !(D.rest(owed) > 0)) { res.status(400).json({ error: 'invalid_due' }); return; }
    if (amount > D.rest(owed) + 0.01) { res.status(400).json({ error: 'over_rest', rest: D.rest(owed) }); return; }
    const location = D.locOf(owed, sales);
    if (!inCity(await cityOf(session, readJSON, employees), location)) { res.status(403).json({ error: 'forbidden' }); return; }
    // the same sum on the same package a moment ago: the first try went through
    if (sales.some((x) => x.source === 'incasare' && x.restOnly && x.dueId === owed.id && Math.abs(Number(x.amount) - amount) < 0.01 && Date.now() - Date.parse(x.createdAt || 0) < 10 * 60e3)) { res.status(409).json({ error: 'already_paid' }); return; }
    const first = sales.find((x) => x.id === owed.saleId) || {};
    const categories = categoriesOf(first).length ? categoriesOf(first) : normalizeCategories(require('./_lib/booking').catOf({ title: owed.what || '' }));
    const entry = {
      id: crypto.randomUUID(), source: 'incasare', restOnly: true,
      employeeId: session.employeeId, performedBy: '', appointmentId: '',
      clientId: owed.clientId || '', client: owed.client || first.client || '',
      date: todayISO(), location, categories, category: categories[0] || '',
      treatment: String(owed.what || first.treatment || 'Pachet').replace(/^Upsell · /, '').slice(0, 200),
      amount, bookedAmount: 0, upsell: 0, parts: { session: 0, upsell: 0, due: amount },
      dueId: owed.id, toDue: amount, method, split, status: 'recorded', commission: 0, note: '',
      createdAt: new Date().toISOString(), decidedAt: null,
    };
    // her visit of today in that clinic, not paid yet (the owner, 25.11: the rest paid today is today's payment, never
    // taken twice): the payment is that visit's, the visit is closed as paid
    const appointments = await readJSON('data/appointments.json', []);
    const visit = owed.clientId ? appointments.find((a) => a && !a.block && a.clientId === owed.clientId && a.date === entry.date && a.location === location && !a.paidSaleId && !['anulata', 'concediu', 'finalizata'].includes(a.status)) : null;
    if (visit) entry.appointmentId = visit.id;
    sales.push(entry);
    await writeJSON('data/sales.json', sales);
    if (visit) {
      const before = visit.status;
      Object.assign(visit, { status: 'finalizata', paidSaleId: entry.id, paidAt: entry.createdAt, updatedAt: entry.createdAt });
      await writeJSON('data/appointments.json', appointments);
      if (before !== 'finalizata') { try { await require('./_lib/workflows').emit('appointment_status', { appointment: visit, status: 'finalizata' }); } catch (e) { /* never blocks a payment */ } }
    }
    const CM = require('./_lib/commission');
    const u = sales.find((x) => x.source === 'comision' && x.incasareId === owed.saleId && x.status === 'approved');
    const gain = u && CM.cashRule(u) ? CM.nextPayLei(u, CM.context(sales, await store.readJSON(D.KEY, []), employees), amount) : 0;
    const p = await D.pay(store, owed.id, owed.clientId, entry, amount);
    if (p && p.applied > 0 && gain > 0) {
      const lei = Math.min(gain, commissionOf(p.applied));
      try { await N.notify(store, u.employeeId, { kind: 'commission', tone: 'good', go: 'comision', title: 'COMISION ✅ - +' + N.leiTxt(lei), text: 'Din restul pachetului: ' + N.leiTxt(p.applied) + ' încasați' + (entry.client ? ', ' + entry.client : '') }); } catch (e) { /* never blocks a payment */ }
    }
    // her lead's history (by her phone, from her sheet)
    const client = owed.clientId ? (await readJSON('data/clients.json', [])).find((c) => c && c.id === owed.clientId) : null;
    if (client && client.phone) await require('./portal-leads').visitLead({ appt: { clientPhone: client.phone, clientId: client.id }, paid: { amount, treatment: entry.treatment + ' · din rest', saleId: entry.id }, author: whoOf(employees, session) });
    if (!N.isOwner(session)) {
      try {
        const cardIn = method === 'card' ? amount : split ? split.card : 0;
        const pos = cardIn > 0 ? await N.claim(store, N.payRef('pos', cardIn), true) : null;
        await N.notifyMany(store, await N.adminIds(store), {
          kind: 'money', tone: 'good', go: 'incasari', tag: pos ? pos.tag : 'pay-' + entry.id, quiet: !!pos, ref: cardIn > 0 ? N.payRef('desk', cardIn) : '',
          title: 'ÎNCASARE' + N.cityTag(entry.location) + ' 💵 - ' + N.leiTxt(amount) + ' ' + METHOD_WORD[method],
          text: 'Din restul pachetului' + (entry.client ? ' · ' + entry.client : ''),
        });
      } catch (e) { /* never blocks a payment */ }
    }
    res.status(200).json({ ok: true, entry, due: (p && p.due) || null, visit: visit ? { id: visit.id, time: visit.time || '' } : null });
  } catch (err) {
    console.error('portal-sale (rest) error:', err.message);
    res.status(500).json({ error: 'sale_failed' });
  }
}

// „Cine a vândut upsell-ul?”: '' when the choice is fine (none given: the one who did the treatment), else the error.
// A seller: active, a cosmetician or a manager (of that clinic), working that day (_lib/left.js)
const SELLER_ROLES = ['cosmetician', 'manager'];
function sellerError(employees, id, location, date) {
  if (!id) return '';
  const e = (employees || []).find((x) => x && x.id === String(id));
  if (!e || e.id === 'admin' || !SELLER_ROLES.includes(e.role)) return 'invalid_seller';
  if (e.role === 'manager' && !require('./_lib/roles').managesCity(e, require('./_lib/clinic').clinicOf(location) || location)) return 'invalid_seller';
  if (e.active === false || !require('./_lib/left').worksOn(e, date)) return 'seller_left';
  return '';
}

// The commission request for the upsell of a payment, for whoever made it: waits in the owner's
// Aprobări (the amount shown is upsell - 60% costs, 10% of the profit; approving fixes it). A
// correction of the payment (api/portal-incasari.js) keeps a still-waiting request in step.
function upsellFor(entry, employeeId) {
  const amount = entry.upsell;
  const profit = profitOf(amount), commission = commissionOf(amount);
  return {
    id: crypto.randomUUID(),
    source: 'comision',
    origin: 'upsell',
    incasareId: entry.id,
    employeeId,
    date: entry.date,
    categories: entry.categories,
    category: entry.category,
    treatment: 'Upsell · ' + (entry.upsellWhat || entry.treatment),
    amount,
    paidAmount: entry.amount,
    profit,
    note: 'Upsell ' + amount + ' lei, minus 60% cheltuieli = ' + profit + ' lei profit, 10% = ' + commission + ' lei',
    clientId: entry.clientId,
    client: entry.client,
    status: 'pending',
    commission, // what she'll get; fixed when the owner approves
    automatic: false,
    createdAt: new Date().toISOString(),
    decidedAt: null,
    decisionNote: '',
  };
}

// Salariu: she takes back a commission she added by hand, while it still waits for the owner
async function handleComisionCancel(req, res, session) {
  const id = String((req.body && req.body.id) || '');
  try {
    const sales = await readJSON('data/sales.json', []);
    const s = sales.find((x) => x.id === id && x.source === 'comision');
    if (!s) { res.status(404).json({ error: 'sale_not_found' }); return; }
    if (s.employeeId !== session.employeeId || s.origin !== 'manual') { res.status(403).json({ error: 'forbidden' }); return; }
    if (s.status !== 'pending') { res.status(409).json({ error: 'already_decided' }); return; }
    await writeJSON('data/sales.json', sales.filter((x) => x !== s));
    res.status(200).json({ ok: true });
  } catch (err) {
    console.error('portal-sale (comision cancel) error:', err.message);
    res.status(500).json({ error: 'sale_failed' });
  }
}

const handler = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  const session = await requireAuth(req, res);
  if (!session) return;

  const { source } = req.body || {};

  // only the desk takes payments: reception, the manager, the admin (the internal regulation, 18.11), never a cosmetician
  if (source === 'incasare' && session.role === 'cosmetician') {
    res.status(403).json({ error: 'desk_only' });
    return;
  }

  if (source === 'incasare' && !(req.body || {}).appointmentId && (req.body || {}).dueId) {
    await handleRest(req, res, session);
  } else if (source === 'incasare') {
    // Whoever is at the desk takes the payment: reception, the manager or the admin.
    await handleIncasare(req, res, session);
  } else if (source === 'comision_cancel') {
    await handleComisionCancel(req, res, session);
  } else if (source === 'comision_admin') {
    await handleComisionAdmin(req, res, session);
  } else {
    await handleComision(req, res, session);
  }
};

// Exported so other endpoints (api/portal-appointments.js) share this exact list
// instead of maintaining a second copy that could drift out of sync.
handler.VALID_CATEGORIES = VALID_CATEGORIES;
handler.upsellFor = upsellFor;
handler.sellerError = sellerError;

module.exports = handler;
