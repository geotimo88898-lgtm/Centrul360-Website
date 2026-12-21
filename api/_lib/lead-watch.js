// Leadurile și ținta zilei, verificate din oră în oră (George 21.12: „să verifici constant tot ce înseamnă calendar … inclusiv
// lead-urile … 25 de lead-uri la lead nou, ceea ce ne costă o grămadă de bani”). Run by the clock (api/automation-tick.js),
// told to the manager and the reception, never to the cosmeticians:
//   leads    every lead no person touched yet (no call logged, no column moved, no note, no booking) for more than 30 minutes,
//            in working hours (9:00-20:00, Monday to Saturday). Told when a new one joins the list, or every 2 hours while it
//            stays; one line, replaced (the same tag). Our data of 45 days (21.12): touched in the first hour, a lead books about
//            twice as often (Timișoara 42% against 23% after an hour).
//   target   at 11:00 and 16:00, the days ahead whose bookings bring less than the day's target at the desk (calendar: 2.500 lei
//            Timișoara, 1.000 lei Arad; the grey ones count 0), with whom to call: the leads „În așteptare” and the cancelled.
// Counts only: no names, phones or sums of the clinic beyond the target the team already sees in the calendar.
const { readJSON, writeJSON } = require('./store');
const B = require('./booking');
const C = require('./clinic');
const T = require('./team-schedule');

const STATE = 'data/lead-watch.json';
const AUTO = ['', 'Automatizare', 'Facebook Lead Ads', 'Pipeline', 'WhatsApp automat', 'Site'];
const WAIT_MIN = 30, EVERY_MIN = 120, DAYS = 14;
const FROM = 9 * 60, TO = 20 * 60;
const TARGETS = { 'Timișoara': 2500, Arad: 1000 };
const SLOTS = [11, 16];
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const lei = (v) => Math.round(v).toLocaleString('ro-RO') + ' lei';

const human = (l) => (l.activities || []).some((a) => a && a.type !== 'created' && !AUTO.includes(String(a.author || '')));
// what a booking brings at the desk (as the calendar's target: portal-calendar.js collectOf)
function collect(a) {
  if (!a || a.block || ['anulata', 'concediu', 'neprezentat', 'noshow'].includes(a.status)) return 0;
  if (a.package) return 0;
  if (a.pay === 'online-paid') return a.deposit && a.deposit.rest > 0 ? Number(a.deposit.rest) || 0 : 0;
  return Number(a.amount) || 0;
}

async function run(opts) {
  const o = opts || {};
  const now = B.roNow(), today = now.date;
  const dow = new Date(Date.parse(today + 'T12:00:00Z')).getUTCDay();
  if (!o.force && (dow === 0 || now.min < FROM || now.min >= TO)) return { skipped: 'hours' };
  const [leads, stagesRaw, emps, appts, doc, st0] = await Promise.all([readJSON('data/leads.json', []), readJSON('data/pipeline-stages.json', null),
    readJSON('data/employees.json', []), readJSON('data/appointments.json', []), T.load(), readJSON(STATE, null)]);
  const st = Object.assign({ leads: { ids: [], at: '' }, target: {} }, st0 || {});
  const stages = Array.isArray(stagesRaw) && stagesRaw.length ? stagesRaw : [{ id: 'lead_nou', kind: 'open' }];
  const kind = (id) => (stages.find((x) => x.id === id) || {}).kind || 'open';
  const stageNamed = (re) => new Set(stages.filter((x) => re.test(fold(x.name || x.id))).map((x) => x.id));
  const waitingIds = stageNamed(/asteptare/), cancelIds = stageNamed(/^anulat/);
  const desk = emps.filter((e) => e && e.active !== false && (e.role === 'manager' || e.role === 'receptie')).map((e) => e.id);
  const N = require('./notify'), store = { readJSON, writeJSON };
  const out = { leads: 0, target: 0 };
  const real = (leads || []).filter((l) => l && !/^\s*test\b/i.test(l.name || ''));

  // ---- the leads nobody touched
  const since = Date.now() - DAYS * 864e5, late = Date.now() - WAIT_MIN * 60e3;
  const cold = real.filter((l) => kind(l.stage) === 'open' && !l.appointmentId && !l.noAnswerAt && Date.parse(l.createdAt) >= since && Date.parse(l.createdAt) <= late && !human(l));
  const ids = cold.map((l) => l.id).sort();
  const fresh = ids.some((id) => !st.leads.ids.includes(id));
  const due = !st.leads.at || Date.now() - Date.parse(st.leads.at) >= EVERY_MIN * 60e3;
  if (ids.length && (fresh || due)) {
    const per = C.CITIES.map((c) => [c, cold.filter((l) => C.clinicOf(l.location) === c).length]).filter((x) => x[1]);
    const oldest = Math.min(...cold.map((l) => Date.parse(l.createdAt)));
    const h = Math.round((Date.now() - oldest) / 3600e3);
    const age = h < 1 ? 'sub o oră' : h < 24 ? h + (h === 1 ? ' oră' : ' ore') : Math.round(h / 24) + (Math.round(h / 24) === 1 ? ' zi' : ' zile');
    await N.notifyMany(store, desk, { kind: 'alert', tone: 'warn', go: 'pipeline/coada', tag: 'lw-leads', replace: true,
      title: ids.length === 1 ? 'UN LEAD NESUNAT 📞' : ids.length + ' LEADURI NESUNATE 📞',
      text: per.map(([c, n]) => c + ' ' + n).join(', ') + ' · cel mai vechi: ' + age + '. Sunat în prima oră, un lead se programează de două ori mai des.' });
    st.leads = { ids, at: new Date().toISOString() };
    out.leads = ids.length;
  } else if (!ids.length) st.leads = { ids: [], at: '' };

  // ---- the days below their target, twice a day
  const hour = Math.floor(now.min / 60);
  const slot = SLOTS.find((x) => x === hour);
  if (slot != null || o.force) {
    const key = today + '|' + (slot != null ? slot : 'x');
    if (!st.target[key]) {
      const days = [];
      for (let i = 0; days.length < 3 && i < 7; i++) {
        const d = B.addDay(today, i);
        if (new Date(Date.parse(d + 'T12:00:00Z')).getUTCDay() === 0) continue;
        if (i === 0 && hour >= 16) continue; // late in the day: from tomorrow
        days.push(d);
      }
      const lines = [];
      days.forEach((d) => {
        C.CITIES.forEach((c) => {
          const works = emps.some((e) => e && e.role === 'cosmetician' && e.active !== false && C.clinicOf(e.location) === c && (() => { const x = T.dayOf(doc, e.id, d); return x && x.on && !T.onLeave(appts, e.id, d); })());
          if (!works) return;
          const v = (appts || []).filter((a) => a && a.date === d && C.clinicOf(a.location) === c && !/^\s*test\b/i.test(a.clientName || '')).reduce((n, a) => n + collect(a), 0);
          if (v < TARGETS[c]) lines.push({ d, c, v });
        });
      });
      if (lines.length) {
        const dayName = (d) => (d === today ? 'Azi' : d === B.addDay(today, 1) ? 'Mâine' : ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'][new Date(Date.parse(d + 'T12:00:00Z')).getUTCDay()] + ' ' + Number(d.slice(8, 10)) + '.' + d.slice(5, 7));
        const pool = (c) => {
          const w = real.filter((l) => C.clinicOf(l.location) === c && waitingIds.has(l.stage) && Date.parse(l.createdAt) >= Date.now() - 60 * 864e5).length;
          const x = real.filter((l) => C.clinicOf(l.location) === c && cancelIds.has(l.stage) && Date.parse(l.createdAt) >= Date.now() - 60 * 864e5).length;
          return [w ? w + ' în așteptare' : '', x ? x + ' anulate' : ''].filter(Boolean).join(', ');
        };
        const cities = [...new Set(lines.map((x) => x.c))];
        await N.notifyMany(store, desk, { kind: 'alert', tone: 'warn', go: 'calendar', tag: 'lw-target-' + today + '-' + (slot != null ? slot : 'x'),
          title: 'ȚINTA ZILEI NU E ATINSĂ 🎯',
          // the first two days under target, short (the line holds 160 characters), then whom to call
          text: [...new Set(lines.map((x) => x.d))].slice(0, 2).map((d) => dayName(d) + ': ' + lines.filter((x) => x.d === d).map((x) => (x.c === 'Arad' ? 'AR ' : 'TM ') + Math.round(x.v).toLocaleString('ro-RO') + '/' + TARGETS[x.c].toLocaleString('ro-RO')).join(', ')).join(' · ') +
            ' lei. ' + ((pools) => (pools.length ? 'Sună: ' + pools.join('; ') + '.' : 'Sună leadurile în așteptare și programările anulate.'))(cities.map((c) => [c, pool(c)]).filter((x) => x[1]).map(([c, p]) => (cities.length > 1 ? (c === 'Arad' ? 'AR ' : 'TM ') : '') + p)) });
        out.target = lines.length;
      }
      st.target[key] = new Date().toISOString();
      Object.keys(st.target).forEach((k) => { if (k.slice(0, 10) < B.addDay(today, -3)) delete st.target[k]; });
    }
  }
  await writeJSON(STATE, st);
  return out;
}

module.exports = { run, collect, TARGETS };
