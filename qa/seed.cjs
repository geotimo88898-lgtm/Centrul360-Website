// Fake data for the local harness (qa/server.cjs): six employees, two weeks of bookings, payments, leads, approvals,
// and long values on purpose (long hyphenated names, 123.456 lei) so qa/overflow.cjs sees the worst cases. All names are made up.
//   node qa/seed.cjs            writes qa/.data (DATA=... to write elsewhere; TODAY=2026-11-16 is the harness's day)
const fs = require('fs'), path = require('path');
const DATA = process.env.DATA || path.join(__dirname, '.data');
fs.rmSync(DATA, { recursive: true, force: true }); fs.mkdirSync(DATA, { recursive: true });
process.env.PORTAL_SECRET = process.env.PORTAL_SECRET || 'dev-secret-only-local';

// 1. employees, attendance, bookings, payments, leads, approvals
(() => {

const w = (p, d) => fs.writeFileSync(path.join(DATA, p.replace(/\//g, '__')), JSON.stringify(d));
const { hashPassword } = require('../api/_lib/auth.js');
const pw = hashPassword('test123');
const emp = (id, name, role, location, username) => ({ id, name, role, location, username, passwordHash: pw.hash, passwordSalt: pw.salt, active: true, netSalary: 3000 });
const emps = [emp('e-adm', 'Admin Test', 'admin', 'Timișoara', 'admintest'), emp('e-mgr', 'Ioana Proba', 'manager', 'Timișoara', 'mgr'), emp('e-rec', 'Ana Proba', 'receptie', 'Arad', 'rec'),
  emp('e-c1', 'Maria Proba', 'cosmetician', 'Timișoara', 'c1'), emp('e-c2', 'Elena Proba', 'cosmetician', 'Timișoara', 'c2'), emp('e-c3', 'Dana Proba', 'cosmetician', 'Arad', 'c3')];
w('data/employees.json', emps);
const days = []; for (let d = 2; d <= 13; d++) { const dt = new Date(Date.UTC(2026, 10, d)); if (dt.getUTCDay() % 6) days.push(dt.toISOString().slice(0, 10)); }
const ahead = []; for (let d = 16; d <= 20; d++) ahead.push('2026-11-' + d);
let n = 0; const id = (p) => p + '-' + (++n);
const att = [], sales = [], appts = [], leads = [];
const cos = [['e-c1', 'Timișoara', 1700], ['e-c2', 'Timișoara', 1200], ['e-c3', 'Arad', 1550]];
days.forEach((d, i) => {
  ['e-c1', 'e-c2', 'e-c3', 'e-mgr', 'e-rec'].forEach((e) => { if (e === 'e-c2' && i % 5 === 4) return; att.push({ id: id('a'), employeeId: e, date: d, checkIn: '09:0' + (i % 6), checkOut: e === 'e-c1' && i === days.length - 1 ? '18:40' : '17:0' + (i % 4), location: '', note: '' }); });
  cos.forEach(([c, loc, avg], k) => {
    if (c === 'e-c2' && i % 5 === 4) return;
    for (let h = 0; h < 5; h++) {
      const aid = id('ap'), consult = h === 0 && i % 2 === 0;
      const st = h === 4 && i % 3 === 0 ? 'anulata' : 'finalizata';
      appts.push({ id: aid, date: d, time: String(9 + h * 2).padStart(2, '0') + ':00', endTime: String(10 + h * 2).padStart(2, '0') + ':00', location: loc, cosmeticianId: c, clientName: 'Clienta ' + n, clientId: 'cl-' + k + '-' + h, treatment: consult ? 'Consultație gratuită' : 'Lipo 640', status: st, amount: 0, createdAt: d + 'T07:00:00Z' });
      if (st === 'finalizata' && !consult) {
        const amt = Math.round(avg / 4 + (h - 2) * 20);
        const m = ['cash', 'card', 'card', 'cash_card'][h % 4];
        sales.push({ id: id('s'), source: 'incasare', employeeId: 'e-mgr', performedBy: c, appointmentId: aid, clientId: 'cl-' + k + '-' + (h - 1 < 0 ? 0 : 0), client: 'Clienta', date: d, location: loc, categories: ['corporale'], amount: amt, upsell: h === 1 && i % 2 === 0 ? 900 : 0, method: m, split: m === 'cash_card' ? { cash: Math.round(amt / 2), card: amt - Math.round(amt / 2) } : null, status: 'recorded', createdAt: d + 'T12:00:00Z' });
      }
    }
  });
  // leads
  ['Timișoara', 'Arad'].forEach((loc, k) => {
    const created = d + 'T' + String(8 + k * 3 + (i % 3)).padStart(2, '0') + ':1' + k + ':00Z';
    const mins = [2, 4, 12, 3, 40][i % 5];
    leads.push({ id: id('l'), name: 'Lead ' + n, phone: '07' + String(10000000 + n * 7919).slice(0, 8), source: 'facebook', createdBy: 'facebook-webhook', location: loc, stage: 'contactat', createdAt: created,
      activities: [{ id: id('ac'), type: 'created', at: created, author: '' }, { id: id('ac'), type: 'contact', at: new Date(Date.parse(created) + mins * 60e3).toISOString(), author: 'Ioana Proba' }] });
  });
});
ahead.forEach((d, i) => cos.forEach(([c, loc], k) => { for (let h = 0; h < 3 + (k === 0 ? 2 : 0); h++) appts.push({ id: id('ap'), date: d, time: String(9 + h * 2).padStart(2, '0') + ':00', endTime: String(10 + h * 2).padStart(2, '0') + ':00', location: loc, cosmeticianId: c, clientName: 'Viitoare ' + n, treatment: h === 0 ? 'Consultație gratuită' : 'Lipo 640', status: 'programata', package: h === 2, createdAt: '2026-11-12T08:00:00Z' }); }));
w('data/attendance.json', att); w('data/sales.json', sales); w('data/appointments.json', appts); w('data/leads.json', leads);
const wk = (on) => Object.fromEntries(['1', '2', '3', '4', '5', '6', '7'].map((k) => [k, { on: on && Number(k) <= 5, from: '09:00', to: '17:00' }]));
w('data/team-schedule.json', { weekly: { 'e-c1': { location: 'Timișoara', days: wk(true) }, 'e-c2': { location: 'Timișoara', days: wk(true) }, 'e-c3': { location: 'Arad', days: wk(true) } }, dates: {} });
w('data/time-adjust.json', [
  { id: 'adj1', employeeId: 'e-c1', attendanceId: 'x', date: '2026-11-13', minutes: 95, worked: 575, expected: 480, checkIn: '09:05', checkOut: '18:40', location: 'Timișoara', status: 'pending', createdAt: '2026-11-13T17:00:00Z' },
  { id: 'adj2', employeeId: 'e-mgr', attendanceId: 'y', date: '2026-11-12', minutes: -35, worked: 445, expected: 480, checkIn: '09:00', checkOut: '16:25', location: 'Timișoara', status: 'pending', createdAt: '2026-11-12T17:00:00Z' }]);
w('data/leave-requests.json', [
  { id: 'lv1', employeeId: 'e-c3', type: 'odihna', startDate: '2026-11-23', endDate: '2026-11-25', workDays: 3, reason: 'Vacanță', status: 'pending', requestedAt: '2026-11-14T09:00:00Z', decidedAt: '', decidedBy: '', rejectionNote: '', pdfBlobPath: '' },
  { id: 'lv2', employeeId: 'e-mgr', type: 'odihna', startDate: '2026-12-01', endDate: '2026-12-02', workDays: 2, reason: '', status: 'pending', requestedAt: '2026-11-14T09:00:00Z', decidedAt: '', decidedBy: '', rejectionNote: '', pdfBlobPath: '' }]);
const now = Date.now();
w('data/whatsapp-conversations.json', [
  { phone: '40711111111', clientName: 'Clientă A', location: 'Timișoara', unreadCount: 1, lastMessageAt: new Date(now - 3 * 3600e3).toISOString(), messages: [{ id: 'm1', direction: 'in', text: 'Bună, cât costă epilarea?', timestamp: new Date(now - 3 * 3600e3).toISOString() }] },
  { phone: '40722222222', clientName: 'Clientă B', location: 'Arad', unreadCount: 0, lastMessageAt: new Date(now - 2 * 3600e3).toISOString(), messages: [{ id: 'm2', direction: 'in', text: 'Mai aveți loc mâine?', timestamp: new Date(now - 5 * 3600e3).toISOString() }, { id: 'm3', direction: 'out', text: 'Da, la 10.', timestamp: new Date(now - 2 * 3600e3).toISOString() }] }]);
w('data/mypos-connection.json', { clientId: 'dev-client-id', clientSecret: 'dev-client-secret', devices: [{ tid: 'T1', serial: 's', model: 'Go 2', city: 'Timișoara' }, { tid: 'T2', serial: 's2', model: 'Go 2', city: 'Arad' }] });
const pays = []; days.concat(['2026-11-14']).forEach((d) => { for (let k = 0; k < 4; k++) pays.push({ id: id('p'), ref: '', tid: k % 2 ? 'T2' : 'T1', amount: 200 + k * 55, currency: 'RON', at: d + 'T1' + k + ':15:00.000Z', day: d, type: '001', pan: '42' + k + '1', src: 'api', cancelled: k === 3 && d === '2026-11-13' }); });
w('data/mypos-payments.json', { list: pays, syncedAt: new Date(now + 3600e3).toISOString(), coverFrom: '2026-09-01T00:00:00Z' });
// the online store's keys saved (myPOS's public test store ids; the keys are placeholders): Integrări → myPOS shows its status lines
w('data/mypos-checkout.json', { sid: '000000000000010', walletNumber: '61938166610', keyIndex: 1, privateKey: 'qa', myposCert: 'qa', live: true, savedAt: '2026-11-28T12:00:00Z', checkedAt: '2026-11-28T12:00:00Z', testPassedAt: '2026-11-28T12:30:00Z', walletAt: '' });
console.log('seeded', emps.length, att.length, sales.length, appts.length, leads.length);

})();

// 2. leads linked to bookings and payments, today's day, ads, the manager's notes, dues
(() => {
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const r = (p, d) => { try { return JSON.parse(fs.readFileSync(f(p), 'utf8')); } catch (e) { return d; } };
const w = (p, d) => fs.writeFileSync(f(p), JSON.stringify(d));
const leads = r('data/leads.json', []), appts = r('data/appointments.json', []), sales = r('data/sales.json', []);
let n = 9000; const id = (p) => p + '-' + (++n);
const ADS = { 'Timișoara': [['ad-t1', 'camp-t', 'TM Lipo 640 · 2 zone'], ['ad-t2', 'camp-t', 'TM Lipo 640 · 50+']], 'Arad': [['ad-a1', 'camp-a', 'AR Cavitație 1+1'], ['ad-a2', 'camp-a2', 'AR RF gușă']] };
const TODAY = process.env.TODAY || '2026-11-16';
const YDAY = new Date(Date.parse(TODAY + 'T12:00:00Z') - 864e5).toISOString().slice(0, 10);
const at = (d, h, m) => new Date(Date.parse(d + 'T00:00:00+02:00') + (h * 60 + (m || 0)) * 60e3).toISOString();
let k = 0;
leads.forEach((l) => {
  const ad = ADS[l.location][k++ % 2];
  l.forms = [{ adId: ad[0], campaignId: ad[1], ad: ad[2], at: l.createdAt }];
  l.interest = 'Lipo 640';
  const day = l.createdAt.slice(0, 10), next = new Date(Date.parse(day + 'T12:00:00Z') + 864e5).toISOString().slice(0, 10);
  if (k % 5 === 0) return; // not booked
  const cid = 'cl-l-' + l.id, aid = id('ap');
  const came = k % 4 !== 0;
  appts.push({ id: aid, date: next, time: '15:00', endTime: '15:30', location: l.location, cosmeticianId: l.location === 'Arad' ? 'e-c3' : (k % 2 ? 'e-c1' : 'e-c2'), clientName: 'Clienta L' + k, clientId: cid, clientPhone: l.phone,
    treatment: 'Consultație gratuită', status: next >= TODAY ? 'confirmata' : came ? 'finalizata' : 'anulata', amount: 0, leadId: l.id, createdAt: new Date(Date.parse(l.createdAt) + 20 * 60e3).toISOString(), createdBy: 'e-mgr' });
  l.appointmentId = aid; l.clientId = cid;
  if (came && next < TODAY && k % 3 !== 0) {
    const amt = 900 + (k % 4) * 300, m = ['cash', 'card', 'transfer', 'cash_card'][k % 4];
    sales.push({ id: id('s'), source: 'incasare', employeeId: 'e-mgr', performedBy: l.location === 'Arad' ? 'e-c3' : 'e-c1', appointmentId: aid, clientId: cid, client: 'Clienta L' + k, date: next, location: l.location, amount: amt, upsell: amt * 2, method: m,
      split: m === 'cash_card' ? { cash: amt / 2, card: amt / 2 } : null, status: 'recorded', createdAt: next + 'T14:00:00Z', treatment: 'Lipo 640' });
  }
});
// today: a busy Sunday at both clinics
const hours = [9, 10, 11, 12, 13, 14, 16, 17];
['Timișoara', 'Arad'].forEach((loc, li) => hours.forEach((h, i) => {
  const st = i < 3 ? 'finalizata' : i === 3 ? 'programata' : i === 4 ? 'anulata' : i % 2 ? 'confirmata' : 'programata';
  const aid = id('ap');
  appts.push({ id: aid, date: TODAY, time: String(h).padStart(2, '0') + ':00', endTime: String(h).padStart(2, '0') + ':45', location: loc, cosmeticianId: loc === 'Arad' ? 'e-c3' : i % 2 ? 'e-c1' : 'e-c2', clientName: 'Azi ' + i,
    clientId: 'cl-t-' + li + i, treatment: i % 3 ? 'Lipo 640' : 'Consultație gratuită', status: st, amount: 0, createdAt: '2026-11-12T08:00:00Z' });
  if (st === 'finalizata' && i % 3) sales.push({ id: id('s'), source: 'incasare', employeeId: 'e-mgr', performedBy: loc === 'Arad' ? 'e-c3' : 'e-c1', appointmentId: aid, clientId: 'cl-t-' + li + i, client: 'Azi', date: TODAY, location: loc,
    amount: 450 + i * 100, upsell: i === 1 ? 2400 : 0, method: i === 1 ? 'card' : 'cash', status: 'recorded', createdAt: at(TODAY, h, 50), treatment: 'Lipo 640' });
}));
// today's leads came in the past (never after the harness's clock: a lead „in 2 hours” counts nowhere), in the first
// column of the Pipeline (lead_nou, as the real ones), with a mobile number written as the desk writes it (07…)
['Timișoara', 'Arad', 'Timișoara'].forEach((loc, i) => {
  const c = new Date(Math.min(Date.parse(at(TODAY, 9 + i * 2, 5)), Date.now() - (3 - i) * 25 * 60e3)).toISOString(), ad = ADS[loc][i % 2];
  leads.push({ id: id('l'), name: 'Lead azi ' + i, phone: '07' + String(45000000 + i * 3719).padStart(8, '0'), source: 'facebook', createdBy: 'facebook-webhook', location: loc, stage: 'lead_nou', createdAt: c, interest: 'Lipo 640',
    forms: [{ adId: ad[0], campaignId: ad[1], ad: ad[2], at: c }],
    activities: [{ id: id('ac'), type: 'created', at: c, author: '' }].concat(i < 2 ? [{ id: id('ac'), type: 'contact', at: new Date(Date.parse(c) + (i ? 14 : 3) * 60e3).toISOString(), author: 'Ioana Proba' }] : []) });
});
// yesterday (Saturday): a few payments and leads, so „Azi” has something to compare with
['Timișoara', 'Arad'].forEach((loc, li) => [10, 12, 15].forEach((h, i) => sales.push({ id: id('s'), source: 'incasare', employeeId: 'e-mgr', performedBy: loc === 'Arad' ? 'e-c3' : 'e-c2', clientId: 'cl-y' + li + i, client: 'Ieri', date: YDAY, location: loc,
  amount: 380 + i * 90, upsell: 0, method: 'card', status: 'recorded', createdAt: at(YDAY, h, 20), treatment: 'Lipo 640' })));
// the spellings and gaps of real data: payments without a clinic (their visit has one), without diacritics, a lead in lower
// case, cancellations made ahead of today and one after its hour (a no-show)
sales.forEach((x, i) => { if (i % 7 === 0) x.location = ''; else if (i % 11 === 0 && x.location === 'Timișoara') x.location = 'Timisoara'; });
leads.forEach((x, i) => { if (i % 6 === 0 && x.location === 'Timișoara') x.location = 'timisoara'; });
['Timișoara', 'Arad'].forEach((loc) => [8, 18].forEach((h, i) => appts.push({ id: id('ap'), date: TODAY, time: String(h).padStart(2, '0') + ':00', endTime: String(h).padStart(2, '0') + ':30', location: loc, cosmeticianId: loc === 'Arad' ? 'e-c3' : 'e-c1',
  clientName: 'Anulată', clientId: 'cl-x' + loc + i, treatment: 'Lipo 640', status: 'anulata', createdAt: '2026-11-10T08:00:00Z', updatedAt: i ? at(YDAY, 15) : at(TODAY, 9) })));
// filler for timing
const S = Number(process.env.SCALE || 0);
const clients = r('data/clients.json', []);
for (let i = 0; i < S; i++) {
  const d = new Date(Date.parse('2026-10-17T10:00:00Z') + (i % 29) * 864e5).toISOString();
  leads.push({ id: id('l'), name: 'F' + i, phone: '07' + String(20000000 + i), source: i % 3 ? 'facebook' : 'site', createdBy: i % 3 ? 'facebook-webhook' : 'site-form', location: i % 2 ? 'Arad' : 'Timișoara', createdAt: d, activities: [{ type: 'created', at: d, author: '' }, { type: 'contact', at: new Date(Date.parse(d) + 600e3).toISOString(), author: 'Ana Proba' }] });
  clients.push({ id: 'cf-' + i, name: 'C' + i, phone: '07' + String(30000000 + i) });
  if (i % 2) appts.push({ id: id('ap'), date: d.slice(0, 10), time: '10:00', location: i % 4 === 1 ? 'Arad' : 'Timișoara', clientId: 'cf-' + i, treatment: 'Lipo', status: 'finalizata', createdAt: d });
  if (i % 3 === 0) sales.push({ id: id('s'), source: 'incasare', clientId: 'cf-' + i, date: d.slice(0, 10), location: i % 2 ? 'Arad' : 'Timișoara', amount: 300, upsell: 0, method: 'cash', createdAt: d, performedBy: 'e-c1' });
}
for (let i = 0; i < S * 3; i++) clients.push({ id: 'cx-' + i, name: 'X' + i, phone: '07' + String(40000000 + i) });
w('data/clients.json', clients);
w('data/leads.json', leads); w('data/appointments.json', appts); w('data/sales.json', sales);
w('data/fb-connection.json', { pageId: 'p1', pageAccessToken: 'dev-page', userToken: 'dev-user', adAccountId: 'act_dev' });
const now = Date.now();
w('data/manager-feedback.json', [{ id: 'fb1', at: new Date(now - 5 * 3600e3).toISOString(), by: 'e-mgr', byName: 'Ioana Proba', city: 'Arad', level: 'putin_putine', details: 'Calendarul de joi și vineri e gol după prânz.', context: {} }]);
w('data/day-closes.json', [
  { id: 'c0', at: '2026-11-13T17:30:00Z', by: 'e-mgr', byName: 'Ioana Proba', city: 'Timișoara', date: '2026-11-13', cashCounted: 800, cashDiff: 0, cardDiff: 0, cashFate: 'ridicare', deposited: 0 },
  { id: 'c1', at: '2026-11-14T17:30:00Z', by: 'e-mgr', byName: 'Ioana Proba', city: 'Timișoara', date: '2026-11-14', cashCounted: 760, cashDiff: -40, cardDiff: 0, cashFate: 'depus', deposited: 760 },
  { id: 'c2', at: '2026-11-13T17:40:00Z', by: 'e-mgr', byName: 'Ioana Proba', city: 'Arad', date: '2026-11-13', cashCounted: 500, cashDiff: 0, cardDiff: 0, cashFate: 'ridicare', deposited: 0 }]);
w('data/manager-reports.json', [{ id: 'r1', at: new Date(now - 2 * 3600e3).toISOString(), by: 'e-mgr', byName: 'Ioana Proba', week: '2026-11-09', to: '2026-11-15', numbers: {}, notes: 'Săptămână bună.', problems: 'Recepția Arad a lipsit o zi.' }]);
w('data/client-dues.json', [
  { id: 'd1', clientId: 'cl-l-x', client: 'Clienta', what: 'Pachet Lipo', location: 'Timișoara', total: 3600, paid: 1200, payments: [], createdAt: '2026-11-05T10:00:00Z', closedAt: null },
  { id: 'd2', clientId: 'cl-l-y', client: 'Clienta', what: 'Pachet RF', location: 'Arad', total: 2400, paid: 800, payments: [], createdAt: '2026-11-08T10:00:00Z', closedAt: null },
  { id: 'd3', clientId: 'cl-l-z', client: 'Clienta', what: 'Pachet', location: 'Timișoara', total: 1800, paid: 1800, payments: [], createdAt: '2026-11-02T10:00:00Z', closedAt: '2026-11-09T10:00:00Z' }]);
try { fs.unlinkSync(f('data/ads-cache/kpi-daily.json')); } catch (e) {}
console.log('seed2', leads.length, appts.length, sales.length, clients.length);

})();

// 3. the long values
(() => {
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const r = (p, d) => { try { return JSON.parse(fs.readFileSync(f(p), 'utf8')); } catch (e) { return d; } };
const w = (p, d) => fs.writeFileSync(f(p), JSON.stringify(d));
const names = { 'e-adm': 'Admin Test', 'e-mgr': 'Ioana-Alexandra Constantinescu-Popovici', 'e-rec': 'Ana-Maria Teodorescu-Dumitrescu', 'e-c1': 'Maria-Magdalena Ionescu-Brătianu', 'e-c2': 'Elena Proba', 'e-c3': 'Dana-Cristina Vlădescu-Marinescu', 'e-mgr2': 'Bianca Proba' };
const emps = r('data/employees.json', []);
emps.forEach((e) => { e.name = names[e.id] || e.name; e.netSalary = e.id === 'e-mgr' ? 12345 : e.id === 'e-c1' ? 123456 : 3000; if (e.role === 'manager') { e.roleSince = '2026-11-16'; e.prevRole = 'receptie'; } });
w('data/employees.json', emps);
const sales = r('data/sales.json', []);
sales.forEach((s, i) => { if (i % 7 === 0) s.amount = 123456; if (i % 5 === 0) s.client = 'Clienta Alexandrina-Gabriela Popescu-Dumitrescu'; });
w('data/sales.json', sales);
const appts = r('data/appointments.json', []);
appts.forEach((a, i) => { if (i % 4 === 0) a.clientName = 'Alexandrina-Gabriela Popescu-Dumitrescu'; if (i % 6 === 0) a.treatment = 'Lipo 640 + Cavitație + Radiofrecvență abdomen și coapse'; });
w('data/appointments.json', appts);
const leads = r('data/leads.json', []);
leads.forEach((l, i) => { if (i % 3 === 0) l.name = 'Alexandrina-Gabriela Popescu-Dumitrescu'; });
w('data/leads.json', leads);
const cl = r('data/clients.json', []);
cl.forEach((c) => { c.name = 'Clientă Alexandrina-Gabriela Popescu-Dumitrescu ' + c.name.slice(-1); });
w('data/clients.json', cl);
console.log('long values seeded', emps.length, sales.length, appts.length, leads.length);

})();

// 4. the commission on the money received and the refunds (16.11): a package paid half now and half later (approved), one
// still waiting, a refund of part of a payment and a whole-package refund, so Încasări and Salariu show their lines. The
// payments that start a package carry its value (packageTotal), as the real ones do
(() => {
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const r = (p, d) => { try { return JSON.parse(fs.readFileSync(f(p), 'utf8')); } catch (e) { return d; } };
const w = (p, d) => fs.writeFileSync(f(p), JSON.stringify(d));
const sales = r('data/sales.json', []), dues = r('data/client-dues.json', []);
const T = '2026-11-', at = (d, h) => T + d + 'T' + String(h).padStart(2, '0') + ':00:00Z';
const pay = (id, d, amount, o) => Object.assign({ id, source: 'incasare', employeeId: 'e-mgr', performedBy: 'e-c1', clientId: 'cl-pk-' + id, client: 'Clienta Pachet', date: T + d, location: 'Timișoara', categories: ['corporale'], treatment: 'Lipo 640', amount, upsell: 0, method: 'card', status: 'recorded', commission: 0, createdAt: at(d, 10) }, o || {});
const up = (id, sale, d, amount, status, what) => ({ id, source: 'comision', origin: 'upsell', incasareId: sale, employeeId: 'e-c1', date: T + d, categories: ['corporale'], treatment: 'Upsell · ' + what, amount, status, commission: Math.round(amount * 4) / 100, client: 'Clienta Pachet', createdAt: at(d, 10), decidedAt: status === 'approved' ? at(d, 12) : null });
// 1.000 package: 500 on the 3rd, 500 on the 10th
sales.push(pay('pk1', '03', 500, { upsell: 1000, packageTotal: 1000, upsellWhat: 'Pachet 10 ședințe Lipo', parts: { session: 0, upsell: 500, due: 0 } }), up('pk1-u', 'pk1', '03', 1000, 'approved', 'Pachet 10 ședințe Lipo'));
sales.push(pay('pk1b', '10', 500, { clientId: 'cl-pk-pk1', dueId: 'pkd1', toDue: 500, parts: { session: 0, upsell: 0, due: 500 } }));
dues.push({ id: 'pkd1', clientId: 'cl-pk-pk1', client: 'Clienta Pachet', what: 'Pachet 10 ședințe Lipo', location: 'Timișoara', total: 1000, paid: 1000, saleId: 'pk1', payments: [{ saleId: 'pk1', amount: 500, at: at('03', 10) }, { saleId: 'pk1b', amount: 500, at: at('10', 10) }], createdAt: at('03', 10), closedAt: at('10', 10) });
// 2.400 package: 800 paid, the rest to come; part of it refunded (300), not closed: the value stays, 1.900 to come
sales.push(pay('pk2', '11', 800, { upsell: 2400, packageTotal: 2400, upsellWhat: 'Pachet RF abdomen', parts: { session: 0, upsell: 800, due: 0 } }), up('pk2-u', 'pk2', '11', 2400, 'approved', 'Pachet RF abdomen'));
sales.push(pay('pk2-r', '14', -300, { kind: 'refund', refundOf: 'pk2', scope: 'payment', clientId: 'cl-pk-pk2', treatment: 'Rambursare · Pachet RF abdomen', reason: 'o zonă mai puțin', from: [{ saleId: 'pk2', key: 'd:pkd2', dueId: 'pkd2', upsellId: 'pk2-u', lei: 300 }], dues: [{ dueId: 'pkd2', lei: 300, cut: 0 }], restCut: [], whole: false, method: 'cash', createdAt: at('14', 15) }));
dues.push({ id: 'pkd2', clientId: 'cl-pk-pk2', client: 'Clienta Pachet', what: 'Pachet RF abdomen', location: 'Timișoara', total: 2400, paid: 500, saleId: 'pk2', payments: [{ saleId: 'pk2', amount: 800, at: at('11', 10) }, { saleId: 'pk2-r', amount: -300, at: at('14', 15), refund: true }], createdAt: at('11', 10), closedAt: null });
// still waiting for approval: 1.500, 600 paid
sales.push(pay('pk3', '13', 600, { upsell: 1500, packageTotal: 1500, upsellWhat: 'Pachet facial', parts: { session: 0, upsell: 600, due: 0 } }), up('pk3-u', 'pk3', '13', 1500, 'pending', 'Pachet facial'));
dues.push({ id: 'pkd3', clientId: 'cl-pk-pk3', client: 'Clienta Pachet', what: 'Pachet facial', location: 'Timișoara', total: 1500, paid: 600, saleId: 'pk3', payments: [{ saleId: 'pk3', amount: 600, at: at('13', 10) }], createdAt: at('13', 10), closedAt: null });
w('data/sales.json', sales); w('data/client-dues.json', dues);
console.log('commission and refunds seeded');
})();

// 5. pontaj to fix (16.11): a day with no departure, a request from a cosmetician, so Condică → De rezolvat has rows
(() => {
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const r = (p, d) => { try { return JSON.parse(fs.readFileSync(f(p), 'utf8')); } catch (e) { return d; } };
const w = (p, d) => fs.writeFileSync(f(p), JSON.stringify(d));
const att = r('data/attendance.json', []);
const x = att.find((a) => a.employeeId === 'e-c3' && a.date === '2026-11-13');
if (x) x.checkOut = null;
w('data/attendance.json', att);
w('data/attendance-requests.json', [{ id: 'rq1', employeeId: 'e-c1', date: '2026-11-12', checkIn: '08:45', checkOut: null, note: 'Am venit mai devreme, am uitat să pontez la timp', status: 'pending', at: '2026-11-12T17:30:00Z' }]);
console.log('pontaj to fix seeded');
})();

// 6. the „Transformarea 360” campaign (Admin → Campanie TRANSFORMARE): a frozen list, two steps sent, people who answered
// (long names, every status), so the section is drawn full
(() => {
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const w = (p, d) => fs.writeFileSync(f(p), JSON.stringify(d));
const names = ['Maria-Magdalena Constantinescu-Ionescu', 'Ana Proba', 'Elena Lungu-Teodorescu', 'Ioana Proba', 'Cristina Popa', 'Andreea Marinescu-Vasilescu', 'Diana Proba', 'Roxana Ilie'];
const aud = [];
for (let i = 0; i < 40; i++) { const k = String(722000100 + i); aud.push({ k, to: '40' + k, phone: '0' + k, name: names[i % names.length], fn: names[i % names.length].split(/[\s-]/)[0], city: i % 3 ? 'Timișoara' : 'Arad', seg: i % 2 ? 'client' : 'lead' }); }
w('fc360/audience.json', aud);
const sent = (n) => { const m = {}; aud.slice(0, n).forEach((p, i) => { m[p.k] = i % 13 === 5 ? { e: 'numărul nu are WhatsApp', code: 131026, at: '2026-11-22T18:01:00Z', c: p.city } : { w: 'wamid.' + p.k + '.' + n, at: '2026-11-22T18:01:00Z', c: p.city }; }); return m; };
w('fc360/sent/1.json', sent(40)); w('fc360/sent/2.json', sent(32));
w('fc360/state.json', { armed: true, paused: false, frozenAt: '2026-11-22T18:00:10Z', testPhone: '', media: {}, steps: { 1: { startedAt: '2026-11-22T18:00:10Z', doneAt: '2026-11-22T18:09:00Z', sent: 37, failed: 3 }, 2: { startedAt: '2026-11-23T08:00:10Z', sent: 30, failed: 2, note: 'Timișoara: Meta a refuzat (cod 131048: limita zilnică a numărului)' }, 3: { skipped: 'a trecut ora' } },
  log: [{ at: '2026-11-22T18:00:10Z', text: 'Transformarea 360: lista s-a fixat, 40 persoane.' }, { at: '2026-11-22T18:09:00Z', text: 'Transformarea 360 · Teaser: trimis la toată lista.' }] });
const st = ['call', 'consult', 'came', 'paid', 'paid', 'no', 'call', 'paid'];
const people = {};
aud.slice(0, 16).forEach((p, i) => { people[p.k] = { k: p.k, phone: p.phone, name: p.name, city: p.city, src: 'wa', interested: i % 4 !== 3, optout: i === 15, status: i === 15 ? undefined : st[i % st.length], plan: i % 2 ? 'monthly' : 'full', paidAt: st[i % st.length] === 'paid' ? '2026-11-23T1' + (i % 10) + ':00:00Z' : undefined, consultAt: i % 8 === 1 ? '2026-11-25T17:30' : '',
  replies: [{ id: 'm' + i, at: '2026-11-23T08:1' + (i % 10) + ':00Z', step: '2', kind: i === 15 ? 'stop' : i % 4 === 3 ? 'text' : 'yes', text: i % 4 === 3 ? 'Bună ziua, se poate plăti și în rate lunare la Arad sau doar integral? Mulțumesc frumos!' : i === 15 ? 'Nu mă interesează' : 'DA' }] }; });
w('fc360/people.json', { people });
console.log('Transformarea 360 seeded');
})();

// 7. „Cardul de Sărbători” followed as a campaign (Admin → Campanii → Cardul de Sărbători): a list of 60 sent 6 hours ago,
// Meta's statuses, answers (a button, words, a stop), the site's campaign funnel, card orders of every kind
(() => {
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const w = (p, d) => fs.writeFileSync(f(p), typeof d === 'string' ? d : JSON.stringify(d));
const now = Date.now(), t0 = now - 6 * 3600e3, iso = (ms) => new Date(ms).toISOString();
const names = ['Maria-Magdalena Constantinescu-Ionescu', 'Ana Proba', 'Elena Lungu-Teodorescu', 'Ioana Proba', 'Cristina Popa', 'Andreea Marinescu-Vasilescu'];
const list = []; for (let i = 0; i < 60; i++) { const k = String(733000100 + i); list.push(Object.assign({ k, to: '40' + k, city: i % 3 ? 'Timișoara' : 'Arad', fn: names[i % names.length].split(/[\s-]/)[0], seg: i >= 45 ? (i % 2 ? 'client2' : 'client-tr') : i >= 35 ? 'lead' : i % 5 ? 'client' : 'lead', score: 100, visits: i >= 35 && i < 45 ? 0 : 1 + (i % 4) },
  i >= 45 ? { batch: 3, paid: 1200 + i * 90, pre: 'card_sarbatori_490' } : i >= 35 ? { batch: 2, pre: 'card_sarbatori_290' } : {})); }
w('cardblast/state.json', { armed: true, list, pickedAt: iso(t0 - 900e3), doneAt: iso(t0 + 20 * 60e3), media: {}, note: '' });
const sent = {};
list.forEach((p, i) => { sent[p.k] = i % 17 === 4 ? { e: 'Meta a refuzat (cod 131026)', code: 131026, at: iso(t0 + i * 20e3), c: p.city } : Object.assign({ w: 'wamid.CS' + i, at: iso(t0 + i * 20e3 + (p.batch || 1) * 3600e3 - 3600e3), c: p.city }, p.pre ? { t: p.pre } : {}); });
// the client files and visits of some of them: the last visit, a booking ahead (the lot card, „programare” on her row)
const dday = (n) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(now + n * 864e5));
const cls = JSON.parse(fs.readFileSync(f('data/clients.json'), 'utf8')), aps = JSON.parse(fs.readFileSync(f('data/appointments.json'), 'utf8'));
list.forEach((p, i) => {
  if (p.seg === 'lead') return;
  const id = 'cl-cs-' + i; cls.push({ id, name: names[i % names.length], phone: '0' + p.k });
  aps.push({ id: 'ap-cs-' + i, date: dday(-[12, 45, 100, 200, 400][i % 5]), time: '10:00', location: p.city, clientId: id, clientName: names[i % names.length], treatment: 'Lipo 640', status: 'finalizata', createdAt: iso(now - 500 * 864e5) });
  if (i % 4 === 1) aps.push({ id: 'ap-cs-n' + i, date: dday(1 + (i % 6)), time: String(9 + (i % 8)).padStart(2, '0') + ':30', location: p.city, clientId: id, clientName: names[i % names.length], treatment: 'Radiofrecvență facială', status: 'programata', createdAt: iso(t0 - 864e5) });
});
w('data/clients.json', cls); w('data/appointments.json', aps);
w('cardblast/sent.json', sent);
w('cardblast/ev-since.txt', iso(t0 + 40 * 60e3));
const touch = (p, ms) => { const t = new Date(ms); fs.utimesSync(f(p), t, t); };
list.forEach((p, i) => {
  if (!sent[p.k].w) return;
  const sh = Date.parse(sent[p.k].at) - t0 - i * 20e3; // the lot's own hour
  if (i % 11 !== 7) { w('cardblast/ev/delivered/wamid.CS' + i, p.k + '||'); touch('cardblast/ev/delivered/wamid.CS' + i, t0 + sh + i * 20e3 + 4e3); }
  if (i % 11 === 7 && i % 2) { w('cardblast/ev/failed/wamid.CS' + i, p.k + '|131049|'); }
  if (i % 3 !== 2 && i % 11 !== 7) { w('cardblast/ev/read/wamid.CS' + i, p.k + '||'); touch('cardblast/ev/read/wamid.CS' + i, Math.min(now - 60e3, t0 + sh + (i % 6) * 3600e3 + 600e3)); }
});
const said = [['tap', 'Rezerv în clinică'], ['text', 'Bună ziua, cardul de 490 se poate folosi și pentru epilare la Arad sau doar la Timișoara? Mulțumesc!'], ['tap', 'Rezerv în clinică'], ['stop', 'Stop'], ['tap', 'Rezerv în clinică'], ['text', 'Îl iau cadou pentru mama 🤍']];
said.forEach(([kind, text], j) => { const i = j * 5 + 1; w('cardblast/in/wamid.IN' + j, { k: list[i].k, kind, text, at: iso(t0 + (j + 1) * 1800e3), ctx: 1 }); });
// the site: today's funnel document gets the campaign's and the card page's segments
const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(now));
const hh = (ms) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', hour: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
const hours = (n) => { const o = {}; for (let i = 0; i < 6; i++) { const h = hh(t0 + i * 3600e3); o[h] = (o[h] || 0) + Math.max(0, Math.round(n * [0.35, 0.25, 0.15, 0.1, 0.1, 0.05][i])); } return o; };
w('data/site/funnel-' + day + '.json', { v: 1, s: {}, f: { whatsapp: { visit: 31, cta: 12, open: 11, start: 6, lead: 2, pay: 3 } }, k: {
  'c:card-sarbatori:m': { visit: 27, seen: 25, buy: 9, pay: 3, res: 5, rsent: 2, h: hours(27) }, 'c:card-sarbatori:d': { visit: 4, seen: 4, buy: 2, pay: 1, res: 0, rsent: 0, h: hours(4) },
  'p:card:m': { visit: 88, seen: 80, buy: 21, pay: 6, res: 9, rsent: 4, h: hours(88) }, 'p:card:d': { visit: 19, seen: 18, buy: 5, pay: 2, res: 1, rsent: 1, h: hours(19) } },
  // three people who came with their personal link (api/_lib/card-blast.js tokenOf)
  t: Object.fromEntries([[1, ['visit', 'seen', 'buy', 'pay']], [10, ['visit', 'seen', 'buy', 'pay']], [2, ['visit', 'seen', 'res']]].map(([i, steps]) => [
    require('crypto').createHmac('sha256', String(process.env.PORTAL_SECRET) + '|cs-link').update(list[i].k).digest('base64url').slice(0, 10),
    Object.fromEntries(steps.map((x, j) => [x, t0 + (i + 1) * 1500e3 - (steps.length - j) * 40e3]))])) });
// card orders: from the list (paid online, paid in the clinic, waiting, expired), from the link with another phone, others
const ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile', pc = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)';
const link = 'https://www.centrul360.com/card-sarbatori?utm_source=whatsapp&utm_campaign=card-sarbatori';
let n = 0;
const o = (x) => Object.assign({ id: 'cs-seed-' + (++n), qty: 1, via: 'site', forWho: 'eu', recipient: '', name: 'Clienta Proba ' + n, cards: [{ code: '', recipient: '' }] }, x);
const credit = { 290: 500, 490: 1000, 990: 2500 };
const ord = (i, tier, pay, status, mins, extra) => o(Object.assign({ created: iso(t0 + (i + 1) * 1500e3), phone: i == null ? '07220009' + String(n).padStart(2, '0') : '0' + list[i].k, city: i == null ? 'Arad' : list[i].city, tier, amount: tier, credit: credit[tier], pay, status,
  paidVia: status === 'platit' ? (pay === 'online' ? 'online' : 'clinica') : '', paidAt: status === 'platit' ? iso(t0 + ((i || 0) + 1) * 1500e3 + mins * 60e3) : '', page: link, track: { utm_source: 'whatsapp', utm_campaign: 'card-sarbatori', ua } }, extra || {}));
w('data/card-sarbatori.json', [
  ord(1, 990, 'online', 'platit', 9, { trail: [['created', 0], ['to_paylink', 0], ['paid', 9, 'auto'], ['ask_name', 10, 'ok'], ['named', 14], ['card_sent', 14, 'ok']].map(([ev, m, note]) => Object.assign({ at: iso(t0 + 2 * 1500e3 + m * 60e3), ev }, note ? { note } : {})) }), ord(4, 490, 'online', 'platit', 23), ord(6, 990, 'clinica', 'platit', 140, { qty: 2, amount: 1980, credit: 5000 }), ord(10, 290, 'online', 'asteptare', 0, { created: iso(now - 25 * 60e3) }),
  ord(12, 990, 'online', 'asteptare', 0, { trail: [['created', 0], ['to_paylink', 0], ['returned', 3], ['reason', 4, 'declined'], ['wa1', 35, 'ok'], ['expired', 120]].map(([ev, m, note]) => Object.assign({ at: iso(t0 + 13 * 1500e3 + m * 60e3), ev }, note ? { note } : {})) }), ord(16, 490, 'clinica', 'rezervat', 0, { track: { ua: pc } }), ord(21, 290, 'clinica', 'anulat', 0),
  ord(46, 490, 'clinica', 'rezervat', 0, { created: iso(now - 3600e3), via: 'whatsapp', page: '', track: {} }), ord(48, 490, 'clinica', 'lead', 0, { created: iso(now - 2400e3), via: 'whatsapp', page: '', track: {} }), ord(50, 490, 'clinica', 'platit', 90, { created: iso(now - 7200e3), paidAt: iso(now - 1800e3), via: 'whatsapp', page: '', track: {} }),
  ord(null, 990, 'online', 'platit', 14, { track: { utm_campaign: 'card-sarbatori', ua: pc } }),
  o({ created: iso(t0 - 2 * 86400e3), phone: '0722000777', city: 'Timișoara', tier: 990, amount: 990, credit: 2500, pay: 'online', status: 'platit', paidVia: 'online', paidAt: iso(t0 - 2 * 86400e3 + 600e3), page: 'https://www.centrul360.com/card-sarbatori', track: { utm_source: 'instagram', ua } }),
  o({ created: iso(t0 + 3 * 3600e3), phone: '0722000778', city: 'Arad', tier: 490, amount: 490, credit: 1000, pay: 'online', status: 'platit', paidVia: 'online', paidAt: iso(t0 + 3 * 3600e3 + 300e3), page: 'https://www.centrul360.com/card-sarbatori', track: { ua } }),
  // „Card rezervat, de încasat” (24.11): reservations to pay in the clinic, both clinics, a VIP and a long name
  o({ id: 'cs-seed-resv-vip', created: iso(now - 5 * 3600e3), name: 'Alexandra-Ioana Constantinescu-Bărbulescu', phone: '0722000781', city: 'Timișoara', tier: 9900, amount: 9900, credit: 30000, pay: 'clinica', status: 'rezervat', page: link, track: { ua } }),
  o({ id: 'cs-seed-resv-ar', created: iso(now - 40 * 60e3), name: 'Maria Popescu', phone: '0722000782', city: 'Arad', tier: 990, amount: 990, credit: 2500, pay: 'clinica', status: 'rezervat', page: link, track: { ua }, linkAt: iso(now - 10 * 60e3) }),
  o({ id: 'cs-seed-resv-ar2', created: iso(now - 26 * 3600e3), name: 'Card de Sărbători, fără nume', phone: '0722000783', city: 'Arad', tier: 490, amount: 490, credit: 1000, pay: 'clinica', status: 'rezervat', via: 'meta-form', page: '', track: {} }),
]);
// (cs-seed-resv-ar: her link went 10 minutes ago, „Link trimis” on her buttons: portal-cardlink.js)
console.log('Cardul de Sărbători campaign seeded');
})();

// 10. Pipeline's three tabs (23.11): Card de Sărbători leads (the Facebook form, the site, the desk) and job candidates,
// so Cliente · Angajări · Carduri de Sărbători each have something
(() => {
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const r = (p, d) => { try { return JSON.parse(fs.readFileSync(f(p), 'utf8')); } catch (e) { return d; } };
const w = (p, d) => fs.writeFileSync(f(p), JSON.stringify(d));
const leads = r('data/leads.json', []);
const now = Date.now(), iso = (m) => new Date(now - m * 60e3).toISOString();
const tiers = [['490', 1000], ['990', 2500], ['9900', 30000], ['490', 1000], ['990', 2500], ['', 0], ['490', 1000]];
tiers.forEach(([tier, credit], i) => {
  const at = iso(30 + i * 170), city = i % 2 ? 'Arad' : 'Timișoara', form = i < 4;
  leads.push({ id: 'l-card-' + i, name: 'Card Proba ' + (i + 1), phone: '07' + String(66000000 + i * 4111), source: form ? 'facebook' : i === 5 ? 'telefon' : 'site', createdBy: form ? 'facebook-webhook' : 'card-sarbatori',
    location: city, stage: i < 3 ? 'lead_nou' : i < 5 ? 'contactat' : 'programare_stabilita', createdAt: at, updatedAt: at, stageChangedAt: at, value: Number(tier) || 0,
    interest: form ? 'Cardul de Sărbători' + (tier ? ' · ' + tier + ' lei' : '') : 'Card de Sărbători',
    card: form ? { tier, credit, forWhom: i % 3 ? 'pentru mine' : 'cadou', city, at, from: 'formular' } : undefined,
    forms: form ? [{ id: '1134301339396504', name: 'Rezervă Cardul de Sărbători', ad: 'Card 990 · cadou', campaign: 'C360 Card de Sărbători', at, answers: [{ q: 'Ce card vrei?', a: tier + ' lei' }] }] : [],
    activities: [{ id: 'ac-card-' + i, type: 'created', at, author: '' }] });
});
w('data/leads.json', leads);
const cand = (i, name, status, loc, extra) => Object.assign({ id: 'cd-seed-' + i, at: iso(60 * (i + 1) * 7), name, phone: '07' + String(55000000 + i * 3001), status, job: 'Cosmeticiană', location: loc,
  answers: [{ q: 'Ai diplomă de cosmeticiană?', a: 'Da' }, { q: 'Câtă experiență ai?', a: ['Sub 1 an', '1-3 ani', 'Peste 3 ani'][i % 3] }, { q: 'Când poți începe?', a: 'Imediat' }] }, extra || {});
w('data/candidates.json', [cand(1, 'Candidată Proba Unu', 'nou', 'Timișoara'), cand(2, 'Candidată Proba Doi', 'nou', 'Timișoara'), cand(3, 'Candidată Proba Trei', 'cv', 'Timișoara', { cvFile: true }),
  cand(4, 'Candidată Proba Patru', 'sunat', 'Arad', { notes: [{ at: iso(300), by: 'Ioana Proba', text: 'Vine la interviu joi la 11.' }] }), cand(5, 'Candidată Proba Cinci', 'interviu', 'Timișoara'), cand(6, 'Candidată Proba Șase', 'respins', 'Arad')]);
console.log('Pipeline tabs seeded: card leads', tiers.length, '· candidates 6');
})();

// 11. Admin → Site → Comenzi și plăți (27.11): the site's orders in every state, long names and titles, big sums, a win-back
// message sent, a gift, an order with steps and a source (portal-site-orders.js)
(() => {
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const w = (p, d) => fs.writeFileSync(f(p), JSON.stringify(d));
const now = Date.now(), iso = (m) => new Date(now - m * 60e3).toISOString();
const fb = { tag: { source: 'facebook', medium: 'paid', campaign: 'C360 Site Timișoara Black Friday', content: 'Liposonix abdomen înainte după' }, land: '/oferte', at: iso(400) };
const L = [
  ['po1', 'Alexandra-Ioana Constantinescu-Bărbulescu', '0722000901', 'paid', 'shop', 'Comandă online: Liposonix Abdomen inferior, Red Sculpt Abdomen superior, HIFU corporal Coapse exterior', 2120, 4240, 'Timișoara', 30, { paidAt: iso(20), src: fb, gift: { name: 'Masaj facial clasic', at: iso(19) } }],
  ['po2', 'Maria Popescu', '0722000902', 'open', 'hold', 'Comandă online: HIFU facial Gușă', 145, 290, 'Arad', 50, { refusedAt: iso(45), trace: [{ at: iso(49), step: 'ua', code: 'ios-ig' }, { at: iso(48), step: 'tap', code: 'go' }], request: { code: 'X1', at: iso(48) }, leadId: 'l-card-0' }],
  ['po3', 'Ioana Marinescu', '0722000903', 'open', 'treatment', 'Tratament online: BioLifting Full Face', 380, 760, 'Timișoara', 90, { probable: { ref: 't', at: iso(80) } }],
  ['po4', 'Card de Sărbători, fără nume', '0722000904', 'expired', 'card', 'Card de Sărbători 990', 990, 990, 'Arad', 600, {}],
  ['po5', 'Elena Dumitrescu', '0722000905', 'open', 'shop', 'Comandă online: 40K Slim Abdomen', 160, 320, 'Timișoara', 10, {}],
  ['po6', 'Roxana Stoica', '0722000906', 'expired', 'shop', 'Comandă online: Red Sculpt Brațe', 300, 600, 'Timișoara', 1500, { failWhy: 'clinic' }],
  ['po7', 'Diana Georgescu', '0722000907', 'expired', 'offer', 'Ofertă: Transformare 360 în 90 de zile, Abdomen inferior', 2850, 5700, 'Timișoara', 2900, {}],
  // over 990 lei, paid in parts (28.11): the first of three paid, the rest not
  ['po8', 'Alexandra-Ioana Constantinescu-Bărbulescu', '0722000908', 'expired', 'shop', 'Comandă online: HIFU Full Face, Red Sculpt Abdomen inferior, 40K Slim Coapse exterior', 2120, 4240, 'Arad', 200,
    { failWhy: 'partial', partsPaid: 1, parts: [{ n: 1, amount: 707, paidAt: iso(180) }, { n: 2, amount: 707 }, { n: 3, amount: 706 }] }],
];
const idx = [], open = [];
L.forEach(([k, name, phone, status, kind, title, amount, full, city, ago, more]) => {
  const id = 'C360-qa' + k + 'x0';
  const o = Object.assign({ id, key: 'k' + k, kind, ref: 'r' + k, amount, full, title, city, name, phone, status, createdAt: iso(ago), paidAt: '', provider: 'requests', src: { tag: {}, at: iso(ago + 5) } }, more);
  w('data/pay/' + id + '.json', o);
  idx.push({ id, at: o.createdAt, kind });
  if (status === 'open') open.push({ id, at: o.createdAt });
});
w('data/pay-index.json', idx);
w('data/pay-open.json', open);
w('data/pay-winback.json', { sent: [{ p9: '722000907', id: 'C360-qapo7x0', at: iso(120), city: 'Timișoara', msgId: 'm', by: 'toate' }], failed: [], gifts: [{ p9: '722000901', id: 'C360-qapo1x0', at: iso(19) }] });
console.log('Site orders seeded:', L.length);
})();

// 12. Transit reclame (2.12): made-up ads waiting for the owner's yes (api/_lib/ads-transit.js), as code jobs with transit;
// qa/server.cjs adds them to ads-once's list in this harness only and records the publishing instead of calling Meta
// (qa-meta-calls.json). Waiting: one redone after a change he asked (long texts), a video in both cities, a budget change;
// decided: one on Meta, one sent back with a note, one rejected
(() => {
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const w = (p, d) => fs.writeFileSync(f(p), JSON.stringify(d));
const T = require('../api/_lib/ads-transit');
const now = Date.now(), iso = (m) => new Date(now - m * 60e3).toISOString();
const lead = (id, city, k, name, image, budget, text, headlines, why) => ({ id, transit: true, why, site: { cta: 'SIGN_UP', ages: [28, 64], placements: ['fb_feed', 'ig_feed'],
  campaigns: [{ name, adsetName: name, city, radiusKm: 7, budget, formId: k === 'tm' ? '1000000000000001' : '1000000000000002', ads: [{ name, image, text, headlines, description: 'O singură ședință' }] }] } });
const T1 = 'TIMIȘOARA! 📍 Căutăm 5 doamne din Timișoara care vor o bărbie și un gât mai definite până la sărbători, fără operație și fără ace.\n\n' +
  '✅ O singură ședință de HIFU, 10-15 minute, apoi te întorci la treburile tale\n✅ Plătești 190 lei în loc de 290, doar pentru primele 5 programări\n✅ 5,0 pe Google, din peste 300 de recenzii\n\n' +
  '⏰ Mai sunt locuri joi și vineri după-amiază.\n👉 Completează formularul și te sunăm noi, în aceeași zi.\n\nRezultatele diferă de la o persoană la alta.';
const jobs = [
  lead('qa-leads-b4-tm-2026-12-02', 'Timișoara', 'tm', 'C360 · TM · HIFU G · B4 Căutăm 5 doamne din Timișoara, bărbie și gât', 'lot28-w3-cautam-tm.jpg', 40, T1,
    ['CĂUTĂM 5 DOAMNE DIN TIMIȘOARA CARE VOR O BĂRBIE MAI DEFINITĂ 👉', 'DOAR 5 LOCURI LA 190 LEI ⏰💨', 'FĂRĂ ACE, FĂRĂ OPERAȚIE 👉'],
    'Cârligul „Căutăm” a adus leaduri ieftine; aceeași idee pe alt fundal, ca să vedem dacă ține și cu altă poză'),
  { id: 'qa-site-vsl-2026-12-02', transit: true, why: 'Video-ul cu clienta noastră (înainte și după) pe site, în ambele orașe: pe formular a adus programări',
    site: { pixelId: '1000000000', goal: 'purchase', cta: 'BOOK_NOW', ages: [28, 64], placements: ['fb_feed', 'ig_feed'], urlTags: 'c360_ad={{ad.id}}',
      pauseAfter: [{ campaignId: '1200000000000099', name: 'C360 · TM · VSL HIFU G · site, varianta veche cu numele foarte lung' }], // what its yes switches off at the end (on its cards)
      campaigns: [['Timișoara', 'TM', 'tm', 'timisoara'], ['Arad', 'AR', 'ar', 'arad']].map(([city, K, k, slug]) => ({ name: 'C360 · ' + K + ' · VSL HIFU G · site', adsetName: 'C360 · ' + K + ' · VSL HIFU G · site', utm: 'c360-' + k + '-vsl-site', city, budget: 50, radiusKm: 7,
        ads: [{ name: 'C360 · ' + K + ' · VSL HIFU G · site', video: { url: 'https://www.centrul360.com/brand_asset/ads/vsl29-a-' + k + '.mp4', thumb: 'https://www.centrul360.com/brand_asset/ads/vsl29-a-' + k + '.jpg' },
          path: 'tratament-hifu?zona=gusa&oras=' + slug, utmContent: 'vsl-gusa', text: (K === 'TM' ? 'TIMIȘOARA' : 'ARAD') + '! 📍 Liposucție pe gușă? Uite ce face o singură ședință de HIFU, pe o clientă de-a noastră.\n\n✅ Fără ace și fără operație\n✅ Îți alegi ora online, plătești pe site\n\n👉 Apasă pe „Rezervă”.\n\nRezultatele diferă de la o persoană la alta.',
          headlines: ['O SINGURĂ ȘEDINȚĂ, FĂRĂ ACE 👉', 'ÎȚI ALEGI ORA ONLINE ⏰💨', 'REZULTAT REAL, DIN CLINICĂ 👉'], description: 'Plătești online, îți alegi ziua' }] })) } },
  { id: 'qa-budget-lipo-2026-12-02', transit: true, why: 'Liposonix Timișoara aduce programări: mai mult buget; testul G1 din Arad n-a adus niciun lead, se oprește', actions: [
    { campaignId: '1200000000000001', name: 'C360 · TM · Liposonix · L2', daily: 60 },
    { campaignId: '1200000000000002', name: 'C360 · AR · HIFU G · G1 test fundal simplu, varianta cu numele foarte lung', status: 'PAUSED' }] },
  lead('qa-leads-n3-ar-2026-12-01', 'Arad', 'ar', 'C360 · AR · HIFU G · N3 Injecții', 'lot29-n1-injectii-ar.jpg', 35, 'ARAD! 📍 Injecții pentru gușă? Există o variantă fără ace.\n\n✅ HIFU, o singură ședință\n\n👉 Completează formularul.',
    ['FĂRĂ ACE 👉', 'O SINGURĂ ȘEDINȚĂ ⏰💨', 'TE SUNĂM NOI 👉'], 'N1 a adus cele mai ieftine leaduri din Arad'),
  lead('qa-leads-w4-tm-2026-12-01', 'Timișoara', 'tm', 'C360 · TM · HIFU G · W4 Copertă', 'lot28-w2-coperta-tm.jpg', 40, 'TIMIȘOARA! 📍 Coperta lunii: bărbia ta, mai definită.\n\n👉 Completează formularul.',
    ['COPERTA LUNII 👉', 'DOAR ÎN DECEMBRIE ⏰💨', 'TE SUNĂM NOI 👉'], 'Coperta W2 a mers bine la doamnele 50+'),
  lead('qa-leads-l3-ar-2026-12-01', 'Arad', 'ar', 'C360 · AR · Liposonix · L3', 'lot28-lipo-l1-ar.jpg', 30, 'ARAD! 📍 Talie mai definită fără efort.\n\n👉 Completează formularul.',
    ['FĂRĂ EFORT 👉', 'O SINGURĂ ȘEDINȚĂ ⏰💨', 'TE SUNĂM NOI 👉'], 'L1 a adus leaduri, dar scumpe'),
];
fs.writeFileSync(path.join(DATA, 'qa-ads-jobs.json'), JSON.stringify(jobs));
// the one on Meta: what ads-once wrote when it made it (its ad set as it was made)
const n3 = jobs[3].site.campaigns[0];
const once = { done: { [jobs[3].id]: iso(199) }, log: [{ job: jobs[3].id, at: iso(199), campaignId: 'qa-c0', campaignName: n3.name, adId: 'qa-a0', why: 'reclama ' + n3.name + ' publicată' }],
  site: { [jobs[3].id]: { [n3.name]: { campaignId: 'qa-c0', adsetId: 'qa-s0', set: T.setOf(n3, jobs[3].site), ads: { [n3.name]: 'qa-a0' } } } } };
// the fingerprints as the server makes them: the pictures and videos by their content (the site's files are this
// repository's, as qa/server.cjs serves them)
const REPO = path.join(__dirname, '..');
const local = (u) => { const m = String(u).match(/^https:\/\/www\.centrul360\.com\/(brand_asset\/[\w./%-]+)$/); const f = m && path.join(REPO, decodeURIComponent(m[1])); return f && fs.existsSync(f) ? T.hashOf(fs.readFileSync(f)) : ''; };
const ctx = { once, hash: local };
// the records: the redone one and the three decided (the video and the budget change get theirs at the first look)
const items = {};
const rec = (j, status, o) => T.proposalsOf(j, ctx).forEach((p) => { items[p.id] = Object.assign({ id: p.id, job: j.id, campaign: p.campaign, ad: p.ad, fp: p.fp, status, at: iso(1500), history: [] }, o || {}); });
rec(jobs[0], 'pending', { redone: iso(30), note: 'Prețul mai mare, în primul rând, și scoate „până la sărbători”', history: [{ at: iso(300), what: 'change', by: 'e-adm', byName: 'Admin' }, { at: iso(30), what: 'redone', from: 'change' }] });
rec(jobs[3], 'approved', { decidedAt: iso(200), by: 'e-adm', byName: 'Admin', note: '' });
rec(jobs[4], 'change', { decidedAt: iso(90), by: 'e-adm', byName: 'Admin', note: 'Altă poză, cu o doamnă de 50+, și titlul fără „lunii”' });
rec(jobs[5], 'rejected', { decidedAt: iso(60), by: 'e-adm', byName: 'Admin', note: '' });
w('data/ads-transit.json', { items });
w('data/ads-once.json', once);
try { fs.unlinkSync(path.join(DATA, 'qa-meta-calls.json')); } catch (e) { /* none */ }
console.log('Transit reclame seeded:', jobs.length, 'jobs,', Object.keys(items).length, 'records');
})();

// 13. Admin → Content (2.12): Transit (six waiting, one sent back), last week posted everywhere, this week planned
// (TikTok and YouTube automatic, Instagram and Facebook from the phone, one card to post now), the numbers, three
// „Cere content” asks (one in Transit, one with a long text) and two filming requests (one half filmed, with a
// reference picture and a link, one ready to edit). YouTube connected (its posts private until Google's check), TikTok's
// app saved but not connected. The covers are small PNGs drawn here: no real media.
(() => {
const zlib = require('zlib'), crypto = require('crypto');
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const w = (p, d) => fs.writeFileSync(f(p), Buffer.isBuffer(d) ? d : JSON.stringify(d));
const P = require('../api/_lib/content-plan');
const now = Date.now(), H = 3600e3, D = 864e5, iso = (ms) => new Date(ms).toISOString();
// a PNG: a vertical gradient with a soft light disc
const T = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const x of b) c = T[(c ^ x) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
function png(W, Hh, a, b) {
  const row = W * 3 + 1, raw = Buffer.alloc(row * Hh);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const t = y / Hh, d = Math.hypot(x - W / 2, y - Hh * 0.4) / (W * 0.45), l = d < 1 ? 70 * (1 - d) : 0;
    for (let k = 0; k < 3; k++) raw[y * row + 1 + x * 3 + k] = Math.min(255, Math.round(a[k] + (b[k] - a[k]) * t + l));
  }
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(Hh, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const COLORS = [[[214, 160, 122], [70, 40, 52]], [[120, 150, 190], [28, 34, 60]], [[190, 120, 150], [60, 24, 44]], [[140, 180, 150], [22, 48, 40]], [[226, 190, 120], [84, 52, 30]], [[170, 140, 210], [40, 30, 70]], [[110, 170, 190], [20, 50, 62]], [[220, 140, 110], [74, 32, 30]]];
// (the one-time change of 2.12 already made: the maximum per network, production paused; content.js ONCE)
const st = { on: true, nets: { tt: true, yt: true, ig: true, fb: true }, modes: { tt: 'auto', yt: 'auto', ig: 'app', fb: 'app' }, startWeek: '2026-11-16', applied: { 'max-2026-12-02': new Date(now).toISOString() } };
w('data/content/settings.json', st);
const S = P.settingsOf(st);
const week = P.weekOf(now), prev = P.addDays(week, -7), next = P.addDays(week, 7);
const TOPICS = [['Cazuri', 'Gușa, după o ședință de HIFU', 'Ce s-a schimbat la gât în trei luni'], ['Ce nu-ți spune nimeni', 'Ce simți, de fapt, la Red Sculpt', 'Căldura vine în valuri, ca o saună mică'],
  ['Întrebarea zilei', 'Cât durează o ședință 40K Slim', 'Mai puțin decât pauza de prânz'], ['Unde se duce, de fapt', 'Ce se întâmplă cu grăsimea după Liposonix, pas cu pas, explicat simplu pentru oricine', 'Nu dispare peste noapte'],
  ['Experimentul', 'O săptămână cu BioLifting', 'Am pus o colegă să țină un jurnal'], ['Top 3', 'Trei lucruri de știut înainte de epilare', 'Al doilea îl uită toată lumea'], ['Nuki', 'Nuki pregătește bradul', 'Luminițele, iar încurcate'],
  ['Ce se întâmplă de fapt', 'Burta după sarcină', 'Pielea are nevoie de timp'], ['Cazuri', 'Brațele, înainte și după Red Sculpt', 'Fără ace, fără pauză'], ['Întrebarea zilei', 'Doare HIFU?', 'Răspunsul cinstit'],
  ['Ce nu-ți spune nimeni', 'Ce mănânci înainte de ședință', 'Apa contează mai mult decât crezi'], ['Top 3', 'Trei semne că pielea are nevoie de hidratare', 'Primul e cel mai ușor de ratat']];
const cap = (t, h) => ({ tt: h + ' 🤍 #centrul360 #timisoara #arad', yt: t + ' #shorts', ig: h + '.\n\nSalvează-l ca să-l ai la îndemână și trimite-l unei prietene.\n\n#centrul360 #timisoara #arad', fb: h + '. Tu ce ai vrea să afli despre asta? Spune-ne în comentarii.' });
let n = 0;
const items = [];
function item(o) {
  const i = n++, id = crypto.randomUUID(), [rubric, topic, hook] = TOPICS[i % TOPICS.length], [a, b] = COLORS[i % COLORS.length];
  const photos = o.kind === 'carousel', files = [];
  if (photos) for (let k = 1; k <= 3; k++) { const buf = png(216, 270, COLORS[(i + k) % COLORS.length][0], b); w('content/' + id + '/0' + k + '.png', buf); files.push({ name: '0' + k + '.png', path: 'content/' + id + '/0' + k + '.png', mime: 'image/png', size: buf.length, w: 216, h: 270, v: 'qa' + k }); }
  else { const buf = png(180, 320, a, b); w('content/' + id + '/cover.png', buf); files.push({ name: 'cover.png', path: 'content/' + id + '/cover.png', mime: 'image/png', size: buf.length, w: 180, h: 320, v: 'qa' }); }
  const it = Object.assign({ id, kind: 'reel', rubric, topic, keyword: '', caption: '', captions: cap(topic, hook), hook, hookType: ['intrebare', 'socant', 'cifra', 'pov'][i % 4], review: 'pending', redoNote: '',
    files, cover: files[0].name, state: 'ready', createdAt: iso(now - 9 * D + i * H), readyAt: iso(now - 9 * D + i * H + 600e3), plan: [], stats: {} }, o);
  items.push(it);
  return it;
}
// last week: approved and posted on every network of its kind, at the networks' times, with numbers
const posted = (it, day, i) => {
  const nets = P.netsFor(it.kind);
  it.plan = nets.map((net, j) => {
    const d = P.addDays(day, (j * 2 + i) % 7), kind = P.kindOn(it, net), at = P.atRo(d, kind === 'reel' ? S.times[net][0] : S.photoTime[net] || S.times[net][0]);
    const app = S.modes[net] === 'app';
    const e = { net, kind, slot: 0, at: iso(at), state: 'posted', postedAt: iso(at + 60e3), postId: 'qa' + i + net, url: net === 'tt' ? 'https://www.tiktok.com/@centrul360/video/7' + i : net === 'yt' ? 'https://youtube.com/shorts/qa' + i : '' };
    if (app) Object.assign(e, { manual: true, markedAt: e.postedAt, match: { state: 'matched', how: 'time+text', at: e.postedAt } });
    const v = 900 + ((i * 7 + j * 13) % 11) * 1530;
    it.stats[net] = { at: iso(now - H), views: v, reach: Math.round(v * 0.8), likes: Math.round(v / 18), comments: 3 + i + j, shares: 2 + j, saves: 4 + i * 2, watch: 7.5 + j };
    return e;
  });
};
[{ kind: 'reel' }, { kind: 'reel', fav: true, favAt: iso(now - 2 * D) }, { kind: 'carousel' }, { kind: 'reel' }].forEach((o, i) => { const it = item(Object.assign({ week: prev, review: 'approved', reviewedAt: iso(now - 8 * D), approvedAt: iso(now - 8 * D) }, o)); posted(it, prev, i); });
// „Merge tare 🔥”: a mark that meets the bar (content-stats.js hotOk(): its views, interactions and × its network's usual)
items[0].hot = { net: 'tt', views: 18400, inter: 1240, med: 5412, x: 3.4, h: 6, at: iso(now - 3 * D) };
// this week: approved, planned on what is left of the week; one Instagram slot due now (De postat)
['reel', 'reel', 'reel'].forEach(() => item({ week, review: 'approved', reviewedAt: iso(now - 2 * D), approvedAt: iso(now - 2 * D) }));
// next week: six waiting for the look (one has a text problem), one sent back to be redone
const reqT = crypto.randomUUID(), reqV = crypto.randomUUID(), reqP = crypto.randomUUID();
for (let k = 0; k < 6; k++) item({ week: next, requestId: k === 0 ? reqT : undefined, kind: k === 4 ? 'carousel' : 'reel' });
items[items.length - 2].captions.ig = 'Rezultat garantat din prima ședință! #centrul360';
item({ week: next, review: 'redo', redoAt: iso(now - 5 * H), reviewedAt: iso(now - 5 * H), redoNote: 'Muzica prea tare, vocea se aude greu.', redo: { at: iso(now - 5 * H), kind: 'redo', note: 'Muzica prea tare, vocea se aude greu.', areas: ['muzica'], links: [], files: [] } });
items.forEach((it) => { if (!it.requestId) delete it.requestId; });
// the continuous plan (content-plan.js plan()): the three approved reels spread over the week, the six waiting after them
P.plan(items, S, now);
const todo = items.filter((it) => it.week === week).map((it) => (it.plan || []).find((e) => e.net === 'ig' && e.state === 'planned')).filter(Boolean)[0];
if (todo) { Object.assign(todo, { at: iso(now - 10 * 60e3), state: 'todo', todoAt: iso(now - 5 * 60e3), toldAt: iso(now - 5 * 60e3) }); delete todo.run; }
// that one went out of its run: the plan follows, as the clock would
P.plan(items, S, now);
w('data/content/items.json', items);
// the followers, day by day (Insights: „Urmăritori noi”)
const growth = [];
for (let d = 40; d >= 0; d--) { const day = P.roDay(now - d * D), k = 40 - d; growth.push({ day, tt: 1200 + k * 14, yt: 310 + k * 3, ig: 5400 + k * 21, fb: 8900 + k * 5 }); }
w('data/content/growth.json', growth);
// YouTube connected (the posts private until Google's check); TikTok's app saved, never connected
w('data/yt-app.json', { clientId: 'qa-client.apps.googleusercontent.com', clientSecret: 'qa-secret', savedAt: iso(now - 9 * D) });
w('data/yt-connection.json', { refreshToken: 'qa', accessToken: 'qa', expiresAt: now + 3600e3, scopes: ['youtube.upload', 'youtube.readonly', 'youtube.force-ssl', 'yt-analytics.readonly'].map((x) => 'https://www.googleapis.com/auth/' + x),
  channelId: 'UCqa', channelTitle: 'Centrul360 Proba', connectedAt: iso(now - 9 * D), lost: '', note: 'YouTube le pune private până la verificarea aplicației' });
w('data/tt-app.json', { clientKey: 'qa-client-key', clientSecret: 'qa-client-secret', savedAt: iso(now - 9 * D) });
// „Cere content”: reels in Transit already, a video (answered by a filming request), photos with a long text
w('data/content/requests.json', [
  { id: reqV, kind: 'video', count: 1, about: '', at: iso(now - 7 * H), by: 'Admin', state: 'cerut' },
  { id: reqT, kind: 'reel', count: 3, about: 'HIFU pe gușă, înainte de sărbători', at: iso(now - 26 * H), by: 'Admin', state: 'lucru', startedAt: iso(now - 20 * H) },
  { id: reqP, kind: 'poze', count: 2, about: 'Ce primești la Transformarea 360, explicat foarte simplu, pas cu pas, pentru cine vrea să înceapă în ianuarie fără să se complice', at: iso(now - 50 * H), by: 'Admin', state: 'cerut' },
]);
// „Filmări”: one half filmed (a reference picture, a clip, a link), one with every shot uploaded
const sh1 = crypto.randomUUID(), sh2 = crypto.randomUUID();
w('content/shoots/' + sh1 + '/ref-s1.png', png(180, 320, [200, 170, 140], [60, 50, 44]));
w('content/shoots/' + sh1 + '/s1-qa7k2m9x0p.mov', Buffer.alloc(2048, 1));
['s1', 's2', 's3'].forEach((s, k) => w('content/shoots/' + sh2 + '/' + s + '-qa' + k + 'h4t8b2.mp4', Buffer.alloc(1024, 2)));
const up = (n, name, size, by) => ({ n, name, size, mime: /\.mov$/.test(n) ? 'video/quicktime' : 'video/mp4', at: iso(now - 3 * H), by });
w('data/content/shoots.json', [
  { id: sh1, idea: 'O dimineață la clinică, de la cafea la primul tratament', tip: 'Telefonul vertical, lumina de la fereastră, fără zoom.', at: iso(now - 5 * H), by: 'Claude', state: 'deschis', toldAt: iso(now - 5 * H), requestId: reqV, shots: [
    { id: 's1', what: 'Ușa clinicii se deschide încet, dimineața, filmată din stradă', secs: 4, orient: 'v', say: '', ref: { n: 'ref-s1.png', mime: 'image/png', v: 'qa' }, files: [up('s1-qa7k2m9x0p.mov', 'IMG_2041.MOV', 48213760, 'Ioana')], links: [] },
    { id: 's2', what: 'Cafeaua turnată în ceașcă, pe blatul recepției, de aproape', secs: 3, orient: 'v', say: '', ref: null, files: [], links: [] },
    { id: 's3', what: 'O colegă pregătește aparatul; în cadru doar mâinile ei', secs: 6, orient: 'v', say: '', ref: null, files: [], links: [] },
    { id: 's4', what: 'Colega spune o frază la cameră, zâmbind, în fața oglinzii mari', secs: 5, orient: 'v', say: 'Prima clientă vine la 9. Hai să vezi cum arată o dimineață la noi.', ref: null, files: [], links: [] },
    { id: 's5', what: 'Holul cu logo-ul pe perete, de la stânga la dreapta, încet, fără să tremure', secs: 5, orient: 'h', say: '', ref: null, files: [], links: [{ url: 'https://we.tl/t-qa-exemplu', at: iso(now - 2 * H), by: 'Ioana' }] },
  ] },
  { id: sh2, idea: 'Cum arată o ședință de HIFU, pe scurt', tip: '', at: iso(now - 30 * H), by: 'Claude', state: 'deschis', toldAt: iso(now - 30 * H), shots: [
    { id: 's1', what: 'Aparatul pornit, ecranul în cadru', secs: 3, orient: 'v', say: '', ref: null, files: [up('s1-qa0h4t8b2.mp4', 'VID_20261130_1002.mp4', 31457280, 'Maria')], links: [] },
    { id: 's2', what: 'Gelul pus pe zona tratată, de aproape', secs: 4, orient: 'v', say: '', ref: null, files: [up('s2-qa1h4t8b2.mp4', 'VID_20261130_1004.mp4', 22020096, 'Maria')], links: [] },
    { id: 's3', what: 'Colega face semn că e gata, zâmbind, lângă aparat', secs: 4, orient: 'v', say: '', ref: null, files: [up('s3-qa2h4t8b2.mp4', 'VID_20261130_1031.mp4', 18874368, 'Maria')], links: [] },
  ] },
]);
console.log('Content seeded:', items.length, 'items · 3 asks · 2 filming requests');
})();

// 12. Admin → Site → Trafic → Acum: the carts, live (portal-site-live.js, 4.12): people on the site at every step of the checkout
// (a page, a treatment, the cart, the hour, the payment, paid), carts left at the payment, at the hour, with the cart, two of them
// with an order (her name from the order); long names, big sums. Their last beat a little ahead, so they stay "on the site" while
// the overflow run goes through the screens (the live view keeps 5 minutes)
(() => {
const f = (p) => path.join(DATA, p.replace(/\//g, '__'));
const w = (p, d) => fs.writeFileSync(f(p), JSON.stringify(d));
const now = Date.now(), m = (x) => now - x * 60e3;
const ro = (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).format(new Date(ms)).replace(', ', '-').replace(/[^\d-]/g, '');
const ahead = now + 25 * 60e3;
const geoT = ['RO', 'Timisoara', 45.75, 21.23], geoA = ['RO', 'Arad', 46.18, 21.31], geoB = ['RO', 'Bucharest', 44.43, 26.1];
// [sid, page, phone or computer, where from, geo, [source, ad, click, campaign], first seen (min ago)]
const live = [
  ['qaLiveA0000000001', '/tratament-liposonix', 'm', 'facebook', geoT, ['facebook:paid', '120212345678901234', 'f', 'C360 Site Timișoara Liposonix Black Friday'], 14],
  ['qaLiveB0000000002', '/oferte', 'm', 'instagram', geoA, ['instagram:story', '', '', ''], 9],
  ['qaLiveC0000000003', '/tratament-hifu', 'd', 'google.com', geoT, ['google', '', 'g', 'gușă-arad'], 6],
  ['qaLiveD0000000004', '/pachet-corp-2', 'm', 'tiktok', geoB, ['tiktok', '', '', ''], 3],
  ['qaLiveE0000000005', '/', 'd', '', geoT, ['direct', '', '', ''], 2],
  ['qaLiveF0000000006', '/card-sarbatori', 'm', 'whatsapp', geoA, ['whatsapp', '', '', 'card-sarbatori'], 11],
  ['qaLiveG0000000007', '/rezultate', 'm', 'facebook', null, ['facebook', '', 'f', ''], 1],
  ['qaLiveH0000000008', '/oferte', 'm', 'facebook', geoT, ['facebook:paid', '120212345678909999', 'f', 'C360 Site Timișoara'], 31],
];
const hour = { v: 1, views: 40, s: {}, p: {}, r: {}, u: {}, d: {}, t: [0, 0], g: {} };
live.forEach(([sid, p, d, from, geo, src, first]) => { hour.s[sid] = [m(first), ahead, p, d, from, geo, src]; });
w('data/site/' + ro(now) + '.json', hour);
const dayKey = (ms) => 'data/site/carts-' + ro(ms).slice(0, 10) + '.json';
const hx = (list) => list.map(([s, ago]) => [s, m(ago)]);
const today = { v: 1, s: {
  qaLiveA0000000001: { a: m(13), t: ahead, p: '/tratament-liposonix', st: 'y', sa: m(4), top: 'y', ln: [['liposonix', 'Abdomen inferior', 2], ['liposonix', 'Coapse interior', 1], ['radiofrecventa', 'Abdomen', 3], ['hifu-corp', 'Coapse exterior', 1]], v: 2120, ci: 'Timișoara', w: ['2026-12-08', '14:30'], o: 'C360-qapo5x0', d: 'm', src: 'facebook:paid', ad: '120212345678901234', ck: 'f', camp: 'C360 Site Timișoara Liposonix Black Friday', geo: ['RO', 'Timisoara'], hx: hx([['p', 13], ['c', 9], ['w', 7], ['y', 4]]) },
  qaLiveB0000000002: { a: m(8), t: ahead, p: '/oferte', st: 'w', sa: m(2), top: 'w', ln: [['hifu', 'Gușă', 1], ['biolifting-full-face', '', 4]], v: 705, ci: 'Arad', w: ['2026-12-05', '10:00'], d: 'm', src: 'instagram:story', geo: ['RO', 'Arad'], hx: hx([['c', 5], ['w', 2]]) },
  qaLiveC0000000003: { a: m(5), t: ahead, p: '/tratament-hifu', st: 'c', sa: m(1), top: 'c', ln: [['hifu', 'Contur mandibular', 3]], v: 435, d: 'd', src: 'google', ck: 'g', camp: 'gușă-arad', geo: ['RO', 'Timisoara'], hx: hx([['p', 5], ['c', 1]]) },
  qaLiveF0000000006: { a: m(10), t: m(6), p: '/card-sarbatori', st: 'p', sa: m(6), top: 'c', ln: [['card-990', '', 1]], v: 990, ci: 'Arad', d: 'm', src: 'whatsapp', camp: 'card-sarbatori', geo: ['RO', 'Arad'], hx: hx([['c', 8], ['p', 6]]) },
  qaLiveH0000000008: { a: m(30), t: ahead, p: '/oferte', st: 'd', sa: m(2), top: 'd', pd: m(2), ln: [], v: 0, pl: [['liposonix', 'Abdomen inferior', 2], ['radiofrecventa', 'Abdomen superior', 3], ['hifu-corp', 'Coapse exterior', 1]], pv: 2120, ci: 'Timișoara', o: 'C360-qapo1x0', d: 'm', src: 'facebook:paid', ad: '120212345678909999', ck: 'f', camp: 'C360 Site Timișoara', geo: ['RO', 'Timisoara'], hx: hx([['c', 25], ['w', 20], ['y', 15], ['d', 2]]) },
  qaGoneJ0000000010: { a: m(200), t: m(170), p: '/tratament-liposonix', st: 'c', sa: m(170), top: 'c', ln: [['liposonix-toate', '', 1], ['ems', 'Abdomen', 6], ['cavitatie', 'Coapse', 6], ['epilare-full-body', '', 1], ['masaj-facial', '', 2]], v: 6890, d: 'd', src: 'direct', geo: ['RO', 'Bucharest'], hx: hx([['c', 190], ['p', 180], ['c', 170]]) },
  // pressed „Plătesc” 3 minutes ago and went to myPOS's page (the site's page quiet since): on myPOS now
  qaGoneM0000000013: { a: m(15), t: m(3), p: '/oferte', st: 'y', sa: m(5), top: 'y', tp: m(3), ln: [['hifu-full-face', '', 1], ['masaj-facial', '', 1]], v: 590, ci: 'Arad', w: ['2026-12-06', '11:30'], d: 'm', src: 'facebook:paid', ad: '120212345678907777', ck: 'f', camp: 'C360 Site Arad HIFU', geo: ['RO', 'Arad'], hx: hx([['c', 12], ['w', 9], ['y', 5]]) },
  qaGoneK0000000011: { a: m(80), t: m(60), p: '/oferte', st: 'w', sa: m(62), top: 'w', ln: [['radiofrecventa', 'Brațe', 6]], v: 1140, ci: 'Timișoara', d: 'm', src: 'instagram', geo: ['RO', 'Timisoara'], hx: hx([['c', 70], ['w', 62]]) },
} };
// yesterday (or earlier today, just after midnight): left at the payment, with her order; and one only the 48 hours show
const y = { v: 1, s: {
  qaGoneI0000000009: { a: m(26 * 60), t: m(23 * 60), p: '/tratament-hifu', st: 'y', sa: m(23 * 60), top: 'y', ln: [['hifu', 'Gușă', 1]], v: 145, ci: 'Arad', w: ['2026-12-04', '17:00'], o: 'C360-qapo2x0', d: 'm', src: 'facebook:paid', ad: '120212345678905555', ck: 'f', camp: 'C360 Site Arad HIFU gușă', geo: ['RO', 'Arad'], hx: hx([['p', 26 * 60], ['c', 26 * 60 - 3], ['w', 26 * 60 - 5], ['y', 23 * 60]]) },
  qaGoneL0000000012: { a: m(30 * 60), t: m(30 * 60), p: '/oferte', st: 'c', sa: m(30 * 60), top: 'c', ln: [['ems', 'Coapse', 6]], v: 510, d: 'd', src: 'direct', hx: hx([['c', 30 * 60]]) },
} };
if (dayKey(now - 864e5) !== dayKey(now)) { w(dayKey(now), today); w(dayKey(now - 864e5), y); } else { Object.assign(today.s, y.s); w(dayKey(now), today); }
// the road to the payment (api/_lib/site-funnel.js FLOW): visitors of today and of the 6 days before, each as far as she got,
// per source and clinic (the funnel rows: [source, steps mask, campaign, segments, device, clinic, , source group])
const B = { visit: 1, pay: 32, cart: 64, checkout: 128, product: 256, extra: 512, tap: 1024, paid: 2048 };
const ROAD = [B.visit, B.product, B.cart, B.checkout, B.pay, B.tap, B.paid];
const fkey = (ms) => 'data/site/funnel-' + ro(ms).slice(0, 10) + '.json';
for (let dd = 0; dd < 7; dd++) {
  const at = now - dd * 864e5, k = fkey(at);
  let doc = { v: 1, s: {}, f: {} };
  try { doc = JSON.parse(fs.readFileSync(f(k), 'utf8')); doc.s = doc.s || {}; } catch (e) { /* a new one */ }
  let n = 0;
  [['meta', 'facebook:paid', 'Timișoara', 140], ['meta', 'facebook:paid', 'Arad', 70], ['google', 'google:cpc', 'Timișoara', 40], ['organic', 'instagram', 'Timișoara', 55], ['organic', 'tiktok', '', 30], ['direct', 'direct', 'Arad', 25]].forEach(([g, src, city, base]) => {
    const total = Math.round(base * (1 - dd * 0.06));
    for (let i = 0; i < total; i++) {
      // how far: about half see a treatment, a fifth put in the cart, then fewer at each step
      const r = (i * 37 + dd * 11) % 100;
      const far = r < 50 ? 0 : r < 78 ? 1 : r < 88 ? 2 : r < 93 ? 3 : r < 96 ? 4 : r < 98 ? 5 : 6;
      let mask = 0; for (let j = 0; j <= far; j++) mask |= ROAD[j];
      if (far >= 2 && i % 4 === 0) mask |= B.extra;
      // before 4.12 (api/_lib/site-funnel.js TRACK) a row kept only its page's source and the steps measured then
      if (ro(at).slice(0, 10) < '2026-12-04') { doc.s['qaRoad' + dd + '-' + (n++)] = [g === 'meta' ? (i % 2 ? 'facebook' : 'instagram') : src, mask & (B.visit | B.cart | B.checkout | B.pay), '', 0, i % 3 ? 'm' : 'd']; continue; }
      doc.s['qaRoad' + dd + '-' + (n++)] = [src, mask, '', 0, i % 3 ? 'm' : 'd', far >= 2 || i % 2 ? city : '', '', g];
    }
  });
  fs.writeFileSync(f(k), JSON.stringify(doc));
}
// the site's orders of the days before (the road's payments come from the orders, for every day): an ad's, Google's, Instagram's,
// a direct one; paid, paid in part, left
const pidx = JSON.parse(fs.readFileSync(f('data/pay-index.json'), 'utf8'));
let on = 0;
for (let dd = 1; dd < 7; dd++) {
  [['meta', 'Timișoara', 'paid', 990], ['meta', 'Arad', 'expired', 640], ['google', 'Timișoara', 'paid', 435], ['organic', 'Timișoara', dd % 2 ? 'paid' : 'expired', 290], ['direct', 'Arad', dd % 3 ? 'expired' : 'paid', 1780]].forEach(([g, city, status, amount]) => {
    const id = 'C360-qaroad' + (++on) + 'x';
    const at = new Date(now - dd * 864e5 - (on % 5) * 3600e3).toISOString();
    const src = g === 'meta' ? { tag: { ad: '1202123456789' + (10000 + on) }, land: '/oferte', at } : g === 'google' ? { tag: { source: 'google', medium: 'cpc', gclid: 1 }, land: '/', at } : g === 'organic' ? { ref: 'l.instagram.com', tag: {}, land: '/', at } : { tag: {}, land: '/', at };
    const o = { id, key: 'k' + on, kind: 'shop', ref: 'r' + on, amount, full: amount * 2, title: 'Comandă online: proba drum ' + on, city, name: 'Clienta Drum ' + on, phone: '07221' + String(10000 + on).slice(-5), status: status === 'paid' ? 'paid' : 'expired',
      createdAt: at, paidAt: status === 'paid' ? new Date(Date.parse(at) + 600e3).toISOString() : '', provider: 'requests', src };
    fs.writeFileSync(f('data/pay/' + id + '.json'), JSON.stringify(o));
    pidx.push({ id, at, kind: 'shop' });
  });
}
pidx.sort((x, y) => (x.at < y.at ? -1 : 1));
fs.writeFileSync(f('data/pay-index.json'), JSON.stringify(pidx));
console.log('Site carts seeded:', Object.keys(today.s).length + Object.keys(y.s).length, '· live', live.length);
})();
