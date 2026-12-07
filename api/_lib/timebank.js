// Hours of the team: the 8-hour day, overtime, hours to make up.
//
// From 16.11 a day is expected to last her shift in Program echipă (see dayDiff); with no schedule (and before
// 16.11), Monday to Friday everyone works 8 hours (arrival to departure, break included). When a day ends
// (clock-out, or a correction), the difference from that becomes an "ajustare" that
// waits in the owner's Aprobări, but only from 15 minutes up. Saturday and Sunday every minute is
// overtime. The owner approves (optionally with a corrected number of minutes) or rejects.
//
// Approved time moves two balances, in the order things were decided:
//   - de recuperat (debt): hours she owes. Grows with an approved leave "cu recuperare" and with
//     missing time her overtime can't cover; shrinks with approved overtime.
//   - ore suplimentare (bank): overtime left after covering the debt. Paid with the salary at
//     40 lei / hour (the owner marks them paid), or used as hours off through a request
//     ("Ore libere"), which needs no making up.
// Missing time is taken from the bank first, what the bank can't cover goes to the debt.
// Weekend overtime is kept apart (George, 19.11): from 14.11 on, the overtime of a Saturday or Sunday never covers missing
// time or the debt (leaving 2 hours early on a Monday doesn't eat the Saturday she worked); it waits in the bank to be paid
// or taken as hours off. Missing time takes only from the overtime of normal days, the rest goes to the debt.
//
// The owner can also set the hours to make up by hand (Condică → a person → De recuperat → Modifică):
// from that moment the debt is the number she wrote, and everything decided after counts from there.
//
// Stored: data/time-adjust.json (the day differences), data/time-payouts.json (overtime paid with
// the salary), data/time-corrections.json (the debt set by hand); leave requests stay in
// data/leave-requests.json. Balances are always recomputed.

const BASE_MINUTES = 480;
const TOLERANCE = 15;
const OVERTIME_LEI_PER_HOUR = 40;
const WEEKEND_KEPT_FROM = '2026-11-14';
const ADJ = 'data/time-adjust.json';
const PAYOUTS = 'data/time-payouts.json';
const CORR = 'data/time-corrections.json';

// Bucharest wall clock, whatever the server's timezone.
function bucharestNow() {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date()).map((x) => [x.type, x.value]));
  return { date: parts.year + '-' + parts.month + '-' + parts.day, time: parts.hour + ':' + parts.minute };
}
const dowOf = (date) => new Date(date + 'T12:00:00Z').getUTCDay(); // 0 = Sunday … 6 = Saturday
const isWeekend = (date) => { const d = dowOf(date); return d === 0 || d === 6; };
const toMin = (hhmm) => { const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || ''); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
function workedMinutes(checkIn, checkOut) {
  const a = toMin(checkIn), b = toMin(checkOut);
  return a != null && b != null && b > a ? b - a : null;
}
function datesBetween(start, end) {
  const out = [];
  for (let d = new Date(start + 'T12:00:00Z'); d <= new Date(end + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + 1)) out.push(d.toISOString().slice(0, 10));
  return out;
}
const weekdaysBetween = (start, end) => datesBetween(start, end).filter((d) => !isWeekend(d));
const baseOf = (emp) => (emp && Number(emp.contractedHoursPerDay) > 0 ? Math.round(Number(emp.contractedHoursPerDay) * 60) : BASE_MINUTES);

// Minutes of a weekday that are already covered by an approved request (a leave "cu recuperare"
// or hours off from overtime), so that shortfall isn't counted a second time.
function plannedOffMinutes(employeeId, date, leaveRequests, base) {
  let off = 0;
  (leaveRequests || []).forEach((r) => {
    if (r.employeeId !== employeeId || r.status !== 'approved' || date < r.startDate || date > r.endDate || isWeekend(date)) return;
    const days = weekdaysBetween(r.startDate, r.endDate).length || 1;
    if (r.type === 'suplimentare') off += Math.min(base, Math.round((Number(r.minutes) || 0) / days));
    else if (r.recovery && r.recovery.minutes) off += Math.min(base, Math.round(r.recovery.minutes / days));
    else off += base; // any other approved leave: the whole day is off
  });
  return Math.min(base, off);
}

// The day she was expected to work, from 16.11 (the owner, 16.11): her shift in Program echipă (api/_lib/team-schedule.js,
// the date entry, else her week), break included as before (the 30-minute break never changes the pontaj or the pay).
// A day off in her schedule expects nothing (all of it is extra); a scheduled Saturday expects its shift like any day.
// Someone with no schedule at all, and every day before 16.11: the old rule, 8 hours Monday to Friday.
const SCHED_SINCE = '2026-11-16';
function shiftMinutes(schedule, employeeId, date) {
  if (!schedule || !(date >= SCHED_SINCE)) return null;
  const TS = require('./team-schedule');
  if (!TS.dayOf(schedule, employeeId, date)) return null; // no schedule for her
  const w = TS.workingAt(schedule, employeeId, date, null, {});
  return w ? toMin(w.to) - toMin(w.from) : 0;
}

// Her overtime planned that day in Program echipă („Ore suplimentare”, the owner 18.11): never expected (her expected day
// stays her shift), so the time she works in it comes out as a positive difference (overtime, approved as any other). The
// minutes planned ride on the adjustment (extraPlanned) and the part of her pontaj inside them (extraWorked), so Aprobări
// sees that the hours were asked for.
function extraPlanned(schedule, entry) {
  if (!schedule || !schedule.extra) return null;
  const list = require('./team-schedule').extraOf(schedule, entry.employeeId, entry.date);
  if (!list.length) return null;
  const a = toMin(entry.checkIn), b = toMin(entry.checkOut);
  let planned = 0, worked = 0;
  list.forEach((x) => {
    const s = toMin(x.from), e = toMin(x.to);
    planned += e - s;
    if (a != null && b != null) worked += Math.max(0, Math.min(e, b) - Math.max(s, a));
  });
  return { planned, worked, spans: list.map((x) => x.from + '-' + x.to) };
}

// The difference of one complete day from what was expected.
function dayDiff(entry, emp, leaveRequests, schedule) {
  const worked = workedMinutes(entry.checkIn, entry.checkOut);
  if (worked == null) return null;
  const shift = shiftMinutes(schedule, entry.employeeId, entry.date);
  if (shift != null) {
    const expected = Math.max(0, shift - plannedOffMinutes(entry.employeeId, entry.date, leaveRequests, shift));
    // a weekend day off in her schedule is still said „weekend” (all of it extra); a scheduled Saturday is a working day
    const out = { worked, expected, diff: worked - expected, weekend: isWeekend(entry.date) && !shift, scheduled: true };
    const x = extraPlanned(schedule, entry);
    if (x) out.extra = x;
    return out;
  }
  const weekend = isWeekend(entry.date);
  const base = baseOf(emp);
  const expected = weekend ? 0 : Math.max(0, base - plannedOffMinutes(entry.employeeId, entry.date, leaveRequests, base));
  return { worked, expected, diff: worked - expected, weekend };
}

// Keeps the pending adjustment of one attendance day in step with its times. A decided one is left
// alone (the owner already ruled on it). Returns the adjustment (or null when there's nothing).
async function syncAdjust(entry, store, ctx) {
  const { readJSON, writeJSON } = store;
  const [adjs, employees, leaveRequests, schedule] = await Promise.all([
    readJSON(ADJ, []), ctx && ctx.employees ? ctx.employees : readJSON('data/employees.json', []), readJSON('data/leave-requests.json', []),
    ctx && ctx.schedule ? ctx.schedule : entry.date >= SCHED_SINCE ? require('./team-schedule').load().catch(() => null) : null,
  ]);
  const emp = employees.find((e) => e.id === entry.employeeId);
  const idx = adjs.findIndex((a) => a.attendanceId === entry.id);
  const existing = idx > -1 ? adjs[idx] : null;
  if (existing && existing.status !== 'pending') return existing;
  const d = entry.employeeId !== 'admin' ? dayDiff(entry, emp, leaveRequests, schedule) : null;
  const counts = d && Math.abs(d.diff) >= TOLERANCE;
  if (!counts) {
    if (existing) { adjs.splice(idx, 1); await writeJSON(ADJ, adjs); }
    return null;
  }
  const row = Object.assign(existing || { id: require('crypto').randomUUID(), attendanceId: entry.id, createdAt: new Date().toISOString() }, {
    employeeId: entry.employeeId, date: entry.date, checkIn: entry.checkIn, checkOut: entry.checkOut, location: entry.location || '',
    worked: d.worked, expected: d.expected, minutes: d.diff, weekend: d.weekend, status: 'pending', updatedAt: new Date().toISOString(),
  });
  if (d.extra) Object.assign(row, { extraPlanned: d.extra.planned, extraWorked: d.extra.worked, extraSpans: d.extra.spans }); else { delete row.extraPlanned; delete row.extraWorked; delete row.extraSpans; }
  if (!existing) adjs.push(row);
  await writeJSON(ADJ, adjs);
  return row;
}

// Both balances for one person, replaying every decision in the order it was taken.
function ledger(employeeId, { adjustments, leaveRequests, payouts, corrections }) {
  const events = [];
  (leaveRequests || []).forEach((r) => {
    if (r.employeeId !== employeeId || r.status !== 'approved') return;
    if (r.recovery && r.recovery.minutes) events.push({ at: r.decidedAt || r.requestedAt, kind: 'debt', minutes: r.recovery.minutes, ref: r.id });
    if (r.type === 'suplimentare') events.push({ at: r.decidedAt || r.requestedAt, kind: 'use', minutes: Number(r.minutes) || 0, ref: r.id });
  });
  (adjustments || []).forEach((a) => {
    if (a.employeeId === employeeId && a.status === 'approved') events.push({ at: a.decidedAt, kind: 'adjust', minutes: Number(a.approvedMinutes) || 0, ref: a.id, month: String(a.date || a.decidedAt || '').slice(0, 7), kept: String(a.date || '') >= WEEKEND_KEPT_FROM && isWeekend(a.date) });
  });
  (payouts || []).forEach((p) => { if (p.employeeId === employeeId) events.push({ at: p.at, kind: 'paid', minutes: p.minutes, ref: p.id }); });
  (corrections || []).forEach((c) => { if (c.employeeId === employeeId) events.push({ at: c.at, kind: 'setDebt', minutes: Math.max(0, Number(c.minutes) || 0), ref: c.id }); });
  events.sort((x, y) => String(x.at).localeCompare(String(y.at)));
  let debt = 0, bank = 0, kept = 0, recovered = 0, paid = 0, used = 0; // kept: the weekend part of the bank (never cut)
  const effects = {};
  // paying or using hours takes the normal days' overtime first, then the weekend's
  // (7.12, George: November's overtime showed in December) the bank is also kept in lots, one per month the time was worked
  // in, so each month shows its own unpaid overtime (byMonth): paying or using takes the oldest normal-day lots first, then the
  // oldest weekend ones (the same order as spend), and missing time takes the oldest normal-day lots
  const lots = [];
  const takeLots = (m, normalOnly) => {
    let left = m;
    for (const pass of normalOnly ? [false] : [false, true]) for (const l of lots) { if (!left) break; if (l.kept !== pass || !l.min) continue; const t = Math.min(l.min, left); l.min -= t; left -= t; }
  };
  const spend = (m) => { const take = Math.min(bank, m); const fromNormal = Math.min(bank - kept, take); kept -= take - fromNormal; bank -= take; takeLots(take); return take; };
  events.forEach((e) => {
    if (e.kind === 'debt') debt += e.minutes;
    else if (e.kind === 'setDebt') debt = e.minutes;
    else if (e.kind === 'use') used += spend(e.minutes);
    else if (e.kind === 'paid') {
      // paid with a month's salary: the oldest months' overtime goes first, whatever the day (the weekend part included), so
      // November's payout clears November and leaves December's
      const take = Math.min(bank, e.minutes); let left = take;
      lots.slice().sort((x, y) => (x.month < y.month ? -1 : x.month > y.month ? 1 : x.kept === y.kept ? 0 : x.kept ? 1 : -1)).forEach((l) => { const t = Math.min(l.min, left); l.min -= t; left -= t; });
      bank -= take; kept = lots.filter((l) => l.kept).reduce((a, l) => a + l.min, 0); paid += take;
    }
    else if (e.minutes > 0 && e.kept) { bank += e.minutes; kept += e.minutes; lots.push({ month: e.month, min: e.minutes, kept: true }); effects[e.ref] = { covered: 0, toBank: e.minutes, kept: true }; }
    else if (e.minutes > 0) { const cover = Math.min(debt, e.minutes); debt -= cover; recovered += cover; bank += e.minutes - cover; if (e.minutes - cover) lots.push({ month: e.month, min: e.minutes - cover, kept: false }); effects[e.ref] = { covered: cover, toBank: e.minutes - cover }; }
    else if (e.minutes < 0) { const miss = -e.minutes; const take = Math.min(bank - kept, miss); bank -= take; takeLots(take, true); debt += miss - take; effects[e.ref] = { fromBank: take, toDebt: miss - take }; }
  });
  const byMonth = {};
  lots.forEach((l) => { if (l.min > 0) byMonth[l.month] = (byMonth[l.month] || 0) + l.min; });
  const leiOf = (m) => Math.round((m / 60) * OVERTIME_LEI_PER_HOUR * 100) / 100;
  Object.keys(byMonth).forEach((k) => { byMonth[k] = { minutes: byMonth[k], lei: leiOf(byMonth[k]) }; });
  return { debt, bank, kept, recovered, paid, used, bankLei: leiOf(bank), byMonth, effects };
}

// What approving a difference would do right now (shown in Aprobări before deciding).
function preview(bal, minutes, date) {
  if (minutes > 0 && date && String(date) >= WEEKEND_KEPT_FROM && isWeekend(date)) return { covered: 0, toBank: minutes, kept: true };
  if (minutes > 0) { const cover = Math.min(bal.debt, minutes); return { covered: cover, toBank: minutes - cover }; }
  const miss = -minutes, take = Math.min(bal.bank - (bal.kept || 0), miss);
  return { fromBank: take, toDebt: miss - take };
}

async function loadAll(readJSON) {
  const [adjustments, leaveRequests, payouts, corrections] = await Promise.all([readJSON(ADJ, []), readJSON('data/leave-requests.json', []), readJSON(PAYOUTS, []), readJSON(CORR, [])]);
  return { adjustments, leaveRequests, payouts, corrections };
}

module.exports = {
  BASE_MINUTES, TOLERANCE, OVERTIME_LEI_PER_HOUR, ADJ, PAYOUTS, CORR,
  bucharestNow, isWeekend, workedMinutes, weekdaysBetween, dayDiff, extraPlanned, shiftMinutes, SCHED_SINCE, syncAdjust, ledger, preview, loadAll,
};
