// POST /api/portal-employees, admin-only employee management (Setări → Angajați).
// One endpoint, actions via body.action: 'create' | 'update_details' |
// 'reset_password' | 'set_active' (with leftAt: „A plecat”, _lib/left.js) | 'set_goals' | 'manual_list' | 'manual_add' | 'manual_delete' (Ajustări). Passwords are hashed server-side
// (scrypt, see _lib/auth.js) before ever touching storage.

const crypto = require('crypto');
const { readJSON, writeJSON } = require('./_lib/store');
const { requireAdmin } = require('./_lib/auth');
const { hashPassword } = require('./_lib/auth');
const TB = require('./_lib/timebank');
const { notify } = require('./_lib/notify');

// Echipa → Ajustări: what the automatic count missed or got wrong, set right by the owner. A commission is
// an approved line in data/sales.json (source 'manual', lei, plus or minus) counted in that month's pay; overtime
// is an approved difference in data/time-adjust.json (manual: true, minutes, plus or minus) that moves the
// overtime balance exactly like an approved day (it pays the hours to make up first). The person is told.
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const hm = (m) => { const a = Math.abs(m), h = Math.floor(a / 60), r = a % 60; return (m < 0 ? '-' : '+') + (h ? h + 'h' + (r ? ' ' + String(r).padStart(2, '0') : '') : r + ' min'); };
const leiTxt = (v) => (v > 0 ? '+' : '') + (Math.round(v * 100) / 100).toLocaleString('ro-RO') + ' lei';
async function manualList() {
  const [sales, adjs] = await Promise.all([readJSON('data/sales.json', []), readJSON(TB.ADJ, [])]);
  return sales.filter((s) => s.source === 'manual' && s.origin !== 'bonus-paid').map((s) => ({ id: s.id, kind: 'commission', employeeId: s.employeeId, date: s.date, value: Number(s.commission) || 0, note: s.note || '', by: s.addedBy || '', createdAt: s.createdAt }))
    .concat(adjs.filter((a) => a.manual).map((a) => ({ id: a.id, kind: 'overtime', employeeId: a.employeeId, date: a.date, value: Number(a.approvedMinutes) || 0, note: a.note || '', by: a.by || '', createdAt: a.createdAt })))
    .sort((x, y) => String(y.createdAt).localeCompare(String(x.createdAt))).slice(0, 300);
}

const VALID_ROLES = require('./_lib/roles').ROLES; // receptie, cosmetician, manager, admin

// Up to 2 "obiective individuale" per employee (Setări → Angajați → edit → obiective).
// Non-manual metrics are computed live in portal-data.js from sales.json/appointments.json
// - only 'manual' goals carry a stored currentValue the admin edits by hand.
const MAX_GOALS = 4;
const VALID_GOAL_METRICS = [
  'programari_confirmate_azi',
  'programari_anulate_azi',
  'comision_aprobat_luna',
  'incasari_atribuite_luna',
  'programari_finalizate_luna',
  'vanzari_aprobate_luna',
  'incasari_inregistrate_luna',
  'leaduri_contactate_luna',
  'leaduri_programate_luna',
  'manual',
];

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  const session = await requireAdmin(req, res);
  if (!session) return;

  const { action } = req.body || {};

  try {
    const employees = await readJSON('data/employees.json', []);

    if (action === 'create') {
      const { name, location, role, username, password } = req.body || {};
      if (!name || !location || !role || !username || !password) {
        res.status(400).json({ error: 'missing_fields' });
        return;
      }
      if (!VALID_ROLES.includes(role)) {
        res.status(400).json({ error: 'invalid_role' });
        return;
      }
      const uname = String(username).trim().toLowerCase().slice(0, 60);
      if (!uname) {
        res.status(400).json({ error: 'missing_fields' });
        return;
      }
      if (employees.some((e) => String(e.username || '').trim().toLowerCase() === uname) || require('./_lib/auth').OWNER_ALIASES.includes(uname)) {
        res.status(409).json({ error: 'username_taken' });
        return;
      }
      if (String(password).length < 6) {
        res.status(400).json({ error: 'weak_password' });
        return;
      }
      const { salt, hash } = hashPassword(password);
      const employee = {
        id: crypto.randomUUID(),
        name: String(name).slice(0, 100),
        location: String(location).slice(0, 100),
        role,
        ...(role === 'manager' ? { manages: require('./_lib/roles').CLINICS.slice(), roleSince: new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date()) } : {}),
        // a new cosmetician starts her training: she counts in the manager's bonus condition once the owner ticks it
        ...(role === 'cosmetician' ? { trainedOfficial: false } : {}),
        username: uname,
        passwordHash: hash,
        passwordSalt: salt,
        active: true,
      };
      employees.push(employee);
      await writeJSON('data/employees.json', employees);
      // made from a hired candidate (Pipeline → Angajări → „Creează contul”, 16.11): the candidate keeps the link, so her
      // card says the account exists and the button is not offered twice
      if (req.body && req.body.candidateId) {
        try {
          const list = await readJSON('data/candidates.json', []);
          const c = list.find((x) => x && x.id === String(req.body.candidateId));
          if (c) {
            c.employeeId = employee.id;
            if (c.status !== 'angajat') Object.assign(c, { status: 'angajat', statusAt: new Date().toISOString(), statusBy: 'Admin' });
            await writeJSON('data/candidates.json', list);
          }
        } catch (err) { console.error('candidate link:', err.message); }
      }
      if (role === 'receptie' || role === 'cosmetician') {
        const P = require('./_lib/academy-progress');
        await P.update(employee.id, (p) => { p.path = { role, start: P.todayRo() }; }).catch((err) => console.error('academy path:', err.message));
      }
      res.status(200).json({
        ok: true,
        employee: { id: employee.id, name: employee.name, location: employee.location, role: employee.role, username: employee.username, active: true },
      });
      return;
    }

    if (action === 'update_details') {
      // Fixes a typo'd name/location, or a role change (e.g. an employee moving
      // locations), keeps the same id, so her login, goals and sales history stay
      // intact (unlike deactivating + re-creating, which would silently orphan them).
      const { employeeId, name, location, role, annualLeaveDays, contractedHoursPerDay, netSalary } = req.body || {};
      if (!employeeId || !name || !location || !role) {
        res.status(400).json({ error: 'missing_fields' });
        return;
      }
      if (!VALID_ROLES.includes(role)) {
        res.status(400).json({ error: 'invalid_role' });
        return;
      }
      const employee = employees.find((e) => e.id === employeeId);
      if (!employee) {
        res.status(404).json({ error: 'employee_not_found' });
        return;
      }
      employee.name = String(name).slice(0, 100);
      employee.location = String(location).slice(0, 100);
      if (employee.role !== role) {
        require('./_lib/auth').forgetRoster(); // her open session takes the new role at once
        // the day the role changed (Bucharest): a receptionist who becomes manager keeps the booking bonus she made until
        // then, frozen, and nothing after it (_lib/payroll.js)
        employee.prevRole = employee.role;
        employee.roleSince = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
      }
      employee.role = role;
      // the manager's clinics: an explicit list (a clinic opened later is never added by itself); a new manager gets the
      // clinics there are today
      const { CLINICS } = require('./_lib/roles');
      if (role === 'manager') {
        const m = Array.isArray(req.body.manages) ? [...new Set(req.body.manages.map(String))].filter((c) => CLINICS.includes(c)) : null;
        if (m && !m.length) { res.status(400).json({ error: 'invalid_manages' }); return; }
        if (m) employee.manages = m;
        else if (!Array.isArray(employee.manages) || !employee.manages.length) employee.manages = CLINICS.slice();
      }
      // Optional, feed the "Condică" leave-balance / hours-owed numbers (api/portal-attendance.js,
      // action 'balance'). Left unset, those default to 21 days / 8h per day. Never required.
      if (annualLeaveDays !== undefined) {
        const n = Number(annualLeaveDays);
        if (!Number.isFinite(n) || n < 0 || n > 60) { res.status(400).json({ error: 'invalid_leave_days' }); return; }
        employee.annualLeaveDays = n;
      }
      // Salariul net (în mână), lei / month: the base of "Salariu" (_lib/payroll.js), from a day on (netSalaryFromDate,
      // „de la ce dată”, today when not given): the months before it keep the salary they had (salaryHistory)
      if (netSalary !== undefined && netSalary !== '') {
        const PAY = require('./_lib/payroll');
        const n = Math.round(Number(netSalary));
        if (!Number.isFinite(n) || n < 0 || n > 100000) { res.status(400).json({ error: 'invalid_salary' }); return; }
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
        const from = /^\d{4}-\d{2}-\d{2}$/.test(String(req.body.netSalaryFromDate || '')) ? req.body.netSalaryFromDate : today;
        if (from < '2020-01-01' || from > '2100-01-01') { res.status(400).json({ error: 'invalid_date' }); return; }
        const was = PAY.salaryHistoryOf(employee);
        const hist = PAY.withSalary(employee, from, n);
        if (JSON.stringify(hist) !== JSON.stringify(was)) {
          employee.salaryHistory = hist;
          // dated in a month whose salaries are closed: the owner hears it (_lib/month-close.js)
          for (let m = from.slice(0, 7) < '2026-10' ? '2026-10' : from.slice(0, 7); m < today.slice(0, 7); m = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7), 1)).toISOString().slice(0, 7)) {
            await require('./_lib/month-close').changed({ readJSON, writeJSON }, m, 'Salariu schimbat pentru ' + String(employee.name || '').split(' ')[0] + ' din ' + from);
          }
          // the day it changes: the manager's probation reminder goes once the salary was changed for after the probation
          employee.netSalaryChangedAt = from;
        } else if (!Array.isArray(employee.salaryHistory)) employee.salaryHistory = was;
        // the salary in force today, and the month the first one started (older readers)
        employee.netSalary = PAY.salaryOn(employee, today);
        const first = (employee.salaryHistory || [])[0];
        if (first && first.from) employee.netSalaryFrom = first.from.slice(0, 7);
      }
      // the manager: the net salary after the probation (information on her Salariu and the owner's reminder; the pay
      // itself changes only when the owner changes netSalary)
      if (req.body.netSalaryAfter !== undefined) {
        const raw = req.body.netSalaryAfter;
        const n = raw === '' || raw == null ? 0 : Math.round(Number(raw));
        if (!Number.isFinite(n) || n < 0 || n > 100000) { res.status(400).json({ error: 'invalid_salary' }); return; }
        if (n) employee.netSalaryAfter = n; else delete employee.netSalaryAfter;
      }
      // the day of the month her net salary is paid (Plăți și cheltuieli, api/_lib/expenses.js; unset: the 15th)
      if (req.body.payDay !== undefined) {
        const n = req.body.payDay === '' || req.body.payDay == null ? 0 : Math.round(Number(req.body.payDay));
        if (!Number.isFinite(n) || n < 0 || n > 31) { res.status(400).json({ error: 'invalid_pay_day' }); return; }
        if (n && n !== 15) employee.payDay = n; else delete employee.payDay;
      }
      // a cosmetician who finished the official training counts in the manager's bonus condition
      if (typeof req.body.trainedOfficial === 'boolean' && employee.role === 'cosmetician') employee.trainedOfficial = req.body.trainedOfficial;
      if (contractedHoursPerDay !== undefined) {
        const n = Number(contractedHoursPerDay);
        if (!Number.isFinite(n) || n <= 0 || n > 16) { res.status(400).json({ error: 'invalid_hours' }); return; }
        employee.contractedHoursPerDay = n;
      }
      await writeJSON('data/employees.json', employees);
      res.status(200).json({
        ok: true,
        employee: { id: employee.id, name: employee.name, location: employee.location, role: employee.role, annualLeaveDays: employee.annualLeaveDays, contractedHoursPerDay: employee.contractedHoursPerDay, netSalary: employee.netSalary || 0, salaryHistory: require('./_lib/payroll').salaryHistoryOf(employee) },
      });
      return;
    }

    if (action === 'reset_password') {
      const { employeeId, newPassword } = req.body || {};
      if (!employeeId || !newPassword) {
        res.status(400).json({ error: 'missing_fields' });
        return;
      }
      const employee = employees.find((e) => e.id === employeeId);
      if (!employee) {
        res.status(404).json({ error: 'employee_not_found' });
        return;
      }
      if (String(newPassword).length < 6) {
        res.status(400).json({ error: 'weak_password' });
        return;
      }
      const { salt, hash } = hashPassword(newPassword);
      employee.passwordHash = hash;
      employee.passwordSalt = salt;
      employee.passwordChangedAt = new Date().toISOString(); // the phone that had the old password is signed out
      require('./_lib/auth').forgetRoster();
      await writeJSON('data/employees.json', employees);
      res.status(200).json({ ok: true });
      return;
    }

    if (action === 'set_active') {
      const { employeeId, active } = req.body || {};
      if (!employeeId || typeof active !== 'boolean') {
        res.status(400).json({ error: 'missing_fields' });
        return;
      }
      const employee = employees.find((e) => e.id === employeeId);
      if (!employee) {
        res.status(404).json({ error: 'employee_not_found' });
        return;
      }
      if (employee.id === session.employeeId) {
        res.status(400).json({ error: 'cannot_deactivate_self' });
        return;
      }
      // „A plecat” (16.11): her last working day, today unless another is picked (never ahead: the account goes off now).
      // Sent again for someone already gone: only the day changes. Reactivated: the day goes.
      const L = require('./_lib/left');
      if (!active) {
        const day = req.body.leftAt == null || req.body.leftAt === '' ? L.today() : String(req.body.leftAt);
        if (!L.isDay(day) || day > L.today() || day < '2020-01-01') { res.status(400).json({ error: 'invalid_left_day' }); return; }
        employee.leftAt = day;
      } else delete employee.leftAt;
      employee.active = active;
      require('./_lib/auth').forgetRoster(); // her sessions end now (the other instances within a minute)
      await writeJSON('data/employees.json', employees);
      // her leave requests still waiting: answered no (nothing of hers is approved after she left, api/portal-leave.js)
      if (!active) await require('./portal-leave').rejectPendingOf(employee.id, session.employeeId).catch((e) => console.error('left: pending leave', e.message));
      // her appointments after that day, to give to someone else (Calendar → „Rămase fără cosmeticiană”)
      const ahead = active ? [] : L.orphans(await readJSON('data/appointments.json', []), [employee]);
      res.status(200).json({ ok: true, leftAt: employee.leftAt || '', orphans: ahead.length });
      return;
    }

    // Salarii, any month (George 21.12: „să pot să văd pe luni … cât a fost salariul net, orele suplimentare, comisionul, cât am
    // plătit deja”): the same rows as this month's (portal-data.js admin.payroll), for the month asked
    if (action === 'pay_month') {
      const month = /^\d{4}-\d{2}$/.test(String((req.body || {}).month || '')) ? req.body.month : TB.bucharestNow().date.slice(0, 7);
      const PAY = require('./_lib/payroll'), CM = require('./_lib/commission');
      const [sales, dues, tbAll, attendance, appointments, finals] = await Promise.all([readJSON('data/sales.json', []), readJSON('data/client-dues.json', []),
        TB.loadAll(readJSON), readJSON('data/attendance.json', []), readJSON('data/appointments.json', []), readJSON('data/manager-bonus.json', {})]);
      const cur = TB.bucharestNow().date.slice(0, 7), cctx = CM.context(sales, dues, employees);
      const rows = employees.filter((e) => e && e.id !== 'admin' && e.role !== 'admin').map((e) => Object.assign({ id: e.id, name: e.name, role: e.role, location: e.location, active: e.active !== false },
        PAY.monthPay({ emp: e, month, isCurrent: month === cur, sales, dues, cctx, payouts: tbAll.payouts, bank: TB.ledger(e.id, tbAll), attendance, appointments, finals: finals || {} })))
        .filter((r) => Number(r.earned) > 0 || (r.active && month === cur));
      res.status(200).json({ ok: true, month, rows });
      return;
    }
    // „Am plătit cash” (George 21.12: „să ținem evidența clar ce-am dat deja cash și ce mai trebuie să dăm”): one commission line
    // handed over in cash, recorded with who and when; the amount is the server's, never the page's
    if (action === 'cash_paid') {
      const b = req.body || {};
      const emp = employees.find((e) => e && e.id === b.employeeId && e.id !== 'admin');
      if (!emp) { res.status(404).json({ error: 'employee_not_found' }); return; }
      const key = String(b.key || ''), day = key.split('|')[2] || '';
      if (!isDay(day)) { res.status(400).json({ error: 'invalid_line' }); return; }
      const PAY = require('./_lib/payroll'), CM = require('./_lib/commission');
      const [sales, dues] = await Promise.all([readJSON('data/sales.json', []), readJSON('data/client-dues.json', [])]);
      const month = day.slice(0, 7), cur = TB.bucharestNow().date.slice(0, 7);
      const p = PAY.monthPay({ emp, month, isCurrent: month === cur, sales, dues, cctx: CM.context(sales, dues, employees), payouts: [], bank: null, attendance: [], appointments: [] });
      const l = (p.commissionLines || []).find((x) => x.key === key);
      if (!l || l.status !== 'approved' || !(l.lei > 0)) { res.status(400).json({ error: 'invalid_line' }); return; }
      if (l.paidCash === 'recorded' || l.paidCash === 'day') { res.status(409).json({ error: 'already_paid' }); return; }
      const me = employees.find((e) => e.id === session.employeeId);
      const byName = session.employeeId === 'admin' ? 'Admin' : (me && me.name) || '';
      const now = new Date().toISOString();
      const what = (l.pack ? 'Bonus pachet' : 'Comision') + ' · ' + String(l.what || 'upsell') + (l.client ? ', ' + l.client : '');
      sales.push({ id: crypto.randomUUID(), source: 'manual', origin: 'bonus-paid', lineKey: key, employeeId: emp.id, date: l.date, categories: [], category: '', treatment: 'Comision plătit cash',
        amount: 0, commission: -l.lei, what, note: 'Plătit cash' + (byName ? ', de ' + byName : ''), byName, clientId: '', client: '', status: 'approved', createdAt: now, decidedAt: now, addedBy: session.employeeId });
      await writeJSON('data/sales.json', sales);
      await notify({ readJSON, writeJSON }, emp.id, { kind: 'commission', tone: 'good', title: 'PRIMIT CASH 💵 - ' + leiTxt(l.lei).replace(/^[+]/, ''), text: what, go: 'comision' }).catch(() => 0);
      res.status(200).json({ ok: true, lei: l.lei });
      return;
    }
    // undo one „Am plătit cash” (a tap by mistake)
    if (action === 'cash_undo') {
      const sales = await readJSON('data/sales.json', []);
      const id = String((req.body || {}).id || '');
      const next = sales.filter((s) => !(s && s.id === id && s.source === 'manual' && s.origin === 'bonus-paid'));
      if (next.length === sales.length) { res.status(404).json({ error: 'not_found' }); return; }
      await writeJSON('data/sales.json', next);
      res.status(200).json({ ok: true });
      return;
    }
    if (action === 'manual_list') {
      res.status(200).json({ items: await manualList() });
      return;
    }
    if (action === 'manual_add') {
      const b = req.body || {};
      const emp = employees.find((e) => e.id === b.employeeId && e.id !== 'admin');
      if (!emp) { res.status(404).json({ error: 'employee_not_found' }); return; }
      const date = isDay(b.date) ? b.date : TB.bucharestNow().date;
      const note = String(b.note || '').trim().slice(0, 200);
      const now = new Date().toISOString();
      if (b.kind === 'commission') {
        const lei = Math.round(Number(b.value) * 100) / 100;
        if (!Number.isFinite(lei) || !lei || Math.abs(lei) > 50000) { res.status(400).json({ error: 'invalid_value' }); return; }
        const sales = await readJSON('data/sales.json', []);
        sales.push({ id: crypto.randomUUID(), source: 'manual', employeeId: emp.id, date, categories: [], category: '', treatment: 'Comision adăugat manual', amount: 0, commission: lei, note, clientId: '', client: '', status: 'approved', createdAt: now, decidedAt: now, addedBy: session.employeeId });
        await writeJSON('data/sales.json', sales);
        await notify({ readJSON, writeJSON }, emp.id, { kind: 'commission', tone: lei > 0 ? 'good' : 'info', title: (lei > 0 ? 'COMISION ➕ - ' : 'COMISION ➖ - ') + leiTxt(Math.abs(lei)).replace(/^[+]/, ''), text: note || 'Adăugat.', go: 'comision' });
      } else if (b.kind === 'overtime') {
        const minutes = Math.round(Number(b.value));
        if (!Number.isFinite(minutes) || !minutes || Math.abs(minutes) > 100 * 60) { res.status(400).json({ error: 'invalid_value' }); return; }
        const adjs = await readJSON(TB.ADJ, []);
        adjs.push({ id: crypto.randomUUID(), manual: true, employeeId: emp.id, date, minutes, approvedMinutes: minutes, worked: null, expected: null, weekend: false, location: emp.location || '', note, status: 'approved', createdAt: now, decidedAt: now, updatedAt: now, by: session.employeeId });
        await writeJSON(TB.ADJ, adjs);
        await notify({ readJSON, writeJSON }, emp.id, { kind: 'time', tone: minutes > 0 ? 'good' : 'info', title: (minutes > 0 ? 'ORE SUPLIMENTARE ➕ - ' : 'ORE SUPLIMENTARE ➖ - ') + hm(Math.abs(minutes)).replace(/^[+]/, ''), text: note || 'Adăugate.', go: 'condica' });
      } else { res.status(400).json({ error: 'invalid_kind' }); return; }
      // a month whose salaries are closed: the owner hears it (_lib/month-close.js)
      await require('./_lib/month-close').changed({ readJSON, writeJSON }, date.slice(0, 7), (b.kind === 'commission' ? 'Comision' : 'Ore suplimentare') + ' adăugat de mână pentru ' + String(emp.name || '').split(' ')[0] + ' pe ' + date);
      res.status(200).json({ ok: true, items: await manualList() });
      return;
    }
    if (action === 'manual_delete') {
      const { kind, id } = req.body || {};
      if (kind === 'commission') {
        const sales = await readJSON('data/sales.json', []);
        const next = sales.filter((s) => !(s.id === id && s.source === 'manual'));
        if (next.length === sales.length) { res.status(404).json({ error: 'not_found' }); return; }
        await writeJSON('data/sales.json', next);
      } else if (kind === 'overtime') {
        const adjs = await readJSON(TB.ADJ, []);
        const next = adjs.filter((a) => !(a.id === id && a.manual));
        if (next.length === adjs.length) { res.status(404).json({ error: 'not_found' }); return; }
        await writeJSON(TB.ADJ, next);
      } else { res.status(400).json({ error: 'invalid_kind' }); return; }
      res.status(200).json({ ok: true, items: await manualList() });
      return;
    }

    if (action === 'set_goals') {
      const { employeeId, goals } = req.body || {};
      if (!employeeId || !Array.isArray(goals)) {
        res.status(400).json({ error: 'missing_fields' });
        return;
      }
      if (goals.length > MAX_GOALS) {
        res.status(400).json({ error: 'too_many_goals' });
        return;
      }
      const employee = employees.find((e) => e.id === employeeId);
      if (!employee) {
        res.status(404).json({ error: 'employee_not_found' });
        return;
      }

      const cleaned = [];
      for (const g of goals) {
        if (!g || !g.title || !VALID_GOAL_METRICS.includes(g.metric)) {
          res.status(400).json({ error: 'invalid_goal' });
          return;
        }
        const target = Number(g.target);
        if (!Number.isFinite(target) || target < 0) {
          res.status(400).json({ error: 'invalid_goal' });
          return;
        }
        // Optional bonus (lei) paid when the goal is reached, shown to the employee as "Bonusurile mele".
        const reward = Number(g.reward);
        const goal = { title: String(g.title).slice(0, 100), metric: g.metric, target, reward: Number.isFinite(reward) && reward > 0 ? Math.round(reward) : 0 };
        if (g.metric === 'manual') {
          const cur = Number(g.currentValue);
          goal.currentValue = Number.isFinite(cur) ? cur : 0;
        }
        cleaned.push(goal);
      }

      employee.goals = cleaned;
      await writeJSON('data/employees.json', employees);
      res.status(200).json({ ok: true, goals: cleaned });
      return;
    }

    res.status(400).json({ error: 'invalid_action' });
  } catch (err) {
    console.error('portal-employees error:', err.message);
    res.status(500).json({ error: 'employees_failed' });
  }
};
