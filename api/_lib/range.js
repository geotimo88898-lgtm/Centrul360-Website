// The period a portal page asks for (the owner, 2.12: „să pot să selectez și date exacte … sau all time-ul”, everywhere),
// read the same way by every endpoint behind a period (portal-range.js sends it):
//   ?since=YYYY-MM-DD&until=YYYY-MM-DD   (or ?from=&to=) exact days, one day too
//   ?period=today|yesterday|7d|30d|month|lastmonth|max   (max, or all: everything kept, from `first` when the data has one)
//   ?days=N                              the old way: the last N days, today included (N at most MAX_N)
// Days are Romania's (Europe/Bucharest); never after today. → { since, until, all, today, days, cutFirst, empty } (since '' =
// from the first record; cutFirst: asked from before opts.first, counted from it; empty: every day asked is before
// opts.first, so nothing is counted, days 0) or null when nothing (valid) was asked: the caller keeps its own default.
const { bucharestDay } = require('./ads-funnel');

const DAY = 864e5;
const MAX_N = 3660; // ?days=N: ten years at most (a bigger N is the same; the date math never leaves the calendar)
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T12:00:00Z')) && new Date(Date.parse(s + 'T12:00:00Z')).toISOString().slice(0, 10) === s;
const addDay = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * DAY).toISOString().slice(0, 10);
const ndays = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / DAY) + 1;
const MON = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const short = (d) => Number(d.slice(8, 10)) + ' ' + MON[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4);

function dayRange(q, opts) {
  q = q || {}; opts = opts || {};
  const today = bucharestDay(opts.now || Date.now());
  const a = q.since != null && q.since !== '' ? q.since : q.from, b = q.until != null && q.until !== '' ? q.until : q.to;
  let since, until = today, all = false;
  if (a != null && a !== '') {
    if (!isDay(a) || (b != null && b !== '' && !isDay(b))) return null;
    [since, until] = [String(a), String(b || a)].sort();
  } else {
    const p = String(q.period || '');
    if (p === 'max' || p === 'all') { all = true; since = ''; }
    else if (p === 'today') since = today;
    else if (p === 'yesterday') since = until = addDay(today, -1);
    else if (p === '7d') since = addDay(today, -6);
    else if (p === '30d') since = addDay(today, -29);
    else if (p === 'month') since = today.slice(0, 7) + '-01';
    else if (p === 'lastmonth') { const m = addDay(today.slice(0, 7) + '-01', -1); since = m.slice(0, 7) + '-01'; until = m; }
    else if (q.days != null && q.days !== '') { const n = Math.min(MAX_N, Math.max(1, Math.round(Number(q.days)) || 1)); since = addDay(today, -(n - 1)); }
    else return null;
  }
  if (until > today) until = today;
  if (since && since > until) since = until;
  // every day asked before the data's first: nothing (never the first day's numbers in their place)
  if (opts.first && until < opts.first) return { since, until, all, today, cutFirst: false, empty: true, days: 0 };
  let cutFirst = false; // a day asked before the data's first: from that first day (the page says so)
  if (opts.first && (!since || since < opts.first)) { cutFirst = !!since; since = opts.first; }
  return { since, until, all, today, cutFirst, empty: false, days: since ? ndays(since, until) : null };
}
// the days of a range, at most `max` (the newest), and the one line saying so when it had more
function daysOf(r, max, first) {
  const from = r.since || first;
  const list = [];
  if (!from || r.empty) return { list, cut: '' };
  let start = from, cut = '';
  if (max && ndays(from, r.until) > max) { start = addDay(r.until, -(max - 1)); cut = 'Cel mult ' + max + ' de zile odată: se văd ' + short(start) + '-' + short(r.until) + '.'; }
  for (let d = start; d <= r.until; d = addDay(d, 1)) list.push(d);
  return { list, cut };
}

module.exports = { dayRange, daysOf, isDay, addDay, ndays, short };
