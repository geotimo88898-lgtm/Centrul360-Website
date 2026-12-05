// POST /api/portal-leads, lead pipeline (portal.html's "Pipeline" tab, UI in
// portal-pipeline.js). One endpoint, action-routed via body.action, same style as
// portal-employees.js / portal-appointments.js:
//
//   list | create | update_details | move_stage | add_note | log_contact |
//   set_followup | link_appointment | delete (admin) | stages_save (admin)
//
// Working tool for reception/cosmeticians: any authenticated role can work leads.
// Admin-only: delete a lead and edit the stages (the two destructive/structural actions).
//
// Stages are editable (data/pipeline-stages.json):
//   { id, name, color, kind }, ordered by array position
//   kind: 'open'   a normal working stage
//         'booked' an open stage the "Programează" flow moves a lead into
//         'won'    exactly one, moving a lead INTO it upserts the shared client directory
//         'lost'   exactly one, side exit, hidden on the board unless asked for
// The seed reuses the ids of the old fixed pipeline, so existing leads (lead.stage) and the
// Facebook webhook keep working without a migration.
//
// Lead shape (data/leads.json):
//   {
//     id, name, phone, email, source, location, interest, value,
//     stage, position,                      // stage id + order inside the column
//     followUpAt, nextAction,               // ISO datetime ('' = none) + free text
//     lastContactAt, contactCount,
//     lostReason, appointmentId, appointmentAt, clientId,
//     activities: [{ id, type, text, outcome, channel, author, at }],
//     stageChangedAt, createdAt, updatedAt, createdBy,
//   }
// Older leads stored `notes: [{id,text,author,createdAt}]` - normalizeLead() folds them into
// `activities` on read, and the folded form is what gets written back.

const crypto = require('crypto');
const { sendVersioned } = require('./_lib/versioned');
const { readJSON, writeJSON, createOnce, readBinary } = require('./_lib/store');
const { cityOf, inCity } = require('./_lib/city');
const { requireRole, requireAdmin } = require('./_lib/auth');
const workflows = require('./_lib/workflows');
const { notifyMany } = require('./_lib/notify');
const { upsertClient } = require('./_lib/clients');
// the CRM steps of Facebook leads back to Meta (Conversions API, Integrări): after the change is saved, never blocking it
const capi = require('./_lib/meta-capi');

const LEADS_KEY = 'data/leads.json';
const STAGES_KEY = 'data/pipeline-stages.json';

const DEFAULT_STAGES = [
  { id: 'lead_nou', name: 'Lead nou', color: '#4f8fd6', kind: 'open' },
  { id: 'contactat', name: 'Contactat', color: '#c9a227', kind: 'open' },
  { id: 'programare_stabilita', name: 'Programare stabilită', color: '#8b6fd0', kind: 'booked' },
  { id: 'venit_la_programare', name: 'Venit la programare', color: '#d97757', kind: 'open' },
  { id: 'client_fidel', name: 'Client fidel', color: '#2f9d62', kind: 'won' },
  { id: 'pierdut', name: 'Pierdut', color: '#8a8580', kind: 'lost' },
];
// Kept for anything still importing the old constants.
const STAGE_ORDER = DEFAULT_STAGES.filter((s) => s.kind !== 'lost').map((s) => s.id);
const ALL_STAGES = DEFAULT_STAGES.map((s) => s.id);

const VALID_KINDS = ['open', 'booked', 'won', 'lost'];
const VALID_SOURCES = ['facebook', 'instagram', 'site', 'recomandare', 'telefon', 'walk_in', 'altul'];
const SOURCE_LABELS = { facebook: 'Facebook', instagram: 'Instagram', site: 'Site', recomandare: 'Recomandare', telefon: 'Telefon', walk_in: 'Walk-in', altul: 'Altă sursă' };
// Matches the location strings used everywhere else in the portal (see
// api/portal-appointments.js' VALID_LOCATIONS for why this is a literal list).
const VALID_LOCATIONS = ['Timișoara', 'Arad'];
const VALID_CHANNELS = ['call', 'whatsapp', 'sms', 'in_person'];
const VALID_OUTCOMES = ['raspuns', 'nu_raspunde', 'revine', 'interesat', 'programat', 'refuz', 'numar_gresit'];
const MAX_ACTIVITIES = 200;

// A lead in a working stage with no activity for this long is flagged in the UI.
// Computed on every read, no background job, per the "no cron infra" constraint.
const INACTIVE_DAYS_THRESHOLD = 7;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------- helpers
const nowISO = () => new Date().toISOString();
const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const normPhone = (p) => {
  const d = String(p || '').replace(/\D/g, '');
  return d.startsWith('40') ? d.slice(2) : d.replace(/^0+/, '');
};
function isoOrEmpty(v) {
  if (!v) return '';
  const t = new Date(v).getTime();
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

async function loadStages() {
  const stored = await readJSON(STAGES_KEY, null);
  return Array.isArray(stored) && stored.length ? stored : DEFAULT_STAGES.slice();
}
const firstOpenStage = (stages) => stages.find((s) => s.kind === 'open' || s.kind === 'booked') || stages[0];
// where every lead that comes in lands (the owner, 8.11: „leadurile ce intră să intre la Lead nou”): the „Lead nou” column,
// whatever order the columns are in; without one, the first open column
const leadNouStage = (stages) => stages.find((s) => s.id === 'lead_nou') || stages.find((s) => /^lead nou$/i.test(String(s.name || '').trim())) || firstOpenStage(stages);
const stageKind = (stages, id) => (stages.find((s) => s.id === id) || {}).kind || 'open';

async function authorName(session) {
  if (!session) return 'Sistem';
  if (session.employeeId === 'admin') return 'Admin';
  const employees = await readJSON('data/employees.json', []);
  const e = employees.find((x) => x.id === session.employeeId);
  return e ? e.name : String(session.employeeId);
}

function normalizeLead(lead) {
  if (!Array.isArray(lead.activities)) {
    // ids built from the lead's own id, so an old lead reads the same every time (the list's version stays stable)
    lead.activities = (lead.notes || []).map((n, i) => ({
      id: n.id || lead.id + '-n' + i, type: 'note', text: n.text, author: n.author || '', at: n.createdAt || lead.createdAt,
    }));
    lead.activities.unshift({ id: lead.id + '-created', type: 'created', text: '', author: '', at: lead.createdAt });
  }
  delete lead.notes;
  if (lead.position == null) lead.position = -new Date(lead.createdAt || 0).getTime() / 1000; // newest on top
  for (const k of ['email', 'interest', 'nextAction', 'followUpAt', 'lastContactAt', 'lostReason', 'appointmentId', 'appointmentAt', 'clientId']) {
    if (lead[k] == null) lead[k] = '';
  }
  if (lead.value == null) lead.value = 0;
  if (lead.contactCount == null) lead.contactCount = 0;
  if (!lead.stageChangedAt) lead.stageChangedAt = lead.updatedAt || lead.createdAt;
  return lead;
}

function addActivity(lead, entry) {
  const at = nowISO();
  lead.activities.push({ id: crypto.randomUUID(), at, ...entry });
  if (lead.activities.length > MAX_ACTIVITIES) lead.activities.splice(1, lead.activities.length - MAX_ACTIVITIES);
  lead.updatedAt = at;
}

// A booking moves the lead to the booked stage from any stage before it and from the side ones (waiting,
// contraindications, lost, undelivered); one already booked, come or won stays where it is.
function applyBooking(lead, stages, appt, author) {
  const at = String(appt.date || '').slice(0, 10) + (appt.time ? ' ' + String(appt.time).slice(0, 5) : '');
  if (lead.appointmentId && lead.appointmentId === appt.id) {
    // the same appointment again (moved in the Calendar): only the date on the lead changes
    if (lead.appointmentAt !== at) { lead.appointmentAt = at; addActivity(lead, { type: 'booking_change', text: 'Programare mutată: ' + at, author }); return true; }
    return false;
  }
  lead.appointmentId = clip(appt.id, 60);
  lead.appointmentAt = at;
  lead.followUpAt = '';
  lead.nextAction = '';
  addActivity(lead, { type: 'booking', text: at + (appt.treatment ? ' · ' + clip(appt.treatment, 120) : ''), author });
  const booked = stages.find((x) => x.kind === 'booked');
  if (!booked || lead.stage === booked.id) return true;
  const order = (id) => stages.findIndex((x) => x.id === id);
  const won = stages.findIndex((x) => x.kind === 'won');
  const i = order(lead.stage), b = order(booked.id);
  const kind = stageKind(stages, lead.stage);
  const stays = kind === 'won' || (i > b && won > b && i < won);
  if (stays) return true;
  addActivity(lead, { type: 'stage', author, text: (stages.find((x) => x.id === lead.stage) || { name: lead.stage }).name + ' → ' + booked.name });
  lead.stage = booked.id;
  lead.stageChangedAt = nowISO();
  lead.lostReason = '';
  return true;
}

// A booking made anywhere (Calendar, Mesaje, the lead's card): that person's lead (the one named, else the newest
// one with the same phone that isn't a client yet) moves to the booked stage. Returns the lead, or null. Never throws.
async function bookLead(appt, opts) {
  try {
    const o = opts || {};
    const stages = await loadStages();
    const leads = (await readJSON(LEADS_KEY, [])).map(normalizeLead);
    const key = normPhone(appt.clientPhone);
    let lead = o.leadId ? leads.find((l) => l.id === o.leadId) : null;
    if (!lead && key.length >= 6) {
      lead = leads.filter((l) => normPhone(l.phone) === key && stageKind(stages, l.stage) !== 'won')
        .sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)))[0] || null;
    }
    if (!lead) return null;
    if (applyBooking(lead, stages, appt, o.author || 'Calendar')) {
      await writeJSON(LEADS_KEY, leads);
      await capi.soon(() => capi.crmSync({ leadIds: [lead.id] })); // booked: "Programat" for a Facebook lead
    }
    return lead;
  } catch (err) {
    console.error('bookLead error:', err.message);
    return null;
  }
}

// Another booking of the same client still on, today or later (not the one given), or null
async function otherBooking(appt) {
  const appts = await readJSON('data/appointments.json', []);
  const key = normPhone(appt.clientPhone);
  const today = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10); // Bucharest, near enough for a date
  return appts.filter((a) => a && a.id !== appt.id && !a.block && ['programata', 'confirmata', 'reprogramata'].includes(a.status) && String(a.date) >= today &&
    ((appt.clientId && a.clientId === appt.clientId) || (key.length >= 6 && normPhone(a.clientPhone) === key)))
    .sort((a, b) => (String(a.date) + String(a.time || '')).localeCompare(String(b.date) + String(b.time || '')))[0] || null;
}

// An appointment deleted or cancelled: the lead it was linked to no longer shows it (its card would point at nothing),
// its history says what happened; the stage stays as the desk left it. Never throws.
// „Anulat”: the clients whose booking was cancelled or deleted (the owner, 9.11: „într-o coloană nouă Anulat”), made the first
// time right after „Programare stabilită”; then the ones a cancel had sent back to the column before it move there too
const ANULAT = { id: 'anulat', name: 'Anulat', color: '#e5484d', kind: 'open' };
async function ensureAnulat() {
  const stages = await loadStages();
  let st = stages.find((x) => x.id === ANULAT.id) || stages.find((x) => /^anulat/i.test(x.name || ''));
  if (st) return { stages, st };
  const bookedIdx = stages.findIndex((x) => x.kind === 'booked');
  const before = bookedIdx > 0 ? stages.slice(0, bookedIdx).reverse().find((x) => x.kind === 'open') : null;
  st = Object.assign({}, ANULAT);
  stages.splice(bookedIdx < 0 ? stages.length : bookedIdx + 1, 0, st);
  await writeJSON(STAGES_KEY, stages);
  if (before) {
    const leads = (await readJSON(LEADS_KEY, [])).map(normalizeLead);
    let moved = 0;
    leads.forEach((l) => {
      if (l.stage !== before.id || l.appointmentId) return;
      const last = (l.activities || []).filter((a) => a.type === 'stage').slice(-1)[0];
      if (!last || !/ · programare (anulată|ștearsă)|· anulată/i.test(String(last.text || ''))) return;
      addActivity(l, { type: 'stage', author: 'Pipeline', text: before.name + ' → ' + st.name + ' · programarea fusese anulată' });
      l.stage = st.id; l.stageChangedAt = nowISO(); moved++;
    });
    if (moved) await writeJSON(LEADS_KEY, leads);
  }
  return { stages, st };
}
async function unbookLead(appt, why, author) {
  try {
    if (!appt || !appt.id) return null;
    const leads = (await readJSON(LEADS_KEY, [])).map(normalizeLead);
    const hits = leads.filter((l) => l.appointmentId === appt.id);
    if (!hits.length) return null;
    const at = String(appt.date || '').slice(0, 10) + (appt.time ? ' ' + String(appt.time).slice(0, 5) : '');
    // out of "Programare stabilită" too: into „Anulat”, where the desk finds her to book her again (the owner, 9.11;
    // before, back to the working stage before it, „Day 2”)
    const { stages, st: back } = await ensureAnulat();
    // (the owner, 6.11: booked clients sometimes fell back to "Day 2") she may have another booking still on (a
    // reschedule makes the new one, then cancels the old): then she stays booked, her card shows that one
    const live = await otherBooking(appt);
    hits.forEach((l) => {
      l.appointmentId = ''; l.appointmentAt = '';
      addActivity(l, { type: 'booking_change', text: why + ': ' + at, author: author || 'Calendar' });
      if (live) {
        l.appointmentId = live.id; l.appointmentAt = String(live.date || '').slice(0, 10) + (live.time ? ' ' + String(live.time).slice(0, 5) : '');
        return;
      }
      if (back && stageKind(stages, l.stage) === 'booked') {
        addActivity(l, { type: 'stage', author: author || 'Calendar', text: (stages.find((x) => x.id === l.stage) || { name: l.stage }).name + ' → ' + back.name + ' · ' + why.toLowerCase() });
        l.stage = back.id; l.stageChangedAt = nowISO();
      }
    });
    await writeJSON(LEADS_KEY, leads);
    return hits;
  } catch (err) {
    console.error('unbookLead error:', err.message);
    return null;
  }
}

// The side columns (made by themselves): „Anulat” after the booked one, „Mesaj nelivrat” after the first. They are where a
// lead waits, never the next step of the way (the drawer's „Următoarea” skips them, portal-pipeline.js)
const isSide = (s) => !!s && (s.id === ANULAT.id || s.id === UNDELIVERED.id || /^anulat|undeliver|nelivrat/i.test(String(s.name || '')));
// „Venit la programare” (or the stage in its place: the first working column after the booked one that is not a side one)
function cameStage(stages) {
  const b = stages.findIndex((x) => x.kind === 'booked');
  return stages.find((x) => x.id === 'venit_la_programare') || stages.find((x) => x.kind === 'open' && /^venit/i.test(String(x.name || '').trim())) ||
    stages.find((x, i) => i > b && b >= 0 && x.kind === 'open' && !isSide(x)) || null;
}
// „Contactat” (or the first working column after the entry one that is not a side one)
function reachedStage(stages) {
  const nou = leadNouStage(stages), n = stages.indexOf(nou), b = stages.findIndex((x) => x.kind === 'booked');
  return stages.find((x) => x.id === 'contactat') || stages.find((x) => x.kind === 'open' && /^contactat/i.test(String(x.name || '').trim())) ||
    stages.find((x, i) => i > n && (b < 0 || i < b) && x.kind === 'open' && !isSide(x)) || null;
}
const atText = (a) => String((a && a.date) || '').slice(0, 10) + (a && a.time ? ' ' + String(a.time).slice(0, 5) : '');
// the lead of a visit or a payment: the one linked to the booking, else the newest with her phone (a client already won
// included: her history gets the visit and the money too)
function leadFor(leads, stages, o) {
  if (o.leadId) { const l = leads.find((x) => x.id === o.leadId); if (l) return l; }
  if (o.appointmentId) { const l = leads.find((x) => x.appointmentId === o.appointmentId); if (l) return l; }
  const key = normPhone(o.phone);
  if (key.length < 6) return null;
  const mine = leads.filter((l) => normPhone(l.phone) === key).sort((a, b) => String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt)));
  return mine.find((l) => stageKind(stages, l.stage) !== 'won') || mine[0] || null;
}
function moveTo(lead, stages, target, author, why) {
  if (!target || lead.stage === target.id) return false;
  addActivity(lead, { type: 'stage', author, text: (stages.find((x) => x.id === lead.stage) || { name: lead.stage }).name + ' → ' + target.name + (why ? ' · ' + why : '') });
  lead.stage = target.id;
  lead.stageChangedAt = nowISO();
  lead.lostReason = '';
  return true;
}

// She came (the visit is „Finalizată”) or paid (16.11, the audit: „fiecare acțiune duce mai departe”): her lead's history
// says so, and the lead follows: a visit takes her to „Venit la programare”, a payment to the won column („Client fidel”),
// from any column before it (lost and cancelled included: she came). A won lead stays won. The booking shown on her card
// is the next one still on, or none. o: { appt, paid: { amount, treatment, saleId } , author }. Never throws.
async function visitLead(o) {
  try {
    const a = o.appt || {};
    const stages = await loadStages();
    const leads = (await readJSON(LEADS_KEY, [])).map(normalizeLead);
    const lead = leadFor(leads, stages, { leadId: a.leadId, appointmentId: a.id, phone: a.clientPhone || (o.paid && o.paid.phone) });
    if (!lead) return null;
    const author = o.author || 'Calendar';
    const came = !!(a.id && o.came);
    if (came && !(lead.activities || []).some((x) => x.type === 'visit' && x.apptId === a.id)) {
      addActivity(lead, { type: 'visit', apptId: a.id, text: atText(a) + (a.treatment ? ' · ' + clip(a.treatment, 120) : ''), author });
    }
    if (o.paid && Number(o.paid.amount) > 0) {
      addActivity(lead, { type: 'payment', saleId: clip(o.paid.saleId, 60), amount: Math.round(Number(o.paid.amount) * 100) / 100, text: clip(o.paid.treatment || a.treatment, 160), author });
    }
    const kind = stageKind(stages, lead.stage);
    const won = stages.find((x) => x.kind === 'won');
    const order = (id) => stages.findIndex((x) => x.id === id);
    if (o.paid && Number(o.paid.amount) > 0 && won && kind !== 'won') {
      moveTo(lead, stages, won, author, 'a plătit');
      lead.followUpAt = ''; lead.nextAction = '';
      if (a.clientId && !lead.clientId) lead.clientId = a.clientId;
    } else if (came && kind !== 'won') {
      const to = cameStage(stages);
      if (to && (kind === 'lost' || isSide(stages.find((x) => x.id === lead.stage)) || order(lead.stage) < order(to.id))) moveTo(lead, stages, to, author, 'a venit');
    }
    // the visit is over: her card shows the next booking still on, or none
    if (a.id && lead.appointmentId === a.id && (came || o.paid)) {
      const live = await otherBooking(a);
      lead.appointmentId = live ? live.id : '';
      lead.appointmentAt = live ? atText(live) : '';
    }
    await writeJSON(LEADS_KEY, leads);
    return lead;
  } catch (err) {
    console.error('visitLead error:', err.message);
    return null;
  }
}
// money given back to her: a line in her lead's history (the column stays). o: { phone, amount, treatment, author }
async function refundLead(o) {
  try {
    const stages = await loadStages();
    const leads = (await readJSON(LEADS_KEY, [])).map(normalizeLead);
    const lead = leadFor(leads, stages, { phone: o.phone });
    if (!lead) return null;
    addActivity(lead, { type: 'refund', amount: Math.round(Math.abs(Number(o.amount) || 0) * 100) / 100, text: clip(o.treatment, 160), author: o.author || 'Încasări' });
    await writeJSON(LEADS_KEY, leads);
    return lead;
  } catch (err) {
    console.error('refundLead error:', err.message);
    return null;
  }
}

// A WhatsApp message that didn't reach a new lead (no WhatsApp on the number, a wrong number, Meta refused it): the
// lead goes to "Undelivered" (made the first time, right after the first stage), so the desk calls her instead.
// Only leads not yet booked move (a booked client's failed reminder doesn't take her out of her stage). Never throws.
const UNDELIVERED = { id: 'undelivered', name: 'Mesaj nelivrat', color: '#d64545', kind: 'open' };
async function markUndelivered(phone, why) {
  try {
    const key = normPhone(phone);
    if (key.length < 6) return [];
    const stages = await loadStages();
    let st = stages.find((x) => x.id === UNDELIVERED.id) || stages.find((x) => /undeliver|nelivrat/i.test(x.name || ''));
    if (st && st.name === 'Undelivered') { st.name = UNDELIVERED.name; await writeJSON(STAGES_KEY, stages); } // in Romanian, like the rest
    if (!st) {
      st = Object.assign({}, UNDELIVERED);
      const first = stages.findIndex((x) => x.kind === 'open');
      stages.splice(first < 0 ? 0 : first + 1, 0, st);
      await writeJSON(STAGES_KEY, stages);
    }
    const booked = stages.find((x) => x.kind === 'booked');
    const order = (id) => stages.findIndex((x) => x.id === id);
    const leads = (await readJSON(LEADS_KEY, [])).map(normalizeLead);
    // a lead in Lead nou stays there (the owner, 8.11): the note on her and the team's alert say the message didn't reach her
    const nou = leadNouStage(stages);
    const hits = leads.filter((l) => normPhone(l.phone) === key && l.stage !== st.id && l.stage !== nou.id && stageKind(stages, l.stage) === 'open' && (!booked || order(l.stage) < order(booked.id)));
    if (!hits.length) return [];
    hits.forEach((l) => {
      addActivity(l, { type: 'stage', author: 'WhatsApp automat', text: (stages.find((x) => x.id === l.stage) || { name: l.stage }).name + ' → ' + st.name + (why ? ' · ' + clip(why, 120) : '') });
      l.stage = st.id;
      l.stageChangedAt = nowISO();
    });
    await writeJSON(LEADS_KEY, leads);
    return hits;
  } catch (err) {
    console.error('markUndelivered error:', err.message);
    return [];
  }
}

function withComputedFields(lead, stages) {
  const now = Date.now();
  const kind = stageKind(stages, lead.stage);
  const working = kind === 'open' || kind === 'booked';
  const stageAt = new Date(lead.stageChangedAt || lead.updatedAt || lead.createdAt).getTime();
  const lastAt = new Date(lead.updatedAt || lead.createdAt).getTime();
  const daysInStage = Number.isFinite(stageAt) ? Math.floor((now - stageAt) / MS_PER_DAY) : 0;
  const idleDays = Number.isFinite(lastAt) ? Math.floor((now - lastAt) / MS_PER_DAY) : 0;
  let followUpState = '';
  if (working && lead.followUpAt) {
    const f = new Date(lead.followUpAt);
    const todayRO = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
    const fDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(f);
    followUpState = f.getTime() < now ? 'overdue' : fDay <= todayRO ? 'today' : 'upcoming';
  }
  return {
    ...lead,
    kind,
    daysInStage,
    idleDays,
    isInactive: working && idleDays >= INACTIVE_DAYS_THRESHOLD,
    // Only the entry stage counts: a lead someone already moved forward was obviously reached
    // (older leads predate contact logging, so they have no lastContactAt).
    neverContacted: working && !lead.lastContactAt && !lead.contactCount && (lead.stage === firstOpenStage(stages).id || stages.some((x) => x.id === lead.stage && (x.id === UNDELIVERED.id || /undeliver|nelivrat/i.test(x.name || '')))),
    followUpState,
  };
}

function validateFields(body, { partial }) {
  const out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(body, k);
  if (!partial || has('name')) { out.name = clip(body.name, 150); if (!out.name) return { error: 'missing_name' }; }
  if (!partial || has('phone')) { out.phone = clip(body.phone, 30); if (!out.phone) return { error: 'missing_phone' }; }
  if (!partial || has('source')) { if (!VALID_SOURCES.includes(body.source)) return { error: 'invalid_source' }; out.source = body.source; }
  if (!partial || has('location')) { if (!VALID_LOCATIONS.includes(body.location)) return { error: 'invalid_location' }; out.location = body.location; }
  if (has('email')) {
    out.email = clip(body.email, 150);
    if (out.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email)) return { error: 'invalid_email' };
  }
  if (has('interest')) out.interest = clip(body.interest, 120);
  if (has('value')) {
    const v = Number(body.value || 0);
    if (!Number.isFinite(v) || v < 0 || v > 1e7) return { error: 'invalid_value' };
    out.value = Math.round(v);
  }
  return { fields: out };
}

// Shared lead-creation core, used by the 'create' action and the Facebook Lead Ads webhook
// (api/webhook-facebook-leads.js). A phone number already in the pipeline does not create a
// second card: an open lead gets a "came back" activity and jumps to the top, a lost one is
// reopened in the first stage, so re-submitted Facebook forms never split a client's history.
// A form the person filled (Facebook Lead Ads): its name and the answers to its questions.
function cleanForm(f) {
  if (!f || typeof f !== 'object') return null;
  const answers = (Array.isArray(f.answers) ? f.answers : []).slice(0, 20)
    .map((x) => ({ q: clip(x && x.q, 200), a: clip(x && x.a, 500) })).filter((x) => x.q && x.a);
  const num = (v) => (/^\d{5,25}$/.test(String(v || '')) ? String(v) : '');
  const out = { id: clip(f.id, 40), name: clip(f.name, 120), ad: clip(f.ad, 160), campaign: clip(f.campaign, 160), adId: num(f.adId), adsetId: num(f.adsetId), campaignId: num(f.campaignId), at: nowISO(), sentAt: clip(f.sentAt, 40), answers };
  // Facebook's id of the lead: her CRM steps go back to Meta with it (_lib/meta-capi.js)
  if (num(f.leadgenId)) out.leadgenId = num(f.leadgenId);
  return out;
}

// A lead that came by itself (a Facebook form, a form of the site) rings at once for the owner and reception: in
// the bell and on their phones. Leads the team types in don't (they know already). Built in, not an automation.
const SELF = ['facebook-webhook', 'site-form'];
// From the site's forms the title says LEAD SITE (the owner tells them apart from the ads' LEAD NOU at a glance).
// a lead for one of the clinic's machines (the owner, 24.11: Pipeline → Aparate): the owner's only
const isDeviceLead = (l) => /^aparate\b/i.test(String((l && l.interest) || ''));
// by: who brought her in now (a lead typed at the desk who then fills a Facebook form rings too, 3.12)
// who hears of a new lead: the shared admin login, every admin (the owner), reception, and the managers of her clinic;
// a machine's buyer: the admins only (also /api/claude-report?what=push)
async function alertIds(lead) {
  const employees = (await readJSON('data/employees.json', [])).filter((e) => e.active !== false);
  const dev = isDeviceLead(lead);
  return ['admin'].concat(employees.filter((e) => e.role === 'admin' || (!dev && (e.role === 'receptie' || (e.role === 'manager' && require('./_lib/roles').managesCity(e, lead.location))))).map((e) => e.id));
}
async function alertTeam(lead, returning, fromSite, alertWhat, by) {
  if (!SELF.includes(by || lead.createdBy) && !(returning && (lead.source === 'facebook' || lead.source === 'site'))) return;
  const dev = isDeviceLead(lead);
  const ids = await alertIds(lead);
  if (dev) {
    await notifyMany({ readJSON, writeJSON }, ids, { kind: 'lead', tone: 'info', go: 'pipeline/aparate', tag: 'lead-' + lead.id + (returning ? ':again' : ''),
      title: (returning ? 'APARAT 💼 REVENIT' : 'APARAT 💼 CERERE') + ' · ' + String(lead.interest || '').replace(/^aparate · /i, '').slice(0, 40), text: lead.name + ' · ' + (lead.phone || '') });
    await require('./_lib/owner-alert').leadAlert(lead, returning); // his sale: on his WhatsApp too
    return;
  }
  const raw = lead.interest || ((lead.forms || []).slice(-1)[0] || {}).name || ''; // the offer, or the form's name
  // a lead-filter lead: the package and the zone she chose (alertWhat, from _lib/fb-leads.js)
  const what = alertWhat && alertWhat.title ? alertWhat.title : require('./_lib/offers').shortName(await require('./_lib/offers').loadOffers(readJSON), raw); // "Lipo 640"
  const city = ({ 'Timișoara': ' TM', Arad: ' AR' })[lead.location] || '';
  await notifyMany({ readJSON, writeJSON }, ids, {
    // straight to her tab of the Pipeline (Cliente / Carduri de Sărbători, portal-pipeline.js segOf, 23.11)
    kind: 'lead', tone: 'info', go: /card(ul)? de s[aă]rb[aă]tori/i.test(lead.interest || '') ? 'pipeline/carduri' : 'pipeline/cliente', tag: 'lead-' + lead.id + (returning ? ':again' : ''),
    // the city, short, right after the kind (the owner, 19.10; „LEAD TM”, not „LEAD NOU TM”, 21.11): LEAD TM 🔥 - Lipo 640
    // a title of its own (the Card de Sărbători: „CARD 🎄 490 lei · CERERE TM”, told apart from the leads, the owner 21.11)
    title: alertWhat && alertWhat.full ? alertWhat.full + city : (fromSite ? (returning ? 'LEAD SITE REVENIT' + city + ' 🔁' : 'LEAD SITE' + city + ' 🌐') : returning ? 'LEAD REVENIT' + city + ' 🔁' : 'LEAD' + city + ' 🔥') + (what ? ' - ' + what : ''),
    text: lead.name + (alertWhat && alertWhat.text ? ' · ' + alertWhat.text : ''),
  });
  // the owner's second channel (3.12, two leads rang on no phone of his): a WhatsApp to his own number, after the push
  await require('./_lib/owner-alert').leadAlert(lead, returning);
}

// a lead's alert is in the bell already (its tag, lead-<id> or lead-<id>:again, for anyone)
const ALERT_LATE_MS = 6 * 3600e3;
async function alerted(leadId) {
  try { const tag = 'lead-' + leadId; return (await readJSON(require('./_lib/notify').KEY, [])).some((x) => x && (x.tag === tag || String(x.tag || '').startsWith(tag + ':'))); }
  catch (e) { return false; }
}

const organicOf = (o) => ({ itemId: clip(o.itemId, 60), keyword: clip(o.keyword, 40), net: clip(o.net, 4), at: nowISO() });
// organic: { itemId, keyword, net } for a lead made from a reel's word (api/_lib/content-dm.js), kept on the lead as
// lead.organic so Conținut → Rezultate can follow it to the money (api/_lib/content-insights.js)
// welcome: false = no welcome WhatsApp (a Card de Sărbători reservation: reception calls her, api/card-sarbatori.js)
// src (the site's forms and bookings): where she came from, as api/_lib/booking.js sourceOf made it; stored on the lead for
// the reports, never shown. A lead already there keeps the first one (src) and gets the newest as srcLast.
async function createLead({ name, phone, source, location, createdBy, email, interest, value, note, stageId, authorLabel, form, organic, welcome, alertWhat, src }) {
  const site = src && typeof src === 'object' && src.from ? Object.assign({}, src, { savedAt: nowISO() }) : null;
  const filled = cleanForm(form);
  const result = validateFields({ name, phone, source, location, email: email || '', interest: interest || '', value: value || 0 }, { partial: false });
  if (result.error) return { error: result.error };
  const stages = await loadStages();
  let leads = (await readJSON(LEADS_KEY, [])).map(normalizeLead);
  const author = authorLabel || (createdBy === 'facebook-webhook' ? 'Facebook Lead Ads' : '');

  const key = normPhone(result.fields.phone);
  const findOpen = () => (key.length >= 6 ? leads.find((l) => normPhone(l.phone) === key && stageKind(stages, l.stage) !== 'won') : null);
  let existing = findOpen();
  // two requests with the same number at the same moment (5.12: one form, two leads 37 ms apart, two welcomes): the first
  // makes a short mark for the number; the other waits, reads again and finds her (a mark older than a minute is stale)
  if (!existing && key.length >= 6) {
    const mark = 'locks/newlead/' + key + '.txt';
    const mine = await createOnce(mark, nowISO()).catch(() => true);
    if (!mine) {
      const raw = await readBinary(mark).catch(() => null);
      const at = raw ? Date.parse(String(raw)) : 0;
      if (at && Date.now() - at < 60e3) {
        for (let i = 0; i < 4 && !existing; i++) {
          await new Promise((r) => setTimeout(r, 1500));
          leads = (await readJSON(LEADS_KEY, [])).map(normalizeLead);
          existing = findOpen();
        }
      }
      if (!existing) { await require('./_lib/store').removeBinary(mark); await createOnce(mark, nowISO()).catch(() => true); }
    }
  }
  const top = Math.min(0, ...leads.map((l) => l.position || 0)) - 1;
  if (existing) {
    // the same form, the same moment: the webhook and the poll met on one submission
    if (filled && filled.id && filled.sentAt && (existing.forms || []).some((f) => f.id === filled.id && f.sentAt === filled.sentAt)) {
      // taken again after a request cut before the team was told (_lib/fb-leads.js recoverPending, 3.12): it rings now,
      // once (a recent submission only, and only if her alert isn't in the bell yet)
      if (SELF.includes(createdBy) && Date.now() - (Date.parse(filled.sentAt) || 0) < ALERT_LATE_MS && !(await alerted(existing.id))) {
        await alertTeam(existing, (existing.activities || []).some((a) => a.type === 'returned'), createdBy === 'site-form', alertWhat, createdBy);
      }
      // her welcome too, if the cut came before it (3.12: taken again, rang, and never got her message): once per template
      // and lead (workflows.welcome's lock), so a lead read twice still gets one
      if (SELF.includes(createdBy) && welcome !== false && !isDeviceLead(existing) && Date.now() - (Date.parse(filled.sentAt) || 0) < ALERT_LATE_MS) {
        await workflows.welcome(existing, { source: createdBy === 'site-form' ? 'site' : 'facebook' });
      }
      return { lead: withComputedFields(existing, stages), duplicate: true, same: true };
    }
    const reopened = stageKind(stages, existing.stage) === 'lost';
    // she wrote again by herself (a form): back in Lead nou, unless she already has a booking (booked or further on)
    const booked = stages.find((x) => x.kind === 'booked');
    const idx = (id) => stages.findIndex((x) => x.id === id);
    const nou = leadNouStage(stages);
    let back = reopened || (SELF.includes(createdBy) && stageKind(stages, existing.stage) === 'open' && existing.stage !== nou.id && (!booked || idx(existing.stage) < idx(booked.id)));
    // still in "Programare stabilită" but that booking is behind her (done, cancelled, its day gone): a new form is a
    // new start, so back in Lead nou too (the owner, 8.11: the leads that come in go to Lead nou)
    if (!back && SELF.includes(createdBy) && booked && existing.stage === booked.id) {
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
      const appts = await readJSON('data/appointments.json', []);
      const ahead = appts.some((a) => (a.id === existing.appointmentId || a.leadId === existing.id || (key.length >= 6 && normPhone(a.clientPhone) === key)) &&
        !['anulata', 'finalizata', 'concediu'].includes(a.status) && String(a.date || '') >= today);
      back = !ahead;
    }
    let moved = '';
    if (back) {
      moved = (stages.find((x) => x.id === existing.stage) || { name: existing.stage }).name;
      existing.stage = nou.id;
      existing.stageChangedAt = nowISO();
      existing.lostReason = '';
    }
    // the offer she signed up for now is the one shown (the owner, 22.11: „să-mi apară oferta nouă”); the ones before stay
    // in her history (interestHistory, newest last) and in the activity line below
    if (result.fields.interest && result.fields.interest !== existing.interest) {
      if (existing.interest) existing.interestHistory = (existing.interestHistory || []).concat({ interest: existing.interest, value: existing.value || 0, until: nowISO() }).slice(-10);
      existing.interest = result.fields.interest;
      if (result.fields.value) existing.value = result.fields.value;
      existing.interestAt = nowISO();
    }
    if (result.fields.email && !existing.email) existing.email = result.fields.email;
    if (filled) existing.forms = (existing.forms || []).concat(filled).slice(-5);
    if (organic && organic.itemId && !existing.organic) existing.organic = organicOf(organic);
    if (site) { if (existing.src) existing.srcLast = site; else existing.src = site; }
    existing.position = top;
    addActivity(existing, {
      type: 'returned', author,
      text: (reopened ? 'Leadul pierdut s-a întors' : 'A trimis din nou datele') + ' (' + (SOURCE_LABELS[source] || source) + ')' + (moved && !reopened ? ' · ' + moved + ' → ' + nou.name : '') +
        (result.fields.interest ? ' · ' + result.fields.interest + ((existing.interestHistory || []).length && existing.interestAt && Date.now() - Date.parse(existing.interestAt) < 5e3 ? ' (înainte: ' + existing.interestHistory[existing.interestHistory.length - 1].interest + ')' : '') : '') + (note ? ' - ' + clip(note, 500) : ''),
    });
    await writeJSON(LEADS_KEY, leads);
    // someone already in the Pipeline filled the form again: worth an alert, not a second welcome. The alert first: the
    // automations and the messages after it can take long, and a request cut there must not cost the alert (3.12)
    if (SELF.includes(createdBy)) await alertTeam(existing, true, createdBy === 'site-form', alertWhat, createdBy);
    if (!isDeviceLead(existing)) await workflows.emit('lead_created', { lead: existing, returning: true });
    // a form filled again is a request again (George, 3.12: every lead gets its new-lead message): the welcome of the offer
    // she chose now; one she already had for that offer does not go twice (the lock per lead and template)
    if (SELF.includes(createdBy) && welcome !== false && !isDeviceLead(existing)) await workflows.welcome(existing, { source: createdBy === 'site-form' ? 'site' : 'facebook' });
    if (filled && filled.leadgenId && !isDeviceLead(existing)) await capi.soon(() => capi.crmSync({ leadIds: [existing.id] })); // a new Facebook lead id: its "Lead_nou"
    return { lead: withComputedFields(existing, stages), duplicate: true, reopened };
  }

  const now = nowISO();
  const stage = stageId && stages.some((s) => s.id === stageId && s.kind !== 'won' && s.kind !== 'lost') ? stageId : leadNouStage(stages).id;
  const lead = normalizeLead({
    id: crypto.randomUUID(),
    email: '', interest: '', value: 0,
    ...result.fields,
    stage,
    position: top,
    activities: [{ id: crypto.randomUUID(), type: 'created', text: source, author, at: now }],
    createdAt: now,
    updatedAt: now,
    stageChangedAt: now,
    createdBy,
    forms: filled ? [filled] : [],
  });
  if (organic && organic.itemId) lead.organic = organicOf(organic);
  if (site) lead.src = site;
  if (note) lead.activities.push({ id: crypto.randomUUID(), type: 'note', text: clip(note, 1000), author, at: now });
  leads.push(lead);
  await writeJSON(LEADS_KEY, leads);
  // the team's alert right after the save, before the slower steps (3.12: a lead saved, the request cut during the
  // automations and the welcome WhatsApp, and nobody heard of her)
  await alertTeam(lead, false, createdBy === 'site-form', alertWhat);
  if (!isDeviceLead(lead)) await workflows.emit('lead_created', { lead }); // the flows on a new lead, if any (none for a machine's buyer)
  if (SELF.includes(createdBy) && welcome !== false) await workflows.welcome(lead); // the welcome WhatsApp of its offer, to a lead that came by herself (one typed at the desk is on the phone already)
  if (filled && filled.leadgenId && !isDeviceLead(lead)) await capi.soon(() => capi.crmSync({ leadIds: [lead.id] })); // "Lead_nou" for Meta
  return { lead: withComputedFields(lead, stages) };
}

function validateStages(input) {
  if (!Array.isArray(input) || !input.length || input.length > 15) return { error: 'invalid_stages' };
  const seen = new Set();
  const stages = [];
  for (const s of input) {
    const name = clip(s && s.name, 40);
    const color = /^#[0-9a-f]{6}$/i.test(s && s.color) ? s.color.toLowerCase() : '#8a8580';
    const kind = VALID_KINDS.includes(s && s.kind) ? s.kind : 'open';
    if (!name) return { error: 'missing_stage_name' };
    let id = /^[a-z0-9_]{2,40}$/.test(s.id || '') ? s.id : 'st_' + crypto.randomBytes(4).toString('hex');
    if (seen.has(id)) return { error: 'duplicate_stage' };
    seen.add(id);
    stages.push({ id, name, color, kind });
  }
  const count = (k) => stages.filter((s) => s.kind === k).length;
  if (count('won') !== 1) return { error: 'need_one_won_stage' };
  if (count('lost') !== 1) return { error: 'need_one_lost_stage' };
  if (count('open') + count('booked') < 1) return { error: 'need_open_stage' };
  return { stages };
}

// ---------------------------------------------------------------- handler
module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  // The pipeline is reception's (and the owner's), cosmeticians don't work leads.
  // Reception works every lead; a cosmetician sees and works only her city's leads (booking stays with reception).
  const session = await requireRole(req, res, ['admin', 'receptie', 'manager', 'cosmetician']);
  if (!session) return;
  const body = req.body || {};
  const { action } = body;
  const fail = (code, error) => res.status(code).json({ error });

  try {
    if (action === 'create') {
      const result = await createLead({
        name: body.name, phone: body.phone, source: body.source, location: body.location,
        email: body.email, interest: body.interest, value: body.value, note: body.note, stageId: body.stageId,
        createdBy: session.employeeId, authorLabel: await authorName(session),
      });
      if (result.error) return fail(400, result.error);
      res.status(200).json({ ok: true, lead: result.lead, duplicate: !!result.duplicate, reopened: !!result.reopened });
      return;
    }

    if (action === 'stages_save') {
      if (!(await requireAdmin(req, res))) return;
      const result = validateStages(body.stages);
      if (result.error) return fail(400, result.error);
      const stages = result.stages;
      const ids = new Set(stages.map((s) => s.id));
      // Leads in a removed stage move to the stage the admin picked (or the first working one).
      const reassign = body.reassign || {};
      const fallback = firstOpenStage(stages).id;
      const leads = (await readJSON(LEADS_KEY, [])).map(normalizeLead);
      let moved = 0;
      for (const l of leads) {
        if (ids.has(l.stage)) continue;
        l.stage = ids.has(reassign[l.stage]) ? reassign[l.stage] : fallback;
        l.stageChangedAt = nowISO();
        moved++;
      }
      await writeJSON(STAGES_KEY, stages);
      if (moved) await writeJSON(LEADS_KEY, leads);
      res.status(200).json({ ok: true, stages, moved });
      return;
    }

    // the „Anulat” column, made once (and the cancelled ones moved into it) before the board is read
    if (action === 'list') await ensureAnulat().catch((e) => console.error('anulat stage:', e.message));
    const stages = await loadStages();
    const leads = (await readJSON(LEADS_KEY, [])).map(normalizeLead);

    if (action === 'list') {
      const city = await cityOf(session, readJSON);
      const sorted = leads.filter((l) => inCity(city, l.location) && (session.role === 'admin' || !isDeviceLead(l))).slice().sort((a, b) => (a.position || 0) - (b.position || 0)).map((l) => withComputedFields(l, stages));
      sendVersioned(res, {
        ok: true, stages, leads: sorted,
        meta: { sources: VALID_SOURCES, locations: VALID_LOCATIONS, outcomes: VALID_OUTCOMES, channels: VALID_CHANNELS, inactiveDays: INACTIVE_DAYS_THRESHOLD },
      }, body.v);
      return;
    }

    const lead = body.leadId ? leads.find((l) => l.id === body.leadId) : null;
    if (!body.leadId) return fail(400, 'missing_lead_id');
    if (!lead) return fail(404, 'lead_not_found');
    if (!inCity(await cityOf(session, readJSON), lead.location)) return fail(403, 'forbidden');
    if (isDeviceLead(lead) && session.role !== 'admin') return fail(403, 'forbidden');
    const author = await authorName(session);
    const save = async (extra) => {
      await writeJSON(LEADS_KEY, leads);
      res.status(200).json({ ok: true, lead: withComputedFields(lead, stages), ...(extra || {}) });
    };

    if (action === 'update_details') {
      const result = validateFields(body, { partial: true });
      if (result.error) return fail(400, result.error);
      const changed = Object.keys(result.fields).filter((k) => String(lead[k] ?? '') !== String(result.fields[k]));
      if (!changed.length) { res.status(200).json({ ok: true, lead: withComputedFields(lead, stages) }); return; }
      Object.assign(lead, result.fields);
      addActivity(lead, { type: 'edit', text: changed.join(', '), author });
      return save();
    }

    // the lead's grade (the owner, 20.11): A = knows what she wants and is open to a program, B = interested, C = only the
    // offer. Giovanna sets it in one tap after the call; the lead filter's form will set it by itself from the answers.
    if (action === 'set_grade') {
      const g = ['A', 'B', 'C'].includes(body.grade) ? body.grade : '';
      if ((lead.grade || '') === g) { res.status(200).json({ ok: true, lead: withComputedFields(lead, stages) }); return; }
      lead.grade = g; lead.gradeAt = nowISO(); lead.gradeBy = author;
      addActivity(lead, { type: 'edit', text: g ? 'nota ' + g : 'fără notă', author });
      return save();
    }

    // Aparate (the owner, 24.11): a machine buyer's column (Lead nou, Nu răspunde, Neinteresat, Interesat, Closed), the owner's
    if (action === 'device_stage') {
      if (session.role !== 'admin' || !isDeviceLead(lead)) return fail(403, 'forbidden');
      const DEV = { nou: 'Lead nou', nu_raspunde: 'Nu răspunde', neinteresat: 'Neinteresat', interesat: 'Interesat', closed: 'Closed' };
      const v = String(body.devStage || '');
      if (!DEV[v]) return fail(400, 'invalid_stage');
      lead.devStage = v;
      addActivity(lead, { type: 'note', text: 'Aparate: ' + DEV[v], author });
      await save();
      return;
    }
    if (action === 'move_stage') {
      const target = stages.find((s) => s.id === body.stage);
      if (!target) return fail(400, 'invalid_stage');
      const from = lead.stage;
      if (Number.isFinite(Number(body.position))) lead.position = Number(body.position);
      if (from === target.id) { lead.updatedAt = nowISO(); return save(); }
      lead.stage = target.id;
      lead.stageChangedAt = nowISO();
      if (target.kind === 'lost') lead.lostReason = clip(body.lostReason, 120);
      else lead.lostReason = '';
      if (target.kind === 'won' || target.kind === 'lost') { lead.followUpAt = ''; lead.nextAction = ''; }
      addActivity(lead, {
        type: 'stage', author,
        text: (stages.find((s) => s.id === from) || { name: from }).name + ' → ' + target.name + (lead.lostReason ? ' · ' + lead.lostReason : ''),
      });
      // Winning is the one place this endpoint writes the shared client directory, same
      // upsertClient() every money/booking flow uses, keyed by phone, so a lead and an
      // existing client with the same number collapse onto one record.
      if (target.kind === 'won') {
        const client = await upsertClient({ name: lead.name, phone: lead.phone, location: lead.location }, { readJSON, writeJSON });
        lead.clientId = client.id;
      }
      await writeJSON(LEADS_KEY, leads);
      await workflows.emit('stage_changed', { lead, stage: target.id }); // may itself move the lead again
      const fresh = (await readJSON(LEADS_KEY, [])).map(normalizeLead).find((l) => l.id === lead.id) || lead;
      res.status(200).json({ ok: true, lead: withComputedFields(fresh, stages) });
      // the stage she was moved to, even if an automation moved her on at once
      await capi.soon(() => capi.crmSync({ leadIds: [lead.id], hint: { leadId: lead.id, stage: target.id, at: lead.stageChangedAt } }));
      return;
    }

    if (action === 'add_note') {
      const text = clip(body.text, 1000);
      if (!text) return fail(400, 'missing_text');
      addActivity(lead, { type: 'note', text, author });
      return save();
    }

    if (action === 'log_contact') {
      const channel = VALID_CHANNELS.includes(body.channel) ? body.channel : 'call';
      if (!VALID_OUTCOMES.includes(body.outcome)) return fail(400, 'invalid_outcome');
      const followUpAt = isoOrEmpty(body.followUpAt);
      if (followUpAt === null) return fail(400, 'invalid_followup');
      lead.lastContactAt = nowISO();
      lead.contactCount = (lead.contactCount || 0) + 1;
      if (body.followUpAt !== undefined) lead.followUpAt = followUpAt;
      if (body.nextAction !== undefined) lead.nextAction = clip(body.nextAction, 160);
      addActivity(lead, { type: 'contact', channel, outcome: body.outcome, text: clip(body.text, 1000), author });
      // she answered (16.11, the audit): a lead still in the entry columns (Lead nou, Mesaj nelivrat) goes to „Contactat”,
      // as the desk used to drag her; one already further stays where she is
      const reached = ['raspuns', 'interesat', 'revine'].includes(body.outcome) ? reachedStage(stages) : null;
      let movedTo = null;
      if (reached && stageKind(stages, lead.stage) === 'open' && stages.findIndex((x) => x.id === lead.stage) < stages.findIndex((x) => x.id === reached.id)) {
        if (moveTo(lead, stages, reached, author, 'a răspuns')) movedTo = reached;
      }
      if (movedTo) {
        await writeJSON(LEADS_KEY, leads);
        await workflows.emit('stage_changed', { lead, stage: movedTo.id }); // as a move by hand would
        const fresh = (await readJSON(LEADS_KEY, [])).map(normalizeLead).find((l) => l.id === lead.id) || lead;
        res.status(200).json({ ok: true, lead: withComputedFields(fresh, stages), moved: movedTo.name });
      } else await save();
      // she answered: "Contactat" for a Facebook lead
      if (['raspuns', 'interesat', 'revine', 'programat', 'refuz'].includes(body.outcome)) await capi.soon(() => capi.crmSync({ leadIds: [lead.id] }));
      return;
    }

    if (action === 'set_followup') {
      const followUpAt = isoOrEmpty(body.followUpAt);
      if (followUpAt === null) return fail(400, 'invalid_followup');
      lead.followUpAt = followUpAt;
      if (body.nextAction !== undefined) lead.nextAction = clip(body.nextAction, 160);
      addActivity(lead, {
        type: 'followup', author,
        text: followUpAt ? (lead.nextAction ? lead.nextAction + ' · ' : '') + followUpAt : 'Revenirea a fost ștearsă',
      });
      return save();
    }

    // Called by the UI right after it created the appointment through /api/portal-appointments
    // (so the calendar, the WhatsApp-confirmation task and the client directory all run through
    // their normal path). Records it on the lead and moves it into the 'booked' stage.
    if (action === 'link_appointment') {
      // a booking is reception's (Regulament intern, 18.11): a cosmetician never books, so never links one either
      if (session.role === 'cosmetician') return fail(403, 'forbidden');
      // the booking itself already moved it (api/portal-appointments.js): then this changes nothing
      applyBooking(lead, stages, { id: body.appointmentId, date: body.date, time: body.time, treatment: body.treatment }, author);
      await save();
      await capi.soon(() => capi.crmSync({ leadIds: [lead.id] }));
      return;
    }

    if (action === 'delete') {
      if (!(await requireAdmin(req, res))) return;
      leads.splice(leads.indexOf(lead), 1);
      await writeJSON(LEADS_KEY, leads);
      res.status(200).json({ ok: true });
      return;
    }

    fail(400, 'invalid_action');
  } catch (err) {
    console.error('portal-leads error:', err.message);
    res.status(500).json({ error: 'leads_failed' });
  }
};

module.exports.STAGE_ORDER = STAGE_ORDER;
module.exports.isDeviceLead = isDeviceLead;
module.exports.ALL_STAGES = ALL_STAGES;
module.exports.createLead = createLead;
module.exports.loadStages = loadStages;
module.exports.bookLead = bookLead;
module.exports.unbookLead = unbookLead;
module.exports.markUndelivered = markUndelivered;
module.exports.visitLead = visitLead;
module.exports.refundLead = refundLead;
module.exports.alertIds = alertIds;
