// The server's rules, checked on the harness (qa/server.cjs) with its own copy of the data and its own port, so it can run
// beside overflow.cjs. Each check is one rule of the clinic's numbers or of who sees what (16.11). Exits 1 on a failure.
//   node qa/api-checks.cjs            (DATA=... PORT=... to choose; a fresh copy of qa/seed.cjs in a temp folder by default)
const path = require('path'), fs = require('fs'), os = require('os'), cp = require('child_process');
const OWN = !process.env.DATA; // a temp copy made here is removed at the end; a DATA given is kept
const DATA = process.env.DATA || fs.mkdtempSync(path.join(os.tmpdir(), 'c360-checks-'));
const PORT = process.env.PORT || '8797';
process.env.DATA = DATA; process.env.PORT = PORT;
process.env.PORTAL_SECRET = process.env.PORTAL_SECRET || 'dev-secret-only-local';
cp.execFileSync(process.execPath, [path.join(__dirname, 'seed.cjs')], { env: Object.assign({}, process.env, { DATA }), stdio: 'ignore' });
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const rd = (p, d) => { try { return JSON.parse(fs.readFileSync(f(p), 'utf8')); } catch (e) { return d; } };
const wr = (p, d) => fs.writeFileSync(f(p), JSON.stringify(d));
const ro = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(ms));
const TODAY = ro(Date.now()), MONTH = TODAY.slice(0, 7);
const day = (n) => ro(Date.parse(TODAY + 'T12:00:00Z') + n * 864e5);
const at = (d, hm) => new Date(Date.parse(d + 'T' + hm + ':00+02:00')).toISOString();

// ------------------------------------------------------------------ the fixtures (made-up people and numbers)
const emps = rd('data/employees.json', []);
const base = emps[0];
emps.push(Object.assign({}, base, { id: 'e-c4', name: 'Irina Proba', role: 'cosmetician', location: 'Timisoara', username: 'c4', trainedOfficial: false }));
emps.push(Object.assign({}, base, { id: 'e-c5', name: 'Sonia Proba', role: 'cosmetician', location: 'Arad', username: 'c5', active: false, leftAt: day(-3) }));
wr('data/employees.json', emps);
const ts = rd('data/team-schedule.json', { weekly: {}, dates: {} });
ts.weekly['e-c5'] = { location: 'Arad', days: Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((k) => [k, { on: true, from: '09:00', to: '17:00' }])) };
wr('data/team-schedule.json', ts);
const appts = rd('data/appointments.json', []);
// a booking left on Sonia after her last day (two hours), one on her last day
appts.push({ id: 'fx-orphan', date: day(2), time: '10:00', endTime: '12:00', location: 'Arad', cosmeticianId: 'e-c5', clientName: 'Orfană', clientId: 'cl-orf', treatment: 'Lipo 640', status: 'programata', createdAt: at(day(-10), '10:00') });
appts.push({ id: 'fx-reprog', date: day(-2), time: '11:00', endTime: '12:00', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Mutată', clientId: 'cl-rp', clientPhone: '0755777888', treatment: 'Lipo 640', categories: ['corporale'], status: 'reprogramata', createdAt: at(day(-9), '10:00') });
appts.push({ id: 'fx-future', date: day(3), time: '14:00', endTime: '15:00', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Reamintită', clientId: 'cl-fu', clientPhone: '0755123456', treatment: 'Lipo 640', categories: ['corporale'], status: 'programata', createdAt: at(day(-1), '10:00') });
appts.push({ id: 'fx-site', date: day(1), time: '15:00', endTime: '16:00', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'De pe site', clientId: 'cl-st', clientPhone: '0755654321', treatment: 'Lipo 640', status: 'programata', online: true, createdAt: at(day(-1), '10:00') });
wr('data/appointments.json', appts);
// candidates of a job ad: one who writes now (Arad, unread, no answer), one with an old automatic contact
wr('data/candidates.json', [{ id: 'cd1', at: at(day(-1), '09:00'), name: 'Candidată Unu', phone: '0733 333 333', status: 'nou', job: 'Cosmeticiană', location: 'Arad' },
  { id: 'cd2', at: at(day(-5), '09:00'), name: 'Candidată Doi', phone: '0744444444', status: 'sunat', job: 'Recepție', location: 'Arad' }]);
const convos = rd('data/whatsapp-conversations.json', []);
convos.push({ phone: '40733333333', clientName: 'Candidată Unu', location: 'Arad', unreadCount: 1, lastMessageAt: new Date(Date.now() - 50 * 60e3).toISOString(), messages: [{ id: 'mc1', direction: 'in', text: 'Bună ziua, am trimis CV-ul, când pot veni la interviu?', timestamp: new Date(Date.now() - 50 * 60e3).toISOString() }] });
wr('data/whatsapp-conversations.json', convos);
const clients = rd('data/clients.json', []);
clients.push({ id: 'cl-cand2', name: 'Candidată Doi', phone: '0744444444', source: 'whatsapp', location: 'Arad', createdAt: day(-5), lastVisit: day(-5) });
wr('data/clients.json', clients);

// ------------------------------------------------------------------ the harness, in this process (its mocks too)
require('./server.cjs');
const auth = require('../api/_lib/auth.js');
const cookieFor = (id, role) => { let h; auth.setSessionCookie({ setHeader: (k, v) => { h = v; }, req: { headers: { host: 'localhost' } } }, id, role, null); return String(h).split(';')[0]; };
const ROLE = { admin: 'e-adm', manager: 'e-mgr', receptie: 'e-rec' };
async function api(role, route, body, query) {
  const url = 'http://127.0.0.1:' + PORT + '/api/' + route + (query ? '?' + query : '');
  const r = await fetch(url, body ? { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieFor(ROLE[role], role) }, body: JSON.stringify(body) } : { headers: { cookie: cookieFor(ROLE[role], role) } });
  const j = await r.json().catch(() => ({}));
  return Object.assign(j, { _status: r.status });
}
const results = [];
const check = (item, name, ok, info) => { results.push({ item, name, ok: !!ok }); console.log((ok ? 'ok  ' : 'FAIL') + ' ' + item + ' ' + name + (ok || info == null ? '' : ' → ' + JSON.stringify(info).slice(0, 300))); };

(async () => {
  await new Promise((r) => setTimeout(r, 300));
  const C = require('../api/_lib/clinic'), K = require('../api/_lib/kpi'), MP = require('../api/_lib/manager-pay'), T = require('../api/_lib/team-schedule'), TB = require('../api/_lib/timebank');
  const legacyAt = '2026-11-10T08:00:00Z', newAt = new Date(C.CANCEL_FIX + 3600e3).toISOString();

  // 1. no-shows: when it was cancelled
  {
    const a = { status: 'anulata', date: '2026-11-12', time: '10:00', createdAt: legacyAt };
    check(1, 'cancelledAt before the hour: ahead', !C.lateCancel(Object.assign({}, a, { cancelledAt: at('2026-11-12', '09:00') })));
    check(1, 'cancelledAt at the hour: no-show', C.lateCancel(Object.assign({}, a, { cancelledAt: at('2026-11-12', '10:00') })));
    check(1, 'cancelledAt the next day: no-show', C.lateCancel(Object.assign({}, a, { cancelledAt: at('2026-11-13', '09:00') })));
    check(1, 'legacy, changed on its day after the hour: no-show', C.lateCancel(Object.assign({}, a, { updatedAt: at('2026-11-12', '11:00') })));
    check(1, 'legacy, changed a day later: ahead', !C.lateCancel(Object.assign({}, a, { updatedAt: at('2026-11-13', '11:00') })));
    check(1, 'legacy from HighLevel: only its no-show', !C.lateCancel(Object.assign({}, a, { ghlId: 'g1', importedAt: legacyAt, updatedAt: at('2026-11-12', '11:00') })) && C.lateCancel(Object.assign({}, a, { ghlId: 'g1', noShow: true })));
    check(1, 'new record without cancelledAt: ahead', !C.lateCancel(Object.assign({}, a, { createdAt: newAt, updatedAt: at('2026-11-12', '11:00') })));
    const full = (id, status) => Object.assign({}, rd('data/appointments.json', []).find((x) => x.id === id), { action: 'update', status });
    const up = await api('admin', 'portal-appointments', full('fx-future', 'anulata'));
    const row = (rd('data/appointments.json', []).find((x) => x.id === 'fx-future') || {});
    check(1, 'Calendar: cancelling writes cancelledAt', up.ok && row.cancelledAt && Math.abs(Date.parse(row.cancelledAt) - Date.now()) < 60e3, { up, row });
    await api('admin', 'portal-appointments', full('fx-future', 'programata'));
    const back = (rd('data/appointments.json', []).find((x) => x.id === 'fx-future') || {});
    check(1, 'Calendar: put back, cancelledAt gone', back.status === 'programata' && !back.cancelledAt, back);
    const R = require('../api/_lib/reminders'), WF = require('../api/_lib/workflows');
    const cur = rd('data/appointments.json', []).find((x) => x.id === 'fx-future');
    await R.reply({ phone: '40755123456', text: R.NO, appt: cur.id, akey: WF.apptKey(cur), name: 'Reamintită' }).catch((e) => console.log('reply', e.message));
    const rr = rd('data/appointments.json', []).find((x) => x.id === 'fx-future');
    check(1, 'WhatsApp „Nu ajung”: cancelledAt', rr.status === 'anulata' && !!rr.cancelledAt, rr);
    await require('../api/_lib/site-confirm').cancel('fx-site').catch((e) => console.log('site', e.message));
    const sc = rd('data/appointments.json', []).find((x) => x.id === 'fx-site');
    check(1, 'site, unconfirmed: cancelledAt', sc.status === 'anulata' && !!sc.cancelledAt, sc);
    const G = require('../api/portal-ghl');
    const conn = { city: 'Timișoara', ctx: { map: { calendars: {}, users: {} }, cals: new Map([['cal1', { name: 'Timișoara corporale' }]]), empById: new Map() } };
    const g = G.apptOf({ id: 'ge1', calendarId: 'cal1', startTime: '2026-11-12T10:00:00+02:00', appointmentStatus: 'cancelled', dateUpdated: '2026-11-11T09:00:00.000Z' }, conn, { id: 'c1', name: 'X' });
    check(1, 'HighLevel: its cancellation time', g && g.appt.cancelledAt === '2026-11-11T09:00:00.000Z' && !C.lateCancel(g.appt), g && g.appt);
  }

  // 2. consultations with an upsell: of the ones that came
  {
    const A = [{ id: 'k1', date: day(-3), time: '10:00', status: 'finalizata', treatment: 'Consultație gratuită', location: 'Arad', clientId: 'q1' },
      { id: 'k2', date: day(-3), time: '11:00', status: 'confirmata', treatment: 'Consultație gratuită', location: 'Arad', clientId: 'q2' },
      { id: 'k3', date: day(-2), time: '11:00', status: 'programata', treatment: 'Consultație gratuită', location: 'Arad', clientId: 'q3' }];
    const S = [{ source: 'incasare', date: day(-3), clientId: 'q1', amount: 900, upsell: 2000, location: 'Arad' }, { source: 'incasare', date: day(-2), clientId: 'q3', amount: 100, location: 'Arad' }];
    const c = C.consults(A, S, 'Arad', day(-10), TODAY);
    check(2, 'only the consultations that came (finished, or paid that day)', c.total === 2 && c.withPackage === 1 && c.pct === 50, c);
  }

  // 3. the 1.500 rule
  {
    const E = [{ id: 'x1', role: 'cosmetician', location: 'Timisoara' }, { id: 'x2', role: 'cosmetician', location: 'Timișoara' }, { id: 'x3', role: 'cosmetician', location: 'Timișoara', trainedOfficial: false }];
    const S = [{ source: 'incasare', performedBy: 'x1', date: day(-2), amount: 1500.4 }, { source: 'incasare', performedBy: 'x2', date: day(-2), amount: 1500 }, { source: 'incasare', performedBy: 'x3', date: day(-2), amount: 900 }];
    const t = C.cosmeticians(E, S, [], 'Timișoara', day(-5), TODAY);
    const by = Object.fromEntries(t.map((x) => [x.id, x]));
    check(3, 'clinic by clinicOf („Timisoara”)', !!by.x1, t.map((x) => x.id));
    check(3, '1.500,4 a day: over (perDay shows 1.500)', by.x1 && by.x1.ok && by.x1.perDay === 1500, by.x1);
    check(3, 'exactly 1.500: not over, as the pay', by.x2 && !by.x2.ok, by.x2);
    const cond = MP.conditionOf(E, S, [], ['Timișoara'], MONTH, TODAY);
    check(3, 'the same as manager-pay conditionOf', cond.people.find((p) => p.id === 'x1').ok === by.x1.ok && cond.people.find((p) => p.id === 'x2').ok === by.x2.ok, cond.people);
    check(3, 'în formare: marked, out of the condition', by.x3 && by.x3.trainee && by.x3.label === 'în formare' && cond.training.some((x) => x.id === 'x3'), by.x3);
    const st = await api('admin', 'portal-manager', { action: 'stats' });
    const tm = st.cities && st.cities['Timișoara'];
    check(3, 'Manager page: Irina („în formare”) out of the bonus count', tm && tm.team.some((x) => x.id === 'e-c4' && x.trainee) && tm.bonus.counted === tm.team.filter((x) => x.days > 0 && !x.trainee).length, tm && tm.bonus);
  }

  // 4. „reprogramată” left on a passed day: a no-show everywhere
  {
    const A = [{ id: 'r1', date: day(-2), time: '10:00', status: 'reprogramata', treatment: 'Lipo', location: 'Arad', clientId: 'rr1', createdAt: legacyAt }];
    const v = C.visitStats(A, [], 'Arad', TODAY, 30, []);
    check(4, 'visitStats: due and not came', v.due === 1 && v.came === 0 && v.noShow === 1, v);
    const M = K.model({ appointments: A, sales: [], now: Date.now() });
    check(4, 'KPI model: due, not came', M.A[0].due && !M.A[0].came, M.A[0]);
    const s1 = await api('admin', 'portal-followups', { action: 'sheet', employeeId: 'e-c1', month: day(-2).slice(0, 7) });
    const full = (id, status) => Object.assign({}, rd('data/appointments.json', []).find((x) => x.id === id), { action: 'update', status });
    const u2 = await api('admin', 'portal-appointments', full('fx-reprog', 'programata'));
    const s2 = await api('admin', 'portal-followups', { action: 'sheet', employeeId: 'e-c1', month: day(-2).slice(0, 7) });
    check(4, '1:1 sheet: the same no-shows as „programată”', u2.ok && s1.now && s2.now && s1.now.noShows === s2.now.noShows && s1.now.visits === s2.now.visits, [u2, s1.now, s2.now]);
    await api('admin', 'portal-appointments', full('fx-reprog', 'reprogramata'));
  }

  // 5. who left: her hours up to her last day, her bookings after it not the team's
  {
    const B = require('../api/_lib/booking');
    const cfg = await B.settings({ team: true });
    const doc = cfg.team.doc;
    const before = T.whoWorks(doc, day(-5), 'Arad', { ids: cfg.team.ids, until: cfg.team.until }).some((w) => w.employeeId === 'e-c5');
    const after = T.whoWorks(doc, day(-1), 'Arad', { ids: cfg.team.ids, until: cfg.team.until }).some((w) => w.employeeId === 'e-c5');
    check(5, 'schedule: works up to leftAt, not after', before && !after, { before, after });
    const all = rd('data/appointments.json', []);
    const fl = C.fill(cfg, 'Arad', day(2), day(2), C.normalize({ appts: all, emps }).appts, 150);
    check(5, 'fill: her booking after leftAt is „rămasă fără cosmeticiană”, not booked', fl.orphanHours === 2, fl);
    const capPast = C.capMin(cfg, 'Arad', day(-5), all), capAfter = C.capMin(cfg, 'Arad', day(-1), all);
    const without = Object.assign({}, cfg); Object.defineProperty(without, 'team', { value: Object.assign({}, cfg.team, { until: new Map() }), enumerable: false });
    const capGone = C.capMin(without, 'Arad', day(-5), all);
    check(5, 'capacity of a day before leftAt keeps her shift (8 h)', capPast > 0 && capPast - capGone === 480, { capPast, capGone, capAfter });
  }

  // 6. the costs the manager sends: decided once, a new one replaces the accepted one
  {
    const recs = () => { const e = rd('data/expense-tracker.json', { months: {} }); const m = (e.months || {})[MONTH] || {}; return { c: ((m.rec || {}).consumables || []).map((x) => x.lei), o: ((m.rec || {}).other || []).map((x) => x.lei) }; };
    const p1 = await api('manager', 'portal-salariu', { action: 'propose', month: MONTH, consumables: 100, other: 50, note: 'prima' });
    const d1 = await api('admin', 'portal-salariu', { action: 'proposal_decide', month: MONTH, decision: 'accept' });
    const d2 = await api('admin', 'portal-salariu', { action: 'proposal_decide', month: MONTH, decision: 'accept' });
    const r1 = recs();
    check(6, 'accepted once, the second tap adds nothing', p1.ok && d1.ok && d2.ok && d2.already && r1.c.join() === '100' && r1.o.join() === '50', { p1, d1, d2, r1 });
    const [x, y] = await Promise.all([api('admin', 'portal-salariu', { action: 'proposal_decide', month: MONTH, decision: 'accept' }), api('admin', 'portal-salariu', { action: 'proposal_decide', month: MONTH, decision: 'decline' })]);
    check(6, 'a decided one stays decided', x.already && y.already && recs().c.join() === '100', { x, y });
    await api('manager', 'portal-salariu', { action: 'propose', month: MONTH, consumables: 200, note: 'a doua' });
    const r2 = recs();
    check(6, 'sent again: waits, the accepted records stay meanwhile', r2.c.join() === '100' && r2.o.join() === '50', r2);
    await Promise.all([api('admin', 'portal-salariu', { action: 'proposal_decide', month: MONTH, decision: 'accept' }), api('admin', 'portal-salariu', { action: 'proposal_decide', month: MONTH, decision: 'accept' })]);
    const r3 = recs();
    check(6, 'accepted: replaces the earlier one (no double count), double tap at once', r3.c.join() === '200' && r3.o.length === 0, r3);
    const notes = rd('data/notifications.json', []).filter((n) => n.tag === 'mgr-costs-' + MONTH);
    check(10, 'the manager\'s costs open Cheltuieli', notes.length && notes.every((n) => n.go === 'cheltuieli/propunere@' + MONTH && /Le găsești la Cheltuieli\./.test(n.text)), notes[0]);
  }

  // 7. unanswered messages: never the candidates
  {
    const k = await api('admin', 'kpi', null, 'period=7d');
    const fresh = rd('data/whatsapp-conversations.json', []).filter((c) => c.phone !== '40733333333');
    const M = K.model({ conversations: fresh, now: Date.now() });
    const expect = K.messagesOf(M, k.range, []).team.unanswered;
    check(7, 'KPI unanswered without the candidate', k.messages && k.messages.team.unanswered === expect, { got: k.messages && k.messages.team, expect });
    check(7, 'KPI alert agrees', !(k.alerts || []).some((a) => a.kind === 'wa') || (k.alerts || []).find((a) => a.kind === 'wa').name === String(expect), (k.alerts || []).find((a) => a.kind === 'wa'));
  }

  // 8. candidates: no contact made from their chat, hidden from reception, not in her unread count
  {
    await api('receptie', 'portal-whatsapp', { action: 'list' });
    const made = rd('data/clients.json', []).filter((c) => /3333333$/.test(String(c.phone).replace(/\D/g, '')));
    check(8, 'Mesaje list: no contact for a candidate', made.length === 0, made);
    const rc = await api('receptie', 'portal-contacts', { action: 'list', q: 'Candidată', limit: 100 });
    const ac = await api('admin', 'portal-contacts', { action: 'list', q: 'Candidată', limit: 100 });
    check(8, 'Contacte: hidden from reception, seen by George', rc.ok && !rc.contacts.some((c) => c.id === 'cl-cand2') && ac.contacts.some((c) => c.id === 'cl-cand2'), { rc: rc.total, ac: ac.total });
    const rg = await api('receptie', 'portal-contacts', { action: 'get', id: 'cl-cand2' });
    check(8, 'Contacte: her sheet closed to reception', rg._status === 404, rg);
    const pd = await api('receptie', 'portal-data', null, ''), pa = await api('admin', 'portal-data', null, '');
    // reception is one desk for both clinics (16.11, as Mesaje lists them): the owner's count without the candidate's chat
    check(8, 'waUnread (reception, both clinics): not the candidate\'s chat', pd.waUnread === pa.waUnread - 1, { rec: pd.waUnread, admin: pa.waUnread });
  }

  // 9. Activitate: reads are not changes; the new sections have their names
  {
    await api('admin', 'portal-followups', { action: 'counts' });
    await api('admin', 'portal-followups', { action: 'free' });
    await api('admin', 'portal-appointments', { action: 'orphans' });
    await api('admin', 'portal-employees', { action: 'manual_list' });
    await api('admin', 'portal-incasari', { action: 'dues' });
    await api('admin', 'portal-content', { action: 'gallery' });
    const lines = (await api('admin', 'portal-activity', null, 'days=1')).lines || [];
    const bad = lines.filter((l) => ['counts', 'free', 'orphans', 'manual_list', 'dues', 'gallery', 'packages', 'recontact', 'people', 'sheet', 'results'].includes(l.action));
    check(9, 'no line for a read', bad.length === 0, bad.map((l) => l.path + ':' + l.action));
    const sal = lines.filter((l) => l.path === 'portal-salariu');
    check(9, 'Costuri: a named area and verb', sal.length && sal.every((l) => l.area === 'Cheltuieli și bonus' && /costuri/.test(l.verb)), sal.slice(0, 2));
  }

  // 11. the euro rate: 4 decimals; the month's sheet adds up exactly
  {
    check(11, 'rate kept with 4 decimals', MP.eurRateOf('4,97716') === 4.9772 && MP.cleanEntry({ eurRate: 4.9771 }).eurRate === 4.9771);
    await api('admin', 'portal-salariu', { action: 'costs_save', month: MONTH, eurRate: '4.9771', lines: { credits: 1234.56, rentTm: 1000.5, rentAr: 700.25, laser: 999.99, accounting: 500, salaries: 20000.49, claude: 100 }, over: {} });
    const cv = await api('admin', 'portal-salariu', null, 'view=costs&month=' + MONTH);
    const rows = (cv.costs && cv.costs.rows) || [];
    const sum = rows.reduce((a, r) => a + (Number(r.lei) || 0), 0);
    check(11, 'lines in whole lei; collections - costs = profit', rows.length && rows.every((r) => r.lei == null || Number.isInteger(r.lei)) && sum === cv.costs.total && Number.isInteger(cv.collections) && cv.collections - cv.costs.total === cv.profit, { total: cv.costs && cv.costs.total, sum, collections: cv.collections, profit: cv.profit, rate: cv.entry && cv.entry.eurRate });
  }

  // 12. the morning: packages without a booking and who to call again, for the manager
  {
    const F = require('../api/_lib/followups'), R = require('../api/_lib/roles');
    const mgr = emps.find((e) => e.id === 'e-mgr');
    const team = await R.teamOf({ role: 'manager', employeeId: 'e-mgr' }, require('../api/_lib/store').readJSON, rd('data/employees.json', []));
    const clinics = R.managesOf(mgr);
    const cnt = await F.counts(clinics);
    const items = await F.morningItems(clinics, { team });
    const pk = items.find((x) => x.kind === 'pachete'), rc = items.find((x) => x.kind === 'resunat');
    check(12, 'packages without a booking, when there are any', cnt.packagesUnbooked ? pk && pk.count === cnt.packagesUnbooked && pk.go === 'programari/pachete' : !pk, { cnt, pk });
    check(12, 'to call again now, when there are any', cnt.callAgain ? rc && rc.count === cnt.callAgain : !rc, { cnt, rc });
    const own = await F.morningItems(['Timișoara', 'Arad'], {});
    check(12, 'not for the owner (as asked: the manager)', !own.some((x) => x.kind === 'pachete' || x.kind === 'resunat'));
  }

  // 13. the weekly report: „came” as on the KPI page
  {
    const dr = await api('manager', 'portal-manager', { action: 'report_draft', week: day(-7) });
    const n = dr.numbers && dr.numbers['Timișoara'];
    const all = C.normalize({ appts: rd('data/appointments.json', []), sales: rd('data/sales.json', []), emps: rd('data/employees.json', []) });
    const paid = C.paidDays(all.sales);
    const vis = all.appts.filter((a) => C.visit(a) && a.location === 'Timișoara' && a.date >= dr.week && a.date <= dr.to);
    check(13, 'shows = cameBy', n && n.shows === vis.filter((a) => C.cameBy(a, paid)).length, { shows: n && n.shows, expect: vis.filter((a) => C.cameBy(a, paid)).length });
  }

  // 14. WhatsApp's month in Bucharest
  {
    const W = require('../api/_lib/wa-cost');
    const b = W.monthBounds('2026-11'), c = W.monthBounds('2026-04');
    check(14, 'November from 31.10 22:00 UTC to 30.11 22:00 UTC; April from 31.03 21:00 UTC', b.start === Date.parse('2026-10-31T22:00:00Z') / 1000 && b.end === Date.parse('2026-11-30T22:00:00Z') / 1000 && c.start === Date.parse('2026-03-31T21:00:00Z') / 1000);
  }

  // 15. who did what: names, natural roles
  {
    const sv = await api('manager', 'portal-legal', { action: 'save', scope: 'salon:Timișoara', item: 'onrc', patch: { notes: 'verificat' } });
    const it = sv.data && sv.data.scopes['salon:Timișoara'].items.onrc;
    const mgr = rd('data/employees.json', []).find((e) => e.id === 'e-mgr');
    check(15, 'Acte: the person\'s own name', it && it.updatedBy === mgr.name, it);
    const info = await require('../api/portal-leave').employeeInfo('e-mgr');
    check(15, 'Concediu: „Manager”', info.role === 'Manager', info);
  }

  // 16-17. texts the team reads: no stiff titles
  {
    const nuki = fs.readFileSync(path.join(__dirname, '../api/portal-nuki.js'), 'utf8') + fs.readFileSync(path.join(__dirname, '../api/_lib/nuki-edit.js'), 'utf8');
    check(16, 'Nuki: no „proprietar…” as a person', !/asistentul personal al proprietarului|pentru proprietar|fața proprietarului|Propune proprietarului|\(proprietarul, 14\.11\)/.test(nuki) && !/decide George|spui că decide/.test(nuki));
    const ax = JSON.stringify(require('../api/_lib/academy-extra.js'));
    check(17, 'Traininguri: no „managerul”', !/[Mm]anagerul/.test(ax));
    { const AL = require('../api/_lib/expenses').alertLink;
      check(10, 'Plăți alerts open Cheltuieli (the row, or the filter of its month)', /go: alertLink\(due, 'open'\), tag: 'plati-azi-'/.test(fs.readFileSync(path.join(__dirname, '../api/_lib/expenses.js'), 'utf8')) &&
        AL([{ key: 'claude', month: '2026-11' }], 'open') === 'cheltuieli/claude@2026-11' && AL([{ key: 'a', month: '2026-10' }, { key: 'b', month: '2026-11' }], 'late') === 'cheltuieli/late' && AL([{ key: 'a', month: '2026-11' }, { key: 'b', month: '2026-11' }], 'open') === 'cheltuieli/open@2026-11'); }
  }

  // 18. Meta's errors: never raw on a page
  {
    const ME = require('../api/_lib/meta-error');
    const raw = 'Error validating access token: Session has expired. https://graph.facebook.com/v21.0/act_4502494523405059/insights?access_token=EAAB1234567890abcdefghijklmnop';
    const u = ME.ui(raw), c = ME.clean(raw);
    check(18, 'ui: short Romanian, no link, no token', /Conexiunea cu Meta/.test(u) && !/http|access_token|EAA|graph/i.test(u), u);
    check(18, 'log: no token, no ids', !/EAAB|4502494523405059/.test(c) && !/https?:/.test(c), c);
    const k = await api('admin', 'kpi', null, 'period=7d');
    check(18, 'KPI „Reclamele”: adsError clean', !/http|offline|graph|token/i.test(k.adsError || '') && (k.adsState !== 'error' || !!k.adsError), { state: k.adsState, err: k.adsError });
    const am = await api('admin', 'ads-manager', null, 'period=7d');
    check(18, 'Reclame: message clean', !/http|offline|graph|access_token/i.test(String(am.message || '') + String(am.staleWhy || '')), { reason: am.reason, message: am.message });
    // the website ads' numbers (the owner, 3.12): link clicks, Meta's CTR link and CPC (in lei), the site's steps and the
    // purchases' value and ROAS; a row without them has no rate (null, never a 0 read as real)
    const MA = require('../api/_lib/meta-ads'), cad = { adAccountId: 'act_x', fx: 3.3 };
    const rw = MA.rowResults(cad, { spend: '10', impressions: '1000', inline_link_clicks: '25', inline_link_click_ctr: '2.5', cost_per_inline_link_click: '0.4', purchase_roas: [{ action_type: 'omni_purchase', value: '6' }],
      actions: [{ action_type: 'landing_page_view', value: '20' }, { action_type: 'omni_add_to_cart', value: '4' }, { action_type: 'omni_initiated_checkout', value: '3' }, { action_type: 'omni_purchase', value: '2' }, { action_type: 'offsite_conversion.fb_pixel_purchase', value: '2' }],
      action_values: [{ action_type: 'omni_purchase', value: '60' }] });
    const r0 = MA.rowResults(cad, { spend: '10', impressions: '1000' });
    check(18, 'Reclame: a website row: link clicks, CTR link, CPC in lei, visits, cart, checkout, purchases, value in lei, ROAS', rw.spend === 33 && rw.linkClicks === 25 && rw.linkCtrMeta === 2.5 && rw.cpcMeta === 1.32 && rw.visits === 20 &&
      rw.carts === 4 && rw.checkouts === 3 && rw.purchases === 2 && rw.purchaseValue === 198 && rw.roasMeta === 6 && r0.linkCtrMeta === null && r0.cpcMeta === null && r0.roasMeta === null && /inline_link_click_ctr/.test(MA.RATES) && /purchase_roas/.test(MA.RATES), { rw, r0 });
  }

  // 19. the seed: real stage, 07… numbers, today's leads already in
  {
    const L = rd('data/leads.json', []).filter((l) => /^Lead azi/.test(l.name || ''));
    check(19, 'today\'s leads: lead_nou, 07…, in the past', L.length && L.every((l) => l.stage === 'lead_nou' && /^07\d{8}$/.test(l.phone) && Date.parse(l.createdAt) <= Date.now()), L.map((l) => [l.stage, l.phone, l.createdAt]));
  }

  // 20. Plăți (the owner, 16.11): paid in parts, a month's sum, his own rows, who left has no salary row, owner only
  {
    const EX = require('../api/_lib/expenses');
    const store = require('../api/_lib/store');
    const NEXT = EX.nextMonth(MONTH);
    const get = (m) => api('admin', 'portal-plati', null, 'month=' + (m || MONTH));
    const post = (b) => api('admin', 'portal-plati', Object.assign({ month: MONTH }, b));
    const rowOf = (d, k) => (d.rows || []).find((r) => r.key === k);
    const sums = (d) => { const s = d.summary, rows = d.rows; const paid = rows.reduce((a, r) => a + r.paidLei, 0), rest = rows.filter((r) => !r.done).reduce((a, r) => a + (r.rest || 0), 0); return { ok: Math.abs(s.paid - paid) < 0.01 && Math.abs(s.toPay - rest) < 0.01 && Math.abs(s.planned - (s.paid + s.toPay)) < 0.01, s, paid, rest }; };
    // who sees it: George only
    const gm = await api('manager', 'portal-plati', null, 'month=' + MONTH), gr = await api('receptie', 'portal-plati', null, 'month=' + MONTH);
    const pm = await api('manager', 'portal-plati', { action: 'own_add', month: MONTH, label: 'x', lei: 1 }), pp = await api('manager', 'portal-plati', { action: 'pay', month: MONTH, key: 'claude' });
    const pr = await api('receptie', 'portal-plati', { action: 'amount', month: MONTH, key: 'claude', lei: 5 }), pc = await api('manager', 'portal-plati', { action: 'own_copy', month: NEXT });
    check(20, 'manager and reception: 403 on every read and action', [gm, gr, pm, pp, pr, pc].every((x) => x._status === 403), [gm, gr, pm, pp, pr, pc].map((x) => x._status));
    // who left: no salary row from the month she left (her pay of the month before included); she would have one
    const d0 = await get();
    const ctx = await MP.loadCtx(store.readJSON);
    ctx.employees = ctx.employees.map((e) => (e.id === 'e-c5' ? Object.assign({}, e, { active: true, leftAt: '' }) : e));
    const would = EX.tracker(ctx, MONTH).rows.some((r) => r.key === 'sal:e-c5');
    check(20, 'who left (A plecat): no salary row this month', d0._status === 200 && would && !rowOf(d0, 'sal:e-c5') && d0.rows.some((r) => r.group === 'sal'), { would, keys: (d0.rows || []).map((r) => r.key) });
    const ctx2 = await MP.loadCtx(store.readJSON);
    ctx2.employees = ctx2.employees.map((e) => (e.id === 'e-c5' ? Object.assign({}, e, { leftAt: EX.nextMonth(MONTH) + '-03' }) : e));
    check(20, 'who left next month: still this month, not from that month on', EX.tracker(ctx2, MONTH).rows.some((r) => r.key === 'sal:e-c5') && !EX.tracker(ctx2, NEXT).rows.some((r) => r.key === 'sal:e-c5'));
    const where0 = d0.where && d0.where.total;
    // his own row, paid in parts
    const a = await post({ action: 'own_add', label: 'Utilități proba', lei: 1000, day: 20, note: 'factura' });
    const k = a.key;
    const p1 = await post({ action: 'pay', key: k, lei: 300 }), p2 = await post({ action: 'pay', key: k, lei: '200', date: day(-1), note: 'a doua' });
    let d = await get(), r = rowOf(d, k);
    check(20, 'own row: 300 + 200 of 1000 is partial, 500 left', a.ok && p1.ok && p2.ok && r && r.partial && !r.done && r.paidLei === 500 && r.rest === 500 && r.parts.length === 2 && r.parts[0].date === day(-1), r);
    check(20, 'totals: paid + left = planned (parts count as paid)', sums(d).ok, sums(d));
    const [t1, t2] = await Promise.all([post({ action: 'pay', key: k }), post({ action: 'pay', key: k })]);
    d = await get(); r = rowOf(d, k);
    check(20, 'the tick pays what is left once (double tap)', t1.ok && t2.ok && r.done && r.paidLei === 1000 && r.rest === 0 && r.parts.length === 3 && r.state === 'paid', { t1, t2, r });
    const del = await post({ action: 'part_del', key: k, id: r.parts[0].id });
    d = await get(); r = rowOf(d, k);
    check(20, 'a part removed: partial again', del.ok && r.partial && r.rest === 200 && r.paidLei === 800, r);
    const bad = await post({ action: 'pay', key: k, lei: -5 }), bad2 = await post({ action: 'own_add', label: '', lei: 5 }), bad3 = await post({ action: 'own_add', label: 'x', day: 40 });
    check(20, 'bad sums and days refused', bad._status === 400 && bad2._status === 400 && bad3._status === 400, [bad, bad2, bad3].map((x) => x.error));
    // this month's sum of a row
    const target = d.rows.find((x) => x.group === 'sal' && x.lei > 0);
    const am = await post({ action: 'amount', key: target.key, lei: target.lei + 111 });
    d = await get(); r = rowOf(d, target.key);
    check(20, 'a sum for this month only: new sum, the usual one kept', am.ok && r.lei === Math.round((target.lei + 111) * 100) / 100 && r.orig === target.lei && r.changed, r);
    await post({ action: 'pay', key: target.key, lei: 100 });
    d = await get(); r = rowOf(d, target.key);
    check(20, 'a part on the changed sum: left = new sum - part', r.rest === Math.round((target.lei + 11) * 100) / 100, r);
    await post({ action: 'amount', key: target.key, lei: '' });
    d = await get(); r = rowOf(d, target.key);
    check(20, 'the usual sum again', r.lei === target.lei && !r.changed, r);
    // monthly rows
    const mr = await post({ action: 'own_add', label: 'Chirie extra proba', lei: 500, day: 3, repeat: true });
    const dn = await get(NEXT);
    check(20, 'monthly row: this month and the next', rowOf(await get(), mr.key) && rowOf(dn, mr.key) && rowOf(dn, mr.key).own.repeat, dn.rows && dn.rows.map((x) => x.key));
    const sk = await api('admin', 'portal-plati', { action: 'own_del', month: NEXT, key: mr.key, scope: 'month' });
    check(20, 'monthly row left out of one month only', sk.ok && !rowOf(await get(NEXT), mr.key) && rowOf(await get(), mr.key));
    const one = await post({ action: 'own_add', label: 'Furnizor proba', lei: 250 });
    const nd = rowOf(await get(), one.key);
    check(20, 'a row without a day: fără dată', nd && nd.due === null && (nd.state === 'nodate' || nd.state === 'late'), nd);
    const cp = await api('admin', 'portal-plati', { action: 'own_copy', month: NEXT }), cp2 = await api('admin', 'portal-plati', { action: 'own_copy', month: NEXT });
    const dn2 = await get(NEXT);
    check(20, 'Copiază din luna trecută: once, by name', cp.ok && cp.copied === 2 && cp2.copied === 0 && dn2.rows.filter((x) => x.label === 'Furnizor proba').length === 1 && dn2.copyable === 0, { cp, cp2, copyable: dn2.copyable });
    const ed = await post({ action: 'own_edit', key: mr.key, label: 'Chirie extra proba', lei: 500, day: 3, repeat: false });
    check(20, 'monthly turned off: stays this month, gone after', ed.ok && rowOf(await get(), mr.key) && !rowOf(await get(NEXT), mr.key));
    // a category with a payment day
    const rd1 = await post({ action: 'rec_day', line: 'utilities', day: 10 });
    await post({ action: 'rec_add', line: 'utilities', lei: 250, date: MONTH + '-02', note: 'curent' });
    d = await get(); r = rowOf(d, 'rec:utilities');
    check(20, 'Utilități with a day: a payment row with its sum', rd1.ok && r && r.lei === 250 && r.due === MONTH + '-10' && (d.rec.find((x) => x.key === 'utilities') || {}).day === 10, r);
    await post({ action: 'rec_day', line: 'utilities', day: 0 });
    check(20, 'and off again', !rowOf(await get(), 'rec:utilities'));
    check(20, 'Taxe la stat on the 25th by default', (rowOf(await get(), 'taxes') || {}).due === MONTH + '-25');
    // a tick from before the parts: one full part, written as a part on the next change
    const before = rd('data/expense-tracker.json', { months: {} });
    const sal = d.rows.find((x) => x.group === 'sal' && x.key !== target.key && x.lei > 0);
    before.months[MONTH].paid = Object.assign({}, before.months[MONTH].paid, { [sal.key]: { at: new Date().toISOString(), by: 'e-adm', byName: 'Admin', lei: sal.lei, note: '' } });
    wr('data/expense-tracker.json', before);
    d = await get(); r = rowOf(d, sal.key);
    const lg = r && r.done && r.parts.length === 1 && r.parts[0].lei === sal.lei;
    await post({ action: 'note', key: k, note: 'x' });
    const after = rd('data/expense-tracker.json', { months: {} }).months[MONTH];
    check(20, 'old tick: one full part, migrated on the next change', lg && after.parts[sal.key] && after.parts[sal.key].length === 1 && !(after.paid || {})[sal.key], { r, after: after.parts[sal.key], paid: after.paid });
    d = await get();
    check(20, 'totals still add up', sums(d).ok, sums(d));
    // the profit's costs are not the rows of Plăți
    check(20, 'Unde se duc banii: only the record added changes it (payments and own rows do not)', d.where && Math.abs(d.where.total - (where0 + 250)) < 0.01, { before: where0, after: d.where && d.where.total });
    // automatic: a direct debit settles on its day, Meta's card rows are paid as spent, the taxes on the salaries estimated
    const dd = await post({ action: 'own_add', label: 'Debit proba', lei: 300, day: 1 });
    const ap = await post({ action: 'autopay', key: dd.key, on: true });
    d = await get(); r = rowOf(d, dd.key);
    check(20, 'Se plătește automat: paid on its day, a part „automat”, no tick', ap.ok && r.autoPay && r.done && r.parts.length === 1 && r.parts[0].auto && r.parts[0].date === MONTH + '-01', r);
    const apSal = await post({ action: 'autopay', key: target.key, on: true });
    check(20, 'never on a salary', apSal._status === 400, apSal);
    const t0 = EX.tracker(Object.assign(await MP.loadCtx(store.readJSON)), MONTH);
    check(20, 'automatic rows: no morning reminder, not „Următoarea”', !(d.next && d.next.key === dd.key) && /r\.paid \|\| r\.autoPay/.test(fs.readFileSync(path.join(__dirname, '../api/_lib/expenses.js'), 'utf8')) && t0.rows.find((x) => x.key === dd.key).done);
    await post({ action: 'autopay', key: dd.key, on: false });
    check(20, 'turned off: to pay again', !rowOf(await get(), dd.key).done);
    const mc = rd('data/month-costs.json', { months: {} }); mc.months = mc.months || {};
    const PM = EX.prevMonth(MONTH);
    mc.months[MONTH] = Object.assign({}, mc.months[MONTH], { over: Object.assign({}, (mc.months[MONTH] || {}).over, { ads: 900 }) });
    mc.months[PM] = Object.assign({}, mc.months[PM], { lines: Object.assign({}, (mc.months[PM] || {}).lines, { salaries: 999999 }) });
    wr('data/month-costs.json', mc);
    d = await get(); r = rowOf(d, 'auto:ads');
    check(20, 'Reclame Meta: a row paid automatically with the card', r && r.lei === 900 && r.done && r.autoPay && r.group === 'card' && r.src === 'Meta', r);
    // the taxes on the salaries, calculated (ro-salary-tax.js, made-up sums)
    const RT = require('../api/_lib/ro-salary-tax');
    const g5 = RT.fromGross(5000, '2026-10'), gmin = RT.fromGross(4325, '2026-10'), gh = RT.fromGross(4050, '2026-03');
    check(20, 'salary taxes: 5.000 gross → CAS 1.250, CASS 500, deduction 562, tax 269, CAM 113, net 2.981', g5.cas === 1250 && g5.cass === 500 && g5.deduction === 562 && g5.tax === 269 && g5.cam === 113 && g5.net === 2981, g5);
    check(20, 'minimum wage (July 2026): 200 lei not taxed, net 2.699; (January) 300 lei, net 2.574', gmin.untaxed === 200 && gmin.net === 2699 && gmin.cam === 93 && gh.untaxed === 300 && gh.net === 2574, { gmin, gh });
    check(20, 'gross from net: back to the same gross (5.000, the minimum wage)', RT.grossFromNet(2981, '2026-10') === 5000 && RT.grossFromNet(2699, '2026-10') === 4325 && RT.grossFromNet(2574, '2026-03') === 4050);
    const big = RT.fromGross(9000, '2026-10');
    check(20, 'above minimum wage + 2.000: no personal deduction', big.deduction === 0 && big.tax === Math.round((9000 - 2250 - 900) * 0.1), big);
    d = await get();
    const ts = rowOf(d, 'taxsal'), tv = rowOf(d, 'taxes');
    const sumP = ts && ts.calc ? ts.calc.people.reduce((a2, x) => a2 + x.total, 0) : -1;
    check(20, 'Taxe la stat (salarii): per person, the total on the row, who left not in it', ts && !ts.typed && ts.lei === sumP && ts.calc.people.every((x) => x.cas + x.cass + x.tax + x.cam === x.total) && !ts.calc.people.some((x) => x.id === 'e-c5') && ts.due === MONTH + '-25', ts && ts.calc);
    check(20, 'Taxe la stat (TVA): only what is typed, apart', tv && tv.lei === (d.rec.find((x) => x.key === 'taxes').entries.filter((e) => e.kind !== 'salarii').reduce((a2, e) => a2 + e.lei, 0) || null), tv);
    await post({ action: 'rec_add', line: 'taxes', lei: 1500, kind: 'salarii' });
    const ts2 = rowOf(await get(), 'taxsal');
    check(20, 'the accountant\'s sum typed („Din salarii”): it replaces the calculation', ts2 && ts2.typed && ts2.lei === 1500 && ts2.calc, ts2);
    check(20, 'totals still add up with the automatic rows', sums(await get()).ok);
    d = await get();
    const nx = d.next;
    const open = d.rows.filter((x) => !x.done && x.due && x.due >= TODAY);
    check(20, 'Următoarea: the first one still to pay from today', !open.length || (nx && nx.due === open[0].due && nx.key === open[0].key), { nx, first: open[0] && open[0].key });
  }

  // 21. the break (the owner, 16.11): 30 minutes at the middle of each cosmetician's shift, from her schedule, never stored as
  // an appointment; clients win; the site skips it; it can be moved for a day (alone, or with a booking), always at :00/:30
  {
    let D2 = day(10); while ([0, 6].includes(new Date(D2 + 'T12:00:00Z').getUTCDay())) D2 = day(Math.round((Date.parse(D2 + 'T12:00:00Z') - Date.parse(TODAY + 'T12:00:00Z')) / 864e5) + 1);
    const mid = (f, t) => { const m = T.midBreak(f, t); return m == null ? null : T.hm(m); };
    check(21, 'the middle: 09-20 → 14:30, 10-19 → 14:30, 09-17 → 13:00, 09:15-17:45 → 13:30, under 5h none', mid('09:00', '20:00') === '14:30' && mid('10:00', '19:00') === '14:30' && mid('09:00', '17:00') === '13:00' && mid('09:15', '17:45') === '13:30' && mid('09:00', '13:59') === null && mid('09:00', '14:00') === '11:30');
    // her shifts that day (date entries), no client of the seed on it
    const ts2 = rd('data/team-schedule.json', {});
    ts2.dates = ts2.dates || {};
    ts2.dates[D2] = { 'e-c1': { on: true, from: '09:00', to: '20:00' }, 'e-c2': { on: true, from: '09:00', to: '20:00' }, 'e-c3': { on: true, from: '10:00', to: '19:00' } };
    wr('data/team-schedule.json', ts2);
    const weekly0 = JSON.stringify(ts2.weekly);
    wr('data/appointments.json', rd('data/appointments.json', []).filter((a) => a.date !== D2));
    const brkOn = async (id) => ((await api('admin', 'portal-appointments', { action: 'list', from: D2, to: D2 })).breaks || []).find((b) => b.employeeId === id) || null;
    const slots = async (city) => (((await api('admin', 'booking', null, 'city=' + encodeURIComponent(city) + '&service=consult')).days || []).find((x) => x.date === D2) || {}).slots || [];
    let b1 = await brkOn('e-c1'), b2 = await brkOn('e-c2'), b3 = await brkOn('e-c3');
    check(21, 'list: the breaks of the day (Arad 14:30; Timișoara: each at the middle of her own shift, the colleague with the same shift at 14:30 too)', b3 && b3.on && b3.from === '14:30' && b1 && b1.on && b1.from === '14:30' && b2 && b2.on && b2.from === '14:30', { b1, b2, b3 });
    check(21, 'never stored as an appointment', !rd('data/appointments.json', []).some((a) => a.date === D2));
    let ar = await slots('Arad'), tm = await slots('Timișoara');
    check(21, 'site, Arad (one at work): 14:30 not offered, 14:00 and 15:00 are', !ar.includes('14:30') && ar.includes('14:00') && ar.includes('15:00'), ar);
    check(21, 'site, Timișoara (two at work, the same shift, both on their break at 14:30): 14:30 not offered, 14:00 and 15:00 are', !tm.includes('14:30') && tm.includes('14:00') && tm.includes('15:00'), tm);
    // a client of the other one at 14:30: her break gives way that day, the colleague's stays; that half hour is full on the site
    const mk = (o) => Object.assign({ id: 'fx-b' + Math.random().toString(36).slice(2, 8), date: D2, location: 'Timișoara', clientName: 'Pauza Proba', clientId: 'cl-br', treatment: 'Lipo 640', status: 'programata', createdAt: at(day(-1), '10:00') }, o);
    wr('data/appointments.json', rd('data/appointments.json', []).concat([mk({ id: 'fx-b-c2', time: '14:30', endTime: '15:00', cosmeticianId: 'e-c2' })]));
    tm = await slots('Timișoara');
    check(21, 'site, Timișoara: a client of the other one at 14:30 → 14:30 full (capacity minus the break)', !tm.includes('14:30'), tm);
    b2 = await brkOn('e-c2');
    check(21, 'and her own break gives way to her client (why: client), never moved onto another hour by itself', b2 && !b2.on && b2.why === 'client' && b2.from === '14:30', b2);
    // the desk books a client over a break: no break that day
    const bk = await api('receptie', 'portal-appointments', { action: 'create', date: D2, time: '14:00', endTime: '15:00', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Peste Pauza', clientPhone: '0755000111', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'programata' });
    b1 = await brkOn('e-c1');
    check(21, 'a client booked over her break: no break that day (why: client)', bk.ok && b1 && !b1.on && b1.why === 'client', { bk: bk.error, b1 });
    // booking + move together, from the form's chip
    const info = await api('receptie', 'portal-schedule', { action: 'break_info', date: D2, employeeId: 'e-c3', time: '14:30', endTime: '15:00' });
    check(21, 'break_info: the hour picked is on her break, the nearest free half hours offered (one before, one after)', info.clash && info.near && info.near[0] === '14:00' && info.near[1] === '15:00', info);
    const both = await api('receptie', 'portal-appointments', { action: 'create', date: D2, time: '14:30', endTime: '15:00', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'Mutat Pauza', clientPhone: '0755000222', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'programata', breakMove: { from: '15:00' } });
    b3 = await brkOn('e-c3');
    check(21, 'booking + „Mută pauza la 15:00” saved together', both.ok && b3 && b3.on && b3.from === '15:00' && b3.moved && rd('data/appointments.json', []).some((a) => a.id === both.appointment.id), { both: both.error, b3 });
    // (on her break at 15:00, as reception may: TIME 4)
    const bad = await api('receptie', 'portal-appointments', { action: 'create', date: D2, time: '15:00', endTime: '15:30', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'Rea Pauza', clientPhone: '0755000333', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'programata', breakMove: { from: '14:30' } });
    check(21, 'booking + a move onto her other client: refused, nothing saved', bad._status === 409 && bad.error === 'break_taken' && !rd('data/appointments.json', []).some((a) => a.clientName === 'Rea Pauza'), bad);
    // moving the break itself (the owner and the manager)
    const rec = await api('receptie', 'portal-schedule', { action: 'break_set', date: D2, employeeId: 'e-c3', from: '16:00' });
    check(21, 'reception cannot move a break from its sheet', rec._status === 403, rec);
    const odd = await api('manager', 'portal-schedule', { action: 'break_set', date: D2, employeeId: 'e-c3', from: '16:15' });
    const out = await api('manager', 'portal-schedule', { action: 'break_set', date: D2, employeeId: 'e-c3', from: '09:30' });
    const taken = await api('manager', 'portal-schedule', { action: 'break_set', date: D2, employeeId: 'e-c3', from: '14:30' });
    check(21, 'refused: not at :00/:30, outside her shift, over her client', odd.error === 'invalid_time' && out.error === 'outside_shift' && taken.error === 'break_taken', { odd: odd.error, out: out.error, taken: taken.error });
    const mv = await api('manager', 'portal-schedule', { action: 'break_set', date: D2, employeeId: 'e-c3', name: 'Dana Proba', from: '16:30' });
    b3 = await brkOn('e-c3');
    check(21, 'the manager moves it: 16:30, marked moved with who', mv.ok && b3.from === '16:30' && b3.moved && /^Ioana/.test(b3.by) && b3.at, b3);
    check(21, 'the weekly rule never changes', JSON.stringify(rd('data/team-schedule.json', {}).weekly) === weekly0);
    ar = await slots('Arad');
    check(21, 'the site follows the moved break: 16:30 gone, 14:00 back', !ar.includes('16:30') && ar.includes('14:00'), ar);
    const slotList = await api('admin', 'portal-schedule', { action: 'break_info', date: D2, employeeId: 'e-c3' });
    check(21, 'her half hours: only :00/:30, inside her shift, her client\'s taken', (slotList.slots || []).every((x) => /:(00|30)$/.test(x.from)) && slotList.slots[0].from === '10:00' && slotList.slots[slotList.slots.length - 1].to === '19:00' && slotList.slots.find((x) => x.from === '14:30').free === false, slotList.slots);
    // her shift changes later that day: a moved break that no longer fits goes back to the middle
    const ts3 = rd('data/team-schedule.json', {}); ts3.dates[D2]['e-c3'] = { on: true, from: '10:00', to: '16:00' }; wr('data/team-schedule.json', ts3);
    b3 = await brkOn('e-c3');
    check(21, 'shift shortened to 10-16: the 16:30 break falls back to the middle (13:00)', b3 && b3.on && b3.from === '13:00' && b3.fell, b3);
    // an odd shift: only :00/:30 starts fully inside it
    await api('admin', 'portal-schedule', { action: 'break_reset', date: D2, employeeId: 'e-c3', name: 'Dana Proba' });
    Object.assign(ts3, rd('data/team-schedule.json', {}));
    ts3.dates[D2]['e-c3'] = { on: true, from: '09:15', to: '17:45' }; wr('data/team-schedule.json', ts3);
    const oddInfo = await api('admin', 'portal-schedule', { action: 'break_info', date: D2, employeeId: 'e-c3' });
    b3 = await brkOn('e-c3');
    const odd2 = await api('admin', 'portal-schedule', { action: 'break_set', date: D2, employeeId: 'e-c3', from: '09:15' });
    check(21, 'shift 09:15-17:45: break 13:30, half hours 09:30 … 17:00, 09:15 refused', b3.from === '13:30' && oddInfo.slots[0].from === '09:30' && oddInfo.slots[oddInfo.slots.length - 1].from === '17:00' && oddInfo.slots.every((x) => /:(00|30)$/.test(x.from)) && odd2.error === 'invalid_time', { b3, first: oddInfo.slots && oddInfo.slots[0], odd2: odd2.error });
    ts3.dates[D2]['e-c3'] = { on: true, from: '10:00', to: '19:00' }; wr('data/team-schedule.json', ts3);
    // off and back
    await api('admin', 'portal-schedule', { action: 'break_off', date: D2, employeeId: 'e-c3', name: 'Dana Proba' });
    b3 = await brkOn('e-c3');
    ar = await slots('Arad');
    check(21, '„Fără pauză azi”: no break, its half hour on the site again', b3 && !b3.on && b3.why === 'off' && ar.includes('14:00'), { b3, ar });
    await api('admin', 'portal-schedule', { action: 'break_reset', date: D2, employeeId: 'e-c3', name: 'Dana Proba' });
    b3 = await brkOn('e-c3');
    check(21, '„Înapoi la mijloc”: 14:30 again (her client there now: no break, why client)', b3 && b3.from === '14:30' && !b3.on && b3.why === 'client', b3);
    // the calendar's fill: her minutes for clients are 30 fewer on a day with a break (another weekday, no clients)
    let D3 = day(11); while ([0, 6].includes(new Date(D3 + 'T12:00:00Z').getUTCDay()) || D3 === D2) D3 = new Date(Date.parse(D3 + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
    const ts4 = rd('data/team-schedule.json', {}); ts4.dates[D3] = { 'e-c1': { on: true, from: '09:00', to: '20:00' }, 'e-c2': { on: true, from: '09:00', to: '20:00' } }; wr('data/team-schedule.json', ts4);
    wr('data/appointments.json', rd('data/appointments.json', []).filter((a) => !(a.date === D3 && a.location === 'Timișoara')));
    const cfgB = await require('../api/_lib/booking').settings({ team: true });
    const fl = C.fill(cfgB, 'Timișoara', D3, D3, rd('data/appointments.json', []));
    check(21, 'fill: the team\'s hours minus the breaks (2 × 11h − 2 × 0.5h = 21h)', fl.capHours === 21, fl);
    // activity: the move is a line
    const actFile = rd('data/activity/' + TODAY + '.json', []);
    check(21, 'Activitate: „a mutat pauza pentru” with the hour', actFile.some((x) => /a mutat pauza/.test(x.verb) && /16:30/.test(x.detail || '')), actFile.slice(-6).map((x) => x.verb + ' ' + x.detail));
    // today: her phone hears the move
    const tsT = rd('data/team-schedule.json', {}); tsT.dates[TODAY] = Object.assign({}, tsT.dates[TODAY], { 'e-c3': { on: true, from: '06:00', to: '24:00' } }); wr('data/team-schedule.json', tsT);
    const near = await api('admin', 'portal-schedule', { action: 'break_info', date: TODAY, employeeId: 'e-c3' });
    const pick = (near.near || [])[0];
    const mvT = pick ? await api('admin', 'portal-schedule', { action: 'break_set', date: TODAY, employeeId: 'e-c3', name: 'Dana Proba', from: pick }) : {};
    const notes = rd('data/notifications.json', []);
    check(21, 'moved today: she is told „Pauza ta de azi s-a mutat la …” (no free half hour left today: skipped)', !pick || mvT.ok && notes.some((x) => x.employeeId === 'e-c3' && x.text === 'Pauza ta de azi s-a mutat la ' + pick + '.'), { pick, mvT: mvT.error, n: notes.filter((x) => x.employeeId === 'e-c3').slice(-2) });
  }

  // 22. the commission on the money received and the refunds (the owner, 16.11): 4% of each payment for an upsell, in its
  // month; a refund is a minus row in its month, takes 4% of the money back, closes or lowers the package; undo restores it
  {
    const PAY = require('../api/_lib/payroll'), CMS = require('../api/_lib/commission'), RF = require('../api/_lib/refunds');
    ROLE.cosmetician = 'e-c1';
    const emp1 = () => rd('data/employees.json', []).find((e) => e.id === 'e-c1');
    const pay1 = (m) => PAY.monthPay({ emp: emp1(), month: m, isCurrent: m === MONTH, sales: rd('data/sales.json', []), dues: rd('data/client-dues.json', []), payouts: [], bank: null, attendance: [], appointments: [] });
    const mkAppt = (id, client) => { wr('data/appointments.json', rd('data/appointments.json', []).concat([{ id, date: TODAY, time: '10:00', endTime: '11:00', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: client, clientId: 'cl-' + id, treatment: 'Lipo 640', categories: ['corporale'], amount: 300, status: 'confirmata', createdAt: at(day(-3), '10:00') }])); };
    const payPkg = async (id, value, paid) => { mkAppt(id, 'Pachet ' + id); return api('receptie', 'portal-sale', { source: 'incasare', appointmentId: id, method: 'cash', performedBy: 'e-c1', parts: { session: 0, upsell: true, upsellValue: value, upsellPaid: paid, upsellWhat: 'Pachet proba ' + id } }); };
    const linesFor = (m, uid) => (pay1(m).commissionLines || []).filter((l) => l.upsellId === uid);
    const sumL = (ls) => Math.round(ls.reduce((a, l) => a + l.lei, 0) * 100) / 100;
    const dueOf = (id) => rd('data/client-dues.json', []).find((d) => d.id === id);
    const coll = () => MP.collectionsOf(rd('data/sales.json', []), rd('data/appointments.json', []), rd('data/employees.json', []), ['Timișoara', 'Arad'], MONTH, TODAY);
    // 20.11: a package sold at the consultation with nothing paid now is saved at 0 lei (the whole value owed); 0 lei
    // without an upsell is still refused
    {
      const z = await payPkg('zero-1', 2000, 0);
      check('Z', 'a package sold with 0 lei now is saved, the whole value owed', z.ok && z.entry && z.entry.amount === 0 && z.due && Math.abs(z.due.rest - 2000) < 0.01, z);
      mkAppt('zero-2', 'Zero fara upsell');
      const z2 = await api('receptie', 'portal-sale', { source: 'incasare', appointmentId: 'zero-2', method: 'cash', performedBy: 'e-c1', parts: { session: 0, upsell: false } });
      check('Z', '… but 0 lei without an upsell is refused (invalid_amount)', z2._status === 400 && z2.error === 'invalid_amount', z2);
      const z3 = await api('receptie', 'portal-sale', { source: 'incasare', appointmentId: 'zero-2', method: 'cash_card', performedBy: 'e-c1', parts: { session: 0, upsell: true, upsellValue: 900, upsellPaid: 0, upsellWhat: 'Pachet zero' } });
      check('Z', '… with cash + card picked and 0 lei now it still saves', z3.ok && z3.entry && z3.entry.amount === 0 && !z3.entry.split, z3);
    }

    // MU (20.11): the manager sells an upsell herself (on the phone): the desk picks her at „Cine a vândut upsell-ul?”; the
    // commission is hers under the cosmeticians' rules, approved only by the owner; no plan bonus, no team prize
    {
      const empM = () => rd('data/employees.json', []).find((e) => e.id === 'e-mgr');
      const payM = (m) => PAY.monthPay({ emp: empM(), month: m, isCurrent: m === MONTH, sales: rd('data/sales.json', []), dues: rd('data/client-dues.json', []), payouts: [], bank: null, attendance: rd('data/attendance.json', []), appointments: rd('data/appointments.json', []) });
      const reqOf = (r) => rd('data/sales.json', []).find((x) => x.source === 'comision' && x.incasareId === (r.entry && r.entry.id));
      const sell = (id, by, value, paid) => { mkAppt(id, 'Telefon ' + id); return api('receptie', 'portal-sale', { source: 'incasare', appointmentId: id, method: 'cash', performedBy: 'e-c1', upsellBy: by, parts: { session: 0, upsell: true, upsellValue: value, upsellPaid: paid, upsellWhat: 'Pachet vândut la telefon' } }); };
      const before = payM(MONTH);
      check('MU', 'the manager: no commission before she sells one (hasCommission, nothing counted)', before.hasCommission && !before.commission && !before.commissionWaiting, { c: before.commission, w: before.commissionWaiting });
      // validation of the seller
      const bad1 = await sell('mu-bad1', 'e-rec', 1000, 500);
      const bad2 = await sell('mu-bad2', 'e-c5', 1000, 500);
      const bad3 = await sell('mu-bad3', 'nimeni', 1000, 500);
      check('MU', 'upsellBy: reception refused (invalid_seller), who left refused (seller_left), unknown refused', bad1._status === 400 && bad1.error === 'invalid_seller' && bad2._status === 400 && bad2.error === 'seller_left' && bad3._status === 400 && bad3.error === 'invalid_seller', [bad1.error, bad2.error, bad3.error]);
      // the seller is the manager; the treatment stays the cosmetician's
      const m1 = await sell('mu-1', 'e-mgr', 1000, 500);
      const u1m = reqOf(m1);
      check('MU', 'sold by the manager: the commission request is hers, the payment stays the cosmetician\'s', m1.ok && m1.entry.performedBy === 'e-c1' && m1.entry.upsellBy === 'e-mgr' && u1m && u1m.employeeId === 'e-mgr' && u1m.status === 'pending' && m1.upsell && m1.upsell.employeeId === 'e-mgr', { err: m1.error, u: u1m && u1m.employeeId });
      // no seller given: as before, the one who did the treatment; the seller = the performer: no upsellBy kept
      const m0 = await sell('mu-0', '', 800, 800);
      const m0b = await sell('mu-0b', 'e-c1', 800, 800);
      check('MU', 'no seller (or the performer herself): the cosmetician, as before', m0.ok && reqOf(m0).employeeId === 'e-c1' && !m0.entry.upsellBy && m0b.ok && reqOf(m0b).employeeId === 'e-c1' && !m0b.entry.upsellBy, [m0.error, m0b.error]);
      // another cosmetician of the clinic can be the seller too
      const m2 = await sell('mu-2', 'e-c2', 600, 600);
      check('MU', 'another cosmetician as the seller: hers', m2.ok && reqOf(m2).employeeId === 'e-c2', m2.error);
      // 0 lei now (sold on the phone, nothing paid yet) still works with the manager as the seller
      const mz = await sell('mu-z', 'e-mgr', 2000, 0);
      check('MU', 'the 0-lei upsell with the manager as the seller: saved, whole value owed, request hers', mz.ok && mz.entry.amount === 0 && mz.due && Math.abs(mz.due.rest - 2000) < 0.01 && reqOf(mz).employeeId === 'e-mgr', mz.error);
      // waiting: her Salariu shows it as waiting
      const w = payM(MONTH);
      check('MU', 'her Salariu: the line waiting (20 lei), nothing counted yet', (w.commissionLines || []).some((l) => l.upsellId === u1m.id && l.status === 'pending' && l.lei === 20) && w.commissionWaiting >= 20 && !w.commission, { lines: w.commissionLines, w: w.commissionWaiting });
      // the approval: never by herself; the owner can; nobody decides her own
      const own = await api('manager', 'portal-approve', { saleId: u1m.id, decision: 'approve' });
      const sx = rd('data/sales.json', []); const fake = Object.assign({}, u1m, { id: 'mu-own', employeeId: 'e-adm' }); sx.push(fake); wr('data/sales.json', sx);
      const own2 = await api('admin', 'portal-approve', { saleId: 'mu-own', decision: 'approve' });
      wr('data/sales.json', rd('data/sales.json', []).filter((x) => x.id !== 'mu-own'));
      check('MU', 'her own upsell: she can\'t approve it (403); nobody approves her own (own_request)', own._status === 403 && rd('data/sales.json', []).find((x) => x.id === u1m.id).status === 'pending' && own2._status === 403 && own2.error === 'own_request', [own._status, own2._status, own2.error]);
      const ok1 = await api('admin', 'portal-approve', { saleId: u1m.id, decision: 'approve' });
      const nM = rd('data/notifications.json', []).filter((n) => n.employeeId === 'e-mgr' && n.kind === 'commission' && /COMISION ✅ - \+20 lei/.test(n.title || ''));
      check('MU', 'the owner approves it: she hears „COMISION ✅ - +20 lei”', ok1.ok && nM.length === 1, { ok: ok1.error, n: nM.length });
      const a = payM(MONTH);
      check('MU', 'her Salariu: 20 lei commission, in the total, 20 more to come; no plan bonus, no team prize', a.commission === 20 && (a.toCome || []).some((t) => t.upsellId === u1m.id && t.lei === 20) && !a.plan && !a.team && Math.abs(a.total - before.total - 20) < 0.01, { c: a.commission, total: a.total, before: before.total, plan: a.plan, team: a.team });
      const cosPay = PAY.monthPay({ emp: emp1(), month: MONTH, isCurrent: true, sales: rd('data/sales.json', []), dues: rd('data/client-dues.json', []), payouts: [], bank: null, attendance: [], appointments: [] });
      check('MU', 'the cosmetician who did the treatment: no line for the manager\'s upsell', !(cosPay.commissionLines || []).some((l) => l.upsellId === u1m.id), cosPay.commissionLines && cosPay.commissionLines.length);
      // the rest paid later („Încasează restul”): 4% of it comes to her, she hears it
      const due1 = rd('data/client-dues.json', []).find((d) => d.saleId === m1.entry.id);
      const rest = await api('receptie', 'portal-sale', { source: 'incasare', dueId: due1 && due1.id, amount: 500, method: 'transfer' });
      const r = payM(MONTH);
      const nR = rd('data/notifications.json', []).filter((n) => n.employeeId === 'e-mgr' && /Din restul pachetului/.test(n.text || ''));
      check('MU', 'the rest paid: +20 lei more for her (40), she hears it', rest.ok && r.commission === 40 && nR.length === 1, { err: rest.error, c: r.commission, n: nR.length });
      // the costs of her bonus: her commission is in „Comisioane și bonusuri” like the cosmeticians'; the 1.500 lei a day
      // condition stays the cosmeticians' (her upsell's payment stays the cosmetician's)
      const ctxM = await MP.loadCtx(require('../api/_lib/store').readJSON);
      const autos = await MP.payrollAutos(ctxM, ['Timișoara', 'Arad'], MONTH, true);
      const autos0 = await MP.payrollAutos(Object.assign({}, ctxM, { sales: ctxM.sales.filter((x) => !(x.source === 'comision' && x.employeeId === 'e-mgr')) }), ['Timișoara', 'Arad'], MONTH, true);
      const cond = MP.conditionOf(ctxM.employees, ctxM.sales, ctxM.attendance, ['Timișoara', 'Arad'], MONTH, TODAY);
      check('MU', 'manager-pay: her commission counted in the month\'s costs (+40); the condition is still only the cosmeticians\'', Math.abs(autos.commissions - autos0.commissions - 40) < 0.01 && !cond.people.some((p) => p.id === 'e-mgr') && cond.people.some((p) => p.id === 'e-c1'), { a: autos.commissions, a0: autos0.commissions });
      // an older request on her name (before 20.11) never counts; a month before: nothing
      const so = rd('data/sales.json', []); so.push(Object.assign({}, u1m, { id: 'mu-old', date: '2026-11-19', origin: 'manual', incasareId: undefined, amount: 1000, commission: 40, status: 'approved' })); wr('data/sales.json', so);
      const o = payM(MONTH), oct = payM('2026-10');
      wr('data/sales.json', rd('data/sales.json', []).filter((x) => x.id !== 'mu-old'));
      check('MU', 'before 20.11 nothing of hers counts (an older request, October)', o.commission === 40 && !(o.commissionLines || []).some((l) => l.upsellId === 'mu-old') && !oct.commission, { c: o.commission, oct: oct.commission });
      // the owner corrects the payment (another cosmetician did it): the seller stays the manager
      const m2e = rd('data/sales.json', []).find((x) => x.id === mz.entry.id);
      const up = await api('admin', 'portal-incasari', { action: 'update', id: m2e.id, date: m2e.date, method: 'cash', performedBy: 'e-c2', amount: 0, categories: m2e.categories,
        parts: { session: 0, upsell: true, upsellValue: 2000, upsellPaid: 100, upsellWhat: 'Pachet vândut la telefon' } });
      const zq = reqOf(mz);
      check('MU', 'a correction keeps her as the seller (the waiting request stays hers)', up.ok && zq && zq.employeeId === 'e-mgr' && rd('data/sales.json', []).find((x) => x.id === m2e.id).upsellBy === 'e-mgr', { err: up.error, who: zq && zq.employeeId });
      const up2 = await api('admin', 'portal-incasari', { action: 'update', id: m2e.id, date: m2e.date, method: 'cash', performedBy: 'e-c2', amount: 100, categories: m2e.categories, upsellBy: '',
        parts: { session: 0, upsell: true, upsellValue: 2000, upsellPaid: 100, upsellWhat: 'Pachet vândut la telefon' } });
      check('MU', '… and the owner can give it back to the one who did the treatment (upsellBy empty)', up2.ok && reqOf(mz).employeeId === 'e-c2' && !rd('data/sales.json', []).find((x) => x.id === m2e.id).upsellBy, up2.error);
      // the form: the choice is there, only when „Upsell” is ticked (inside its box), with the managers of the clinic
      const pm = fs.readFileSync(path.join(__dirname, '..', 'portal-money.js'), 'utf8');
      check('MU', 'Încasare: „Cine a vândut upsell-ul?” inside the upsell, sends upsellBy', /data-ups-box>[\s\S]*Cine a vândut upsell-ul\?[\s\S]*'<\/div><\/div>' \+\s*\/\/ a payment on what she still owes/.test(pm) && /upsellBy: by/.test(pm) && /e\.role === 'manager'/.test(pm));
    }

    // October, as paid: an older upsell (whole value, 1.000 → 40 lei) with a rest still owed
    const salesO = rd('data/sales.json', []);
    salesO.push({ id: 'oct-pay', source: 'incasare', employeeId: 'e-mgr', performedBy: 'e-c1', clientId: 'cl-oct', client: 'Octombrie', date: '2026-10-20', location: 'Timișoara', categories: ['corporale'], treatment: 'Pachet', amount: 500, upsell: 1000, parts: { session: 0, upsell: 500, due: 0 }, packageTotal: 1000, method: 'cash', status: 'recorded', createdAt: '2026-10-20T10:00:00Z' });
    salesO.push({ id: 'oct-up', source: 'comision', origin: 'upsell', incasareId: 'oct-pay', employeeId: 'e-c1', date: '2026-10-20', categories: ['corporale'], treatment: 'Upsell · Pachet', amount: 1000, status: 'approved', commission: 40, client: 'Octombrie', createdAt: '2026-10-20T10:00:00Z' });
    wr('data/sales.json', salesO);
    wr('data/client-dues.json', rd('data/client-dues.json', []).concat([{ id: 'oct-due', clientId: 'cl-oct', client: 'Octombrie', what: 'Pachet', location: 'Timișoara', total: 1000, paid: 500, saleId: 'oct-pay', payments: [{ saleId: 'oct-pay', amount: 500, at: '2026-10-20T10:00:00Z' }], createdAt: '2026-10-20T10:00:00Z', closedAt: null }]));
    const oct0 = pay1('2026-10');
    check(22, 'October: the old rule exactly (the whole value, 40 lei), its lines as the old system (21.12)', oct0.commission === 40 && (oct0.commissionLines || []).every((l) => l.kind === 'whole' && l.old) && (oct0.commissionLines || []).filter((l) => l.status === 'approved').reduce((a, l) => a + l.lei, 0) === 40, oct0);

    // 1.000 package, 500 paid: 20 lei now (once approved), 20 more to come
    const p1 = await payPkg('rf-a1', 1000, 500);
    const u1 = p1.upsell && p1.upsell.id;
    check(22, 'the package: a due of 500 and one approval request', p1.ok && u1 && p1.due && p1.due.rest === 500, { err: p1.error, due: p1.due });
    let l1 = linesFor(MONTH, u1);
    check(22, 'before approval: 20 lei waiting, nothing counted', l1.length === 1 && l1[0].lei === 20 && pay1(MONTH).commissionWaiting >= 20 && l1[0].status === 'pending', l1);
    await api('admin', 'portal-approve', { saleId: u1, decision: 'approve' });
    const nApprove = rd('data/notifications.json', []).filter((n) => n.employeeId === 'e-c1' && /COMISION ✅ - \+20 lei · încă 20 lei/.test(n.title || ''));
    l1 = linesFor(MONTH, u1);
    check(22, '1.000 sale with 500 paid: 20 lei commission now (4% of 500), „500 din 1.000”', l1.length === 1 && l1[0].lei === 20 && l1[0].cash === 500 && l1[0].paidSoFar === 500 && l1[0].total === 1000 && l1[0].status === 'approved', l1);
    const come = (pay1(MONTH).toCome || []).find((t) => t.upsellId === u1);
    check(22, 'still to come: 500 lei → 20 lei; the bell says so at approval', come && come.rest === 500 && come.lei === 20 && nApprove.length === 1, { come, n: nApprove.length });
    // the rest, paid later: another 20, in its own month (here moved to December), without a new approval
    mkAppt('rf-a2', 'Pachet rf-a1');
    const ap = rd('data/appointments.json', []); ap.find((a) => a.id === 'rf-a2').clientId = 'cl-rf-a1'; wr('data/appointments.json', ap);
    const p2 = await api('receptie', 'portal-sale', { source: 'incasare', appointmentId: 'rf-a2', method: 'card', performedBy: 'e-c1', dueId: p1.due.id, parts: { session: 0, upsell: false, duePaid: 500 } });
    check(22, 'a later 500: 20 more, no new request', p2.ok && !p2.upsell && sumL(linesFor(MONTH, u1)) === 40 && rd('data/sales.json', []).filter((s) => s.source === 'comision' && s.incasareId === p2.entry.id).length === 0, { err: p2.error, l: linesFor(MONTH, u1) });
    const sDec = rd('data/sales.json', []); sDec.find((s) => s.id === p2.entry.id).date = '2026-12-03'; wr('data/sales.json', sDec);
    check(22, '… counted in its own month: 20 in November, 20 in December', sumL(linesFor(MONTH, u1)) === 20 && sumL(linesFor('2026-12', u1)) === 20, { nov: linesFor(MONTH, u1), dec: linesFor('2026-12', u1) });
    const sBack = rd('data/sales.json', []); sBack.find((s) => s.id === p2.entry.id).date = TODAY; wr('data/sales.json', sBack);

    // a whole-package refund: 4% off, the due closed, the money out of the month's collections
    const q1 = await payPkg('rf-b1', 1000, 500);
    const u2 = q1.upsell.id;
    await api('admin', 'portal-approve', { saleId: u2, decision: 'approve' });
    const c0 = coll(), comm0 = pay1(MONTH).commission, nSales0 = rd('data/sales.json', []).length, due0 = JSON.stringify(dueOf(q1.due.id));
    const kpiNet = async () => (await api('admin', 'kpi', null, 'period=month')).money;
    const costs0 = await api('admin', 'portal-salariu', null, 'view=costs&month=' + MONTH);
    const pv = await api('admin', 'portal-incasari', { action: 'refund_preview', id: q1.entry.id, scope: 'package', close: true });
    check(22, 'preview: the whole package (500), 20 lei off her commission, the rest of 500 cancelled; nothing written', pv.ok && pv.lei === 500 && pv.max === 500 && pv.cuts.length === 1 && pv.cuts[0].lei === 20 && pv.restCut === 500 && rd('data/sales.json', []).length === nSales0, pv);
    const w = await api('admin', 'portal-incasari', { action: 'refund', id: q1.entry.id, scope: 'package', close: true, reason: 'nu mai poate veni', date: TODAY, method: 'cash' });
    const row = w.refund || {};
    const dW = dueOf(q1.due.id);
    check(22, 'whole refund: a row of -500 in its day, the payment stays', w.ok && row.amount === -500 && row.kind === 'refund' && row.date === TODAY && rd('data/sales.json', []).some((s) => s.id === q1.entry.id && s.amount === 500), { err: w.error, row });
    check(22, 'whole refund: the due closed (no rest), paid 0', dW && RF && Math.max(0, dW.total - dW.paid) === 0 && dW.paid === 0 && !!dW.closedAt, dW);
    check(22, 'whole refund: her commission -20 in the refund\'s month (the package nets 0)', sumL(linesFor(MONTH, u2)) === 0 && Math.abs(pay1(MONTH).commission - (comm0 - 20)) < 0.01 && !(pay1(MONTH).toCome || []).some((t) => t.upsellId === u2), { lines: linesFor(MONTH, u2), was: comm0, now: pay1(MONTH).commission });
    check(22, 'revenue: the month\'s net collections 500 lower', Math.abs(coll() - (c0 - 500)) < 0.01, { before: c0, after: coll() });
    const costs1 = await api('admin', 'portal-salariu', null, 'view=costs&month=' + MONTH);
    check(22, 'Cheltuieli: Încasări 500 lower, Profit 480 lower (the 20 lei commission cut is a cost less)', costs1.collections === costs0.collections - 500 && costs1.profit === costs0.profit - 480, { c0: [costs0.collections, costs0.profit], c1: [costs1.collections, costs1.profit] });
    const k1 = await kpiNet(), mg1 = await api('admin', 'portal-salariu', null, 'view=manager&month=' + MONTH + '&employeeId=e-mgr');
    check(22, 'the same net for the month on KPI, Cheltuieli and the manager\'s pay', Math.round(k1.revenue) === costs1.collections && MP.lei0(coll()) === costs1.collections && (mg1.collections == null || mg1.collections === MP.lei0(MP.collectionsOf(rd('data/sales.json', []), rd('data/appointments.json', []), rd('data/employees.json', []), require('../api/_lib/roles').managesOf(rd('data/employees.json', []).find((e) => e.id === 'e-mgr')), MONTH, TODAY))), { kpi: k1.revenue, costs: costs1.collections, mgr: mg1.collections });
    const k0Pays = rd('data/sales.json', []).filter((s) => s.source === 'incasare' && s.kind !== 'refund' && s.date >= MONTH + '-01' && s.date <= TODAY).length;
    const backs = rd('data/sales.json', []).filter((s) => s.kind === 'refund' && s.date >= MONTH + '-01' && s.date <= TODAY), backLei = -backs.reduce((a2, s) => a2 + s.amount, 0);
    check(22, 'KPI: the refunds line (sum, count, share of what came in); a refund is not a payment', k1.refunds && k1.refunds.lei === backLei && backLei >= 500 && k1.refunds.count === backs.length && k1.refunds.pct === Math.round((backLei / k1.gross) * 1000) / 10 && k1.payments === k0Pays && Math.abs(k1.gross - k1.refunds.lei - k1.revenue) < 0.01, { r: k1.refunds, pays: [k1.payments, k0Pays] });
    const tm = C.cosmeticians(rd('data/employees.json', []), rd('data/sales.json', []), [], 'Timișoara', MONTH + '-01', TODAY).find((x) => x.id === 'e-c1');
    const tmMine = rd('data/sales.json', []).filter((s) => s.source === 'incasare' && s.performedBy === 'e-c1' && s.date >= MONTH + '-01' && s.date <= TODAY);
    check(22, 'the 1.500 rule: her collected minus her refunds, a refund is not a day worked', tm && Math.abs(tm.collected - tmMine.reduce((a, s) => a + s.amount, 0)) < 0.01 && tm.days === new Set(tmMine.filter((s) => s.kind !== 'refund').map((s) => s.date)).size, tm);
    const act = rd('data/activity/' + TODAY + '.json', []);
    check(22, 'Activitate: „a făcut o rambursare la”', act.some((x) => /a făcut o rambursare/.test(x.verb)), act.slice(-3).map((x) => x.verb));

    // undo: everything back
    const un = await api('admin', 'portal-incasari', { action: 'refund_undo', id: row.id });
    check(22, 'undo: the row gone, the due as it was, the commission and the collections back', un.ok && rd('data/sales.json', []).length === nSales0 && JSON.stringify(dueOf(q1.due.id)) === due0 && Math.abs(pay1(MONTH).commission - comm0) < 0.01 && Math.abs(coll() - c0) < 0.01,
      { un: un.error, due: dueOf(q1.due.id), comm: pay1(MONTH).commission, coll: coll() });

    // a partial refund of one payment: 200 of the first 500 → 8 lei off, the package's paid and value 200 lower, its rest the same
    const dA = dueOf(p1.due.id), restA = dA.total - dA.paid;
    const pr = await api('admin', 'portal-incasari', { action: 'refund', id: p1.entry.id, scope: 'payment', amount: 200, reason: 'o ședință mai puțin', date: TODAY });
    const dA2 = dueOf(p1.due.id);
    check(22, 'partial refund (not closed): -200, 8 lei off, paid 200 lower, the value kept, so 200 more to collect', pr.ok && pr.refund.amount === -200 && sumL(linesFor(MONTH, u1)) === 32 && dA2.paid === dA.paid - 200 && dA2.total === dA.total && dA2.total - dA2.paid === restA + 200 && !pr.whole, { err: pr.error, d: [dA, dA2], l: linesFor(MONTH, u1) });
    const marked = (await api('admin', 'portal-data', null)).incasari.find((s) => s.id === p1.entry.id);
    check(22, 'the payment marked: refunded 200 (partial)', marked && marked.refunded === 200, marked && marked.refunded);
    const over = await api('admin', 'portal-incasari', { action: 'refund', id: p1.entry.id, scope: 'payment', amount: 301, reason: 'x', date: TODAY });
    check(22, 'more than was paid (and not refunded yet): refused', over._status === 400 && over.error === 'over_paid' && over.max === 300, over);
    const delPaid = await api('admin', 'portal-incasari', { action: 'delete', id: p1.entry.id });
    check(22, 'a refunded payment cannot be deleted before its refund', delPaid._status === 409 && delPaid.error === 'has_refunds', delPaid);
    const octDate = await api('admin', 'portal-incasari', { action: 'refund', id: 'oct-pay', amount: 100, reason: 'x', date: '2026-10-31' });
    check(22, 'a refund dated in October: refused (October is closed)', octDate._status === 400 && octDate.error === 'invalid_date', octDate);

    // not approved yet: the waiting one is simply smaller
    const q3 = await payPkg('rf-c1', 600, 600);
    const w0 = pay1(MONTH).commissionWaiting;
    const pw = await api('admin', 'portal-incasari', { action: 'refund', id: q3.entry.id, amount: 100, reason: 'o zonă mai puțin', date: TODAY });
    check(22, 'a refund before approval: the waiting commission 4 lei smaller, nothing counted', pw.ok && Math.abs(pay1(MONTH).commissionWaiting - (w0 - 4)) < 0.01 && sumL(linesFor(MONTH, q3.upsell.id)) === 20 && linesFor(MONTH, q3.upsell.id).every((l) => l.status === 'pending'), { err: pw.error, w0, w1: pay1(MONTH).commissionWaiting });
    await api('admin', 'portal-incasari', { action: 'refund_undo', id: pw.refund && pw.refund.id });

    // who may: reception and cosmeticians never; the manager only on her clinics (and George hears it)
    const rr = await api('receptie', 'portal-incasari', { action: 'refund', id: p1.entry.id, amount: 10, reason: 'x', date: TODAY });
    const rc = await api('cosmetician', 'portal-incasari', { action: 'refund_preview', id: p1.entry.id });
    check(22, 'reception and cosmeticians: 403', rr._status === 403 && rc._status === 403, { rr: rr._status, rc: rc._status });
    const E = rd('data/employees.json', []); E.find((e) => e.id === 'e-mgr').manages = ['Arad']; wr('data/employees.json', E);
    const mo = await api('manager', 'portal-incasari', { action: 'refund', id: p1.entry.id, amount: 10, reason: 'x', date: TODAY });
    check(22, 'the manager outside her clinic: 403', mo._status === 403, mo);
    E.find((e) => e.id === 'e-mgr').manages = ['Timișoara', 'Arad']; wr('data/employees.json', E);
    const mi = await api('manager', 'portal-incasari', { action: 'refund', id: p1.entry.id, amount: 10, reason: 'greșeală la casă', date: TODAY });
    const toAdmin = rd('data/notifications.json', []).filter((n) => n.employeeId === 'e-adm' && /^RAMBURSARE/.test(n.title || ''));
    check(22, 'the manager in her clinic: done, and the admin is told', mi.ok && toAdmin.length >= 1, { mi: mi.error, n: toAdmin.length });
    await api('manager', 'portal-incasari', { action: 'refund_undo', id: mi.refund && mi.refund.id });
    await api('admin', 'portal-incasari', { action: 'refund_undo', id: pr.refund && pr.refund.id });

    // an October upsell refunded in November: 4% of the money, and of the rest it closes (its commission was on the whole)
    const ro1 = await api('admin', 'portal-incasari', { action: 'refund', id: 'oct-pay', scope: 'package', close: true, reason: 'renunță', date: TODAY });
    const octL = linesFor(MONTH, 'oct-up');
    check(22, 'an October upsell refunded now: -20 (500 back) and -20 (the 500 rest closed), in November; October unchanged', ro1.ok && sumL(octL) === -40 && octL.length === 2 && pay1('2026-10').commission === 40, { err: ro1.error, octL });
    await api('admin', 'portal-incasari', { action: 'refund_undo', id: ro1.refund && ro1.refund.id });
    check(22, 'October untouched after all of it', JSON.stringify(pay1('2026-10')) === JSON.stringify(oct0), pay1('2026-10'));
    const cmp = await api('admin', 'lead-health', null, 'commission=1&month=' + MONTH);
    check(22, 'lead-health ?commission=1: old and new rule per cosmetician id, the new one the same as Salariu, no names', cmp.total && cmp.people['e-c1'] && cmp.people['e-c1'].new === pay1(MONTH).commission && !/Proba/.test(JSON.stringify(cmp)), cmp);
    check(22, 'the cash rule only from November', !CMS.cashRule({ origin: 'upsell', incasareId: 'x', date: '2026-10-31' }) && CMS.cashRule({ origin: 'upsell', incasareId: 'x', date: '2026-11-01' }));
  }

  // nk. Nuki and the portal's map (16.11): its buttons only to places of her role, the conversations her account can't open
  // stay closed to Nuki too, „Programăm?” in her clinic only and without the money for a cosmetician
  {
    const NK = require('../api/portal-nuki.js').lib;
    const a1 = NK.placeActions('Apasă pe pauză.\n[[du:programari.pauza]]\n[[du:aprobari]]\n[[du:nimic.aici]]', 'cosmetician');
    check('nk', 'marker: only her role\'s places, the lines out of the text', a1.text === 'Apasă pe pauză.' && a1.actions.length === 1 && a1.actions[0].id === 'programari.pauza' && a1.actions[0].label, a1);
    const a2 = NK.placeActions('X [[du:aprobari]] [[du:incasari]] [[du:incasari]] [[du:programari]] [[du:contacte]]', 'admin');
    check('nk', 'marker: at most 2, no repeats', a2.actions.map((x) => x.id).join() === 'aprobari,incasari' && !/\[\[/.test(a2.text), a2);
    const a3 = NK.placeActions('Nu e în contul tău.\n[[du:incasari]]', 'receptie');
    check('nk', 'marker: a place she has stays (reception, Încasări)', a3.actions.length === 1, a3);
    const cand = { phone: '40733333333', name: 'Candidată Unu', messages: [{ dir: 'in', text: 'cv' }] };
    const S = (role, id) => ({ role, employeeId: id });
    const r1 = await NK.withMedia(cand, 'chat', S('receptie', 'e-rec'));
    const r2 = await NK.withMedia(cand, 'chat', S('cosmetician', 'e-c3'));
    const r3 = await NK.withMedia(cand, 'chat', S('manager', 'e-mgr'));
    check('nk', 'withMedia: a candidate\'s chat closed to reception and a cosmetician, open to the manager', r1.forbidden && r2.forbidden && !r3.forbidden, { r1: !!r1.forbidden, r2: !!r2.forbidden, r3: !!r3.forbidden });
    const E = rd('data/employees.json', []); E.find((e) => e.id === 'e-mgr').manages = ['Timișoara']; wr('data/employees.json', E);
    const r4 = await NK.withMedia(cand, 'reply', S('manager', 'e-mgr'));
    E.find((e) => e.id === 'e-mgr').manages = ['Timișoara', 'Arad']; wr('data/employees.json', E);
    check('nk', 'withMedia: the manager, a chat of another clinic: closed', r4.forbidden, r4);
    const rs = await api('receptie', 'portal-nuki', { action: 'reply', thread: cand });
    const rm = await api('manager', 'portal-nuki', { action: 'reply', thread: cand });
    check('nk', 'reply on a candidate\'s chat: 403 for reception, not for the manager', rs._status === 403 && rm._status !== 403, { rs: rs._status, rm: rm._status });
    check('nk', 'slot city: a cosmetician in her clinic only', NK.slotCity('Arad', 'Timișoara', 'Timișoara') === 'Arad' && NK.slotCity(['Timișoara'], 'Arad', 'Arad') === 'Timișoara' && NK.slotCity(null, 'Arad', '') === 'Arad');
    const d = { free: false, who: [{ id: 'x', name: 'Clientă', phone: '0700000000', treatment: 'Lipo', time: '10:00', session: 2, amount: 900, paid: true, cosmetician: 'C' }] };
    const dc = NK.slotFor(S('cosmetician', 'e-c1'), d), dr = NK.slotFor(S('receptie', 'e-rec'), d);
    check('nk', 'slot for a cosmetician: no phone, amount or paid; reception sees them', !('phone' in dc.who[0]) && !('amount' in dc.who[0]) && !('paid' in dc.who[0]) && dc.who[0].name && dr.who[0].phone && dr.who[0].amount === 900, { dc: dc.who[0], dr: dr.who[0] });
    const g = await NK.guideText(S('cosmetician', 'e-c1'));
    check('nk', 'her map: her role and clinic, no name', /Vorbești cu: Cosmeticiană, clinica Timișoara\./.test(g) && !/Maria|Proba/.test(g) && /programari\.pauza/.test(g) && !/aprobari/.test(g), g.slice(0, 120));
  }

  // map. the portal's map against the portal (qa/nuki-map.cjs)
  {
    const r = cp.spawnSync(process.execPath, [path.join(__dirname, 'nuki-map.cjs')], { encoding: 'utf8' });
    const lines = String(r.stdout || '').split('\n').filter((l) => /^(ok|FAIL) /.test(l));
    lines.forEach((l) => check('map', l.replace(/^(ok|FAIL)\s+/, ''), /^ok/.test(l)));
    check('map', 'qa/nuki-map.cjs ran', r.status === 0 && lines.length >= 8, (r.stderr || '').slice(0, 300));
  }

  // 23. pontaj corrections (the owner, 16.11): the manager adds a missing day and corrects her people's pontaj (never her own,
  // only her clinics), the team asks for a correction, every change keeps its history, the timebank and the 1.500 rule follow
  {
    const as = async (id, role, body) => {
      const r = await fetch('http://127.0.0.1:' + PORT + '/api/portal-attendance', { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieFor(id, role) }, body: JSON.stringify(body) });
      return Object.assign(await r.json().catch(() => ({})), { _status: r.status });
    };
    const D13 = '2026-11-13', D12 = '2026-11-12', D11 = '2026-11-11';
    // a late arrival (10:00 for a 09:00 shift) on Dana's 12th
    const att0 = rd('data/attendance.json', []);
    const late = att0.find((a) => a.employeeId === 'e-c3' && a.date === D12); if (late) late.checkIn = '10:00';
    wr('data/attendance.json', att0);
    const fl0 = await as('e-mgr', 'manager', { action: 'fix_list' });
    const has = (l, k, emp, d) => (l.rows || []).some((r) => r.kind === k && r.employeeId === emp && r.date === d);
    check(23, 'De rezolvat: no departure, a working day with no pontaj, a late arrival, a request', fl0.ok && has(fl0, 'no_out', 'e-c3', D13) && has(fl0, 'missing', 'e-c2', D13) && has(fl0, 'late', 'e-c3', D12) && has(fl0, 'request', 'e-c1', D12),
      (fl0.rows || []).map((r) => r.kind + ' ' + r.employeeId + ' ' + r.date));
    const mrow = (fl0.rows || []).find((r) => r.kind === 'missing' && r.employeeId === 'e-c2' && r.date === D13) || {};
    check(23, 'De rezolvat: the missing day comes with her scheduled hours', mrow.from === '09:00' && mrow.to === '17:00', mrow);
    check(23, 'De rezolvat: never the manager herself, never a weekend off', !(fl0.rows || []).some((r) => r.employeeId === 'e-mgr') && !(fl0.rows || []).some((r) => r.kind === 'missing' && [0, 6].includes(new Date(r.date + 'T12:00:00Z').getUTCDay())));
    check(23, 'De rezolvat: closed to reception and cosmeticians', (await as('e-rec', 'receptie', { action: 'fix_list' }))._status === 403 && (await as('e-c1', 'cosmetician', { action: 'fix_list' }))._status === 403);

    // days worked (the 1.500 rule, the manager's bonus) before and after
    const daysOf = () => {
      const E = rd('data/employees.json', []), S = rd('data/sales.json', []), A = rd('data/attendance.json', []);
      const c = C.cosmeticians(E, S, A, 'Timișoara', MONTH + '-01', TODAY).find((x) => x.id === 'e-c2');
      const m = MP.conditionOf(E, S, A, ['Timișoara', 'Arad'], MONTH, TODAY).people.find((x) => x.id === 'e-c2');
      return { clinic: c && c.days, pay: m && m.days };
    };
    const st0 = await api('admin', 'portal-manager', { action: 'stats' });
    const statDays = (st) => ((st.cities && st.cities['Timișoara'] && st.cities['Timișoara'].team) || []).find((x) => x.id === 'e-c2') || {};
    const before = daysOf(), sd0 = statDays(st0).days;

    const cr = await as('e-mgr', 'manager', { action: 'create', employeeId: 'e-c2', date: D13, checkIn: '09:00', checkOut: '17:30', reason: 'a uitat să ponteze' });
    const ent = cr.entry || {};
    check(23, 'create: a day with no pontaj, by the manager', cr.ok && ent.checkIn === '09:00' && ent.checkOut === '17:30' && ent.location === 'Timișoara', cr);
    check(23, 'create: history (who, when, why, after)', ent.history && ent.history.length === 1 && ent.history[0].by === 'e-mgr' && ent.history[0].kind === 'create' && ent.history[0].reason === 'a uitat să ponteze' && ent.history[0].after.checkOut === '17:30' && !!ent.history[0].at && !!ent.history[0].byName, ent.history);
    const adjC = rd('data/time-adjust.json', []).find((a) => a.attendanceId === ent.id);
    check(23, 'create: the timebank synced (+30 min waiting)', adjC && adjC.status === 'pending' && adjC.minutes === 30, adjC);
    const after = daysOf(), sd1 = statDays(await api('admin', 'portal-manager', { action: 'stats' })).days;
    check(23, 'create: one more day worked in the 1.500 rule and the manager\'s bonus condition, the same in both', after.clinic === before.clinic + 1 && after.pay === before.pay + 1 && after.clinic === after.pay && sd1 === sd0 + 1, { before, after, sd0, sd1 });
    const dup = await as('e-mgr', 'manager', { action: 'create', employeeId: 'e-c2', date: D13, checkIn: '09:00', checkOut: '17:00', reason: 'x' });
    check(23, 'create: a second pontaj for the same day refused', dup._status === 409 && dup.error === 'duplicate_day', dup);
    const fut = await as('e-mgr', 'manager', { action: 'create', employeeId: 'e-c2', date: day(1), checkIn: '09:00', checkOut: '17:00', reason: 'x' });
    check(23, 'create: a day in the future refused', fut._status === 400 && fut.error === 'future_date', fut);
    const own = await as('e-mgr', 'manager', { action: 'create', employeeId: 'e-mgr', date: '2026-11-06', checkIn: '09:00', checkOut: '17:00', reason: 'x' });
    const ownUp = await as('e-mgr', 'manager', { action: 'update', id: (rd('data/attendance.json', []).find((a) => a.employeeId === 'e-mgr') || {}).id, checkIn: '08:00', reason: 'x' });
    check(23, 'the manager\'s own pontaj: refused (create and update)', own._status === 403 && own.error === 'own_request' && ownUp._status === 403, [own, ownUp]);
    const noReason = await as('e-mgr', 'manager', { action: 'create', employeeId: 'e-c2', date: '2026-11-06', checkIn: '09:00', checkOut: '17:00' });
    check(23, 'create: the reason is required', noReason._status === 400 && noReason.error === 'missing_reason', noReason);
    const sat = await as('e-mgr', 'manager', { action: 'create', employeeId: 'e-c2', date: '2026-11-14', checkIn: '10:00', checkOut: '14:00', reason: 'a venit sâmbătă' });
    check(23, 'create: a day off in her schedule asks first, then goes in with the confirmation', sat._status === 409 && sat.error === 'needs_confirm' && sat.why === 'off' &&
      (await as('e-mgr', 'manager', { action: 'create', employeeId: 'e-c2', date: '2026-11-14', checkIn: '10:00', checkOut: '14:00', reason: 'a venit sâmbătă', confirm: true })).ok, sat);
    // a leave on her calendar asks too
    const L0 = rd('data/leave-requests.json', []); L0.push({ id: 'lv-fx', employeeId: 'e-c3', type: 'odihna', startDate: '2026-11-10', endDate: '2026-11-10', workDays: 1, status: 'approved', requestedAt: at('2026-11-01', '10:00') }); wr('data/leave-requests.json', L0);
    const A0 = rd('data/attendance.json', []); wr('data/attendance.json', A0.filter((a) => !(a.employeeId === 'e-c3' && a.date === '2026-11-10')));
    const onLeave = await as('e-mgr', 'manager', { action: 'create', employeeId: 'e-c3', date: '2026-11-10', checkIn: '09:00', checkOut: '17:00', reason: 'x' });
    check(23, 'create: a day of approved leave asks first', onLeave._status === 409 && onLeave.why === 'leave' && !has(await as('e-mgr', 'manager', { action: 'fix_list' }), 'missing', 'e-c3', '2026-11-10'), onLeave);
    const E0 = rd('data/employees.json', []); E0.find((e) => e.id === 'e-mgr').manages = ['Arad']; wr('data/employees.json', E0);
    const other = await as('e-mgr', 'manager', { action: 'create', employeeId: 'e-c1', date: '2026-11-06', checkIn: '09:00', checkOut: '17:00', reason: 'x' });
    const otherReq = await as('e-mgr', 'manager', { action: 'fix_decide', id: 'rq1', decision: 'approve' });
    E0.find((e) => e.id === 'e-mgr').manages = ['Timișoara', 'Arad']; wr('data/employees.json', E0);
    check(23, 'another clinic\'s people: refused (create, decide)', other._status === 403 && otherReq._status === 403, [other, otherReq]);

    // update keeps before → after; the Activitate line says it
    const no13 = rd('data/attendance.json', []).find((a) => a.employeeId === 'e-c3' && a.date === D13);
    const up = await as('e-mgr', 'manager', { action: 'update', id: no13.id, checkOut: '17:15', reason: 'a uitat plecarea' });
    const h = (up.entry && up.entry.history || []).slice(-1)[0] || {};
    check(23, 'update: history before → after, who and why', up.ok && h.kind === 'update' && h.before && h.before.checkOut === null && h.after.checkOut === '17:15' && h.by === 'e-mgr' && h.reason === 'a uitat plecarea', h);
    const acts = rd('data/activity/' + TODAY + '.json', []).filter((l) => l.path === 'portal-attendance');
    check(23, 'Activitate: whose pontaj, the day, before → after', acts.some((l) => l.action === 'update' && /Dana/.test(l.subject) && /13\.11/.test(l.detail) && /plecare - → 17:15/.test(l.detail)) && acts.some((l) => l.action === 'create' && /Elena/.test(l.subject)),
      acts.map((l) => l.action + ': ' + l.subject + ' | ' + l.detail));

    // a request → approved (applied, history, she is told); another → refused (nothing applied, she is told)
    const N = () => rd('data/notifications.json', []);
    const n0 = N().length;
    const rq = await as('e-c2', 'cosmetician', { action: 'fix_request', date: D12, checkIn: '08:30', note: 'am uitat să pontez' });
    const toMgr = N().slice(n0).filter((n) => /CORECTARE PONTAJ/.test(n.title));
    check(23, 'request: sent, to the manager only (not the owner)', rq.ok && toMgr.some((n) => n.employeeId === 'e-mgr') && !toMgr.some((n) => n.employeeId === 'e-adm' || n.employeeId === 'admin'), toMgr.map((n) => n.employeeId));
    check(23, 'request: in De rezolvat', has(await as('e-mgr', 'manager', { action: 'fix_list' }), 'request', 'e-c2', D12));
    check(23, 'request: a day in the future refused', (await as('e-c2', 'cosmetician', { action: 'fix_request', date: day(1), checkIn: '09:00' })).error === 'future_date');
    const ap = await as('e-mgr', 'manager', { action: 'fix_decide', id: rq.request.id, decision: 'approve' });
    const e12 = rd('data/attendance.json', []).find((a) => a.employeeId === 'e-c2' && a.date === D12) || {};
    const lastH = (e12.history || []).slice(-1)[0] || {};
    check(23, 'approve: the times applied, the history kept, the request closed', ap.ok && e12.checkIn === '08:30' && lastH.kind === 'request' && lastH.by === 'e-mgr' && /Cerută de/.test(lastH.reason) &&
      rd('data/attendance-requests.json', []).find((r) => r.id === rq.request.id).status === 'approved', { e12, ap });
    const adj12 = rd('data/time-adjust.json', []).find((a) => a.attendanceId === e12.id);
    check(23, 'approve: the timebank synced', adj12 && adj12.status === 'pending' && adj12.checkIn === '08:30' && adj12.minutes === TB.workedMinutes('08:30', e12.checkOut) - 480, adj12);
    check(23, 'approve: she is told', N().some((n) => n.employeeId === 'e-c2' && /PONTAJ ✅ - 12\.11 corectat/.test(n.title)));
    const rq2 = await as('e-c3', 'cosmetician', { action: 'fix_request', date: D11, checkOut: '18:00', note: 'am plecat mai târziu' });
    const e11 = JSON.stringify(rd('data/attendance.json', []).find((a) => a.employeeId === 'e-c3' && a.date === D11));
    const rj = await as('e-mgr', 'manager', { action: 'fix_decide', id: rq2.request.id, decision: 'reject', note: 'ai plecat la 17' });
    check(23, 'refuse: nothing applied, the note kept, she is told', rj.ok && e11 === JSON.stringify(rd('data/attendance.json', []).find((a) => a.employeeId === 'e-c3' && a.date === D11)) &&
      rj.request.status === 'rejected' && rj.request.decisionNote === 'ai plecat la 17' && N().some((n) => n.employeeId === 'e-c3' && n.tone === 'bad' && /respinsă/.test(n.title) && /17/.test(n.text)), rj);
    check(23, 'decided once', (await as('e-mgr', 'manager', { action: 'fix_decide', id: rq2.request.id, decision: 'approve' }))._status === 409);

    // the manager's own request: to the owner, decided by the owner
    const n1 = N().length;
    const mq = await as('e-mgr', 'manager', { action: 'fix_request', date: D12, checkOut: '17:30', note: 'am rămas la închidere' });
    const toOwner = N().slice(n1);
    check(23, 'the manager\'s own request: to the owner, not to herself', mq.ok && toOwner.some((n) => n.employeeId === 'e-adm') && !toOwner.some((n) => n.employeeId === 'e-mgr'), toOwner.map((n) => n.employeeId));
    const selfDecide = await as('e-mgr', 'manager', { action: 'fix_decide', id: mq.request.id, decision: 'approve' });
    const adminList = await api('admin', 'portal-attendance', { action: 'fix_list' });
    const ownerOk = await api('admin', 'portal-attendance', { action: 'fix_decide', id: mq.request.id, decision: 'approve' });
    check(23, 'her own: not by her, on the owner\'s list, approved by the owner', selfDecide._status === 403 && has(adminList, 'request', 'e-mgr', D12) && ownerOk.ok &&
      (rd('data/attendance.json', []).find((a) => a.employeeId === 'e-mgr' && a.date === D12) || {}).checkOut === '17:30', { selfDecide, ownerOk });

    // the owner gets no alerts for the list: no badge count, nothing in his bell from the team's requests
    const pdM = await api('manager', 'portal-data'), pdA = await api('admin', 'portal-data');
    const ownerBell = N().filter((n) => (n.employeeId === 'e-adm' || n.employeeId === 'admin') && /PONTAJ/.test(n.title));
    check(23, 'the owner: no De rezolvat count, only the manager\'s own request in his bell', pdM.manager && pdM.manager.toFix > 0 && !pdA.manager && ownerBell.length === toOwner.filter((n) => /PONTAJ/.test(n.title)).length, { mgr: pdM.manager, owner: !!pdA.manager, bell: ownerBell.length });
    const fl1 = await as('e-mgr', 'manager', { action: 'fix_list' });
    check(23, 'De rezolvat after the fixes: the added day, the departure and the requests are gone', !has(fl1, 'missing', 'e-c2', D13) && !has(fl1, 'no_out', 'e-c3', D13) && !has(fl1, 'request', 'e-c2', D12) && !has(fl1, 'request', 'e-c3', D11), (fl1.rows || []).map((r) => r.kind + ' ' + r.employeeId + ' ' + r.date));
    const ds = await as('e-mgr', 'manager', { action: 'fix_dismiss', key: 'e-c3|' + D12 + '|late' });
    check(23, '„E corect”: the late arrival leaves the list', ds.ok && !has(await as('e-mgr', 'manager', { action: 'fix_list' }), 'late', 'e-c3', D12));
    check(23, 'pdM.toFix counts the list', (await api('manager', 'portal-data')).manager.toFix === ((await as('e-mgr', 'manager', { action: 'fix_list' })).rows || []).length);
  }

  // 24. the hours expected of a day come from Program echipă from 16.11 (a 10-19 shift is no overtime, a short day is no
  // shortfall, a scheduled Saturday is a working day); no schedule, or before 16.11: the old 8 hours Monday to Friday
  {
    const sch = { weekly: { s1: { location: 'Timișoara', days: { 1: { on: true, from: '10:00', to: '19:00' }, 2: { on: true, from: '09:00', to: '13:00' }, 6: { on: true, from: '09:00', to: '15:00' } } } }, dates: {}, breaks: {} };
    const dd = (id, date, a, b) => TB.dayDiff({ employeeId: id, date, checkIn: a, checkOut: b }, {}, [], sch);
    const mon = dd('s1', '2026-11-16', '10:00', '19:00'), tue = dd('s1', '2026-11-17', '09:00', '13:00'), satD = dd('s1', '2026-11-21', '09:00', '15:00');
    check(24, 'a 10-19 shift worked: no difference', mon.expected === 540 && mon.diff === 0, mon);
    check(24, 'a short day (09-13) worked: no shortfall', tue.expected === 240 && tue.diff === 0, tue);
    check(24, 'a scheduled Saturday: a working day, not all overtime', satD.expected === 360 && satD.diff === 0 && !satD.weekend, satD);
    const wed = dd('s1', '2026-11-18', '09:00', '12:00');
    check(24, 'a day off in her schedule: all of it extra', wed.expected === 0 && wed.diff === 180, wed);
    const none = dd('s2', '2026-11-16', '09:00', '17:00'), noneSat = dd('s2', '2026-11-21', '09:00', '12:00');
    check(24, 'no schedule: 8 hours Monday to Friday, Saturday all extra', none.expected === 480 && none.diff === 0 && noneSat.expected === 0 && noneSat.weekend, { none, noneSat });
    const old = dd('s1', '2026-11-09', '10:00', '19:00');
    check(24, 'before 16.11: the old rule (+60)', old.expected === 480 && old.diff === 60, old);
    // through syncAdjust (the clock-out, a correction): the 10-19 day makes nothing pending
    const mem = { 'data/time-adjust.json': [], 'data/employees.json': [{ id: 's1', role: 'cosmetician' }], 'data/leave-requests.json': [] };
    const store = { readJSON: async (k, d) => (k in mem ? JSON.parse(JSON.stringify(mem[k])) : d), writeJSON: async (k, v) => { mem[k] = v; } };
    const a1 = await TB.syncAdjust({ id: 'z1', employeeId: 's1', date: '2026-11-16', checkIn: '10:00', checkOut: '19:00' }, store, { schedule: sch });
    const a2 = await TB.syncAdjust({ id: 'z2', employeeId: 's1', date: '2026-11-17', checkIn: '09:00', checkOut: '12:00' }, store, { schedule: sch });
    check(24, 'syncAdjust: the 10-19 day pends nothing; an hour short of a short day pends -60', a1 === null && a2 && a2.minutes === -60 && mem['data/time-adjust.json'].length === 1, { a1, a2 });
  }

  // 23. the money audit (16.11): every place that pays, shows or closes a month's commission and salary agrees
  {
    const PAY = require('../api/_lib/payroll'), CMS = require('../api/_lib/commission'), MC = require('../api/_lib/month-close');
    ROLE.cosmetician = 'e-c1';
    const empOf = (id) => rd('data/employees.json', []).find((e) => e.id === id);
    const pay = (id, m) => PAY.monthPay({ emp: empOf(id), month: m, isCurrent: m === MONTH, sales: rd('data/sales.json', []), dues: rd('data/client-dues.json', []), payouts: [], bank: null, attendance: [], appointments: [] });
    const linesU = (id, m, uid) => (pay(id, m).commissionLines || []).filter((l) => l.upsellId === uid);
    const sumL = (ls) => Math.round(ls.reduce((a, l) => a + l.lei, 0) * 100) / 100;
    const dueBy = (saleId) => rd('data/client-dues.json', []).filter((d) => d.saleId === saleId);
    const salesNow = () => rd('data/sales.json', []);
    let nA = 0;
    const appt = (who, date, extra) => { const id = 'au-' + (++nA); wr('data/appointments.json', rd('data/appointments.json', []).concat([Object.assign({ id, date: date || TODAY, time: '10:00', endTime: '11:00', location: 'Timișoara', cosmeticianId: who, clientName: 'Audit ' + id, clientId: 'cl-' + id, treatment: 'Lipo 640', categories: ['corporale'], amount: 300, status: 'confirmata', createdAt: at(day(-3), '10:00') }, extra || {})])); return id; };
    const sell = async (who, value, paid, o) => { const id = appt(who, o && o.date); return Object.assign(await api('receptie', 'portal-sale', { source: 'incasare', appointmentId: id, method: 'cash', performedBy: who, parts: { session: (o && o.session) || 0, upsell: true, upsellValue: value, upsellPaid: paid, upsellWhat: 'Pachet audit ' + id } }), { apptId: id }); };
    const upd = (p, parts, extra) => api('admin', 'portal-incasari', Object.assign({ action: 'update', id: p.entry.id, date: p.entry.date, method: 'cash', performedBy: p.entry.performedBy, categories: ['corporale'], parts }, extra || {}));

    // 1. a payment deleted (or its upsell taken off) after approval: the approved request goes, no commission is left
    const d1 = await sell('e-c1', 2000, 500);
    await api('admin', 'portal-approve', { saleId: d1.upsell.id, decision: 'approve' });
    const c0 = pay('e-c1', MONTH).commission;
    const del = await api('admin', 'portal-incasari', { action: 'delete', id: d1.entry.id });
    check(23, '1 delete after approval: the approved request goes, her commission 20 lei lower (never the whole value)', del.ok && !salesNow().some((s) => s.id === d1.upsell.id) && Math.abs(pay('e-c1', MONTH).commission - (c0 - 20)) < 0.01 && !dueBy(d1.entry.id).length, { del: del.error, was: c0, now: pay('e-c1', MONTH).commission });
    const d2 = await sell('e-c1', 1200, 600);
    await api('admin', 'portal-approve', { saleId: d2.upsell.id, decision: 'approve' });
    const un = await upd(d2, { session: 0, upsell: false, upsellValue: 0, upsellPaid: 0 }, { amount: 300, parts: { session: 300, upsell: false } });
    check(23, '1 the upsell unticked after approval: the request goes too', un.ok && !salesNow().some((s) => s.id === d2.upsell.id) && !linesU('e-c1', MONTH, d2.upsell.id).length, { un: un.error });
    const ghost = { id: 'gh', source: 'comision', origin: 'upsell', incasareId: 'gone', employeeId: 'e-c1', date: TODAY, amount: 3000, status: 'approved', commission: 120 };
    check(23, '1 linesOf: a cash-rule request whose payment is gone brings nothing (no whole-value fallback)', CMS.linesOf(ghost, CMS.context([ghost], [])).length === 0);
    const d3 = await sell('e-c1', 1000, 400);
    const ap3 = rd('data/appointments.json', []); const id3 = appt('e-c1'); ap3.push(Object.assign(rd('data/appointments.json', []).find((a) => a.id === id3), { clientId: 'cl-' + d3.apptId }));
    wr('data/appointments.json', ap3.filter((a, i, l) => l.findIndex((x) => x.id === a.id) === i).map((a) => (a.id === id3 ? Object.assign(a, { clientId: 'cl-' + d3.apptId }) : a)));
    const rest3 = await api('receptie', 'portal-sale', { source: 'incasare', appointmentId: id3, method: 'card', performedBy: 'e-c1', dueId: d3.due.id, parts: { session: 0, upsell: false, duePaid: 300 } });
    const del3 = await api('admin', 'portal-incasari', { action: 'delete', id: d3.entry.id });
    check(23, '1 a payment that started a package others paid into: not deleted (409), the package and its payments stay', rest3.ok && del3._status === 409 && del3.error === 'has_package_payments' && dueBy(d3.entry.id).length === 1, { rest3: rest3.error, del3 });

    // 2. a refund, then a correction of the payment: the package keeps the refund's cut and its closure; sums locked
    const r1 = await sell('e-c2', 2000, 500, { session: 300 });
    await api('manager', 'portal-incasari', { action: 'refund', id: r1.entry.id, scope: 'payment', amount: 200, reason: 'audit', method: 'card' });
    const dA = JSON.stringify(dueBy(r1.entry.id).map((d) => [d.total, d.paid, !!d.closedAt]));
    const mA = await upd(r1, { session: 300, upsell: true, upsellValue: 2000, upsellPaid: 500 }, { method: 'card', note: 'corectat' });
    check(23, '2 after a refund, a method edit: the package keeps the refund cut (total, paid, rest)', mA.ok && JSON.stringify(dueBy(r1.entry.id).map((d) => [d.total, d.paid, !!d.closedAt])) === dA && salesNow().find((s) => s.id === r1.entry.id).note === 'corectat', { mA: mA.error, was: dA, now: dueBy(r1.entry.id) });
    const r2 = await sell('e-c2', 2000, 500, { session: 300 });
    await api('admin', 'portal-incasari', { action: 'refund', id: r2.entry.id, scope: 'package', amount: 100, close: true, reason: 'închis', method: 'card' });
    const mB = await upd(r2, { session: 300, upsell: true, upsellValue: 2000, upsellPaid: 500 }, { method: 'card' });
    const dB = dueBy(r2.entry.id)[0];
    check(23, '2 a package a refund closed stays closed after a method edit (no rest comes back)', mB.ok && dB && Math.max(0, dB.total - dB.paid) === 0 && !!dB.closedAt, { mB: mB.error, dB });
    const mC = await upd(r2, { session: 350, upsell: true, upsellValue: 2000, upsellPaid: 500 });
    const mD = await upd(r2, { session: 300, upsell: true, upsellValue: 2400, upsellPaid: 500 });
    check(23, '2 the sums of a refunded payment cannot change (409 has_refunds)', mC._status === 409 && mC.error === 'has_refunds' && mD._status === 409, { mC, mD });

    // 2b. an advance given back without closing: the package keeps its value („plătit 0 din 3.000, rest 3.000”); paid later in
    // full, the commission is 4% of the 3.000 that stayed in (the money given back no longer fills the cap)
    const k1 = await sell('e-c1', 3000, 1000);
    await api('admin', 'portal-approve', { saleId: k1.upsell.id, decision: 'approve' });
    const kr = await api('admin', 'portal-incasari', { action: 'refund', id: k1.entry.id, scope: 'payment', amount: 1000, reason: 'audit', method: 'cash' });
    const kd = dueBy(k1.entry.id)[0];
    check(23, '8 an advance of 1.000 refunded, not closed: plătit 0 din 3.000, rest 3.000', kr.ok && kd.total === 3000 && kd.paid === 0 && !kd.closedAt, { kr: kr.error, kd });
    const idk = appt('e-c1'); const apk = rd('data/appointments.json', []); apk.find((a) => a.id === idk).clientId = 'cl-' + k1.apptId; wr('data/appointments.json', apk);
    const kp = await api('receptie', 'portal-sale', { source: 'incasare', appointmentId: idk, method: 'card', performedBy: 'e-c1', dueId: kd.id, parts: { session: 0, upsell: false, duePaid: 3000 } });
    check(23, '8 then paid 3.000: her commission on it is 120 (4% of what stayed in), the package closed', kp.ok && sumL(linesU('e-c1', MONTH, k1.upsell.id)) === 120 && !!dueBy(k1.entry.id)[0].closedAt, { kp: kp.error, l: linesU('e-c1', MONTH, k1.upsell.id) });
    const kc = await sell('e-c1', 1000, 1000);
    const kcl = await api('admin', 'portal-incasari', { action: 'refund', id: kc.entry.id, scope: 'payment', amount: 1000, close: true, reason: 'nu mai vine', method: 'cash' });
    check(23, '8 a package paid in full, all of it given back and closed: nothing left to collect', kcl.ok && !dueBy(kc.entry.id).some((d) => d.total - d.paid > 0.005), dueBy(kc.entry.id));

    // 3. back-dated money: a visit of a month before is paid today (the visit's day kept); refunds only this month
    const prevM = new Date(Date.UTC(+MONTH.slice(0, 4), +MONTH.slice(5, 7) - 2, 15)).toISOString().slice(0, 10);
    const b1 = await sell('e-c2', 1000, 500, { date: prevM });
    check(23, '3 a visit from last month paid now: dated today, the visit day kept, the upsell dated today', b1.ok && b1.entry.date === TODAY && b1.entry.visitDate === prevM && b1.upsell.date === TODAY, { err: b1.error, e: b1.entry && [b1.entry.date, b1.entry.visitDate] });
    const rOld = await api('admin', 'portal-incasari', { action: 'refund', id: b1.entry.id, amount: 10, reason: 'x', date: prevM });
    check(23, '3 a refund dated last month: refused', rOld._status === 400 && rOld.error === 'invalid_date', rOld);
    const sO = salesNow(); sO.push({ id: 'old-pay', source: 'incasare', employeeId: 'e-mgr', performedBy: 'e-c2', clientId: 'cl-old', client: 'Veche', date: prevM, location: 'Timișoara', categories: ['corporale'], treatment: 'Lipo 640', amount: 400, upsell: 0, method: 'cash', status: 'recorded', createdAt: prevM + 'T10:00:00Z' }); wr('data/sales.json', sO);
    const eOld = await api('admin', 'portal-incasari', { action: 'update', id: 'old-pay', date: prevM, method: 'cash', performedBy: 'e-c2', amount: 450, categories: ['corporale'] });
    await new Promise((r) => setTimeout(r, 150));
    const actOld = rd('data/activity/' + TODAY + '.json', []).filter((x) => x.path === 'portal-incasari' && x.action === 'update');
    check(23, '3 a payment of last month corrected: the answer names the closed month, Activitate notes it', eOld.ok && eOld.closedMonth && actOld.some((x) => /închisă/.test(x.detail || '')), { e: eOld.closedMonth, act: actOld.slice(-1) });

    // 4. the salary by date: a raise never rewrites the months before; the month it starts is paid by days
    const Em = rd('data/employees.json', []); const mg = Em.find((e) => e.id === 'e-mgr'); Object.assign(mg, { netSalary: 3000, netSalaryFrom: '2026-09' }); delete mg.salaryHistory; wr('data/employees.json', Em);
    check(23, '4 migration: an old record reads as one salary from its first month', JSON.stringify(PAY.salaryHistoryOf(empOf('e-mgr'))) === JSON.stringify([{ from: '2026-09-01', lei: 3000 }]) && pay('e-mgr', '2026-10').base === 3000 && pay('e-mgr', '2026-08').base === 0);
    const raise = await api('admin', 'portal-employees', { action: 'update_details', employeeId: 'e-mgr', name: mg.name, location: mg.location, role: 'manager', netSalary: 4500, netSalaryFromDate: MONTH + '-16' });
    const dim = new Date(Date.UTC(+MONTH.slice(0, 4), +MONTH.slice(5, 7), 0)).getUTCDate();
    const want = Math.round(3000 * 15 / dim + 4500 * (dim - 15) / dim);
    check(23, '4 a raise from the 16th: October stays 3.000, this month by days, the history kept', raise.ok && pay('e-mgr', '2026-10').base === 3000 && pay('e-mgr', MONTH).base === want && (empOf('e-mgr').salaryHistory || []).length === 2, { raise: raise.error, oct: pay('e-mgr', '2026-10').base, now: pay('e-mgr', MONTH).base, want });
    const MPc = require('../api/_lib/manager-pay'), EXc = require('../api/_lib/expenses');
    const nextM = new Date(Date.UTC(+MONTH.slice(0, 4), +MONTH.slice(5, 7), 1)).toISOString().slice(0, 7);
    const trk = EXc.tracker(await MPc.loadCtx(require('../api/_lib/store').readJSON), nextM);
    const salRow = trk.rows.find((r) => r.key === 'sal:e-mgr'), taxP = trk.rows.find((r) => r.key === 'taxsal');
    const taxMe = taxP && taxP.calc && taxP.calc.people.find((x) => x.id === 'e-mgr');
    check(23, '4 Plăți and the salary taxes use the month\'s salary by days', salRow && salRow.base === want && taxMe && taxMe.gross > 0 && require('../api/_lib/ro-salary-tax').personMonth({ baseNet: want, extraNet: Math.max(0, salRow.lei - want), month: MONTH, grossStored: undefined }).state === taxMe.total, { row: salRow && salRow.base, want, tax: taxMe });
    const pd = await api('admin', 'portal-data');
    const pe = pd.admin.employees.find((e) => e.id === 'e-mgr');
    check(23, '4 Echipa gets the salary in force today and the history', pe && pe.netSalary === (TODAY >= MONTH + '-16' ? 4500 : 3000) && pe.salaryHistory.length === 2, pe && [pe.netSalary, pe.salaryHistory]);

    // 5. the package's value raised after approval: the commission follows (4% of what comes in, up to the new value)
    const v1 = await sell('e-c1', 1000, 500);
    await api('admin', 'portal-approve', { saleId: v1.upsell.id, decision: 'approve' });
    const vu = await upd(v1, { session: 0, upsell: true, upsellValue: 2000, upsellPaid: 500, upsellWhat: 'Pachet mărit' });
    const tc = (pay('e-c1', MONTH).toCome || []).find((t) => t.upsellId === v1.upsell.id);
    check(23, '5 raised to 2.000 after approval: the request follows (2.000), still to come 1.500 → 60 lei', vu.ok && salesNow().find((s) => s.id === v1.upsell.id).amount === 2000 && tc && tc.rest === 1500 && tc.lei === 60, { vu: vu.error, tc });
    const id5 = appt('e-c1'); const ap5 = rd('data/appointments.json', []); ap5.find((a) => a.id === id5).clientId = 'cl-' + v1.apptId; wr('data/appointments.json', ap5);
    const n0 = rd('data/notifications.json', []).length;
    const p5 = await api('receptie', 'portal-sale', { source: 'incasare', appointmentId: id5, method: 'card', performedBy: 'e-c1', dueId: v1.due.id, parts: { session: 0, upsell: false, duePaid: 1500 } });
    const bell5 = rd('data/notifications.json', []).slice(n0).filter((n) => n.employeeId === 'e-c1' && /COMISION ✅/.test(n.title));
    check(23, '5 the rest paid: 60 lei more (80 in all = 4% of 2.000), the bell says the same 60', p5.ok && sumL(linesU('e-c1', MONTH, v1.upsell.id)) === 80 && bell5.length === 1 && /\+60 lei/.test(bell5[0].title), { err: p5.error, l: linesU('e-c1', MONTH, v1.upsell.id), bell: bell5.map((n) => n.title) });

    // 6. every place reads the same commission as Salariu
    const E6 = rd('data/employees.json', []); E6.find((e) => e.id === 'e-c1').goals = [{ title: 'Comision', metric: 'comision_aprobat_luna', target: 500, reward: 100 }]; wr('data/employees.json', E6);
    const pc = await api('cosmetician', 'portal-data');
    const pa = await api('admin', 'portal-data');
    const row = pa.admin.payroll.find((x) => x.id === 'e-c1'), mine = pc.salary.months[0];
    const goal = pc.myGoals.find((g) => g.metric === 'comision_aprobat_luna');
    const tags = pa.admin.allSales.filter((s) => s.employeeId === 'e-c1' && s.status === 'approved' && s.cash).reduce((a, s) => a + s.cash.lei, 0);
    check(23, '6 Salariu, Echipa (Salarii, Vânzări), the Panou goal: one commission', row.commission === mine.commission && Math.abs(goal.current - (mine.commission + mine.manual)) < 0.01, { row: row.commission, mine: mine.commission, goal: goal && goal.current });
    check(23, '6 the tags of Aprobări (what each upsell brought) are its lines, never the whole value', pa.admin.allSales.filter((s) => s.employeeId === 'e-c1' && s.status === 'approved' && s.cash && s.cash.rule === 'cash').every((s) => Math.abs(s.cash.lei - CMS.linesOf(s, CMS.context(salesNow(), rd('data/client-dues.json', []), rd('data/employees.json', []))).reduce((a, l) => a + l.lei, 0)) < 0.01) && tags > 0);
    const t6 = await sell('e-c1', 2000, 500);
    check(23, '6 the payment answers with the commission as it comes: 20 now, 60 at the rest (the toast)', t6.commission && t6.commission.now === 20 && t6.commission.later === 60, t6.commission);

    // 7. the manager's final bonus: Cheltuieli shows it apart (a memo), Salarii counts it
    const fins = rd('data/manager-bonus.json', {}); fins['e-mgr|' + MONTH] = { lei: 777, at: new Date().toISOString(), by: 'e-adm' }; wr('data/manager-bonus.json', fins);
    const cv = await api('admin', 'portal-salariu', null, 'view=costs&month=' + MONTH);
    const pr7 = (await api('admin', 'portal-data')).admin.payroll.find((x) => x.id === 'e-mgr');
    check(23, '7 the final bonus: in the manager\'s pay (Salarii), in Cheltuieli as its own memo (bonusFinal), not in the costs', cv.bonusFinal === 777 && pr7.managerBonus === 777 && !cv.costs.rows.some((r) => r.lei === 777), { cv: cv.bonusFinal, pr: pr7 && pr7.managerBonus });
    delete fins['e-mgr|' + MONTH]; wr('data/manager-bonus.json', fins);

    // 8. KPI „rest de încasat”: a package without its clinic takes the one of the payment that started it
    const k8a = await api('admin', 'kpi', null, 'period=month');
    const dd = rd('data/client-dues.json', []); const nl = dd.find((d) => d.saleId === t6.entry.id); delete nl.location; wr('data/client-dues.json', dd);
    const k8 = await api('admin', 'kpi', null, 'period=month');
    const list8 = await api('admin', 'portal-incasari', { action: 'dues' });
    const tmRest = list8.dues.filter((d) => !d.location || d.location === 'Timișoara').reduce((a, d) => a + d.rest, 0);
    check(23, '8 KPI rest de încasat: a package without a stored clinic still counts, the same as Rest de plată', k8.clinic['Timișoara'].dues.rest === k8a.clinic['Timișoara'].dues.rest && Math.abs(k8.clinic['Timișoara'].dues.rest - tmRest) < 0.01, { before: k8a.clinic['Timișoara'].dues, after: k8.clinic['Timișoara'].dues, list: tmRest });

    // 9. a waiting upsell moved to someone who can't earn commission: the request goes
    const w9 = await sell('e-c1', 900, 900);
    const u9 = await api('admin', 'portal-incasari', { action: 'update', id: w9.entry.id, date: w9.entry.date, method: 'cash', performedBy: 'e-rec', categories: ['corporale'], parts: { session: 0, upsell: true, upsellValue: 900, upsellPaid: 900 } });
    check(23, '9 a waiting upsell moved to reception: no request (the same rule as at payment)', u9.ok && !salesNow().some((s) => s.source === 'comision' && s.incasareId === w9.entry.id), { u9: u9.error });

    // 10. one package per payment: a correction never starts a second one
    const s10 = salesNow(); const pk = s10.find((s) => s.id === t6.entry.id); delete pk.packageTotal; wr('data/sales.json', s10);
    await upd(t6, { session: 0, upsell: true, upsellValue: 2000, upsellPaid: 500 }, { method: 'card' });
    check(23, '10 a correction of a payment without packageTotal: still one package', dueBy(t6.entry.id).length === 1, dueBy(t6.entry.id).length);

    // a refund that cuts her commission: she hears it, short, without who made it
    await api('admin', 'portal-approve', { saleId: t6.upsell.id, decision: 'approve' });
    const nr = rd('data/notifications.json', []).length;
    const rf = await api('manager', 'portal-incasari', { action: 'refund', id: t6.entry.id, amount: 100, reason: 'audit', method: 'card' });
    const cut = rd('data/notifications.json', []).slice(nr).filter((n) => n.employeeId === 'e-c1');
    check(23, 'refund: „Comision -4 lei: rambursare pachet …” to her, no name of who did it', rf.ok && cut.length === 1 && /^Comision -4 lei: rambursare pachet Pachet audit/.test(cut[0].title) && !/Ioana|Proba|Constantinescu/.test(cut[0].title + cut[0].text), cut);
    await api('manager', 'portal-incasari', { action: 'refund_undo', id: rf.refund && rf.refund.id });

    // leaving: nothing after her last day, what she earned before stays
    const L1 = await sell('e-c1', 2000, 500);
    await api('admin', 'portal-approve', { saleId: L1.upsell.id, decision: 'approve' });
    const EL = rd('data/employees.json', []); const c1 = EL.find((e) => e.id === 'e-c1'); Object.assign(c1, { active: false, leftAt: TODAY }); wr('data/employees.json', EL);
    const sl = salesNow(); sl.push({ id: 'after-left', source: 'incasare', employeeId: 'e-mgr', performedBy: 'e-c2', clientId: 'cl-' + L1.apptId, client: 'x', date: day(1), location: 'Timișoara', categories: ['corporale'], treatment: 'Lipo 640', amount: 500, upsell: 0, parts: { session: 0, upsell: 0, due: 500 }, dueId: L1.due.id, toDue: 500, method: 'card', status: 'recorded', createdAt: new Date().toISOString() });
    sl.push({ id: 'after-left-r', source: 'incasare', kind: 'refund', refundOf: L1.entry.id, employeeId: 'e-adm', performedBy: 'e-c1', date: day(1), amount: -100, from: [{ saleId: L1.entry.id, key: 'd:' + L1.due.id, dueId: L1.due.id, upsellId: L1.upsell.id, lei: 100 }], dues: [], restCut: [], location: 'Timișoara', method: 'card', status: 'recorded', createdAt: new Date().toISOString() });
    wr('data/sales.json', sl);
    const dl = rd('data/client-dues.json', []); const dL = dl.find((d) => d.id === L1.due.id); dL.payments.push({ saleId: 'after-left', amount: 500, at: new Date().toISOString() }); dL.paid += 500; wr('data/client-dues.json', dl);
    const lL = CMS.linesOf(salesNow().find((s) => s.id === L1.upsell.id), CMS.context(salesNow(), rd('data/client-dues.json', []), rd('data/employees.json', [])));
    check(23, 'leaving: her 20 lei up to her last day stay, the payment and the refund after it bring her nothing', lL.length === 1 && lL[0].lei === 20 && lL[0].date === TODAY, lL);
    const cAll = await api('admin', 'portal-salariu', null, 'view=costs&month=' + MONTH);
    const rowL = (await api('admin', 'portal-data')).admin.payroll.find((x) => x.id === 'e-c1');
    check(23, 'leaving: Salarii shows her month with what she earned, nothing to come', rowL && rowL.commission === pay('e-c1', MONTH).commission && !(rowL.toCome || []).length && cAll.ok, rowL && [rowL.commission, rowL.toCome]);
    Object.assign(c1, { active: true }); delete c1.leftAt; wr('data/employees.json', EL);

    // the game's profit: the real month costs (Cheltuieli), no business figure in the code
    const G = require('../api/_lib/game');
    const src = fs.readFileSync(path.join(__dirname, '..', 'api', '_lib', 'game.js'), 'utf8');
    check(23, 'game: no costs written in the code (rents, accounting, leasing)', G.COSTS === undefined && !/rent:\s*\{|leasing:\s*\d|accounting:\s*\d/.test(src));
    const costs = { months: { [MONTH]: { savedAt: new Date().toISOString(), eurRate: 5, lines: { credits: 1000, rentTm: 100, rentAr: 50, laser: 0, accounting: 300, salaries: null, claude: 0 }, over: {} } } };
    const M0 = require('../api/_lib/kpi').model({ offers: [], leads: [], appointments: [], sales: [], clients: [], conversations: [], now: Date.now() });
    const g1 = G.build({ M: M0, employees: rd('data/employees.json', []), sales: [], dues: [], attendance: [], appointments: [], costs, exp: null, eurRate: 5 });
    const fx = g1.state.engine.fixed, shareNow = g1.state.months.slice(-1)[0].share;
    check(23, 'game: the month\'s fixed costs are Cheltuieli\'s lines (rents at the euro, credits, accounting)', Math.abs(fx - (1000 + 500 + 250 + 300) * shareNow) < 1 && g1.state.engine.costsKnown === true, { fx, shareNow });

    // a closed month changed: the admin hears it once a day, with what changed
    const ex = rd('data/expense-tracker.json', null) || { v: 1, months: {} }; ex.months = ex.months || {};
    ex.months[MONTH] = Object.assign({}, ex.months[MONTH], { parts: Object.assign({}, (ex.months[MONTH] || {}).parts, { 'sal:e-c2': [{ id: 'x1', date: TODAY, lei: 100 }] }) });
    wr('data/expense-tracker.json', ex);
    const prevMonth = prevM.slice(0, 7);
    check(23, 'month close: last month is closed once its salaries are marked paid', await MC.isClosed(require('../api/_lib/store').readJSON, prevMonth));
    const nc = rd('data/notifications.json', []).length;
    await api('admin', 'portal-incasari', { action: 'update', id: 'old-pay', date: prevM, method: 'cash', performedBy: 'e-c2', amount: 470, categories: ['corporale'] });
    await api('admin', 'portal-incasari', { action: 'update', id: 'old-pay', date: prevM, method: 'cash', performedBy: 'e-c2', amount: 480, categories: ['corporale'] });
    const closeN = rd('data/notifications.json', []).filter((n) => /S-A SCHIMBAT/.test(n.title || '') && String(n.tag || '').startsWith('close-' + prevMonth));
    const closeDoc = rd(MC.KEY, {})[prevMonth];
    check(23, 'month close: several changes, one notice per admin (what changed), all of them kept', nc >= 0 && closeN.length >= 1 && new Set(closeN.map((n) => n.employeeId)).size === closeN.length && /Încasare corectată/.test(closeN[0].text) && closeDoc && closeDoc.items.length >= 2, { n: closeN.map((n) => [n.employeeId, n.title]), doc: closeDoc });
  }

  // 25. roles, access, notifications (the owner, 16.11): a cosmetician never sees a colleague's split; the owner hears only
  // what he decides himself (a clinic with no manager), everything else reaches the manager and reception; reception is one
  // desk for both clinics; the deep links; her break taken away is told; no titles or names saying whom to go to
  {
    ROLE.cosmetician = 'e-c1';
    const store = require('../api/_lib/store'), N = require('../api/_lib/notify'), NK = () => rd('data/notifications.json', []);
    const cd = await api('cosmetician', 'portal-data', null, '');
    const others = (cd.incasari || []).filter((s) => s.performedBy !== 'e-c1'), hers = (cd.incasari || []).filter((s) => s.performedBy === 'e-c1');
    check(25, 'Încasări (cosmetician): her rows whole, a colleague\'s without who or the parts', hers.length && hers.every((s) => s.performedByName && s.performedByName !== '-') && others.length &&
      others.every((s) => !s.performedBy && s.performedByName === '-' && !s.parts && !/Proba/.test(JSON.stringify(s))), { hers: hers.length, others: others.slice(0, 1) });
    const ad = await api('admin', 'portal-data', null, '');
    check(25, 'dead fields: no month total for the team, no admin in the race', cd.companyGoal && cd.companyGoal.current === undefined && typeof ad.companyGoal.current === 'number' &&
      !(cd.raceBonus.leaderboard || []).some((x) => x.employeeId === 'e-adm' || x.employeeId === 'admin'), { cg: cd.companyGoal, lb: cd.raceBonus.leaderboard });
    const du = await api('cosmetician', 'portal-incasari', { action: 'dues', id: '-' });
    const ref = await api('cosmetician', 'portal-incasari', { action: 'refund_preview', id: 'x' });
    check(25, 'Rest de plată (cosmetician): read, her clinic only; still no refunds', du._status === 200 && Array.isArray(du.dues) && du.dues.every((d) => d.location === 'Timișoara') && ref._status === 403, { st: du._status, n: (du.dues || []).length, ref: ref._status });

    // who hears the clinic's day: reception (both clinics) and the clinic's manager; the owner only where there is none
    const both = await N.deskIds(store, 'Arad');
    const E = rd('data/employees.json', []); E.find((e) => e.id === 'e-mgr').manages = ['Timișoara']; wr('data/employees.json', E);
    const bare = await N.deskIds(store, 'Arad'), tm = await N.deskIds(store, 'Timișoara');
    delete E.find((e) => e.id === 'e-mgr').manages; wr('data/employees.json', E);
    check(25, 'deskIds: reception and the manager, the owner only for a clinic with no manager', both.includes('e-rec') && both.includes('e-mgr') && !both.includes('admin') && !both.includes('e-adm') &&
      bare.includes('admin') && bare.includes('e-rec') && !bare.includes('e-mgr') && tm.includes('e-rec') && !tm.includes('admin'), { both, bare, tm });
    const sc = NK().filter((n) => n.tag === 'site-cancel-fx-site').map((n) => n.employeeId);
    check(25, 'a site booking cancelled (Arad): reception and the manager, not the owner', sc.includes('e-rec') && sc.includes('e-mgr') && !sc.includes('admin') && !sc.includes('e-adm'), sc);
    const src = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    check(25, 'pushes per message, undelivered, waiting, site, reminders: through deskIds, never [\'admin\'] first',
      ['api/webhook-whatsapp.js', 'api/_lib/social-inbox.js', 'api/_lib/site-confirm.js', 'api/_lib/reminders.js', 'api/_lib/wa-waiting.js'].every((f) => /deskIds\(/.test(src(f))) &&
      !/\['admin'\]\.concat/.test(src('api/webhook-whatsapp.js') + src('api/_lib/social-inbox.js') + src('api/_lib/site-confirm.js') + src('api/_lib/reminders.js')) && !/adminIds/.test(src('api/_lib/wa-waiting.js')));
    // the morning: with a manager on both clinics the owner gets only his own decisions (the manager's own requests)
    const team0 = await require('../api/_lib/roles').teamOf({ role: 'manager', employeeId: 'e-mgr' }, store.readJSON, rd('data/employees.json', []));
    const ownPt = rd('data/time-adjust.json', []).filter((a) => a.status === 'pending' && !team0.has(a.employeeId)).length;
    const ownLv = rd('data/leave-requests.json', []).filter((a) => a.status === 'pending' && !team0.has(a.employeeId)).length;
    await require('../api/_lib/followups').morning({ force: true });
    const fu = NK().filter((n) => /^fu-/.test(n.tag || ''));
    const own = fu.filter((n) => n.employeeId === 'admin' || n.employeeId === 'e-adm'), mg = fu.filter((n) => n.employeeId === 'e-mgr');
    check(25, 'the morning: the owner only what he decides (the manager\'s pontaj), the manager the rest', own.every((n) => /^fu-cereri-/.test(n.tag)) && own.some((n) => /^fu-cereri-/.test(n.tag)) && new RegExp('^' + ownPt + ' pontaj' + (ownLv ? ', ' + ownLv + ' concedi' : '')).test((own[0] || {}).text || '') && mg.length > 0,
      { own: own.map((n) => n.tag + ' ' + n.text), ownPt, ownLv, mg: mg.map((n) => n.tag) });
    // deep links
    const fb = await api('manager', 'portal-manager', { action: 'feedback', city: 'Timișoara', level: 'potrivit', quality: 'ok', reasons: [], details: '' });
    const fbn = NK().filter((n) => /^mgr-fb-/.test(n.tag || '') && n.employeeId === 'admin');
    check(25, 'deep links: the manager\'s notices open her page there, a candidate opens Angajări', fb.ok && fbn.length && fbn.every((n) => n.go === 'manager/rapoarte') &&
      /go: 'manager\/casa', tag: 'mgr-close-'/.test(src('api/portal-manager.js')) && /go: 'manager\/rapoarte', tag: 'mgr-rep-'/.test(src('api/portal-manager.js')) &&
      /go: 'pipeline\/angajari'/.test(src('api/_lib/fb-leads.js')) && !/go: 'angajati'/.test(src('api/_lib/fb-leads.js')) && !/data-pane="costuri"/.test(src('portal-admin.js')), fbn.map((n) => n.go));
    check(25, 'the bell: approval, info, leave, break grouped, the important ones pop', /approval: 'shield'/.test(src('portal-notif.js')) && /const isAsk = /.test(src('portal-notif.js')) && /n\.kind === 'break'/.test(src('portal-notif.js')) && /items\(\)\.filter\(pops\)/.test(src('portal-notif.js')));

    // her break: „Fără pauză azi” and a booking that takes it are told, today only, with the move's tag
    const T = require('../api/_lib/team-schedule');
    const todays = () => rd('data/appointments.json', []).filter((a) => a.date === TODAY);
    // her break put on a free half hour first (that move is told too), then a client booked right there, without moving it
    const free = T.breakSlots(await T.load(), 'e-c1', TODAY, { appts: todays() }).filter((x) => x.free);
    const at1 = free.length ? free[Math.floor(free.length / 2)] : null;
    if (at1) {
      const set = await api('manager', 'portal-schedule', { action: 'break_set', date: TODAY, employeeId: 'e-c1', from: at1.from });
      const mv = NK().filter((n) => n.employeeId === 'e-c1' && n.tag === 'break-' + TODAY + '-' + at1.from);
      await api('receptie', 'portal-appointments', { action: 'create', date: TODAY, time: at1.from, endTime: at1.to, location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Peste Pauza Azi', clientPhone: '0755000999', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'programata' });
      const t1 = NK().filter((n) => n.employeeId === 'e-c1' && n.tag === 'break-' + TODAY + '-off');
      check(25, 'a booking on her break today, not moving it: „Azi nu ai pauză” (the move before it told too)', set.ok && mv.length === 1 && t1.length === 1 && t1[0].text === 'Azi nu ai pauză.' && t1[0].kind === 'break', { set: set.error, mv: mv.length, t1 });
    } else check(25, 'a booking on her break today (no free half hour today: skipped)', true);
    const off = await api('manager', 'portal-schedule', { action: 'break_off', date: TODAY, employeeId: 'e-c3' });
    const t2 = NK().filter((n) => n.employeeId === 'e-c3' && n.tag === 'break-' + TODAY + '-off');
    check(25, '„Fără pauză azi”: she hears it', off.ok ? t2.length === 1 : off.error === 'no_break' || off.error === 'not_working', { off, t2 });
    await api('manager', 'portal-schedule', { action: 'break_reset', date: TODAY, employeeId: 'e-c3' });
    await api('manager', 'portal-schedule', { action: 'break_reset', date: TODAY, employeeId: 'e-c1' });

    // texts the team reads: no title and no name saying whom to go to (CLAUDE.md, 16.11)
    const lit = (f) => src(f).split('\n').filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\/\/ .*$/, '')).join('\n');
    const team = ['portal-manager.js', 'portal-money.js', 'portal-pipeline.js', 'portal-legal.js', 'portal-kit.js', 'portal-calendar.js', 'api/portal-legal.js', 'api/portal-employees.js', 'api/portal-sale.js', 'portal-regulament.js', 'api/portal-regulament.js', 'api/_lib/rules.js', 'api/_lib/package-next.js'];
    const hits = team.filter((f) => /['"][^'"\n]*(George|[Aa]dminul|de admin\b|[Mm]anagerul)[^'"\n]*['"]/.test(lit(f)));
    check(25, 'no „George”, „adminul”, „de admin” in the team\'s texts', hits.length === 0, hits);
    check(25, 'Cheltuieli, not „Costuri lunare”', !/Costuri lunare/.test(lit('api/portal-plati.js') + lit('api/_lib/activity.js')));
  }

  // TIME (16.11): leave and days off leave bookings to be given away, the cosmetician marks her visits, a move keeps its
  // no-show, the desk's breaks and leave rows, the other city, the blocked time, the open day, the half hour, who sees what
  {
    ROLE.cosmetician = 'e-c1';
    const C = require('../api/_lib/clinic'), TC = require('../api/_lib/time-care'), Bk = require('../api/_lib/booking'), store = require('../api/_lib/store');
    const wd = (n) => { let d = day(n); while ([0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) d = C.addDay(d, 1); return d; };
    const A = () => rd('data/appointments.json', []);
    const row = (id) => A().find((a) => a.id === id) || null;
    const book = (o) => api('receptie', 'portal-appointments', Object.assign({ action: 'create', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'programata', force: true, clientPhone: '07' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0') }, o));
    const notes = (id, re) => rd('data/notifications.json', []).filter((n) => n.employeeId === id && re.test((n.title || '') + ' ' + (n.text || '')));

    // 1. an approved leave: her bookings those days come back in the answer, in the Calendar's orphans („concediu”), the
    // desk hears it, their reminders wait; „Mută la …” gives one to a free colleague
    const D1 = wd(30);
    wr('data/appointments.json', A().filter((a) => a.date !== D1));
    const b1 = await book({ date: D1, time: '10:00', endTime: '11:00', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'Concediu Proba' });
    const L1 = rd('data/leave-requests.json', []); L1.push({ id: 'lvT1', employeeId: 'e-c3', type: 'odihna', startDate: D1, endDate: D1, workDays: 1, reason: '', status: 'pending', requestedAt: at(TODAY, '08:00'), decidedAt: '', decidedBy: '', rejectionNote: '', pdfBlobPath: '' }); wr('data/leave-requests.json', L1);
    const ap1 = await api('manager', 'portal-leave', { action: 'decide', id: 'lvT1', decision: 'approved' });
    check('T1', 'leave approved: her booking that day in the answer („rămân fără cosmeticiană”)', ap1.ok && (ap1.affected || []).some((x) => x.id === b1.appointment.id), { err: ap1.error, aff: ap1.affected });
    let orph = await api('receptie', 'portal-appointments', { action: 'orphans' });
    check('T1', 'Calendar: listed as left without a cosmetician, why „concediu”', (orph.appointments || []).some((x) => x.id === b1.appointment.id && x.orphanWhy === 'concediu'), (orph.appointments || []).map((x) => x.orphanWhy));
    check('T1', 'the desk hears it (bell and phone)', notes('e-rec', /FĂRĂ COSMETICIANĂ/).length >= 1, rd('data/notifications.json', []).filter((n) => n.employeeId === 'e-rec').slice(-2));
    check('T1', 'her client reminders wait', (await TC.held(row(b1.appointment.id), A(), store.readJSON)) === 'concediu');
    await api('admin', 'portal-schedule', { action: 'save_date', date: D1, employeeId: 'e-c1', entry: { on: true, from: '09:00', to: '17:00', location: 'Arad' } });
    orph = await api('receptie', 'portal-appointments', { action: 'orphans' });
    const o1 = (orph.appointments || []).find((x) => x.id === b1.appointment.id);
    check('T1', '„Mută la …”: the colleague working there that day, free then', o1 && (o1.free || []).some((p) => p.id === 'e-c1'), o1 && o1.free);
    const rs = await api('receptie', 'portal-appointments', { action: 'reassign', id: b1.appointment.id, cosmeticianId: 'e-c1' });
    orph = await api('receptie', 'portal-appointments', { action: 'orphans' });
    check('T1', 'given to her: off the list, the reminders go again', rs.ok && row(b1.appointment.id).cosmeticianId === 'e-c1' && !(orph.appointments || []).some((x) => x.id === b1.appointment.id) && (await TC.held(row(b1.appointment.id), A(), store.readJSON)) === '', rs.error);
    // a day taken off in Program echipă: the same, why „zi liberă”; she works it again: the mark goes
    const D1b = wd(31);
    wr('data/appointments.json', A().filter((a) => a.date !== D1b));
    const b1b = await book({ date: D1b, time: '12:00', endTime: '13:00', location: 'Timișoara', cosmeticianId: 'e-c2', clientName: 'Zi Libera Proba' });
    const sv = await api('admin', 'portal-schedule', { action: 'save_date', date: D1b, employeeId: 'e-c2', entry: { on: false } });
    orph = await api('receptie', 'portal-appointments', { action: 'orphans' });
    check('T1', 'a day taken off: her booking in the answer and in the orphans („zi liberă”)', (sv.affected || []).some((x) => x.id === b1b.appointment.id) && (orph.appointments || []).some((x) => x.id === b1b.appointment.id && x.orphanWhy === 'zi liberă'), { aff: sv.affected, err: sv.error });
    await api('admin', 'portal-schedule', { action: 'save_date', date: D1b, employeeId: 'e-c2', entry: null });
    orph = await api('receptie', 'portal-appointments', { action: 'orphans' });
    check('T1', 'she works it again: the mark goes', !row(b1b.appointment.id).offShift && !(orph.appointments || []).some((x) => x.id === b1b.appointment.id));

    // 2. she marks HER visit: „Finalizată” (a package session) or „Nu a venit”; only hers, only from its day on
    const Y = day(-1);
    const pk = await book({ date: Y, time: '15:00', endTime: '16:00', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Pachet Ieri', package: true, status: 'confirmata' });
    const paid = await book({ date: Y, time: '16:00', endTime: '17:00', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Cu Plata Ieri', amount: 300 });
    const fut = await book({ date: wd(4), time: '16:00', endTime: '17:00', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Viitoare Marcare' });
    const um = await api('cosmetician', 'portal-appointments', { action: 'unmarked' });
    check('T2', 'Panou: yesterday\'s unmarked visits of hers', (um.appointments || []).some((x) => x.id === pk.appointment.id && x.byHand) && (um.appointments || []).some((x) => x.id === paid.appointment.id && !x.byHand) && (um.appointments || []).every((x) => x.cosmeticianId === 'e-c1'), um.appointments);
    const umd = await api('receptie', 'portal-appointments', { action: 'unmarked' });
    check('T2', 'the desk sees them too', (umd.appointments || []).some((x) => x.id === pk.appointment.id));
    const vs0 = C.visitStats(A(), rd('data/sales.json', []), 'Timișoara', TODAY, 30, []);
    const m1 = await api('cosmetician', 'portal-appointments', { action: 'mark', id: pk.appointment.id, mark: 'came' });
    const vs1 = C.visitStats(A(), rd('data/sales.json', []), 'Timișoara', TODAY, 30, []);
    check('T2', 'her package session „Finalizată”: came, one no-show less', m1.ok && row(pk.appointment.id).status === 'finalizata' && vs1.came === vs0.came + 1 && vs1.due === vs0.due, { err: m1.error, vs0: [vs0.due, vs0.came], vs1: [vs1.due, vs1.came] });
    const m2 = await api('cosmetician', 'portal-appointments', { action: 'mark', id: paid.appointment.id, mark: 'came' });
    check('T2', 'one with a sum: closes with its payment (409 needs_payment)', m2._status === 409 && m2.error === 'needs_payment', m2);
    const m3 = await api('cosmetician', 'portal-appointments', { action: 'mark', id: paid.appointment.id, mark: 'noshow' });
    check('T2', '„Nu a venit”: a no-show (cancelled at its hour)', m3.ok && row(paid.appointment.id).status === 'anulata' && row(paid.appointment.id).noShow && C.lateCancel(row(paid.appointment.id)), m3.error);
    const m4 = await api('cosmetician', 'portal-appointments', { action: 'mark', id: fut.appointment.id, mark: 'noshow' });
    ROLE.cosmetician = 'e-c2';
    const m5 = await api('cosmetician', 'portal-appointments', { action: 'mark', id: fut.appointment.id, mark: 'noshow' });
    const m6 = await api('cosmetician', 'portal-appointments', Object.assign({}, row(fut.appointment.id), { action: 'update', status: 'finalizata', categories: ['corporale'] }));
    ROLE.cosmetician = 'e-c1';
    check('T2', 'not before its day; never someone else\'s; no other change by a cosmetician', m4._status === 400 && m4.error === 'not_yet' && m5._status === 403 && m6._status === 403, { m4: m4.error, m5: m5._status, m6: m6._status });

    // 3. a passed booking moved to another day: its no-show stays (missedOn), in the show rate and the call list's rule
    const P3 = day(-4);
    const mv = await book({ date: P3, time: '10:00', endTime: '11:00', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'Mutata Proba' });
    const vA = C.visitStats(A(), rd('data/sales.json', []), 'Arad', TODAY, 30, []);
    const up3 = await api('receptie', 'portal-appointments', Object.assign({}, row(mv.appointment.id), { action: 'update', date: wd(6), status: 'reprogramata', categories: ['corporale'] }));
    const vB = C.visitStats(A(), rd('data/sales.json', []), 'Arad', TODAY, 30, []);
    check('T3', 'moved off a passed day: missedOn, still a no-show (due and came unchanged)', up3.ok && (row(mv.appointment.id).missedOn || []).includes(P3) && vB.due === vA.due && vB.came === vA.came, { err: up3.error, a: [vA.due, vA.came], b: [vB.due, vB.came], m: row(mv.appointment.id).missedOn });
    const lh3 = await api('admin', 'lead-health', null, 'verify=1');
    check('T3', 'the second reading counts it the same', lh3.cities && lh3.cities.Arad && lh3.cities.Arad.visits60.agree, lh3.cities && lh3.cities.Arad && lh3.cities.Arad.visits60);

    // 4. reception moves a break only when the booking sits on it
    const D4 = wd(32);
    wr('data/appointments.json', A().filter((a) => a.date !== D4));
    const r4a = await book({ date: D4, time: '10:00', endTime: '11:00', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'Pauza Departe', breakMove: { from: '15:00' } });
    const r4b = await book({ date: D4, time: '11:00', endTime: '12:00', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'Pauza Off', breakMove: { off: true } });
    check('T4', 'a booking away from her break: reception can\'t move or remove it (403), nothing saved', r4a._status === 403 && r4b._status === 403 && !A().some((a) => a.date === D4), { a: r4a._status, b: r4b._status });
    const r4c = await book({ date: D4, time: '13:00', endTime: '13:30', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'Pauza Peste', breakMove: { from: '14:00' } });
    const r4d = await api('manager', 'portal-appointments', { action: 'create', date: D4, time: '10:00', endTime: '11:00', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'Pauza Manager', clientPhone: '0755999111', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'programata', breakMove: { from: '15:00' } });
    check('T4', 'on her break: moved with the booking; the manager moves any', r4c.ok && r4d.ok, { c: r4c.error, d: r4d.error });

    // 5. the rows of an approved leave: never deleted by reception; cancelled with the leave (admin, the manager for her team)
    const lr = A().find((a) => a.createdBy === 'leave-approval' && a.leaveId === 'lvT1');
    const del5 = await api('receptie', 'portal-appointments', { action: 'delete', id: lr && lr.id });
    check('T5', 'reception can\'t delete a leave\'s row', del5._status === 403 && del5.error === 'leave_row' && !!row(lr && lr.id), del5);
    const c5 = await api('manager', 'portal-leave', { action: 'cancel', appointmentId: lr && lr.id });
    check('T5', '„Anulează concediul”: rows gone, request cancelled, she is told', c5.ok && !A().some((a) => a.leaveId === 'lvT1') && rd('data/leave-requests.json', []).find((r) => r.id === 'lvT1').status === 'cancelled' && notes('e-c3', /ANULAT/).length >= 1, c5);
    const c5b = await api('receptie', 'portal-leave', { action: 'cancel', id: 'lvT1' });
    check('T5', 'reception can\'t cancel a leave', c5b._status === 403, c5b);

    // 6. she works in the other city for a day: her bookings and break there are hers to see; the pickers have her
    const D6 = wd(33);
    wr('data/appointments.json', A().filter((a) => a.date !== D6));
    await api('admin', 'portal-schedule', { action: 'save_date', date: D6, employeeId: 'e-c1', entry: { on: true, from: '09:00', to: '17:00', location: 'Arad' } });
    const b6 = await book({ date: D6, time: '10:00', endTime: '11:00', location: 'Arad', cosmeticianId: 'e-c1', clientName: 'Alt Oras Proba' });
    const l6 = await api('cosmetician', 'portal-appointments', { action: 'list', from: D6, to: D6 });
    check('T6', 'her booking and her break in the other city, nobody else\'s there', (l6.appointments || []).some((a) => a.id === b6.appointment.id) && (l6.breaks || []).some((b) => b.employeeId === 'e-c1' && b.location === 'Arad') &&
      !(l6.appointments || []).some((a) => a.location === 'Arad' && a.cosmeticianId !== 'e-c1') && !(l6.breaks || []).some((b) => b.location === 'Arad' && b.employeeId !== 'e-c1'), { a: (l6.appointments || []).map((a) => a.location + a.cosmeticianId), b: l6.breaks });
    const s6 = await api('admin', 'portal-schedule', { action: 'get', from: D6, to: D6 });
    check('T6', 'who works there that day (the pickers): her in Arad', ((s6.works[D6] || {}).Arad || []).some((w) => w.employeeId === 'e-c1'));

    // 7. the blocked time: the fill and the free hours take it off as the site does
    const D7 = [34, 36, 37].map(wd).find((d) => d !== D6); // (wd(33) and wd(34) are the same Monday when day 33 is a Sunday)
    wr('data/appointments.json', A().filter((a) => a.date !== D7));
    const cfg7 = await Bk.settings({ team: true });
    const cap0 = C.capMin(cfg7, 'Arad', D7, A());
    await api('receptie', 'portal-appointments', { action: 'block', date: D7, location: 'Arad', cosmeticianId: 'e-c3', time: '09:00', endTime: '11:00', label: 'Curs' });
    const cap1 = C.capMin(cfg7, 'Arad', D7, A());
    await api('receptie', 'portal-appointments', { action: 'block', date: D7, location: 'Arad', time: '15:00', endTime: '16:00', label: 'Instruire' });
    const cap2 = C.capMin(cfg7, 'Arad', D7, A());
    const at7 = T.whoWorks(cfg7.team.doc, D7, 'Arad', { appts: A(), ids: cfg7.team.ids, until: cfg7.team.until }).length;
    check('T7', 'fill: her block takes her 2 h, the clinic\'s block 1 h from each one at work', cap0 - cap1 === 120 && cap1 - cap2 === 60 * at7 && at7 > 0, { cap0, cap1, cap2, at7 });
    const fr7 = await api('admin', 'portal-followups', { action: 'free' });
    const p7 = (((fr7.cities || {}).Arad || {}).days || []).find((d) => d.date === D7);
    check('T7', 'follow-ups: no free hour inside the blocks', !p7 || (p7.people || []).every((p) => p.free.every((w) => w.to <= '09:00' || w.from >= '11:00') && p.free.every((w) => w.to <= '15:00' || w.from >= '16:00')), p7);

    // 8. a „reprogramată” moved ahead is booked: the package list doesn't ask to call her
    const sales8 = rd('data/sales.json', []); sales8.push({ id: 's-pk-T8', source: 'incasare', employeeId: 'e-rec', performedBy: 'e-c3', clientId: '', clientPhone: '0711000855', client: 'Pachet Mutat', date: day(-3), location: 'Arad', categories: ['corporale'], amount: 1000, packageTotal: 3000, upsell: 2000, upsellWhat: '6 ședințe Lipo', method: 'card', status: 'recorded', createdAt: at(day(-3), '10:00') }); wr('data/sales.json', sales8);
    const pk8 = await book({ date: wd(5), time: '12:00', endTime: '13:00', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'Pachet Mutat', clientPhone: '0711000855' });
    await api('receptie', 'portal-appointments', Object.assign({}, row(pk8.appointment.id), { action: 'update', date: wd(7), status: 'reprogramata', categories: ['corporale'] }));
    const pl8 = await api('manager', 'portal-followups', { action: 'packages' });
    check('T8', '„reprogramată” ahead: booked, not on the package list', !(pl8.items || []).some((x) => (x.phone || '').endsWith('711000855')), (pl8.items || []).filter((x) => (x.phone || '').endsWith('711000855')));

    // 9. a Saturday with a shift: open on the site, in the fill and the free hours (Online only clips the site's hours)
    let D9 = day(12); while (new Date(D9 + 'T12:00:00Z').getUTCDay() !== 6) D9 = C.addDay(D9, 1);
    await api('admin', 'portal-schedule', { action: 'save_date', date: D9, employeeId: 'e-c3', entry: { on: true, from: '10:00', to: '14:00' } });
    const cfg9 = await Bk.settings({ team: true });
    const site9 = (((await api('admin', 'booking', null, 'city=Arad&service=consult')).days || []).find((x) => x.date === D9) || {}).slots || [];
    const fr9 = await api('admin', 'portal-followups', { action: 'free' });
    check('T9', 'Saturday with a shift: site slots, capacity', site9.includes('10:00') && C.capMin(cfg9, 'Arad', D9, A()) === 240, { site9, cap: C.capMin(cfg9, 'Arad', D9, A()) });
    check('T9', '… and not „closed” in the free hours', !(((fr9.cities || {}).Arad || {}).days || []).some((d) => d.date === D9 && d.closed));

    // 10. who left: her leave can't be approved; „A plecat” answers her pending requests no
    const L10 = rd('data/leave-requests.json', []); L10.push({ id: 'lvT10', employeeId: 'e-c5', type: 'odihna', startDate: wd(20), endDate: wd(20), workDays: 1, reason: '', status: 'pending', requestedAt: at(TODAY, '08:00'), decidedAt: '', decidedBy: '', rejectionNote: '', pdfBlobPath: '' });
    L10.push({ id: 'lvT10b', employeeId: 'e-c2', type: 'odihna', startDate: wd(21), endDate: wd(21), workDays: 1, reason: '', status: 'pending', requestedAt: at(TODAY, '08:00'), decidedAt: '', decidedBy: '', rejectionNote: '', pdfBlobPath: '' }); wr('data/leave-requests.json', L10);
    const a10 = await api('admin', 'portal-leave', { action: 'decide', id: 'lvT10', decision: 'approved' });
    check('T10', 'a departed one\'s leave: not approved (409 employee_left)', a10._status === 409 && a10.error === 'employee_left', a10);
    await api('admin', 'portal-employees', { action: 'set_active', employeeId: 'e-c2', active: false, leftAt: TODAY });
    const r10 = rd('data/leave-requests.json', []).find((r) => r.id === 'lvT10b');
    await api('admin', 'portal-employees', { action: 'set_active', employeeId: 'e-c2', active: true });
    check('T10', '„A plecat”: her pending requests answered no', r10 && r10.status === 'rejected', r10);

    // 11. „Ore libere” for part of a day: the hours asked, a blocked time for her
    const D11 = wd(35);
    const adj = rd('data/time-adjust.json', []); adj.push({ id: 'adjT11', employeeId: 'e-c1', date: day(-6), minutes: 240, approvedMinutes: 240, status: 'approved', decidedAt: at(day(-6), '18:00'), createdAt: at(day(-6), '18:00') }); wr('data/time-adjust.json', adj);
    const L11 = rd('data/leave-requests.json', []); L11.push({ id: 'lvT11', employeeId: 'e-c1', type: 'suplimentare', startDate: D11, endDate: D11, workDays: 1, minutes: 120, reason: '', status: 'pending', requestedAt: at(TODAY, '08:00'), decidedAt: '', decidedBy: '', rejectionNote: '', pdfBlobPath: '' }); wr('data/leave-requests.json', L11);
    const h0 = await api('admin', 'portal-leave', { action: 'decide', id: 'lvT11', decision: 'approved' });
    const h1 = await api('admin', 'portal-leave', { action: 'decide', id: 'lvT11', decision: 'approved', hours: { from: '15:00', to: '17:00' } });
    const blk = A().find((a) => a.leaveId === 'lvT11');
    check('T11', 'without the hours: asked (missing_hours); with them: her time blocked 15:00-17:00', h0.error === 'missing_hours' && h1.ok && blk && blk.block && blk.time === '15:00' && blk.endTime === '17:00' && blk.cosmeticianId === 'e-c1', { h0: h0.error, h1: h1.error, blk });

    // 13. one rule for „to confirm”: booked or moved, not confirmed
    check('T13', 'toConfirm: programată and reprogramată, not confirmată', C.toConfirm({ status: 'programata', clientName: 'X' }) && C.toConfirm({ status: 'reprogramata', clientName: 'X' }) && !C.toConfirm({ status: 'confirmata', clientName: 'X' }) && !C.toConfirm({ status: 'programata', block: true }));

    // 14. today from the current half hour: the fill and the free hours start at the same minute
    const now14 = Bk.roNow(), hh = C.halfHourNow(now14), cfg14 = await Bk.settings({ team: true });
    const fl14 = C.fill(cfg14, 'Timișoara', TODAY, TODAY, A());
    const fr14 = await api('admin', 'portal-followups', { action: 'free' });
    const t14 = (((fr14.cities || {})['Timișoara'] || {}).days || []).find((d) => d.date === TODAY);
    check('T14', 'today: capacity from the current half hour, the free hours from it too', Math.abs(fl14.capHours * 60 - C.capMin(cfg14, 'Timișoara', TODAY, A(), hh)) <= 6 && (!t14 || t14.people.every((p) => p.free.every((w) => w.from >= Bk.hhmm(hh)))), { fl: fl14.capHours, cap: C.capMin(cfg14, 'Timișoara', TODAY, A(), hh), hh });

    // 15. who sees what: a one-clinic manager and a cosmetician get their clinics only
    const E15 = rd('data/employees.json', []); E15.find((e) => e.id === 'e-mgr').manages = ['Timișoara']; wr('data/employees.json', E15);
    const g15 = await api('manager', 'portal-schedule', { action: 'get', from: TODAY, to: day(3) });
    const bi15 = await api('manager', 'portal-schedule', { action: 'break_info', date: wd(2), employeeId: 'e-c3' });
    E15.find((e) => e.id === 'e-mgr').manages = ['Timișoara', 'Arad']; wr('data/employees.json', E15);
    const g15c = await api('cosmetician', 'portal-schedule', { action: 'get', from: TODAY, to: day(3) });
    const bi15c = await api('cosmetician', 'portal-schedule', { action: 'break_info', date: wd(2), employeeId: 'e-c3' });
    const noArad = (g) => !Object.keys(g.cities || {}).includes('Arad') && !(g.people || []).some((p) => p.location === 'Arad' && p.id !== 'e-c1') && Object.values(g.works || {}).every((d) => !(d.Arad || []).some((w) => w.employeeId !== 'e-c1'));
    check('T15', 'schedule get: Timișoara only (manager of TM, a TM cosmetician); break_info for Arad: 403', noArad(g15) && noArad(g15c) && bi15._status === 403 && bi15c._status === 403, { m: [Object.keys(g15.cities || {}), bi15._status], c: [Object.keys(g15c.cities || {}), bi15c._status] });

    // 16. without a schedule, only a cosmetician's leave takes a place (reception's day off doesn't)
    const D16 = wd(16); // inside the site's 21 days
    const ts16 = rd('data/team-schedule.json', {}); const keep16 = ts16.weekly['e-c3']; delete ts16.weekly['e-c3']; delete ts16.weekly['e-c5']; wr('data/team-schedule.json', ts16);
    const cfg16 = await Bk.settings({ team: true });
    wr('data/appointments.json', A().filter((a) => a.date !== D16));
    const c16a = C.capMin(cfg16, 'Arad', D16, A());
    wr('data/appointments.json', A().concat([{ id: 'fx-rec-off', date: D16, time: '', endTime: '', location: 'Arad', cosmeticianId: 'e-rec', clientName: 'Concediu', treatment: 'Concediu', status: 'concediu', createdBy: 'leave-approval', createdAt: at(TODAY, '08:00') }]));
    const c16b = C.capMin(cfg16, 'Arad', D16, A());
    const s16 = (Bk.freeOn(cfg16, 'Arad', D16, 30, A()) || []).length;
    wr('data/appointments.json', A().filter((a) => a.id !== 'fx-rec-off'));
    const s16a = (Bk.freeOn(cfg16, 'Arad', D16, 30, A()) || []).length;
    ts16.weekly['e-c3'] = keep16; wr('data/team-schedule.json', ts16);
    check('T16', 'reception\'s day off: the clinic\'s places as they were (fill and site)', c16a > 0 && c16a === c16b && s16 === s16a && s16 > 0, { c16a, c16b, s16, s16a });

    // the desk's change today or tomorrow: a short line on her phone; a site booking moved by the desk stops waiting for her „Confirm”
    const TM1 = C.addDay(TODAY, 1);
    const d1 = await book({ date: TM1, time: '18:00', endTime: '18:30', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Push Proba' });
    check('push', 'a booking for tomorrow: „Programare nouă mâine la 18:00”', notes('e-c1', /Programare nouă mâine la 18:00/).length >= 1);
    await api('receptie', 'portal-appointments', Object.assign({}, row(d1.appointment.id), { action: 'update', time: '19:00', endTime: '19:30', categories: ['corporale'] }));
    check('push', 'moved: „Clienta de la 18:00 s-a mutat la 19:00”', notes('e-c1', /Clienta de la 18:00 s-a mutat la 19:00/).length >= 1, rd('data/notifications.json', []).filter((n) => n.employeeId === 'e-c1').slice(-2));
    const sid = 'fx-site-T';
    wr('data/appointments.json', A().concat([{ id: sid, date: wd(3), time: '15:00', endTime: '16:00', location: 'Arad', cosmeticianId: 'e-c3', clientName: 'Site Mutat', clientId: 'cl-stT', clientPhone: '0755654300', treatment: 'Lipo 640', categories: ['corporale'], status: 'programata', online: true, createdBy: 'site', createdAt: at(TODAY, '08:00') }]));
    const sc = rd('data/site-confirm.json', {}); sc[sid] = { plan: 'remind', at: at(TODAY, '08:00'), remindAt: at(TODAY, '12:00'), cancelAt: at(TODAY, '15:00') }; wr('data/site-confirm.json', sc);
    await api('receptie', 'portal-appointments', Object.assign({}, row(sid), { action: 'update', time: '16:00', endTime: '17:00' }));
    check('site', 'a site booking moved by the desk: its auto-cancel ends („moved”)', (rd('data/site-confirm.json', {})[sid] || {}).done === 'moved', rd('data/site-confirm.json', {})[sid]);
    const lht = await api('admin', 'lead-health', null, 'time=1');
    check('lh', 'lead-health ?time=1: counts per clinic, no names', lht.cities && lht.cities.Arad && typeof lht.cities.Arad.unmarked.all === 'number' && !/Proba/.test(JSON.stringify(lht)), lht);
  }

  // WEEK (17.11): Program echipă → „Pe săptămâni”: the real week of each one, written as date entries only where it differs
  // from her week; back to the week clears them; the rotation; who may; the checks
  {
    ROLE.cosmetician = 'e-c1';
    const A = () => rd('data/appointments.json', []);
    const row = (id) => A().find((a) => a.id === id) || null;
    const book = (o) => api('receptie', 'portal-appointments', Object.assign({ action: 'create', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'programata', force: true, clientPhone: '07' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0') }, o));
    const tsKeep = rd('data/team-schedule.json', {});
    const S = () => rd('data/team-schedule.json', { dates: {} });
    const plus = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    let M = day(70); while (new Date(M + 'T12:00:00Z').getUTCDay() !== 1) M = plus(M, 1);
    const wk = (d0, f, t, sat) => Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((i) => [plus(d0, i), i < 5 ? { on: true, from: f, to: t } : i === 5 && sat ? { on: true, from: '10:00', to: '14:00' } : { on: false }]));
    const entry = (d, id) => ((S().dates || {})[d] || {})[id];
    // 1. only the days that differ
    const w1 = await api('admin', 'portal-schedule', { action: 'save_weeks', monday: M, people: { 'e-c1': Object.assign(wk(M, '09:00', '17:00'), { [M]: { on: true, from: '12:00', to: '20:00' } }), 'e-c2': wk(M, '09:00', '17:00') } });
    const only1 = [0, 1, 2, 3, 4, 5, 6].map((i) => plus(M, i)).filter((d) => entry(d, 'e-c1') || entry(d, 'e-c2'));
    check('W1', 'save week: a date entry only for the day that differs (her Monday 12-20)', w1.ok && w1.changes === 1 && only1.length === 1 && only1[0] === M && entry(M, 'e-c1').from === '12:00' && entry(M, 'e-c1').to === '20:00' && entry(M, 'e-c1').on === true, { err: w1.error, ch: w1.changes, only1, e: entry(M, 'e-c1') });
    // 2. back to the template: the entries go (one from „Excepții” too)
    await api('admin', 'portal-schedule', { action: 'save_date', date: plus(M, 2), employeeId: 'e-c1', entry: { on: false } });
    const w2 = await api('admin', 'portal-schedule', { action: 'save_weeks', monday: M, people: { 'e-c1': wk(M, '09:00', '17:00') } });
    check('W2', 'set back to her week: no entry left that week', w2.ok && w2.changes === 2 && !entry(M, 'e-c1') && !entry(plus(M, 2), 'e-c1'), { err: w2.error, ch: w2.changes, a: entry(M, 'e-c1'), b: entry(plus(M, 2), 'e-c1') });
    // 3. who may: the manager for her clinics only, never herself; reception and a cosmetician never
    const E3 = rd('data/employees.json', []); E3.find((e) => e.id === 'e-mgr').manages = ['Timișoara']; wr('data/employees.json', E3);
    const m3a = await api('manager', 'portal-schedule', { action: 'save_weeks', monday: M, people: { 'e-c3': { [M]: { on: true, from: '12:00', to: '20:00' } } } });
    const m3b = await api('manager', 'portal-schedule', { action: 'save_weeks', monday: M, people: { 'e-c1': { [M]: { on: true, from: '09:00', to: '17:00', location: 'Arad' } } } });
    const m3c = await api('manager', 'portal-schedule', { action: 'save_weeks', monday: M, people: { 'e-mgr': { [M]: { on: true, from: '09:00', to: '17:00' } } } });
    const m3d = await api('manager', 'portal-schedule', { action: 'save_weeks', monday: M, people: { 'e-c1': { [plus(M, 1)]: { on: true, from: '12:00', to: '20:00' } } } });
    E3.find((e) => e.id === 'e-mgr').manages = ['Timișoara', 'Arad']; wr('data/employees.json', E3);
    check('W3', 'manager of Timișoara: Arad\'s people 403, a day in Arad 403, herself 403; her own people ok', m3a._status === 403 && m3b._status === 403 && m3c._status === 403 && m3d.ok && entry(plus(M, 1), 'e-c1') && entry(plus(M, 1), 'e-c1').from === '12:00', { a: m3a._status, b: m3b._status, c: m3c._status, d: m3d.error });
    const r3 = await api('receptie', 'portal-schedule', { action: 'save_weeks', monday: M, people: { 'e-c1': { [M]: { on: false } } } });
    const c3 = await api('cosmetician', 'portal-schedule', { action: 'save_weeks', monday: M, people: { 'e-c1': { [M]: { on: false } } } });
    const p3 = await api('receptie', 'portal-schedule', { action: 'preview_weeks', monday: M, people: { 'e-c1': { [M]: { on: false } } } });
    check('W3', 'reception and a cosmetician: 403 (save and preview), nothing written', r3._status === 403 && c3._status === 403 && p3._status === 403 && !entry(M, 'e-c1'), { r: r3._status, c: c3._status, p: p3._status });
    // 4. the checks: half hours only, from before to, a Monday, not the past, a real city
    const bad = async (people, monday) => (await api('admin', 'portal-schedule', { action: 'save_weeks', monday: monday || M, people })).error;
    const e4 = [await bad({ 'e-c1': { [M]: { on: true, from: '09:15', to: '17:00' } } }), await bad({ 'e-c1': { [M]: { on: true, from: '17:00', to: '09:00' } } }),
      await bad({ 'e-c1': { [M]: { on: true, from: '09:00', to: '17:00' } } }, plus(M, 1)), await bad({ 'e-c1': { [plus(M, 7)]: { on: false } } }),
      await bad({ 'e-c1': { [M]: { on: true, from: '09:00', to: '17:00', location: 'Cluj' } } }), await bad({ 'e-xx': { [M]: { on: false } } })];
    let PM = TODAY; while (new Date(PM + 'T12:00:00Z').getUTCDay() !== 1) PM = plus(PM, -1);
    const past = new Date(TODAY + 'T12:00:00Z').getUTCDay() === 1 ? 'invalid_date' : await bad({ 'e-c1': { [PM]: { on: false } } }, PM);
    check('W4', 'checks: 09:15, 17-9, not a Monday, a day of another week, Cluj, someone unknown, a past day', e4.join() === 'invalid_time,invalid_range,invalid_date,invalid_date,invalid_location,invalid_cosmetician' && past === 'invalid_date', { e4, past });
    // 5. the rotation: A (12-20 and a Saturday) and B (her week), alternating; the preview writes nothing and counts the same
    wr('data/team-schedule.json', Object.assign(S(), { dates: Object.fromEntries(Object.entries(S().dates || {}).filter(([d]) => d < M)) }));
    const A5 = wk(M, '12:00', '20:00', true);
    const pv = await api('admin', 'portal-schedule', { action: 'preview_weeks', monday: M, people: { 'e-c1': A5 }, repeat: { weeks: 4, mode: 'alternate' } });
    const none = !Object.keys(S().dates || {}).some((d) => d >= M);
    const r5 = await api('admin', 'portal-schedule', { action: 'save_weeks', monday: M, people: { 'e-c1': A5 }, repeat: { weeks: 4, mode: 'alternate' } });
    const got5 = Object.keys(S().dates || {}).filter((d) => d >= M && entry(d, 'e-c1')).sort();
    const want5 = [0, 14, 28].flatMap((o) => [0, 1, 2, 3, 4, 5].map((i) => plus(M, o + i)));
    check('W5', 'preview: 18 days in 3 weeks, nothing written', pv.ok && pv.changes === 18 && pv.weeks.length === 3 && none, { err: pv.error, ch: pv.changes, w: pv.weeks, none });
    check('W5', 'alternate 4 weeks: A this week, +2, +4; B (her week) +1, +3, no entries there', r5.ok && r5.changes === 18 && got5.join() === want5.join() && entry(plus(M, 33), 'e-c1').from === '10:00', { err: r5.error, got5 });
    const s5 = await api('admin', 'portal-schedule', { action: 'save_weeks', monday: plus(M, 7), people: { 'e-c2': wk(plus(M, 7), '12:00', '20:00') }, repeat: { weeks: 2, mode: 'same' } });
    const got5b = [7, 14, 21].map((o) => !!entry(plus(M, o), 'e-c2') && entry(plus(M, o), 'e-c2').from === '12:00');
    check('W5', '„la fel” 2 weeks: the same week three times, nothing after', s5.ok && got5b.every(Boolean) && !entry(plus(M, 28), 'e-c2') && s5.weeks.length === 3, { err: s5.error, got5b, w: s5.weeks });
    // 6. a booking the new hours leave out: counted by the preview; a day off marks it as today's save_date does
    const D6w = plus(M, 3);
    const b6 = await book({ date: D6w, time: '10:00', endTime: '11:00', location: 'Timișoara', cosmeticianId: 'e-c2', clientName: 'Saptamana Proba' });
    const pv6 = await api('admin', 'portal-schedule', { action: 'preview_weeks', monday: M, people: { 'e-c2': { [D6w]: { on: true, from: '12:00', to: '20:00' } } } });
    const sv6 = await api('admin', 'portal-schedule', { action: 'save_weeks', monday: M, people: { 'e-c2': { [D6w]: { on: false } } } });
    check('W6', 'her client at 10:00: preview counts it outside 12-20; a day off leaves it to be given away', pv6.outside === 1 && sv6.ok && (sv6.affected || []).some((a) => a.id === b6.appointment.id) && !!row(b6.appointment.id).offShift, { o: pv6.outside, err: sv6.error, aff: (sv6.affected || []).length });
    const g6 = await api('manager', 'portal-schedule', { action: 'get', from: M, to: plus(M, 6) });
    check('W6', 'get for the week: clinic hours and leave for the hints', g6.open && g6.open['Timișoara'] && g6.open['Timișoara']['1'].from && g6.leave && typeof g6.leave === 'object', { open: g6.open, leave: g6.leave });
    wr('data/team-schedule.json', tsKeep);
    wr('data/appointments.json', A().filter((a) => a.id !== b6.appointment.id));
  }

  // J. the journeys carry through (16.11, the audit): the lead follows the visit, the payment and a refund; „A răspuns”
  // moves her to Contactat; a package's rest is paid with no visit; the calculator's offer is kept as data and offered at
  // the payment; her sheet has her rest, last visit and lead; the Panou knows she hasn't clocked in; a hired candidate
  // gets her account from the Pipeline; the manager's row says her clinics
  {
    ROLE.cosmetician = 'e-c1';
    const leadOf = (id) => rd('data/leads.json', []).find((l) => l.id === id);
    const nl = await api('manager', 'portal-leads', { action: 'create', name: 'Drum Complet', phone: '0766100200', source: 'telefon', location: 'Timișoara', interest: 'Lipo 640' });
    const L1 = nl.lead && nl.lead.id;
    const lc0 = await api('manager', 'portal-leads', { action: 'log_contact', leadId: L1, channel: 'call', outcome: 'nu_raspunde' });
    const lc1 = await api('manager', 'portal-leads', { action: 'log_contact', leadId: L1, channel: 'call', outcome: 'raspuns' });
    check('J', '„Nu răspunde” keeps her in Lead nou; „A răspuns” moves her to Contactat', lc0.ok && lc0.lead.stage === 'lead_nou' && lc1.ok && lc1.lead.stage === 'contactat' && lc1.moved === 'Contactat', { s0: lc0.lead && lc0.lead.stage, s1: lc1.lead && lc1.lead.stage, m: lc1.moved });
    const bk = await api('manager', 'portal-appointments', { action: 'create', leadId: L1, date: TODAY, time: '08:00', endTime: '08:30', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Drum Complet', clientPhone: '0766100200', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'confirmata', force: true });
    const A1 = bk.appointment && bk.appointment.id;
    check('J', 'booked from her lead: Programare stabilită', bk.ok && leadOf(L1).stage === 'programare_stabilita' && leadOf(L1).appointmentId === A1, { err: bk.error, st: leadOf(L1) && leadOf(L1).stage });
    const mk = await api('cosmetician', 'portal-appointments', { action: 'mark', id: A1, mark: 'came' });
    const l1 = leadOf(L1);
    check('J', '„Finalizată”: Venit la programare, „A venit” in her history, no booking left on her card', mk.ok && l1.stage === 'venit_la_programare' && l1.activities.some((x) => x.type === 'visit' && x.apptId === A1) && !l1.appointmentId, { err: mk.error, st: l1.stage, ap: l1.appointmentId });
    // a second visit, paid: the won column, the payment in her history
    const bk2 = await api('manager', 'portal-appointments', { action: 'create', leadId: L1, date: TODAY, time: '08:30', endTime: '09:00', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Drum Complet', clientPhone: '0766100200', treatment: 'Lipo 640', categories: ['corporale'], amount: 300, status: 'confirmata', force: true });
    const A2 = bk2.appointment && bk2.appointment.id;
    const py = await api('manager', 'portal-sale', { source: 'incasare', appointmentId: A2, method: 'card', performedBy: 'e-c1', parts: { session: 300, upsell: true, upsellValue: 1200, upsellPaid: 200, upsellWhat: 'Pachet drum' } });
    const l2 = leadOf(L1);
    check('J', 'paid: Client fidel, „Încasare 500” in her history', py.ok && l2.stage === 'client_fidel' && l2.activities.some((x) => x.type === 'payment' && x.amount === 500 && x.saleId === py.entry.id), { err: py.error, st: l2.stage, acts: l2.activities.slice(-3) });
    const visits = l2.activities.filter((x) => x.type === 'visit').length;
    check('J', 'each visit once in her history', visits === 2, visits);
    // her sheet: the rest of the package, her last visit, her lead
    const cg = await api('manager', 'portal-contacts', { action: 'get', id: py.entry.clientId });
    check('J', 'her sheet: rest 1.000, last visit today, „Vezi leadul”, her city', cg.ok && (cg.dues || []).reduce((x, d) => x + d.rest, 0) === 1000 && cg.lastCame === TODAY && cg.leadId === L1 && cg.contact.location === 'Timișoara', { dues: cg.dues, last: cg.lastCame, lead: cg.leadId, loc: cg.contact && cg.contact.location });
    // the rest, with no visit
    const dueId = py.due && py.due.id;
    const over = await api('manager', 'portal-sale', { source: 'incasare', dueId, amount: 1500, method: 'cash' });
    const rp = await api('manager', 'portal-sale', { source: 'incasare', dueId, amount: 400, method: 'transfer' });
    const rpRow = rd('data/sales.json', []).find((x) => x.id === (rp.entry && rp.entry.id));
    check('J', 'rest with no visit: 400 paid, 600 left, nobody\'s day (no performer), more than the rest refused', over._status === 400 && over.error === 'over_rest' && rp.ok && rp.due && rp.due.rest === 600 && rpRow && rpRow.restOnly && rpRow.performedBy === '' && !rpRow.appointmentId && rpRow.toDue === 400, { over: over.error, err: rp.error, due: rp.due });
    const rp2 = await api('manager', 'portal-sale', { source: 'incasare', dueId, amount: 400, method: 'transfer' });
    check('J', '… the same sum again at once: 409 already_paid', rp2._status === 409, rp2);
    const l3 = leadOf(L1);
    check('J', '… in her lead\'s history too, still Client fidel', l3.stage === 'client_fidel' && l3.activities.some((x) => x.type === 'payment' && x.saleId === rp.entry.id), l3.activities.slice(-2));
    // a cosmetician of the other clinic can't take it
    ROLE.cosmetician = 'e-c3';
    const rpX = await api('cosmetician', 'portal-sale', { source: 'incasare', dueId, amount: 100, method: 'cash' });
    ROLE.cosmetician = 'e-c1';
    check('J', '… not from the other clinic (403)', rpX._status === 403, rpX);
    // the regulation (18.11): only the desk takes payments, never a cosmetician, even of the same clinic
    const rpC = await api('cosmetician', 'portal-sale', { source: 'incasare', dueId, amount: 100, method: 'cash' });
    check('J', '… and never by a cosmetician, even of the same clinic (403 desk_only)', rpC._status === 403 && rpC.error === 'desk_only', rpC);
    // a refund: in her lead's history
    const rf = await api('admin', 'portal-incasari', { action: 'refund', id: py.entry.id, scope: 'payment', amount: 100, close: false, method: 'cash', date: TODAY, reason: 'probă' });
    check('J', 'a refund: „Rambursare 100” in her lead\'s history', rf.ok && leadOf(L1).activities.some((x) => x.type === 'refund' && x.amount === 100), { err: rf.error, acts: leadOf(L1).activities.slice(-2) });
    // the calculator's offer: on her sheet, her record and the booking; the payment drawer gets it
    const A3 = (await api('manager', 'portal-appointments', { action: 'create', date: TODAY, time: '09:00', endTime: '09:30', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Drum Complet', clientPhone: '0766100200', treatment: 'Consultație', categories: ['corporale'], amount: 0, status: 'confirmata', force: true })).appointment.id;
    const offer = { city: 'tm', total: 3000, half: 1500, lines: [{ name: 'LipoSonix', zone: 'abdomen', sessions: 6, unit: 500, sub: 3000 }], pages: [{ page: 2, title: 'Pachet complet, plată integrală', off: 50, pay: 1500, parts: 0 }, { page: 3, title: 'Pachet complet, 4 tranșe', off: 30, pay: 2100, parts: 4 }] };
    const os = await api('cosmetician', 'portal-contacts', { action: 'offer_save', id: py.entry.clientId, offer, text: 'Program recomandat', appointmentId: A3 });
    const apx = rd('data/appointments.json', []).find((a) => a.id === A3), clx = rd('data/clients.json', []).find((c) => c.id === py.entry.clientId);
    check('J', 'offer saved as data: sheet, client, booking (her own)', os.ok && (os.detail.offers || [])[0] && os.detail.offers[0].pages.length === 2 && apx.offer && apx.offer.total === 3000 && clx.lastOffer && clx.lastOffer.pages[1].pay === 2100 && os.detail.notes.some((n) => n.text === 'Program recomandat'), { err: os.error });
    ROLE.cosmetician = 'e-c2';
    const osX = await api('cosmetician', 'portal-contacts', { action: 'offer_save', id: py.entry.clientId, offer, appointmentId: A3 });
    ROLE.cosmetician = 'e-c1';
    check('J', '… not on another cosmetician\'s booking (403)', osX._status === 403, osX);
    const up = await api('manager', 'portal-appointments', { action: 'unpaid' });
    check('J', 'Încasează gets her offer for that booking', up.ok && up.offers && up.offers[A3] && up.offers[A3].pages.length === 2 && /LipoSonix, abdomen/.test(up.offers[A3].what), up.offers && up.offers[A3]);
    // Panou: not clocked in yet, then clocked in
    const pdA = await api('receptie', 'portal-data', null);
    const ci = await api('receptie', 'portal-attendance', { action: 'clock_in' });
    const pdB = await api('receptie', 'portal-data', null);
    const pdO = await api('admin', 'portal-data', null);
    check('J', 'myClock: no arrival, then the arrival; the owner has none', pdA.myClock && !pdA.myClock.checkIn && ci.ok && pdB.myClock && pdB.myClock.checkIn === ci.entry.checkIn && pdO.myClock == null, { a: pdA.myClock, b: pdB.myClock });
    // a hired candidate: her account from the Pipeline, linked
    const ne = await api('admin', 'portal-employees', { action: 'create', name: 'Candidată Doi', location: 'Arad', role: 'receptie', username: 'cand2proba', password: 'parola-proba', candidateId: 'cd2' });
    const cd2 = rd('data/candidates.json', []).find((c) => c.id === 'cd2');
    const cl = await api('admin', 'portal-candidates', null);
    check('J', '„Creează contul”: the account, the candidate hired and linked', ne.ok && cd2.employeeId === ne.employee.id && cd2.status === 'angajat' && (cl.candidates || []).find((c) => c.id === 'cd2').employeeId === ne.employee.id, { err: ne.error, cd2 });
    // the manager's row: her clinics
    const ba = await api('manager', 'portal-attendance', { action: 'balance_all' });
    const mrow = (ba.employees || []).find((e) => e.employeeId === 'e-mgr');
    check('J', 'the team list: the manager with her clinics', mrow && Array.isArray(mrow.manages) && mrow.manages.join(' și ') === 'Timișoara și Arad', mrow);
    // a cancelled booking: back out of Programare stabilită (Anulat, the owner's column of 9.11)
    const nl2 = await api('manager', 'portal-leads', { action: 'create', name: 'Anulată Proba', phone: '0766100300', source: 'telefon', location: 'Timișoara', interest: 'Lipo 640' });
    const bk3 = await api('manager', 'portal-appointments', { action: 'create', leadId: nl2.lead.id, date: day(2), time: '09:30', endTime: '10:00', location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Anulată Proba', clientPhone: '0766100300', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'programata', force: true });
    const del = await api('manager', 'portal-appointments', { action: 'delete', id: bk3.appointment.id });
    const l4 = leadOf(nl2.lead.id);
    check('J', 'a deleted booking: out of Programare stabilită, the booking gone from her card', del.ok && l4.stage !== 'programare_stabilita' && !l4.appointmentId, { st: l4.stage });
  }

  // REGULAMENT INTERN (17.11, in force from 18.11): only reception books, leave 2 months ahead, the acknowledgement per
  // version, Manager → Reguli, a package's next session for reception
  {
    ROLE.cosmetician = 'e-c1';
    process.env.RULES_SINCE = day(-30); // the harness's made-up days count (production: from 18.11)
    const A = () => rd('data/appointments.json', []);
    const row = (id) => A().find((a) => a.id === id) || null;
    const NK = () => rd('data/notifications.json', []);
    const TK = () => rd('data/automation-tasks.json', []);
    const wdAhead = (n) => { let d = day(n); while ([0, 6].includes(new Date(d + 'T12:00:00Z').getUTCDay())) d = day(n += 1); return d; };
    const ap0 = A();
    ap0.push({ id: 'rg-own', date: TODAY, time: '08:00', endTime: '08:30', location: 'Timișoara', cosmeticianId: 'e-c1', cosmeticianName: 'Maria Proba', clientName: 'Proprie Proba', clientId: 'cl-rg-own', clientPhone: '0755100100', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'confirmata', createdAt: at(day(-3), '10:00') });
    wr('data/appointments.json', ap0);
    const base = row('rg-own');
    const asCos = (body) => api('cosmetician', 'portal-appointments', body);
    const full = Object.assign({}, base, { clientPhone: '0755100100' });
    const tries = [
      ['create', await asCos(Object.assign({}, full, { action: 'create', id: undefined, date: day(4), time: '10:00', force: true }))],
      ['move', await asCos(Object.assign({}, full, { action: 'update', time: '09:00' }))],
      ['reschedule (reprogramată)', await asCos(Object.assign({}, full, { action: 'update', status: 'reprogramata' }))],
      ['cancel', await asCos(Object.assign({}, full, { action: 'update', status: 'anulata' }))],
      ['delete', await asCos({ action: 'delete', id: 'rg-own' })],
      ['block time', await asCos({ action: 'block', date: day(4), location: 'Timișoara', time: '10:00', endTime: '11:00', label: 'Proba' })],
      ['reassign', await asCos({ action: 'reassign', id: 'rg-own', cosmeticianId: 'e-c2' })],
      ['break move', await api('cosmetician', 'portal-schedule', { action: 'break_set', date: TODAY, employeeId: 'e-c1', from: '13:00' })],
      ['break off', await api('cosmetician', 'portal-schedule', { action: 'break_off', date: TODAY, employeeId: 'e-c1' })],
      ['lead link', await api('cosmetician', 'portal-leads', { action: 'link_appointment', leadId: (rd('data/leads.json', [])[0] || {}).id, appointmentId: 'rg-own', date: TODAY, time: '08:00', treatment: 'Lipo 640' })],
    ];
    const open = tries.filter(([, r]) => r._status !== 403).map(([n, r]) => n + ':' + r._status);
    check('RG', 'a cosmetician: 403 on every booking path (create, move, reprogramată, cancel, delete, block, reassign, break, lead)', !open.length, open);
    check('RG', '… and the booking is as it was', row('rg-own') && row('rg-own').time === '08:00' && row('rg-own').status === 'confirmata', row('rg-own'));
    const mk = await asCos({ action: 'mark', id: 'rg-own', mark: 'came' });
    check('RG', 'she still marks her own visit „Finalizată”', mk.ok && row('rg-own').status === 'finalizata', mk);
    const rc = await api('receptie', 'portal-appointments', Object.assign({}, full, { action: 'create', id: undefined, clientName: 'Recepție Proba', clientId: undefined, clientPhone: '0755100101', date: day(4), time: '12:00', status: 'programata', force: true }));
    check('RG', 'reception books as before', rc.ok && rc.appointment && rc.appointment.createdBy === 'e-rec', rc);

    // leave: 2 months ahead, sooner only as a special situation with its reason; medical and the owner's notes exempt
    ROLE.cosmetician = 'e-c2';
    const lv = (b) => api('cosmetician', 'portal-leave', Object.assign({ action: 'create' }, b));
    const l1 = await lv({ type: 'odihna', startDate: wdAhead(20), endDate: day(26) });
    const l2 = await lv({ type: 'odihna', startDate: wdAhead(20), endDate: day(26), special: true, reason: '' });
    const l3 = await lv({ type: 'odihna', startDate: wdAhead(20), endDate: day(26), special: true, reason: 'Nunta surorii, aflată acum' });
    const l4 = await lv({ type: 'odihna', startDate: wdAhead(80), endDate: day(86) });
    const l5 = await lv({ type: 'medical', startDate: wdAhead(40), endDate: day(42), reason: 'Operație programată' });
    const l6 = await api('admin', 'portal-leave', { action: 'admin_create', employeeId: 'e-c3', type: 'odihna', startDate: wdAhead(50), endDate: day(54), reason: '' });
    const ll = await api('cosmetician', 'portal-leave', { action: 'list' });
    check('RG', 'leave under 60 days: refused without „Situație specială” (too_soon)', l1._status === 400 && l1.error === 'too_soon', l1);
    check('RG', '… and without its reason (missing_special_reason)', l2._status === 400 && l2.error === 'missing_special_reason', l2);
    check('RG', '… with both: sent, marked „sub 2 luni”', l3.ok && l3.request.short === true && /Nunta/.test(l3.request.reason), l3);
    check('RG', '60+ days ahead: no flag needed, not marked', l4.ok && !l4.request.short, l4);
    check('RG', 'medical leave and a leave noted by the owner: exempt', l5.ok && !l5.request.short && l6.ok, { l5, l6 });
    check('RG', 'the form gets „Cel mai devreme” (60 days)', ll.earliest === day(60), ll.earliest);
    const ml = await api('manager', 'portal-leave', { action: 'list' });
    check('RG', 'the manager sees it marked, with the reason', (ml.requests || []).some((r) => r.id === l3.request.id && r.short && r.reason), null);
    ROLE.cosmetician = 'e-c1';

    // the regulation: upload by the owner and the manager only, one acknowledgement per version
    const pdf = 'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF').toString('base64');
    const g0 = await api('cosmetician', 'portal-regulament', { action: 'get' });
    const upC = await api('cosmetician', 'portal-regulament', { action: 'upload', name: 'Regulament', dataUrl: pdf });
    const upBad = await api('manager', 'portal-regulament', { action: 'upload', name: 'Regulament', dataUrl: 'data:application/pdf;base64,' + Buffer.from('nu e pdf').toString('base64') });
    const up1 = await api('manager', 'portal-regulament', { action: 'upload', name: 'Regulament intern', dataUrl: pdf });
    check('RG', 'nothing uploaded: nothing to confirm; a cosmetician can\'t upload; only a real PDF', g0.ok && !g0.current && !g0.me.must && upC._status === 403 && upBad._status === 400, { g0, upC: upC._status, upBad: upBad._status });
    check('RG', 'the manager uploads version 1; the team hears it', up1.ok && up1.current && up1.current.n === 1 && NK().some((n) => n.employeeId === 'e-c1' && n.tag === 'regulament-1'), up1.current);
    const pdA = await api('cosmetician', 'portal-data', null);
    const f1 = await fetch('http://127.0.0.1:' + PORT + up1.current.url, { headers: { cookie: cookieFor('e-c1', 'cosmetician') } });
    check('RG', 'she has it to confirm (menu dot) and can open the PDF', pdA.regulament && pdA.regulament.must === true && f1.status === 200, { reg: pdA.regulament, file: f1.status });
    const a1 = await api('cosmetician', 'portal-regulament', { action: 'ack' });
    const a1b = await api('cosmetician', 'portal-regulament', { action: 'ack' });
    const pdB = await api('cosmetician', 'portal-data', null);
    check('RG', '„Am citit regulamentul”: saved once, with the time', a1.ok && a1.me.at && !a1.me.must && a1b.me.at === a1.me.at && pdB.regulament.must === false, { a1: a1.me, a1b: a1b.me });
    const mg1 = await api('manager', 'portal-regulament', { action: 'get' });
    const p1 = (mg1.people || []).find((p) => p.id === 'e-c1'), p2 = (mg1.people || []).find((p) => p.id === 'e-c2');
    check('RG', 'the manager sees who confirmed and who not yet', p1 && p1.at === a1.me.at && p2 && !p2.at, { p1, p2 });
    const up2 = await api('admin', 'portal-regulament', { action: 'upload', name: 'Regulament intern', dataUrl: pdf });
    const g2 = await api('cosmetician', 'portal-regulament', { action: 'get' });
    const mg2 = await api('admin', 'portal-regulament', { action: 'get' });
    const q1 = (mg2.people || []).find((p) => p.id === 'e-c1');
    check('RG', 'a new version: she confirms again; her version 1 stays on record', up2.current.n === 2 && g2.me.must && q1 && !q1.at && q1.last && q1.last.n === 1 && (mg2.versions || []).length === 2, { g2: g2.me, q1 });
    const ad = await api('admin', 'portal-regulament', { action: 'ack' });
    check('RG', 'the owner\'s own login has nothing to confirm', ad._status === 400 && !mg2.me.must, ad);

    // Reguli: late clock-in vs Program echipă, no clock-in, no clock-out, unmarked, missing sheet / photos, made by a cosmetician
    const em = rd('data/employees.json', []);
    em.push(Object.assign({}, em.find((e) => e.id === 'e-c1'), { id: 'e-c6', name: 'Reguli Proba', username: 'c6', location: 'Timișoara' }));
    wr('data/employees.json', em);
    const ts = rd('data/team-schedule.json', { weekly: {}, dates: {} });
    ts.weekly['e-c6'] = { location: 'Timișoara', days: Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((k) => [k, { on: true, from: '09:00', to: '17:00' }])) };
    wr('data/team-schedule.json', ts);
    const att = rd('data/attendance.json', []);
    att.push({ id: 'rg-a1', employeeId: 'e-c6', date: day(-1), checkIn: '09:12', checkOut: null, location: 'Timișoara' });
    att.push({ id: 'rg-a3', employeeId: 'e-c6', date: day(-3), checkIn: '09:03', checkOut: '17:00', location: 'Timișoara' });
    wr('data/attendance.json', att);
    const ap = A();
    const v = (o) => Object.assign({ location: 'Timișoara', cosmeticianId: 'e-c6', cosmeticianName: 'Reguli Proba', time: '10:00', endTime: '11:00', categories: ['corporale'], amount: 0, createdAt: at(day(-10), '10:00') }, o);
    ap.push(v({ id: 'rg-nm', date: day(-2), clientName: 'Nemarcată Proba', clientId: 'cl-rg-nm', clientPhone: '0755200201', treatment: 'Lipo 640', status: 'programata' }));
    ap.push(v({ id: 'rg-fs1', date: day(-1), clientName: 'Fără fișă Proba', clientId: 'cl-rg-fs1', clientPhone: '0755200202', treatment: 'Consultație gratuită', status: 'finalizata' }));
    ap.push(v({ id: 'rg-fs2', date: day(-1), time: '12:00', endTime: '12:30', clientName: 'Cu fișă Proba', clientId: 'cl-rg-fs2', clientPhone: '0755200203', treatment: 'Consultație gratuită', status: 'finalizata' }));
    ap.push(v({ id: 'rg-ph', date: day(-1), time: '14:00', endTime: '15:00', clientName: 'Fără poze Proba', clientId: 'cl-rg-ph', clientPhone: '0755200204', treatment: 'Lipo 640', status: 'finalizata' }));
    ap.push(v({ id: 'rg-desk', date: day(2), clientName: 'Programată de cosmeticiană', clientId: 'cl-rg-dk', clientPhone: '0755200205', treatment: 'Lipo 640', status: 'programata', createdBy: 'e-c6', createdAt: new Date().toISOString() }));
    wr('data/appointments.json', ap);
    wr('data/contacts/cl-rg-fs2.json', { notes: [], files: [{ id: 'f1', kind: 'fisa', name: 'Fișă', path: 'contacts/cl-rg-fs2/x.jpg', at: at(day(-1), '12:20') }], sessions: [], consent: null, published: [] });
    const rl = await api('manager', 'portal-manager', { action: 'rules', period: '7z' });
    const tm = rl.cities && rl.cities['Timișoara'];
    const has = (list, f) => (list || []).some(f);
    check('RG', 'Reguli: a late arrival (12 min after her 09:00 in Program echipă)', tm && has(tm.late, (x) => x.employeeId === 'e-c6' && x.date === day(-1) && x.minutes === 12) && !has(tm.late, (x) => x.employeeId === 'e-c6' && x.date === day(-3)), tm && tm.late);
    check('RG', 'Reguli: a shift with no clock-in, a day with no clock-out', has(tm.noIn, (x) => x.employeeId === 'e-c6' && x.date === day(-2)) && has(tm.noOut, (x) => x.employeeId === 'e-c6' && x.date === day(-1)), { noIn: tm.noIn, noOut: tm.noOut });
    check('RG', 'Reguli: a past visit not marked', has(tm.unmarked, (x) => x.id === 'rg-nm'), tm.unmarked);
    check('RG', 'Reguli: a consultation done without the sheet scanned that day (the one with it: not listed)', has(tm.sheets, (x) => x.id === 'rg-fs1') && !has(tm.sheets, (x) => x.id === 'rg-fs2'), tm.sheets);
    check('RG', 'Reguli: a first session without before photos', has(tm.photos, (x) => x.id === 'rg-ph'), tm.photos);
    check('RG', 'Reguli: a booking made by a cosmetician', has(tm.desk, (x) => x.id === 'rg-desk' && x.how === 'creată'), tm.desk);
    check('RG', 'Reguli: the leave under 2 months is there', has(tm.leave, (x) => x.id === l3.request.id), tm.leave);
    const rlm = await api('manager', 'portal-manager', { action: 'rules', period: 'azi' });
    check('RG', 'Reguli „Azi”: yesterday\'s items not in it; the manager herself never listed', rlm.ok && !has(rlm.cities['Timișoara'].late, (x) => x.date === day(-1)) && !Object.values(rl.cities).some((c) => has(c.late, (x) => x.employeeId === 'e-mgr') || has(c.noIn, (x) => x.employeeId === 'e-mgr')), null);
    const rlc = await api('cosmetician', 'portal-manager', { action: 'rules' });
    check('RG', 'Reguli: not for a cosmetician (403)', rlc._status === 403, rlc._status);
    // next week's hours: Wednesday morning the manager hears it once
    const RU = require('../api/_lib/rules');
    let wed = TODAY; while (new Date(wed + 'T12:00:00Z').getUTCDay() !== 3) wed = C.addDay(wed, 1);
    const sp0 = await RU.schedulePush({ now: { date: C.addDay(wed, -1), time: '10:00' } });
    const sp1 = await RU.schedulePush({ now: { date: wed, time: '10:00' } });
    const sp2 = await RU.schedulePush({ now: { date: wed, time: '11:00' } });
    check('RG', 'next week missing in Program echipă: Wednesday 10:00 the manager hears it, once; not on Tuesday', sp0.skipped === 'not_now' && sp1.told >= 1 && sp2.skipped === 'done' && NK().some((n) => n.employeeId === 'e-mgr' && /^program-/.test(n.tag || '')), { sp0, sp1, sp2 });

    // a package's next session: one task for reception, not when something is booked ahead
    const sales = rd('data/sales.json', []);
    sales.push({ id: 'rg-sl1', source: 'incasare', date: day(-12), createdAt: at(day(-12), '10:00'), clientId: 'cl-rg-pk', clientPhone: '0755300301', client: 'Pachet Proba', location: 'Timișoara', amount: 300, packageTotal: 1800, upsell: 1800, upsellWhat: '6 ședințe LipoSonix', treatment: 'Lipo 640', performedBy: 'e-c1', employeeId: 'e-rec' });
    sales.push({ id: 'rg-sl2', source: 'incasare', date: day(-12), createdAt: at(day(-12), '11:00'), clientId: 'cl-rg-pk2', clientPhone: '0755300302', client: 'Pachet Doi', location: 'Timișoara', amount: 300, packageTotal: 1800, upsell: 1800, upsellWhat: '6 ședințe LipoSonix', treatment: 'Lipo 640', performedBy: 'e-c1', employeeId: 'e-rec' });
    wr('data/sales.json', sales);
    const ap2 = A();
    const pk = (o) => Object.assign({ location: 'Timișoara', cosmeticianId: 'e-c1', cosmeticianName: 'Maria Proba', time: '09:00', endTime: '10:00', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, package: true, createdAt: at(day(-12), '10:00') }, o);
    ap2.push(pk({ id: 'rg-pk1', date: day(-5), clientName: 'Pachet Proba', clientId: 'cl-rg-pk', clientPhone: '0755300301', status: 'finalizata' }));
    ap2.push(pk({ id: 'rg-pk2', date: TODAY, time: '07:00', endTime: '07:30', clientName: 'Pachet Proba', clientId: 'cl-rg-pk', clientPhone: '0755300301', status: 'confirmata' }));
    ap2.push(pk({ id: 'rg-pk3', date: TODAY, time: '07:30', endTime: '08:00', clientName: 'Pachet Doi', clientId: 'cl-rg-pk2', clientPhone: '0755300302', status: 'confirmata' }));
    ap2.push(pk({ id: 'rg-pk4', date: day(6), clientName: 'Pachet Doi', clientId: 'cl-rg-pk2', clientPhone: '0755300302', status: 'programata' }));
    wr('data/appointments.json', ap2);
    const lst = await api('receptie', 'portal-appointments', { action: 'list', from: day(-6), to: TODAY });
    const lp = (lst.appointments || []).find((a) => a.id === 'rg-pk2');
    check('RG', '„Ședința 2 din 6” on the booking (from the package bought)', lp && lp.pkg && lp.pkg.n === 2 && lp.pkg.of === 6, lp && lp.pkg);
    const m2 = await api('cosmetician', 'portal-appointments', { action: 'mark', id: 'rg-pk2', mark: 'came' });
    const t1 = TK().filter((t) => t.type === 'pachet' && t.packNext && t.packNext.clientId === 'cl-rg-pk');
    check('RG', 'a package session done, nothing ahead: reception gets „Programează ședința următoare”', m2.ok && t1.length === 1 && /Pachet Proba/.test(t1[0].title) && /Ședința 2 din 6/.test(t1[0].text) && t1[0].location === 'Timișoara', t1);
    await require('../api/_lib/package-next').done(row('rg-pk2'));
    check('RG', '… created once', TK().filter((t) => t.type === 'pachet' && t.packNext && t.packNext.clientId === 'cl-rg-pk').length === 1, null);
    check('RG', '… reception hears it (bell)', NK().some((n) => n.employeeId === 'e-rec' && n.tag === 'pk-next-rg-pk2'), null);
    const m3 = await api('receptie', 'portal-appointments', { action: 'mark', id: 'rg-pk3', mark: 'came' });
    check('RG', 'no task when the client already has a booking ahead', m3.ok && !TK().some((t) => t.type === 'pachet' && t.packNext && t.packNext.clientId === 'cl-rg-pk2'), m3);
    const tl = await api('receptie', 'portal-automation-tasks', null);
    check('RG', 'the task is in Sarcini', (tl.tasks || []).some((t) => t.id === t1[0].id), null);
    await api('receptie', 'portal-appointments', { action: 'create', clientName: 'Pachet Proba', clientId: 'cl-rg-pk', clientPhone: '0755300301', date: day(7), time: '10:00', endTime: '11:00', location: 'Timișoara', cosmeticianId: 'e-c1', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, package: true, status: 'programata', force: true });
    await api('receptie', 'portal-automation-tasks', null);
    check('RG', 'booked again: the task closes by itself', (TK().find((t) => t.id === t1[0].id) || {}).status === 'done', TK().find((t) => t.id === t1[0].id));
    delete process.env.RULES_SINCE;
  }

  // XT (18.11): overtime („Ore suplimentare”): who may, the checks, apart from her hours (the site never offers it, the desk
  // does), her phone hears it, the timebank never expects it, Reguli lists one not worked
  {
    ROLE.cosmetician = 'e-c3';
    const plus = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
    let D = day(4); while ([0, 6].includes(new Date(D + 'T12:00:00Z').getUTCDay())) D = plus(D, 1);
    let D2 = plus(D, 1); while ([0, 6].includes(new Date(D2 + 'T12:00:00Z').getUTCDay())) D2 = plus(D2, 1);
    const S = () => T.norm(rd('data/team-schedule.json', {}));
    const xs = (d, id) => ((S().extra[d] || {})[id] || []);
    const set = (role, o) => api(role, 'portal-schedule', Object.assign({ action: 'extra_set', employeeId: 'e-c3', date: D }, o));
    const Bk = require('../api/_lib/booking'), TC = require('../api/_lib/time-care');
    const A = () => rd('data/appointments.json', []);
    const slots = async () => (Bk.freeOn(await Bk.settings({ team: true }), 'Arad', D, 30, A()) || []).join();
    const emps0 = rd('data/employees.json', []);
    const ask = { id: 'xt-ask', date: D, time: '17:30', endTime: '18:30', location: 'Arad', cosmeticianId: 'e-nobody', status: 'programata' };
    const free0 = TC.freeFor(ask, A(), emps0, S()).map((x) => x.id);
    const site0 = await slots();
    // 1. who may: a cosmetician, reception: 403; a manager of the other clinic: 403; nothing written
    const E = rd('data/employees.json', []); E.find((e) => e.id === 'e-mgr').manages = ['Timișoara']; wr('data/employees.json', E);
    const c1 = await set('cosmetician', { from: '17:00', to: '19:00' });
    const r1 = await set('receptie', { from: '17:00', to: '19:00' });
    const m1 = await set('manager', { from: '17:00', to: '19:00' });
    E.find((e) => e.id === 'e-mgr').manages = ['Timișoara', 'Arad']; wr('data/employees.json', E);
    check('XT', 'who may: cosmetician, reception, a manager of the other clinic: 403, nothing written', c1._status === 403 && r1._status === 403 && m1._status === 403 && !xs(D, 'e-c3').length, { c: c1._status, r: r1._status, m: m1._status });
    // 2. the checks: half hours, from before to, not over her shift, not a past day, not a leave day
    const bad = async (o, date) => { const r = await set('admin', Object.assign({ date: date || D }, o)); return r.error; };
    const ap = A(); ap.push({ id: 'xt-leave', date: D2, location: 'Arad', cosmeticianId: 'e-c3', status: 'concediu', clientName: 'Concediu', createdAt: new Date().toISOString() }); wr('data/appointments.json', ap);
    const e2 = [await bad({ from: '17:15', to: '19:00' }), await bad({ from: '19:00', to: '17:00' }), await bad({ from: '16:00', to: '18:00' }), await bad({ from: '18:00', to: '20:00' }, day(-1)), await bad({ from: '17:00', to: '19:00' }, D2), await bad({ from: '17:00', to: '19:00', location: 'Cluj' })];
    wr('data/appointments.json', A().filter((a) => a.id !== 'xt-leave'));
    check('XT', 'checks: 17:15, 19-17, over her 9-17, a past day, a leave day, Cluj', e2.join() === 'invalid_time,invalid_range,over_shift,invalid_date,on_leave,invalid_location' && !xs(D, 'e-c3').length, e2);
    // 3. the manager adds one (17-19, right after her shift): stored apart, her phone hears it, get carries it
    const NK = () => rd('data/notifications.json', []);
    const n0 = NK().filter((n) => n.employeeId === 'e-c3' && /ORE SUPLIMENTARE/.test(n.title)).length;
    const a3 = await set('manager', { from: '17:00', to: '19:00', note: 'Clientă de seară' });
    const x3 = xs(D, 'e-c3');
    check('XT', 'added: doc.extra[date][id], her shift untouched', a3.ok && a3.saved && x3.length === 1 && x3[0].from === '17:00' && x3[0].to === '19:00' && x3[0].location === 'Arad' && x3[0].note === 'Clientă de seară' && !((S().dates[D] || {})['e-c3']), { err: a3.error, x3 });
    const n3 = NK().filter((n) => n.employeeId === 'e-c3' && /ORE SUPLIMENTARE/.test(n.title));
    check('XT', 'her phone: „ORE SUPLIMENTARE”, the day and the hours', n3.length === n0 + 1 && /^(luni|marți|miercuri|joi|vineri) \d+\.\d+, 17:00-19:00/.test(n3[n3.length - 1].text), n3.slice(-1));
    const g3 = await api('admin', 'portal-schedule', { action: 'get', from: D, to: D });
    check('XT', 'get: extra and plan (her day 9-17) for the Calendar', g3.extra && g3.extra[D] && g3.extra[D]['e-c3'] && g3.extra[D]['e-c3'][0].from === '17:00' && g3.plan && g3.plan[D] && g3.plan[D]['e-c3'].on && g3.plan[D]['e-c3'].to === '17:00', { x: g3.extra, p: g3.plan && g3.plan[D] });
    const over = await set('admin', { from: '18:00', to: '20:00' });
    check('XT', 'a second one over the first: over_extra', over.error === 'over_extra', over);
    // 4. the desk works it, the site doesn't
    const doc4 = S();
    check('XT', 'workingAt (her shift) no at 18:00; deskAt yes (extra); her shift and the overtime hold 16:30-17:30', !T.workingAt(doc4, 'e-c3', D, '18:00', {}) && (T.deskAt(doc4, 'e-c3', D, '18:00', {}) || {}).extra === true && T.deskCovers(doc4, 'e-c3', D, 'Arad', 16 * 60 + 30, 17 * 60 + 30, {}) && !T.deskCovers(doc4, 'e-c3', D, 'Arad', 18 * 60 + 30, 19 * 60 + 30, {}), null);
    check('XT', 'whoWorks (the site, the fill, the break) unchanged: 9-17', JSON.stringify(T.whoWorks(doc4, D, 'Arad', {}).filter((w) => w.employeeId === 'e-c3')) === JSON.stringify([{ employeeId: 'e-c3', from: '09:00', to: '17:00' }]), T.whoWorks(doc4, D, 'Arad', {}));
    const site4 = await slots();
    check('XT', 'the site\'s free hours: the same as without the overtime (never offered online)', site4 === site0 && !site4.split(',').some((t) => t >= '17:00'), { site0, site4 });
    const free4 = TC.freeFor(ask, A(), emps0, S()).map((x) => x.id);
    check('XT', 'who can take a booking at 17:30: she can now (her overtime), not before', !free0.includes('e-c3') && free4.includes('e-c3'), { free0, free4 });
    const bk = await api('receptie', 'portal-appointments', { action: 'create', clientName: 'Seară Proba', clientPhone: '0755909090', date: D, time: '17:30', endTime: '18:30', location: 'Arad', cosmeticianId: 'e-c3', treatment: 'Lipo 640', categories: ['corporale'], amount: 0, status: 'programata', force: true });
    check('XT', 'reception books her in it', bk.ok && bk.appointment && bk.appointment.time === '17:30', bk.error);
    // 5. changed (18-20): the same id, she hears it; then the timebank
    const a5 = await set('admin', { id: x3[0].id, from: '18:00', to: '20:00', note: '' });
    const x5 = xs(D, 'e-c3');
    check('XT', 'changed: the same one, 18:00-20:00, she hears it', a5.ok && x5.length === 1 && x5[0].id === x3[0].id && x5[0].from === '18:00' && NK().filter((n) => n.employeeId === 'e-c3' && /ORE SUPLIMENTARE/.test(n.title) && /18:00-20:00/.test(n.text)).length === 1, { err: a5.error, x5 });
    const emp3 = rd('data/employees.json', []).find((e) => e.id === 'e-c3');
    const dd = TB.dayDiff({ employeeId: 'e-c3', date: D, checkIn: '09:00', checkOut: '20:00' }, emp3, [], S());
    check('XT', 'timebank: expected stays her shift (8h), the 3h after it are overtime, 2h of them planned and worked', TB.shiftMinutes(S(), 'e-c3', D) === 480 && dd.expected === 480 && dd.diff === 180 && dd.extra && dd.extra.planned === 120 && dd.extra.worked === 120, dd);
    const store = require('../api/_lib/store');
    const adj = await TB.syncAdjust({ id: 'xt-att', employeeId: 'e-c3', date: D, checkIn: '09:00', checkOut: '20:00' }, store);
    check('XT', 'the day in Aprobări: +3h, with the overtime planned (18:00-20:00)', adj && adj.minutes === 180 && adj.extraPlanned === 120 && (adj.extraSpans || []).join() === '18:00-20:00', adj);
    wr(TB.ADJ, rd(TB.ADJ, []).filter((a) => a.attendanceId !== 'xt-att'));
    // 6. deleted: gone, she hears it; a cosmetician can't
    const dc = await api('cosmetician', 'portal-schedule', { action: 'extra_del', employeeId: 'e-c3', date: D, id: x3[0].id });
    const d6 = await api('admin', 'portal-schedule', { action: 'extra_del', employeeId: 'e-c3', date: D, id: x3[0].id });
    check('XT', 'deleted by the owner (a cosmetician: 403): gone, she hears it', dc._status === 403 && d6.ok && !xs(D, 'e-c3').length && !S().extra[D] && NK().some((n) => n.employeeId === 'e-c3' && /ANULATE/.test(n.title)), { dc: dc._status, d6: d6.error });
    // 7. Reguli: a planned overtime of a passed day her pontaj doesn't reach is listed (extra), never as late
    process.env.RULES_SINCE = day(-30);
    const P = day(-1);
    const ts7 = rd('data/team-schedule.json', {}); ts7.extra = Object.assign({}, ts7.extra, { [P]: { 'e-c3': [{ id: 'xt-r', from: '18:00', to: '20:00', location: 'Arad' }] } }); wr('data/team-schedule.json', ts7);
    const att7 = rd('data/attendance.json', []).filter((a) => !(a.employeeId === 'e-c3' && a.date === P));
    wr('data/attendance.json', att7.concat({ id: 'xt-a7', employeeId: 'e-c3', date: P, checkIn: '09:00', checkOut: '17:00', location: 'Arad' }));
    const r7 = await api('manager', 'portal-manager', { action: 'rules', period: '7z' });
    const ar = (r7.cities && r7.cities.Arad) || {};
    check('XT', 'Reguli: her overtime 18-20 with a departure at 17:00 is listed (extra), not as late', (ar.noIn || []).some((x) => x.employeeId === 'e-c3' && x.date === P && x.extra && x.from === '18:00') && !(ar.late || []).some((x) => x.employeeId === 'e-c3' && x.from === '18:00'), { noIn: ar.noIn, late: ar.late });
    wr('data/attendance.json', att7.concat({ id: 'xt-a7', employeeId: 'e-c3', date: P, checkIn: '09:00', checkOut: '20:00', location: 'Arad' }));
    const r7b = await api('manager', 'portal-manager', { action: 'rules', period: '7z' });
    check('XT', 'Reguli: worked to 20:00, not listed', !((r7b.cities && r7b.cities.Arad && r7b.cities.Arad.noIn) || []).some((x) => x.extra && x.date === P), r7b.cities && r7b.cities.Arad && r7b.cities.Arad.noIn);
    const ts7b = rd('data/team-schedule.json', {}); delete ts7b.extra[P]; wr('data/team-schedule.json', ts7b);
    delete process.env.RULES_SINCE;
  }

  // CS. the Card de Sărbători (20-21.11): the order online (to the myPOS PayLink) or reserved (paid in the clinic), the counter,
  // the checks of a public form, the payment found in myPOS or confirmed by the team, the card issued (bonuses only online),
  // the credit used (partial, over, the gift, undo, expired), the roles, Clubul 360's waiting list. No real call, no real payment.
  {
    const CSK = 'data/card-sarbatori.json', CLK = 'data/club360-waitlist.json';
    let ipn = 0; // each call from its own address (the per-address limit has its own check)
    const pub = async (body, origin, ip, route) => {
      const h = Object.assign({ 'x-forwarded-for': ip || '10.9.0.' + (++ipn) }, origin ? { origin } : {});
      const r = await fetch('http://127.0.0.1:' + PORT + '/api/' + (route || 'card-sarbatori'), body ? { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, h), body: JSON.stringify(body) } : { headers: h });
      return Object.assign(await r.json().catch(() => ({})), { _status: r.status });
    };
    const cs = (role, body) => api(role, 'card-sarbatori', body);
    wr(CSK, []); wr(CLK, []); wr('data/card-sarbatori-links.json', {}); wr('data/card-sarbatori-stock.json', {});
    const CL = require('../api/_lib/card-sarbatori');
    const leads0 = rd('data/leads.json', []).length, notes0 = rd('data/notifications.json', []).length;
    const ord = (id) => rd(CSK, []).find((r) => r.id === id) || {};

    const g0 = await pub();
    // (the audit, 24.11: no stock file → waves of 4; the public answer lists only the cards on sale; the VIP in waves of 4 too)
    check('CS', 'GET: a wave of 4 cards, 4 left, open, the deadline 24.12 23:59 RO, valid until 30.06.2027, only the cards on sale (490, 990 and the VIP), 5 VIP per clinic shown 4 at a time, no PayLink yet', g0.total === 4 && g0.left === 4 && g0.open === true && g0.deadline === '2026-12-24T21:59:59.000Z' && g0.validUntil === '2027-06-30T20:59:59.000Z' && JSON.stringify(g0.tiers) === JSON.stringify({ 490: 1000, 990: 2500, 9900: 30000 }) && JSON.stringify(g0.sale) === '[490,990,9900]' && g0.vip['Timișoara'].left === 4 && g0.vip['Timișoara'].stock === 5 && g0.vip.Arad.max === 5 && g0.links[990] === null && g0.links[9900] === null, g0);
    // the checks below were written for waves of 10: set so
    wr('data/card-sarbatori-stock.json', { wave: 10 });
    const no290 = await pub({ tier: 290, qty: 1, name: 'Proba 290', phone: '0755000290', city: 'Arad', consent: true, pay: 'clinica' });
    const no290a = await cs('receptie', { action: 'add', tier: 290, qty: 1, name: 'Proba 290', phone: '0755000291', city: 'Arad', via: 'clinica', method: 'cash' });
    check('CS', 'a new 290 card is refused (out of sale): the site and „Adaugă card plătit” → bad_tier', no290.error === 'bad_tier' && no290a.error === 'bad_tier', { no290, no290a });
    const me = { tier: 990, forWho: 'eu', name: 'Proba Card', phone: '0755 000 111', city: 'Timișoara', consent: true, pay: 'online', page: 'https://www.centrul360.com/v2/card-sarbatori' };
    const noLink = await pub(me);
    check('CS', 'online with no PayLink for that card: no_link, nothing stored (the page offers the reservation)', noLink._status === 409 && noLink.error === 'no_link' && rd(CSK, []).length === 0, noLink);
    const lkBad = await CL.setLinks({ 290: 'https://evil.example/pay' });
    const lkHttp = await CL.setLinks({ 290: 'http://mypos.com/paylink/x' });
    const lkOk = await CL.setLinks({ 290: 'https://mypos.com/vmp/paylink/abc290', 490: 'https://mypos.com/vmp/paylink/abc490', 990: 'https://www.mypos.eu/paylink/abc990' });
    const lkHealthAnon = await fetch('http://127.0.0.1:' + PORT + '/api/lead-health?cardlinks=1');
    check('CS', 'the PayLinks: only https links of mypos.com / mypos.eu, one per card, set by an admin only (lead-health ?cardlinks)', lkBad.error === 'bad_link' && lkHttp.error === 'bad_link' && lkOk.ok && (await pub()).links[990] === 'https://www.mypos.eu/paylink/abc990' && lkHealthAnon.status === 401, lkOk);

    // 1. online: the order waits for its payment, she goes to the PayLink; no code yet
    const on1 = await pub(Object.assign({}, me, { qty: 3, amount: 1, credit: 99999 }));
    const o1 = ord(on1.id);
    const lead1 = rd('data/leads.json', []).find((l) => String(l.phone || '').replace(/\D/g, '').endsWith('755000111'));
    check('CS', 'online 990 for her: the PayLink of 990, one card (the quantity and the page\'s sums ignored), waiting (asteptare), no code issued, 9 left', on1.ok && on1.link === 'https://www.mypos.eu/paylink/abc990' && on1.amount === 990 && o1.status === 'asteptare' && o1.pay === 'online' && o1.qty === 1 && o1.credit === 2500 && o1.cards.length === 1 && !o1.cards[0].code && on1.left === 9, { on1, o1 });
    check('CS', 'her lead: source site, interest Card de Sărbători, tied to the order', lead1 && lead1.source === 'site' && lead1.interest === 'Card de Sărbători' && ord(on1.id).leadId === lead1.id && rd('data/leads.json', []).length === leads0 + 1, lead1 && { s: lead1.source, i: lead1.interest });
    const again1 = await pub(me);
    check('CS', 'the same order again (back from the PayLink): the one she has, not a second', again1.ok && again1.again && again1.id === on1.id && rd(CSK, []).length === 1, again1);
    const noRec = await pub(Object.assign({}, me, { forWho: 'cadou', recipient: '', phone: '0755000112' }));
    const giftAr = await pub(Object.assign({}, me, { tier: 490, forWho: 'cadou', recipient: 'Mama Proba', name: 'Proba Arad', phone: '0755000113', city: 'Arad' }));
    // an online order needs no name (the card block, 21.11): the name on the card is asked on WhatsApp after the payment
    if (noRec.id) wr(CSK, rd(CSK, []).filter((r) => r.id !== noRec.id)); // out of the way of the counts below
    check('CS', 'a gift online: no name needed (asked after the payment); one given is kept on the card', noRec.ok && !!noRec.id && giftAr.ok && ord(giftAr.id).cards[0].recipient === 'Mama Proba' && ord(giftAr.id).forWho === 'cadou' && giftAr.amount === 490, { noRec, g: ord(giftAr.id).cards });

    // 2. reserved, paid in the clinic: nothing issued until the payment
    const res3 = await pub({ tier: 490, qty: 3, names: ['Mama Proba', '', 'Sora Proba'], name: 'Proba Clinica', phone: '0755000232', city: 'Arad', consent: true, pay: 'clinica', amount: 5 });
    const o3 = ord((res3.reservation || {}).id);
    check('CS', 'reserved 3 × 490 (clinic): 1.470 and 3.000 made on the server, each card its name, no code until paid, 5 left', res3.ok && o3.status === 'rezervat' && o3.pay === 'clinica' && o3.amount === 1470 && o3.credit === 3000 && o3.cards.map((c) => c.recipient).join('|') === 'Mama Proba||Sora Proba' && o3.cards.every((c) => !c.code) && res3.left === 5, { res3, o3 });
    const bad = await Promise.all([
      pub({ tier: 990, qty: 1, name: 'Proba Doi', phone: '', city: 'Arad', consent: true }), pub({ tier: 990, qty: 1, name: 'Proba Doi', phone: '12', city: 'Arad', consent: true }),
      pub({ tier: 990, qty: 1, name: 'Proba Doi', phone: '0755000223', city: 'Cluj', consent: true }), pub({ tier: 990, qty: 1, name: 'Proba Doi', phone: '0755000223', city: 'Arad' }),
      pub({ tier: 500, qty: 1, name: 'Proba Doi', phone: '0755000223', city: 'Arad', consent: true }), pub({ tier: 990, qty: 6, name: 'Proba Doi', phone: '0755000223', city: 'Arad', consent: true }),
      pub({ tier: 990, qty: 0, name: 'Proba Doi', phone: '0755000223', city: 'Arad', consent: true })]);
    check('CS', 'validation: phone (no name needed), city, consent, the card (only 290/490/990), the quantity (1 to 5)', bad.map((x) => x.error).join() === 'bad_phone,bad_phone,missing_city,missing_consent,bad_tier,bad_qty,bad_qty' && bad.every((x) => x._status === 400) && rd(CSK, []).length === 3, bad.map((x) => x.error));
    const hp = await pub({ tier: 990, qty: 1, name: 'Bot Proba', phone: '0755000333', city: 'Arad', consent: true, website: 'http://spam' });
    const evil = await pub({ tier: 990, qty: 1, name: 'Proba Trei', phone: '0755000444', city: 'Arad', consent: true }, 'https://evil.example');
    check('CS', 'the trap field: a quiet ok, nothing stored; another site\'s origin: 403', hp.ok && !hp.id && !hp.reservation && evil._status === 403 && rd(CSK, []).length === 3, { hp, evil: evil._status });
    const lim = [];
    for (let i = 0; i < 9; i++) lim.push((await pub({ name: 'X', phone: '1', city: 'Arad' }, null, '10.8.8.8'))._status);
    check('CS', 'a few tries per address: the 9th in 10 minutes gets 429', lim.slice(0, 8).every((x) => x === 400) && lim[8] === 429, lim);

    // 3. the roles
    const anonList = await pub({ action: 'list' });
    const cosm = await fetch('http://127.0.0.1:' + PORT + '/api/card-sarbatori', { method: 'POST', headers: { 'content-type': 'application/json', cookie: cookieFor('e-c1', 'cosmetician') }, body: JSON.stringify({ action: 'list' }) });
    const ls0 = await cs('receptie', { action: 'list', scan: false });
    check('CS', 'the list: reception, manager and admin; a cosmetician 403, the public 401; the waiting orders on top, no card issued yet', anonList._status === 401 && cosm.status === 403 && ls0.orders && ls0.orders.length === 3 && ls0.cards.length === 0 && ls0.left === 5 && Array.isArray(ls0.treatments), { anon: anonList._status, cosm: cosm.status, n: ls0.orders && ls0.orders.length });

    // the waves (21.11, only inside): 10 cards a wave, 70 in all; the page says only „Au mai rămas doar N carduri”, N of the wave
    // of now; a wave sold out opens the next at once; after the total the sale closes; the public answer says nothing of them
    const wv0 = await pub();
    const lsW = await cs('admin', { action: 'list', scan: false });
    const stR = await cs('receptie', { action: 'stock', wave: 5, max: 20 });
    const stBad = await cs('admin', { action: 'stock', wave: 0, max: 70 });
    check('CS', 'the waves: inside only (the public GET has no wave, no max, no size), the portal sees wave 1 of 7 with 5 sold; only the owner changes them (reception 403, a bad number 400)', wv0.left === 5 && wv0.open && !('wave' in wv0) && !('sold' in wv0) && !('max' in wv0) && lsW.wave && lsW.wave.n === 1 && lsW.wave.of === 7 && lsW.wave.sold === 5 && lsW.wave.size === 10 && lsW.wave.max === 70 && stR._status === 403 && stBad._status === 400, { wv0, w: lsW.wave });
    wr(CSK, rd(CSK, []).concat({ id: 'wave-fill', created: new Date(Date.now() - 60e3).toISOString(), name: 'Umplere Val', phone: '0710000001', city: 'Arad', tier: 290, qty: 5, amount: 1450, credit: 2500, cards: [], status: 'rezervat', via: 'test', pay: 'clinica' }));
    const wv1 = await pub();
    const wOn = await pub(Object.assign({}, me, { phone: '0755000301' }));
    const wv1b = await pub();
    const lsW1 = await cs('admin', { action: 'list', scan: false });
    check('CS', 'wave 1 sold out: wave 2 opens at once (the page shows 10 again), an online order goes through, 9 left; the portal: wave 2 of 7, 1 sold of it, 11 in all', wv1.open && wv1.left === 10 && wOn.ok && wv1b.left === 9 && lsW1.wave.n === 2 && lsW1.wave.sold === 1 && lsW1.sold === 11, { wv1, wOn, w: lsW1.wave });
    const opR = await cs('receptie', { action: 'open_wave' });
    const op1 = await cs('admin', { action: 'open_wave' });
    const op2 = await cs('admin', { action: 'open_wave' });
    const wv2 = await pub();
    const lsW2 = await cs('admin', { action: 'list', scan: false });
    const actW = rd('data/activity/' + day(0) + '.json', []).filter((e) => e.area === 'Carduri de Sărbători' && /următorul val/.test(e.verb));
    check('CS', '„Deschide acum următorul val”: the owner only; wave 3 starts now (10 on the page), a second time right after: 409; Activitate has it', opR._status === 403 && op1.ok && op1.opened === 3 && op1.left === 10 && op2._status === 409 && wv2.left === 10 && lsW2.wave.n === 3 && lsW2.wave.sold === 0 && actW.length === 1, { op1, op2: op2._status, w: lsW2.wave });
    const stMax = await cs('admin', { action: 'stock', wave: 10, max: 13 });
    const stEnd = await cs('admin', { action: 'stock', wave: 10, max: 11 });
    const wEnd = await pub({ tier: 490, qty: 1, name: 'Proba Final', phone: '0755000303', city: 'Arad', consent: true, pay: 'clinica' });
    const gEnd = await pub();
    const actS = rd('data/activity/' + day(0) + '.json', []).filter((e) => e.area === 'Carduri de Sărbători' && /valurile/.test(e.verb));
    check('CS', 'past the planned total the waves go on (the owner, 23.11: never sold out before the deadline): 13 → a full wave on, 11 → still open, a reservation goes through; Activitate has the changes', stMax.ok && stMax.left > 0 && stMax.open !== false && stEnd.ok && stEnd.open !== false && !stEnd.wave.soldOut && wEnd.ok && gEnd.open && gEnd.left > 0 && actS.length >= 2, { stMax, stEnd, wEnd, gEnd, actS: actS.length });
    const ntOff = await pub({ action: 'notify', name: 'Proba Anunt', phone: '0755000304', consent: true });
    check('CS', 'no public „Anunță-mă” for a wave (the waves stay inside)', ntOff._status === 401, ntOff);
    wr(CSK, rd(CSK, []).filter((r) => r.id !== 'wave-fill' && r.phone !== '0755000301')); wr('data/card-sarbatori-stock.json', { wave: 10 });

    // 4. found in myPOS by itself: the same sum, after the order, within 48 h, the oldest first, each payment once
    const t0 = Date.now();
    const early = await CL.matchPayments([{ ref: 'mypos-early', amount: 990, at: new Date(t0 - 3600e3).toISOString() }]);
    const other = await CL.matchPayments([{ ref: 'mypos-x', amount: 980, at: new Date(t0).toISOString() }]);
    check('CS', 'a payment before the order, or of another sum: not matched', early.length === 0 && other.length === 0 && ord(on1.id).status === 'asteptare', { early, other });
    const m1 = await CL.matchPayments([{ ref: 'mypos-1', amount: 990, at: new Date(t0 + 60e3).toISOString() }]);
    const m1b = await CL.matchPayments([{ ref: 'mypos-1', amount: 990, at: new Date(t0 + 60e3).toISOString() }]);
    const p1 = ord(on1.id);
    const club1 = rd(CLK, []);
    const nP = rd('data/notifications.json', []).filter((n) => n.tag === 'card-paid-' + on1.id);
    check('CS', 'matched: paid online by myPOS, the card issued (a C360 code, 2.500 credit), the gift open (BioLifting, 22.11), on the Club\'s list as a card holder', m1.length === 1 && m1b.length === 0 && p1.status === 'platit' && p1.paidVia === 'online' && p1.match.ref === 'mypos-1' && p1.bonus === true && /^C360-[A-Z2-9]{4}-[A-Z2-9]{4}$/.test(p1.cards[0].code) && p1.cards[0].value === 2500 &&
      p1.cards[0].gift && p1.cards[0].gift.state === 'open' && /BioLifting/.test(p1.cards[0].gift.what) && club1.length === 1 && club1[0].holder === true && club1[0].code === p1.cards[0].code, { m1, p1: p1.status, club1 });
    check('CS', 'the desk and the owner told once; her WhatsApp tried (not connected here: kept as „de trimis manual”, with why)', nP.some((n) => n.employeeId === 'admin' && /CARD DE SĂRBĂTORI PLĂTIT TM ONLINE/.test(n.title)) && nP.some((n) => n.employeeId === 'e-rec') && nP.filter((n) => n.employeeId === 'admin').length === 1 && p1.cards[0].sent && !p1.cards[0].sent.how && /WhatsApp/.test(p1.cards[0].sent.error), { nP: nP.map((n) => n.employeeId + ' ' + n.title), sent: p1.cards[0].sent });
    const leadNote = rd('data/leads.json', []).find((l) => l.id === lead1.id) || {};
    const cl1 = rd('data/clients.json', []).find((c) => String(c.phone || '').replace(/\D/g, '').endsWith('755000111'));
    check('CS', 'her lead gets the payment as a note, her client file exists', JSON.stringify(leadNote).includes('Card de Sărbători plătit online') && !!cl1 && p1.clientId === cl1.id, { cl1: !!cl1 });
    const mA = await CL.matchPayments([{ ref: 'mypos-2', amount: 490, at: new Date(Date.now() + 60e3).toISOString() }]);
    check('CS', 'Arad online: the same gift as Timișoara (one constant: BioLifting, 22.11); a card paid before keeps EMS / Restart', mA.length === 1 && /BioLifting/.test(ord(giftAr.id).cards[0].gift.what) && CL.giftOf('Arad') === CL.GIFT && CL.giftFor({}, { gift: { what: 'Tratament Restart cadou' } }) === CL.GIFT_ARAD && CL.giftFor({}, { gift: { what: 'Ședință EMS cadou (Timișoara)' } }) === CL.GIFT_TM, ord(giftAr.id).cards[0].gift);

    // 5. confirmed by the team: paid in the clinic (no gift, no Club), one tap
    const club0 = rd(CLK, []).length;
    const c3 = await cs('receptie', { action: 'confirm', id: o3.id, via: 'clinica', method: 'cash' });
    const p3 = ord(o3.id);
    check('CS', 'reception confirms the clinic payment: 3 cards issued, each its code and name, no gift, not on the Club\'s list', c3.ok && p3.status === 'platit' && p3.paidVia === 'clinica' && !p3.bonus && p3.cards.every((c) => /^C360-/.test(c.code) && !c.gift) && new Set(p3.cards.map((c) => c.code)).size === 3 && rd(CLK, []).length === club0, { s: p3.status, b: p3.bonus });
    const c3b = await cs('receptie', { action: 'confirm', id: o3.id, via: 'clinica' });
    check('CS', 'confirmed twice: once (no second set of codes)', c3b.again && ord(o3.id).cards.map((c) => c.code).join() === p3.cards.map((c) => c.code).join(), c3b);
    const cutPaid = await cs('receptie', { action: 'cancel', id: o3.id });
    check('CS', 'a paid order cannot be cancelled', cutPaid._status === 409, cutPaid);
    // an order sent to the PayLink and left: its card back on the counter after 2 hours, still matched within 48 h
    const old = { id: 'old-wait', created: new Date(Date.now() - 3 * 3600e3).toISOString(), name: 'Proba Veche', phone: '0755000555', city: 'Timișoara', tier: 290, qty: 1, amount: 290, credit: 500, cards: [{ code: '', recipient: '' }], status: 'asteptare', via: 'site', pay: 'online' };
    const leftBefore = (await pub()).left;
    wr(CSK, rd(CSK, []).concat(old));
    const leftAfter = (await pub()).left;
    const mOld = await CL.matchPayments([{ ref: 'mypos-3', amount: 290, at: new Date().toISOString() }]);
    check('CS', 'a PayLink order not paid in 2 hours frees its card on the counter; paid later (within 48 h) it is still matched', leftAfter === leftBefore && mOld.length === 1 && ord('old-wait').status === 'platit', { leftBefore, leftAfter, mOld });
    const add = await cs('receptie', { action: 'add', tier: 490, qty: 1, name: 'Proba Adaugata', phone: '0755000666', city: 'Arad', via: 'clinica', method: 'transfer' });
    check('CS', '„Adaugă card plătit”: issued at once, paid in the clinic, the counter keeps it', add.ok && add.reservation.status === 'platit' && /^C360-/.test(add.cards[0].code) && add.reservation.via === 'portal', add.reservation && add.reservation.status);
    const resX = await pub({ tier: 490, qty: 1, name: 'Proba Anulare', phone: '0755000777', city: 'Arad', consent: true, pay: 'clinica' });
    const l1 = (await pub()).left;
    const cut = await cs('receptie', { action: 'cancel', id: resX.reservation.id });
    check('CS', 'a reservation cancelled: its card back on the counter', cut.ok && cut.left === l1 + 1, { l1, cut: cut.left });

    // 5b. the card's money in Încasări (21.11): one payment per order, the day it was paid, nobody's day or commission; the method
    // (online: card; the clinic: the one chosen); the credit used later is not money in
    const csales = () => rd('data/sales.json', []).filter((x) => x && x.cardOrderId);
    const sOn = csales().filter((x) => x.cardOrderId === on1.id);
    const s3 = csales().filter((x) => x.cardOrderId === o3.id);
    const sAdd = csales().filter((x) => x.cardOrderId === add.reservation.id);
    check('CS', 'Încasări: the online card (990, card, Timișoara, today, no one\'s day, no commission, „Card de Sărbători”), the clinic one (1.470 as chosen), the one added (490); once each, even confirmed twice or matched again', sOn.length === 1 && sOn[0].source === 'incasare' && sOn[0].amount === 990 && sOn[0].method === 'card' && sOn[0].location === 'Timișoara' && sOn[0].date === day(0) && sOn[0].performedBy === '' && sOn[0].commission === 0 && /^Card de Sărbători/.test(sOn[0].treatment) && sOn[0].label === 'Card de Sărbători' &&
      s3.length === 1 && s3[0].amount === 1470 && s3[0].method === 'cash' && sAdd.length === 1 && sAdd[0].amount === 490 && sAdd[0].method === 'transfer' && !rd('data/sales.json', []).some((x) => x.source === 'comision' && x.cardOrderId), { sOn, s3: s3.map((x) => [x.amount, x.method]), sAdd: sAdd.map((x) => [x.amount, x.method]) });
    const nInc = rd('data/notifications.json', []).filter((n) => /ÎNCASARE/.test(n.title) && /Card de Sărbători/.test(n.text || ''));
    check('CS', 'one notice per card paid (no second „ÎNCASARE” line for it)', nInc.length === 0, nInc.map((n) => n.title));
    const MON = require('../api/_lib/money');
    check('CS', 'the totals that read Încasări count the cards once: 990 + 1.470 + 290 + 490 + 490', MON.net(csales()) === 990 + 1470 + 290 + 490 + 490, MON.net(csales()));
    const bf = rd(CSK, []);
    bf.push({ id: 'paid-before', created: new Date().toISOString(), name: 'Proba Veche Platita', phone: '0755000901', city: 'Arad', tier: 290, qty: 1, amount: 290, credit: 500, cards: [{ code: 'C360-BACK-FILL', recipient: '' }], status: 'platit', paidAt: new Date().toISOString(), paidVia: 'clinica', via: 'portal', pay: 'clinica' });
    wr(CSK, bf);
    const bf1 = await CL.backfillSales(), bf2 = await CL.backfillSales();
    check('CS', 'a card paid before this: its payment written once (a second pass adds nothing)', bf1 === 1 && bf2 === 0 && csales().filter((x) => x.cardOrderId === 'paid-before').length === 1, { bf1, bf2 });
    wr(CSK, rd(CSK, []).filter((r) => r.id !== 'paid-before')); wr('data/sales.json', rd('data/sales.json', []).filter((x) => x.cardOrderId !== 'paid-before'));

    // 6. the credit used
    const code1 = p1.cards[0].code;
    const r1 = await cs('receptie', { action: 'redeem', code: code1, items: [{ name: 'LipoSonix', amount: 450 }], performer: 'e-c1', date: day(0) });
    check('CS', 'a partial use: 450 off, 2.050 left, who claimed and who did it kept', r1.ok && r1.left === 2050 && r1.claim.applied === 450 && r1.claim.rest === 0 && r1.claim.performer === 'e-c1' && r1.claim.by === 'e-rec', r1);
    const rG = await cs('receptie', { action: 'redeem', code: code1, items: [{ kind: 'gift', name: 'x', amount: 300 }] });
    const rG2 = await cs('receptie', { action: 'redeem', code: code1, items: [{ kind: 'gift', name: 'x' }] });
    const cClin = ord(o3.id).cards[0].code;
    const rGc = await cs('receptie', { action: 'redeem', code: cClin, items: [{ kind: 'gift', name: 'x' }] });
    check('CS', 'the gift as its own line (0 lei, the credit stays), once; a card paid in the clinic has none', rG.ok && rG.left === 2050 && rG.claim.items[0].amount === 0 && rG2.error === 'no_gift' && rGc.error === 'no_gift', { rG, rG2: rG2.error, rGc: rGc.error });
    const rO = await cs('receptie', { action: 'redeem', code: code1, items: [{ name: 'Pachet mare', amount: 2400 }] });
    const rE = await cs('receptie', { action: 'redeem', code: code1, items: [{ name: 'Altceva', amount: 100 }] });
    check('CS', 'more than the credit: the card goes to 0, never below, the rest is what she pays; then an empty card refuses', rO.ok && rO.left === 0 && rO.claim.applied === 2050 && rO.claim.rest === 350 && rE.error === 'empty', { rO, rE: rE.error });
    const uR = await cs('receptie', { action: 'undo', code: code1 });
    const uA = await cs('admin', { action: 'undo', code: code1 });
    const lsU = await cs('admin', { action: 'list', scan: false });
    const v1 = lsU.cards.find((c) => c.code === code1) || {};
    check('CS', 'undo the last use: the owner only; the credit comes back (2.050), the state „activ”', uR._status === 403 && uA.ok && uA.left === 2050 && v1.state === 'activ' && v1.left === 2050 && v1.used === 450, { uR: uR._status, uA, v1: v1.state });
    const realNow = Date.now;
    Date.now = () => Date.parse('2027-07-01T09:00:00Z');
    const rX = await cs('receptie', { action: 'redeem', code: code1, items: [{ name: 'LipoSonix', amount: 100 }] });
    const lsX = await cs('admin', { action: 'list', scan: false });
    Date.now = realNow;
    check('CS', 'after 30.06.2027: „expirat”, cannot be used', rX.error === 'expired' && (lsX.cards.find((c) => c.code === code1) || {}).state === 'expirat', { rX, st: (lsX.cards.find((c) => c.code === code1) || {}).state });

    // a paid card cancelled by the owner (never one used): a refund row in Încasări, dated today; the totals go down by it
    const vR = await cs('receptie', { action: 'void', id: add.reservation.id });
    const vUsed = await cs('admin', { action: 'void', id: on1.id });
    const vOk = await cs('admin', { action: 'void', id: add.reservation.id, reason: 'proba' });
    const vAgain = await cs('admin', { action: 'void', id: add.reservation.id });
    const refRow = rd('data/sales.json', []).find((x) => x.kind === 'refund' && x.cardOrderId === add.reservation.id);
    check('CS', 'a paid card cancelled: the owner only, not once used; a refund of -490 in Încasări today (refundOf the payment), the order cancelled, a second time 409', vR._status === 403 && vUsed._status === 409 && vUsed.error === 'used' && vOk.ok && refRow && refRow.amount === -490 && refRow.refundOf === sAdd[0].id && refRow.date === day(0) &&
      ord(add.reservation.id).status === 'anulat' && vAgain._status === 409 && MON.net(csales().filter((x) => x.cardOrderId === add.reservation.id)) === 0, { vR: vR._status, vUsed, vOk, refRow });

    // 7. her card's picture (the team) and Clubul 360's page
    const img = await fetch('http://127.0.0.1:' + PORT + '/api/card-sarbatori?img=' + code1, { headers: { cookie: cookieFor('e-rec', 'receptie') } });
    const buf = Buffer.from(await img.arrayBuffer());
    const imgAnon = await fetch('http://127.0.0.1:' + PORT + '/api/card-sarbatori?img=' + code1);
    check('CS', 'the card\'s picture: a PNG for the team, 401 for the public', img.status === 200 && buf[0] === 0x89 && buf[1] === 0x50 && buf.length > 50000 && imgAnon.status === 401, { s: img.status, n: buf.length, anon: imgAnon.status });
    const club3 = rd(CLK, []).length;
    const j1 = await pub({ name: 'Proba Club', phone: '0755000888', consent: true }, null, null, 'club-360');
    const j2 = await pub({ name: 'Proba Club', phone: '0755 000 888', consent: true }, null, null, 'club-360');
    const j3 = await pub({ name: 'Proba Card Club', phone: '0755000999', consent: true, code: cClin }, null, null, 'club-360');
    const j4 = await pub({ code: 'C360-NUEX-ISTA' }, null, null, 'club-360');
    const j5 = await pub({ name: 'Proba Club', phone: '0755000889' }, null, null, 'club-360');
    check('CS', 'Clubul 360: a place on the list (once per phone), marked card holder when she comes with her card\'s code; consent asked', j1.ok && j1.place === club3 + 1 && !j1.holder && j2.again && rd(CLK, []).length === club3 + 2 && j3.holder === true && j4.ok && j4.holder === false && j5.error === 'missing_consent', { j1, j2, j3, j4, j5 });

    // 8. myPOS's own notification: only with a signature that holds (no certificate here: nothing paid)
    const waitN = await pub(Object.assign({}, me, { phone: '0755000123', tier: 490 }));
    const nf = await fetch('http://127.0.0.1:' + PORT + '/api/card-notify', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ IPCmethod: 'IPCPurchaseNotify', Amount: '490.00', Currency: 'RON', OrderID: 'X1', IPC_Trnref: '99' }).toString() });
    check('CS', 'myPOS\'s notification without a signature that holds: OK to myPOS, nothing paid', nf.status === 200 && (await nf.text()) === 'OK' && ord(waitN.id).status === 'asteptare', ord(waitN.id).status);

    // 9. the reminders: 14 days active with credit left and no booking (once), not at night
    const lst = rd(CSK, []);
    const pr = lst.find((r) => r.id === o3.id); pr.paidAt = new Date(Date.now() - 15 * 864e5).toISOString(); wr(CSK, lst);
    const tenRo = Date.parse(day(0) + 'T08:00:00Z'), nightRo = Date.parse(day(0) + 'T01:00:00Z');
    const rmN = await CL.reminders(nightRo);
    const rm1 = await CL.reminders(tenRo);
    const rm2 = await CL.reminders(tenRo);
    const prc = ord(o3.id).cards;
    check('CS', 'reminders: 14 days with credit and no booking, each card once (WhatsApp not connected here: marked „netrimis”), none at night', rmN.sent === 0 && !rmN.due && rm1.due === 3 && rm2.due === 0 && prc.every((c) => c.remind && /^netrimis/.test(c.remind.d14)), { rmN, rm1, rm2 });
    const rmE = await CL.reminders(Date.parse('2027-05-02T08:00:00Z'));
    check('CS', 'before the end: 60 days left → the 60-day reminder to every card with credit', rmE.due >= 4 && rd(CSK, []).some((r) => r.cards.some((c) => c.remind && c.remind.e60)), rmE);
    wr(CSK, []); wr(CLK, []); wr('data/card-sarbatori-links.json', {}); wr('data/card-sarbatori-stock.json', {});
    wr('data/sales.json', rd('data/sales.json', []).filter((x) => !x.cardOrderId));
  }

  // the period of every page with numbers (the owner, 2.12: exact days and „Tot timpul” everywhere, portal-range.js): each
  // endpoint takes since / until (or period=max) and gives those days; the old ?days= / ?period= still work; where the data
  // stops (Meta's 37 months, the site's first day, a cap), the answer says so in one line; days all before the data: none
  {
    const R = require('../api/_lib/range');
    const r1 = R.dayRange({ since: '2026-11-13', until: '2026-11-12' }), r2 = R.dayRange({ period: 'max' }), r3 = R.dayRange({ days: 7 }), r4 = R.dayRange({ since: '2026-10-01', until: '2026-10-02' }, { first: '2026-10-14' });
    const r5 = R.dayRange({ since: '2026-10-01', until: '2026-10-20' }, { first: '2026-10-14' });
    let r6 = null; try { r6 = R.dayRange({ days: '1e9' }); } catch (e) { r6 = { threw: e.message }; }
    check('per', 'range.js: exact days in order, Tot timpul without a first day, the old ?days=7, days all before the data none, a part before it from its first, a huge ?days capped', r1.since === '2026-11-12' && r1.until === '2026-11-13' && r1.days === 2 &&
      r2.all && r2.since === '' && r2.until === TODAY && r3.since === day(-6) && r3.until === TODAY && r4.empty && r4.days === 0 && !R.daysOf(r4, 92, '2026-10-14').list.length &&
      r5.since === '2026-10-14' && r5.cutFirst && !r5.empty && r6 && !r6.threw && r6.until === TODAY && r6.days > 3000 && R.dayRange({}) === null, { r4, r5, r6 });
    const k1 = await api('admin', 'kpi', null, 'period=custom&since=' + day(-3) + '&until=' + day(-2));
    const k2 = await api('admin', 'kpi', null, 'period=max');
    check('per', 'KPI: two exact days, and Tot timpul from 16 oct', k1.range && k1.range.since === day(-3) && k1.range.until === day(-2) && k1.trend.length === 2 && k2.range && k2.range.since === '2026-10-16' && k2.range.until === TODAY, { k1: k1.range, k2: k2.range });
    const s1 = await api('admin', 'site-pulse', null, 'view=stats&from=' + day(-2) + '&to=' + day(-1));
    const s2 = await api('admin', 'site-pulse', null, 'view=stats&period=max');
    const s3 = await api('admin', 'site-pulse', null, 'view=stats&since=2026-01-01&until=' + TODAY);
    check('per', 'Site: exact days; Tot timpul from its first counted day (7 nov); a day before it says so', s1.period && s1.period.start === day(-2) && s1.period.end === day(-1) && s1.period.n === 2 && !s1.period.clipped &&
      s2.period && s2.period.start === '2026-11-07' && s3.period && s3.period.start === '2026-11-07' && /7 nov 2026/.test(s3.period.clipped), { s1: s1.period && [s1.period.start, s1.period.end], s2: s2.period && s2.period.start, s3: s3.period && s3.period.clipped });
    const o1 = await api('admin', 'portal-orders', null, 'since=' + day(-6) + '&until=' + TODAY), o2 = await api('admin', 'portal-orders', null, 'period=max'), o3 = await api('admin', 'portal-orders', null, 'days=7');
    const in7 = (o3.rows || []).every((x) => Date.parse(x.at) >= Date.now() - 7 * 864e5 - 60e3), has1 = (o1.rows || []).every((x) => (o3.rows || []).some((y) => y.id === x.id));
    check('per', 'Comenzi și plăți: exact days, Tot timpul, the old ?days=7 the last 7 × 24 hours (its days in it)', o1.since === day(-6) && o1.until === TODAY && o2.all === true && o2.rows.length >= o1.rows.length && o3.days === 7 && in7 && has1, { o1: [o1.since, o1.until, (o1.rows || []).length], o2: [o2.all, (o2.rows || []).length], o3: [o3.days, (o3.rows || []).length, in7, has1] });
    // ?days=N as api/claude-report.js reads it (pay, paydiag, cardsales): a rolling window, whatever the hour; capped, never a 500
    const idx0 = rd('data/pay-index.json', []);
    const win = (h) => { const id = 'C360-qawin' + h + 'x0', at = new Date(Date.now() - h * 3600e3).toISOString(); wr('data/pay/' + id + '.json', { id, key: 'kw' + h, kind: 'shop', ref: 'rw', amount: 100, full: 200, title: 'Comandă online: Proba fereastră', city: 'Timișoara', name: 'Proba Fereastra', phone: '07229990' + h, status: 'open', createdAt: at, paidAt: '', provider: 'requests', src: { tag: {}, at } }); return { id, at, kind: 'shop' }; };
    wr('data/pay-index.json', idx0.concat([win(25), win(23)]));
    const w1 = await api('admin', 'portal-orders', null, 'days=1'), w2 = await api('admin', 'portal-orders', null, 'days=1e9'), w3 = (await require('../api/_lib/pay-orders').list({ days: 1 })).rows.map((x) => x.id);
    const w1ids = (w1.rows || []).map((x) => x.id);
    wr('data/pay-index.json', idx0); ['C360-qawin23x0', 'C360-qawin25x0'].forEach((id) => { try { fs.unlinkSync(f('data/pay/' + id + '.json')); } catch (e) { /* gone */ } });
    check('per', 'Comenzi și plăți: the old ?days=1 is the last 24 hours (23 h ago in, 25 h ago out); ?days=1e9 is 120 days, not a 500', w1ids.includes('C360-qawin23x0') && !w1ids.includes('C360-qawin25x0') && w3.includes('C360-qawin23x0') && !w3.includes('C360-qawin25x0') && w2._status === 200 && w2.days === 120, { w1: w1ids, w3, w2: [w2._status, w2.days] });
    const a1 = await api('admin', 'portal-activity', null, 'since=' + day(-1) + '&until=' + TODAY), a2 = await api('admin', 'portal-activity', null, 'days=1'), a3 = await api('manager', 'portal-activity', null, 'period=max');
    check('per', 'Activitate: exact days (the old ?days=1 too); still the owner\'s only', a1.ok && a1.since === day(-1) && a1.until === TODAY && Array.isArray(a2.lines) && a3._status === 403, { a1: [a1.since, a1.until], a3: a3._status });
    const l1 = await api('admin', 'portal-leadfilter', { action: 'get', since: day(-6), until: TODAY }), l2 = await api('admin', 'portal-leadfilter', { action: 'get' });
    check('per', 'Formular pachete: the days asked as `range` (7 days = the week), nothing asked as before', l1.range && l1.since === day(-6) && l1.range.leads === l1.week.leads && !l2.range && l2.week, { l1: l1.range, l2: !!l2.range });
    const g1 = await api('manager', 'portal-manager', { action: 'rules', since: day(-2), until: day(-1) }), g2 = await api('manager', 'portal-manager', { action: 'rules', period: 'azi' });
    check('per', 'Reguli: exact days (from the regulation\'s first day), azi as before', g1.ok && g1.to === day(-1) && g1.from <= day(-1) && g2.ok && g2.to === TODAY && g2.period === 'azi', { g1: [g1.from, g1.to], g2: [g2.from, g2.to, g2.period] });
    const AM = require('../api/ads-manager');
    const m1 = AM.dayRange({ since: '2020-01-01', until: day(-1) }), m2 = AM.dayRange({ from: day(-3), to: day(-2) });
    check('per', 'Reclame: a day older than Meta\'s 37 months starts at its first day (and says it was cut); ?from=&to= like ?since=&until=', m1.since > '2023-01-01' && m1.cut === '2020-01-01' && m1.until === day(-1) && m2.since === day(-3) && m2.until === day(-2) && !m2.cut, { m1, cut: m1.cut, m2 });
    const TT = require('../api/_lib/ads-top').ttlOf, ttl = [TT({ since: TODAY, until: TODAY }, TODAY), TT({ since: day(-6), until: TODAY }, TODAY), TT({ since: day(-6), until: day(-1) }, TODAY), TT(null, TODAY)];
    check('per', 'Clasament: days up to today kept 10 minutes like Azi (7 zile, exact days), days all past and Tot timpul 30', ttl.join() === [10, 10, 30, 30].map((m) => m * 60e3).join(), ttl);
    // days all before the data: none, never the first day's numbers in their place; a huge ?days: capped, never a 500
    const s4 = await api('admin', 'site-pulse', null, 'view=stats&from=2026-10-01&to=2026-10-31'), s5 = await api('admin', 'site-pulse', null, 'view=stats&days=1000000000'), s6 = await api('admin', 'site-pulse', null, 'view=funnel&from=2026-10-01&to=2026-10-31');
    check('per', 'Site: days all before its first (October) none, with the line; ?days=1e9 from 7 nov; the funnel of October empty, not 14 days', s4.period && s4.period.n === 0 && s4.period.start === '2026-10-01' && !s4.period.views && !s4.period.visitors && /7 nov 2026/.test(s4.period.clipped) &&
      s5._status === 200 && s5.period && s5.period.start === '2026-11-07' && s5.period.end === TODAY && s6._status === 200 && Array.isArray(s6.days) && !s6.days.length, { s4: s4.period && [s4.period.start, s4.period.n, s4.period.clipped], s5: [s5._status, s5.period && s5.period.start], s6: [s6._status, s6.days && s6.days.length] });
    const a4 = await api('admin', 'portal-activity', null, 'since=2026-09-01&until=2026-09-30'), l3 = await api('admin', 'portal-leadfilter', { action: 'get', days: 1e9 });
    const g3 = await api('manager', 'portal-manager', { action: 'rules', since: '2026-11-01', until: '2026-11-10' });
    const g3n = g3.cities ? Object.values(g3.cities).reduce((n, b) => n + b.late.length + b.noIn.length + b.noOut.length + b.unmarked.length + b.sheets.length + b.photos.length + b.desk.length, 0) : -1;
    check('per', 'Activitate of September and Reguli of 1-10 nov (before the regulation): none, the days asked kept; Formular pachete ?days=1e9 not a 500', a4.ok && Array.isArray(a4.lines) && !a4.lines.length && a4.since === '2026-09-01' && a4.until === '2026-09-30' &&
      g3.ok && g3.from === '2026-11-01' && g3.to === '2026-11-10' && g3n === 0 && l3._status === 200 && l3.ok, { a4: [a4.since, a4.until, (a4.lines || []).length], g3: [g3.from, g3.to, g3n], l3: l3._status });
    // Reguli over a long period: every visit's client card is read (no silent stop at 160); past CAP (400 clients) the newest are,
    // and the answer says so in one line
    const ap0 = rd('data/appointments.json', []), fd = '2026-06-15';
    wr('data/appointments.json', ap0.concat(Array.from({ length: 410 }, (_, i) => ({ id: 'fxr-' + i, date: fd, time: String(8 + Math.floor(i / 60)).padStart(2, '0') + ':' + String(i % 60).padStart(2, '0'), location: 'Timișoara', cosmeticianId: 'e-c1', clientName: 'Proba Regula ' + i, clientId: 'cl-fxr-' + i, treatment: 'Consultație gratuită', status: 'finalizata', createdAt: fd + 'T06:00:00Z' }))));
    const RL = require('../api/_lib/rules'), cap = await RL.compute({ clinics: ['Timișoara'], team: null, since: '2026-06-01', range: { since: fd, until: fd } });
    wr('data/appointments.json', ap0);
    const capN = cap.cities['Timișoara'].sheets.filter((x) => /^fxr-/.test(x.id)).length, newest = cap.cities['Timișoara'].sheets.some((x) => x.id === 'fxr-409') && !cap.cities['Timișoara'].sheets.some((x) => x.id === 'fxr-0');
    check('per', 'Reguli: 410 clients in the period, 400 checked (the newest), never a silent 160; the cut said in one line', capN === 400 && newest && /400 de cliente din 410/.test(cap.cut), { capN, newest, cut: cap.cut });
    // reading is not a change: Pâlnia organică's days and Reguli are no lines in Activitate
    const fn1 = await api('admin', 'portal-content', { action: 'funnel', since: day(-6), until: TODAY });
    const acts = ((await api('admin', 'portal-activity', null, 'days=1')).lines || []).filter((x) => (x.path === 'portal-content' && x.action === 'funnel') || (x.path === 'portal-manager' && ['rules', 'today', 'ready'].includes(x.action)));
    check('per', 'Pâlnia organică of exact days answers; it and Reguli are no lines in Activitate', fn1.ok && !!fn1.funnel && !acts.length, { fn1: fn1._status, acts: acts.map((x) => x.path + ':' + x.action) });
  }
  // TR. Transit reclame (the owner, 2.12): a new ad (a job with transit, api/_lib/ads-transit.js) waits for his yes. Nothing
  // is made before it (the M2 ads of the code included); his yes only writes it down and the 5-minute clock
  // (api/ads-site-tick.js) makes it, through qa/server.cjs's publish stub (never Meta); a rejected one never; a changed one
  // (its words, or its picture's content under the same name) goes back to him; one refused ad never holds the others; two
  // runs at once make one campaign; a job done takes no card back (409); the Google Ads script never sees what he hasn't
  // approved; a look at the list tells nobody anything, only his page on screen (POST seen); what waits is one line per kind
  // in his bell („N reclame de aprobat”, „N reel-uri de aprobat”, _lib/wait-push.js) that follows the count
  {
    const AO = require('../api/_lib/ads-once'), WP = require('../api/_lib/wait-push'), M = require('../api/_lib/meta-ads'), BR = require('../api/_lib/gads-bridge');
    const night0 = process.env.C360_NIGHT; process.env.C360_NIGHT = 'off'; // the day's rules first (the checks run at any hour)
    const cron0 = process.env.CRON_SECRET; process.env.CRON_SECRET = 'qa-cron-key';
    const calls = () => { try { return JSON.parse(fs.readFileSync(path.join(DATA, 'qa-meta-calls.json'), 'utf8')); } catch (e) { return []; } };
    const pubs = (n) => calls().slice(n).filter((c) => c.fn === 'publish');
    const tick = () => fetch('http://127.0.0.1:' + PORT + '/api/ads-site-tick', { headers: { authorization: 'Bearer qa-cron-key' } }).then((r) => r.json());
    const raw = (id, role, body, headers) => fetch('http://127.0.0.1:' + PORT + '/api/ads-transit', { method: 'POST', headers: Object.assign({ cookie: cookieFor(id, role), 'content-type': 'application/json' }, headers || {}), body: JSON.stringify(body) })
      .then(async (r) => Object.assign((await r.json().catch(() => ({}))) || {}, { _status: r.status }));
    const recs = () => rd('data/ads-transit.json', {}).items || {};
    const onceNow = () => rd('data/ads-once.json', {});
    const ad = (k, name, image) => ({ name: 'C360 · ' + k + ' · ' + name, image: image || 'lot28-w3-cautam-tm.jpg', text: 'Text de probă, ' + name, headlines: ['T1', 'T2', 'T3'], description: 'Descriere' });
    const camp = (k, city, name, form, list) => ({ name: 'C360 · ' + k + ' · ' + name, city, budget: 30, formId: form, ads: list || [ad(k, name)] });
    const site = (campaigns, more) => Object.assign({ cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed'], campaigns }, more || {});
    const mine = [];
    const push = (j) => { AO.JOBS.push(j); mine.push(j); return j; };
    const cardsOf = async (j) => { const L = await api('admin', 'ads-transit'); return { L, w: (L.waiting || []).filter((x) => x.job === j.id), d: (L.decided || []).filter((x) => x.job === j.id) }; };
    const yes = (list) => api('admin', 'ads-transit', { action: 'approve', items: list.map((x) => ({ id: x.id, fp: x.fp })) });
    // the clinic's own jobs of the code are all done here, as on the live account, except the ones with transit (the M2 ads)
    const o0 = onceNow(); o0.done = o0.done || {};
    AO.JOBS.filter((j) => !j.transit).forEach((j) => { o0.done[j.id] = o0.done[j.id] || new Date(Date.now() - 864e5).toISOString(); });
    wr('data/ads-once.json', o0);
    const M2 = AO.JOBS.filter((j) => j.transit && /^leads-m2-/.test(j.id)), M2C = new Set(M2.flatMap((j) => j.site.campaigns.map((c) => c.name)));
    const pub0 = M.publish, vid0 = M.videoUpload, call0 = M.call, act0 = M.act, fetch0 = global.fetch;
    const FC = require('../api/_lib/fb-form-create'), form0 = FC.postForm, forms = [];
    FC.postForm = async (store, p) => { forms.push(p); return { id: String(1000000000000050 + forms.length) }; }; // a B2B form made again: never Meta
    try {
      // nothing without his yes: the clock runs and makes nothing (the 7 M2 cards of the code wait)
      const job = push({ id: 'chk-transit-2026-12-02', transit: true, why: 'Verificarea porții', site: site([camp('TM', 'Timișoara', 'Poarta A', '1000000000000009'), camp('AR', 'Arad', 'Poarta B', '1000000000000010')]) });
      const n0 = calls().length;
      const t0 = await tick();
      const { L, w } = await cardsOf(job);
      const m2 = (L.waiting || []).filter((x) => M2.some((j) => j.id === x.job));
      check('TR', 'not approved: the clock never makes it, nor the M2 ads of the code (their 7 cards wait)', !pubs(n0).length && M2.length === 2 && m2.length === 7 && !((onceNow().site || {})[job.id]) && !onceNow().done[job.id], { t0, m2: m2.length, calls: calls().slice(n0) });
      const a = w.find((x) => x.name === 'C360 · TM · Poarta A'), b = w.find((x) => x.name === 'C360 · AR · Poarta B');
      const rcp = await api('receptie', 'ads-transit'), mgr = await api('manager', 'ads-transit', { action: 'approve', items: a ? [{ id: a.id, fp: a.fp }] : [] });
      check('TR', 'the owner sees each ad as a card; reception and the manager get 403, nothing published', !!a && !!b && rcp._status === 403 && mgr._status === 403 && !pubs(n0).length, { a: !!a, b: !!b, rcp: rcp._status, mgr: mgr._status });
      const stale = await api('admin', 'ads-transit', { action: 'approve', items: [{ id: a.id, fp: '000000000000' }] });
      check('TR', 'a yes on another version than the one that would go live: not taken', (stale.stale || []).includes(a.id) && !pubs(n0).length, stale.stale);
      await api('admin', 'ads-transit', { action: 'reject', items: [{ id: b.id, fp: b.fp }] });
      const y1 = await yes([a]);
      const asA = (y1.decided || []).find((x) => x.id === a.id) || {};
      check('TR', 'his yes only writes it down: the request publishes nothing, the card says „Se publică”', (y1.done || []).includes(a.id) && !pubs(n0).length && asA.state === 'publishing' && !('ran' in y1), { state: asA.state, pubs: pubs(n0) });
      const t1 = await tick();
      check('TR', 'the 5-minute clock then makes it, through the publish stub, only the ad he approved', pubs(n0).length === 1 && pubs(n0)[0].campaign === 'C360 · TM · Poarta A' && ((await cardsOf(job)).d.find((x) => x.id === a.id) || {}).state === 'made', { t1, pubs: pubs(n0) });
      const recA = recs()[a.id] || {};
      check('TR', 'the record: who, when, the history', recA.status === 'approved' && recA.by === 'e-adm' && !!recA.decidedAt && (recA.history || []).some((h) => h.what === 'approve'), recA);
      const once1 = onceNow();
      check('TR', 'rejected: never made; the job closed once nothing of it waits', pubs(n0).length === 1 && !!(once1.done || {})[job.id] && !(((once1.site || {})[job.id] || {})['C360 · AR · Poarta B'] || {}).ads, { done: (once1.done || {})[job.id] });
      // a job done is closed: its rejected card can't come back, its row says so (the page offers no „Înapoi”)
      const back = await api('admin', 'ads-transit', { action: 'undo', items: [{ id: b.id }] });
      const rowB = (await cardsOf(job)).d.find((x) => x.id === b.id) || {};
      check('TR', 'undo on a card of a job already done: 409, it stays rejected, its row is closed', back._status === 409 && back.error === 'job_done' && (recs()[b.id] || {}).status === 'rejected' && rowB.closed === true && rowB.state === 'rejected', { status: back._status, state: rowB.state, closed: rowB.closed });
      // approved but not made yet (it starts in an hour), then changed in the code: back to him, nothing made
      const job2 = push({ id: 'chk-transit2-2026-12-02', transit: true, why: 'A doua', notBefore: new Date(Date.now() + 3600e3).toISOString(), site: site([camp('TM', 'Timișoara', 'Poarta C', '1000000000000011')]) });
      const c = (await cardsOf(job2)).w[0];
      const y2 = await yes([c]);
      job2.site.campaigns[0].ads[0].text = 'Alt text, după aprobare';
      await tick();
      const rec2 = recs()[c.id] || {};
      check('TR', 'changed after his yes, before it was made: back to him as „Refăcută”, nothing made', (y2.done || []).includes(c.id) && ((y2.decided || []).find((x) => x.id === c.id) || {}).state === 'scheduled' && rec2.status === 'pending' && !!rec2.redone && pubs(n0).length === 1, rec2);
      // the change he asks: a note needed, kept for Claude (Bearer key: read only)
      const noNote = await api('admin', 'ads-transit', { action: 'change', items: [{ id: c.id, fp: rec2.fp }] });
      const asked = await api('admin', 'ads-transit', { action: 'change', note: 'Altă poză', items: [{ id: c.id, fp: rec2.fp }] });
      const hadKey = process.env.CREATIVE_SSO_SECRET;
      process.env.CREATIVE_SSO_SECRET = hadKey || 'qa-claude-key';
      const asClaude = await fetch('http://127.0.0.1:' + PORT + '/api/ads-transit', { headers: { authorization: 'Bearer ' + process.env.CREATIVE_SSO_SECRET } }).then((r) => r.json());
      const byClaude = await fetch('http://127.0.0.1:' + PORT + '/api/ads-transit', { method: 'POST', headers: { authorization: 'Bearer ' + process.env.CREATIVE_SSO_SECRET, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'undo', items: [{ id: c.id }] }) });
      if (!hadKey) delete process.env.CREATIVE_SSO_SECRET;
      check('TR', 'a change: needs a note, Claude reads it (Bearer), only the owner decides', noNote._status === 400 && (asked.done || []).includes(c.id) &&
        ((asClaude.decided || []).find((x) => x.id === c.id) || {}).note === 'Altă poză' && byClaude.status === 401, { noNote: noNote._status, claudePost: byClaude.status });

      // the picture is pinned by what it is, not by its name: one that can't be read keeps his yes and publishes nothing; a
      // new one under the same name after his yes is not published, its card goes back to him as „Refăcută”
      const PIC = 'https://www.centrul360.com/brand_asset/ads/qa-swap-tm.jpg', PIC2 = 'https://raw.githubusercontent.com/geotimo88898-lgtm/centrul360-website/main/brand_asset/ads/qa-swap-tm.jpg';
      const jpg = (fill) => { const x = Buffer.alloc(20000, fill); x[0] = 0xff; x[1] = 0xd8; return x; };
      let picBuf = jpg(1), picTag = '"v1"', picDown = false;
      global.fetch = async (u, o) => {
        const s = String((u && u.url) || u);
        if (s !== PIC && s !== PIC2) return fetch0(u, o);
        if (picDown) throw new Error('offline');
        const head = String((o && o.method) || 'GET').toUpperCase() === 'HEAD';
        return new Response(head ? null : picBuf, { status: 200, headers: { etag: picTag, 'content-length': String(picBuf.length) } });
      };
      const job3 = push({ id: 'chk-transit-pic-2026-12-02', transit: true, why: 'Poza', site: site([camp('TM', 'Timișoara', 'Poza', '1000000000000012', [ad('TM', 'Poza', 'qa-swap-tm.jpg')])]) });
      const p3 = (await cardsOf(job3)).w[0] || {};
      await yes([p3]);
      picDown = true;
      await AO.run({ clock: true, only: [job3.id] });
      const r3a = recs()[p3.id] || {};
      check('TR', 'a picture that can\'t be read now: his yes stays, nothing is published unchecked', !!p3.fp && r3a.status === 'approved' && r3a.fp === p3.fp && pubs(n0).length === 1, { status: r3a.status, pubs: pubs(n0).length });
      picDown = false; picBuf = jpg(2); picTag = '"v2"';
      await AO.run({ clock: true, only: [job3.id] });
      const r3b = recs()[p3.id] || {};
      check('TR', 'a new picture saved under the same name after his yes: not published, back to him as „Refăcută”', r3b.status === 'pending' && !!r3b.redone && r3b.fp !== p3.fp && pubs(n0).length === 1, { status: r3b.status, redone: r3b.redone, pubs: pubs(n0).length });
      const p3b = (await cardsOf(job3)).w[0] || {}, src3 = (x) => String(((x || {}).creative || {}).src || '');
      check('TR', 'the card asks for the picture by what it is: the new one under the same name has its own address (never the copy his phone kept)',
        /^\/brand_asset\/ads\/qa-swap-tm\.jpg\?v=[0-9a-f]{16}$/.test(src3(p3)) && /\?v=[0-9a-f]{16}$/.test(src3(p3b)) && src3(p3) !== src3(p3b), [src3(p3), src3(p3b)]);
      await yes([p3b]);
      await AO.run({ clock: true, only: [job3.id] });
      check('TR', 'his yes on the new picture: that one goes on Meta', pubs(n0).length === 2 && pubs(n0)[1].ad === 'C360 · TM · Poza', pubs(n0).map((x) => x.ad));
      global.fetch = fetch0;

      // one refused ad never holds the others: its own reason on its card, the next ad and campaign are made
      const job4 = push({ id: 'chk-transit-each-2026-12-02', transit: true, why: 'Fiecare', site: site([camp('TM', 'Timișoara', 'Unu', '1000000000000013', [ad('TM', 'Unu A'), ad('TM', 'Unu B')]), camp('AR', 'Arad', 'Doi', '1000000000000014')]) });
      const w4 = (await cardsOf(job4)).w, idA = (w4.find((x) => x.name === 'C360 · TM · Unu A') || {}).id;
      await yes(w4);
      const refuse = async (conn, media, s) => (s.adName === 'C360 · TM · Unu A' ? { error: 'Reclama: Meta a refuzat poza de probă' } : pub0(conn, media, s));
      M.publish = refuse;
      const n4 = calls().length;
      await AO.run({ clock: true, only: [job4.id] });
      M.publish = pub0;
      const d4 = (await cardsOf(job4)).d, st4 = (name) => d4.find((x) => x.name === name) || {};
      check('TR', 'a refused ad does not block the next approved one: its own reason on its card, the others on Meta',
        pubs(n4).map((x) => x.ad).sort().join('|') === 'C360 · AR · Doi|C360 · TM · Unu B' && st4('C360 · TM · Unu A').state === 'error' && /refuzat poza de probă/.test(st4('C360 · TM · Unu A').error || '') &&
        !st4('C360 · TM · Unu A').final && st4('C360 · TM · Unu B').state === 'made' && st4('C360 · AR · Doi').state === 'made' && !onceNow().done[job4.id], { pubs: pubs(n4).map((x) => x.ad), a: st4('C360 · TM · Unu A') });
      // still refused 3 days after his yes: given up for that ad only (its card says so for good), then the job closes
      const it4 = recs(); it4[idA].decidedAt = new Date(Date.now() - 4 * 864e5).toISOString(); wr('data/ads-transit.json', { items: it4 });
      M.publish = refuse;
      await AO.run({ clock: true, only: [job4.id] });
      M.publish = pub0;
      const o4 = onceNow(), e4 = ((((o4.site || {})[job4.id] || {})['C360 · TM · Unu'] || {}).adErrors || {})['C360 · TM · Unu A'] || {};
      const a4 = (await cardsOf(job4)).d.find((x) => x.id === idA) || {};
      check('TR', 'still refused 3 days after his yes: given up for that ad only (its card says so for good), the job closes',
        !!e4.gaveUp && a4.state === 'error' && a4.final === true && (o4.log || []).some((x) => x.job === job4.id && x.ad === 'C360 · TM · Unu A' && x.expired) && !!o4.done[job4.id] && pubs(n4).length === 2, { e4, a4: [a4.state, a4.final], done: o4.done[job4.id] });

      // approved days before its start: the 3 days count from the start; a video Meta still processes is never given up
      const VT = 'https://www.centrul360.com/brand_asset/ads/vsl29-a-tm.mp4', VJ = 'https://www.centrul360.com/brand_asset/ads/vsl29-a-tm.jpg';
      const job5 = push({ id: 'chk-transit-late-2026-12-02', transit: true, why: 'Video programat', notBefore: new Date(Date.now() - 60e3).toISOString(),
        site: site([camp('TM', 'Timișoara', 'Reel', '1000000000000015', [{ name: 'C360 · TM · Reel', video: { url: VT, thumb: VJ }, text: 'Text de probă', headlines: ['T1'], description: 'D' }])]) });
      const p5 = (await cardsOf(job5)).w[0] || {};
      await yes([p5]);
      const it5 = recs(); it5[p5.id].decidedAt = new Date(Date.now() - 5 * 864e5).toISOString(); wr('data/ads-transit.json', { items: it5 }); // his yes 5 days before the start
      M.videoUpload = async () => ({ pending: true, videoId: 'qa-v-pending' });
      await AO.run({ clock: true, only: [job5.id] });
      M.videoUpload = vid0;
      const o5 = onceNow(), r5 = recs()[p5.id] || {}, s5 = (await cardsOf(job5)).d.find((x) => x.id === p5.id) || {};
      check('TR', 'approved days before its start: counted from the start; a video Meta still processes is not given up (nor shown as refused)',
        r5.status === 'approved' && !o5.done[job5.id] && !(o5.log || []).some((x) => x.job === job5.id && x.expired) && s5.state === 'publishing' && !pubs(n0).some((x) => x.ad === 'C360 · TM · Reel'), { status: r5.status, state: s5.state, done: o5.done[job5.id] });
      await AO.run({ clock: true, only: [job5.id] });
      check('TR', '… and made once Meta has it', pubs(n0).some((x) => x.ad === 'C360 · TM · Reel' && x.video) && !!onceNow().done[job5.id], pubs(n0).map((x) => x.ad));
      // a video Meta never finishes: given up 3 days after his yes, said so (not as a refusal), and no longer polled
      const job16 = push({ id: 'chk-transit-stuck-2026-12-02', transit: true, why: 'Video blocat',
        site: site([camp('TM', 'Timișoara', 'Blocat video', '1000000000000026', [{ name: 'C360 · TM · Blocat video', video: { url: VT, thumb: VJ }, text: 'Text de probă', headlines: ['T1'], description: 'D' }])]) });
      const p16 = (await cardsOf(job16)).w[0] || {};
      await yes([p16]);
      const it16 = recs(); it16[p16.id].decidedAt = new Date(Date.now() - 4 * 864e5).toISOString(); wr('data/ads-transit.json', { items: it16 });
      let polls16 = 0;
      M.videoUpload = async () => { polls16++; return { pending: true, videoId: 'qa-v-stuck' }; };
      await AO.run({ clock: true, only: [job16.id] });
      await AO.run({ clock: true, only: [job16.id] });
      M.videoUpload = vid0;
      const s16 = (await cardsOf(job16)).d.find((x) => x.id === p16.id) || {};
      check('TR', 'a video Meta never finishes: given up 3 days after his yes, said so (not a refusal), the job closes, polled no more',
        polls16 === 1 && s16.state === 'error' && s16.final === true && /procesat videoul/.test(s16.error || '') && !!onceNow().done[job16.id], { polls16, s16: [s16.state, s16.final, s16.error] });

      // a reel Meta took for an earlier version (that ad refused), saved anew under the same name: his yes on the new one
      // uploads it, never the upload of the earlier one
      const VR = 'https://www.centrul360.com/brand_asset/ads/qa-reel-swap.mp4';
      let vVer = 1, lastVid = '';
      global.fetch = async (u, o) => {
        const s = String((u && u.url) || u);
        if (s !== VR) return fetch0(u, o);
        const head = String((o && o.method) || 'GET').toUpperCase() === 'HEAD', body = Buffer.alloc(30000, vVer);
        return new Response(head ? null : body, { status: 200, headers: { etag: '"r' + vVer + '"', 'content-length': String(body.length) } });
      };
      const ups = [];
      M.videoUpload = async (conn, url, name, vid) => { ups.push(vid || ''); return { videoId: vid || 'qa-meta-v' + vVer }; };
      const job15 = push({ id: 'chk-transit-reel-swap-2026-12-02', transit: true, why: 'Reel refăcut',
        site: site([camp('TM', 'Timișoara', 'Reel nou', '1000000000000025', [{ name: 'C360 · TM · Reel nou', video: { url: VR }, text: 'Text de probă', headlines: ['T1'], description: 'D' }])]) });
      await yes((await cardsOf(job15)).w);
      M.publish = async () => ({ error: 'Reclama: Meta a refuzat textul de probă' });
      await AO.run({ clock: true, only: [job15.id] });
      vVer = 2;
      M.publish = async (conn, media, s) => { lastVid = media.videoId || ''; return pub0(conn, media, s); };
      await AO.run({ clock: true, only: [job15.id] }); // finds the new reel: back to him
      const back15 = (await cardsOf(job15)).w;
      await yes(back15);
      const n15 = calls().length;
      await AO.run({ clock: true, only: [job15.id] });
      M.publish = pub0; M.videoUpload = vid0; global.fetch = fetch0;
      check('TR', 'a reel saved anew after an attempt: back to him, and his yes on it uploads it again (the earlier upload never goes live)',
        back15.length === 1 && !!back15[0].redone && ups.length === 2 && ups.every((x) => !x) && lastVid === 'qa-meta-v2' && pubs(n15).length === 1, { ups, lastVid, back: back15.length });

      // B2B: what an earlier attempt made (its picture on Meta, its creative; the ad refused) is never reused after his
      // yes on a changed picture
      const PB = 'https://www.centrul360.com/brand_asset/ads/qa-b2b-swap.jpg';
      let pbBuf = jpg(5);
      global.fetch = async (u, o) => {
        const s = String((u && u.url) || u);
        if (!/\/brand_asset\/ads\/qa-b2b-swap\.jpg$/.test(s)) return fetch0(u, o);
        const head = String((o && o.method) || 'GET').toUpperCase() === 'HEAD';
        return new Response(head ? null : pbBuf, { status: 200, headers: { etag: '"b' + pbBuf[5] + '"', 'content-length': String(pbBuf.length) } });
      };
      const posted = [];
      let adOk = false, nIds = 0;
      M.call = async (method, p, tok, params) => {
        if (method === 'GET') return { ok: true, j: { data: [] } };
        const res = /\/adimages$/.test(p) ? { ok: true, j: { images: { x: { hash: 'qa-img-' + (++nIds) } } } }
          : /\/ads$/.test(p) && !adOk ? { ok: false, j: { error: { message: 'Reclama refuzată de probă' } } } : { ok: true, j: { id: String(97000000 + (++nIds)) } };
        posted.push({ p, params, res });
        return res;
      };
      const jobB = push({ id: 'chk-transit-b2b-2026-12-02', transit: true, why: 'B2B de probă', b2b: { interest: 'Proba', form: { name: 'Proba B2B', intro: { title: 'Proba', text: 'Text de probă.' }, questions: [] },
        campaign: { name: 'C360 · Proba B2B', adsetName: 'România · proba', adName: 'Proba B2B', budget: 30, ages: [25, 60], image: 'qa-b2b-swap.jpg', cta: 'APPLY_NOW', text: 'Text de probă', headlines: ['T1', 'T2', 'T3'], description: 'D' } } });
      const oB = onceNow(); oB.b2b = oB.b2b || {}; oB.b2b[jobB.id] = { formId: '1000000000000035', formAt: new Date().toISOString(), registered: new Date().toISOString(), hints: { interests: [], behaviors: [], missing: [] } }; wr('data/ads-once.json', oB);
      await yes((await cardsOf(jobB)).w);
      await AO.run({ clock: true, only: [jobB.id] }); // the picture, the creative, the ad refused
      pbBuf = jpg(6);
      await require('../api/_lib/ads-transit').sync({ fresh: [PB] }); // the new picture seen: back to him
      const backB = (await cardsOf(jobB)).w;
      await yes(backB);
      adOk = true;
      await AO.run({ clock: true, only: [jobB.id] });
      M.call = call0; global.fetch = fetch0;
      const crB = posted.filter((x) => /\/adcreatives$/.test(x.p)).map((x) => x.res.j.id), adsB = posted.filter((x) => /\/ads$/.test(x.p));
      check('TR', 'B2B: a picture and creative made in an earlier attempt are never reused after his yes on a changed picture',
        backB.length === 1 && crB.length === 2 && crB[0] !== crB[1] && posted.filter((x) => /\/adimages$/.test(x.p)).length === 2 && adsB.length === 2 &&
        ((adsB[1].params || {}).creative || {}).creative_id === crB[1] && !!onceNow().done[jobB.id], { crB, ads: adsB.map((x) => (x.params || {}).creative), back: backB.length, done: onceNow().done[jobB.id] });
      // B2B: an attempt made its form, campaign and ad set (the ad refused); the budget and the form change and he says yes
      // again: a new form, campaign and ad set for that version; the earlier ones are never switched on
      const postedV = [], f0 = forms.length;
      let adOkV = false;
      const live = (re, keep) => postedV.filter((x) => re.test(x.p) && x.res.ok && (!keep || keep(x))).map((x) => ({ id: x.res.j.id, name: x.params.name }));
      M.call = async (method, p, tok, params) => {
        let m;
        // what the earlier attempt left on Meta, found by its name (as by a run cut short)
        if (method === 'GET') return { ok: true, j: { data: /\/leadgen_forms$/.test(p) ? forms.slice(f0).map((x, i) => ({ id: String(1000000000000051 + f0 + i), name: x.name, status: 'ACTIVE' }))
          : /\/campaigns$/.test(p) ? live(/\/campaigns$/) : (m = p.match(/^\/(\d+)\/adsets$/)) ? live(/\/adsets$/, (x) => x.params.campaign_id === m[1]) : (m = p.match(/^\/(\d+)\/ads$/)) ? live(/\/ads$/, (x) => x.params.adset_id === m[1]) : [] } };
        const res = /\/adimages$/.test(p) ? { ok: true, j: { images: { x: { hash: 'qa-img-v' + postedV.length } } } }
          : /\/ads$/.test(p) && !adOkV ? { ok: false, j: { error: { message: 'Reclama refuzată de probă' } } } : { ok: true, j: { id: String(96000000 + postedV.length) } };
        postedV.push({ p, params, res });
        return res;
      };
      const jobV = push({ id: 'chk-transit-b2b-ver-2026-12-02', transit: true, why: 'B2B, altă variantă', b2b: { interest: 'Proba', form: { name: 'Proba B2B V', intro: { title: 'Proba', text: 'Text de probă.' }, questions: [{ type: 'FULL_NAME' }] },
        campaign: { name: 'C360 · Proba B2B V', adsetName: 'România · proba V', adName: 'Proba B2B V', budget: 30, ages: [25, 60], image: 'lot28-w3-cautam-tm.jpg', cta: 'APPLY_NOW', text: 'Text de probă', headlines: ['T1', 'T2', 'T3'], description: 'D' } } });
      await yes((await cardsOf(jobV)).w);
      await AO.run({ clock: true, only: [jobV.id] }); // its form, campaign and ad set (30 lei) made, the ad refused
      jobV.b2b.campaign.budget = 15; jobV.b2b.form.questions = [{ type: 'FULL_NAME' }, { type: 'PHONE' }];
      const backV = (await cardsOf(jobV)).w;
      await yes(backV);
      adOkV = true;
      const kV = postedV.length;
      await AO.run({ clock: true, only: [jobV.id] });
      M.call = call0;
      const sentV = (re, from) => postedV.slice(from || 0).filter((x) => re.test(x.p)), setsV = sentV(/\/adsets$/), campsV = sentV(/\/campaigns$/), adV = sentV(/\/ads$/, kV);
      const onV = postedV.slice(kV).filter((x) => (x.params || {}).status === 'ACTIVE' && !/\/ads$/.test(x.p)).map((x) => x.p);
      check('TR', 'B2B: his yes on a new budget and form after an attempt made its campaign: a new form, campaign and ad set for it; the earlier never switched on',
        backV.length === 1 && forms.length - f0 === 2 && (forms[forms.length - 1].questions || []).length === 2 && setsV.length === 2 && campsV.length === 2 &&
        Number(setsV[1].params.daily_budget) < Number(setsV[0].params.daily_budget) && adV.length === 1 && adV[0].params.adset_id === setsV[1].res.j.id &&
        onV.join() === ['/' + setsV[1].res.j.id, '/' + campsV[1].res.j.id].join() && !!onceNow().done[jobV.id],
        { back: backV.length, forms: forms.length - f0, sets: setsV.map((x) => x.res.j.id + ' ' + x.params.daily_budget), ad: adV.map((x) => x.params.adset_id), on: onV });
      // B2B: a run cut while Meta made its form (its id never written down), then 20 minutes. The same version next: that
      // form taken, none made twice. Its questions changed and his yes again: a new form for them, never the earlier one
      const pageF = [], postedF = [], formStub = FC.postForm;
      let cutF = null;
      FC.postForm = async (store, p) => {
        const id = String(1000000000000090 + pageF.length);
        pageF.push({ id, name: p.name, status: 'ACTIVE', created_time: new Date().toISOString().replace(/\.\d+Z$/, '+0000'), questions: (p.questions || []).length });
        if (cutF) { cutF(); return new Promise(() => {}); } // Meta made it; the run stops before it is written down
        return { id };
      };
      M.call = async (method, p, tok, params) => {
        if (method === 'GET') return { ok: true, j: { data: /\/leadgen_forms$/.test(p) ? pageF.map((x) => ({ id: x.id, name: x.name, status: x.status, created_time: x.created_time })) : [] } };
        const res = /\/adimages$/.test(p) ? { ok: true, j: { images: { x: { hash: 'qa-img-f' + postedF.length } } } } : { ok: true, j: { id: String(95000000 + postedF.length) } };
        postedF.push({ p, params, res });
        return res;
      };
      const back20 = (t) => new Date(Date.parse(t) - 20 * 60e3).toISOString();
      const cutForm = async (j) => {
        const inside = new Promise((r) => { cutF = r; });
        await Promise.race([inside, AO.run({ clock: true, only: [j.id] })]);
        cutF = null;
        const o = onceNow(), b = (o.b2b || {})[j.id];
        o.running = back20(new Date().toISOString());
        if (b && b.since) b.since = back20(b.since);
        wr('data/ads-once.json', o);
        pageF.forEach((x) => { x.created_time = back20(x.created_time); });
      };
      const formOfAd = () => { const x = postedF.filter((y) => /\/adcreatives$/.test(y.p)).pop(); return x ? x.params.object_story_spec.link_data.call_to_action.value.lead_gen_form_id : ''; };
      const b2bJob = (k) => push({ id: 'chk-transit-b2b-cut-' + k.toLowerCase() + '-2026-12-02', transit: true, why: 'B2B tăiat ' + k, b2b: { interest: 'Proba', form: { name: 'Proba B2B F' + k, intro: { title: 'Proba', text: 'Text de probă.' }, questions: [{ type: 'FULL_NAME' }] },
        campaign: { name: 'C360 · Proba B2B F' + k, adsetName: 'România · proba F' + k, adName: 'Proba B2B F' + k, budget: 30, ages: [25, 60], image: 'lot28-w3-cautam-tm.jpg', cta: 'APPLY_NOW', text: 'Text de probă', headlines: ['T1', 'T2', 'T3'], description: 'D' } } });
      const jobFS = b2bJob('S');
      await yes((await cardsOf(jobFS)).w);
      await cutForm(jobFS);
      await AO.run({ clock: true, only: [jobFS.id] });
      const formFS = formOfAd(), nFS = pageF.length;
      const jobFQ = b2bJob('Q');
      await yes((await cardsOf(jobFQ)).w);
      await cutForm(jobFQ);
      jobFQ.b2b.form.questions = [{ type: 'FULL_NAME' }, { type: 'PHONE' }];
      const backFQ = (await cardsOf(jobFQ)).w;
      await yes(backFQ);
      await AO.run({ clock: true, only: [jobFQ.id] });
      const fFQ = pageF.find((x) => x.id === formOfAd()) || {};
      M.call = call0; FC.postForm = formStub;
      check('TR', 'B2B: a run cut while Meta made its form: the same version takes that form, none twice; his yes on other questions makes a new form for them',
        formFS === pageF[0].id && nFS === 1 && !!onceNow().done[jobFS.id] && backFQ.length === 1 && pageF.length === 3 && fFQ.id === pageF[2].id && fFQ.questions === 2 && !!onceNow().done[jobFQ.id],
        { formFS, nFS, back: backFQ.length, page: pageF.map((x) => x.id + ' ' + x.name + ' q' + x.questions), formFQ: fFQ.id, done: [onceNow().done[jobFS.id], onceNow().done[jobFQ.id]] });
      // B2B: an attempt switched its ad set and campaign on, and the run was cut right after (st.started never written), or
      // Meta's answer to the switch was lost. A new version approved after it: that campaign goes off first, only the new one
      // runs. His card waiting again (the job changed), then his no: it goes off and stays off, nothing new is made
      const mB = { c: [], s: [], a: [], f: [] };
      let nB = 0, cutB = null, lostB = false;
      const idB = () => String(97100000 + (++nB));
      const onB = (re) => mB.c.filter((x) => re.test(x.name) && x.status === 'ACTIVE').map((x) => x.id + ' ' + mB.s.filter((y) => y.c === x.id && y.status === 'ACTIVE').map((y) => y.budget).join(',')).join(' | ');
      FC.postForm = async (store, p) => { const id = String(1000000000000700 + mB.f.length); mB.f.push({ id, name: p.name, status: 'ACTIVE', created_time: new Date().toISOString().replace(/\.\d+Z$/, '+0000') }); return { id }; };
      M.call = async (method, p, tok, params) => {
        let m;
        if (method === 'GET') return { ok: true, j: { data: /\/leadgen_forms$/.test(p) ? mB.f : /^\/act_[^/]+\/campaigns$/.test(p) ? mB.c.map((x) => ({ id: x.id, name: x.name })) : (m = p.match(/^\/(\d+)\/adsets$/)) ? mB.s.filter((x) => x.c === m[1])
          : (m = p.match(/^\/(\d+)\/ads$/)) ? mB.a.filter((x) => x.s === m[1]) : [] } };
        if (/\/campaigns$/.test(p)) { const id = idB(); mB.c.push({ id, name: params.name, status: params.status }); return { ok: true, j: { id } }; }
        if (/\/adsets$/.test(p)) { const id = idB(); mB.s.push({ id, c: params.campaign_id, name: params.name, status: params.status, budget: params.daily_budget }); return { ok: true, j: { id } }; }
        if (/\/adimages$/.test(p)) return { ok: true, j: { images: { x: { hash: 'qa-img-o' + idB() } } } };
        if (/\/adcreatives$/.test(p)) return { ok: true, j: { id: idB() } };
        if (/\/ads$/.test(p)) { const id = idB(); mB.a.push({ id, s: params.adset_id, name: params.name, status: params.status }); return { ok: true, j: { id } }; }
        const o = (m = p.match(/^\/(\d+)$/)) && params && params.status ? mB.c.concat(mB.s).find((x) => x.id === m[1]) : null;
        if (o) o.status = params.status; // Meta switches it, then: the run cut here, or its answer lost
        if (o && mB.c.includes(o) && cutB) { const g = cutB; cutB = null; g(); return new Promise(() => {}); }
        if (o && mB.c.includes(o) && lostB) { lostB = false; return { ok: false, j: { error: { message: 'Răspunsul s-a pierdut' } } }; }
        return { ok: true, j: {} };
      };
      M.act = async (conn, x) => { const o = mB.c.concat(mB.s, mB.a).find((y) => y.id === x.id); if (o && x.status) o.status = x.status; return o ? { ok: true } : { error: 'nu există' }; };
      const b2bOn = (k) => push({ id: 'chk-transit-b2b-on-' + k.toLowerCase() + '-2026-12-02', transit: true, why: 'B2B pornit ' + k, b2b: { interest: 'Proba', form: { name: 'Proba B2B O' + k, intro: { title: 'Proba', text: 'Text de probă.' }, questions: [{ type: 'FULL_NAME' }] },
        campaign: { name: 'C360 · Proba B2B O' + k, adsetName: 'România · proba O' + k, adName: 'Proba B2B O' + k, budget: 30, ages: [25, 60], image: 'lot28-w3-cautam-tm.jpg', cta: 'APPLY_NOW', text: 'Text de probă', headlines: ['T1', 'T2', 'T3'], description: 'D' } } });
      const jobOC = b2bOn('C');
      await yes((await cardsOf(jobOC)).w);
      await Promise.race([new Promise((r) => { cutB = r; }), AO.run({ clock: true, only: [jobOC.id] })]);
      const onOC1 = onB(/Proba B2B OC/), oOC = onceNow();
      oOC.running = new Date(Date.now() - 6 * 60e3).toISOString(); oOC.b2b[jobOC.id].making = oOC.running; wr('data/ads-once.json', oOC); // 6 minutes later
      jobOC.b2b.campaign.budget = 15;
      await yes((await cardsOf(jobOC)).w);
      await AO.run({ clock: true, only: [jobOC.id] });
      const onOC2 = onB(/Proba B2B OC/);
      const jobOL = b2bOn('L');
      await yes((await cardsOf(jobOL)).w);
      lostB = true;
      await AO.run({ clock: true, only: [jobOL.id] });
      const onOL1 = onB(/Proba B2B OL/);
      jobOL.b2b.campaign.budget = 15;
      const backOL = (await cardsOf(jobOL)).w;
      await AO.run({ clock: true, only: [jobOL.id] });
      const onOL2 = onB(/Proba B2B OL/);
      await api('admin', 'ads-transit', { action: 'reject', items: backOL.map((x) => ({ id: x.id, fp: x.fp })) });
      await AO.run({ clock: true, only: [jobOL.id] });
      M.call = call0; M.act = act0; FC.postForm = formStub;
      const nOL = mB.c.filter((x) => /Proba B2B OL/.test(x.name)).length;
      check('TR', 'B2B: a campaign switched on by a run cut right after, or whose answer was lost: a new version approved runs alone; his card waiting again or his no: it goes off, nothing new made',
        /^\d+ 3000$/.test(onOC1) && /^\d+ 1500$/.test(onOC2) && onOC2.split(' ')[0] !== onOC1.split(' ')[0] && !!onceNow().done[jobOC.id] &&
        /^\d+ 3000$/.test(onOL1) && backOL.length === 1 && onOL2 === '' && onB(/Proba B2B OL/) === '' && nOL === 1 && !onceNow().done[jobOL.id],
        { onOC1, onOC2, done: onceNow().done[jobOC.id], onOL1, back: backOL.length, onOL2, onOL3: onB(/Proba B2B OL/), nOL });

      // two runs at once (two clocks): one goes, the other is told one runs; one campaign, each ad once
      const job6 = push({ id: 'chk-transit-twice-2026-12-02', transit: true, why: 'De două ori', site: site([camp('TM', 'Timișoara', 'Dublu', '1000000000000016', [ad('TM', 'Dublu X'), ad('TM', 'Dublu Y')])]) });
      await yes((await cardsOf(job6)).w);
      const n6 = calls().length;
      M.publish = async (conn, media, s) => { await new Promise((r) => setTimeout(r, 300)); return pub0(conn, media, s); };
      const both = await Promise.all([AO.run({ clock: true, only: [job6.id] }), AO.run({ clock: true, only: [job6.id] })]);
      M.publish = pub0;
      const p6 = pubs(n6);
      check('TR', 'two runs at once make one campaign: one runs, the other is told so; each ad once', p6.length === 2 && p6.filter((x) => !/^\d+$/.test(x.adset)).length === 1 && new Set(p6.map((x) => x.ad)).size === 2 &&
        both.some((x) => x && x.skipped === 'running'), { both, p6: p6.map((x) => x.ad + ' in ' + x.adset) });
      // a run that hangs (its lock gets old) is taken over: the run that takes over never makes what the hung one is making
      // (each ad claimed once), and the hung one stops at its next step without undoing the other's lock
      const job7 = push({ id: 'chk-transit-hang-2026-12-02', transit: true, why: 'Blocată', site: site([camp('TM', 'Timișoara', 'Blocat', '1000000000000017')]) });
      await yes((await cardsOf(job7)).w);
      const n7 = calls().length;
      let release, entered;
      const held = new Promise((r) => { release = r; }), inside = new Promise((r) => { entered = r; });
      M.publish = async (conn, media, s) => { entered(); await held; return pub0(conn, media, s); };
      const runA = AO.run({ clock: true, only: [job7.id] }).catch((e) => ({ error: e.message }));
      await Promise.race([inside, runA]); // (a run that publishes nothing never leaves this waiting)
      const oh = onceNow(); oh.running = new Date(Date.now() - 20 * 60e3).toISOString(); wr('data/ads-once.json', oh); // as if A hung 20 minutes
      const runB = await AO.run({ clock: true, only: [job7.id] });
      release();
      const ra = await runA;
      M.publish = pub0;
      check('TR', 'a run that takes over a hung run\'s lock never makes what that run is making; the hung one stops, the lock is free after both', pubs(n7).length === 1 && /lock/.test(String(ra.error || '')) && !onceNow().running && !onceNow().runBy, { runB, ra, pubs: pubs(n7).length, running: onceNow().running });
      // a lock left by a run cut short (one riding on an answer, cut 30 s after it): it holds the clock 5 minutes at most
      const job20 = push({ id: 'chk-transit-cut-2026-12-02', transit: true, why: 'Tăiată', site: site([camp('TM', 'Timișoara', 'Taiata', '1000000000000033')]) });
      await yes((await cardsOf(job20)).w);
      const n20 = calls().length, cut = (ago) => { const o = onceNow(); o.running = new Date(Date.now() - ago).toISOString(); o.runBy = 'qa-cut'; wr('data/ads-once.json', o); };
      cut(2 * 60e3);
      const r20a = await AO.run({ clock: true, only: [job20.id] });
      cut(6 * 60e3);
      const r20b = await AO.run({ clock: true, only: [job20.id] });
      const o20 = onceNow(), left20 = o20.runBy === 'qa-cut';
      if (left20) { o20.running = null; delete o20.runBy; wr('data/ads-once.json', o20); } // (never left to hold the checks after this one)
      check('TR', 'a lock left by a run cut short holds the clock 5 minutes at most, then the clock makes it', r20a.skipped === 'running' && !r20b.skipped && pubs(n20).length === 1 && !left20 && !o20.running,
        { r20a, r20b, pubs: pubs(n20).length });

      // a run cut short inside publish() (Meta made the campaign, its ad set and the ad; nothing written down, nothing
      // switched on): what it made is taken only for the version he approved now. A small Meta here: campaigns, ad sets
      // and ads with their state; what runs is an ad on in an ad set on in a campaign on
      const meta = { c: [], s: [], a: [] };
      let nMeta = 0, cutAt = null;
      const mid = () => String(98000000 + (++nMeta));
      const runs = (re) => meta.a.filter((x) => { const s = meta.s.find((y) => y.id === x.s) || {}, k = meta.c.find((y) => y.id === s.c) || {}; return re.test(x.name) && x.status === 'ACTIVE' && s.status === 'ACTIVE' && k.status === 'ACTIVE'; })
        .map((x) => x.name.replace(/^C360 · TM · /, '') + ': ' + x.text).sort().join(' | ');
      M.call = async (method, p) => {
        let m;
        if (method === 'GET' && /\/campaigns$/.test(p)) return { ok: true, j: { data: meta.c.map((x) => ({ id: x.id, name: x.name, created_time: x.at })) } };
        if (method === 'GET' && (m = p.match(/^\/(\d+)\/adsets$/))) return { ok: true, j: { data: meta.s.filter((x) => x.c === m[1]).map((x) => ({ id: x.id, name: x.name })) } };
        if (method === 'GET' && (m = p.match(/^\/(\d+)\/ads$/))) return { ok: true, j: { data: meta.a.filter((x) => x.s === m[1]).map((x) => ({ id: x.id, name: x.name, status: x.status })) } };
        return { ok: false, j: { error: { message: 'nu în această probă' } } };
      };
      M.act = async (conn, x) => { const o = meta.c.concat(meta.s, meta.a).find((y) => y.id === x.id); if (o && x.status) o.status = x.status; return o ? { ok: true } : { error: 'nu există' }; };
      M.publish = async (conn, media, s) => {
        let sid = s.adsetId, cid = '';
        if (!sid) { cid = mid(); sid = mid(); meta.c.push({ id: cid, name: s.campaignName, status: 'PAUSED', at: new Date().toISOString() }); meta.s.push({ id: sid, c: cid, name: s.adsetName, status: 'PAUSED' }); }
        const aid = mid();
        meta.a.push({ id: aid, s: sid, name: s.adName, text: s.primaryText, status: 'ACTIVE' });
        const stop = cutAt && cutAt(s);
        if (stop === true) return new Promise(() => {}); // the run stops here, for good
        if (stop) await stop; // the run hangs here (Meta slow), then goes on
        if (cid) { meta.s.find((y) => y.id === sid).status = 'ACTIVE'; meta.c.find((y) => y.id === cid).status = 'ACTIVE'; }
        return { campaignId: cid, adsetId: sid, adId: aid, started: true };
      };
      // the run cut while it makes that ad; then 20 minutes pass (its lock and its claims are old)
      const cutIn = async (j, name) => {
        let got;
        const inside = new Promise((r) => { got = r; });
        cutAt = (s) => s.adName === name && (got(), true);
        await Promise.race([inside, AO.run({ clock: true, only: [j.id] })]); // (a run that never gets there never leaves this waiting)
        cutAt = null;
        const o = onceNow(); o.running = new Date(Date.now() - 6 * 60e3).toISOString(); wr('data/ads-once.json', o);
        const cl = rd('data/ads-once-claims.json', {}); Object.values(cl).forEach((x) => { x.at = new Date(Date.now() - 20 * 60e3).toISOString(); }); wr('data/ads-once-claims.json', cl);
      };
      const adIdOf = (j, cn, an) => ((((onceNow().site || {})[j.id] || {})[cn] || {}).ads || {})[an] || '';
      // its ad changed since (back to him): that campaign goes off, never switched on; the other ad goes on in a new one, and
      // his yes on the new version makes that version, never the one the cut run left
      const jobK = push({ id: 'chk-transit-cut-ver-2026-12-02', transit: true, why: 'Tăiată, altă variantă', site: site([camp('TM', 'Timișoara', 'Rest', '1000000000000038', [ad('TM', 'Rest A1'), ad('TM', 'Rest A2')])]) });
      await yes((await cardsOf(jobK)).w);
      await cutIn(jobK, 'C360 · TM · Rest A1');
      jobK.site.campaigns[0].ads[0].text = 'Text nou, după tăietură';
      await AO.run({ clock: true, only: [jobK.id] });
      const runK1 = runs(/Rest/), backK = (await cardsOf(jobK)).w;
      await yes(backK);
      await AO.run({ clock: true, only: [jobK.id] });
      const a1K = meta.a.find((x) => x.id === adIdOf(jobK, 'C360 · TM · Rest', 'C360 · TM · Rest A1')) || {};
      check('TR', 'a run cut short in publish(), its ad changed since: what it made never goes on; the other ad runs, and his yes on the new version makes that one',
        runK1 === 'Rest A2: Text de probă, Rest A2' && backK.length === 1 && a1K.text === 'Text nou, după tăietură' && runs(/Rest/) === 'Rest A1: Text nou, după tăietură | Rest A2: Text de probă, Rest A2' && !!onceNow().done[jobK.id],
        { runK1, back: backK.length, a1: a1K.text, runs: runs(/Rest/) });
      // its version still the approved one: taken (no second campaign), and an ad in its ad set not written down here (its
      // version not known) goes off before the campaign is switched on
      const jobT = push({ id: 'chk-transit-cut-twin-2026-12-02', transit: true, why: 'Tăiată, aceeași', site: site([camp('TM', 'Timișoara', 'Geaman', '1000000000000039', [ad('TM', 'Geaman D1'), ad('TM', 'Geaman D2')])]) });
      await yes((await cardsOf(jobT)).w);
      await cutIn(jobT, 'C360 · TM · Geaman D1');
      meta.a.push({ id: mid(), s: meta.s[meta.s.length - 1].id, name: 'C360 · TM · Geaman D0', text: 'Scoasă din job', status: 'ACTIVE' });
      await AO.run({ clock: true, only: [jobT.id] });
      check('TR', '… its version still approved: taken, no second campaign; an ad in its ad set that is not his goes off before it is switched on',
        runs(/Geaman/) === 'Geaman D1: Text de probă, Geaman D1 | Geaman D2: Text de probă, Geaman D2' && meta.c.filter((x) => /Geaman/.test(x.name)).length === 1 &&
        (meta.a.find((x) => /Geaman D0/.test(x.name)) || {}).status === 'PAUSED' && !!onceNow().done[jobT.id], { runs: runs(/Geaman/), campaigns: meta.c.filter((x) => /Geaman/.test(x.name)).length });
      // cut while it joined an ad set that runs, then changed and approved again: the ad it left goes off, the new one is made
      const jobJ = push({ id: 'chk-transit-cut-join-2026-12-02', transit: true, why: 'Tăiată în set', site: site([camp('TM', 'Timișoara', 'Set', '1000000000000040', [ad('TM', 'Set B1'), ad('TM', 'Set B2')])]) });
      await yes((await cardsOf(jobJ)).w.filter((x) => /B2/.test(x.name)));
      await AO.run({ clock: true, only: [jobJ.id] });
      await yes((await cardsOf(jobJ)).w.filter((x) => /B1/.test(x.name)));
      await cutIn(jobJ, 'C360 · TM · Set B1');
      jobJ.site.campaigns[0].ads[0].text = 'Text nou B1';
      await yes((await cardsOf(jobJ)).w.filter((x) => /B1/.test(x.name)));
      await AO.run({ clock: true, only: [jobJ.id] });
      const b1J = meta.a.find((x) => x.id === adIdOf(jobJ, 'C360 · TM · Set', 'C360 · TM · Set B1')) || {};
      check('TR', '… cut while joining an ad set that runs, then changed and approved again: the ad it left goes off, the approved one is made',
        b1J.text === 'Text nou B1' && runs(/Set B/) === 'Set B1: Text nou B1 | Set B2: Text de probă, Set B2' && !!onceNow().done[jobJ.id], { b1: b1J.text, runs: runs(/Set B/) });
      // cut while it made a new campaign, its ad still approved as it is; another ad approved since comes first in the job:
      // the cut one is taken as it is, never switched off, never made a second time
      const jobO = push({ id: 'chk-transit-cut-order-2026-12-02', transit: true, why: 'Tăiată, ordinea', site: site([camp('TM', 'Timișoara', 'Ordine', '1000000000000041', [ad('TM', 'Ordine F0'), ad('TM', 'Ordine F1')])]) });
      await yes((await cardsOf(jobO)).w.filter((x) => /F1/.test(x.name)));
      await cutIn(jobO, 'C360 · TM · Ordine F1');
      const f1O = meta.a.find((x) => /Ordine F1/.test(x.name)) || {};
      await yes((await cardsOf(jobO)).w.filter((x) => /F0/.test(x.name)));
      await AO.run({ clock: true, only: [jobO.id] });
      const allO = meta.a.filter((x) => /Ordine/.test(x.name)).map((x) => x.id + ' ' + x.status);
      check('TR', '… cut while it made a new campaign, another ad approved since made first: the cut one taken as it is, never off, never twice',
        runs(/Ordine/) === 'Ordine F0: Text de probă, Ordine F0 | Ordine F1: Text de probă, Ordine F1' && allO.length === 2 && f1O.status === 'ACTIVE' &&
        adIdOf(jobO, 'C360 · TM · Ordine', 'C360 · TM · Ordine F1') === f1O.id && !!onceNow().done[jobO.id], { runs: runs(/Ordine/), all: allO });
      // the same while it joined an ad set that runs: the cut one taken, once
      const jobR = push({ id: 'chk-transit-cut-join-order-2026-12-02', transit: true, why: 'Tăiată în set, ordinea', site: site([camp('TM', 'Timișoara', 'Rand', '1000000000000042', [ad('TM', 'Rand G0'), ad('TM', 'Rand G1'), ad('TM', 'Rand G2')])]) });
      await yes((await cardsOf(jobR)).w.filter((x) => /G0/.test(x.name)));
      await AO.run({ clock: true, only: [jobR.id] });
      await yes((await cardsOf(jobR)).w.filter((x) => /G2/.test(x.name)));
      await cutIn(jobR, 'C360 · TM · Rand G2');
      const g2R = meta.a.find((x) => /Rand G2/.test(x.name)) || {};
      await yes((await cardsOf(jobR)).w.filter((x) => /G1/.test(x.name)));
      await AO.run({ clock: true, only: [jobR.id] });
      const allR = meta.a.filter((x) => /Rand/.test(x.name)).map((x) => x.id + ' ' + x.status);
      check('TR', '… cut while joining an ad set that runs, another ad approved since made first: the cut one taken as it is, never off, never twice',
        runs(/Rand/) === 'Rand G0: Text de probă, Rand G0 | Rand G1: Text de probă, Rand G1 | Rand G2: Text de probă, Rand G2' && allR.length === 3 && g2R.status === 'ACTIVE' &&
        adIdOf(jobR, 'C360 · TM · Rand', 'C360 · TM · Rand G2') === g2R.id && !!onceNow().done[jobR.id], { runs: runs(/Rand/), all: allR });
      // cut while it joined an ad set that runs, then changed (back to him): what it left goes off at the next clock while
      // his card waits, and stays off after his no; the job then closes
      const jobW = push({ id: 'chk-transit-cut-join-wait-2026-12-02', transit: true, why: 'Tăiată în set, așteaptă', site: site([camp('TM', 'Timișoara', 'Astept', '1000000000000043', [ad('TM', 'Astept B1'), ad('TM', 'Astept B2')])]) });
      await yes((await cardsOf(jobW)).w.filter((x) => /B2/.test(x.name)));
      await AO.run({ clock: true, only: [jobW.id] });
      await yes((await cardsOf(jobW)).w.filter((x) => /B1/.test(x.name)));
      await cutIn(jobW, 'C360 · TM · Astept B1');
      jobW.site.campaigns[0].ads[0].text = 'Text nou B1';
      await AO.run({ clock: true, only: [jobW.id] });
      const runW = runs(/Astept/), backW = (await cardsOf(jobW)).w, openW = !onceNow().done[jobW.id];
      await api('admin', 'ads-transit', { action: 'reject', items: backW.map((x) => ({ id: x.id, fp: x.fp })) });
      await AO.run({ clock: true, only: [jobW.id] });
      check('TR', '… cut while joining an ad set that runs, then changed: what it left goes off while his card waits, and stays off after his no',
        runW === 'Astept B2: Text de probă, Astept B2' && backW.length === 1 && openW && runs(/Astept/) === runW && !adIdOf(jobW, 'C360 · TM · Astept', 'C360 · TM · Astept B1') && !!onceNow().done[jobW.id],
        { runW, back: backW.length, openW, runs: runs(/Astept/), done: onceNow().done[jobW.id] });
      // without transit: cut while it made a new campaign (its other ad's picture missing then); at the next clock that
      // other ad comes first: the cut one is taken as it is, never switched off, never made a second time
      const jobH = push({ id: 'chk-cut-plain-2026-12-02', why: 'Fără transit, tăiată', site: site([camp('TM', 'Timișoara', 'Simplu', '1000000000000044', [ad('TM', 'Simplu H0', 'nu-exista-deloc.jpg'), ad('TM', 'Simplu H1')])]) });
      await cutIn(jobH, 'C360 · TM · Simplu H1');
      jobH.site.campaigns[0].ads[0].image = 'lot28-w3-cautam-tm.jpg';
      const h1H = meta.a.find((x) => /Simplu H1/.test(x.name)) || {};
      await AO.run({ clock: true, only: [jobH.id] });
      const allH = meta.a.filter((x) => /Simplu/.test(x.name)).map((x) => x.id + ' ' + x.status);
      check('TR', 'without transit, cut while it made a new campaign, its other ad made first at the next clock: the cut one taken as it is, never off, never twice',
        runs(/Simplu/) === 'Simplu H0: Text de probă, Simplu H0 | Simplu H1: Text de probă, Simplu H1' && allH.length === 2 && h1H.status === 'ACTIVE' &&
        adIdOf(jobH, 'C360 · TM · Simplu', 'C360 · TM · Simplu H1') === h1H.id && !!onceNow().done[jobH.id], { runs: runs(/Simplu/), all: allH });
      // a run that hangs in publish() past its lock (Meta slow: what it made is there, its claims still hold) while his card
      // changes and he approves the new version; the next clock runs, then the hung run comes back. A new campaign (F), an
      // ad joining a set that runs (J)
      const hangIn = async (j, name, meanwhile) => {
        let got, go;
        const inside = new Promise((r) => { got = r; }), held = new Promise((r) => { go = r; });
        cutAt = (s) => s.adName === name && (got(), held);
        const r1 = AO.run({ clock: true, only: [j.id] }).catch((e) => ({ error: e.message }));
        await Promise.race([inside, r1]);
        cutAt = null;
        const back = (t) => new Date(Date.parse(t) - 6 * 60e3).toISOString(); // 6 minutes: its lock is old, its claims are not
        meta.c.forEach((x) => { x.at = back(x.at); });
        const o = onceNow(); o.running = back(o.running); Object.values((o.site || {})[j.id] || {}).forEach((sc) => { if (sc && sc.making) sc.making = back(sc.making); }); wr('data/ads-once.json', o);
        const cl = rd('data/ads-once-claims.json', {}); Object.values(cl).forEach((x) => { x.at = back(x.at); }); wr('data/ads-once-claims.json', cl);
        await meanwhile();
        go();
        return r1;
      };
      const jobHF = push({ id: 'chk-transit-hang-fresh-2026-12-02', transit: true, why: 'Agățată, campanie nouă', site: site([camp('TM', 'Timișoara', 'Agatat', '1000000000000045', [ad('TM', 'Agatat F1')])]) });
      await yes((await cardsOf(jobHF)).w);
      const r1F = await hangIn(jobHF, 'C360 · TM · Agatat F1', async () => {
        jobHF.site.campaigns[0].ads[0].text = 'Text nou F1';
        await yes((await cardsOf(jobHF)).w);
        await AO.run({ clock: true, only: [jobHF.id] });
      });
      await AO.run({ clock: true, only: [jobHF.id] });
      const f1HF = meta.a.find((x) => x.id === adIdOf(jobHF, 'C360 · TM · Agatat', 'C360 · TM · Agatat F1')) || {};
      const jobHJ = push({ id: 'chk-transit-hang-join-2026-12-02', transit: true, why: 'Agățată, în set', site: site([camp('TM', 'Timișoara', 'Atarnat', '1000000000000046', [ad('TM', 'Atarnat J0'), ad('TM', 'Atarnat J1')])]) });
      await yes((await cardsOf(jobHJ)).w.filter((x) => /J0/.test(x.name)));
      await AO.run({ clock: true, only: [jobHJ.id] });
      await yes((await cardsOf(jobHJ)).w.filter((x) => /J1/.test(x.name)));
      const r1J = await hangIn(jobHJ, 'C360 · TM · Atarnat J1', async () => {
        jobHJ.site.campaigns[0].ads[1].text = 'Text nou J1';
        await yes((await cardsOf(jobHJ)).w.filter((x) => /J1/.test(x.name)));
        await AO.run({ clock: true, only: [jobHJ.id] });
      });
      await AO.run({ clock: true, only: [jobHJ.id] });
      const j1HJ = meta.a.find((x) => x.id === adIdOf(jobHJ, 'C360 · TM · Atarnat', 'C360 · TM · Atarnat J1')) || {};
      check('TR', 'a run that hung in publish() while he approved another version: what it made goes off as it comes back, never written down; the version he approved is made (a new campaign, an ad joining one)',
        /lock/.test(String(r1F.error || '')) && runs(/Agatat/) === 'Agatat F1: Text nou F1' && f1HF.text === 'Text nou F1' && !!onceNow().done[jobHF.id] &&
        /lock/.test(String(r1J.error || '')) && runs(/Atarnat/) === 'Atarnat J0: Text de probă, Atarnat J0 | Atarnat J1: Text nou J1' && j1HJ.text === 'Text nou J1' && !!onceNow().done[jobHJ.id],
        { r1F, runsF: runs(/Agatat/), f1: f1HF.text, r1J, runsJ: runs(/Atarnat/), j1: j1HJ.text, done: [onceNow().done[jobHF.id], onceNow().done[jobHJ.id]] });
      // cut while joining an ad set that runs, then changed: Meta never answers for that ad set, so what it left can't be
      // settled. The clock runs the job for it until 3 days after the cut, then gives it up, says so once and runs it no
      // more. Another, its campaign renamed in the code since the cut: what it left there goes off at the next clock
      const TRd = require('../api/_lib/ads-transit');
      const jobU = push({ id: 'chk-transit-cut-unread-2026-12-02', transit: true, why: 'Tăiată, setul nu se citește', site: site([camp('TM', 'Timișoara', 'Uitat', '1000000000000047', [ad('TM', 'Uitat B0'), ad('TM', 'Uitat B1')])]) });
      await yes((await cardsOf(jobU)).w.filter((x) => /B0/.test(x.name)));
      await AO.run({ clock: true, only: [jobU.id] });
      await yes((await cardsOf(jobU)).w.filter((x) => /B1/.test(x.name)));
      await cutIn(jobU, 'C360 · TM · Uitat B1');
      jobU.site.campaigns[0].ads[1].text = 'Text nou B1';
      const scU = () => ((onceNow().site || {})[jobU.id] || {})['C360 · TM · Uitat'] || {};
      const setU = scU().adsetId, callU = M.call;
      M.call = async (method, p, tok, params) => (method === 'GET' && p === '/' + setU + '/ads' ? { ok: false, j: { error: { message: 'Meta nu răspunde' } } } : callU(method, p, tok, params));
      await AO.run({ clock: true, only: [jobU.id] });
      const dueU1 = (await TRd.due()).includes(jobU.id), heldU = !!scU().makingAd;
      const oU = onceNow(), mU = ((oU.site || {})[jobU.id] || {})['C360 · TM · Uitat'];
      if (mU && mU.makingAd) { mU.makingAd.at = new Date(Date.now() - 4 * 864e5).toISOString(); wr('data/ads-once.json', oU); } // 4 days later
      await AO.run({ clock: true, only: [jobU.id] });
      await AO.run({ clock: true, only: [jobU.id] });
      M.call = callU;
      const toldU = Object.keys(onceNow().told || {}).filter((k) => k === 'once-left-' + TRd.idOf(jobU.id, 'C360 · TM · Uitat', 'C360 · TM · Uitat B1')).length;
      const logU = (onceNow().log || []).filter((e) => e.job === jobU.id && /nu mai încerc/.test(e.why || '')).length, dueU2 = (await TRd.due()).includes(jobU.id);
      const jobN = push({ id: 'chk-transit-cut-renamed-2026-12-02', transit: true, why: 'Tăiată, redenumită', site: site([camp('TM', 'Timișoara', 'Redenumit', '1000000000000048', [ad('TM', 'Redenumit B0'), ad('TM', 'Redenumit B1')])]) });
      await yes((await cardsOf(jobN)).w.filter((x) => /B0/.test(x.name)));
      await AO.run({ clock: true, only: [jobN.id] });
      await yes((await cardsOf(jobN)).w.filter((x) => /B1/.test(x.name)));
      await cutIn(jobN, 'C360 · TM · Redenumit B1');
      const runN0 = runs(/Redenumit/);
      jobN.site.campaigns[0].ads[1].text = 'Text nou B1'; jobN.site.campaigns[0].name = 'C360 · TM · Redenumit 2';
      await AO.run({ clock: true, only: [jobN.id] });
      const leftN = !!(((onceNow().site || {})[jobN.id] || {})['C360 · TM · Redenumit'] || {}).makingAd, dueN = (await TRd.due()).includes(jobN.id);
      check('TR', '… what it left can\'t be settled (Meta never answers for its ad set): given up 3 days after the cut, said once, the job runs no more for it; left in a campaign renamed since: it goes off',
        dueU1 && heldU && !scU().makingAd && toldU === 1 && logU === 1 && !dueU2 &&
        runN0 === 'Redenumit B0: Text de probă, Redenumit B0 | Redenumit B1: Text de probă, Redenumit B1' && runs(/Redenumit/) === 'Redenumit B0: Text de probă, Redenumit B0' && !leftN && !dueN,
        { dueU1, heldU, makingAd: !!scU().makingAd, toldU, logU, dueU2, runN0, runN: runs(/Redenumit/), leftN, dueN });
      M.call = call0; M.act = act0; M.publish = pub0;

      // the Google Ads script: a change with transit is neither served nor claimable before his yes
      const g1 = push({ id: 'chk-gads-transit-2026-12-02', transit: true, why: 'Google Ads de probă', gads: { ops: [{ campaignOperation: { update: { resourceName: 'customers/{cid}/campaigns/1', status: 'PAUSED' } } }] } });
      const plan0 = await BR.plan('123-456-7890', 1);
      const claim0 = await BR.receive({ claim: g1.id, account: { id: '1234567890' } });
      check('TR', 'the Google Ads script: a change he hasn\'t approved is neither served nor claimable', !(plan0.jobs || []).some((x) => x.id === g1.id) && claim0.claimed === false && !((await BR.jobsDoc()).claimed || {})[g1.id], { jobs: (plan0.jobs || []).map((x) => x.id), claim0 });
      await yes((await cardsOf(g1)).w);
      const plan1 = await BR.plan('123-456-7890', 1);
      check('TR', '… once he approved it: served, the account filled in', (plan1.jobs || []).some((x) => x.id === g1.id && /customers\/1234567890\//.test(JSON.stringify(x.ops))), (plan1.jobs || []).map((x) => x.id));

      // a Google Ads change that names what an earlier one made ({made:<job>:<n>}, gads-bridge.js opsOf, 2.12): neither served
      // nor claimable before that one is done and ok; then the script gets the name the account returned in that place; one
      // named by a refused change, a place past its results, or a builder with nothing to do now never comes; the API path
      // (ads-once.js) reads it the same way, {cid} left to google-ads.js
      const MA = 'chk-gads-made-a-2026-12-02', acct = { id: '1234567890' }, served = (p) => (p.jobs || []).map((x) => x.id);
      const upd = (key, resourceName, status) => ({ [key]: { update: { resourceName, status: status || 'PAUSED' }, updateMask: 'status' } });
      const ga = push({ id: MA, why: 'Google Ads, prima', gads: { ops: [upd('campaignOperation', 'customers/{cid}/campaigns/1'), upd('campaignOperation', 'customers/{cid}/campaigns/2')] } });
      const gb = push({ id: 'chk-gads-made-b-2026-12-02', why: 'Google Ads, a doua', gads: { ops: [upd('adGroupAdOperation', '{made:' + MA + ':1}'), upd('campaignOperation', 'customers/{cid}/campaigns/3')] } });
      const gc = push({ id: 'chk-gads-made-c-2026-12-02', why: 'Google Ads, dincolo de rezultate', gads: { ops: [upd('adGroupAdOperation', '{made:' + MA + ':2}')] } });
      const ge = push({ id: 'chk-gads-made-e-2026-12-02', why: 'Google Ads, nimic de făcut acum', gads: { get ops() { return []; } } });
      const mp0 = await BR.plan('123-456-7890', 1), mc0 = await BR.receive({ claim: gb.id, account: acct });
      check('TR', 'Google Ads: a change naming an earlier one\'s result is neither served nor claimable before that one is made; one with nothing to do is never served',
        served(mp0).includes(ga.id) && !served(mp0).includes(gb.id) && !served(mp0).includes(gc.id) && !served(mp0).includes(ge.id) && mc0.claimed === false, { served: served(mp0), mc0 });
      const mca = await BR.receive({ claim: ga.id, account: acct });
      await BR.receive({ results: { [ga.id]: { ok: true, results: ['customers/1234567890/campaigns/1', 'customers/1234567890/adGroupAds/77~88'] } }, account: acct });
      const mp1 = await BR.plan('123-456-7890', 1), jb = (mp1.jobs || []).find((x) => x.id === gb.id);
      check('TR', '… once it is made and ok: served, the op filled with the name the account returned in that place, the account in the rest; a place past its results never',
        mca.claimed === true && !!jb && jb.ops[0].adGroupAdOperation.update.resourceName === 'customers/1234567890/adGroupAds/77~88' && jb.ops[1].campaignOperation.update.resourceName === 'customers/1234567890/campaigns/3' &&
        !/\{made:|\{cid\}/.test(JSON.stringify(jb.ops)) && !served(mp1).includes(gc.id), { served: served(mp1), ops: jb && jb.ops });
      const gr = push({ id: 'chk-gads-made-r-2026-12-02', why: 'Google Ads, refuzată', gads: { ops: [upd('campaignOperation', 'customers/{cid}/campaigns/4')] } });
      const gs = push({ id: 'chk-gads-made-s-2026-12-02', why: 'Google Ads, după una refuzată', gads: { ops: [upd('campaignOperation', '{made:' + gr.id + ':0}', 'ENABLED')] } });
      await BR.receive({ claim: gr.id, account: acct });
      await BR.receive({ results: { [gr.id]: { ok: false, results: [], errors: ['refuzat de probă'] } }, account: acct });
      const mp2 = await BR.plan('123-456-7890', 1), mc2 = await BR.receive({ claim: gs.id, account: acct });
      check('TR', '… named by a refused change: never served, never claimable', !served(mp2).includes(gs.id) && mc2.claimed === false, { served: served(mp2), mc2 });
      const GA = require('../api/_lib/google-ads'), sum0 = GA.summary, mut0 = GA.mutate, sent = [];
      const gd = push({ id: 'chk-gads-made-d-2026-12-02', why: 'Google Ads, prin API', gads: { ops: [upd('adGroupAdOperation', '{made:' + MA + ':0}'), upd('campaignOperation', 'customers/{cid}/campaigns/5')] } });
      GA.summary = async () => ({ connected: true, customerId: '1234567890', check: { ok: true } });
      GA.mutate = async (ops, o) => { sent.push({ ops, v: !!(o && o.validateOnly) }); return { results: ops.map((x, i) => ({ kind: Object.keys(x)[0], resourceName: 'customers/1234567890/x/' + i })) }; };
      try { await AO.run({ only: [gd.id, gs.id, ge.id] }); } finally { GA.summary = sum0; GA.mutate = mut0; }
      const mbj = await BR.jobsDoc(), mo = onceNow();
      check('TR', '… the API path the same: checked, then made with the earlier result filled in and {cid} left to google-ads.js; one that waits is neither sent nor claimed; one with nothing to do is closed, never sent',
        sent.length === 2 && sent[0].v && !sent[1].v && sent.every((x) => x.ops[0].adGroupAdOperation.update.resourceName === 'customers/1234567890/campaigns/1' && x.ops[1].campaignOperation.update.resourceName === 'customers/{cid}/campaigns/5') &&
        !!(mbj.done[gd.id] || {}).ok && !!(mo.done || {})[gd.id] && !mbj.claimed[gs.id] && !(mo.done || {})[gs.id] &&
        !!(mo.done || {})[ge.id] && (mo.log || []).some((e) => e.job === ge.id && e.gads === 'nothing') && !mbj.claimed[ge.id] && !mbj.done[ge.id],
        { sent: sent.map((x) => x.v), done: mbj.done[gd.id], claimedS: mbj.claimed[gs.id], closedE: (mo.done || {})[ge.id] });
      const GPc = require('../api/_lib/gads-plan').check();
      check('TR', 'Google Ads plan: every text within Google\'s limits and the owner\'s rules, no keyword blocked by a negative, the 1.12 map on the account\'s places', GPc.length === 0, GPc.slice(0, 5));
      // the launch (2.12): 21 new ads and the start wait for his yes in Transit; its card lists what it does and the switches
      // only Google Ads' own pages change; with 1.12 made, the script is served it only after his yes, the campaigns on last
      const LJ = AO.JOBS.find((j) => j.id === 'gads-launch-2026-12-02'), lops = (LJ && LJ.gads.ops) || [];
      const bj0 = await BR.jobsDoc(), made12 = (n) => ({ ok: true, results: Array.from({ length: n }, (_, i) => 'customers/1234567890/x/' + (700 + i)) });
      await BR.finish('gads-search-tm-2026-12-01', 'script', made12(200)); await BR.finish('gads-search-ar-2026-12-01', 'script', made12(190));
      const lc = (await cardsOf(LJ || { id: '-' })).w, lp0 = served(await BR.plan('123-456-7890', 1)), lcl0 = await BR.receive({ claim: 'gads-launch-2026-12-02', account: acct });
      if (lc.length === 1) await yes(lc);
      const lp1 = await BR.plan('123-456-7890', 1), lj1 = (lp1.jobs || []).find((x) => x.id === 'gads-launch-2026-12-02');
      const on = lops.map((o, i) => (((o.campaignOperation || {}).update || {}).status === 'ENABLED' ? i : -1)).filter((i) => i >= 0), shown = ((lc[0] || {}).changes || []).join(' | ');
      check('TR', 'Google Ads launch: in Transit, its card lists what it does and the switches to turn off first; never served before his yes, served after it; the campaigns on last',
        !!LJ && LJ.transit === true && lc.length === 1 && lc[0].kind === 'changes' && shown === LJ.gads.show.join(' | ') && /Aplicare automată/.test(shown) && /Elemente automate/.test(shown) &&
        /Sugestii de anunțuri/.test(shown) && !lp0.includes(LJ.id) && lcl0.claimed === false && !!lj1 && !/\{made:|\{cid\}/.test(JSON.stringify(lj1.ops)) && lj1.ops.length === lops.length &&
        on.length === 2 && on[0] === lops.length - 2, { cards: lc.length, shown, lp0, claimed: lcl0.claimed, served: !!lj1, on });
      await require('../api/_lib/store').writeJSON('data/gads-bridge-jobs.json', bj0); // the 1.12 jobs as they were here
      // the prices next to the ads: the switch at the end of the -50% waits for the price job (made and ok) and for its hour (an
      // hour before shop.js BF.end), then removes exactly the links that job made, by their place, and links the prices after it
      const PJ = AO.JOBS.find((j) => j.id === 'gads-price-2026-12-02'), SJ = AO.JOBS.find((j) => j.id === 'gads-price-after-bf-2026-12-04');
      const fake = (n) => ({ ok: true, results: Array.from({ length: n }, (_, i) => 'customers/1234567890/adGroups/' + (500 + i)) });
      const d1 = { 'gads-search-tm-2026-12-01': fake(200), 'gads-search-ar-2026-12-01': fake(190) };
      const pops = PJ && BR.opsOf(PJ, d1, '1234567890'), pres = (pops || []).map((o, i) => { const t = Object.keys(o)[0], c = o[t].create;
        return t === 'assetOperation' ? 'customers/1234567890/assets/' + (900 + i) : t === 'adGroupAssetOperation' ? 'customers/1234567890/adGroupAssets/' + c.adGroup.split('/').pop() + '~' + (900 + i) + '~PRICE'
          : 'customers/1234567890/campaignAssets/' + c.campaign.split('/').pop() + '~' + (900 + i) + '~PRICE'; });
      const sops = SJ && BR.opsOf(SJ, Object.assign({ [PJ.id]: { ok: true, results: pres } }, d1), '1234567890');
      const gone = (sops || []).map((o) => (o.adGroupAssetOperation || o.campaignAssetOperation || {}).remove).filter(Boolean), links = pres.filter((r) => /Assets\//.test(r));
      check('TR', 'Google Ads prices: the switch at the end of the -50% waits for the price job and its hour, then removes exactly that job\'s links and links the prices after it',
        !!pops && !!sops && !BR.opsOf(SJ, d1, '1234567890') && Date.parse(SJ.notBefore) === Date.parse(require('../api/_lib/shop').BF.end) - 3599e3 &&
        gone.length === links.length && links.every((r) => gone.includes(r)) && sops.length === gone.length + pops.length && !/\{made:|\{cid\}/.test(JSON.stringify(sops)),
        { pops: (pops || []).length, sops: (sops || []).length, gone: gone.length, links: links.length });

      // pauseAfter: on every card of the job; his „no” to one new ad switches nothing off at the end (written down)
      const job12 = push({ id: 'chk-transit-pause-2026-12-02', transit: true, why: 'Înlocuire', site: site([camp('TM', 'Timișoara', 'Noua TM', '1000000000000019'), camp('AR', 'Arad', 'Noua AR', '1000000000000020')],
        { pauseAfter: [{ campaignId: '1200000000000031', name: 'C360 · TM · Veche' }, { campaignId: '1200000000000032', name: 'C360 · AR · Veche' }] }) });
      const w12 = (await cardsOf(job12)).w, tm12 = w12.find((x) => /Noua TM/.test(x.name)) || {}, ar12 = w12.find((x) => /Noua AR/.test(x.name)) || {};
      const shows = w12.length === 2 && w12.every((x) => (x.pauseAfter || []).join('|') === 'C360 · TM · Veche|C360 · AR · Veche');
      await api('admin', 'ads-transit', { action: 'reject', items: [{ id: ar12.id, fp: ar12.fp }] });
      await yes([tm12]);
      const n12 = calls().length;
      await AO.run({ clock: true, only: [job12.id] });
      const o12 = onceNow();
      check('TR', 'pauseAfter is on every card; one of its new ads rejected: nothing switched off at the end, written down', shows && pubs(n12).length === 1 && !calls().slice(n12).some((x) => x.fn === 'act' && x.status === 'PAUSED') &&
        !!o12.done[job12.id] && !!(((o12.site || {})[job12.id]) || {}).pauseSkipped, { shows, calls: calls().slice(n12).map((x) => x.fn + ' ' + (x.status || x.ad || '')) });
      // a change he asked on an ad that Claude then took out of the job holds nothing: the job closes once its cards are on
      // Meta, and the campaign it replaces goes off
      const job22 = push({ id: 'chk-transit-orphan-2026-12-02', transit: true, why: 'Orfană', site: site([camp('TM', 'Timișoara', 'Ramasa', '1000000000000036'), camp('AR', 'Arad', 'Scoasa', '1000000000000037')],
        { pauseAfter: [{ campaignId: '1200000000000041', name: 'C360 · TM · Veche orfană' }] }) });
      const w22 = (await cardsOf(job22)).w, keep22 = w22.find((x) => /Ramasa/.test(x.name)) || {}, out22 = w22.find((x) => /Scoasa/.test(x.name)) || {};
      const ch22 = await api('admin', 'ads-transit', { action: 'change', note: 'Altă poză', items: [{ id: out22.id, fp: out22.fp }] });
      job22.site.campaigns.pop();
      await yes([keep22]);
      const n22 = calls().length;
      await AO.run({ clock: true, only: [job22.id] });
      check('TR', 'a change asked on an ad since taken out of the job holds nothing: the job closes once its cards are made, its old campaign goes off',
        (ch22.done || []).includes(out22.id) && pubs(n22).length === 1 && !!onceNow().done[job22.id] && calls().slice(n22).some((x) => x.fn === 'act' && x.status === 'PAUSED' && x.id === '1200000000000041'),
        { asked: ch22.done, pubs: pubs(n22).length, done: onceNow().done[job22.id], calls: calls().slice(n22).map((x) => x.fn + ' ' + (x.status || x.ad || '')) });

      // „Înapoi” on a rejected card while the clock makes its sibling: the job stays open and the card waits for him; once
      // he decides it again the job closes. One that crossed the closing keeps his last decision, it never vanishes
      const job17 = push({ id: 'chk-transit-undo-run-2026-12-02', transit: true, why: 'Înapoi', site: site([camp('TM', 'Timișoara', 'Sora A', '1000000000000027'), camp('AR', 'Arad', 'Sora B', '1000000000000028')]) });
      const w17 = (await cardsOf(job17)).w, A17 = w17.find((x) => /Sora A/.test(x.name)) || {}, B17 = w17.find((x) => /Sora B/.test(x.name)) || {};
      await api('admin', 'ads-transit', { action: 'reject', items: [{ id: B17.id, fp: B17.fp }] });
      await yes([A17]);
      let in17;
      const inside17 = new Promise((r) => { in17 = r; });
      M.publish = async (conn, media, s) => { in17(); await new Promise((r) => setTimeout(r, 300)); return pub0(conn, media, s); };
      const run17 = AO.run({ clock: true, only: [job17.id] });
      await Promise.race([inside17, run17]); // (a run that publishes nothing never leaves this waiting)
      const u17 = await api('admin', 'ads-transit', { action: 'undo', items: [{ id: B17.id }] });
      await run17;
      M.publish = pub0;
      const open17 = !onceNow().done[job17.id], b17 = (recs()[B17.id] || {}).status;
      await api('admin', 'ads-transit', { action: 'reject', items: [{ id: B17.id, fp: (recs()[B17.id] || {}).fp }] });
      await AO.run({ clock: true, only: [job17.id] });
      check('TR', '„Înapoi” while the clock makes its sibling: the job stays open, the card waits; decided again, the job closes',
        (u17.done || []).includes(B17.id) && open17 && b17 === 'pending' && !!onceNow().done[job17.id], { undo: u17.done, open17, b17, done: onceNow().done[job17.id] });
      const job18 = push({ id: 'chk-transit-crossed-2026-12-02', transit: true, why: 'Încrucișat', site: site([camp('TM', 'Timișoara', 'Incrucisat', '1000000000000029')]) });
      const w18 = (await cardsOf(job18)).w[0] || {};
      await api('admin', 'ads-transit', { action: 'reject', items: [{ id: w18.id, fp: w18.fp }] });
      await api('admin', 'ads-transit', { action: 'undo', items: [{ id: w18.id }] }); // back to waiting, just as a run closes the job
      const o18 = onceNow(); o18.done[job18.id] = new Date().toISOString(); wr('data/ads-once.json', o18);
      const d18 = (await cardsOf(job18)).d.find((x) => x.id === w18.id) || {};
      check('TR', '… an „Înapoi” that crossed the closing: the card keeps his last decision (rejected, closed), it never vanishes',
        (recs()[w18.id] || {}).status === 'rejected' && d18.state === 'rejected' && d18.closed === true, { rec: (recs()[w18.id] || {}).status, d18: [d18.state, d18.closed] });

      // an ad joining a campaign already on Meta: its card shows that ad set as it was made, not the code's (a new budget
      // in the code is not applied to it, so it is neither shown nor part of what he approves)
      const job13 = push({ id: 'chk-transit-join-2026-12-02', transit: true, why: 'Una în plus', site: site([camp('TM', 'Timișoara', 'Comuna', '1000000000000021', [ad('TM', 'Comuna P'), ad('TM', 'Comuna Q')])]) });
      const w13 = (await cardsOf(job13)).w, p13 = w13.find((x) => /Comuna P/.test(x.name)) || {}, q13 = w13.find((x) => /Comuna Q/.test(x.name)) || {};
      await yes([p13]);
      await AO.run({ clock: true, only: [job13.id] });
      const q13a = (await cardsOf(job13)).w.find((x) => x.id === q13.id) || {};
      job13.site.campaigns[0].budget = 25;
      const q13b = (await cardsOf(job13)).w.find((x) => x.id === q13.id) || {};
      check('TR', 'an ad joining a campaign on Meta: its card shows that ad set as made, the code\'s new budget neither shown nor in its fingerprint', q13.newCampaign === true && q13a.newCampaign === false && q13a.budget === 30 &&
        q13b.budget === 30 && q13b.fp === q13a.fp && q13a.fp === q13.fp, { q13: [q13.newCampaign, q13.fp], a: [q13a.newCampaign, q13a.budget, q13a.fp], b: [q13b.budget, q13b.fp] });

      // cards written before 2.12 (a fingerprint of the words and file names only, as on the live store now), nothing of
      // them changed: taken over as they are (his no kept, none „Refăcută”, his phone not told again); one changed since
      // comes back to him; his yes on the card as listed now is taken
      const TR = require('../api/_lib/ads-transit');
      const sha1 = (s) => require('crypto').createHash('sha1').update(String(s)).digest('hex');
      const oldFp = (j, c, a) => sha1(JSON.stringify({ s: Object.assign({}, j.site, { campaigns: undefined }), c: Object.assign({}, c, { ads: undefined }), a, from: j.notBefore || '' }, (k, v) => (k === 'why' ? undefined : v))).slice(0, 12);
      const job19 = push({ id: 'chk-transit-old-2026-12-02', transit: true, why: 'Dinainte', site: site([camp('TM', 'Timișoara', 'Veche P', '1000000000000030'), camp('AR', 'Arad', 'Veche R', '1000000000000031'), camp('AR', 'Arad', 'Veche S', '1000000000000032')]) });
      const it19 = recs(), wp19 = rd('data/wait-push.json', {}), t19 = new Date().toISOString();
      wp19.ads = Object.assign({ told: {}, rungAt: '' }, wp19.ads);
      const c19 = job19.site.campaigns.map((c, i) => ({ id: TR.idOf(job19.id, c.name, c.ads[0].name), fp: oldFp(job19, c, c.ads[0]), status: i ? 'rejected' : 'pending' }));
      job19.site.campaigns.forEach((c, i) => {
        const x = c19[i];
        it19[x.id] = Object.assign({ id: x.id, job: job19.id, campaign: c.name, ad: c.ads[0].name, fp: x.fp, status: x.status, at: t19, history: [] }, i ? { decidedAt: t19, by: 'e-adm', byName: 'Admin', history: [{ at: t19, what: 'reject', by: 'e-adm', byName: 'Admin' }] } : {});
        wp19.ads.told[x.id + '@' + x.fp] = t19;
      });
      wr('data/ads-transit.json', { items: it19 }); wr('data/wait-push.json', wp19);
      job19.site.campaigns[2].ads[0].text = 'Alt text, scris după';
      await TR.sync({ tell: true });
      const r19 = c19.map((x) => recs()[x.id] || {}), told19 = (rd('data/wait-push.json', {}).ads || {}).told || {};
      const p19 = (await cardsOf(job19)).w.find((x) => x.id === c19[0].id) || {};
      const y19 = await yes([p19]);
      check('TR', 'a card written before the content fingerprint, unchanged: taken over (his no kept, none „Refăcută”, not told again); one changed since comes back; a yes on it is taken',
        r19[0].status === 'pending' && !r19[0].redone && r19[0].was === c19[0].fp && r19[0].fp !== c19[0].fp && !told19[c19[0].id + '@' + r19[0].fp] && !!told19[c19[0].id + '@' + c19[0].fp] &&
        r19[1].status === 'rejected' && !r19[1].redone && r19[2].status === 'pending' && !!r19[2].redone && !r19[2].was && p19.fp === r19[0].fp && (y19.done || []).includes(c19[0].id),
        { r19: r19.map((r) => [r.status, !!r.redone, r.was || '', r.fp]), y19: y19.done });

      // looks at once read a big video once (one read shared, hashed as it comes, the same hash as the whole file's)
      const VB = 'https://www.centrul360.com/brand_asset/ads/qa-big-once.mp4', bigBody = Buffer.alloc(300000, 9);
      let gets = 0;
      global.fetch = async (u, o) => {
        const s = String((u && u.url) || u);
        if (s !== VB) return fetch0(u, o);
        const head = String((o && o.method) || 'GET').toUpperCase() === 'HEAD';
        if (!head) { gets++; await new Promise((r) => setTimeout(r, 250)); }
        return new Response(head ? null : bigBody, { status: 200, headers: { etag: '"big1"', 'content-length': String(bigBody.length) } });
      };
      push({ id: 'chk-transit-big-2026-12-02', transit: true, why: 'Video mare', site: site([camp('TM', 'Timișoara', 'Mare', '1000000000000034', [{ name: 'C360 · TM · Mare', video: { url: VB }, text: 'Text de probă', headlines: ['T1'], description: 'D' }])]) });
      await Promise.all([TR.verify([VB], {}), TR.verify([VB], {}), TR.verify([VB], {})]);
      await TR.sync();
      global.fetch = fetch0;
      const h21 = (rd('data/ads-transit-media.json', {})[VB] || {}).h;
      check('TR', 'looks at once read a big video once (a shared read, hashed as it comes: the whole file\'s hash)', gets === 1 && h21 === TR.hashOf(bigBody), { gets, h21, want: TR.hashOf(bigBody) });

      // a job of changes given up: its card says why, never „Făcută”; a decided card whose job left the code: „Scoasă”
      const job10 = push({ id: 'chk-transit-act-2026-12-02', transit: true, why: 'Bugete de probă', notBefore: new Date(Date.now() + 3600e3).toISOString(), actions: [{ campaignId: '1200000000000009', name: 'C360 · TM · Proba', daily: 45 }] });
      await yes((await cardsOf(job10)).w);
      const o10 = onceNow(); o10.done[job10.id] = new Date().toISOString(); o10.log.push({ job: job10.id, at: new Date().toISOString(), expired: true, why: 'C360 · TM · Proba: bugetul refuzat' }); wr('data/ads-once.json', o10);
      const job11 = push({ id: 'chk-transit-gone-2026-12-02', transit: true, why: 'Plecată', notBefore: new Date(Date.now() + 3600e3).toISOString(), site: site([camp('TM', 'Timișoara', 'Plecata', '1000000000000022')]) });
      await yes((await cardsOf(job11)).w);
      AO.JOBS.splice(AO.JOBS.indexOf(job11), 1);
      const L10 = await api('admin', 'ads-transit'), d10 = (L10.decided || []).find((x) => x.job === job10.id) || {}, d11 = (L10.decided || []).find((x) => x.job === job11.id) || {};
      check('TR', 'a job of changes given up: an error with why, never „Făcută”; a decided card whose job left the code: „Scoasă”', d10.state === 'error' && d10.final === true && /bugetul refuzat/.test(d10.error || '') &&
        d11.state === 'gone' && d11.kind === 'gone', { d10: [d10.state, d10.error], d11: [d11.state, d11.kind] });
      // Claude's report (what=transit) says what his page says: the job given up is not on Meta, an ad made is (by its id)
      const RP = require('../api/claude-report'), rep = RP.transit ? await RP.transit() : { items: [] };
      const r10 = rep.items.find((x) => x.job === job10.id) || {}, rA = rep.items.find((x) => x.id === a.id) || {};
      check('TR', 'Claude\'s report on Transit as his page: a job of changes given up is not on Meta; an ad made is, by its id', r10.made === '' && /^\d+$/.test(rA.made || ''), { r10: r10.made, rA: rA.made });

      // a job that ended while a card of it still waited (its pixel refused, say): that card leaves the queue and the bell
      const job14 = push({ id: 'chk-transit-closed-2026-12-02', transit: true, why: 'Închisă', site: site([camp('TM', 'Timișoara', 'Inchisa', '1000000000000024')]) });
      const w14 = (await cardsOf(job14)).w;
      const o14 = onceNow(); o14.done[job14.id] = new Date().toISOString(); o14.log.push({ job: job14.id, at: new Date().toISOString(), expired: true, why: 'pixelul: refuzat' }); wr('data/ads-once.json', o14);
      const w14b = (await cardsOf(job14)).w;
      check('TR', 'a job that ended while a card of it waited: that card leaves the queue (nothing of it can be made)', w14.length === 1 && w14b.length === 0 && !recs()[(w14[0] || {}).id], { before: w14.length, after: w14b.length });

      // Activitate: a decision that decided nothing is no line; one that did names the ad
      const job9 = push({ id: 'chk-transit-act-line-2026-12-02', transit: true, why: 'Linia', site: site([camp('TM', 'Timișoara', 'Activ', '1000000000000023')]) });
      const w9 = (await cardsOf(job9)).w[0] || {};
      await api('admin', 'ads-transit', { action: 'approve', items: [{ id: w9.id, fp: '111111111111' }] });
      await api('admin', 'ads-transit', { action: 'reject', items: [{ id: w9.id, fp: w9.fp }] });
      await new Promise((r) => setTimeout(r, 200));
      const act = ((await api('admin', 'portal-activity', null, 'days=1')).lines || []).filter((l) => l.path === 'ads-transit');
      check('TR', 'Activitate: no line for a decision that decided nothing; the line names the ad', !act.some((l) => l.action === 'approve' && /Activ/.test(l.subject)) && act.some((l) => l.action === 'reject' && l.subject === 'TM Activ'), act.map((l) => l.action + ': ' + l.subject));

      // a look at the list tells nobody anything; only his page on screen (POST seen, from this site, his own session)
      // marks what he sees as told; a request from elsewhere is refused, another admin's look tells him nothing
      const job8 = push({ id: 'chk-transit-seen-2026-12-02', transit: true, why: 'Văzută', site: site([camp('TM', 'Timișoara', 'Vazuta', '1000000000000018')]) });
      const w8 = (await cardsOf(job8)).w[0] || {};
      await fetch('http://127.0.0.1:' + PORT + '/api/ads-transit', { headers: { cookie: cookieFor('admin', 'admin') } });
      await api('admin', 'ads-transit', null, 'count=1');
      const key8 = w8.id + '@' + w8.fp, told = () => ((rd('data/wait-push.json', {}).ads || {}).told || {})[key8];
      const t8a = told(), body8 = { action: 'seen', items: [{ id: w8.id, fp: w8.fp }] }, SAME = { 'sec-fetch-site': 'same-origin' };
      const cross = await raw('admin', 'admin', body8, { 'sec-fetch-site': 'cross-site' });
      const other = await raw('e-adm', 'admin', body8, SAME);
      const t8b = told();
      const his = await raw('admin', 'admin', body8, SAME);
      const t8c = told();
      check('TR', 'a GET marks nothing seen (the list, the count); a seen from elsewhere is refused, another admin\'s tells nothing, his page marks it', !!w8.id && !t8a && cross._status === 403 && other._status === 200 && !t8b && his._status === 200 && !!t8c,
        { t8a, cross: cross._status, other: other._status, t8b, his: his._status, t8c });

      // his bell: one line per kind that counts what waits, replaced; reels too
      const items = rd('data/content/items.json', []);
      const [r1, r2, r3] = [1, 2, 3].map((i) => ({ id: '00000000-0000-4000-8000-00000000000' + i, kind: 'reel', state: 'ready', review: 'pending', topic: 'Reel de probă ' + i, readyAt: new Date(Date.now() - (9 - i) * 60e3).toISOString(), week: day(7), files: [], plan: [] }));
      // what the Content Transit already holds in the seed counts too (the same queue as _lib/wait-push.js reels)
      const waitingNow = (list) => list.filter((it) => it && it.state === 'ready' && (it.review || 'pending') === 'pending' && !it.removed && !it.dropped);
      const lineFor = (list) => { const x = waitingNow(list); return WP.plural(x.length, ...(x.every((it) => it.kind === 'reel') ? ['reel', 'reel-uri'] : ['material', 'materiale'])) + ' de aprobat'; };
      wr('data/content/items.json', items.concat([r1, r2]));
      await WP.reels();
      const rung = (rd('data/wait-push.json', {}).reels || {}).rungAt;
      wr('data/content/items.json', items.concat([r1, r2, r3]));
      await WP.reels(); await WP.reels();
      const NK = rd('data/notifications.json', []), adsL = NK.filter((n) => n.tag === 'wait-ads'), reels = NK.filter((n) => n.tag === 'wait-reels');
      check('TR', 'the bell: one line per kind, replaced as the count grows; a second within the round is quiet', adsL.length === 1 && /^\d+ (de )?reclam(ă|e) de aprobat$/.test(adsL[0].title) && adsL[0].go === 'transit' &&
        reels.length === 1 && reels[0].title === lineFor(items.concat([r1, r2, r3])) && reels[0].go === 'continut/transit' && (rd('data/wait-push.json', {}).reels || {}).rungAt === rung,
        { ads: adsL.map((n) => n.employeeId + ' ' + n.title), reels: reels.map((n) => n.employeeId + ' ' + n.title) });
      // the night (22:00-07:30): a new one waits silently, then the first clock after 07:30 tells it, one ring
      const r4 = Object.assign({}, r3, { id: '00000000-0000-4000-8000-000000000004', topic: 'Reel de probă 4', readyAt: new Date().toISOString() });
      wr('data/content/items.json', items.concat([r1, r2, r3, r4]));
      const nb = rd('data/notifications.json', []).filter((n) => n.tag === 'wait-reels').map((n) => n.title).join('|');
      process.env.C360_NIGHT = 'on';
      const atNight = await WP.reels();
      const wpN = rd('data/wait-push.json', {}).reels || {};
      const na = rd('data/notifications.json', []).filter((n) => n.tag === 'wait-reels').map((n) => n.title).join('|');
      process.env.C360_NIGHT = 'off';
      const morn = await WP.morning();
      const nm = rd('data/notifications.json', []).filter((n) => n.tag === 'wait-reels');
      check('TR', 'the night: a new reel waits silently (not told, no ring), the morning clock tells it once', atNight.night === 1 && !!wpN.night && !(wpN.told || {})[r4.id + '@' + r4.readyAt] && na === nb &&
        (morn.told || []).includes('reels') && nm.length === 1 && nm[0].title === lineFor(items.concat([r1, r2, r3, r4])) && !(rd('data/wait-push.json', {}).reels || {}).night, { atNight, morn, before: nb, night: na, after: nm.map((n) => n.title) });
      // he went through some reels in Content: the next clock's line follows the count, without a sound (bell only)
      wr('data/content/items.json', items.concat([r1, r2, Object.assign({}, r3, { review: 'approved' }), Object.assign({}, r4, { review: 'approved' })]));
      await WP.morning();
      const nr = rd('data/notifications.json', []).filter((n) => n.tag === 'wait-reels');
      check('TR', 'the bell line follows the count when it drops (the clock, quietly, bell only)', nr.length === 1 && nr[0].title === lineFor(items.concat([r1, r2])) && nr[0].bellOnly === true, nr.map((n) => n.title + (n.bellOnly ? ' (bell)' : '')));
      wr('data/content/items.json', items);
      // two callers at once ring once; nothing left: the line goes
      const kA = { key: 'qa-wp-a@1', label: 'Proba A' }, kB = { key: 'qa-wp-b@1', label: 'Proba B' };
      const both2 = await Promise.all([WP.tell('ads', [kA, kB]), WP.tell('ads', [kA, kB])]);
      await WP.tell('ads', []);
      check('TR', 'two callers at once ring his phone once; nothing left waiting: the line goes from his bell', both2.filter((x) => x && x.rung).length === 1 && !rd('data/notifications.json', []).some((n) => n.tag === 'wait-ads'), { both2 });

      check('TR', 'the M2 ads of the code: never published, all along (no yes)', !calls().some((x) => x.fn === 'publish' && M2C.has(x.campaign)), calls().filter((x) => x.fn === 'publish').map((x) => x.campaign));
    } finally {
      global.fetch = fetch0; M.publish = pub0; M.videoUpload = vid0; M.call = call0; M.act = act0; FC.postForm = form0;
      if (night0 === undefined) delete process.env.C360_NIGHT; else process.env.C360_NIGHT = night0;
      if (cron0 === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = cron0;
      mine.forEach((j) => { const i = AO.JOBS.indexOf(j); if (i >= 0) AO.JOBS.splice(i, 1); });
    }
  }

  // CT. Content (the owner, 2.12): Transit's „Șterge (N)” drops only what waits for his look; „Cere content” is checked
  // and taken back only before it starts; a filming request is the producer's (its key), every admin hears it once; an
  // upload counts only when its file is in the store under that shoot and shot; the clips are private; every shot
  // uploaded → „de_montat”; the producer's marks show; the daily reel (one continuous plan, its stock warning, the repost)
  {
    const CK = 'data/content/items.json', items = rd(CK, []);
    const pend = items.filter((it) => it.state === 'ready' && (it.review || 'pending') === 'pending' && !it.dropped);
    const appr = items.find((it) => it.review === 'approved' && (it.plan || []).some((e) => e.state === 'planned'));
    const dr = await api('admin', 'portal-content', { action: 'drop', ids: [pend[0].id, appr.id] });
    const d0 = rd(CK, []).find((x) => x.id === pend[0].id), a0 = rd(CK, []).find((x) => x.id === appr.id);
    check('CT', 'Șterge (N): only what waits for his look, its slots skipped (never posted); an approved one untouched', dr.dropped === 1 && d0.dropped && d0.plan.every((e) => e.state === 'skipped' || e.state === 'posted') &&
      !a0.dropped && a0.plan.some((e) => e.state === 'planned'), { dropped: dr.dropped });
    const mgr = await api('manager', 'portal-content', { action: 'ask', kind: 'reel', count: 2 });
    const bad = await Promise.all([{ kind: 'film', count: 1 }, { kind: 'reel', count: 0 }, { kind: 'reel', count: 11 }].map((b) => api('admin', 'portal-content', Object.assign({ action: 'ask' }, b))));
    const ok = await api('admin', 'portal-content', { action: 'ask', kind: 'video', count: 2, about: 'Proba: o zi la clinică \u2014 filmată' });
    const req = (ok.requests || []).find((r) => /^Proba: o zi la clinic/.test(r.about));
    check('CT', 'Cere content: admin only, the kind and 1-10 checked, saved „cerut” (no long dash kept)', mgr._status === 403 && bad.every((r) => r._status === 400) && req && req.state === 'cerut' && req.count === 2 && !/[\u2014\u2013]/.test(req.about),
      { mgr: mgr._status, bad: bad.map((r) => r._status), req });
    process.env.CREATIVE_SSO_SECRET = process.env.CREATIVE_SSO_SECRET || 'qa-producer-key';
    const prod = (body, query) => fetch('http://127.0.0.1:' + PORT + '/api/content-intake' + (query ? '?' + query : ''), body ? { method: 'POST', headers: { authorization: 'Bearer ' + process.env.CREATIVE_SSO_SECRET, 'content-type': 'application/json' }, body: JSON.stringify(body) }
      : { headers: { authorization: 'Bearer ' + process.env.CREATIVE_SSO_SECRET } }).then(async (r) => Object.assign(await r.json().catch(() => ({})), { _status: r.status }));
    const started = await prod({ action: 'request', id: req.id, state: 'lucru' });
    const late = await api('admin', 'portal-content', { action: 'ask_cancel', id: req.id });
    check('CT', 'the producer starts it: „lucru”, it can no longer be taken back', started.ok && late._status === 409, { started: started._status, late: late._status });
    const sh = await prod({ action: 'shoot', shoot: { idea: 'Proba: o dimineață la clinică', tip: 'Vertical', requestId: req.id, shots: [{ what: 'Ușa se deschide', secs: 4 }, { what: 'Holul, de la stânga la dreapta', secs: 5, orient: 'h', say: 'Bună dimineața!' }] } });
    const anon = await fetch('http://127.0.0.1:' + PORT + '/api/content-intake', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'shoot', shoot: { idea: 'Proba', shots: [{ what: 'abc' }] } }) });
    const told = rd('data/notifications.json', []).filter((n) => n.tag === 'ct-shoot-' + sh.id);
    check('CT', 'a filming request: the producer\'s key only; every admin hears it once, the push opens its card', sh.ok && (sh.shots || []).join() === 's1,s2' && anon.status === 401 && told.length >= 1 &&
      told.every((n) => n.go === 'continut/filmari~' + sh.id && n.kind === 'post') && new Set(told.map((n) => n.employeeId)).size === told.length, { sh: sh._status, anon: anon.status, told: told.length });
    const p0 = 'content/shoots/' + sh.id + '/s1-qa1234abcd.mov';
    const miss = await api('admin', 'portal-content', { action: 'shoot_file', id: sh.id, shot: 's1', path: p0, name: 'IMG_1.MOV' });
    const wrong = await api('admin', 'portal-content', { action: 'shoot_file', id: sh.id, shot: 's2', path: p0, name: 'IMG_1.MOV' });
    fs.writeFileSync(f(p0), Buffer.alloc(3000, 1));
    const got = await api('admin', 'portal-content', { action: 'shoot_file', id: sh.id, shot: 's1', path: p0, name: 'IMG_1.MOV' });
    const s1 = (got.shoots || []).find((x) => x.id === sh.id);
    check('CT', 'an upload counts only when its file is in the store, under that shoot and shot', miss._status === 409 && wrong._status === 400 && s1 && s1.shots[0].files.length === 1 && s1.shots[0].files[0].size === 3000 && s1.state === 'filmare',
      { miss: miss._status, wrong: wrong._status, s1: s1 && s1.state });
    const fu = 'http://127.0.0.1:' + PORT + s1.shots[0].files[0].url.replace(/^https?:\/\/[^/]+/, '');
    const pub = await fetch(fu), adm = await fetch(fu, { headers: { cookie: cookieFor('e-adm', 'admin') } }), pk = await fetch(fu, { headers: { authorization: 'Bearer ' + process.env.CREATIVE_SSO_SECRET } });
    check('CT', 'the clips are private: an admin and the producer\'s key, nobody else', pub.status === 401 && adm.status === 200 && pk.status === 200 && (await pk.arrayBuffer()).byteLength === 3000, [pub.status, adm.status, pk.status]);
    const lk = await api('admin', 'portal-content', { action: 'shoot_link', id: sh.id, shot: 's2', link: 'https://we.tl/t-proba' });
    const st1 = (lk.shoots || []).find((x) => x.id === sh.id);
    const mine = ((await prod(null, 'action=shoots')).shoots || []).find((x) => x.id === sh.id);
    await prod({ action: 'shoot_state', id: sh.id, state: 'montaj' });
    const g2 = await api('admin', 'portal-content', { action: 'get' });
    const st2 = (g2.shoots || []).find((x) => x.id === sh.id), rq = (g2.requests || []).find((r) => r.id === req.id);
    check('CT', 'every shot uploaded (a file or a link) → „de_montat”; the producer lists every file; its mark „montaj” shows; the request stays „lucru”', st1 && st1.state === 'de_montat' && mine &&
      mine.shots[0].files[0].url.includes('/api/content-file?s=' + sh.id) && mine.shots[1].links.length === 1 && st2 && st2.state === 'montaj' && rq && rq.state === 'lucru', { st1: st1 && st1.state, st2: st2 && st2.state, rq: rq && rq.state });

    // the private files follow the roster, as the admin's pages do: an admin cookie of an account set inactive, or of one
    // whose role changed in Echipa, gets neither a clip nor the filming list
    auth.forgetRoster();
    const offC = cookieFor('e-c5', 'admin'), mgrC = cookieFor('e-mgr', 'admin'), shl = 'http://127.0.0.1:' + PORT + '/api/content-intake?action=shoots&all=1';
    const gone = await Promise.all([fetch(fu, { headers: { cookie: offC } }), fetch(fu, { headers: { cookie: mgrC } }), fetch(shl, { headers: { cookie: offC } }), fetch(shl, { headers: { cookie: mgrC } })]);
    const still = await fetch(shl, { headers: { cookie: cookieFor('e-adm', 'admin') } });
    check('CT', 'an admin cookie the roster no longer backs (inactive, demoted) gets no clip and no filming list; the admin still does', gone.every((r) => r.status === 401) && still.status === 200, gone.map((r) => r.status).concat(still.status));

    // a clip on Cloudflare goes at the reader's pace: the Worker's adapter hands the store's own stream to the response
    // (64 MB in the store, 1 MB read: only a few MB taken from it, never the whole clip in memory)
    {
      const NA = await import(require('url').pathToFileURL(path.join(__dirname, '..', 'cf', 'node-adapter.js')).href);
      const B = require('@vercel/blob'), get0 = B.get, head0 = B.head;
      let pulled = 0;
      B.head = async () => ({ size: 64 << 20, etag: '"qa"' });
      B.get = async () => ({ statusCode: 200, stream: new ReadableStream({ pull(c) { if (pulled >= 64) return c.close(); pulled++; c.enqueue(new Uint8Array(1 << 20)); } }, { highWaterMark: 1 }) });
      try {
        const rq0 = new Request('http://127.0.0.1/api/content-file?s=' + sh.id + '&f=s1-qa1234abcd.mov', { headers: { authorization: 'Bearer ' + process.env.CREATIVE_SSO_SECRET } });
        const out = await NA.runNode(require('../api/content-file.js'), rq0, { waitUntil() {} });
        const rdr = out.body.getReader(), first = await rdr.read();
        await new Promise((r) => setTimeout(r, 120));
        const ahead = pulled;
        await rdr.cancel().catch(() => {});
        check('CT', 'a clip streams at the reader\'s pace on Cloudflare: 1 MB read, a few MB taken from the store (not 64)', out.status === 200 && first.value && first.value.byteLength === 1 << 20 && ahead <= 4, { status: out.status, pulled: ahead });
      } finally { B.get = get0; B.head = head0; }
    }

    // „Cere content”: one he took back stays so (the producer's mark gets 409 cancelled); one the producer closed with
    // fewer reads short, with its note; a deleted item counts as done for both `left` and „Gata”; one done by its items
    // stays listed a few days from when it got done (not from when he asked)
    const RQ = 'data/content/requests.json', SHK = 'data/content/shoots.json', IDK = 'data/content/ideas.json';
    const keepReq = rd(RQ, []), keepItems = rd(CK, []), keepShoots = rd(SHK, []), keepIdeas = rd(IDK, []);
    const askOne = async (about, count) => ((await api('admin', 'portal-content', { action: 'ask', kind: 'reel', count, about })).requests || []).find((r) => r.about === about);
    const rqA = await askOne('Proba anulată', 1);
    const cx = await api('admin', 'portal-content', { action: 'ask_cancel', id: rqA.id });
    const lateA = await prod({ action: 'request', id: rqA.id, state: 'lucru' }), againA = await prod({ action: 'request', id: rqA.id, state: 'anulat' });
    const gA = await api('admin', 'portal-content', { action: 'get' });
    check('CT', 'a request he took back stays so: the producer\'s mark gets 409 cancelled, it never shows again', cx._status === 200 && lateA._status === 409 && lateA.error === 'cancelled' && againA._status === 200 &&
      rd(RQ, []).find((r) => r.id === rqA.id).state === 'anulat' && !(gA.requests || []).some((r) => r.id === rqA.id), { cancel: cx._status, late: lateA._status, again: againA._status });
    const rqS = await askOne('Proba închisă', 3);
    await prod({ action: 'request', id: rqS.id, state: 'gata', note: 'Fără preț în organic, am făcut unul' });
    const vS = ((await api('admin', 'portal-content', { action: 'get' })).requests || []).find((r) => r.id === rqS.id);
    check('CT', 'a request the producer closed with fewer: short, with its note on the page (never a plain „Gata”)', vS && vS.state === 'gata' && vS.short === true && vS.note === 'Fără preț în organic, am făcut unul', vS);
    const ago = (d) => new Date(Date.now() - d * 864e5).toISOString();
    const rqO = { id: '00000000-0000-4000-8000-0000000000c1', kind: 'reel', count: 2, about: 'Proba veche', at: ago(5), by: '', state: 'lucru', startedAt: ago(5) };
    wr(RQ, [rqO].concat(rd(RQ, [])));
    const mk = (id, o) => Object.assign({ id, kind: 'reel', state: 'ready', review: 'pending', topic: 'Proba ' + id.slice(-3), week: day(7), createdAt: ago(4), files: [], plan: [], stats: {} }, o);
    const iA = mk('00000000-0000-4000-8000-0000000000a1', { requestId: rqO.id, dropped: true, droppedAt: ago(4) }), iB = mk('00000000-0000-4000-8000-0000000000b1', { requestId: rqO.id });
    wr(CK, rd(CK, []).concat([iA, iB]));
    const pO = ((await prod(null, 'action=status')).requests || []).find((r) => r.id === rqO.id);
    const okB = await api('admin', 'portal-content', { action: 'approve', id: iB.id });
    const vO = ((okB.requests || [])).find((r) => r.id === rqO.id);
    check('CT', 'a deleted item counts as done: left 0 while the other waits, „Gata” once that one is approved, listed from then (asked 5 days ago)', pO && pO.state === 'transit' && pO.left === 0 &&
      vO && vO.state === 'gata' && !vO.short && Date.now() - Date.parse(vO.doneAt) < 60e3, { producer: pO && [pO.state, pO.left], page: vO && [vO.state, vO.doneAt] });

    // Filmări: a card whose reel he deleted is „Gata” (never „Se montează” for ever), listed a week from then
    const shD = await prod({ action: 'shoot', shoot: { idea: 'Proba ștearsă', shots: [{ what: 'Un cadru de probă' }] } });
    await prod({ action: 'shoot_state', id: shD.id, state: 'montaj' });
    wr(SHK, rd(SHK, []).map((x) => (x.id === shD.id ? Object.assign(x, { at: ago(10) }) : x)));
    wr(CK, rd(CK, []).concat([mk('00000000-0000-4000-8000-0000000000d1', { shootId: shD.id, dropped: true, droppedAt: ago(1) })]));
    const vD = ((await api('admin', 'portal-content', { action: 'get' })).shoots || []).find((x) => x.id === shD.id);
    const pD = ((await prod(null, 'action=shoots')).shoots || []).find((x) => x.id === shD.id);
    check('CT', 'a filming card whose reel he deleted leaves „Se montează”: „Gata”, listed a week from then, off the producer\'s list', vD && vD.state === 'gata' && !pD, { page: vD && vD.state, producer: pD && pD.state });

    // an upload starts only for a shot that is there and has room (20 files); a file refused at the save is deleted
    const startUp = (n) => api('admin', 'portal-content', { type: 'blob.r2-start', pathname: 'content/shoots/' + sh.id + '/' + n, contentType: 'video/quicktime', size: 3000 }, 'upload=1');
    wr(SHK, rd(SHK, []).map((x) => (x.id === sh.id ? Object.assign(x, { shots: x.shots.map((y) => (y.id === 's2' ? Object.assign(y, { files: Array.from({ length: 20 }, (_, i) => ({ n: 's2-qafull' + String(i).padStart(4, '0') + '.mov', name: 'IMG.MOV', size: 10, mime: 'video/quicktime', at: ago(0), by: '' })) }) : y)) }) : x)));
    const [upNo, upFull, upOk] = await Promise.all([startUp('s9-qanoshot1.mov'), startUp('s2-qafullup1.mov'), startUp('s1-qaroomok1.mov')]);
    if (upOk.uploadId) await api('admin', 'portal-content', { type: 'blob.r2-abort', pathname: 'content/shoots/' + sh.id + '/s1-qaroomok1.mov', uploadId: upOk.uploadId }, 'upload=1');
    const pR = 'content/shoots/' + sh.id + '/s2-qarefused1.mov';
    fs.writeFileSync(f(pR), Buffer.alloc(3000, 1));
    const svR = await api('admin', 'portal-content', { action: 'shoot_file', id: sh.id, shot: 's2', path: pR, name: 'IMG_9.MOV' });
    check('CT', 'an upload starts only for a shot that is there with room (20 files); one refused at the save leaves no file in the store', upNo._status === 400 && upNo.error === 'invalid_path' && upFull._status === 400 &&
      upOk._status === 200 && !!upOk.uploadId && svR._status === 409 && !fs.existsSync(f(pR)), { noShot: upNo._status, full: upFull._status, ok: upOk._status, refused: svR._status, left: fs.existsSync(f(pR)) });

    // the 500 MB counted on the file as stored: one over it is refused at the save and deleted
    const pBig = 'content/shoots/' + sh.id + '/s1-qabigclip1.mov', BH = require('@vercel/blob'), head1 = BH.head;
    fs.writeFileSync(f(pBig), Buffer.alloc(1000, 1));
    BH.head = async (p) => (p === pBig ? { size: 600 * 1024 * 1024, etag: '"qa"', pathname: p } : head1(p));
    let svBig;
    try { svBig = await api('admin', 'portal-content', { action: 'shoot_file', id: sh.id, shot: 's1', path: pBig, name: 'MARE.MOV' }); } finally { BH.head = head1; }
    check('CT', 'a clip stored over 500 MB is refused at the save and deleted (the cap on the bytes, not the browser\'s word)', svBig._status === 413 && svBig.error === 'too_large' && !fs.existsSync(f(pBig)), { status: svBig._status, left: fs.existsSync(f(pBig)) });

    // past 60 filming requests the oldest goes from the list, and its files from the store
    const fill = Array.from({ length: Math.max(0, 60 - rd(SHK, []).length) }, (_, i) => ({ id: '00000000-0000-4000-8000-' + String(900000000000 + i), idea: 'Veche ' + i, tip: '', at: ago(30), by: 'Claude', state: 'deschis', shots: [{ id: 's1', what: 'Un cadru vechi', secs: 3, orient: 'v', say: '', ref: null, files: [], links: [] }] }));
    wr(SHK, rd(SHK, []).concat(fill));
    const oldest = rd(SHK, []).slice(-1)[0], pOld = 'content/shoots/' + oldest.id + '/s1-qaoldclip1.mov';
    fs.writeFileSync(f(pOld), Buffer.alloc(500, 1));
    const sh61 = await prod({ action: 'shoot', shoot: { idea: 'Proba 61', shots: [{ what: 'Un cadru nou' }] } });
    const l61 = rd(SHK, []);
    check('CT', 'past 60 filming requests the oldest goes, its files with it', sh61.ok && l61.length === 60 && !l61.some((x) => x.id === oldest.id) && !fs.existsSync(f(pOld)), { n: l61.length, file: fs.existsSync(f(pOld)) });

    // a story goes out only whole: „Șterge” on one frame takes its other frames (approved ones too), so none waits for a
    // post that can't come; Scoate on a frame the same; an idea already out on a network stays made, the other is free again
    const fr = [0, 1, 2].map((i) => mk('00000000-0000-4000-8000-0000000005' + i + '0', { kind: 'story', seq: { id: 'qa-seq', i, n: 3 }, review: i === 1 ? 'pending' : 'approved', topic: 'Story de probă (' + (i + 1) + '/3)',
      plan: [{ net: 'ig', kind: 'story', at: at(day(8), '10:00'), state: 'planned' }] }));
    const f2 = [0, 1].map((i) => mk('00000000-0000-4000-8000-0000000006' + i + '0', { kind: 'story', seq: { id: 'qa-seq2', i, n: 2 }, review: 'approved', topic: 'Alt story (' + (i + 1) + '/2)', plan: [{ net: 'fb', kind: 'story', at: at(day(9), '10:00'), state: 'planned' }] }));
    const idA = { id: '00000000-0000-4000-8000-0000000007a0', text: 'Idee de probă, ieșită pe TikTok', rubric: '', state: 'used', at: ago(6), itemId: '00000000-0000-4000-8000-0000000007a1' };
    const idB = { id: '00000000-0000-4000-8000-0000000007b0', text: 'Idee de probă, încă nepostată', rubric: '', state: 'used', at: ago(6), itemId: '00000000-0000-4000-8000-0000000007b1' };
    const rA = mk(idA.itemId, { ideaId: idA.id, replacedAt: ago(1), plan: [{ net: 'tt', kind: 'reel', at: ago(2), state: 'posted', postedAt: ago(2) }, { net: 'ig', kind: 'reel', at: at(day(3), '12:30'), state: 'planned' }] });
    const rB = mk(idB.itemId, { ideaId: idB.id, plan: [{ net: 'ig', kind: 'reel', at: at(day(4), '12:30'), state: 'planned' }] });
    wr(CK, rd(CK, []).concat(fr, f2, [rA, rB]));
    wr(IDK, rd(IDK, []).concat([idA, idB]));
    const dq = await api('admin', 'portal-content', { action: 'drop', ids: [fr[1].id, rA.id, rB.id] });
    const sk = await api('admin', 'portal-content', { action: 'skip', id: f2[1].id });
    const L2 = rd(CK, []), I2 = rd(IDK, []), byId = (id) => L2.find((x) => x.id === id);
    check('CT', 'a story goes out only whole: „Șterge” or Scoate on one frame takes its other frames (approved too), their slots skipped', dq.dropped === 5 && sk._status === 200 &&
      fr.concat(f2).every((x) => byId(x.id).dropped && !!byId(x.id).droppedAt && byId(x.id).plan.every((e) => e.state === 'skipped')), { dropped: dq.dropped, skip: sk._status, frames: fr.concat(f2).map((x) => byId(x.id).dropped) });
    check('CT', '„Șterge” on a redone item that already went out on a network keeps its idea made; one never out frees its idea', byId(rA.id).plan.some((e) => e.state === 'posted') &&
      I2.find((d) => d.id === idA.id).state === 'used' && I2.find((d) => d.id === idB.id).state === 'new', { a: I2.find((d) => d.id === idA.id).state, b: I2.find((d) => d.id === idB.id).state });

    // the pushes: what waits for his look opens Transit, the Insights ones open Insights; a network on the phone still
    // says what stops its API (its stories may go by it, settings.storyMode)
    const src = (m) => fs.readFileSync(path.join(__dirname, '..', 'api', '_lib', m + '.js'), 'utf8');
    // (the week's analysis tells him nothing since 2.12, „asta am zis să o scoți”: only the producer reads it)
    const ins = ['content-stats', 'content-learn'].map(src), gP = await api('admin', 'portal-content', { action: 'get' });
    check('CT', 'the Insights pushes open Insights, the ones about what waits open Transit; the week\'s analysis is no push; a phone network still names what stops its API', ins.every((x) => !/go: 'continut'[\s,}]/.test(x) && /go: 'continut\/insights'/.test(x)) &&
      !/notifyMany|ANALIZA SĂPTĂMÂNII/.test(src('content-insights')) &&
      /go: 'continut\/transit'/.test(src('content')) && /go: 'continut\/transit'/.test(src('wait-push')) && gP.posting && gP.posting.ig.mode === 'app' && !!gP.posting.ig.why, gP.posting && gP.posting.ig);

    // the producer's skip on one story frame takes that frame alone (it hands in another with the same seq in its place);
    // the owner's Scoate takes the whole sequence (above)
    const f3 = [0, 1, 2].map((i) => mk('00000000-0000-4000-8000-0000000008' + i + '0', { kind: 'story', seq: { id: 'qa-seq3', i, n: 3 }, review: 'approved', topic: 'Story al producătorului (' + (i + 1) + '/3)',
      plan: [{ net: 'ig', kind: 'story', at: at(day(10), '10:00'), state: 'planned' }] }));
    wr(CK, rd(CK, []).concat(f3));
    const ps = await prod({ action: 'skip', id: f3[1].id });
    const L3 = rd(CK, []), by3 = (id) => L3.find((x) => x.id === id);
    check('CT', 'the producer\'s skip on one story frame takes that frame alone, the others keep their slots', ps._status === 200 && ps.n === 2 && by3(f3[1].id).dropped &&
      [f3[0], f3[2]].every((x) => !by3(x.id).dropped && by3(x.id).plan[0].state === 'planned'), { n: ps.n, dropped: f3.map((x) => !!by3(x.id).dropped) });

    // „Postează acum” on a story follows the story mode, as the page and the clock do: Automat stories go on a network whose
    // reels are on the phone, phone stories are refused on a network whose reels are Automat
    const SK = 'data/content/settings.json', keepSet = rd(SK, {});
    const sto = mk('00000000-0000-4000-8000-0000000009a0', { kind: 'story', review: 'approved', topic: 'Story de probă, acum', plan: [{ net: 'ig', kind: 'story', at: at(day(11), '10:00'), state: 'planned' }] });
    wr(CK, rd(CK, []).concat([sto]));
    wr(SK, Object.assign({}, keepSet, { storyMode: 'auto', modes: Object.assign({}, keepSet.modes, { ig: 'app' }) }));
    const nA = await api('admin', 'portal-content', { action: 'post_now', id: sto.id, net: 'ig' });
    wr(SK, Object.assign({}, keepSet, { storyMode: 'app', modes: Object.assign({}, keepSet.modes, { ig: 'auto' }) }));
    const nB = await api('admin', 'portal-content', { action: 'post_now', id: sto.id, net: 'ig' });
    wr(SK, keepSet);
    check('CT', '„Postează acum” on a story follows the story mode, not its network\'s reel mode', nA._status === 200 && !!nA.result && nB._status === 409 && nB.error === 'net_app',
      { auto: [nA._status, nA.error, nA.result], app: [nB._status, nB.error] });

    // a save sent again to a filming cancelled since (its answer lost): refused, but a clip its shot lists stays in the
    // store (a cancelled filming may open again); a file it never listed still goes
    const pNew = 'content/shoots/' + sh.id + '/s1-qanotlisted1.mov';
    fs.writeFileSync(f(pNew), Buffer.alloc(800, 1));
    await prod({ action: 'shoot_state', id: sh.id, state: 'anulat' });
    const again = await api('admin', 'portal-content', { action: 'shoot_file', id: sh.id, shot: 's1', path: p0, name: 'IMG_1.MOV' });
    const fresh = await api('admin', 'portal-content', { action: 'shoot_file', id: sh.id, shot: 's1', path: pNew, name: 'IMG_2.MOV' });
    await prod({ action: 'shoot_state', id: sh.id, state: 'montaj' });
    const back = await fetch(fu, { headers: { authorization: 'Bearer ' + process.env.CREATIVE_SSO_SECRET } });
    check('CT', 'a save sent again to a cancelled filming keeps the clip its shot lists (it may open again); one never listed goes', again._status === 404 && fresh._status === 404 &&
      back.status === 200 && fs.existsSync(f(p0)) && !fs.existsSync(f(pNew)), { again: again._status, fresh: fresh._status, back: back.status, left: fs.existsSync(f(pNew)) });

    // a story frame the producer skipped and handed in again (the same seq): the frame after it follows the new one, also
    // on a later minute (never the skipped one, whose slot is gone); a sequence with a place left empty waits whole, in
    // Automat, on the phone and in the evergreen reserve (its first never goes alone)
    {
      const PL = require('../api/_lib/content-plan'), t0 = Date.now() - 5 * 60e3;
      const fx = (sid, i, id, o, e) => Object.assign({ id, kind: 'story', state: 'ready', review: 'approved', seq: { id: sid, i, n: 3 },
        plan: [Object.assign({ net: 'ig', kind: 'story', at: new Date(t0 + i * 1000).toISOString(), state: 'planned' }, i ? { follow: true } : {}, e)] }, o);
      const rh = [fx('qa-rh', 0, 'rh0', {}, { state: 'posted' }), fx('qa-rh', 1, 'rh1', { dropped: true }, { state: 'skipped' }), fx('qa-rh', 2, 'rh2', {}, {}), fx('qa-rh', 1, 'rh1b', {}, { state: 'posted' })];
      const gap = [fx('qa-gap', 0, 'g0', {}, {}), fx('qa-gap', 1, 'g1', { dropped: true }, { state: 'skipped' }), fx('qa-gap', 2, 'g2', {}, {}), fx('qa-gap', 2, 'g2b', {}, {})];
      const dRh = PL.due(rh, { storyMode: 'auto', nets: { ig: true } }, Date.now()).map((x) => x.it.id);
      const dGap = PL.due(gap, { storyMode: 'auto', nets: { ig: true } }, Date.now()).map((x) => x.it.id), aGap = PL.appDue(gap, { storyMode: 'app', nets: { ig: true } }, Date.now()).map((x) => x.it.id);
      // the evergreen reserve: a whole sequence counts, one with a place empty doesn't (the guard would put it and it would never go)
      const ev = (sid, i, id, o) => fx(sid, i, id, Object.assign({ evergreen: true, plan: [] }, o), {});
      const evs = [ev('qa-ev', 0, 'e0'), ev('qa-ev', 1, 'e1'), ev('qa-ev', 2, 'e2'), ev('qa-evg', 0, 'h0'), ev('qa-evg', 1, 'h1', { dropped: true }), ev('qa-evg', 2, 'h2'), ev('qa-evg', 2, 'h2b')];
      const evPool = require('../api/_lib/content-story').coverage(evs, PL.settingsOf({ storyMode: 'auto' }), Date.now()).ig.pool;
      check('CT', 'a story frame handed in again: the next frame follows the new one (not the skipped one); a sequence with a place empty waits whole', dRh.join() === 'rh2' && !dGap.length && !aGap.length && evPool === 1,
        { replaced: dRh, gapAuto: dGap, gapPhone: aGap, evergreen: evPool });
    }

    // „Am postat” on a story sequence marks the frames its card shows: the frame the producer skipped stays skipped (never a
    // post that didn't happen), the one he handed in again is posted
    const ap = [0, 1, 2].map((i) => mk('00000000-0000-4000-8000-000000000b' + i + '0', { kind: 'story', seq: { id: 'qa-seqap', i, n: 3 }, review: 'approved', topic: 'Story din aplicație (' + (i + 1) + '/3)',
      plan: [Object.assign({ net: 'ig', kind: 'story', at: at(day(0), '10:00'), state: i === 1 ? 'skipped' : 'todo' }, i ? { follow: true } : {})], dropped: i === 1 }));
    const apR = mk('00000000-0000-4000-8000-000000000b11', { kind: 'story', seq: { id: 'qa-seqap', i: 1, n: 3 }, review: 'approved', topic: 'Story din aplicație, refăcut (2/3)',
      plan: [{ net: 'ig', kind: 'story', at: at(day(0), '10:00'), state: 'todo', follow: true }] });
    wr(CK, rd(CK, []).concat(ap, [apR]));
    const apD = await api('admin', 'portal-content', { action: 'app_posted', id: ap[0].id, net: 'ig' });
    const LA = rd(CK, []), stOf = (x) => LA.find((y) => y.id === x.id).plan[0].state;
    check('CT', '„Am postat” on a story sequence marks the frames its card shows, never the one the producer skipped', apD._status === 200 && stOf(ap[1]) === 'skipped' && [ap[0], apR, ap[2]].every((x) => stOf(x) === 'posted'),
      { status: apD._status, states: ap.concat([apR]).map(stOf) });

    // the story clock follows the story mode (as due(), the page and „Postează acum”): an Automat story is taken at its time on
    // a network whose reels are on the phone; what stops that network's API holds it, with why (here: the Page has no
    // Instagram account), as for any Automat network
    const sAuto = mk('00000000-0000-4000-8000-000000000c10', { kind: 'story', review: 'approved', topic: 'Story automat', plan: [{ net: 'ig', kind: 'story', at: new Date(Date.now() - 60e3).toISOString(), state: 'planned' }] });
    wr(CK, rd(CK, []).concat([sAuto]));
    wr(SK, Object.assign({}, keepSet, { storyMode: 'auto', storyGuard: false, nets: Object.assign({}, keepSet.nets, { ig: true, fb: true }), modes: Object.assign({}, keepSet.modes, { ig: 'app', fb: 'app' }) }));
    const tk = await require('../api/_lib/content-story').tick({ now: Date.now() });
    wr(SK, keepSet);
    const sAutoE = rd(CK, []).find((x) => x.id === sAuto.id).plan[0];
    check('CT', 'the story clock follows the story mode: an Automat story goes at its time on a network whose reels are on the phone (what stops the API holds it, with why)',
      !tk.off && (tk.done || []).some((x) => x.id === sAuto.id && x.net === 'ig' && !!x.hold) && !!sAutoE.hold && sAutoE.state === 'planned', { tick: tk, entry: sAutoE });

    // „Postează acum” never posts one frame of a story out of order: a later frame, or the first while a frame waits for his
    // look, gets 409 and nothing moves; the first of a whole approved story goes now and its other frames right after it
    const T2 = Date.parse(at(day(2), '10:00'));
    const pf = [0, 1, 2].map((i) => mk('00000000-0000-4000-8000-000000000d' + i + '0', { kind: 'story', seq: { id: 'qa-seqnow', i, n: 3 }, review: i === 1 ? 'pending' : 'approved', topic: 'Story acum (' + (i + 1) + '/3)',
      plan: [Object.assign({ net: 'fb', kind: 'story', at: new Date(T2 + i * 1000).toISOString(), state: 'planned' }, i ? { follow: true } : {})] }));
    wr(CK, rd(CK, []).concat(pf));
    wr(SK, Object.assign({}, keepSet, { storyMode: 'auto', nets: Object.assign({}, keepSet.nets, { fb: true }), modes: Object.assign({}, keepSet.modes, { fb: 'app' }) }));
    const pTail = await api('admin', 'portal-content', { action: 'post_now', id: pf[2].id, net: 'fb' });
    const pHead = await api('admin', 'portal-content', { action: 'post_now', id: pf[0].id, net: 'fb' });
    const L4 = rd(CK, []), e4 = (x) => L4.find((y) => y.id === x.id).plan[0];
    const unmoved = pf.every((x) => e4(x).state === 'planned' && !(e4(x).tries > 0) && e4(x).at === x.plan[0].at);
    wr(CK, rd(CK, []).map((x) => (x.id === pf[1].id ? Object.assign(x, { review: 'approved' }) : x)));
    const pOk = await api('admin', 'portal-content', { action: 'post_now', id: pf[0].id, net: 'fb' });
    wr(SK, keepSet);
    const L5 = rd(CK, []), h5 = L5.find((y) => y.id === pf[0].id).plan[0], fl = [pf[1], pf[2]].map((x) => L5.find((y) => y.id === x.id).plan[0]);
    check('CT', '„Postează acum” never posts one story frame out of order: a later frame or an unapproved sequence 409; its first, all approved, takes the rest right after it',
      pTail._status === 409 && pTail.error === 'seq_whole' && pHead._status === 409 && pHead.error === 'seq_whole' && unmoved && pOk._status === 200 && !!pOk.result &&
      fl.every((e, k) => e.state === 'planned' && Date.parse(e.at) === Date.parse(h5.at) + (k + 1) * 1000), { tail: [pTail._status, pTail.error], head: [pHead._status, pHead.error], unmoved, ok: pOk._status, first: [h5.state, h5.at], rest: fl.map((e) => [e.state, e.at]) });
    {
      const PL = require('../api/_lib/content-plan'), fbAuto = Object.assign({}, keepSet, { storyMode: 'auto', nets: Object.assign({}, keepSet.nets, { fb: true }), modes: Object.assign({}, keepSet.modes, { fb: 'app' }) });
      // „Postează acum” on a story's first frame brings back the frames that waited, never one he took off that network
      // („Scoate de pe Facebook”): it stays off, and once the first is out the clock takes the frame that waited, not that one
      const T3 = Date.parse(at(day(3), '10:00'));
      const so = [0, 1, 2].map((i) => mk('00000000-0000-4000-8000-000000000e' + i + '0', { kind: 'story', seq: { id: 'qa-seqoff', i, n: 3 }, review: 'approved', topic: 'Story cu un cadru scos (' + (i + 1) + '/3)',
        plan: [Object.assign({ net: 'fb', kind: 'story', at: new Date(T3 + i * 1000).toISOString(), state: i < 2 ? 'missed' : 'planned' }, i ? { follow: true } : {})] }));
      wr(CK, rd(CK, []).concat(so));
      wr(SK, fbAuto);
      const off = await api('admin', 'portal-content', { action: 'skip', id: so[2].id, net: 'fb' });
      const go = await api('admin', 'portal-content', { action: 'post_now', id: so[0].id, net: 'fb' });
      wr(SK, keepSet);
      const L6 = rd(CK, []), e6 = (x) => L6.find((y) => y.id === x.id).plan[0], h6 = e6(so[0]);
      Object.assign(h6, { state: 'posted', postedAt: new Date().toISOString() });
      const next = PL.due(L6, fbAuto, Date.now() + 5e3).filter((x) => x.it.seq && x.it.seq.id === 'qa-seqoff').map((x) => x.it.id);
      check('CT', '„Postează acum” on a story\'s first frame brings back the frames that waited, never one he took off that network', off._status === 200 && go._status === 200 &&
        e6(so[1]).state === 'planned' && Date.parse(e6(so[1]).at) === Date.parse(h6.at) + 1000 && e6(so[2]).state === 'skipped' && next.join() === so[1].id,
        { skip: off._status, now: [go._status, go.error], rest: [so[1], so[2]].map((x) => [e6(x).state, e6(x).at]), next });

      // a story frame that failed after the frames before it went out goes again with „Postează acum”; one whose frame before
      // it is not out on that network still gets 409 and nothing moves
      const T7 = Date.now() - 3 * 3600e3;
      const sr = [0, 1, 2].map((i) => mk('00000000-0000-4000-8000-000000000f' + i + '0', { kind: 'story', seq: { id: 'qa-seqagain', i, n: 3 }, review: 'approved', topic: 'Story trimis din nou (' + (i + 1) + '/3)',
        plan: [Object.assign({ net: 'fb', kind: 'story', at: new Date(T7 + i * 1000).toISOString() }, i ? { follow: true, state: 'error', tries: 3, notified: true, error: 'Meta: eroare' } : { state: 'posted', postedAt: new Date(T7).toISOString() })] }));
      wr(CK, rd(CK, []).concat(sr));
      wr(SK, fbAuto);
      const early = await api('admin', 'portal-content', { action: 'post_now', id: sr[2].id, net: 'fb' });
      const kept = rd(CK, []).find((y) => y.id === sr[2].id).plan[0];
      wr(CK, rd(CK, []).map((x) => (x.id === sr[1].id ? Object.assign(x, { plan: [Object.assign(x.plan[0], { state: 'posted', postedAt: new Date(T7 + 1000).toISOString(), tries: 0, error: '' })] }) : x)));
      const again = await api('admin', 'portal-content', { action: 'post_now', id: sr[2].id, net: 'fb' });
      wr(SK, keepSet);
      const e7 = rd(CK, []).find((y) => y.id === sr[2].id).plan[0];
      check('CT', '„Postează acum” sends again a story frame that failed after the frames before it went out; one whose frame before it is not out 409',
        early._status === 409 && early.error === 'seq_whole' && kept.state === 'error' && kept.tries === 3 && again._status === 200 && !!again.result && e7.tries === 1 && e7.state !== 'error',
        { early: [early._status, early.error], kept: [kept.state, kept.tries], again: [again._status, again.error], entry: [e7.state, e7.tries] });

      // the drawer's rules as the page has them (portal-continut.js), on what the page gets
      const pageSrc = fs.readFileSync(path.join(__dirname, '..', 'portal-continut.js'), 'utf8'), grabP = (re) => (re.exec(pageSrc) || [''])[0];
      const pageOf = (d) => { try { return new Function('S', 'const review = (it) => it.review || "pending";\n' + grabP(/ {2}const framesOf = [^\n]*\n/) + grabP(/ {2}const seqReady = \(it(, net)?\) => \{[\s\S]*?\n {2}\};\n/) + 'return { framesOf, seqReady };')({ d }); }
        catch (e) { return { framesOf: () => [], seqReady: () => false, err: e.message }; } };

      // a story frame after one he took off a network („Scoate de pe Facebook” on the middle one) goes out there right after
      // the frame before that one: the clock takes it, the drawer offers „Postează acum” and the server takes it (never 409)
      const T8 = Date.now() - 2 * 60e3;
      const ms = [0, 1, 2].map((i) => mk('00000000-0000-4000-8000-000000001a' + i + '0', { kind: 'story', seq: { id: 'qa-seqmid', i, n: 3 }, review: 'approved', topic: 'Story fără cadrul din mijloc (' + (i + 1) + '/3)',
        plan: [Object.assign({ net: 'fb', kind: 'story', at: new Date(T8 + i * 1000).toISOString(), state: 'planned' }, i ? { follow: true } : {})] }));
      wr(CK, rd(CK, []).concat(ms));
      wr(SK, fbAuto);
      const offMid = await api('admin', 'portal-content', { action: 'skip', id: ms[1].id, net: 'fb' });
      wr(CK, rd(CK, []).map((x) => (x.id === ms[0].id ? Object.assign(x, { plan: [Object.assign(x.plan[0], { state: 'posted', postedAt: new Date().toISOString() })] }) : x)));
      const nextMid = PL.due(rd(CK, []), fbAuto, Date.now()).filter((x) => x.it.seq && x.it.seq.id === 'qa-seqmid').map((x) => x.it.id);
      const gMid = await api('admin', 'portal-content', { action: 'get' }), it3 = (gMid.items || []).find((x) => x.id === ms[2].id);
      const btnMid = !!it3 && pageOf(gMid).seqReady(it3, 'fb') === true;
      const nowMid = await api('admin', 'portal-content', { action: 'post_now', id: ms[2].id, net: 'fb' });
      wr(SK, keepSet);
      check('CT', 'a story frame after one he took off a network goes out there after the frame before it: the clock, the drawer and „Postează acum”',
        offMid._status === 200 && nextMid.join() === ms[2].id && btnMid && nowMid._status === 200 && !!nowMid.result, { skip: offMid._status, due: nextMid, drawer: btnMid, now: [nowMid._status, nowMid.error] });

      // a story frame that goes out on a later try (90 minutes after its time) takes the frames after it along: none is
      // missed, the clock takes them right after it; a frame tried again in the middle keeps the last one waiting for it.
      // One that never followed a frame out long ago (the clock stopped) is still missed
      const fr9 = (sid, T, i, e) => ({ id: sid + i, kind: 'story', state: 'ready', review: 'approved', seq: { id: sid, i, n: 3 },
        plan: [Object.assign({ net: 'fb', kind: 'story', at: new Date(T + i * 1000).toISOString(), state: 'planned' }, i ? { follow: true } : {}, e)] });
      const N9 = Date.now(), T9 = N9 - 92 * 60e3;
      const r0 = [fr9('qa-r0-', T9, 0, { state: 'posted', postedAt: new Date(N9).toISOString(), tries: 2 }), fr9('qa-r0-', T9, 1, {}), fr9('qa-r0-', T9, 2, {})];
      PL.reflow(r0, fbAuto, N9 + 4 * 60e3);
      const d0 = PL.due(r0, fbAuto, N9 + 5 * 60e3).map((x) => x.it.id);
      const r1 = [fr9('qa-r1-', T9, 0, { state: 'posted', postedAt: new Date(T9).toISOString() }), fr9('qa-r1-', T9, 1, { tries: 2, error: 'Meta: eroare', retryAt: new Date(T9 + 92 * 60e3).toISOString() }), fr9('qa-r1-', T9, 2, {})];
      PL.reflow(r1, fbAuto, T9 + 77 * 60e3);
      const mid1 = r1[2].plan[0].state;
      Object.assign(r1[1].plan[0], { state: 'posted', postedAt: new Date(T9 + 93 * 60e3).toISOString() });
      PL.reflow(r1, fbAuto, T9 + 94 * 60e3);
      const d1 = PL.due(r1, fbAuto, T9 + 94 * 60e3).map((x) => x.it.id);
      const r2 = [fr9('qa-r2-', N9 - 3 * 3600e3, 0, { state: 'posted', postedAt: new Date(N9 - 3 * 3600e3).toISOString() }), fr9('qa-r2-', N9 - 3 * 3600e3, 1, {}), fr9('qa-r2-', N9 - 3 * 3600e3, 2, {})];
      PL.reflow(r2, fbAuto, N9);
      check('CT', 'a story frame that goes out on a later try takes the frames after it along (none missed); one never followed long after a frame went out is missed',
        r0.slice(1).every((x) => x.plan[0].state === 'planned') && d0.join() === 'qa-r0-1,qa-r0-2' && mid1 === 'planned' && d1.join() === 'qa-r1-2' && r2.slice(1).every((x) => x.plan[0].state === 'missed'),
        { thirdTry: [r0.map((x) => x.plan[0].state), d0], middle: [mid1, r1.map((x) => x.plan[0].state), d1], stopped: r2.map((x) => x.plan[0].state) });

      // a story tried and left while no clock looked at it (the live „Postează acum” before the story clock followed the
      // story mode) never goes out a day late: the clock leaves it and the 5-minute run marks it missed with its frames; a
      // story tried again within the hour still goes, and so does a reel tried again at any age
      const N10 = Date.now(), igAuto = { storyMode: 'auto', nets: { ig: true, fb: true }, modes: { ig: 'auto', fb: 'auto' } };
      const late = [0, 1, 2].map((i) => ({ id: 'qa-late' + i, kind: 'story', state: 'ready', review: 'approved', seq: { id: 'qa-late', i, n: 3 },
        plan: [Object.assign({ net: 'ig', kind: 'story', at: new Date(N10 - 13 * 3600e3 + i * 1000).toISOString(), state: 'planned' }, i ? { follow: true } : { tries: 1, error: 'Meta: eroare', retryAt: new Date(N10 - 12 * 3600e3).toISOString() })] }));
      const dLate = PL.due(late, igAuto, N10).map((x) => x.it.id);
      PL.reflow(late, igAuto, N10);
      const soon = [{ id: 'qa-soon', kind: 'story', state: 'ready', review: 'approved', plan: [{ net: 'ig', kind: 'story', at: new Date(N10 - 50 * 60e3).toISOString(), state: 'planned', tries: 1, retryAt: new Date(N10 - 5 * 60e3).toISOString() }] },
        { id: 'qa-reel-late', kind: 'reel', state: 'ready', review: 'approved', plan: [{ net: 'fb', kind: 'reel', at: new Date(N10 - 13 * 3600e3).toISOString(), state: 'planned', tries: 1, retryAt: new Date(N10 - 12 * 3600e3).toISOString() }] }];
      const dSoon = PL.due(soon, igAuto, N10).map((x) => x.it.id).sort();
      check('CT', 'a story never goes out more than 6 hours after its time (a retry left from before): missed with its frames; a story retried within the hour and a late reel retry still go',
        !dLate.length && late.every((x) => x.plan[0].state === 'missed') && dSoon.join() === 'qa-reel-late,qa-soon', { due: dLate, states: late.map((x) => x.plan[0].state), soon: dSoon });

      // „Am postat” on a story from the phone leaves the frame he took off that network („Scoate de pe Instagram”) off it,
      // and its card shows only the frames that go there
      const T11 = Date.now() - 60e3;
      const ph = [0, 1, 2].map((i) => mk('00000000-0000-4000-8000-000000001b' + i + '0', { kind: 'story', seq: { id: 'qa-seqphone', i, n: 3 }, review: 'approved', topic: 'Story de pe telefon (' + (i + 1) + '/3)',
        plan: [Object.assign({ net: 'ig', kind: 'story', at: new Date(T11 + i * 1000).toISOString(), state: i === 1 ? 'planned' : 'todo' }, i ? { follow: true } : {})] }));
      wr(CK, rd(CK, []).concat(ph));
      const offIg = await api('admin', 'portal-content', { action: 'skip', id: ph[1].id, net: 'ig' });
      const gPh = await api('admin', 'portal-content', { action: 'get' }), headPh = (gPh.items || []).find((x) => x.id === ph[0].id);
      const card = headPh ? pageOf(gPh).framesOf(headPh, 'ig').map((x) => x.id) : [];
      const amP = await api('admin', 'portal-content', { action: 'app_posted', id: ph[0].id, net: 'ig' });
      const LP = rd(CK, []), stP = (x) => LP.find((y) => y.id === x.id).plan[0].state;
      check('CT', '„Am postat” on a story from the phone leaves the frame he took off that network off it; its card shows only the frames that go there',
        offIg._status === 200 && amP._status === 200 && stP(ph[1]) === 'skipped' && stP(ph[0]) === 'posted' && stP(ph[2]) === 'posted' && card.join() === ph[0].id + ',' + ph[2].id,
        { skip: offIg._status, posted: amP._status, states: ph.map(stP), card });
    }

    // The daily reel (the owner, 2.12: „să avem tot timpul reeluri zilnice, FĂRĂ SCUZE … chiar dacă șterg jumătate”, „tot
    // timpul să fie o ordine extremă … ca să nu lăsăm platforme fără postări”): one continuous plan for the reels and
    // carousels (content-plan.js plan()), checked on a fixed Wednesday noon, as in his screenshot of 2.12
    {
      const PL = require('../api/_lib/content-plan'), NS = ['tt', 'yt', 'ig', 'fb'];
      const DST = { on: true, repost: true, nets: { tt: true, yt: true, ig: true, fb: true }, modes: { tt: 'app', yt: 'app', ig: 'app', fb: 'app' },
        times: { tt: ['20:30', '13:00'], yt: ['18:30', '12:30'], ig: ['20:00'], fb: ['20:00'] }, photoTime: { tt: '16:30', ig: '18:30', fb: '19:45' } };
      const W0 = Date.parse('2026-12-02T10:00:07Z'), D0 = '2026-12-02', H = 3600e3, DY = 864e5;
      let n0 = 0;
      const rl = (o) => { n0++; return Object.assign({ id: 'qa-day-' + String(n0).padStart(3, '0'), kind: 'reel', state: 'ready', review: 'approved', approvedAt: new Date(W0 - DY + n0 * 60e3).toISOString(),
        createdAt: new Date(W0 - 2 * DY + n0 * 60e3).toISOString(), week: '2026-11-30', topic: 'Reel de probă ' + n0, plan: [], stats: {} }, o); };
      const dOf = (e) => PL.roDay(Date.parse(e.at));
      const LIVE = ['planned', 'todo', 'posting', 'posted'];
      // network|day → the reels on it; a reel twice on a network or on two networks the same day
      const grid = (items) => { const m = {}; items.forEach((it) => (it.plan || []).forEach((e) => { if (!LIVE.includes(e.state) || it.review === 'pending') return; const k = e.net + '|' + dOf(e); (m[k] = m[k] || []).push(it.id); })); return m; };
      const neat = (items) => { const on = new Set(), day = new Set(); let bad = 0; items.forEach((it) => (it.plan || []).forEach((e) => { if (!LIVE.includes(e.state)) return; const a = it.id + '|' + e.net, b = it.id + '|' + dOf(e); if (on.has(a) || day.has(b)) bad++; on.add(a); day.add(b); })); return !bad; };
      const postDue = (items, t) => items.forEach((it) => (it.plan || []).forEach((e) => { if (e.state === 'planned' && it.review === 'approved' && Date.parse(e.at) <= t) Object.assign(e, { state: 'posted', postedAt: e.at }); }));
      const days = (from, k) => Array.from({ length: k }, (_, i) => PL.addDays(from, i));
      // a network's days with a post, in order, and the gaps between them
      const netDays = (g, n) => Object.keys(g).filter((k) => k.startsWith(n + '|')).map((k) => k.slice(3)).sort();
      const gaps = (l) => l.slice(1).map((d, i) => PL.dayDiff(l[i], d));

      // (a) 30 days, 10 approved reels, 4 networks. Kept at 10 (a reel out on every network gives its place to a new
      // approval): every network-day covered, never twice. Left to run out: every network every day while it has reels
      // (10 days), each reel once per network, never one reel on two networks the same day; posts going out as planned
      // move nothing
      let A = Array.from({ length: 10 }, () => rl());
      for (let h = 0; h < 30 * 24; h++) {
        const t = W0 + h * H;
        PL.plan(A, DST, t); postDue(A, t);
        A.filter((it) => !it.dropped && NS.every((n) => it.plan.some((e) => e.net === n && e.state === 'posted'))).forEach((it) => { it.dropped = true; A.push(rl({ approvedAt: new Date(t).toISOString() })); });
      }
      const gA = grid(A), holes = [], twice = [];
      days(D0, 30).forEach((d) => NS.forEach((n) => { const l = gA[n + '|' + d] || []; if (!l.length) holes.push(n + ' ' + d); if (l.length > 1) twice.push(n + ' ' + d); }));
      let B = Array.from({ length: 10 }, () => rl()), moves = 0;
      for (let h = 0; h < 30 * 24; h++) { const t = W0 + h * H; if (PL.plan(B, DST, t) && h) moves++; postDue(B, t); }
      const gB = grid(B), dB = days(D0, 30);
      const runOut = NS.every((n) => dB.every((d, i) => ((gB[n + '|' + d] || []).length === (i < 10 ? 1 : 0)))) && NS.every((n) => new Set(B.map((it) => it.plan.filter((e) => e.net === n && e.state === 'posted').length)).size === 1);
      check('CT', 'the daily reel, 30 days, 10 approved reels on 4 networks: every network-day covered while the stock allows, a reel once per network, never on two networks the same day; posts as planned move nothing',
        !holes.length && !twice.length && neat(A) && runOut && neat(B) && moves === 0, { holes: holes.slice(0, 6), twice: twice.slice(0, 6), runOut, moves });

      // (a2) his screenshot (3 approved reels after a cleanup): the 7 days evenly filled, every network every second or third
      // day, never two on a network the same day; one more approval puts the whole future in the even structure at once
      const S3 = [rl(), rl(), rl()];
      PL.plan(S3, DST, W0);
      const g3 = grid(S3), week = days(D0, 7);
      const even = (g, minGap, maxGap) => NS.every((n) => { const l = netDays(g, n); return l.length && Object.keys(g).filter((k) => k.startsWith(n + '|')).every((k) => g[k].length === 1) && gaps(l).every((x) => x >= minGap && x <= maxGap); });
      const perDay = (g) => week.map((d) => NS.filter((n) => (g[n + '|' + d] || []).length).length);
      const daily3 = perDay(g3);
      const S4 = S3.concat(rl({ review: 'pending', approvedAt: '' }));
      PL.plan(S4, DST, W0 + 60e3);
      Object.assign(S4[3], { review: 'approved', approvedAt: new Date(W0 + 120e3).toISOString() });
      const moved4 = PL.plan(S4, DST, W0 + 180e3), g4 = grid(S4), daily4 = perDay(g4);
      check('CT', 'his screenshot, 3 approved reels: the 7 days evenly filled (each network every 2-3 days, none twice a day); a 4th approval re-plans the future at once: no day under 2 networks, each every 1-2 days',
        even(g3, 2, 3) && daily3.every((x) => x >= 1 && x <= 2) && neat(S3) && moved4 > 0 && even(g4, 1, 2) && daily4.every((x) => x >= 2) && neat(S4) && S4[3].plan.filter((e) => e.state === 'planned').length === 4,
        { three: daily3, four: daily4, tt3: netDays(g3, 'tt'), tt4: netDays(g4, 'tt') });

      // R11 with 5 and 6 approved reels: the networks skip different days (every day at least floor(4N/7) networks: 5
      // reels 2, 6 reels 3), each network's gaps at most ceil(7/N) days; and right after the networks all posted yesterday,
      // a short stock approved now leaves no day of the week with nothing anywhere
      const spreadOf = (N) => { const L = Array.from({ length: N }, () => rl()); PL.plan(L, DST, W0); const g = grid(L); return { per: perDay(g), ok: even(g, 1, Math.ceil(7 / N)) && perDay(g).every((x) => x >= Math.floor((4 * N) / 7)) && neat(L) }; };
      const s5 = spreadOf(5), s6 = spreadOf(6);
      const fresh = [2, 3].map((N) => {
        // four reels out on every network, each network's last one yesterday
        const out = (n, k) => new Date(PL.atRo(PL.addDays(D0, -1 - ((k + NS.indexOf(n)) % 4)), DST.times[n][0])).toISOString();
        const L = [0, 1, 2, 3].map((k) => rl({ approvedAt: new Date(W0 - 9 * DY).toISOString(), plan: NS.map((n) => ({ net: n, kind: 'reel', slot: 0, at: out(n, k), state: 'posted', postedAt: out(n, k) })) }));
        const add = Array.from({ length: N }, () => rl({ approvedAt: new Date(W0).toISOString() }));
        const all = L.concat(add);
        PL.plan(all, DST, W0);
        const g = grid(add), per = perDay(g);
        const longest = Math.max(...NS.map((n) => { const l = [PL.addDays(D0, -1)].concat(netDays(g, n)); return Math.max(...gaps(l)); }));
        return { per, ok: per.every((x) => x >= 1) && longest <= Math.ceil(7 / N) && neat(all) };
      });
      check('CT', 'a short stock (5, 6 reels): every day at least floor(4N/7) networks, each network every ceil(7/N) days at most; approved right after all posted: no day with nothing anywhere',
        s5.ok && s6.ok && fresh.every((x) => x.ok), { five: s5.per, six: s6.per, after: fresh.map((x) => x.per) });

      // two a day (TikTok 14 a week, YouTube 10), 40 approved: its 13:00 post fixed (due within 2 hours) never drops its
      // 20:30 one, both go out, and a week of hourly runs with nothing changing moves nothing
      const T40 = Array.from({ length: 40 }, () => rl()), S0 = Date.parse('2026-12-02T04:00:07Z');
      PL.plan(T40, DST, S0);
      const thu = '2026-12-03', ttThu = () => T40.filter((it) => it.plan.some((e) => e.net === 'tt' && dOf(e) === thu && ['planned', 'posted'].includes(e.state))).length;
      const ttBefore = ttThu();
      let moved40 = 0;
      for (let h = 1; h < 7 * 24; h++) { const t = S0 + h * H; if (PL.plan(T40, DST, t)) moved40++; postDue(T40, t); }
      const both = (n) => days('2026-12-03', 5).every((d) => T40.filter((it) => it.plan.some((e) => e.net === n && e.state === 'posted' && dOf(e) === d)).length === 2);
      check('CT', 'two a day by the quota (40 approved): TikTok keeps its 13:00 and 20:30 posts every day (the first fixed never drops the second), a week with nothing changing moves nothing',
        ttBefore === 2 && ttThu() === 2 && both('tt') && moved40 === 0 && neat(T40), { ttBefore, ttAfter: ttThu(), moved40 });

      // the plan stays fast with a big stock (it runs inside every click and every clock): 200 approved, one more approval
      const Big = Array.from({ length: 200 }, () => rl());
      PL.plan(Big, DST, W0);
      Big.push(rl({ approvedAt: new Date(W0 + 60e3).toISOString() }));
      const tb = Date.now();
      PL.plan(Big, DST, W0 + 120e3);
      const ms = Date.now() - tb;
      check('CT', 'the plan with 200 approved reels and one more approval runs in well under a second (not quadratic)', ms < 1500 && neat(Big), { ms });

      // determinism: the same items, settings and time give the same plan; nothing moves when nothing changed
      const twin = () => JSON.parse(JSON.stringify(S4)).map((it) => Object.assign(it, { plan: [] }));
      const t1 = twin(), t2 = twin();
      PL.plan(t1, DST, W0 + 180e3); PL.plan(t2, DST, W0 + 180e3);
      const same = JSON.stringify(t1) === JSON.stringify(t2) && t1.every((it) => it.plan.length === 4);
      check('CT', 'the plan is deterministic: the same items, settings and time give the same plan, a second run and one 5 minutes later move nothing',
        same && PL.plan(S4, DST, W0 + 180e3) === 0 && PL.plan(S4, DST, W0 + 480e3) === 0, { same });

      // (b) half of the reels deleted on day 3: the days they leave are filled at once from the rest
      const Bh = Array.from({ length: 10 }, () => rl());
      for (let h = 0; h < 3 * 24; h++) { const t = W0 + h * H; PL.plan(Bh, DST, t); postDue(Bh, t); }
      const T3 = W0 + 3 * DY, D3 = PL.roDay(T3);
      Bh.filter((x, i) => i % 2).forEach((it) => { it.dropped = true; it.plan.forEach((e) => { if (e.state !== 'posted') e.state = 'skipped'; }); });
      PL.plan(Bh, DST, T3);
      const gBh = grid(Bh), kept5 = Bh.filter((it) => !it.dropped);
      const allNets = kept5.every((it) => NS.every((n) => it.plan.some((e) => e.net === n && LIVE.includes(e.state))));
      const future = kept5.every((it) => it.plan.every((e) => e.state !== 'planned' || Date.parse(e.at) >= T3 + 30 * 60e3));
      const filled = days(D3, 7).map((d) => NS.filter((n) => (gBh[n + '|' + d] || []).length).length);
      const gone = Bh.filter((it) => it.dropped).every((it) => it.plan.every((e) => e.state === 'posted' || e.state === 'skipped'));
      check('CT', 'half of the reels deleted on day 3: they never post, the rest take their days at once (every day of the next week has posts, each reel on every network it still needs)',
        gone && allNets && future && filled.every((x) => x >= 1) && neat(Bh) && Object.keys(gBh).every((k) => gBh[k].length === 1), { filled, allNets, future });

      // (c) the reel of his screenshot: approved, of a past week, its only slot in the past (Facebook, Sunday 20:00): the
      // earliest free days ahead on all four networks, one a day
      const nuki = rl({ week: '2026-11-23', topic: 'Conversația cu Nuki', plan: [{ net: 'fb', kind: 'reel', slot: 0, at: '2026-11-29T18:00:00.000Z', state: 'planned' }] });
      const C1 = [nuki];
      PL.plan(C1, DST, W0);
      const cDays = nuki.plan.map((e) => dOf(e)).sort();
      const C2 = [rl(), rl(), rl(), rl(), rl(), rl(), rl(), Object.assign(JSON.parse(JSON.stringify(nuki)), { id: 'qa-day-nuki', plan: [{ net: 'fb', kind: 'reel', slot: 0, at: '2026-11-29T18:00:00.000Z', state: 'planned' }] })];
      PL.plan(C2, DST, W0);
      const nk2 = C2[7].plan;
      check('CT', 'an approved reel of a past week with its only slot past: the earliest free days ahead on all its networks (no „fără loc”), alone or with a week of others',
        nuki.plan.length === 4 && NS.every((n) => nuki.plan.some((e) => e.net === n && e.state === 'planned' && Date.parse(e.at) >= W0 + 30 * 60e3)) && cDays.join() === days(D0, 4).join() &&
        nk2.length === 4 && nk2.every((e) => e.state === 'planned' && Date.parse(e.at) > W0) && new Set(nk2.map(dOf)).size === 4 && neat(C2), { alone: nuki.plan.map((e) => e.net + ' ' + dOf(e)), withOthers: nk2.map((e) => e.net + ' ' + dOf(e)) });

      // (d) pending reels: tentative days after the approved ones, never posted; an approval takes the first days, the
      // pending ones go after it on every network
      const P1 = rl({ review: 'pending', approvedAt: '' }), P2 = rl({ review: 'pending', approvedAt: '' });
      const Dd = [P1, P2];
      PL.plan(Dd, DST, W0);
      const first = (it, n) => dOf(it.plan.find((e) => e.net === n));
      const tentative = [P1, P2].every((it) => NS.every((n) => it.plan.some((e) => e.net === n && e.state === 'planned')));
      const dueNow = Dd.concat([rl({ review: 'pending', approvedAt: '', plan: [{ net: 'ig', kind: 'reel', slot: 0, at: new Date(W0 - 60e3).toISOString(), state: 'planned' }, { net: 'tt', kind: 'reel', slot: 0, at: new Date(W0 - 60e3).toISOString(), state: 'planned' }] })]);
      const neverDue = !PL.appDue(dueNow, DST, W0).length && !PL.due(dueNow, Object.assign({}, DST, { modes: { tt: 'auto', yt: 'auto', ig: 'auto', fb: 'auto' } }), W0).length;
      const Ap = rl();
      Dd.push(Ap);
      PL.plan(Dd, DST, W0 + 60e3);
      const after = NS.every((n) => first(Ap, n) < first(P1, n) && first(Ap, n) < first(P2, n));
      check('CT', 'pending reels: tentative days after the approved ones, never due; an approval takes the first days and they go after it on every network',
        tentative && neverDue && after && first(Ap, 'tt') === D0, { tentative, neverDue, approved: NS.map((n) => first(Ap, n)), pending: NS.map((n) => first(P1, n)) });

      // (e) what went out, is De postat or was tried never moves: an approval, a deletion, new times, the clock
      const X = rl({ plan: [{ net: 'fb', kind: 'reel', slot: 0, at: new Date(W0 - 2 * DY).toISOString(), state: 'error', tries: 3, error: 'Meta: eroare' },
        { net: 'tt', kind: 'reel', slot: 0, at: new Date(W0 - DY).toISOString(), state: 'posted', postedAt: new Date(W0 - DY).toISOString() },
        { net: 'yt', kind: 'reel', slot: 0, at: new Date(W0 - 10 * 60e3).toISOString(), state: 'todo', todoAt: new Date(W0 - 30 * 60e3).toISOString() },
        { net: 'ig', kind: 'reel', slot: 0, at: new Date(W0 + 5 * H).toISOString(), state: 'planned', tries: 1, error: 'Meta: eroare', retryAt: new Date(W0 + 20 * 60e3).toISOString() }] });
      const E = [X, rl(), rl(), rl({ review: 'pending', approvedAt: '' })], xs = JSON.stringify(X.plan);
      const steps = [() => PL.plan(E, DST, W0), () => { Object.assign(E[3], { review: 'approved', approvedAt: new Date(W0 + 60e3).toISOString() }); PL.plan(E, DST, W0 + 90e3); },
        () => { E[1].dropped = true; E[1].plan.forEach((e) => { if (e.state !== 'posted') e.state = 'skipped'; }); PL.plan(E, DST, W0 + 120e3); },
        () => PL.plan(E, Object.assign({}, DST, { times: { tt: ['21:00'], yt: ['19:00'], ig: ['20:30'], fb: ['19:30'] } }), W0 + 150e3), () => PL.plan(E, DST, W0 + 3 * H)];
      const still = steps.map((f) => { f(); return JSON.stringify(X.plan) === xs; });
      check('CT', 'posted, De postat, tried and failed entries never move (an approval, a deletion, new times, the clock)', still.every(Boolean), still);

      // (g) the repost, the last resort: a network with no approved reel left gets its best reel posted there 45+ days
      // ago in its next slot within 24 hours (its old post kept, with its numbers); off in Setări: none; an approved reel
      // takes the place at once and the old post comes back; a reel out only 30 days ago is never reposted
      // out on the four networks d, d+1, d+2, d+3 days ago (one network a day)
      const old = (d, stats) => rl({ stats, plan: NS.map((n, i) => ({ net: n, kind: 'reel', slot: 0, at: new Date(W0 - (d + 3 - i) * DY).toISOString(), state: 'posted', postedAt: new Date(W0 - (d + 3 - i) * DY).toISOString() })) });
      const G = [old(50, { tt: { views: 300 } }), old(50, { tt: { views: 9000, saves: 40 } }), old(30, { tt: { views: 99000 } })];
      const gOff = JSON.parse(JSON.stringify(G));
      PL.plan(G, DST, W0);
      PL.plan(gOff, Object.assign({}, DST, { repost: false }), W0);
      const rp = G.map((it) => it.plan.filter((e) => e.repost));
      const best = rp[1].some((e) => e.net === 'tt' && dOf(e) === D0 && e.state === 'planned') && (G[1].reposts || []).some((r) => r.net === 'tt' && r.stats && r.stats.views === 9000) && !(G[1].stats || {}).tt;
      const young = !rp[2].length, two = neat(G);
      const offOk = !gOff.some((it) => it.plan.some((e) => e.repost));
      G.push(rl());
      PL.plan(G, DST, W0 + 60e3);
      const back = !G.some((it) => it.plan.some((e) => e.repost) || (it.reposts || []).length) && G[1].stats.tt && G[1].stats.tt.views === 9000 && G[1].plan.filter((e) => e.net === 'tt' && e.state === 'posted').length === 1;
      check('CT', 'repost, the last resort: a network with no approved reel left gets its best reel posted there 45+ days ago (old post kept with its numbers); off in Setări none; an approved reel takes the place at once',
        best && young && two && offOk && back && rp[0].length + rp[1].length >= 2, { best, young, two, offOk, back, reposts: rp.map((l) => l.map((e) => e.net)) });

      // R9: production-like data (weeks of items) re-planned by the new rules on the first run: posted, De postat and tried
      // untouched, a past slot freed and filled again ahead, nothing placed in the past or within 30 minutes, nothing
      // new due; a second run changes nothing
      const M = [old(9, {}), rl({ week: '2026-11-23', plan: [{ net: 'tt', kind: 'reel', slot: 0, at: new Date(W0 - 2 * DY).toISOString(), state: 'posted', postedAt: new Date(W0 - 2 * DY).toISOString() },
          { net: 'yt', kind: 'reel', slot: 0, at: new Date(W0 - 3 * DY).toISOString(), state: 'planned' }, { net: 'ig', kind: 'reel', slot: 0, at: new Date(W0 - DY).toISOString(), state: 'missed', missedAt: new Date(W0 - DY).toISOString() }] }),
        rl({ plan: [{ net: 'ig', kind: 'reel', slot: 0, at: new Date(W0 - 5 * 60e3).toISOString(), state: 'todo', todoAt: new Date(W0 - 20 * 60e3).toISOString() }, { net: 'tt', kind: 'reel', slot: 1, at: '2026-12-04T11:00:00.000Z', state: 'planned' }, { net: 'yt', kind: 'reel', slot: 0, at: '2026-12-04T16:30:00.000Z', state: 'planned' }] }),
        rl({ plan: [{ net: 'tt', kind: 'reel', slot: 0, at: '2026-12-04T18:30:00.000Z', state: 'planned' }] }), rl({ review: 'redo', plan: [{ net: 'fb', kind: 'reel', slot: 0, at: '2026-12-05T18:00:00.000Z', state: 'planned' }] }),
        rl({ review: 'pending', approvedAt: '', week: '2026-12-07', plan: [{ net: 'fb', kind: 'reel', slot: 0, at: '2026-11-29T18:00:00.000Z', state: 'planned' }] })];
      const keepM = M.map((it) => JSON.stringify(it.plan.filter((e) => ['posted', 'todo', 'posting', 'error'].includes(e.state) || e.tries > 0)));
      const dueM = PL.appDue(M, DST, W0).map((x) => x.it.id + x.e.net).join();
      PL.plan(M, DST, W0);
      const untouched = M.every((it, i) => JSON.stringify(it.plan.filter((e) => ['posted', 'todo', 'posting', 'error'].includes(e.state) || e.tries > 0)) === keepM[i]);
      const ahead = M.every((it) => it.plan.every((e) => e.state !== 'planned' || Date.parse(e.at) >= W0 + 30 * 60e3));
      const refilled = ['yt', 'ig'].every((n) => M[1].plan.some((e) => e.net === n && e.state === 'planned')) && !M[4].plan.some((e) => e.state === 'planned');
      const noNewDue = PL.appDue(M, DST, W0).map((x) => x.it.id + x.e.net).join() === dueM;
      check('CT', 'the first run on production-like data: posted, De postat and tried untouched, past slots freed and filled ahead, nothing in the past or within 30 minutes, nothing new due, a second run changes nothing',
        untouched && ahead && refilled && noNewDue && neat(M) && PL.plan(M, DST, W0 + 60e3) === 0, { untouched, ahead, refilled, noNewDue });
    }

    // (f) the stock warning, on the server (content.js stockWatch, the 5-minute clock): under 4 days of approved reels on a
    // network, one „Cere content” request for the producer per gap (marked daily), and, when what waits for his yes would
    // cover it, at most one push a day, never at night; a daily request still open counts for a new gap; one done while the
    // stock is still low: asked again, once a day at most; the day the push names and the request's last day are the
    // calendar's (the plan), not one reel a day
    {
      const C2 = require('../api/_lib/content'), PL = require('../api/_lib/content-plan'), SKf = 'data/content/settings.json', STK = 'data/content/stock.json', NK = 'data/notifications.json';
      const keepS = rd(SKf, {}), keepStock = rd(STK, null), night0 = process.env.C360_NIGHT;
      const T0 = Date.now();
      const mkR = (id, review) => ({ id: '00000000-0000-4000-8000-0000000d' + id, kind: 'reel', state: 'ready', review, approvedAt: review === 'approved' ? new Date(T0 - 864e5).toISOString() : undefined, topic: 'Reel zilnic ' + id,
        week: day(0), createdAt: new Date(T0 - 2 * 864e5).toISOString(), plan: [], stats: {}, files: [] });
      // (his production on: paused, the warning asks nothing; below, after the daily reel)
      const set0 = Object.assign({}, keepS, { on: true, produce: true, nets: { tt: true, yt: true, ig: true, fb: true } });
      wr(SKf, set0);
      const its0 = [mkR('a001', 'approved'), mkR('a002', 'approved'), mkR('p001', 'pending'), mkR('p002', 'pending'), mkR('p003', 'pending')];
      PL.plan(its0, set0, T0);
      wr(CK, its0);
      wr(STK, null);
      // from the plan: the first day a reel network has no approved reel (from today while its first time is ahead), and the
      // last day an approved reel is planned on the network with the fewest
      const st0 = PL.settingsOf(set0), t0 = PL.roDay(T0), nets0 = Object.keys(PL.coverage(its0, set0, T0).nets);
      const onDay = (n, d) => its0.some((it) => it.review === 'approved' && it.plan.some((e) => e.net === n && ['planned', 'todo', 'posting', 'posted'].includes(e.state) && !e.repost && PL.roDay(Date.parse(e.at)) === d));
      const gap0 = nets0.map((n) => { let d = PL.atRo(t0, st0.times[n][0]) >= T0 ? t0 : PL.addDays(t0, 1); while (onDay(n, d)) d = PL.addDays(d, 1); return d; }).sort()[0];
      const until0 = nets0.map((n) => its0.filter((it) => it.review === 'approved').flatMap((it) => it.plan.filter((e) => e.net === n && e.state === 'planned').map((e) => PL.roDay(Date.parse(e.at)))).sort().pop() || '').sort()[0];
      const pushes = () => rd(NK, []).filter((n) => /^ct-daily-/.test(n.tag || '')).length;
      const dailyReqs = () => rd(RQ, []).filter((r) => r.daily);
      const p0 = pushes(), r0 = dailyReqs().length;
      process.env.C360_NIGHT = 'off';
      const w1 = await C2.stockWatch(T0), w2 = await C2.stockWatch(T0 + 5 * 60e3);
      const after2 = { req: dailyReqs().length - r0, push: pushes() - p0 };
      const told = rd(NK, []).filter((n) => /^ct-daily-/.test(n.tag || '')).map((n) => n.text || '').pop() || '';
      process.env.C360_NIGHT = 'on';
      const w3 = await C2.stockWatch(T0 + 864e5);
      const night = pushes() - p0;
      process.env.C360_NIGHT = 'off';
      await C2.stockWatch(T0 + 864e5 + 600e3);
      const nextDay = pushes() - p0;
      const req1 = dailyReqs()[0] || {};
      // the gap closes (a week of reels approved), opens again while that request is still open: no second request;
      // once the producer closes it, the next gap asks again
      wr(CK, rd(CK, []).map((it) => Object.assign(it, { review: 'approved', approvedAt: new Date(T0).toISOString() })).concat(['b1', 'b2', 'b3', 'b4'].map((x) => mkR('a0' + x.slice(1) + '0', 'approved'))));
      const closed = await C2.stockWatch(T0 + 2 * 864e5), shut = rd(STK, {}).open === false;
      wr(CK, [mkR('a001', 'approved')]);
      await C2.stockWatch(T0 + 2 * 864e5 + 60e3);
      const reopened = dailyReqs().length - r0;
      const prodKey = process.env.CREATIVE_SSO_SECRET;
      await fetch('http://127.0.0.1:' + PORT + '/api/content-intake', { method: 'POST', headers: { authorization: 'Bearer ' + prodKey, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'request', id: req1.id, state: 'gata', note: 'Făcute' }) });
      wr(CK, rd(CK, []).concat(['c1', 'c2', 'c3', 'c4', 'c5', 'c6', 'c7'].map((x, i) => mkR('a0c' + i, 'approved'))));
      await C2.stockWatch(T0 + 3 * 864e5);
      wr(CK, [mkR('a001', 'approved')]);
      await C2.stockWatch(T0 + 3 * 864e5 + 60e3);
      const again = dailyReqs().length - r0;
      // the gap stays open and that request is done (closed short; his deleting its reels does the same): not again that
      // day, once the next day, then not while that one is open
      const req2 = dailyReqs()[0] || {};
      await fetch('http://127.0.0.1:' + PORT + '/api/content-intake', { method: 'POST', headers: { authorization: 'Bearer ' + prodKey, 'content-type': 'application/json' }, body: JSON.stringify({ action: 'request', id: req2.id, state: 'gata', note: 'Doar unul' }) });
      await C2.stockWatch(T0 + 3 * 864e5 + 120e3);
      const sameDay = dailyReqs().length - r0;
      await C2.stockWatch(T0 + 4 * 864e5);
      await C2.stockWatch(T0 + 4 * 864e5 + 300e3);
      const nextDayAsk = dailyReqs().length - r0;
      if (night0 === undefined) delete process.env.C360_NIGHT; else process.env.C360_NIGHT = night0;
      wr(SKf, keepS); wr(STK, keepStock);
      check('CT', 'the stock warning: under 4 days a request for the producer (daily, the missing count) once per gap, again (once a day) when it is done and the stock still low; one push a day only when reels wait for his yes, none at night; the days it names are the calendar\'s',
        after2.req === 1 && after2.push === 1 && req1.count === 9 && req1.kind === 'reel' && /^Pentru reel-ul zilnic/.test(req1.about || '') && !/[\u2014\u2013]/.test(req1.about || '') &&
        night === 1 && nextDay === 2 && shut && !closed.low.length && reopened === 1 && again === 2 && sameDay === 2 && nextDayAsk === 3 && !!w1.asked && !w2.asked && !w3.pushed &&
        /^3 reel-uri așteaptă aprobarea ta\. Fără ele, de (azi|mâine|[a-zăîșțâ]+ \d{1,2}\.\d{2}) nu mai avem reel zilnic\.$/.test(told) &&
        told.includes(', de ' + C2.dayWord(gap0, T0) + ' nu mai') && !!until0 && (req1.about || '').includes('ajung până ' + C2.dayWord(until0, T0) + ' ('),
        { after2, count: req1.count, about: req1.about, told, gap0, until0, night, nextDay, shut, reopened, again, sameDay, nextDayAsk });
    }

    // „Sari peste” on a reel's De postat card (content-app.js skipSlot): the reel goes to another day, its skip kept, and
    // nothing else comes due on that network that day (the day he skipped stays empty there)
    {
      const A = require('../api/_lib/content-app'), PL = require('../api/_lib/content-plan'), SKf = 'data/content/settings.json';
      const keepS = rd(SKf, {}), keepI = rd(CK, []);
      const T = Date.parse('2026-12-02T16:45:07Z'), D = '2026-12-02';
      const mk = (i, plan) => ({ id: '00000000-0000-4000-8000-0000000e00' + i, kind: 'reel', state: 'ready', review: 'approved', approvedAt: new Date(T - 864e5 + i * 60e3).toISOString(), topic: 'Sari peste ' + i,
        week: '2026-11-30', createdAt: new Date(T - 2 * 864e5).toISOString(), plan: plan || [], stats: {}, files: [] });
      wr(SKf, Object.assign({}, keepS, { on: true, nets: { tt: true, yt: true, ig: true, fb: true }, modes: { tt: 'app', yt: 'app', ig: 'app', fb: 'app' }, times: { tt: ['20:30'], yt: ['18:30'], ig: ['20:00'], fb: ['20:00'] } }));
      const X = mk(10, [{ net: 'ig', kind: 'reel', slot: 0, at: '2026-12-02T18:00:00.000Z', state: 'todo', todoAt: new Date(T).toISOString() }]);
      wr(CK, [X].concat([11, 12, 13, 14, 15, 16, 17].map((i) => mk(i))));
      let r = null;
      try { r = await A.skipSlot(X.id, 'ig', 'Nu azi', 'qa', T); } catch (e) { r = { error: e.message }; }
      const after = rd(CK, []), x = after.find((it) => it.id === X.id) || {}, xe = (x.plan || []).filter((e) => e.net === 'ig');
      const igToday = after.filter((it) => (it.plan || []).some((e) => e.net === 'ig' && ['planned', 'todo'].includes(e.state) && PL.roDay(Date.parse(e.at)) === D)).length;
      const others = after.filter((it) => it.id !== X.id && (it.plan || []).some((e) => e.net === 'ig' && e.state === 'planned')).length;
      wr(CK, keepI); wr(SKf, keepS);
      check('CT', '„Sari peste” on a reel: it goes to another day (its skip kept), nothing else comes due on that network that day, the others keep their days ahead',
        !!(r && r.moved) && xe.length === 1 && xe[0].state === 'planned' && PL.roDay(Date.parse(xe[0].at)) > D && (xe[0].skips || []).length === 1 && igToday === 0 && others === 7,
        { r, ig: xe.map((e) => e.state + ' ' + e.at), igToday, others });
    }

    // R7: „Sari peste” on a „Repostare” card: the old post comes back with his skip on it (the day, the reason), that day
    // stays empty on the network, and that reel is never offered there again
    {
      const A = require('../api/_lib/content-app'), PL = require('../api/_lib/content-plan'), SKf = 'data/content/settings.json';
      const keepS = rd(SKf, {}), keepI = rd(CK, []);
      const T = Date.parse('2026-12-02T16:45:07Z'), D = '2026-12-02', NS = ['tt', 'yt', 'ig', 'fb'];
      // only Facebook posts (the others in Automat, not switched on): its reposts alone
      const set = Object.assign({}, keepS, { on: true, repost: true, nets: { tt: false, yt: false, ig: false, fb: true }, modes: { tt: 'auto', yt: 'auto', ig: 'auto', fb: 'app' }, times: { tt: ['20:30'], yt: ['20:15'], ig: ['20:00'], fb: ['20:00'] } });
      // three old reels, out on every network 60 days ago and more (the best first)
      const its = [0, 1, 2].map((k) => {
        const at = (j) => new Date(T - (70 + 5 * k + j) * 864e5).toISOString();
        return { id: '00000000-0000-4000-8000-0000000f000' + k, kind: 'reel', state: 'ready', review: 'approved', approvedAt: at(9), createdAt: at(10), week: '2026-09-21', topic: 'Vechi ' + k, files: [],
          stats: Object.fromEntries(NS.map((n) => [n, { views: 1000 * (3 - k) }])), plan: NS.map((n, j) => ({ net: n, kind: 'reel', slot: 0, at: at(j), state: 'posted', postedAt: at(j) })) };
      });
      PL.plan(its, set, T);
      const rp = its.find((it) => it.plan.some((e) => e.net === 'fb' && e.repost));
      if (rp) Object.assign(rp.plan.find((e) => e.net === 'fb' && e.repost), { state: 'todo', todoAt: new Date(T).toISOString() });
      wr(SKf, set); wr(CK, its);
      let r = null;
      try { r = rp ? await A.skipSlot(rp.id, 'fb', 'Nu vreau asta', 'qa', T) : null; } catch (e) { r = { error: e.message }; }
      let L = rd(CK, []);
      const x = L.find((it) => rp && it.id === rp.id) || { plan: [] };
      const old = x.plan.find((e) => e.net === 'fb' && e.state === 'posted') || {};
      const fbToday = L.filter((it) => it.plan.some((e) => e.net === 'fb' && ['planned', 'todo'].includes(e.state) && PL.roDay(Date.parse(e.at)) === D)).length;
      // a week of clocks: every repost goes out as planned; that reel never comes back on Facebook
      for (let h = 1; h <= 7 * 24; h++) { const t = T + h * 3600e3; PL.plan(L, set, t); L.forEach((it) => it.plan.forEach((e) => { if (e.state === 'planned' && Date.parse(e.at) <= t) Object.assign(e, { state: 'posted', postedAt: e.at }); })); }
      const again = L.some((it) => rp && it.id === rp.id && it.plan.some((e) => e.net === 'fb' && e.repost));
      const others = L.filter((it) => it.plan.some((e) => e.net === 'fb' && e.repost)).length;
      wr(CK, keepI); wr(SKf, keepS);
      check('CT', '„Sari peste” on a „Repostare” card: the old post keeps his skip (day, reason) and is never offered there again; that day stays empty on that network',
        !!rp && !!(r && r.skipped) && old.noRepost === true && (old.skips || []).length === 1 && old.skips[0].reason === 'Nu vreau asta' && !x.plan.some((e) => e.net === 'fb' && e.repost) && fbToday === 0 && !again && others >= 1,
        { r, old: { noRepost: old.noRepost, skips: old.skips }, fbToday, again, others });
    }

    // R8: the card's „Când și unde se postează” never says „fără loc”: the real days, „Postat”, or a short reason
    {
      const pageSrc = fs.readFileSync(path.join(__dirname, '..', 'portal-continut.js'), 'utf8');
      check('CT', 'the card and the tiles: the real days or a short reason (oprit, scos, la refăcut), never „fără loc” or the old week („Săpt.”)',
        !/fără loc/.test(pageSrc.replace(/\/\/[^\n]*/g, '')) && !/'Săpt\. '/.test(pageSrc) && /'oprit'/.test(pageSrc) && /'scos'/.test(pageSrc) && /'la refăcut'/.test(pageSrc) && /Repostare/.test(pageSrc));
    }

    // The maximum per network (the owner, 2.12: „eu zic să postăm maximum … așa avem cele mai mari șanse să prindă un
    // video”) and his production paused („încă nu face reel-urile, doar infrastructura”), set once in the saved settings
    // (content.js ONCE 'max-2026-12-02', from the live settings of 2.12): TikTok and YouTube 21 a week at 3 times,
    // Instagram and Facebook 14 at 2; the rest as it was; what he changes after it in Setări wins, it is never made again;
    // a network's times under 3 hours apart are refused; a fresh install has the same
    {
      const C2 = require('../api/_lib/content'), PL = require('../api/_lib/content-plan'), SKf = 'data/content/settings.json';
      const keepS = rd(SKf, {}), keepI = rd(CK, []);
      const live = { on: true, nets: { tt: false, yt: false, ig: true, fb: true }, modes: { tt: 'app', yt: 'app', ig: 'app', fb: 'app' }, startWeek: '2026-11-16', repost: true, competitors: ['Concurent Proba'],
        quotas: { warm: { tt: { reel: 7, slideshow: 1 }, yt: { reel: 7 }, ig: { reel: 5, carousel: 1, story: 21 }, fb: { reel: 5, carousel: 1, story: 21 } }, full: { tt: { reel: 14, slideshow: 1 }, yt: { reel: 10 }, ig: { reel: 14, carousel: 1, story: 21 }, fb: { reel: 14, carousel: 1, story: 21 } } },
        times: { tt: ['20:30', '13:00'], yt: ['18:30', '12:30'], ig: ['20:00', '18:00'], fb: ['20:00', '17:00'] }, photoTime: { tt: '16:30', ig: '18:30', fb: '18:00' }, storyTimes: { ig: ['10:00', '15:00', '21:00'], fb: ['10:00', '15:00', '21:00'] } };
      wr(SKf, live);
      const s1 = await C2.settings(), raw1 = rd(SKf, {});
      const once = PL.NETS.map((n) => s1.quotas.full[n].reel).join() === '21,21,14,14' && s1.times.tt.join() === '20:30,13:00,08:30' && s1.times.yt.join() === '18:30,12:30,08:00' &&
        s1.times.ig.join() === '20:00,13:00' && s1.times.fb.join() === '20:00,13:30' && s1.produce === false && raw1.produce === false && !!(raw1.applied || {})['max-2026-12-02'] &&
        s1.startWeek === '2026-11-16' && s1.photoTime.ig === '18:30' && s1.photoTime.fb === '18:00' && s1.competitors.join() === 'Concurent Proba' && s1.nets.tt === false && s1.repost === true &&
        s1.quotas.warm.tt.reel === 7 && s1.quotas.full.ig.carousel === 1 && s1.quotas.full.ig.story === 21 && s1.storyTimes.ig.join() === '10:00,15:00,21:00';
      // Setări after it: TikTok back to 14, Instagram's second time 12:30, production on; read again twice: his values
      const sv = await api('admin', 'portal-content', { action: 'settings', quotas: { full: { tt: { reel: 14, slideshow: 1 } } }, times: { ig: ['20:00', '12:30'] }, produce: true });
      const s2 = await C2.settings(), s3 = await C2.settings(), raw3 = rd(SKf, {});
      const his = sv._status === 200 && s2.quotas.full.tt.reel === 14 && s2.times.ig.join() === '20:00,12:30' && s2.produce === true && s3.quotas.full.tt.reel === 14 && s3.produce === true &&
        s3.times.tt.join() === '20:30,13:00,08:30' && (raw3.applied || {})['max-2026-12-02'] === raw1.applied['max-2026-12-02'] && !!(sv.settings && sv.settings.produce === true);
      const close = await api('admin', 'portal-content', { action: 'settings', times: { tt: ['20:30', '19:00'] } });
      const night = await api('admin', 'portal-content', { action: 'settings', times: { yt: ['23:30', '01:00'] } });
      const s4 = await C2.settings();
      const gapOk = close._status === 400 && close.error === 'times_close' && night._status === 400 && night.error === 'times_close' && s4.times.tt.join() === '20:30,13:00,08:30' && s4.times.yt.join() === '18:30,12:30,08:00' &&
        PL.timesClose(['20:30', '19:00']) && !PL.timesClose(['20:30', '17:30', '08:30']) && PL.timesClose(['23:30', '01:00']);
      const d0 = PL.settingsOf({});
      const defs = PL.NETS.map((n) => d0.quotas.full[n].reel).join() === '21,21,14,14' && d0.times.tt.join() === '20:30,13:00,08:30' && d0.times.ig.join() === '20:00,13:00' && d0.produce === false &&
        PL.NETS.every((n) => !PL.timesClose(d0.times[n]));
      wr(SKf, keepS); wr(CK, keepI);
      check('CT', 'the maximum per network, once (2.12): TikTok and YouTube 21 a week at 3 times, Instagram and Facebook 14 at 2, production paused, the rest kept; his later Setări win and it is never made again; times under 3 hours apart refused; the defaults the same',
        once && his && gapOk && defs, { once, his, gapOk, defs, s1: { q: PL.NETS.map((n) => s1.quotas.full[n].reel), t: s1.times, produce: s1.produce, applied: raw1.applied }, sv: sv._status, close: [close._status, close.error], night: [night._status, night.error] });
    }

    // his production paused (Setări, „Producția de reel-uri”, paused by default): the week asks the producer for no new
    // reels or carousels (missing 0 and 0, never „complete”), the stock warning asks nothing and pushes nothing (a daily
    // request open from before is hidden from the producer), his status says produce: false; what is approved is still
    // planned and comes due. Switched on: everything as built (the week asks for its reels, the daily request shows)
    {
      const C2 = require('../api/_lib/content'), PL = require('../api/_lib/content-plan'), SKf = 'data/content/settings.json', STK = 'data/content/stock.json', NK = 'data/notifications.json';
      const keepS = rd(SKf, {}), keepI = rd(CK, []), keepStock = rd(STK, null), keepR = rd(RQ, []), night0 = process.env.C360_NIGHT;
      const T0 = Date.now(), iso = (t) => new Date(t).toISOString();
      const mkR = (id, review) => ({ id: '00000000-0000-4000-8000-0000000b' + id, kind: 'reel', state: 'ready', review, approvedAt: review === 'approved' ? iso(T0 - 864e5) : undefined, topic: 'Pauza ' + id,
        week: day(0), createdAt: iso(T0 - 2 * 864e5), plan: [], stats: {}, files: [] });
      const set = (produce) => Object.assign({}, keepS, { on: true, produce, nets: { tt: true, yt: true, ig: true, fb: true }, modes: { tt: 'app', yt: 'app', ig: 'app', fb: 'app' } });
      const its = [mkR('a001', 'approved'), mkR('a002', 'approved'), mkR('p001', 'pending'), mkR('p002', 'pending')];
      PL.plan(its, set(false), T0);
      const planned = its.filter((it) => it.review === 'approved').every((it) => PL.NETS.every((n) => it.plan.some((e) => e.net === n && e.state === 'planned')));
      const dueIt = mkR('a003', 'approved'); dueIt.plan = [{ net: 'ig', kind: 'reel', slot: 0, at: iso(T0 + 60e3), state: 'planned' }];
      const comes = PL.appDue([dueIt], set(false), T0).length === 1;
      const dReq = { id: '00000000-0000-4000-8000-0000000bd001', kind: 'reel', count: 5, about: 'Pentru reel-ul zilnic: probă', at: iso(T0 - 3600e3), by: 'Automat', state: 'cerut', daily: true };
      wr(CK, its); wr(STK, { open: true, since: iso(T0 - 3600e3), req: dReq.id, pushDay: '', askedDay: '', askedAt: '' }); wr(RQ, [dReq].concat(keepR)); wr(SKf, set(false));
      process.env.C360_NIGHT = 'off';
      const pushes = () => rd(NK, []).filter((x) => /^ct-daily-/.test(x.tag || '')).length;
      const p0 = pushes(), r0 = rd(RQ, []).length;
      const w0 = await C2.stockWatch(T0), w1 = await C2.stockWatch(T0 + 864e5);
      const st0 = await C2.status(), ps0 = await prod(null, 'action=status');
      const off = !!w0.paused && !!w1.paused && rd(RQ, []).length === r0 && pushes() === p0 && st0.produce === false && st0.next.paused === true &&
        st0.next.missing.reel === 0 && st0.next.missing.carousel === 0 && st0.next.need.reel === 0 && st0.next.complete === false && st0.daily.request === '' &&
        ps0._status === 200 && ps0.produce === false && !(ps0.requests || []).some((r) => r.daily) && ps0.next.missing.reel === 0;
      wr(SKf, set(true));
      const w2 = await C2.stockWatch(T0 + 2 * 864e5);
      const st1 = await C2.status(), ps1 = await prod(null, 'action=status');
      const on = !w2.paused && st1.produce === true && st1.next.paused === false && st1.next.need.reel === 21 && st1.next.missing.reel > 0 && st1.daily.request === dReq.id &&
        ps1.produce === true && (ps1.requests || []).some((r) => r.id === dReq.id && r.daily);
      if (night0 === undefined) delete process.env.C360_NIGHT; else process.env.C360_NIGHT = night0;
      wr(SKf, keepS); wr(CK, keepI); wr(STK, keepStock); wr(RQ, keepR);
      check('CT', 'production paused: the week asks for 0 reels and 0 carousels, no daily request or stock push, the producer sees produce: false and no daily request; the approved reels still planned and due. On: as built',
        planned && comes && off && on, { planned, comes, w0, w2, st0: st0.next && { need: st0.next.need, missing: st0.next.missing, complete: st0.next.complete, req: st0.daily && st0.daily.request }, ps0: [ps0._status, ps0.produce, (ps0.requests || []).length], st1: st1.next && { need: st1.next.need, missing: st1.next.missing, req: st1.daily && st1.daily.request } });
    }

    // three a day: TikTok and YouTube (21 a week) at their 3 times, Instagram and Facebook (14) at 2, the default times and
    // a big stock: every network-day full for the 14 days, one reel per time, a network's posts 3 hours apart or more, a
    // reel once per network and never on two networks the same day; a week of hourly runs posting as planned moves
    // nothing. A stock between the 14 days and the quota: the second time on every day before any third (the posts a day
    // of a network differ by one at most)
    {
      const PL = require('../api/_lib/content-plan'), NS = ['tt', 'yt', 'ig', 'fb'];
      const MX = { on: true, repost: true, nets: { tt: true, yt: true, ig: true, fb: true }, modes: { tt: 'app', yt: 'app', ig: 'app', fb: 'app' } };
      const W0 = Date.parse('2026-12-02T03:00:07Z'), H = 3600e3, D0 = '2026-12-02', CAP = { tt: 3, yt: 3, ig: 2, fb: 2 };
      let n0 = 0;
      const rl = () => { n0++; return { id: 'qa-max-' + String(n0).padStart(3, '0'), kind: 'reel', state: 'ready', review: 'approved', approvedAt: new Date(W0 - 864e5 + n0 * 60e3).toISOString(), createdAt: new Date(W0 - 2 * 864e5 + n0 * 60e3).toISOString(), week: '2026-11-30', topic: 'Max ' + n0, plan: [], stats: {} }; };
      const LIVE = ['planned', 'todo', 'posting', 'posted'], dOf = (e) => PL.roDay(Date.parse(e.at));
      const days = Array.from({ length: 14 }, (_, i) => PL.addDays(D0, i));
      // per network and day: the times it posts at
      const at = (L, n, d) => L.flatMap((it) => it.plan.filter((e) => e.net === n && LIVE.includes(e.state) && dOf(e) === d).map((e) => Date.parse(e.at))).sort((a, b) => a - b);
      const neat = (L) => { const on = new Set(), dy = new Set(); let bad = 0; L.forEach((it) => it.plan.forEach((e) => { if (!LIVE.includes(e.state)) return; const a = it.id + '|' + e.net, b = it.id + '|' + dOf(e); if (on.has(a) || dy.has(b)) bad++; on.add(a); dy.add(b); })); return !bad; };
      const spaced = (L) => NS.every((n) => days.every((d) => { const t = at(L, n, d); return t.length <= CAP[n] && new Set(t).size === t.length && t.every((x, i) => !i || x - t[i - 1] >= 3 * H); }));
      const Big = Array.from({ length: 80 }, () => rl());
      PL.plan(Big, MX, W0);
      const full = NS.every((n) => days.every((d) => at(Big, n, d).length === CAP[n]));
      const fullOk = full && spaced(Big) && neat(Big);
      let moved = 0;
      for (let h = 1; h < 7 * 24; h++) { const t = W0 + h * H; if (PL.plan(Big, MX, t)) moved++; Big.forEach((it) => it.plan.forEach((e) => { if (e.state === 'planned' && Date.parse(e.at) <= t) Object.assign(e, { state: 'posted', postedAt: e.at }); })); }
      const week = days.slice(0, 7), posted = NS.map((n) => week.reduce((s, d) => s + at(Big, n, d).length, 0));
      const Mid = Array.from({ length: 20 }, () => rl());
      PL.plan(Mid, MX, W0);
      const counts = NS.map((n) => days.map((d) => at(Mid, n, d).length));
      const even = counts.every((c) => Math.max(...c) - Math.min(...c) <= 1 && c.reduce((s, x) => s + x, 0) === 20) && spaced(Mid) && neat(Mid);
      check('CT', 'three a day (TikTok, YouTube) and two (Instagram, Facebook) with a big stock: every network-day full for 14 days, one reel per time, 3 hours apart or more, a reel once per network and one network a day; a week posting as planned moves nothing (70 posts a week); 20 reels: the posts a day even',
        fullOk && moved === 0 && posted.join() === '21,21,14,14' && even, { full, spaced: spaced(Big), neat: neat(Big), moved, posted, mid: counts.map((c) => c.join('')) });
    }

    // laser epilation in the continuous plan: an approved reel of it never gets a slot (a pending one neither); its old
    // planned entry stays where it was, with its reason, and holds no day (another reel takes that network's day); it is
    // never in the stock (coverage) nor in the week's batch (have), and missed when its slot's week ends; a story sequence
    // with a frame of it gets no slot in its week (the other sequence does)
    {
      const PL = require('../api/_lib/content-plan'), NS = ['tt', 'yt', 'ig', 'fb'], iso = (t) => new Date(t).toISOString();
      const ES = { on: true, produce: true, nets: { tt: true, yt: true, ig: true, fb: true }, modes: { tt: 'app', yt: 'app', ig: 'app', fb: 'app' }, times: { tt: ['20:30'], yt: ['18:30'], ig: ['20:00'], fb: ['20:00'] } };
      const W0 = Date.parse('2026-12-02T10:00:07Z'), D1 = '2026-12-03', epAt = iso(PL.atRo(D1, '20:00'));
      const rl = (id, topic, o) => Object.assign({ id, kind: 'reel', state: 'ready', review: 'approved', approvedAt: iso(W0 - 864e5), createdAt: iso(W0 - 2 * 864e5), week: '2026-11-30', topic, plan: [], stats: {} }, o || {});
      const ep = rl('qa-ep-1', 'Epilare laser: câte ședințe', { plan: [{ net: 'ig', kind: 'reel', slot: 0, at: epAt, state: 'planned' }] });
      const epP = rl('qa-ep-2', 'Fire de păr nedorit, iarna', { review: 'pending', approvedAt: undefined });
      const ok = [1, 2, 3, 4, 5, 6, 7].map((i) => rl('qa-ep-o' + i, 'HIFU gușă ' + i, { approvedAt: iso(W0 - 864e5 + i * 60e3) }));
      const L = [ep, epP].concat(ok);
      PL.plan(L, ES, W0);
      const stays = ep.plan.length === 1 && ep.plan[0].state === 'planned' && ep.plan[0].at === epAt && !ep.plan[0].run && !epP.plan.length;
      const igD1 = ok.filter((it) => it.plan.some((e) => e.net === 'ig' && e.state === 'planned' && PL.roDay(Date.parse(e.at)) === D1)).length;
      const cov = PL.coverage(L, ES, W0), wk = PL.weekInfo(L, ES, '2026-11-30');
      const counted = NS.every((n) => cov.nets[n].n === 7) && cov.pending === 0 && wk.have.reel === 7 && wk.approved === 7;
      const old = rl('qa-ep-3', 'Epilare laser pe axile', { plan: [{ net: 'tt', kind: 'reel', slot: 0, at: iso(PL.atRo('2026-11-24', '20:30')), state: 'planned' }] });
      PL.reflow([old], ES, W0);
      const frame = (id, q, i, o) => Object.assign({ id, kind: 'story', topic: 'Iarna la clinică', week: '2026-12-07', state: 'ready', review: 'approved', createdAt: iso(W0 - 864e5), files: [], seq: { id: q, i, n: 2 }, plan: [] }, o || {});
      const S = [frame('qa-ep-f0', 'qa-ep-q', 0), frame('qa-ep-f1', 'qa-ep-q', 1, { hook: 'Epilarea laser merge iarna' }), frame('qa-ep-g0', 'qa-ep-r', 0), frame('qa-ep-g1', 'qa-ep-r', 1)];
      PL.replanWeek(S, '2026-12-07', ES, W0);
      const seqOk = !S[0].plan.length && !S[1].plan.length && S[2].plan.length > 0 && S[3].plan.length > 0;
      check('CT', 'laser epilation in the continuous plan: never a slot (approved or pending), its old entry stays with its reason and holds no day, never in the stock or the batch, missed with its week; a sequence with a frame of it gets no slot',
        stays && igD1 === 1 && counted && old.plan[0].state === 'missed' && seqOk, { ep: ep.plan, epP: epP.plan.length, igD1, cov: NS.map((n) => cov.nets[n].n), have: wk.have.reel, old: old.plan[0].state, seq: S.map((x) => x.plan.length) });
    }

    // Oferte, Bani aduși (portal-admin.js loadKpi): while the numbers are read, the card keeps its period and Coloane; a read
    // that never answers gives up, with the card's line, instead of a skeleton for ever
    {
      const adm = fs.readFileSync(path.join(__dirname, '..', 'portal-admin.js'), 'utf8');
      const part = (/ {2}const kpiQ = [\s\S]*?\n {2}async function loadKpi\(force\) \{[\s\S]*?\n {2}\}\n/.exec(adm) || [''])[0];
      const box = { innerHTML: '' }, asked = [];
      const fake = { api: (u, body, o) => { asked.push(o || null); return new Promise((res, rej) => { if (o && o.timeout) setTimeout(() => rej(Object.assign(new Error('timeout'), { code: 'timeout' })), 20); }); } };
      let reading = '', after = '', err = '';
      try {
        const loadKpi = new Function('opanel', 'K', 'KPI', 'KPI_R', 'KPI_C', 'icon', 'paintKpi', part + '\nreturn loadKpi;')({ querySelector: () => box }, fake, { d: null, seq: 0, got: 0 },
          { get: () => ({ p: '7d' }), html: () => '<button data-qa-period>7 zile</button>' }, { html: () => '<button data-qa-cols>Coloane</button>' }, () => '', () => {});
        const p = loadKpi(true);
        reading = box.innerHTML;
        await Promise.race([p, new Promise((r) => setTimeout(r, 300))]);
        after = box.innerHTML;
      } catch (e) { err = e.message; }
      check('CT', 'Bani aduși: while the numbers are read the card keeps its period and Coloane; a read that never answers gives up with its line',
        /data-qa-period/.test(reading) && /data-qa-cols/.test(reading) && /k-skel/.test(reading) && asked.length === 1 && asked[0] && asked[0].timeout > 0 &&
        /Nu s-au putut citi cifrele/.test(after) && /data-qa-period/.test(after), { err, reading: reading.slice(0, 160), after: after.slice(0, 160), asked });
    }

    // laser epilation is not sold any more (the owner, 25.11): no moment of it in the weeks of December 2026, no topic of
    // it in the bank, a question about it in the comments makes no idea (the other question does) and an older idea about
    // it is not served to the producer, a post about it gets no ad form (an epilation offer is never one to pick) and is
    // never proposed again (more like these, recycle)
    {
      const LR = require('../api/_lib/content-learn'), INS = require('../api/_lib/content-insights'), BO = require('../api/_lib/content-boost');
      const dec = ['2026-11-30', '2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28'].map((w) => LR.season(w));
      const decEpil = [].concat(...dec).filter((x) => LR.epil([x.id, x.name, x.angle, x.note].concat(x.ideas).join(' ')));
      const bank = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'reels', 'topics.json'), 'utf8')).topics;
      const bankEpil = bank.filter((t) => t.topic === 'epilare' || LR.epil([t.topic, t.title, t.keyword, t.facts].join(' ')));
      const SC = 'data/social-comments.json', VK = 'data/content/voice.json', keepSC = rd(SC, []), keepV = rd(VK, null);
      wr(SC, keepSC.concat([1, 2, 3].map((i) => ({ id: 'qa-ep-c' + i, channel: 'ig', text: 'Comentariu de probă ' + i, at: ago(1), dm: { item: 'qa-ep' } }))));
      const qs = [{ q: 'Faceți epilare laser pe picioare?', n: 5, idea: 'Proba: câte ședințe de epilare laser trebuie' },
        { q: 'Doare laserul?', n: 4, idea: 'Proba: doare sau nu, spus pe scurt' },
        { q: 'Se înroșește pielea după peeling?', n: 3, idea: 'Proba: de ce se înroșește pielea după un peeling chimic' }];
      const said = { themes: [{ t: 'Proba', n: 3 }], questions: qs, objections: [], sentiment: { pos: 60, neu: 30, neg: 10 }, summary: 'Proba' };
      const vr = await INS.voiceRun(Date.now(), { ask: async () => ({ text: JSON.stringify(said) }) });
      const made = rd(IDK, []).filter((d) => d.source === 'comentarii' && /^Proba: /.test(d.text)).map((d) => d.text);
      const vq = ((rd(VK, {}) || {}).questions || []).map((x) => (x.added ? '+' : '') + x.q);
      wr(SC, keepSC); if (keepV) wr(VK, keepV); else fs.rmSync(f(VK), { force: true });
      // the producer's status: an idea about epilation already in the list (from before) is not served, the other one is
      wr(IDK, rd(IDK, []).concat([{ id: '00000000-0000-4000-8000-0000000009e1', text: 'Proba veche: epilarea laser pe axile', rubric: '', state: 'new', at: ago(20) },
        { id: '00000000-0000-4000-8000-0000000009e2', text: 'Proba veche: tenul după frig', rubric: '', state: 'new', at: ago(20) }]));
      const stP = await prod(null, 'action=status'), stIdeas = (stP.ideas || []).map((d) => d.text);
      const stOk = stP._status === 200 && stIdeas.includes('Proba veche: tenul după frig') && !stIdeas.some((t) => LR.epil(t)) &&
        !(stP.season || []).some((x) => LR.epil([x.id, x.name, x.angle, x.note].concat(x.ideas).join(' ')));
      // the boost: a post about epilation (its topic, its tag, its text) gets no form, whatever offer; an epilation offer is not one to pick
      const offers = [{ id: 'qa-o1', key: 'hifu-gusa-1sedinta', title: 'HIFU gușă', active: true, ads: true, forms: { 'Timișoara': '1234567' } },
        { id: 'qa-o2', key: 'epilare-full-body', title: 'Epilare laser · Full Body', category: 'epilare', active: true, ads: true, forms: { 'Timișoara': '2234567' } }];
      const bo = [BO.offerFor({ topic: 'Epilare laser: câte ședințe', keyword: '360' }, 'ig', offers), BO.offerFor({ topic: 'Picioare fine toată iarna', topicTag: 'epilare-laser' }, 'ig', offers, 'qa-o1'),
        BO.offerFor({ topic: 'Picioare fine', captions: { ig: 'Laserul lucrează pe firele active.' } }, 'ig', offers), BO.offerFor({ topic: 'Nuki împodobește bradul' }, 'ig', offers, 'qa-o2'),
        BO.offerFor({ topic: 'HIFU pe gușă, 3 luni după', keyword: '360' }, 'ig', offers)];
      // what works: an epilation winner posted 70 days ago is in neither more like these nor recycle (the HIFU one is)
      const old = new Date(Date.now() - 70 * 864e5).toISOString();
      const post = (id, topic, views, o) => Object.assign({ id, kind: 'reel', topic, state: 'ready', review: 'approved', createdAt: old, plan: [{ net: 'ig', kind: 'reel', state: 'posted', at: old, postedAt: old }], stats: { ig: { views } } }, o || {});
      const W = [post('qa-w1', 'Epilare laser: câte ședințe', 9000, { topicTag: 'epilare-laser' }), post('qa-w2', 'HIFU pe gușă, 3 luni după', 8000, { topicTag: 'hifu-gusa' }), post('qa-w3', 'Liposonix pe talie', 500),
        post('qa-w4', 'Restart: tenul după vară', 400), post('qa-w5', 'Nuki împodobește bradul', 300), post('qa-w6', 'Ce face RF pe față', 200)];
      const lw = LR.learn(W, Date.now()), rc = LR.recycle(W, Date.now(), '2026-12-07', lw).map((x) => x.id), ml = lw.more_like.map((x) => x.id), ct = LR.compact(lw).topics.map((x) => x.topic);
      check('CT', 'laser epilation is not sold (25.11): no moment of it in December 2026, no topic of it, a question about it makes no idea (the other does), no idea of it served, its post gets no ad form and is never proposed again',
        dec.every((l) => l.length) && !decEpil.length && bank.length >= 30 && !bankEpil.length &&
        vr.ideas === 1 && made.length === 1 && /peeling/.test(made[0]) && vq.length === 3 && vq.filter((q) => q[0] === '+').length === 1 && /^\+Se înroșește/.test(vq.find((q) => q[0] === '+') || '') && stOk &&
        bo.slice(0, 3).every((r) => r.error === 'no_form') && bo[3].error === 'choose_offer' && !(bo[3].offers || []).some((o) => o.id === 'qa-o2') && bo[4].offer && bo[4].offer.id === 'qa-o1' &&
        rc.join() === 'qa-w2' && ml.includes('qa-w2') && !ml.includes('qa-w1') && ct.length && !ct.some((t) => LR.epil(t)),
        { dec: dec.map((l) => l.map((x) => x.id)), decEpil: decEpil.map((x) => x.id), bankEpil: bankEpil.map((t) => t.id), vr, made, vq, st: [stP._status, stIdeas], bo: bo.map((r) => r.error || (r.offer && r.offer.id)), rc, ml, ct });
    }

    // laser epilation, what is left of it: a post whose text only has „râs”, „din fire” or „ceară” is boosted with
    // the offer picked (none picked: he picks it, never a no_form); the story guard never reposts an evergreen story of
    // it (one frame of a sequence is enough); its post is never in the week's top, never „Merge tare 🔥” (nor shown
    // there with „Fă reclamă din asta”); an approved one of it never goes out (the API nor De postat), its slot waits
    // with the reason on the page and is never moved, a De postat card of it goes back to waiting; the others go on
    {
      const BO = require('../api/_lib/content-boost'), SY = require('../api/_lib/content-story'), ST = require('../api/_lib/content-stats'), PL = require('../api/_lib/content-plan');
      const offers = [{ id: 'qa-o1', key: 'hifu-gusa-1sedinta', title: 'HIFU gușă', active: true, ads: true, forms: { 'Timișoara': '1234567' } },
        { id: 'qa-o2', key: 'epilare-full-body', title: 'Epilare laser · Full Body', category: 'epilare', active: true, ads: true, forms: { 'Timișoara': '2234567' } },
        { id: 'qa-o3', key: 'liposonix', title: 'LipoSonix', active: true, ads: true, forms: { 'Timișoara': '3234567' } }];
      const bo = [BO.offerFor({ topic: 'Nuki împodobește bradul', captions: { ig: 'Nuki a râs toată seara' } }, 'ig', offers, 'qa-o1'),
        BO.offerFor({ topic: 'Echipa', captions: { ig: 'Suntem veseli din fire' } }, 'ig', offers, 'qa-o1'),
        BO.offerFor({ topic: 'Seară la clinică', captions: { ig: 'Lumânări de ceară și ceai' } }, 'ig', offers, 'qa-o3'),
        BO.offerFor({ topic: 'Nuki împodobește bradul', captions: { ig: 'Nuki a râs toată seara' } }, 'ig', offers)];
      const boOk = bo[0].offer && bo[0].offer.id === 'qa-o1' && bo[1].offer && bo[1].offer.id === 'qa-o1' && bo[2].offer && bo[2].offer.id === 'qa-o3' &&
        bo[3].error === 'choose_offer' && (bo[3].offers || []).some((o) => o.id === 'qa-o1') && !(bo[3].offers || []).some((o) => o.id === 'qa-o2');
      // the story guard's reserve
      const sto = (id, topic, o) => Object.assign({ id, kind: 'story', topic, evergreen: true, state: 'ready', review: 'approved', plan: [] }, o || {});
      const pk = [SY.pick([sto('qa-s1', 'Epilare laser: de ce iarna'), sto('qa-s2', 'HIFU gușă: 3 luni după')], 'ig'), SY.pick([sto('qa-s1', 'Epilare laser: de ce iarna')], 'ig'),
        SY.pick([sto('qa-s3', 'Iarna la clinică', { seq: { id: 'qa-q', i: 0, n: 2 } }), sto('qa-s4', 'Iarna la clinică', { seq: { id: 'qa-q', i: 1, n: 2 }, hook: 'Epilarea laser merge iarna' })], 'ig')];
      const pkOk = pk[0] && pk[0].id === 'qa-s2' && pk[1] === null && pk[2] === null;
      // the week's top and „Merge tare 🔥”: the epilation reel has the most views, the HIFU one is the one told
      const now = Date.now(), ago2 = new Date(now - 2 * 864e5).toISOString(), ago5h = new Date(now - 5 * 3600e3).toISOString();
      const reel = (id, topic, views, at, o) => Object.assign({ id, kind: 'reel', topic, week: PL.weekOf(now), state: 'ready', review: 'approved', createdAt: at, plan: [{ net: 'ig', kind: 'reel', state: 'posted', at, postedAt: at }], stats: { ig: { views } } }, o || {});
      const tp = ST.top([reel('qa-t1', 'Epilare laser: câte ședințe', 9000, ago2), reel('qa-t2', 'HIFU gușă: 3 luni după', 3000, ago2)], now - 7 * 864e5, 3).map((x) => x.id);
      const snaps = { ig: [{ g: 1, h: 1, v: 20, i: 1 }, { g: 4, h: 4, v: 100, i: 2 }, { g: 6, h: 6, v: 120, i: 2 }] };
      const peers = [1, 2, 3, 4].map((i) => reel('qa-p' + i, 'Proba ' + i, 120, ago2, { snaps }));
      const fresh = (id, topic) => reel(id, topic, 5000, ago5h, { stats: { ig: { views: 5000, likes: 400, comments: 40, shares: 30, saves: 30, interactions: 500, at: new Date(now).toISOString() } } });
      const hc = ST.hotCheck(peers.concat([fresh('qa-h1', 'Epilare laser: iarna e sezonul'), fresh('qa-h2', 'HIFU gușă: pe scurt')]), now).map((x) => x.it.id);
      // posting: an approved epilation reel and a HIFU one due now, on the API and on the phone; a De postat card of it
      const due = (id, topic) => ({ id, kind: 'reel', topic, week: PL.weekOf(now), state: 'ready', review: 'approved', plan: [{ net: 'ig', kind: 'reel', at: new Date(now - 60e3).toISOString(), state: 'planned', slot: 0 }] });
      const sA = { on: true, nets: { ig: true, fb: true }, modes: { ig: 'auto', fb: 'auto' } }, sP = { on: true, nets: { ig: true, fb: true }, modes: { ig: 'app', fb: 'app' } };
      const dA = PL.due([due('qa-d1', 'Epilare laser pe axile'), due('qa-d2', 'HIFU gușă')], sA, now).map((x) => x.it.id);
      const dP = PL.appDue([due('qa-d1', 'Epilare laser pe axile'), due('qa-d2', 'HIFU gușă')], sP, now).map((x) => x.it.id);
      const card = due('qa-d3', 'Fire de păr nedorit, iarna'); Object.assign(card.plan[0], { state: 'todo', todoAt: new Date(now).toISOString() });
      const late = due('qa-d4', 'Epilare laser: câte ședințe'); late.plan[0].at = new Date(now - 3 * 3600e3).toISOString();
      const lateAt = late.plan[0].at;
      PL.reflow([card, late], sP, now);
      const flowOk = card.plan[0].state === 'planned' && !card.plan[0].todoAt && late.plan[0].state === 'planned' && late.plan[0].at === lateAt;
      // the page: Merge tare 🔥 (a mark the bar backs on both), the week's top, the slot's reason
      const mark = { net: 'ig', at: new Date(now - 864e5).toISOString(), h: 20, views: 5000, inter: 500, med: 1000, x: 5 };
      const keepCK = rd(CK, []);
      const planned = due('qa-v1', 'Epilare laser: câte ședințe'); planned.plan[0].at = new Date(now + 864e5).toISOString();
      wr(CK, keepCK.concat([reel('qa-m1', 'Epilare laser: câte ședințe', 990000, ago2, { hot: mark }), reel('qa-m2', 'HIFU gușă: 3 luni după', 900000, ago2, { hot: mark }), planned]));
      const rs = await api('admin', 'portal-content', { action: 'results' });
      const pg = await api('admin', 'portal-content', { action: 'get' });
      wr(CK, keepCK);
      const rh = (rs.hot || []).map((x) => x.id), pt = (pg.top || []).map((x) => x.id);
      const pv = (pg.items || []).find((x) => x.id === 'qa-v1'), pvHold = pv && pv.plan[0] ? pv.plan[0].hold : '';
      check('CT', 'laser epilation, the rest: „râs”, „din fire”, „ceară” are boosted with the offer picked (none: he picks), no evergreen story of it, never the top or Merge tare 🔥, never posted, it waits with its reason',
        boOk && pkOk && tp.join() === 'qa-t2' && hc.join() === 'qa-h2' && dA.join() === 'qa-d2' && dP.join() === 'qa-d2' && flowOk &&
        rs._status === 200 && rh.includes('qa-m2') && !rh.includes('qa-m1') && pg._status === 200 && pt.includes('qa-m2') && !pt.includes('qa-m1') && pvHold === PL.EPIL_HOLD,
        { rs: [rs._status, rh.filter((id) => /^qa-/.test(id))], pg: [pg._status, pt, pvHold, !!pv], bo: bo.map((r) => r.error || (r.offer && r.offer.id)), pk: pk.map((x) => x && x.id), tp, hc, dA, dP, card: card.plan[0].state, late: [late.plan[0].state, late.plan[0].at === lateAt] });
    }

    // laser epilation, the third pass: an old „Merge tare 🔥” mark on a post of it goes at the next run even when its
    // numbers meet the bar (and a mark the bar backs on it goes too; never shown, nobody told), the item's page gives it
    // no 🔥; the topics the producer reads are grouped from the posts not about it (a „fire păr” or „picioare” family made
    // of its posts is not one); the keyword message about it (on a word of any route; the laser sold again from 2.12, only in
    // its two packages) links /tratament-epilare and its facts have the two packages and no session alone, a „păr” or
    // „picioare” of another post is not it; a story sequence with one frame of it goes out with none of its frames
    {
      const ST = require('../api/_lib/content-stats'), PL = require('../api/_lib/content-plan'), LR = require('../api/_lib/content-learn'), DM = require('../api/_lib/content-dm');
      const GK = 'data/content/growth.json', keepCK = rd(CK, []), keepGrowth = rd(GK, []);
      const now = Date.now(), H = 3600e3, iso = (ms) => new Date(ms).toISOString();
      // Merge tare: four peers to compare with, the epilation reel with a mark of the old rule and numbers that meet today's
      // bar, one of it with a mark the bar backs, a HIFU reel with a mark of the old rule and the same numbers (it stays)
      const snaps = { ig: [{ g: 1, h: 1, v: 20, i: 1 }, { g: 4, h: 4, v: 100, i: 2 }, { g: 6, h: 6, v: 120, i: 2 }] };
      const reel = (id, topic, hrs, st, o) => Object.assign({ id, kind: 'reel', topic, week: PL.weekOf(now), state: 'ready', review: 'approved', createdAt: iso(now - (hrs + 5) * H), files: [], cover: '',
        plan: [{ net: 'ig', kind: 'reel', state: 'posted', at: iso(now - hrs * H), postedAt: iso(now - hrs * H) }], stats: { ig: Object.assign({ at: iso(now) }, st) } }, o || {});
      const peers = [1, 2, 3, 4].map((i) => reel('qa-e3p' + i, 'Proba ' + i, 48, { views: 120 }, { snaps }));
      const strong = { views: 5000, likes: 400, comments: 40, shares: 30, saves: 30, interactions: 500 };
      const oldMark = { net: 'ig', at: iso(now - H), h: 4, views: 369, med: 105, x: 3.5 };
      const okMark = { net: 'ig', at: iso(now - H), h: 4, views: 5000, inter: 500, med: 1000, x: 5 };
      const he = reel('qa-e3he', 'Epilare laser: iarna e sezonul', 5, strong, { hot: oldMark });
      const hk = reel('qa-e3hk', 'Picioare fine toată iarna', 5, strong, { hook: 'Laserul lucrează doar pe firele active', hot: okMark });
      const hh = reel('qa-e3hh', 'HIFU gușă: pe scurt', 5, strong, { hot: oldMark });
      // a story sequence: its first frame about the winter, its second about epilation, both approved and due now
      const frame = (id, q, i, o) => Object.assign({ id, kind: 'story', topic: 'Iarna la clinică', week: PL.weekOf(now), state: 'ready', review: 'approved', createdAt: iso(now - 864e5), files: [], cover: '', seq: { id: q, i, n: 2 },
        plan: [{ net: 'ig', kind: 'story', at: iso(now - 60e3), state: 'planned', slot: 's0' }] }, o || {});
      const seqE = () => [frame('qa-e3f0', 'qa-e3q', 0), frame('qa-e3f1', 'qa-e3q', 1, { hook: 'Epilarea laser merge iarna' })];
      const seqW = () => [frame('qa-e3g0', 'qa-e3r', 0), frame('qa-e3g1', 'qa-e3r', 1)];
      wr(CK, peers.concat([he, hk, hh], seqE().map((x) => Object.assign(x, { plan: [Object.assign(x.plan[0], { at: iso(now + 864e5) })] }))));
      wr(GK, [{ day: TODAY, ig: 1750, fb: 4300, tt: 12, yt: 3 }]);
      const g0 = await api('admin', 'portal-content', { action: 'get' });
      const hotBefore = (id) => { const v = (g0.items || []).find((x) => x.id === id); return v ? v.hot : 'none'; };
      let ha = null, haErr = '';
      try { ha = await ST.hotAlerts(now); } catch (e) { haErr = e.message; }
      const L1 = rd(CK, []), by = (id) => L1.find((x) => x.id === id) || {};
      const g1 = await api('admin', 'portal-content', { action: 'get' });
      const hotAfter = (id) => { const v = (g1.items || []).find((x) => x.id === id); return v ? v.hot : 'none'; };
      const fv = (g1.items || []).find((x) => x.id === 'qa-e3f0'), fvHold = fv && fv.plan[0] ? fv.plan[0].hold : '';
      wr(CK, keepCK); wr(GK, keepGrowth);
      const hotOk = !haErr && ha && (ha.cleared || []).includes('qa-e3he') && (ha.cleared || []).includes('qa-e3hk') && !(ha.kept || []).includes('qa-e3he') && (ha.kept || []).includes('qa-e3hh') &&
        !(ha.marked || []).some((x) => /^qa-e3h[ek]$/.test(x.id)) && !by('qa-e3he').hot && !by('qa-e3hk').hot && !!by('qa-e3hh').hot && ST.hotOk(by('qa-e3hh').hot) &&
        g0._status === 200 && hotBefore('qa-e3hk') === null && g1._status === 200 && hotAfter('qa-e3he') === null && hotAfter('qa-e3hk') === null && !!hotAfter('qa-e3hh') && fvHold === PL.EPIL_SEQ_HOLD;
      // the producer's topics: „Fire de păr nedorit, iarna” (no tag) and „Picioare fine toată iarna” (its hook about the
      // laser) are the best two, 70 days ago; neither family is in compact().topics, the HIFU one is
      const old = iso(now - 70 * 864e5);
      const post = (id, topic, views, o) => Object.assign({ id, kind: 'reel', topic, state: 'ready', review: 'approved', createdAt: old, plan: [{ net: 'ig', kind: 'reel', state: 'posted', at: old, postedAt: old }], stats: { ig: { views } } }, o || {});
      const W = [post('qa-e3w1', 'Fire de păr nedorit, iarna', 9500), post('qa-e3w2', 'Picioare fine toată iarna', 9800, { hook: 'Laserul lucrează doar pe firele active' }),
        post('qa-e3w3', 'HIFU pe gușă, 3 luni după', 5000, { topicTag: 'hifu-gusa' }), post('qa-e3w4', 'Liposonix pe talie', 500), post('qa-e3w5', 'Restart: tenul după vară', 400),
        post('qa-e3w6', 'Nuki împodobește bradul', 300), post('qa-e3w7', 'Ce face RF pe față', 200)];
      const lw = LR.learn(W, now), cp = LR.compact(lw), cpT = cp.topics.map((x) => x.topic).concat(cp.worst.map((x) => x.topic)), lwT = lw.topics.map((x) => x.topic);
      const topicsOk = lwT.includes('fire păr') && lwT.includes('picioare') && !cpT.includes('fire păr') && !cpT.includes('picioare') && cpT[0] === 'hifu gusa';
      // the keyword message: Claude stubbed, its prompt kept
      const NU = require('../api/portal-nuki').lib, keepAsk = NU.ask, keepKey = process.env.ANTHROPIC_API_KEY;
      const asked = [];
      NU.ask = async (system, messages) => { asked.push({ system: system.map((x) => x.text).join('\n'), q: messages[0].content }); return { text: JSON.stringify({ dm: 'Bună ziua! Vă mulțumim.\nPrimul rând util.\nAl doilea rând util.\nAl treilea rând util.\nVă putem ajuta cu ceva anume?' }) }; };
      process.env.ANTHROPIC_API_KEY = 'qa-not-a-key';
      const dm = async (topic, keyword, text, o) => {
        const at = asked.length;
        const r = await DM.compose({ id: 'qa-c', channel: 'ig', text: text || keyword, from: { id: 'qa-u', name: 'Proba' } }, { item: Object.assign({ id: '', kind: 'reel', topic, rubric: '', caption: '' }, o || {}), keyword }, 'comment').catch((e) => ({ error: e.message }));
        const a = asked[at] || {};
        return { url: r.url || '', err: r.error || '', q: a.q || '', system: a.system || '' };
      };
      let D = [], dmErr = '';
      try {
        D = [await dm('Epilare laser pe față: mustață', 'INFO'), await dm('Epilare laser: bărbie și gât', 'INFO'), await dm('Laserul: ce afli la consultație', 'CONSULT'),
          await dm('Epilare laser pe coapse', 'INFO', 'INFO cât costă?'), await dm('Picioare fine toată iarna', 'PICIOARE', 'PICIOARE', { caption: 'Laserul lucrează doar pe firele active.' }),
          await dm('Red Sculpt: picioare mai ferme', 'INFO', 'INFO cât costă?'), await dm('Rezultate care par ireale', 'INFO', 'INFO cât costă?')];
      } catch (e) { dmErr = e.message; }
      NU.ask = keepAsk; if (keepKey == null) delete process.env.ANTHROPIC_API_KEY; else process.env.ANTHROPIC_API_KEY = keepKey;
      // (laser epilation sold again from 2.12, only in its two packages: its page, its two packages in the facts and in the
      // message's rules, a price only when she asks, as for any treatment; never a session alone)
      const EP = 'Epilarea laser se vinde acum doar în cele două pachete';
      const epPage = (x) => /^https:\/\/www\.centrul360\.com\/tratament-epilare\?utm_source=instagram&utm_medium=dm/.test(x.url);
      const epilMsg = (x) => !x.err && epPage(x) && x.q.includes(EP);
      const sys = (D[0] || {}).system || '', offersPart = (sys.split('Ofertele active:')[1] || '').split('Clinicile:')[0];
      const dmOk = !dmErr && D.length === 7 && D.slice(0, 5).every(epilMsg) && D[3].q.includes('Poți da prețul') && D[0].q.includes('Fără prețuri în mesajul ăsta.') &&
        D.slice(5).every((x) => !x.err && !x.q.includes(EP) && x.q.includes('Poți da prețul') && !/epilare/.test(x.url)) &&
        !!offersPart.trim() && /Epilare laser Full Body · 8 ședințe: 3\.120 lei în loc de 7\.360 lei, adică 390 lei ședința/.test(offersPart) &&
        /Epilare laser inghinal total și axile · 8 ședințe: 1\.520 lei în loc de 2\.720 lei, adică 190 lei ședința/.test(offersPart) &&
        offersPart.split('\n').filter((l) => /epil|laser/i.test(l)).length === 2 && /Epilarea laser, EMS și detoxul se fac doar la Timișoara/.test(sys) && /HIFU/i.test(offersPart);
      // posting: the sequence with an epilation frame goes neither by the API nor as De postat, the other one does; a De
      // postat card of its first frame goes back to waiting
      const sA = { on: true, storyMode: 'auto', nets: { ig: true, fb: true }, modes: { ig: 'auto', fb: 'auto' } }, sP = { on: true, nets: { ig: true, fb: true }, modes: { ig: 'app', fb: 'app' } };
      const dA = PL.due(seqE().concat(seqW()), sA, now).map((x) => x.it.id), dP = PL.appDue(seqE().concat(seqW()), sP, now).map((x) => x.it.id);
      const sc = seqE(); Object.assign(sc[0].plan[0], { state: 'todo', todoAt: iso(now) });
      PL.reflow(sc, sP, now);
      const seqOk = dA.join() === 'qa-e3g0,qa-e3g1' && dP.join() === 'qa-e3g0,qa-e3g1' && sc[0].plan[0].state === 'planned' && !sc[0].plan[0].todoAt;
      check('CT', 'laser epilation, the third pass: an old Merge tare 🔥 of it goes even when its numbers meet the bar (never 🔥 on its page), its families never in the producer\'s topics, its keyword message (sold again from 2.12, only its two packages) goes to /tratament-epilare on any route with the two packages in the facts and no session alone (a „păr” or „picioare” of another post is not it), a story sequence with a frame of it never goes',
        hotOk && topicsOk && dmOk && seqOk,
        { dmOk, dmErr, dm: D.map((x) => [x.url.replace(/\?.*/, ''), x.err, x.q.includes(EP), x.q.includes('Poți da prețul')]), offers: offersPart.split('\n').filter((l) => /epil|laser/i.test(l)), ha: ha || haErr, hot: [hotBefore('qa-e3hk'), hotAfter('qa-e3he'), hotAfter('qa-e3hk'), !!hotAfter('qa-e3hh')], fvHold, cpT, lwT, dA, dP, sc: sc[0].plan[0].state });
    }
    wr(RQ, keepReq); wr(CK, keepItems); wr(SHK, keepShoots); wr(IDK, keepIdeas);
  }

  // CT. „Merge tare 🔥” (the owner, 2.12, on two posts marked with 4 likes: „cum adică merge tare? dă-mi doar postări care
  // chiar sunt bune”): only a post really good on a network in its first 72 hours (views at least max(2.000, its
  // followers), interactions at least 60 and 4% of the views, at least 3× the network's median at the same age); the
  // marks of the looser rule go at the next run, nobody told; one that meets the bar is told once; Insights and the
  // item's page never show a mark the bar doesn't back, and the page has no section at all when none does
  {
    const ST = require('../api/_lib/content-stats');
    const CK = 'data/content/items.json', GK = 'data/content/growth.json', NK = 'data/notifications.json', SK = 'data/content/state.json';
    const keepItems = rd(CK, []), keepGrowth = rd(GK, []), keepState = rd(SK, null);
    const now = Date.now(), H = 3600e3, iso = (ms) => new Date(ms).toISOString();
    const hid = (n) => '00000000-0000-4000-8000-00000000e0' + String(n).padStart(2, '0');
    // a reel posted on Instagram `hrs` hours ago, its numbers read now
    const post = (n, hrs, st, o) => Object.assign({ id: hid(n), kind: 'reel', state: 'ready', review: 'approved', topic: 'Proba merge tare ' + n, week: day(-7), createdAt: iso(now - (hrs + 5) * H), files: [], cover: '',
      plan: [{ net: 'ig', kind: 'reel', at: iso(now - hrs * H), postedAt: iso(now - hrs * H), state: 'posted', postId: 'qa-hot-' + n }], stats: { ig: Object.assign({ at: iso(now) }, st) } }, o || {});
    // four older posts to compare with: about 64 views at 2 hours, 105 at 6 hours, 625 at 30 hours
    const peers = [[60, 100], [62, 104], [66, 106], [70, 110]].map(([v2, v6], i) => post(10 + i, 200, { views: 900, likes: 30 },
      { snaps: { ig: [{ g: 2, h: 2, v: v2, i: 3 }, { g: 6, h: 6, v: v6, i: 5 }, { g: 24, h: 24, v: 600, i: 20 }, { g: 72, h: 72, v: 800, i: 30 }] } }));
    // the screenshot's two, marked by the old rule: 369 views and 4 likes in 6 hours (×3,5), 199 views in 2 hours (×3,1)
    const old = (h, views, med, x) => ({ net: 'ig', at: iso(now - H), h, views, med, x });
    const pA = post(1, 6, { views: 369, likes: 4, comments: 0, shares: 0, saves: 0 }, { hot: old(6, 369, 105, 3.5) });
    const pB = post(2, 2, { views: 199, likes: 3, comments: 1, shares: 0, saves: 0 }, { hot: old(2, 199, 64, 3.1) });
    // really good: 2.500 views and 120 interactions (4,8%) in 30 hours, 4 times the usual at that age
    const good = { views: 2500, likes: 90, comments: 12, shares: 8, saves: 10 };
    const pG = post(3, 30, good);
    // marked by the old rule, 4 days old: its first 72 hours (its last snapshot then) meet the bar, so it stays
    const pK = post(4, 100, { views: 3600, likes: 200, comments: 20 }, { snaps: { ig: [{ g: 24, h: 24, v: 2600, i: 150 }, { g: 72, h: 71.5, v: 3300, i: 190 }] },
      hot: Object.assign(old(24, 2600, 600, 4.3), { at: iso(now - 76 * H) }) });
    const fol = { ig: 1750, fb: 4300 }, list = peers.concat([pA, pB, pG, pK]);
    // the bar, part by part (pure; the screenshot's two judged as fresh posts, without their old marks)
    const found = ST.hotCheck(list.map((x) => Object.assign({}, x, { hot: undefined })), now, fol), g0 = found.find((x) => x.it.id === pG.id);
    const variant = (st, o) => ST.hotCheck((o && o.peers || peers).concat([post(5, (o && o.hrs) || 30, st)]), now, (o && o.fol) || fol).length;
    const flat = peers.map((p) => Object.assign({}, p, { snaps: { ig: [{ g: 24, h: 24, v: 900, i: 20 }, { g: 72, h: 72, v: 900, i: 30 }] } }));
    check('CT', 'Merge tare: the screenshot\'s 369 views and 4 likes at ×3,5 is not; 2.500 views, 120 interactions at ×4 is', found.length === 1 && g0 && g0.x === 4 && g0.views === 2500 && g0.inter === 120 && g0.fol === 1750,
      found.map((x) => [x.it.topic, x.views, x.inter, x.x]));
    const parts = { followers: variant(good, { fol: { ig: 3000 } }), er: variant({ views: 2500, likes: 99 }), views: variant({ views: 1999, likes: 400 }), x: variant(good, { peers: flat }),
      twoPeers: variant(good, { peers: peers.slice(0, 2) }), h80: variant(good, { hrs: 80 }), h71: variant(good, { hrs: 71 }), total: variant({ views: 2500, interactions: 120 }), totalLow: variant({ views: 2500, likes: 200, interactions: 90 }) };
    check('CT', 'Merge tare: every part holds (views under its followers, interactions under 4%, under 2.000 views, under ×3, 2 posts to compare, past 72 hours: no; the network\'s own total counts)',
      !parts.followers && !parts.er && !parts.views && !parts.x && !parts.twoPeers && !parts.h80 && parts.h71 === 1 && parts.total === 1 && !parts.totalLow, parts);
    // the clock's next run: the two old marks go (nobody told), the good post is marked and told once, the old mark the
    // bar backs after all keeps its place with its numbers (nobody told again); the run after it changes nothing
    wr(CK, list); wr(GK, [{ day: TODAY, ig: 1750, fb: 4300, tt: 12, yt: 3 }]);
    const told = (it) => rd(NK, []).filter((n) => n.tag === 'ct-hot-' + it.id);
    const r1 = await ST.run({ now, budgetMs: 3000 });
    const L1 = rd(CK, []), by1 = (it) => L1.find((x) => x.id === it.id) || {};
    check('CT', 'Merge tare: the next run takes the screenshot\'s two marks off, nobody told', !by1(pA).hot && !by1(pB).hot && !told(pA).length && !told(pB).length &&
      ((r1.hot || {}).cleared || []).slice().sort().join() === [pA.id, pB.id].sort().join(), { hot: r1.hot, a: by1(pA).hot, b: by1(pB).hot, told: told(pA).length + told(pB).length });
    const tG = told(pG), hG = by1(pG).hot || {}, hK = by1(pK).hot || {};
    check('CT', 'Merge tare: the post that meets the bar is marked with its numbers and told once („MERGE TARE 🔥”, opens Insights)', hG.views === 2500 && hG.inter === 120 && hG.x === 4 && hG.h === 30 && hG.fol === 1750 &&
      tG.length >= 1 && new Set(tG.map((n) => n.employeeId)).size === tG.length && tG.every((n) => /^MERGE TARE 🔥/.test(n.title) && n.go === 'continut/insights'), { hot: hG, told: tG.map((n) => n.title) });
    check('CT', 'Merge tare: an old mark whose first 72 hours meet the bar stays, with those numbers, nobody told again', hK.views === 3300 && hK.inter === 190 && hK.h === 71.5 && hK.at === pK.hot.at && !told(pK).length, hK);
    const r2 = await ST.run({ now: now + 60e3, budgetMs: 3000 });
    check('CT', 'Merge tare: the run after it changes nothing and tells nobody again', !r2.hot && told(pG).length === tG.length && !!by1(pG).hot && !!(rd(CK, []).find((x) => x.id === pG.id) || {}).hot,
      { hot: r2.hot, told: told(pG).length });
    // Insights and the item's page: only what the bar backs; an old mark (written back by hand, no run since) shows nowhere
    wr(CK, rd(CK, []).map((x) => (x.id === pA.id ? Object.assign({}, x, { hot: pA.hot }) : x)));
    const R1 = await api('admin', 'portal-content', { action: 'results' }), G1 = await api('admin', 'portal-content', { action: 'get' });
    const vA = (G1.items || []).find((x) => x.id === pA.id), vG = (G1.items || []).find((x) => x.id === pG.id);
    check('CT', 'Merge tare in Insights: only the posts that meet the bar; an old mark shows nowhere (Insights, the 🔥, the item\'s page)', (R1.hot || []).map((x) => x.id).sort().join() === [pG.id, pK.id].sort().join() &&
      !!vA && vA.hot === null && !!vG && !!vG.hot && vG.hot.views === 2500, { hot: (R1.hot || []).map((x) => [x.id, x.views]), a: vA && vA.hot, g: vG && vG.hot });
    // the page: the section with the posts that meet the bar, none at all when nothing does (no empty box, no line)
    const pageSrc = fs.readFileSync(path.join(__dirname, '..', 'portal-continut.js'), 'utf8');
    const hb = (/ {2}function hotBlock\(R\) \{[\s\S]*?\n {2}\}\n/.exec(pageSrc) || [''])[0];
    let html1 = '', html0 = 'x', R0 = {}, err = '';
    try {
      const hotBlock = new Function('esc', 'icon', 'cov', 'badge', 'k', 'pl', 'x1', 'known', hb + 'return hotBlock;')(String, () => '', () => '', (n) => n, String, (n, a, b) => n + ' ' + b, (v) => 'x' + v, () => true);
      wr(CK, list.filter((x) => x.id !== pG.id && x.id !== pK.id));
      R0 = await api('admin', 'portal-content', { action: 'results' });
      html1 = hotBlock(R1); html0 = hotBlock(R0);
    } catch (e) { err = e.message; }
    check('CT', 'Merge tare on the page: the section with „Fă reclamă din asta” when a post meets the bar, no section at all when none does', /Merge tare/.test(html1) && /Fă reclamă din asta/.test(html1) &&
      Array.isArray(R0.hot) && !R0.hot.length && html0 === '', { err, with: html1.slice(0, 120), hot0: R0.hot, without: html0 });
    wr(CK, keepItems); wr(GK, keepGrowth); if (keepState) wr(SK, keepState); else fs.rmSync(f(SK), { force: true });
  }

  // CT. Monday's „TOP CONTENT SĂPTĂMÂNA ASTA 🔥” („De pus ca reclamă”), the owner, 2.12: „dă-mi doar postări care chiar
  // sunt bune ... momentan știu că nu avem, de aia nu o să vreau să le pun ca și reclame”: only the week's posts with a
  // „Merge tare” mark the bar backs, on a network posted that week; only weak posts: no push at all, the week done all the
  // same (nothing tried again that Monday); the answer's `top` stays the week's 3 by views + saves×5 + shares×5
  {
    const ST = require('../api/_lib/content-stats');
    const CK = 'data/content/items.json', GK = 'data/content/growth.json', NK = 'data/notifications.json', SK = 'data/content/state.json';
    const keepItems = rd(CK, []), keepGrowth = rd(GK, []), keepState = rd(SK, null);
    // the next Monday, 9:20 in Bucharest (10:20 in summer time), and its week
    const monDay = day((8 - new Date(TODAY + 'T12:00:00Z').getUTCDay()) % 7 || 7), mon = Date.parse(monDay + 'T09:20:00+02:00'), week = ST.isoWeek(monDay);
    const H = 3600e3, iso = (ms) => new Date(ms).toISOString(), tid = (n) => '00000000-0000-4000-8000-00000000f0' + String(n).padStart(2, '0');
    // a reel posted on a network `hrs` hours before that Monday, its numbers read an hour before it
    const post = (n, net, hrs, st, o) => Object.assign({ id: tid(n), kind: 'reel', state: 'ready', review: 'approved', topic: 'Proba top luni ' + n, week: day(-7), createdAt: iso(mon - (hrs + 5) * H), files: [], cover: '',
      plan: [{ net, kind: 'reel', at: iso(mon - hrs * H), postedAt: iso(mon - hrs * H), state: 'posted', postId: 'qa-top-' + n }], stats: { [net]: Object.assign({ at: iso(mon - H) }, st) } }, o || {});
    // weak: the screenshot's two (with their marks of the old rule) and a Facebook reel with the week's most views and
    // almost nobody acting on them
    const weak = [post(1, 'ig', 50, { views: 369, likes: 4 }, { hot: { net: 'ig', at: iso(mon - 44 * H), h: 6, views: 369, med: 105, x: 3.5 } }),
      post(2, 'ig', 30, { views: 199, likes: 3, comments: 1 }, { hot: { net: 'ig', at: iso(mon - 28 * H), h: 2, views: 199, med: 64, x: 3.1 } }),
      post(3, 'fb', 100, { views: 6000, likes: 20, comments: 2 })];
    // really good this week: its mark of the new bar (2.500 views and 120 interactions at 30 hours, ×4)
    const good = post(4, 'ig', 120, { views: 2900, likes: 110, comments: 14, shares: 9, saves: 12 }, { hot: { net: 'ig', at: iso(mon - 90 * H), h: 30, views: 2500, inter: 120, med: 625, x: 4, fol: 1750 } });
    // really good two weeks ago on Instagram, this week only on TikTok (80 views): its mark is not told again
    const older = post(5, 'tt', 40, { views: 80, likes: 2 }, { hot: { net: 'ig', at: iso(mon - 330 * H), h: 24, views: 3100, inter: 200, med: 700, x: 4.4, fol: 1750 } });
    older.plan.unshift({ net: 'ig', kind: 'reel', at: iso(mon - 340 * H), postedAt: iso(mon - 340 * H), state: 'posted', postId: 'qa-top-5ig' });
    older.stats.ig = { at: iso(mon - 200 * H), views: 3600, likes: 220, comments: 30 };
    const told = () => rd(NK, []).filter((n) => n.tag === 'ct-top-' + week);
    const put = (l, o) => { wr(CK, JSON.parse(JSON.stringify(l))); if (o && o.newWeek) wr(SK, Object.assign({}, rd(SK, {}), { topWeek: '' })); };
    wr(GK, [{ day: TODAY, ig: 1750, fb: 4300, tt: 12, yt: 3 }]);
    put(weak, { newWeek: true });
    const r1 = await ST.run({ now: mon, budgetMs: 3000 });
    check('CT', 'Monday top: only weak posts (4 likes, many views nobody acts on, the old rule\'s marks): no „TOP CONTENT” push at all, the week done all the same',
      !told().length && rd(SK, {}).topWeek === week && (r1.top || []).length === 3, { told: told().map((n) => n.text), topWeek: rd(SK, {}).topWeek, week, top: r1.top });
    // a really good one that same Monday, an hour later: the week is done, nothing is tried again
    put(weak.concat([good, older]));
    const r2 = await ST.run({ now: mon + H, budgetMs: 3000 });
    check('CT', 'Monday top: once a week, the next hour nothing is tried again', !told().length && !r2.top, { told: told().map((n) => n.text), top: r2.top });
    // the same week, from the start, with a post that meets the bar: the push lists only it
    put(weak.concat([good, older]), { newWeek: true });
    const r3 = await ST.run({ now: mon, budgetMs: 3000 });
    const t3 = told();
    check('CT', 'Monday top: with a post that meets the bar, the push lists only it („De pus ca reclamă: 1. …”), not the weak ones with more views, not an older week\'s mark; the answer\'s top unchanged',
      t3.length >= 1 && t3.every((n) => n.title === 'TOP CONTENT SĂPTĂMÂNA ASTA 🔥' && n.go === 'continut/insights' && n.text === 'De pus ca reclamă: 1. ' + good.topic + ' (2,9k)') &&
      (r3.top || []).map((x) => x.id).join() === [weak[2].id, good.id, weak[0].id].join(), { told: t3.map((n) => n.text), top: r3.top });
    wr(CK, keepItems); wr(GK, keepGrowth); if (keepState) wr(SK, keepState); else fs.rmSync(f(SK), { force: true });
    wr(NK, rd(NK, []).filter((n) => n.tag !== 'ct-top-' + week));
  }

  // the independent second reading agrees with production on the harness's data
  {
    const lh = await api('admin', 'lead-health', null, 'verify=1');
    check('lh', 'lead-health ?verify=1 agree', lh.agree === true, { agree: lh.agree, tm: lh.cities && lh.cities['Timișoara'] && [lh.cities['Timișoara'].visits60.agree, lh.cities['Timișoara'].month.consults.agree, lh.cities['Timișoara'].month.cosmeticians.agreePay], ar: lh.cities && lh.cities.Arad && [lh.cities.Arad.visits60.agree, lh.cities.Arad.month.consults.agree, lh.cities.Arad.month.cosmeticians.agreePay] });
  }

  // 26. her card from anywhere (the owner, 2.12): „Contact nou” saves; her history has her online payment (kept by phone only)
  // and, for the owner only, her orders on the site (the seeded paid order po1); reading them is not a change in Activitate
  {
    const cl = rd('data/clients.json', []);
    cl.push({ id: 'cl-ct1', name: 'Clientă Site Proba', phone: '0722000901', location: 'Timișoara', createdAt: day(-3), lastVisit: day(-3) });
    cl.push({ id: 'cl-ct2', name: 'Alta Proba', phone: '0722000902', location: 'Timișoara', createdAt: day(-9), lastVisit: day(-9) });
    wr('data/clients.json', cl);
    const sl = rd('data/sales.json', []);
    sl.push({ id: 's-ct1', source: 'incasare', onlinePay: true, payOrderId: 'C360-qapo1x0', employeeId: 'site-pay', performedBy: '', clientId: '', client: 'Clientă Site Proba', clientPhone: '0722000901', date: day(-1), location: 'Timișoara', treatment: 'Comandă online · plătit online', amount: 100, upsell: 0, method: 'card', status: 'recorded', createdAt: at(day(-1), '10:00') });
    // its refund keeps no card and no phone (refunds.js, the card's cancel): it goes with its payment; a payment of another card
    // that still carries her number (a number moved from one card to another) is that card's, not hers
    sl.push({ id: 's-ct1-back', source: 'incasare', kind: 'refund', refundOf: 's-ct1', employeeId: 'e-adm', performedBy: '', clientId: '', client: 'Clientă Site Proba', date: day(0), location: 'Timișoara', treatment: 'Rambursare · Comandă online', amount: -100, upsell: 0, method: 'card', status: 'recorded', createdAt: at(day(0), '09:00') });
    sl.push({ id: 's-ct2', source: 'incasare', employeeId: 'e-adm', performedBy: '', clientId: 'cl-ct2', client: 'Alta Proba', clientPhone: '0722000901', date: day(-8), location: 'Timișoara', treatment: 'HIFU gușă', amount: 190, upsell: 0, method: 'cash', status: 'recorded', createdAt: at(day(-8), '12:00') });
    wr('data/sales.json', sl);
    const made0 = ((await api('admin', 'portal-activity', null, 'days=1')).lines || []).filter((l) => l.path === 'portal-contacts' && l.action === 'create').length;
    const c1 = await api('admin', 'portal-contacts', { action: 'create', name: 'Contact Nou Proba', phone: '0766111222', location: 'Arad' });
    const c2 = await api('admin', 'portal-contacts', { action: 'create', name: 'Contact Nou Proba', phone: '0766 111 222' });
    check(26, 'Contact nou: saved once, the same number again opens hers', c1.ok && c1.id && c2.ok && c2.existed && c2.id === c1.id, { c1, c2 });
    const g = await api('admin', 'portal-contacts', { action: 'get', id: 'cl-ct1' });
    check(26, 'her history: the online payment found by her phone', g.ok && (g.payments || []).some((p) => p.id === 's-ct1'), g.payments);
    const gp = g.payments || [];
    check(26, 'her history: the refund of it is there too (her payments net to 0), another card\'s payment with her old number is not',
      gp.some((p) => p.id === 's-ct1-back' && p.kind === 'refund') && !gp.some((p) => p.id === 's-ct2') && Math.abs(gp.reduce((t, p) => t + Number(p.amount || 0), 0)) < 0.01, gp.map((p) => [p.id, p.amount]));
    const g2 = await api('admin', 'portal-contacts', { action: 'get', id: 'cl-ct2' });
    check(26, 'the other card keeps its own payment', g2.ok && (g2.payments || []).some((p) => p.id === 's-ct2') && !(g2.payments || []).some((p) => p.id === 's-ct1'), (g2.payments || []).map((p) => p.id));
    let made = [];
    for (let i = 0; i < 15; i++) { made = ((await api('admin', 'portal-activity', null, 'days=1')).lines || []).filter((l) => l.path === 'portal-contacts' && l.action === 'create'); if (made.length > made0) break; await new Promise((r) => setTimeout(r, 100)); }
    await new Promise((r) => setTimeout(r, 300));
    made = ((await api('admin', 'portal-activity', null, 'days=1')).lines || []).filter((l) => l.path === 'portal-contacts' && l.action === 'create');
    check(26, 'Activitate: one „a adăugat contactul” for the new contact, none for the same number again', made.length === made0 + 1, { before: made0, after: made.length });
    const oa = await api('admin', 'portal-contacts', { action: 'orders', id: 'cl-ct1' });
    const orr = await api('receptie', 'portal-contacts', { action: 'orders', id: 'cl-ct1' });
    const om = await api('manager', 'portal-contacts', { action: 'orders', id: 'cl-ct1' });
    check(26, 'her orders on the site: the owner sees them, reception and the manager get 403', oa.ok && (oa.orders || []).some((o) => o.id === 'C360-qapo1x0' && o.state === 'paid') && !(oa.orders || []).some((o) => o.id === 'C360-qapo2x0') && orr._status === 403 && om._status === 403, { oa: (oa.orders || []).map((o) => o.id), orr: orr._status, om: om._status });
    const lines = (await api('admin', 'portal-activity', null, 'days=1')).lines || [];
    check(26, 'reading her orders is no line in Activitate', !lines.some((l) => l.path === 'portal-contacts' && l.action === 'orders'), lines.filter((l) => l.path === 'portal-contacts').map((l) => l.action));
    wr('data/clients.json', rd('data/clients.json', []).filter((c) => c.id !== 'cl-ct1' && c.id !== 'cl-ct2' && c.id !== c1.id));
    wr('data/sales.json', rd('data/sales.json', []).filter((x) => !['s-ct1', 's-ct1-back', 's-ct2'].includes(x.id)));
  }

  const failed = results.filter((r) => !r.ok);
  console.log('\n' + (results.length - failed.length) + '/' + results.length + ' ok' + (failed.length ? ', failed: ' + failed.map((r) => r.item + ' ' + r.name).join('; ') : ''));
  if (OWN && !process.env.DATA_KEEP) fs.rmSync(DATA, { recursive: true, force: true });
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
