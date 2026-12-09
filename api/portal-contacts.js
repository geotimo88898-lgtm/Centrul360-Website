// POST /api/portal-contacts, "Contacte": every client and lead in one place (the clinic's own
// contact book, imported once from HighLevel), and per contact:
//   - Fișe & mențiuni: the client's paper sheet scanned with the phone camera (or any file), plus
//     short notes from the team;
//   - Poze înainte / după, organised by session (Ședința 1, 2, …): a before and an after photo per
//     session; the side-by-side images are composed in the browser (portal-contacts.js);
//   - Acord de publicare: whether the client agreed that her photos may be published;
//   - Aliniere: each photo keeps how it sits in its half of the before / after image (zoom +
//     offset, set in the "Aliniază" editor), so the two halves line up;
//   - Publicare pe site: one pair (a session) or the whole case (first before → last after, plus
//     every session) goes on the Rezultate page. Only with the client's consent; taking the consent
//     back takes everything down. The images (composed in the browser, no name on them) live under
//     cases/<caseId>/… and the list in data/cases.json, served by api/cases-public.js.
//
// Storage: the contact itself lives in data/clients.json (same directory the calendar and the
// payments use, keyed by phone); its notes / files / sessions live in data/contacts/<id>.json and
// the files themselves as private blobs under contacts/<id>/… (served by api/portal-file.js).
//
// Leads that aren't clients yet (data/leads.json) show up too, as "lead:<id>"; the first time
// someone adds a sheet, a note or a photo to one, it becomes a client record.
//
// Actions: list · get · orders (admin: her orders on the site) · create · update · note_add · note_delete · file_add · file_delete ·
//          session_add · session_update · session_delete · photo_set · photo_delete · consent ·
//          frames_set · publish · unpublish · import (admin: contacts exported from HighLevel) · delete (admin)

const crypto = require('crypto');
const { readJSON, writeJSON, writeBinary, removeBinary } = require('./_lib/store');
const { requireAuth } = require('./_lib/auth');
const { normalizePhone, phoneMatches, upsertClient } = require('./_lib/clients');
const { cityOf, inCity } = require('./_lib/city');
const { dedash } = require('./_lib/dedash');

const uid = () => crypto.randomUUID();
const nowISO = () => new Date().toISOString();
const todayISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const MIME_EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
const MAX_BYTES = 3.5 * 1024 * 1024;

const detailPath = (cid) => 'data/contacts/' + cid + '.json';
const emptyDetail = () => ({ notes: [], files: [], sessions: [], consent: null, published: [] });
async function readDetail(cid) { return Object.assign(emptyDetail(), await readJSON(detailPath(cid), {})); }

// "data:image/jpeg;base64,…" → { mime, buf }
function parseDataUrl(dataUrl) {
  const m = /^data:([\w/+.-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!m || !MIME_EXT[m[1]]) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (!buf.length || buf.length > MAX_BYTES) return null;
  return { mime: m[1], buf };
}
async function storeFile(cid, dataUrl) {
  const f = parseDataUrl(dataUrl);
  if (!f) return null;
  const path = 'contacts/' + cid + '/' + uid() + '.' + MIME_EXT[f.mime];
  await writeBinary(path, f.buf, f.mime);
  return { path, mime: f.mime, size: f.buf.length };
}

// A published case leaves the site: its images and its row in data/cases.json.
async function removeCase(caseId) {
  const cases = await readJSON('data/cases.json', []);
  const c = cases.find((x) => x.id === caseId);
  if (!c) return;
  await Promise.all((c.images || []).map((im) => removeBinary(im.path)));
  await writeJSON('data/cases.json', cases.filter((x) => x.id !== caseId));
}
const canPublish = (session) => ['admin', 'receptie', 'manager'].includes(session.role);

// Mirrors the counters shown in the contact list (so the list never opens every detail file).
function summarize(d) {
  return {
    notesCount: d.notes.length,
    filesCount: d.files.length,
    photosCount: d.sessions.reduce((n, s) => n + (s.before ? 1 : 0) + (s.after ? 1 : 0), 0),
    sessionsCount: d.sessions.length,
    publish: d.consent ? !!d.consent.publish : null,
  };
}

function contactRow(c, extra) {
  return Object.assign({
    id: c.id, name: c.name || '', phone: c.phone || '', email: c.email || '', source: c.source || '',
    location: c.location || '', tags: c.tags || [], createdAt: c.createdAt || '', lastVisit: c.lastVisit || '',
    isClient: true, notesCount: c.notesCount || 0, filesCount: c.filesCount || 0, photosCount: c.photosCount || 0,
    sessionsCount: c.sessionsCount || 0, publish: c.publish == null ? null : !!c.publish,
  }, extra || {});
}
function leadRow(l) {
  return {
    id: 'lead:' + l.id, name: l.name || '', phone: l.phone || '', email: l.email || '', source: l.source || 'lead',
    location: l.location || '', tags: [], createdAt: String(l.createdAt || '').slice(0, 10), lastVisit: String(l.lastContactAt || l.createdAt || '').slice(0, 10),
    isClient: false, leadId: l.id, interest: l.interest || '', notesCount: 0, filesCount: 0, photosCount: 0, sessionsCount: 0, publish: null,
  };
}

// the forms filled by a person, newest first
const formsOf = (leads) => leads.reduce((all, l) => all.concat(l.forms || []), []).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 5);

// a Romanian mobile or landline (10 digits from 0), or a foreign number with its prefix (9+ digits)
const goodPhone = (p) => { const n = normalizePhone(p); return /^0\d{9}$/.test(n) || /^\d{9,15}$/.test(String(p || '').replace(/\D/g, '')) && String(p || '').trim().startsWith('+'); };
const goodEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(e || '').trim());

// for reception and the cosmeticians: a contact that is only a job ad's candidate (made from her WhatsApp chat, never a
// visit or a payment) → true. George and the manager see everyone.
async function candidateOnly(session) {
  if (require('./_lib/roles').canManage(session)) return () => false;
  const k9 = (p) => String(p || '').replace(/\D/g, '').slice(-9);
  const cand = new Set((await readJSON('data/candidates.json', [])).filter((x) => x && !x.test).map((x) => k9(x.phone)).filter((x) => x.length === 9));
  if (!cand.size) return () => false;
  return (c) => !!c && c.source === 'whatsapp' && cand.has(k9(c.phone)) && !c.sessionsCount && !c.notesCount && !c.filesCount && !c.photosCount;
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }
  const session = await requireAuth(req, res);
  if (!session) return;
  const body = req.body || {};
  const { action } = body;
  const fail = (code, error) => res.status(code).json({ error });

  try {
    const employees = await readJSON('data/employees.json', []);
    const me = employees.find((e) => e.id === session.employeeId);
    const author = session.employeeId === 'admin' ? 'Admin' : (me ? me.name : '');

    // ---------------------------------------------------------------- list
    if (action === 'list') {
      const [clients, leads] = await Promise.all([readJSON('data/clients.json', []), readJSON('data/leads.json', [])]);
      const phones = new Set(clients.map((c) => normalizePhone(c.phone)).filter(Boolean));
      const city = await cityOf(session, readJSON, employees);
      // the candidates of the job ads: a contact made only from her WhatsApp chat is not a client; reception and the
      // cosmeticians don't see it (the hiring chats are George's and the manager's, 16.11)
      const hidden = await candidateOnly(session);
      const all = clients.filter((c) => !hidden(c)).map((c) => contactRow(c)).concat(
        leads.filter((l) => l.phone && !phones.has(normalizePhone(l.phone))).map(leadRow)).filter((c) => inCity(city, c.location));
      const q = norm(body.q).trim();
      const qDigits = String(body.q || '').replace(/\D/g, '');
      const filter = body.filter || 'all';
      let rows = all.filter((c) => {
        if (filter === 'clients' && !c.isClient) return false;
        if (filter === 'leads' && c.isClient) return false;
        if (filter === 'photos' && !c.photosCount) return false;
        if (filter === 'fise' && !c.filesCount) return false;
        if (!q) return true;
        const hay = norm(c.name + ' ' + c.email);
        return q.split(/\s+/).every((w) => hay.includes(w)) || (qDigits.length >= 3 && phoneMatches(c.phone, body.q));
      });
      const recent = (c) => c.lastVisit || c.createdAt || '';
      rows.sort((a, b) => (recent(a) < recent(b) ? 1 : recent(a) > recent(b) ? -1 : 0));
      const counts = { all: all.length, clients: all.filter((c) => c.isClient).length, leads: all.filter((c) => !c.isClient).length, photos: all.filter((c) => c.photosCount).length, fise: all.filter((c) => c.filesCount).length };
      const limit = Math.min(1000, Math.max(20, Number(body.limit) || 60));
      res.status(200).json({ ok: true, contacts: rows.slice(0, limit), total: rows.length, counts });
      return;
    }

    // ---------------------------------------------------------------- import (admin)
    // Rows already parsed in the browser from HighLevel's CSV export: { name, phone, email, tags,
    // source, createdAt }. Upserted by phone (same key as everywhere else); one write at the end.
    if (action === 'import') {
      if (session.role !== 'admin') return fail(403, 'forbidden');
      const rows = Array.isArray(body.rows) ? body.rows.slice(0, 2000) : [];
      const clients = await readJSON('data/clients.json', []);
      const byPhone = new Map(clients.map((c) => [normalizePhone(c.phone), c]));
      const byEmail = new Map(clients.filter((c) => c.email).map((c) => [String(c.email).toLowerCase(), c]));
      let added = 0, updated = 0, skipped = 0;
      rows.forEach((r) => {
        const name = String(r.name || '').trim().slice(0, 150);
        const phone = normalizePhone(r.phone);
        const email = String(r.email || '').trim().toLowerCase().slice(0, 150);
        if (!name && !phone && !email) { skipped++; return; }
        const tags = (Array.isArray(r.tags) ? r.tags : String(r.tags || '').split(',')).map((t) => String(t).trim()).filter(Boolean).slice(0, 12);
        const found = (phone && byPhone.get(phone)) || (email && byEmail.get(email));
        if (found) {
          if (!found.name && name) found.name = name;
          if (!found.email && email) found.email = email;
          if (tags.length) found.tags = Array.from(new Set((found.tags || []).concat(tags)));
          if (!found.source) found.source = 'highlevel';
          updated++;
          return;
        }
        if (!phone && !email) { skipped++; return; }
        const created = /^\d{4}-\d{2}-\d{2}/.test(r.createdAt || '') ? String(r.createdAt).slice(0, 10) : todayISO();
        const c = { id: uid(), name: name || email || phone, phone, email, tags, source: r.source ? String(r.source).slice(0, 60) : 'highlevel', createdAt: created, lastVisit: created, importedAt: nowISO() };
        clients.push(c);
        if (phone) byPhone.set(phone, c);
        if (email) byEmail.set(email, c);
        added++;
      });
      await writeJSON('data/clients.json', clients);
      res.status(200).json({ ok: true, added, updated, skipped });
      return;
    }

    // ---------------------------------------------------------------- create
    if (action === 'create') {
      const name = String(body.name || '').trim().slice(0, 150);
      const phone = String(body.phone || '').trim().slice(0, 30);
      if (!name || !phone) return fail(400, 'invalid_client');
      if (!goodPhone(phone)) return fail(400, 'invalid_phone');
      if (body.email && !goodEmail(body.email)) return fail(400, 'invalid_email');
      // (read here: the list below is declared later in this block, reading it here threw and „Contact nou” never saved)
      const known = (await readJSON('data/clients.json', [])).find((y) => normalizePhone(y.phone) && normalizePhone(y.phone) === normalizePhone(phone));
      if (known) { res.status(200).json({ ok: true, id: known.id, existed: true, name: known.name }); return; }
      const c = await upsertClient({ name, phone }, { readJSON, writeJSON });
      if (body.email || body.location) {
        const clients = await readJSON('data/clients.json', []);
        const x = clients.find((y) => y.id === c.id);
        if (x) { if (body.email) x.email = String(body.email).trim().slice(0, 150); if (body.location) x.location = String(body.location).slice(0, 40); if (!x.source) x.source = 'manual'; await writeJSON('data/clients.json', clients); }
      }
      res.status(200).json({ ok: true, id: c.id });
      return;
    }

    // Everything below works on one contact. A lead becomes a client the first time it gets data.
    let id = String(body.id || '');
    if (!id) return fail(400, 'missing_id');
    const clients = await readJSON('data/clients.json', []);
    let client = clients.find((c) => c.id === id);
    let lead = null;
    if (!client && id.indexOf('lead:') === 0) {
      const leads = await readJSON('data/leads.json', []);
      lead = leads.find((l) => l.id === id.slice(5));
      if (!lead) return fail(404, 'contact_not_found');
    } else if (!client) return fail(404, 'contact_not_found');
    if (client && (await candidateOnly(session))(client)) return fail(404, 'contact_not_found');
    // a cosmetician sees her city only, the sheet as much as the list
    if (session.role === 'cosmetician' || session.role === 'manager') { // the manager: the clinics she runs
      const myCity = await cityOf(session, readJSON, await readJSON('data/employees.json', []));
      if (!inCity(myCity, client ? client.location : lead.location)) return fail(403, 'forbidden');
    }

    // ---------------------------------------------------------------- get
    // Her history (2.12, „să văd tot istoricul”): her bookings and her payments, matched as everywhere else, by her card or
    // by her phone (an online payment of the site keeps only her phone); a lead has no card yet: the same, by her phone.
    if (action === 'get') {
      const phone = normalizePhone((client || lead).phone);
      // a row that names a card is that card's (a number can move from one card to another; the old rows keep the old number);
      // her phone counts only for rows that name no card, or a card no longer kept (the site's online payments: clientId '')
      const known = new Set(clients.map((c) => c && c.id).filter(Boolean));
      const hers = (id, p) => (id && known.has(id) ? (!!client && id === client.id) : (!!phone && normalizePhone(p) === phone));
      const [detail, appointments, sales] = await Promise.all([client ? readDetail(client.id) : emptyDetail(), readJSON('data/appointments.json', []), readJSON('data/sales.json', [])]);
      const appts = appointments.filter((a) => a && hers(a.clientId, a.clientPhone))
        .sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 60)
        .map((a) => ({ id: a.id, date: a.date, time: a.time, treatment: a.treatment, status: a.status, location: a.location, cosmeticianName: a.cosmeticianName || '', amount: a.amount || 0 }));
      // her payments, and the refunds of them (a refund row keeps the card or nothing, not always her phone: it goes with its payment)
      const paidIds = new Set(sales.filter((s) => s && s.source === 'incasare' && s.kind !== 'refund' && hers(s.clientId, s.clientPhone)).map((s) => s.id));
      const payments = sales.filter((s) => s && s.source === 'incasare' && (s.kind === 'refund' ? (paidIds.has(s.refundOf) || hers(s.clientId, s.clientPhone)) : paidIds.has(s.id))).sort((a, b) => (a.date < b.date ? 1 : -1))
        .map((s) => ({ id: s.id, date: s.date, amount: s.amount, treatment: s.treatment, method: s.method, ...(s.kind === 'refund' ? { kind: 'refund' } : {}) })); // a refund: counted apart from the payments
      const lastCame = appts.filter((a) => a.status === 'finalizata').map((a) => a.date).sort().pop() || '';
      if (lead) {
        res.status(200).json({ ok: true, contact: leadRow(lead), detail, appointments: appts, payments, forms: formsOf([lead]), lastCame, leadId: lead.id });
        return;
      }
      // what she still owes for a package
      const D = require('./_lib/dues');
      const dues = ((await D.openFor({ readJSON, writeJSON }, [client.id]).catch(() => ({})))[client.id] || []).map((d) => ({ id: d.id, name: d.what || 'pachet', total: d.total, rest: d.rest }));
      // what she answered in the Facebook forms (kept on her leads, matched by phone)
      const leads = phone ? (await readJSON('data/leads.json', [])).filter((l) => normalizePhone(l.phone) === phone) : [];
      // her lead (the newest with her phone): „Vezi leadul” in her sheet
      const newest = leads.slice().sort((x, y) => String(y.updatedAt || y.createdAt).localeCompare(String(x.updatedAt || x.createdAt)))[0];
      res.status(200).json({ ok: true, contact: contactRow(client), detail, appointments: appts, payments, forms: formsOf(leads), dues, lastCame, leadId: newest ? newest.id : '' });
      return;
    }

    // ---------------------------------------------------------------- orders: her orders of the site's checkout, paid or not
    // (2.12) The orders stay with the owner, as in Admin → Site → Comenzi și plăți (api/portal-orders.js): everyone else 403.
    // Asked after her sheet is open (they are read from the orders themselves, api/_lib/pay-orders.js forPhone).
    if (action === 'orders') {
      if (session.role !== 'admin') return fail(403, 'forbidden');
      const orders = await require('./_lib/pay-orders').forPhone((client || lead).phone);
      res.status(200).json({ ok: true, orders });
      return;
    }

    // ---------------------------------------------------------------- delete (the owner only, 27.11: „să pot șterge contacte”)
    // A client: her card, her sheets, notes, files and photos, her cases taken off the site, and her leads (the same phone, so
    // she does not come back into Contacte as a lead). A lead that is only a lead: that lead and her other leads (the same
    // phone, the same person). What the clinic must keep stays:
    // her appointments (Calendar), her payments (Încasări) and her chat (Mesaje), with her name as it was written there.
    if (action === 'delete') {
      if (session.role !== 'admin') return fail(403, 'forbidden');
      const phone = normalizePhone((client || lead).phone);
      const allLeads = await readJSON('data/leads.json', []);
      const goLeads = allLeads.filter((l) => (lead && l.id === lead.id) || (phone && normalizePhone(l.phone) === phone));
      let files = 0;
      if (client) {
        const det = await readDetail(client.id);
        for (const p of det.published || []) await removeCase(p.caseId).catch(() => {});
        const paths = new Set((det.files || []).map((f) => f && f.path));
        (det.sessions || []).forEach((s) => [s.before, s.after].concat(s.photos || []).forEach((ph) => { if (ph && ph.path) paths.add(ph.path); }));
        paths.delete(undefined); paths.delete('');
        files = paths.size;
        await Promise.all([...paths].map((p) => removeBinary(p)));
        await removeBinary(detailPath(client.id));
        const fresh = await readJSON('data/clients.json', []);
        await writeJSON('data/clients.json', fresh.filter((c) => c.id !== client.id));
      }
      if (goLeads.length) {
        const ids = new Set(goLeads.map((l) => l.id));
        const freshLeads = await readJSON('data/leads.json', []);
        await writeJSON('data/leads.json', freshLeads.filter((l) => !ids.has(l.id)));
      }
      console.log('portal-contacts: deleted', client ? 'a client' : 'a lead', 'by', session.employeeId, '·', files, 'files ·', goLeads.length, 'leads');
      res.status(200).json({ ok: true, deleted: client ? 'client' : 'lead', files, leads: goLeads.length });
      return;
    }

    if (lead) { // promote the lead to a client before writing anything for it
      client = await upsertClient({ name: lead.name, phone: lead.phone }, { readJSON, writeJSON });
      const fresh = await readJSON('data/clients.json', []);
      const x = fresh.find((c) => c.id === client.id);
      if (x) { if (lead.email && !x.email) x.email = lead.email; if (!x.source) x.source = lead.source || 'lead'; if (lead.location && !x.location) x.location = lead.location; await writeJSON('data/clients.json', fresh); }
      clients.splice(0, clients.length, ...fresh);
      client = clients.find((c) => c.id === client.id);
      id = client.id;
    }

    // ---------------------------------------------------------------- update (name / phone / email)
    if (action === 'update') {
      const name = String(body.name || '').trim().slice(0, 150);
      if (!name) return fail(400, 'invalid_client');
      const wasPhone = normalizePhone(client.phone), wasName = client.name;
      if (body.phone !== undefined) {
        if (!goodPhone(body.phone)) return fail(400, 'invalid_phone');
        const np = normalizePhone(body.phone);
        const other = clients.find((y) => y.id !== client.id && normalizePhone(y.phone) === np);
        if (other) return fail(409, 'phone_taken', 'Acest număr e deja la ' + (other.name || 'alt contact') + '.');
        client.phone = np;
      }
      if (body.email !== undefined) { if (body.email && !goodEmail(body.email)) return fail(400, 'invalid_email'); client.email = String(body.email || '').trim().slice(0, 150); }
      client.name = name;
      if (body.location !== undefined) client.location = String(body.location || '').slice(0, 40);
      await writeJSON('data/clients.json', clients);
      // her appointments from today on carry her number and her name (the reminders go by them)
      let moved = 0;
      if (wasPhone !== normalizePhone(client.phone) || wasName !== client.name) {
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
        const appts = await readJSON('data/appointments.json', []);
        appts.forEach((a) => { if (a.clientId === client.id && a.date >= today && a.status !== 'anulata') { a.clientPhone = client.phone; a.clientName = client.name; moved++; } });
        if (moved) await writeJSON('data/appointments.json', appts);
        if (lead) { lead.phone = client.phone; lead.name = client.name; const leads = await readJSON('data/leads.json', []); const l = leads.find((x) => x.id === lead.id); if (l) { l.phone = client.phone; l.name = client.name; await writeJSON('data/leads.json', leads); } }
      }
      res.status(200).json({ ok: true, id: client.id, contact: contactRow(client), moved });
      return;
    }

    const detail = await readDetail(client.id);
    const save = async () => {
      await writeJSON(detailPath(client.id), detail);
      Object.assign(client, summarize(detail));
      await writeJSON('data/clients.json', clients);
      res.status(200).json({ ok: true, id: client.id, contact: contactRow(client), detail });
    };
    const canRemove = (x) => session.role === 'admin' || (x && x.authorId === session.employeeId);

    if (action === 'note_add') {
      const text = String(body.text || '').trim().slice(0, 2000);
      if (!text) return fail(400, 'missing_text');
      detail.notes.unshift({ id: uid(), text, author, authorId: session.employeeId, at: nowISO() });
      return save();
    }
    // „Salvează la clientă” from the offer calculator (16.11, the audit): the program and the four offers as data, not only
    // as a note: on her sheet (the last 10), on her record (the newest, for the payment drawer) and on the booking it was
    // made for, so „Încasează” offers them ready. The note with the same text stays, as before.
    //   { id, offer: { city, lines: [{ name, zone, sessions, unit, sub }], total, half, pages: [{ page, title, off, pay, parts }],
    //     duration, result }, text, appointmentId? }
    if (action === 'offer_save') {
      const o = body.offer && typeof body.offer === 'object' ? body.offer : null;
      const num = (v) => { const n = Math.round(Number(v) * 100) / 100; return Number.isFinite(n) && n >= 0 && n < 1e6 ? n : 0; };
      const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
      const lines = o && Array.isArray(o.lines) ? o.lines.slice(0, 20).map((l) => ({ name: str(l.name, 80), zone: str(l.zone, 60), sessions: num(l.sessions), unit: num(l.unit), sub: num(l.sub) })).filter((l) => l.name && l.sessions > 0) : [];
      if (!lines.length) return fail(400, 'invalid_offer');
      const pages = Array.isArray(o.pages) ? o.pages.slice(0, 4).map((x) => ({ page: num(x.page), title: str(x.title, 80), off: num(x.off), pay: num(x.pay), parts: Math.min(12, Math.round(num(x.parts))) })).filter((x) => x.pay > 0) : [];
      const offer = { id: uid(), at: nowISO(), by: author, byId: session.employeeId, city: str(o.city, 20), lines, total: num(o.total), half: num(o.half), pages, duration: str(o.duration, 60), result: str(o.result, 300) };
      const apptId = str(body.appointmentId, 60);
      if (apptId) {
        const appts = await readJSON('data/appointments.json', []);
        const a = appts.find((x) => x && x.id === apptId);
        if (!a || (a.clientId !== client.id && normalizePhone(a.clientPhone) !== normalizePhone(client.phone))) return fail(404, 'appointment_not_found');
        // a cosmetician: only on her own booking
        if (session.role === 'cosmetician' && a.cosmeticianId !== session.employeeId) return fail(403, 'forbidden');
        a.offer = offer; offer.appointmentId = a.id;
        await writeJSON('data/appointments.json', appts);
      }
      detail.offers = [offer].concat(detail.offers || []).slice(0, 10);
      const text = str(body.text, 2000);
      if (text) detail.notes.unshift({ id: uid(), text, author, authorId: session.employeeId, at: nowISO() });
      client.lastOffer = { id: offer.id, at: offer.at, total: offer.total, pages: offer.pages, what: lines.map((l) => l.name + (l.zone ? ', ' + l.zone : '')).join(' + ').slice(0, 120) };
      return save();
    }
    if (action === 'note_delete') {
      const n = detail.notes.find((x) => x.id === body.noteId);
      if (!n) return fail(404, 'not_found');
      if (!canRemove(n)) return fail(403, 'forbidden');
      detail.notes = detail.notes.filter((x) => x.id !== n.id);
      return save();
    }
    if (action === 'file_add') {
      const stored = await storeFile(client.id, body.dataUrl);
      if (!stored) return fail(400, 'invalid_file');
      const kind = body.kind === 'document' ? 'document' : body.kind === 'program' ? 'program' : 'fisa';
      const file = Object.assign({ id: uid(), name: String(body.name || 'Fișă').slice(0, 120), kind, at: nowISO(), author, authorId: session.employeeId }, stored);
      // the photo of the paper „Program recomandat și ofertă” she presented (the owner, 20.11: +5 lei, api/_lib/payroll.js
      // planBonus): it goes on her booking of today with this client, the proof the bonus counts
      if (kind === 'program') {
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
        const appts = await readJSON('data/appointments.json', []);
        const a = appts.find((x) => x && x.date === day && x.cosmeticianId === session.employeeId && x.status !== 'anulata' &&
          (x.clientId === client.id || (client.phone && normalizePhone(x.clientPhone) === normalizePhone(client.phone))));
        if (a) {
          if (!a.program) { a.program = { fileId: file.id, at: file.at, byId: session.employeeId }; await writeJSON('data/appointments.json', appts); await require('./_lib/commission').syncPrograms().catch(() => 0); }
          file.appointmentId = a.id;
        }
      }
      detail.files.unshift(file);
      return save();
    }
    if (action === 'file_delete') {
      const f = detail.files.find((x) => x.id === body.fileId);
      if (!f) return fail(404, 'not_found');
      if (!canRemove(f)) return fail(403, 'forbidden');
      detail.files = detail.files.filter((x) => x.id !== f.id);
      await removeBinary(f.path);
      if (f.kind === 'program' && f.appointmentId) {
        const appts = await readJSON('data/appointments.json', []);
        const a = appts.find((x) => x && x.id === f.appointmentId);
        if (a && a.program && a.program.fileId === f.id) {
          // another photo of the same program, still there, keeps it
          const other = detail.files.find((x) => x.kind === 'program' && x.appointmentId === a.id);
          if (other) a.program = { fileId: other.id, at: other.at, byId: other.authorId }; else delete a.program;
          await writeJSON('data/appointments.json', appts);
          await require('./_lib/commission').syncPrograms().catch(() => 0);
        }
      }
      return save();
    }
    if (action === 'session_add') {
      const n = detail.sessions.reduce((m, s) => Math.max(m, s.n || 0), 0) + 1;
      detail.sessions.push({ id: uid(), n, date: /^\d{4}-\d{2}-\d{2}$/.test(body.date || '') ? body.date : todayISO(), treatment: String(body.treatment || '').trim().slice(0, 150), note: '', before: null, after: null, createdAt: nowISO() });
      return save();
    }
    const sess = body.sessionId ? detail.sessions.find((s) => s.id === body.sessionId) : null;
    if (action === 'session_update') {
      if (!sess) return fail(404, 'not_found');
      if (body.treatment !== undefined) sess.treatment = String(body.treatment || '').trim().slice(0, 150);
      if (/^\d{4}-\d{2}-\d{2}$/.test(body.date || '')) sess.date = body.date;
      if (body.note !== undefined) sess.note = String(body.note || '').trim().slice(0, 500);
      return save();
    }
    if (action === 'session_delete') {
      if (!sess) return fail(404, 'not_found');
      if (session.role !== 'admin' && (sess.before || sess.after || (sess.photos || []).length)) return fail(403, 'forbidden');
      const paths = new Set([sess.before, sess.after].concat(sess.photos || []).filter(Boolean).map((p) => p.path));
      await Promise.all([...paths].map((p) => removeBinary(p)));
      detail.sessions = detail.sessions.filter((s) => s.id !== sess.id);
      return save();
    }
    if (action === 'photo_set') {
      if (!sess) return fail(404, 'not_found');
      const slot = body.slot === 'after' ? 'after' : 'before';
      const stored = await storeFile(client.id, body.dataUrl);
      if (!stored || stored.mime === 'application/pdf') return fail(400, 'invalid_file');
      if (sess[slot]) await removeBinary(sess[slot].path);
      sess[slot] = Object.assign({ at: nowISO(), author, authorId: session.employeeId }, stored);
      return save();
    }
    if (action === 'photo_delete') {
      if (!sess) return fail(404, 'not_found');
      const slot = body.slot === 'after' ? 'after' : 'before';
      if (!sess[slot]) return fail(404, 'not_found');
      if (!canRemove(sess[slot])) return fail(403, 'forbidden');
      // a photo still in the session's gallery keeps its file (only the before / after choice goes)
      if (!(sess.photos || []).some((x) => x.path === sess[slot].path)) await removeBinary(sess[slot].path);
      sess[slot] = null;
      return save();
    }
    // Pozele unei ședințe (the owner, 20.11): several photos at once in each half (ÎNAINTE / DUPĂ), and the before / after
    // picture only when someone picks the two photos and presses „Generează” (pair_set), never by itself.
    //   photos_add  { sessionId, slot, dataUrl }   one photo into the gallery of that half
    //   photo_remove { sessionId, photoId }         out of the gallery (and out of the before / after if it was in it)
    //   pair_set    { sessionId, beforeId, afterId } the two photos of the before / after picture
    if (action === 'photos_add') {
      if (!sess) return fail(404, 'not_found');
      const slot = body.slot === 'after' ? 'after' : 'before';
      sess.photos = sess.photos || [];
      if (sess.photos.length >= 40) return fail(400, 'too_many_photos');
      const stored = await storeFile(client.id, body.dataUrl);
      if (!stored || stored.mime === 'application/pdf') return fail(400, 'invalid_file');
      sess.photos.push(Object.assign({ id: uid(), slot, at: nowISO(), author, authorId: session.employeeId }, stored));
      return save();
    }
    if (action === 'photo_remove') {
      if (!sess) return fail(404, 'not_found');
      const ph = (sess.photos || []).find((x) => x.id === body.photoId);
      if (!ph) return fail(404, 'not_found');
      if (!canRemove(ph)) return fail(403, 'forbidden');
      sess.photos = sess.photos.filter((x) => x.id !== ph.id);
      ['before', 'after'].forEach((k) => { if (sess[k] && sess[k].path === ph.path) sess[k] = null; });
      await removeBinary(ph.path);
      return save();
    }
    if (action === 'pair_set') {
      if (!sess) return fail(404, 'not_found');
      const pick = (id, k) => {
        if (id === 'cur-' + k && sess[k]) return sess[k];
        const x = (sess.photos || []).find((y) => y.id === id);
        return x ? { path: x.path, mime: x.mime, size: x.size, at: x.at, author: x.author, authorId: x.authorId, url: x.url } : null;
      };
      const b = pick(body.beforeId, 'before'), a = pick(body.afterId, 'after');
      if (!b || !a) return fail(400, 'pick_both');
      // a new photo starts unaligned; the same one keeps its frame
      const keep = (cur, x) => (cur && cur.path === x.path ? cur : Object.assign({}, x, { frame: undefined }));
      sess.before = JSON.parse(JSON.stringify(keep(sess.before, b)));
      sess.after = JSON.parse(JSON.stringify(keep(sess.after, a)));
      return save();
    }
    if (action === 'consent') {
      detail.consent = { publish: !!body.publish, at: nowISO(), by: author };
      // no consent any more: whatever was on the site comes down right away
      if (!detail.consent.publish && (detail.published || []).length) {
        for (const pub of detail.published) await removeCase(pub.caseId);
        detail.published = [];
      }
      return save();
    }

    // ---------------------------------------------------------------- alignment (editor "Aliniază")
    // z = zoom (1 = the photo just fills its half), x / y = offset as a fraction of the half.
    if (action === 'frames_set') {
      const list = Array.isArray(body.frames) ? body.frames.slice(0, 4) : [];
      const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n * 1000) / 1000)) : d; };
      for (const f of list) {
        const s = detail.sessions.find((x) => x.id === f.sessionId);
        const slot = f.slot === 'after' ? 'after' : 'before';
        if (!s || !s[slot]) return fail(404, 'not_found');
        s[slot].frame = { z: num(f.z, 0.5, 4, 1), x: num(f.x, -1, 1, 0), y: num(f.y, -1, 1, 0) };
      }
      return save();
    }

    // ---------------------------------------------------------------- publish on the site
    // kind 'pair' = one session; kind 'case' = the whole case (cover: first before → last after,
    // then every session). Re-publishing the same pair / case replaces the old one.
    if (action === 'publish') {
      if (!canPublish(session)) return fail(403, 'forbidden');
      if (!(detail.consent && detail.consent.publish)) return fail(400, 'no_consent');
      const kind = body.kind === 'case' ? 'case' : 'pair';
      const sessionId = kind === 'pair' ? String(body.sessionId || '') : '';
      if (kind === 'pair' && !detail.sessions.some((x) => x.id === sessionId)) return fail(404, 'not_found');
      const title = dedash(String(body.title || '').trim()).slice(0, 80);
      if (!title) return fail(400, 'missing_title');
      const images = (Array.isArray(body.images) ? body.images : []).slice(0, 13);
      const parsed = images.map((im) => parseDataUrl(im && im.dataUrl));
      if (!parsed.length || parsed.some((f) => !f || f.mime === 'application/pdf')) return fail(400, 'invalid_file');
      const caseId = uid();
      const stored = [];
      for (let i = 0; i < parsed.length; i++) {
        const path = 'cases/' + caseId + '/' + i + '.' + MIME_EXT[parsed[i].mime];
        await writeBinary(path, parsed[i].buf, parsed[i].mime);
        stored.push({ path, label: dedash(String(images[i].label || '')).slice(0, 60) });
      }
      const prev = (detail.published || []).find((x) => x.kind === kind && (kind === 'case' || x.sessionId === sessionId));
      if (prev) await removeCase(prev.caseId);
      const entry = {
        id: caseId, contactId: client.id, kind, sessionId, title, category: body.category === 'fata' ? 'fata' : 'corp',
        location: ['Timișoara', 'Arad'].includes(body.location) ? body.location : (client.location || ''),
        sessions: Math.max(1, Math.min(50, Number(body.sessions) || 1)), images: stored, publishedAt: nowISO(), by: author, byId: session.employeeId,
      };
      const cases = await readJSON('data/cases.json', []);
      cases.unshift(entry);
      await writeJSON('data/cases.json', cases);
      detail.published = (detail.published || []).filter((x) => !prev || x.caseId !== prev.caseId)
        .concat({ caseId, kind, sessionId, title, category: entry.category, location: entry.location, at: entry.publishedAt, by: author });
      return save();
    }
    if (action === 'unpublish') {
      if (!canPublish(session)) return fail(403, 'forbidden');
      const pub = (detail.published || []).find((x) => x.caseId === body.caseId);
      if (!pub) return fail(404, 'not_found');
      await removeCase(pub.caseId);
      detail.published = detail.published.filter((x) => x.caseId !== pub.caseId);
      return save();
    }

    fail(400, 'invalid_action');
  } catch (err) {
    console.error('portal-contacts error:', err.message);
    res.status(500).json({ error: 'contacts_failed' });
  }
};
