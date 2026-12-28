// POST /api/portal-fiole, „Caietul de fiole” (the owner, 28.12): the antirid scheme allows one ampoule per treatment; a 5 ml
// ampoule or a cocktail serves the next clients of the same day, closed with the dropper cap, labelled, in the fridge,
// and thrown away in the evening. Here the team notes what it opened, at how many clients it went, and how it ended, so
// nothing stays open overnight and the owner sees where the ampoules go. Every signed-in person; each sees her clinic,
// the owner both.
//   { action: 'get', city? }                      → { types, city, cities, open: [...], days: [{ date, items }] }
//   { action: 'open', parts: [type], other, city } an ampoule (one type) or a cocktail (2-3 types); counts the first client
//   { action: 'use', id }                         one more client from it
//   { action: 'end', id, how: 'terminata' | 'aruncata' }
//   { action: 'del', id }                         a mistake: the one who wrote it (in the first hour) or the owner / manager
// Data: data/fiole.json { items: [{ id, city, parts, other, at, byId, by, uses: [{ at, byId, by }], end, endAt, endBy }] }

const crypto = require('crypto');
const { readJSON, writeJSON } = require('./_lib/store');
const { requireAuth } = require('./_lib/auth');
const R = require('./_lib/roles');

const KEY = 'data/fiole.json';
const KEEP_DAYS = 120;
const CITIES = ['Timișoara', 'Arad'];
const TYPES = [
  { key: 'argirelina', name: 'Argirelină', ml: 2 },
  { key: 'siliciu', name: 'Siliciu organic', ml: 5 },
  { key: 'dmae', name: 'DMAE', ml: 5 },
  { key: 'colagen', name: 'Colagen piruvat', ml: 2 },
  { key: 'vitc', name: 'Vitamina C', ml: 5 },
];
const clip = (v, n) => String(v == null ? '' : v).replace(/[<>]/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
const nowISO = () => new Date().toISOString();
const dayRO = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(iso));
const cityOf = (v) => (/arad/i.test(String(v || '')) ? 'Arad' : /timi/i.test(String(v || '')) ? 'Timișoara' : '');

async function load() {
  const d = await readJSON(KEY, null).catch(() => null);
  return { items: Array.isArray(d && d.items) ? d.items : [] };
}
async function save(d) {
  const cut = Date.now() - KEEP_DAYS * 864e5;
  d.items = d.items.filter((x) => !x.end || Date.parse(x.endAt || x.at) > cut);
  await writeJSON(KEY, d);
}
async function whoAmI(session) {
  const emps = await readJSON('data/employees.json', []).catch(() => []);
  const e = (Array.isArray(emps) ? emps : []).find((x) => x && x.id === session.employeeId) || {};
  let by = e.name || '';
  try { by = (await require('./_lib/activity').whoName(session.employeeId)) || by; } catch (err) { /* the name stays */ }
  return { by: clip(by, 60), city: cityOf(e.location) };
}
const view = (x) => ({ id: x.id, city: x.city, parts: x.parts, other: x.other || '', at: x.at, by: x.by || '', uses: (x.uses || []).length,
  usesAt: (x.uses || []).map((u) => u.at), end: x.end || '', endAt: x.endAt || '', endBy: x.endBy || '' });

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }
  const session = await requireAuth(req, res);
  if (!session) return;
  const b = req.body || {};
  const fail = (code, error, message) => res.status(code).json(message ? { error, message } : { error });
  try {
    const me = await whoAmI(session);
    const boss = R.canManage(session) || session.role === 'admin';
    // her clinic; the owner and a manager pick one (or see both)
    const city = boss ? (CITIES.includes(b.city) ? b.city : '') : me.city;
    const mine = (x) => !city || x.city === city;
    const answer = async () => {
      const d = await load();
      const today = dayRO(nowISO());
      const open = d.items.filter((x) => !x.end && mine(x)).sort((a, z) => a.at.localeCompare(z.at)).map(view);
      const ended = d.items.filter((x) => x.end && mine(x) && Date.now() - Date.parse(x.endAt || x.at) < 14 * 864e5);
      const byDay = {};
      ended.forEach((x) => { const k = dayRO(x.at); (byDay[k] = byDay[k] || []).push(view(x)); });
      const days = Object.keys(byDay).sort().reverse().map((k) => ({ date: k, items: byDay[k].sort((a, z) => z.at.localeCompare(a.at)) }));
      res.status(200).json({ ok: true, types: TYPES, city, cities: boss ? CITIES : [], boss, today, open, days });
    };
    if (b.action === 'get' || !b.action) return answer();

    if (b.action === 'open') {
      const parts = Array.from(new Set((Array.isArray(b.parts) ? b.parts : []).filter((k) => TYPES.some((t) => t.key === k)))).slice(0, 3);
      const other = clip(b.other, 60);
      if (!parts.length && !other) return fail(400, 'nothing', 'Alege fiola.');
      const where = boss ? (CITIES.includes(b.city) ? b.city : me.city) : me.city;
      if (!where) return fail(400, 'no_city', 'Alege clinica.');
      const at = nowISO();
      const d = await load();
      d.items.push({ id: crypto.randomUUID().slice(0, 12), city: where, parts, other, at, byId: session.employeeId, by: me.by,
        uses: [{ at, byId: session.employeeId, by: me.by }], end: '', endAt: '', endBy: '' });
      await save(d);
      return answer();
    }
    if (['use', 'end', 'del'].includes(b.action)) {
      const d = await load();
      const x = d.items.find((i) => i.id === String(b.id || ''));
      if (!x || (!boss && x.city !== me.city)) return fail(404, 'not_found', 'Nu mai e în caiet.');
      if (b.action === 'use') {
        if (x.end) return fail(400, 'closed', 'Fiola e deja închisă în caiet.');
        x.uses = (x.uses || []).concat([{ at: nowISO(), byId: session.employeeId, by: me.by }]).slice(0, 20);
      } else if (b.action === 'end') {
        x.end = b.how === 'aruncata' ? 'aruncata' : 'terminata'; x.endAt = nowISO(); x.endBy = me.by;
      } else {
        const fresh = Date.now() - Date.parse(x.at) < 3600e3;
        if (!boss && !(fresh && x.byId === session.employeeId)) return fail(403, 'forbidden', 'Doar cine a scris-o, în prima oră.');
        d.items = d.items.filter((i) => i !== x);
      }
      await save(d);
      return answer();
    }
    return fail(400, 'unknown_action');
  } catch (err) {
    console.error('portal-fiole', err && err.message);
    return fail(500, 'server_error', 'Nu am putut salva. Încearcă din nou.');
  }
};
