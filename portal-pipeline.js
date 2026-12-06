// Centrul360 portal - Pipeline (portal.html "Pipeline" tab).
// Ported from the sales.timoceanuhr.com pipeline and taken further: editable stages, pointer
// drag & drop (mouse and touch long-press) with edge auto-scroll, a lead drawer with contact
// log / follow-up / next step / booking straight into the Calendar, a speed-to-lead call queue,
// duplicate merge, Ctrl+K lead search and a 20s auto-refresh that never interrupts typing.
// Talks only to /api/portal-leads and /api/portal-appointments.
(function () {
  'use strict';
  const API = '/api/portal-leads';
  const REFRESH_MS = 20000;
  const COLUMN_PAGE = 60;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const ui = () => window.c360 || {
    toast: (m) => window.alert(m),
    confirm: async (o) => window.confirm(o.message || o.title),
    prompt: async (o) => window.prompt(o.title, o.value || ''),
  };

  // ------------------------------------------------------------------ icons (Lucide paths)
  const P = {
    filter: '<path d="M22 3H2l8 9.5V19l4 2v-8.5z"/>',
    phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>',
    chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    calPlus: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M12 14v5M9.5 16.5h5"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/>',
    pen: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    left: '<path d="m15 18-6-6 6-6"/>',
    right: '<path d="m9 18 6-6-6-6"/>',
    up: '<path d="m18 15-6-6-6 6"/>',
    down: '<path d="m6 9 6 6 6-6"/>',
    userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M19 8v6M22 11h-6"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
    repeat: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8M21 3v5h-5M21 12a9 9 0 0 1-15 6.7L3 16M3 21v-5h5"/>',
    trophy: '<path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.7V17c0 .6-.5 1-1 1.2C7.8 18.8 7 20.2 7 22M14 14.7V17c0 .6.5 1 1 1.2 1.2.6 2 2 2 3.8M18 2H6v7a6 6 0 0 0 12 0z"/>',
    flame: '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.3.4 1.1 1.4 2.3 2.5 2.8z"/>',
    alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
    pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 6L2 7"/>',
    tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1"/>',
    coins: '<circle cx="8" cy="8" r="6"/><path d="M18.1 10.4A6 6 0 1 1 10.3 18M7 6h1v4M16.7 13.9l.7.7-2.8 2.8"/>',
    archive: '<rect x="2" y="3" width="20" height="5" rx="1"/><path d="M4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4"/>',
    note: '<path d="M15.5 3H5a2 2 0 0 0-2 2v14c0 1.1.9 2 2 2h14a2 2 0 0 0 2-2V8.5z"/><path d="M15 3v6h6"/>',
    target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
    ban: '<circle cx="12" cy="12" r="10"/><path d="m4.9 4.9 14.2 14.2"/>',
    facebook: '<path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z"/>',
    instagram: '<rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
    store: '<path d="m3 9 1-5h16l1 5M4 9v11h16V9M9 20v-6h6v6"/>',
  };
  // a cosmetician: no booking controls (Regulament intern, 18.11: only reception books)
  const cosm = () => !!(window.K && window.K.data && !window.K.data.isAdmin && window.K.data.me && window.K.data.me.role === 'cosmetician');
  const ic = (name, cls) => '<svg class="pl-ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (P[name] || '') + '</svg>';

  // ------------------------------------------------------------------ vocab
  const SOURCES = {
    facebook: { label: 'Facebook', icon: 'facebook' },
    instagram: { label: 'Instagram', icon: 'instagram' },
    site: { label: 'Site', icon: 'globe' },
    recomandare: { label: 'Recomandare', icon: 'users' },
    telefon: { label: 'Telefon', icon: 'phone' },
    walk_in: { label: 'Venită în clinică', icon: 'store' },
    altul: { label: 'Altul', icon: 'tag' },
  };
  const CHANNELS = { call: 'Apel', whatsapp: 'WhatsApp', sms: 'SMS', in_person: 'În clinică' };
  const PICK_CHANNELS = ['call', 'whatsapp', 'in_person']; // SMS stays only as a label on old contacts
  const OUTCOMES = {
    raspuns: { label: 'A răspuns', tone: 'good' },
    interesat: { label: 'Interesată', tone: 'good' },
    programat: { label: 'Vrea programare', tone: 'good' },
    revine: { label: 'Revine ea', tone: 'info' },
    nu_raspunde: { label: 'Nu răspunde', tone: 'warn' },
    refuz: { label: 'Nu e interesată', tone: 'bad' },
    numar_gresit: { label: 'Număr greșit', tone: 'bad' },
  };
  // Active offers only, the same list the Creative machine sells.
  // (the shared list, Admin → Oferte, the same the site and the welcome templates use; the literal list only while it
  // hasn't arrived)
  const OFFERS_FALLBACK = [
    { label: 'Facial Restart', value: 190, category: 'faciale', where: '' },
    { label: 'LipoSonix 2 zone la preț de 1', value: 640, category: 'corporale', where: '' },
    { label: 'Cavitație + EMS', value: 280, category: 'corporale', where: 'Timișoara' },
    { label: 'Cavitație 1+1', value: 280, category: 'corporale', where: 'Arad' },
    { label: 'Epilare laser Full Body', value: 490, category: 'epilare-laser', where: 'Timișoara' },
  ];
  const CITY_NAME = { timisoara: 'Timișoara', arad: 'Arad' };
  const cityName = (c) => CITY_NAME[String(c || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')] || c || '';
  const OFFERS = new Proxy([], { get(_, k) {
    const shared = (window.K && K.data && K.data.offers) || [];
    const list = shared.length ? shared.map((o) => ({ label: o.title, value: Number(o.priceNew) || 0, category: o.category || '', where: Array.isArray(o.locations) && o.locations.length === 1 ? CITY_NAME[o.locations[0]] || '' : '' })) : OFFERS_FALLBACK;
    const v = list[k]; return typeof v === 'function' ? v.bind(list) : v;
  } });
  const LOST_REASONS = ['Preț prea mare', 'Nu răspunde (3+ încercări)', 'A ales altă clinică', 'Nu e momentul', 'Distanță / locație', 'Număr greșit / spam', 'Altul'];
  const KIND_LABELS = { open: 'Lucru', booked: 'Programare', won: 'Câștigat ★', lost: 'Pierdut' };
  const COLORS = ['#4f8fd6', '#6fa8d6', '#2bb3a3', '#c9a227', '#e0835a', '#d97757', '#e05a7a', '#8b6fd0', '#2f9d62', '#8a8580'];
  const FIELD_LABELS = { name: 'nume', phone: 'telefon', email: 'email', source: 'sursă', location: 'locație', interest: 'interes', value: 'valoare' };
  const ERR = {
    missing_name: 'Completează numele.', missing_phone: 'Completează telefonul.', invalid_email: 'Email-ul nu pare corect.',
    invalid_value: 'Valoarea nu e validă.', invalid_source: 'Alege sursa.', invalid_location: 'Alege locația.',
    invalid_outcome: 'Alege cum a decurs discuția.', invalid_followup: 'Data de follow-up nu e validă.',
    need_one_won_stage: 'Trebuie exact o etapă de tip „Câștigat”.', need_one_lost_stage: 'Trebuie exact o etapă de tip „Pierdut”.',
    need_open_stage: 'Ai nevoie de cel puțin o etapă de lucru.', missing_stage_name: 'Fiecare etapă are nevoie de un nume.',
    invalid_stages: 'Lista de etape nu e validă (maxim 15).', lead_not_found: 'Leadul nu mai există, probabil a fost șters.',
    forbidden: 'Nu ai acces la asta.', invalid_date: 'Alege data programării.', missing_treatment: 'Completează tratamentul.',
    invalid_category: 'Alege categoria.', invalid_client: 'Leadul nu are nume sau telefon.', network: 'Nu am putut contacta serverul. Verifică conexiunea.',
  };
  const errText = (e) => ERR[e && e.code] || 'Nu am putut salva. Încearcă din nou.';

  // ------------------------------------------------------------------ state
  // „Creat” (Filtre): the portal's period control (portal-range.js, 2.12: exact days too); like the other filters, only while
  // the page is open (nothing kept from the last time)
  try { localStorage.removeItem('c360.range.pipeline.creat'); } catch (e) { /* nothing kept */ }
  let fRepaint = null;
  const RP = window.K.range.use('pipeline.creat', { def: 'any', extra: [['any', 'Oricând', { none: true }]], onChange: (r) => { S.f.period = r.p === 'any' ? '' : r.p + '|' + r.since + '|' + r.until; renderAll(); if (fRepaint) fRepaint(); } });
  const clearPeriod = () => { if (RP.get().p !== 'any') RP.set({ p: 'any' }); };
  const S = {
    ctx: { isAdmin: false, categories: {} },
    stages: [], leads: [], loaded: false, sig: '',
    q: '', filter: 'all', source: '', location: '', showLost: false,
    // Filtre: procedure, campaign, ad, form (from the Facebook form), stage, created in, booked yes / no
    f: { proc: '', campaign: '', ad: '', form: '', stage: '', period: '', booked: '' },
    expanded: {}, dragging: false, timer: null,
    drawer: null, // { mode: 'lead'|'new', id, section, queue, dirty }
  };
  let root, boardEl, drawerRoot;

  async function api(action, payload, url) {
    let r;
    try {
      r = await fetch(url || API, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
        body: JSON.stringify(Object.assign({ action }, payload || {})),
      });
    } catch (e) { throw Object.assign(new Error('network'), { code: 'network' }); }
    if (r.status === 401) { const j = await r.json().catch(() => ({})); location.href = '/login?' + (j.error === 'account_inactive' ? 'motiv=inactiv' : 'expirat=1') + location.hash; throw new Error('auth'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'failed'), { code: j.error });
    return j;
  }

  // ------------------------------------------------------------------ time helpers
  const MIN = 60000, HOUR = 60 * MIN, DAY = 24 * HOUR;
  const DOW = ['Dum', 'Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm'];
  const MON = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const pad = (n) => String(n).padStart(2, '0');
  const hm = (d) => pad(d.getHours()) + ':' + pad(d.getMinutes());
  function ago(iso) {
    const t = new Date(iso).getTime();
    if (!Number.isFinite(t)) return '';
    const d = Date.now() - t;
    if (d < MIN) return 'acum';
    if (d < HOUR) return Math.floor(d / MIN) + ' min';
    if (d < DAY) return Math.floor(d / HOUR) + ' h';
    if (d < 2 * DAY) return 'ieri';
    if (d < 30 * DAY) return Math.floor(d / DAY) + ' zile';
    const x = new Date(t);
    return x.getDate() + ' ' + MON[x.getMonth()];
  }
  // Sentence form of ago(): "acum 5 min", "ieri", "3 oct".
  function agoLong(iso) {
    const v = ago(iso);
    return v === 'acum' ? 'chiar acum' : /(min|h|zile)$/.test(v) ? 'acum ' + v : v;
  }
  // appointmentAt is stored as "YYYY-MM-DD HH:MM" (calendar format), show it like follow-ups.
  function apptWhen(s) {
    const m = /^(\d{4}-\d{2}-\d{2})(?: (\d{1,2}:\d{2}))?/.exec(s || '');
    if (!m) return s || '';
    const label = when(new Date(m[1] + 'T' + (m[2] || '00:00')).toISOString());
    return m[2] ? label : label.replace(/ 00:00$/, '');
  }
  function when(iso) {
    const d = new Date(iso);
    if (!Number.isFinite(d.getTime())) return '';
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diff = Math.round((day - today) / DAY);
    const label = diff === 0 ? 'Azi' : diff === 1 ? 'Mâine' : diff === -1 ? 'Ieri' : (diff > 1 && diff < 7) ? DOW[d.getDay()] : d.getDate() + ' ' + MON[d.getMonth()];
    return label + ' ' + hm(d);
  }
  const whenLow = (iso) => when(iso).replace(/^(Azi|Mâine|Ieri) /, (m) => m.toLowerCase());
  const fullDate = (iso) => { const d = new Date(iso); return Number.isFinite(d.getTime()) ? d.toLocaleString('ro-RO', { dateStyle: 'medium', timeStyle: 'short' }) : ''; };
  const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + 'T' + hm(d); };
  const fromLocalInput = (v) => (v ? new Date(v).toISOString() : '');
  // Calls only make sense while people pick up: anything outside 09:00-20:00 rolls to 10:00.
  function callableHours(d) {
    if (d.getHours() >= 20) { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); }
    else if (d.getHours() < 9) d.setHours(10, 0, 0, 0);
    return d;
  }
  function quickWhen(key) {
    const d = new Date();
    if (key === '2h') { d.setTime(d.getTime() + 2 * HOUR); d.setMinutes(Math.ceil(d.getMinutes() / 15) * 15, 0, 0); return callableHours(d); }
    if (key === 'evening') { d.setHours(18, 0, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); return d; }
    if (key === 'tomorrow') { d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d; }
    if (key === '3d') { d.setDate(d.getDate() + 3); d.setHours(10, 0, 0, 0); return d; }
    if (key === 'week') { d.setDate(d.getDate() + 7); d.setHours(10, 0, 0, 0); return d; }
    return null;
  }
  const QUICK = [['2h', 'În 2 ore'], ['evening', 'Diseară 18:00'], ['tomorrow', 'Mâine 10:00'], ['3d', 'În 3 zile'], ['week', 'Peste o săptămână']];
  // she didn't answer: the calls in a row without an answer and when to try again (the owner, 16.11): in 2 hours, the
  // next day, in 3 days, then stop („Nu răspunde”); the same rule as Ore libere → De resunat (api/_lib/followups.js)
  const RETRY = ['2h', 'tomorrow', '3d'];
  const RETRY_TXT = { '2h': 'în 2 ore', tomorrow: 'mâine la 10', '3d': 'în 3 zile' };
  function misses(l) { const a = (l.activities || []).filter((x) => x.type === 'contact'); let n = 0; for (let i = a.length - 1; i >= 0 && a[i].outcome === 'nu_raspunde'; i--) n++; return n; }

  // ------------------------------------------------------------------ derived data
  const stageById = (id) => S.stages.find((s) => s.id === id);
  const leadById = (id) => S.leads.find((l) => l.id === id);
  // the three tabs (the owner, 23.11: „separă clientele de angajate și de cele care sunt la cardurile de sărbători”).
  // What decides is what she asked for last (lead.interest is always her newest form or offer, the older ones are in
  // interestHistory): „Card de Sărbători” / „Cardul de Sărbători · 490 lei” → Carduri; a job ad's form → Angajări (those
  // normally never become leads, they are candidates in api/portal-candidates.js; this only catches one that slipped in);
  // everything else, unknowns too, → Cliente. Every lead lands in exactly one tab.
  const CARD_RE = /\bcard(ul)? de sarbatori\b/, HIRE_RE = /\bangaj|\bcandidat/, DEVICE_RE = /^aparate\b/;
  const segCache = new WeakMap();
  function segOf(l) {
    const c = segCache.get(l);
    if (c && c[0] === l.interest) return c[1];
    const what = norm(l.interest), form = what ? '' : norm(((l.forms || []).slice(-1)[0] || {}).name);
    // a machine for sale (the owner, 24.11: Aparate, his only; the server sends them to the owner alone)
    const seg = DEVICE_RE.test(what) ? 'aparate' : HIRE_RE.test(what) || HIRE_RE.test(form) ? 'angajari'
      : CARD_RE.test(what) || CARD_RE.test(form) || (!what && (l.card || l.createdBy === 'card-sarbatori')) ? 'carduri'
      // the site (the owner, 26.11: „în pipeline o secțiune cu site, acolo toate leadurile din site”): its forms, its bookings and
      // the orders started and not paid (api/_lib/pay.js checkoutLeads)
      : l.source === 'site' ? 'site' : 'clienti';
    segCache.set(l, [l.interest, seg]);
    return seg;
  }
  // without Angajări (reception, the cosmeticians) such a lead stays in Cliente, never hidden
  const tabOf = (l) => { const g = segOf(l); return g === 'angajari' && !canHire() ? 'clienti' : g; };
  const leadTab = () => (S.mode === 'carduri' ? 'carduri' : S.mode === 'angajari' ? 'angajari' : S.mode === 'aparate' ? 'aparate' : S.mode === 'site' ? 'site' : 'clienti');
  const inCityF = (l) => !S.location || l.location === S.location;
  // the pipeline of one city (Timișoara / Arad) or both, of the tab on screen: what every count and column starts from
  const cityLeads = () => S.leads.filter((l) => inCityF(l) && tabOf(l) === leadTab());
  const CITY_KEY = () => 'c360_pl_city_' + ((S.ctx.me && S.ctx.me.id) || '');
  // owner and reception choose the city; a cosmetician only ever sees her own
  const pickCity = () => !!(S.ctx.isAdmin || (S.ctx.me && (S.ctx.me.role === 'receptie' || S.ctx.me.role === 'manager')));
  function savedCity() { try { const v = localStorage.getItem(CITY_KEY()) || ''; return ['Timișoara', 'Arad'].includes(v) ? v : ''; } catch (e) { return ''; } }
  const isWorking = (l) => l.kind === 'open' || l.kind === 'booked';
  const firstName = (n) => String(n || '').trim().split(/\s+/)[0] || '';
  const fmtLei = (n) => Math.round(Number(n) || 0).toLocaleString('ro-RO') + ' lei';
  const telLink = (l) => 'tel:' + String(l.phone || '').replace(/[^\d+]/g, '');
  function avatarColor(name) {
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return COLORS[h % (COLORS.length - 1)];
  }
  const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();

  function queueList(all) {
    const w = (all ? S.leads.filter((l) => inCityF(l) && tabOf(l) !== 'angajari') : cityLeads()).filter(isWorking);
    const overdue = w.filter((l) => l.followUpState === 'overdue').sort((a, b) => (a.followUpAt < b.followUpAt ? -1 : 1));
    const fresh = w.filter((l) => l.neverContacted && l.followUpState !== 'overdue').sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));
    const today = w.filter((l) => l.followUpState === 'today' && !l.neverContacted).sort((a, b) => (a.followUpAt < b.followUpAt ? -1 : 1));
    return overdue.concat(fresh, today);
  }
  // the lead's Facebook forms: campaign, ad, form name
  const formsOf = (l) => (Array.isArray(l.forms) ? l.forms : []);
  const wasBooked = (l) => !!l.appointmentId || l.kind === 'booked' || l.kind === 'won';
  // created in the days chosen (Romania's)
  function inPeriod(iso, p) {
    if (!p) return true;
    const r = RP.get();
    if (r.p === 'any') return true;
    const t = Date.parse(iso); if (!Number.isFinite(t)) return false;
    const d = window.K.range.roDay(t);
    return (!r.since || d >= r.since) && d <= r.until;
  }
  const activeFilters = () => Object.keys(S.f).filter((k) => S.f[k]);
  function matchesF(l) {
    const f = S.f;
    if (f.proc && (l.interest || '') !== f.proc) return false;
    if (f.campaign && !formsOf(l).some((x) => x.campaign === f.campaign)) return false;
    if (f.ad && !formsOf(l).some((x) => x.ad === f.ad)) return false;
    if (f.form && !formsOf(l).some((x) => x.name === f.form)) return false;
    if (f.stage && l.stage !== f.stage) return false;
    if (f.period && !inPeriod(l.createdAt, f.period)) return false;
    if (f.booked === 'yes' && !wasBooked(l)) return false;
    if (f.booked === 'no' && wasBooked(l)) return false;
    return true;
  }
  function matches(l) {
    if (!matchesF(l)) return false;
    if (S.source && l.source !== S.source) return false;
    if (S.location && l.location !== S.location) return false;
    if (S.filter === 'queue' && !(isWorking(l) && (l.followUpState === 'overdue' || l.followUpState === 'today' || l.neverContacted))) return false;
    if (S.filter === 'overdue' && l.followUpState !== 'overdue') return false;
    if (S.filter === 'new' && !l.neverContacted) return false;
    if (S.filter === 'idle' && !l.isInactive) return false;
    if (S.q) {
      const q = norm(S.q), qd = S.q.replace(/\D/g, '');
      const hay = norm([l.name, l.email, l.interest, l.nextAction, l.location].concat((l.forms || []).map((f) => f.name)).join(' '));
      if (!hay.includes(q) && !K.phoneHit(l.phone, S.q)) return false;
    }
    return true;
  }

  // ------------------------------------------------------------------ mount
  function mount() {
    root = document.getElementById('panel-pipeline');
    if (!root || root.dataset.plMounted) return;
    if (pickCity()) S.location = savedCity();
    root.dataset.plMounted = '1';
    root.classList.add('pl-panel');
    root.innerHTML =
      '<div class="pl-kinds" role="tablist" aria-label="Ce leaduri" data-kinds></div>' +
      '<div class="pl-head">' +
        '<div><div class="k-eyebrow" data-pl-eyebrow>' + EYEBROW[leadTab()] + '</div><div class="pl-title"><h2>Pipeline</h2>' +
          (pickCity() ? K.seg('plcity', [['', 'Ambele'], ['Timișoara', 'Timișoara'], ['Arad', 'Arad']], S.location, 'pl-city') : '') +
        '</div></div>' +
        '<div class="pl-head-actions">' +
          '<button type="button" class="pl-btn is-hot" data-act="queue">' + ic('zap') + '<span>Coada de apeluri</span><b class="pl-count" data-queue-count>0</b></button>' +
          (S.ctx.isAdmin ? '<button type="button" class="pl-btn is-ghost" data-act="stages" title="Editează etapele">' + ic('sliders') + '<span>Etape</span></button>' : '') +
          '<button type="button" class="pl-btn is-primary" data-act="new">' + ic('plus') + '<span>Lead nou</span><kbd>N</kbd></button>' +
        '</div>' +
      '</div>' +
      '<div class="pl-stats" data-stats></div>' +
      (S.ctx.isAdmin ? '<div class="pl-team" data-team></div>' : '') +
      '<div class="pl-toolbar">' +
        '<label class="pl-search">' + ic('search') + '<input type="search" placeholder="Caută nume, telefon, interes…" data-search autocomplete="off" spellcheck="false"><kbd>/</kbd></label>' +
        '<div class="pl-chips" data-chips></div>' +
        '<div class="pl-filters">' +
          '<select data-filter-source aria-label="Sursă"><option value="">Toate sursele</option>' +
            Object.keys(SOURCES).map((k) => '<option value="' + k + '">' + SOURCES[k].label + '</option>').join('') + '</select>' +
          '<button type="button" class="pl-toggle" data-act="lost" aria-pressed="false">' + ic('archive') + '<span>Pierduți</span></button>' +
          '<button type="button" class="pl-toggle pl-fbtn" data-act="filters">' + ic('filter') + '<span>Filtre</span><em data-fcount hidden></em></button>' +
        '</div>' +
      '</div>' +
      '<div class="pl-factive" data-factive hidden></div>' +
      '<div class="pl-stagebar" data-stagebar></div>' +
      '<div class="pl-board" data-board><div class="pl-skeleton">' + '<div></div>'.repeat(5) + '</div></div>' +
      '<div class="pl-stagebar pl-hirebar" data-hirebar></div>' +
      '<div class="pl-board pl-hireboard" data-hire hidden></div>' +
      '<div class="pl-devbar" data-devbar hidden></div>' +
      '<div class="pl-board pl-hireboard pl-devboard" data-dev hidden></div>';
    boardEl = root.querySelector('[data-board]');
    const hireEl = root.querySelector('[data-hire]');
    let hireF = 0;
    hireEl.addEventListener('scroll', () => { if (!hireF) hireF = requestAnimationFrame(() => { hireF = 0; syncHirebar(); }); }, { passive: true });
    root.querySelector('[data-hirebar]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-hgo]');
      const col = b && hireEl.querySelector('.pl-col[data-hstage="' + b.dataset.hgo + '"]');
      if (col) hireEl.scrollTo({ left: col.offsetParent === hireEl ? col.offsetLeft : col.offsetLeft - hireEl.offsetLeft, behavior: 'smooth' });
    });
    // phones: the stage row follows the swipe, and a tap on a stage goes to it
    let syncF = 0;
    boardEl.addEventListener('scroll', () => { if (!syncF) syncF = requestAnimationFrame(() => { syncF = 0; syncStagebar(); }); }, { passive: true });
    // the phone already knows where the swipe will land: light that stage right away
    boardEl.addEventListener('scrollsnapchanging', (e) => { const c = e.snapTargetInline; if (c && c.dataset && c.dataset.stage) syncStagebar(c.dataset.stage); });
    root.querySelector('[data-stagebar]').addEventListener('click', (e) => {
      const b = e.target.closest('[data-goto-stage]');
      const col = b && boardEl.querySelector('.pl-col[data-stage="' + b.dataset.gotoStage + '"]');
      if (col) boardEl.scrollTo({ left: colLeft(col), behavior: 'smooth' });
    });

    root.addEventListener('click', onRootClick);
    root.querySelector('[data-search]').addEventListener('input', (e) => { S.q = e.target.value; renderBoard(); renderChips(); });
    root.querySelector('[data-filter-source]').addEventListener('change', (e) => { S.source = e.target.value; renderAll(); });
    root.addEventListener('change', (e) => {
      const hs = e.target.closest('[data-hire-st]');
      if (hs) return moveCandidate(hs.dataset.hireSt, hs.value, hs);
      const ds = e.target.closest('[data-dev-st]');
      if (ds) return moveDevice(ds.dataset.devSt, ds.value, ds);
      if (e.target.name !== 'plcity') return;
      S.location = e.target.value;
      try { localStorage.setItem(CITY_KEY(), S.location); } catch (err) { /* private mode */ }
      renderAll();
    });
    boardEl.addEventListener('pointerdown', onPointerDown);
    boardEl.addEventListener('click', (e) => {
      if (Date.now() - lastDropAt < 350) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    window.addEventListener('resize', fitBoard);
    document.addEventListener('keydown', onKey);
    setMode(S.mode || 'clienti', true); // Cliente, or the tab a notification asked for („CANDIDAT NOU”, a card's request)
    if (canHire()) loadCandidates(); // the Angajări tab shows its count from the start
    document.addEventListener('visibilitychange', () => { if (!document.hidden && isActive()) refresh(); });
  }
  const isActive = () => root && root.classList.contains('active');

  async function load(silent) {
    try {
      const j = await api('list', { v: silent ? S.v : undefined }); // a first draw always gets the whole list
      if (j.unchanged) return; // the list is the one on screen: the server sent only its version
      S.v = j.v;
      if (window.K) window.K.emit('leads', j); // nav badge + dashboard stay in sync
      const sig = JSON.stringify([j.stages, j.leads]);
      S.stages = j.stages || [];
      S.leads = j.leads || [];
      S.loaded = true;
      if (sig !== S.sig || !silent) { S.sig = sig; renderAll(); if (S.drawer && !drawerBusy()) renderDrawer(); }
    } catch (e) {
      if (!silent && boardEl) boardEl.innerHTML = '<div class="pl-empty-board">' + ic('alert') + '<b>Nu am putut încărca pipeline-ul.</b><button type="button" class="pl-btn is-ghost" data-act="reload">Reîncearcă</button></div>';
    }
  }
  function refresh() { if (!S.dragging && !document.querySelector('.c360-dialog-root, .pl-stage-root')) load(true); }
  function startTimer() {
    clearInterval(S.timer);
    S.timer = setInterval(() => { if (isActive() && !document.hidden) refresh(); else clearInterval(S.timer); }, REFRESH_MS);
  }

  // ------------------------------------------------------------------ Angajări: the candidates' own pipeline
  // The people who applied through a job ad's form (api/portal-candidates.js), never mixed with the clients:
  // Aplicat → CV primit (by herself, once she sends a file on WhatsApp) → Sunat → Interviu → Recomandat → Angajat / Respins.
  // The owner and the manager (15.11): the manager moves them up to „Recomandat” (the owner hears it); „Angajat” is the
  // owner's decision (the server refuses it to her too). No stage does anything by itself (no account, no salary).
  const HIRE = [['nou', 'Aplicat', '#8a8580'], ['cv', 'CV primit', '#3b82f6'], ['sunat', 'Sunat', '#f59e0b'], ['interviu', 'Interviu', '#8b5cf6'], ['recomandat', 'Recomandat', '#0ea5a4'], ['angajat', 'Angajat', '#10b981'], ['respins', 'Respins', '#ef4444']];
  const canHire = () => !!(S.ctx.isAdmin || (S.ctx.me && S.ctx.me.role === 'manager'));
  const ownerHires = () => !!S.ctx.isAdmin; // only the owner sets „Angajat”
  let hireList = null;
  // [key, label, the label on a phone with five tabs (26.11: „Carduri de Sărbători” broke inside a word at 360px)]
  const KINDS = [['clienti', 'Cliente'], ['site', 'Site'], ['angajari', 'Angajări'], ['carduri', 'Carduri de Sărbători', 'Carduri'], ['aparate', 'Aparate']];
  const EYEBROW = { clienti: 'Vânzări', site: 'Site', angajari: 'Angajări', carduri: 'Carduri de Sărbători', aparate: 'Aparate' };
  const kinds = () => KINDS.filter(([k]) => (k !== 'angajari' || canHire()) && (k !== 'aparate' || S.ctx.isAdmin));
  // the tab bar: each kind with how many are in it (in the city chosen; the lost leads and the turned-down candidates not
  // counted), the thumb slides to the tab tapped
  function renderKinds() {
    const bar = root && root.querySelector('[data-kinds]');
    if (!bar) return;
    const n = { clienti: 0, site: 0, angajari: 0, carduri: 0, aparate: 0 };
    S.leads.forEach((l) => { if (inCityF(l) && l.kind !== 'lost') n[tabOf(l)]++; });
    (hireList || []).forEach((c) => { if ((!S.location || !c.location || c.location === S.location) && c.status !== 'respins') n.angajari++; });
    const cur = leadTab(), list = kinds();
    const known = (k) => S.loaded && (k !== 'angajari' || hireList);
    bar.style.setProperty('--n', list.length);
    bar.style.setProperty('--at', Math.max(0, list.findIndex(([k]) => k === cur)));
    const tight = list.length >= 5 && window.matchMedia('(max-width: 640px)').matches;
    bar.innerHTML = '<i class="pl-kinds-thumb" aria-hidden="true"></i>' + list.map(([k, label, short]) => '<button type="button" role="tab" data-kind="' + k + '" aria-selected="' + (k === cur) + '"' +
      (k === cur ? ' class="is-on"' : '') + (tight && short ? ' aria-label="' + label + '"' : '') + '><span>' + (tight && short ? short : label) + '</span><b>' + (known(k) ? n[k] : '…') + '</b></button>').join('');
  }
  function setMode(m, quiet) {
    if (!KINDS.some(([k]) => k === m) || (m === 'angajari' && !canHire()) || (m === 'aparate' && !S.ctx.isAdmin)) m = 'clienti';
    const was = leadTab();
    S.mode = m;
    if (!root) return;
    root.classList.toggle('is-hire', m === 'angajari');
    root.classList.toggle('is-cards', m === 'carduri');
    root.classList.toggle('is-dev', m === 'aparate');
    root.querySelector('[data-hire]').hidden = m !== 'angajari';
    root.querySelector('[data-dev]').hidden = m !== 'aparate';
    root.querySelector('[data-devbar]').hidden = m !== 'aparate';
    const eb = root.querySelector('[data-pl-eyebrow]');
    if (eb) eb.textContent = EYEBROW[m];
    if (m === 'angajari' && !quiet) loadCandidates();
    if (was !== m) {
      // another kind of lead: the filters made for the last tab's leads don't carry over
      S.filter = 'all'; Object.keys(S.f).forEach((k) => { S.f[k] = ''; }); clearPeriod();
      // the new tab's board slides in from the side of the tab tapped
      if (!quiet && !reduceMotion) {
        const pane = root.querySelector(m === 'angajari' ? '[data-hire]' : m === 'aparate' ? '[data-dev]' : '[data-board]');
        const order = kinds().map(([k]) => k);
        pane.style.setProperty('--dir', order.indexOf(m) > order.indexOf(was) ? 1 : -1);
        pane.classList.remove('is-swap'); void pane.offsetWidth; pane.classList.add('is-swap');
        setTimeout(() => pane.classList.remove('is-swap'), 360);
      }
    }
    if (S.loaded) renderAll(); else renderKinds(); // before the first list: only the tabs (the menu's number waits for the data)
    if (m !== 'angajari') requestAnimationFrame(fitBoard);
  }
  // a notification („CANDIDAT NOU” → #pipeline/angajari, a card's request → #pipeline/carduri): straight to that tab
  if (window.K) window.K.on('pipeline:sub', (sub) => {
    const k = { angajari: 'angajari', carduri: 'carduri', cliente: 'clienti', clienti: 'clienti', site: 'site', aparate: 'aparate' }[String(sub || '').split('/')[0]];
    if (k) { if (root) setMode(k); else S.mode = k; }
  });
  // an account made from a candidate (Echipa's form): her card shows it
  if (window.K) window.K.on('candidates:changed', () => { if (root && S.mode === 'angajari') loadCandidates(); });
  async function loadCandidates() {
    try { hireList = (await K.api('/api/portal-candidates')).candidates || []; renderKinds(); if (S.mode === 'angajari') renderHire(); }
    catch (e) { root.querySelector('[data-hire]').innerHTML = '<div class="pl-empty-board">' + ic('alert') + '<b>Nu am putut încărca candidații.</b></div>'; }
  }
  async function moveCandidate(id, status, sel) {
    const c = (hireList || []).find((x) => x.id === id);
    if (status === 'angajat' && !ownerHires()) { if (sel && c) sel.value = c.status || 'nou'; K.ui().toast('Angajarea nu se face de aici. Mut-o la „Recomandat”.', 'info'); return; }
    if (c) { c.status = status; renderHire(); }
    try {
      hireList = (await K.api('/api/portal-candidates', { id, status })).candidates || hireList; renderHire();
      if (status === 'recomandat' && !ownerHires()) K.ui().toast('Recomandată.', 'success');
    } catch (e) { K.ui().toast(e.code === 'owner_only' ? 'Angajarea nu se face de aici. Mut-o la „Recomandat”.' : K.errText(e), 'error'); loadCandidates(); }
  }
  // the notes on a candidate (the interview, what she said on the phone): read and add one
  async function candidateNotes(id) {
    const c = (hireList || []).find((x) => x.id === id);
    if (!c) return;
    const past = (c.notes || []).slice(-4).map((n) => (n.by ? n.by + ', ' : '') + agoShort(n.at) + ': ' + n.text).join('\n');
    const text = await K.ui().prompt({ title: 'Notă despre ' + firstName(c.name), message: past || 'Ce a spus la telefon, cum a fost interviul, când poate începe.', label: 'Notă', multiline: true, value: '', confirmText: 'Salvează nota' });
    if (text == null || !text.trim()) return;
    try { hireList = (await K.api('/api/portal-candidates', { id, note: text })).candidates || hireList; renderHire(); K.ui().toast('Nota e salvată.', 'success'); }
    catch (e) { K.ui().toast(K.errText(e), 'error'); }
  }
  const agoShort = (t) => { try { return new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(t)); } catch (e) { return ''; } };
  function renderHire() {
    const box = root.querySelector('[data-hire]');
    const list = (hireList || []).filter((c) => !S.location || !c.location || c.location === S.location);
    const short = (q) => (/diplom/i.test(q) ? 'Diplomă' : /experien/i.test(q) ? 'Experiență' : /începe|incepe/i.test(q) ? 'Începe' : q);
    const left = box.scrollLeft;
    const options = (cur) => HIRE.filter(([v]) => ownerHires() || v !== 'angajat' || cur === 'angajat')
      .map(([v, l]) => '<option value="' + v + '"' + (v === cur ? ' selected' : '') + '>' + l + '</option>').join('');
    // a job application that came in as a lead (a form not marked as a job's): a column of its own, her sheet on a tap
    const asLeads = S.leads.filter((l) => tabOf(l) === 'angajari' && inCityF(l) && l.kind !== 'lost');
    box.innerHTML = (asLeads.length ? '<section class="pl-col" data-hstage="lead" style="--c:#8a8580"><header class="pl-col-head"><span class="pl-dot"></span><b>Venite ca lead</b><span class="pl-col-count">' + asLeads.length + '</span></header>' +
      '<div class="pl-list">' + asLeads.map(cardHtml).join('') + '</div></section>' : '') + HIRE.map(([id, name, color]) => {
      const all = list.filter((c) => (c.status || 'nou') === id);
      return '<section class="pl-col" data-hstage="' + id + '" style="--c:' + color + '"><header class="pl-col-head"><span class="pl-dot"></span><b>' + name + '</b><span class="pl-col-count">' + all.length + '</span></header>' +
        '<div class="pl-list">' + (all.length ? all.map((c) => {
          const cur = c.status || 'nou', locked = cur === 'angajat' && !ownerHires();
          const last = (c.notes || []).slice(-1)[0];
          return '<article class="pl-card hire-card">' +
          '<div class="pl-card-top"><b class="pl-name">' + esc(c.name) + '</b><span class="pl-age">' + ago(c.at) + '</span></div>' +
          '<div class="pl-card-sub">' + esc(c.phone) + ' · ' + (c.location ? esc(cityName(c.location)) : 'fără oraș') + '</div>' +
          ((c.answers || []).length ? '<div class="hire-ans">' + c.answers.map((x) => '<span><em>' + esc(short(x.q)) + '</em> ' + esc(x.a) + '</span>').join('') + '</div>' : '') +
          (last ? '<div class="hire-note">' + ic('note') + '<span>' + esc(last.text) + '<small>' + esc((last.by ? last.by + ' · ' : '') + agoShort(last.at)) + ((c.notes || []).length > 1 ? ' · ' + c.notes.length + ' note' : '') + '</small></span></div>' : '') +
          '<div class="pl-tags">' + (c.cv ? '<button type="button" class="pl-tag is-accent hire-cv" data-preview="' + esc(c.cv.url) + '" data-pv-kind="' + esc(c.cv.kind) + '" data-pv-name="' + esc(c.cv.name) + '">📄 Vezi CV-ul</button>' : c.cvFile ? '<span class="pl-tag is-accent">📄 CV trimis</span>' : c.replied ? '<span class="pl-tag is-mute">A răspuns pe WhatsApp</span>' : '') + '</div>' +
          // hired: her account is made from here, prefilled (the owner, 16.11: one place for the hiring)
          (cur === 'angajat' && ownerHires() ? (c.employeeId ? '<div class="hire-acc is-done">' + ic('check') + '<span>Contul e creat</span></div>'
            : '<button type="button" class="pl-btn is-primary is-sm hire-acc" data-hire-acc="' + esc(c.id) + '">' + ic('userPlus') + 'Creează contul</button>') : '') +
          '<div class="hire-row">' + (locked ? '<span class="hire-lock">' + ic('check') + 'Angajată</span>' : '<select data-hire-st="' + esc(c.id) + '" aria-label="Etapa">' + options(cur) + '</select>') +
            '<button type="button" class="pl-qbtn" title="Adaugă o notă" data-hire-note="' + esc(c.id) + '">' + ic('pen') + '</button>' +
            '<a href="tel:' + esc(String(c.phone || '').replace(/[^\d+]/g, '')) + '" class="pl-qbtn" title="Sună">' + ic('phone') + '</a>' +
            (window.C360SendCardLink && window.C360SendCardLink.can() ? '<button type="button" class="pl-qbtn" title="Trimite linkul de plată"' + window.C360SendCardLink.attrs({ phone: c.phone, name: c.name, city: c.location }) + '>' + K.icon('link', 'pl-ic') + '</button>' : '') +
            '<a href="#mesaje" class="pl-qbtn is-wa" title="Conversația pe WhatsApp" data-chat="' + esc(c.phone) + '" data-chat-name="' + esc(c.name || '') + '" data-chat-city="' + esc(c.location || '') + '">' + ic('chat') + '</a></div>' +
        '</article>'; }).join('') : '<div class="pl-col-empty">Nimeni aici</div>') + '</div></section>';
    }).join('');
    box.scrollLeft = left;
    // the stage row (phones): each stage with its count, the one on screen lit, a tap goes to it
    root.querySelector('[data-hirebar]').innerHTML = (asLeads.length ? '<button type="button" data-hgo="lead" style="--c:#8a8580"><i></i>Venite ca lead<b>' + asLeads.length + '</b></button>' : '') + HIRE.map(([id, name, color]) => '<button type="button" data-hgo="' + id + '" style="--c:' + color + '"><i></i>' + name +
      '<b>' + list.filter((c) => (c.status || 'nou') === id).length + '</b></button>').join('');
    syncHirebar();
  }
  function syncHirebar() {
    const box = root.querySelector('[data-hire]'), bar = root.querySelector('[data-hirebar]');
    let best = null, d = Infinity;
    box.querySelectorAll('.pl-col').forEach((c) => { const x = Math.abs((c.offsetParent === box ? c.offsetLeft : c.offsetLeft - box.offsetLeft) - box.scrollLeft); if (x < d) { d = x; best = c; } });
    bar.querySelectorAll('[data-hgo]').forEach((b) => {
      const on = !!best && b.dataset.hgo === best.dataset.hstage;
      if (on && !b.classList.contains('is-on')) bar.scrollTo({ left: b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
      b.classList.toggle('is-on', on);
    });
  }

  // ------------------------------------------------------------------ render: stats / chips
  function renderAll() { renderKinds(); renderStats(); renderTeam(); renderChips(); renderFilters(); renderBoard(); if (S.mode === 'angajari' && hireList) renderHire(); if (S.mode === 'aparate') renderDevices(); }
  // Aparate (the owner, 24.11): the buyers of a machine the clinic sells, the owner's only, in five columns of their own
  // (lead.devStage; api/portal-leads.js device_stage), each with her form's answers, a call, WhatsApp and the column
  const DEV = [['nou', 'Lead nou', '#4f8fd6'], ['nu_raspunde', 'Nu răspunde', '#f59e0b'], ['neinteresat', 'Neinteresat', '#8a8580'], ['interesat', 'Interesat', '#8b5cf6'], ['closed', 'Closed', '#10b981']];
  const devOf = (l) => (DEV.some(([k]) => k === l.devStage) ? l.devStage : 'nou');
  // România or abroad (the owner, 6.12: „să le diferențiez leadurile internaționale cu cele românești”): the English form for
  // the EU is named „… · Europe · EN · …” (api/_lib/ads-once.js ELY_EU); every other device form is Romanian
  const mktOf = (l) => { const f = (l.forms || []).slice(-1)[0] || l.form || {}; return /\bEurope\b|· EN ·/.test(String(f.name || '') + ' ' + String(l.interest || '')) ? 'intl' : 'ro'; };
  const MKT = [['', 'Toate'], ['ro', '🇷🇴 România'], ['intl', '🌍 Internațional']];
  function renderDevices() {
    const box = root && root.querySelector('[data-dev]');
    if (!box) return;
    const every = S.leads.filter((l) => segOf(l) === 'aparate');
    const bar = root.querySelector('[data-devbar]');
    if (bar) bar.innerHTML = MKT.map(([k, n]) => '<button type="button" class="pl-devmkt' + ((S.devMkt || '') === k ? ' is-on' : '') + '" data-devmkt="' + k + '">' + n + ' <b>' + every.filter((l) => !k || mktOf(l) === k).length + '</b></button>').join('');
    const all = every.filter((l) => !S.devMkt || mktOf(l) === S.devMkt);
    const ansOf = (l) => { const f = (l.forms || []).slice(-1)[0] || l.form || {}; return (f.answers || []).filter((x) => x && x.q && x.a && !/nume|name|telefon|phone|email/i.test(x.q)); };
    const left = box.scrollLeft;
    box.innerHTML = DEV.map(([id, name, color]) => {
      const list = all.filter((l) => devOf(l) === id).sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
      return '<section class="pl-col" data-dstage="' + id + '" style="--c:' + color + '"><header class="pl-col-head"><span class="pl-dot"></span><b>' + name + '</b><span class="pl-col-count">' + list.length + '</span></header>' +
        '<div class="pl-list">' + (list.length ? list.map((l) => '<article class="pl-card hire-card" data-id="' + esc(l.id) + '">' +
          '<div class="pl-card-top"><b class="pl-name">' + esc(l.name || 'Fără nume') + '</b><span class="pl-age">' + ago(l.createdAt) + '</span></div>' +
          '<div class="pl-card-sub"><span class="pl-mkt is-' + mktOf(l) + '">' + (mktOf(l) === 'intl' ? '🌍 Internațional' : '🇷🇴 România') + '</span> ' + esc(l.phone || '') + '</div>' +
          (ansOf(l).length ? '<div class="hire-ans">' + ansOf(l).map((x) => '<span><em>' + esc(x.q) + '</em> ' + esc(x.a) + '</span>').join('') + '</div>' : '') +
          '<div class="hire-row" data-quick><select data-dev-st="' + esc(l.id) + '" aria-label="Etapa">' + DEV.map(([v, n]) => '<option value="' + v + '"' + (v === devOf(l) ? ' selected' : '') + '>' + n + '</option>').join('') + '</select>' +
            '<a href="tel:' + esc(String(l.phone || '').replace(/[^\d+]/g, '')) + '" class="pl-qbtn" title="Sună">' + ic('phone') + '</a>' +
            '<a href="#mesaje" class="pl-qbtn is-wa" title="Conversația pe WhatsApp" data-chat="' + esc(l.phone || '') + '" data-chat-name="' + esc(l.name || '') + '" data-chat-city="' + esc(l.location || '') + '">' + ic('chat') + '</a></div>' +
          '</article>').join('') : '<div class="pl-col-empty">Nimeni aici</div>') + '</div></section>';
    }).join('');
    box.scrollLeft = left;
  }
  async function moveDevice(id, st, sel) {
    const l = S.leads.find((x) => x.id === id);
    if (!l) return;
    const was = l.devStage;
    l.devStage = st; renderDevices();
    try { await K.api('/api/portal-leads', { action: 'device_stage', leadId: id, devStage: st }); }
    catch (err) { l.devStage = was; renderDevices(); K.ui().toast(K.errText(err), 'error'); }
  }
  // the filters in use, as chips (each one off with ✕) and what they find
  const F_LABEL = { proc: 'Procedură', campaign: 'Campanie', ad: 'Reclamă', form: 'Formular', stage: 'Etapă', period: 'Creat', booked: 'Programare' };
  const fValue = (k, v) => (k === 'stage' ? (stageById(v) || {}).name || v : k === 'period' ? RP.get().label : k === 'booked' ? (v === 'yes' ? 'cu programare' : 'fără programare') : v);
  function renderFilters() {
    const box = root.querySelector('[data-factive]'), cnt = root.querySelector('[data-fcount]');
    const on = activeFilters();
    cnt.hidden = !on.length; cnt.textContent = on.length;
    root.querySelector('[data-act="filters"]').classList.toggle('is-on', !!on.length);
    box.hidden = !on.length;
    if (!on.length) { box.innerHTML = ''; return; }
    const found = cityLeads().filter(matches);
    const booked = found.filter(wasBooked).length, won = found.filter((l) => l.kind === 'won').length;
    box.innerHTML = on.map((k) => '<button type="button" class="pl-fchip" data-fclear="' + k + '"><small>' + F_LABEL[k] + '</small>' + esc(fValue(k, S.f[k])) + ic('x') + '</button>').join('') +
      '<button type="button" class="pl-btn is-ghost is-sm" data-fclear="*">Șterge filtrele</button>' +
      '<span class="pl-fsum"><b>' + found.length + '</b> ' + (found.length === 1 ? 'lead' : 'leaduri') + ' · <b>' + booked + '</b> programate · <b>' + won + '</b> câștigate</span>';
  }
  // Filtre: every way to narrow the board, lists made from the leads themselves
  function openFilters() {
    const K = window.K;
    const count = (vals) => { const m = new Map(); vals.filter(Boolean).forEach((v) => m.set(v, (m.get(v) || 0) + 1)); return Array.from(m.entries()).sort((a, b) => b[1] - a[1]); };
    const opts = (pairs, cur, all) => K.options([['', all]].concat(pairs.map(([v, n]) => [v, v + ' (' + n + ')'])), cur);
    const body = () => {
      const f = S.f;
      const forms = cityLeads().flatMap(formsOf);
      const ads = forms.filter((x) => !f.campaign || x.campaign === f.campaign).map((x) => x.ad);
      return '<form class="k-form pl-fform" data-fform autocomplete="off">' +
        K.field('Procedură', '<select name="proc">' + opts(count(cityLeads().map((l) => l.interest)), f.proc, 'Toate procedurile') + '</select>', 'full') +
        K.field('Campanie', '<select name="campaign">' + opts(count(forms.map((x) => x.campaign)), f.campaign, 'Toate campaniile') + '</select>', 'full') +
        K.field('Reclamă', '<select name="ad">' + opts(count(ads), f.ad, f.campaign ? 'Toate reclamele campaniei' : 'Toate reclamele') + '</select>', 'full') +
        K.field('Formular', '<select name="form">' + opts(count(forms.map((x) => x.name)), f.form, 'Toate formularele') + '</select>', 'full') +
        K.field('Etapă', '<select name="stage">' + K.options([['', 'Toate etapele']].concat(S.stages.map((s) => [s.id, s.name + ' (' + cityLeads().filter((l) => l.stage === s.id).length + ')'])), f.stage) + '</select>') +
        '<div class="k-field"><span>Creat</span>' + RP.html() + '</div>' +
        K.field('Programare', '<select name="booked">' + K.options([['', 'Toate'], ['yes', 'Cu programare'], ['no', 'Fără programare']], f.booked) + '</select>') +
        '</form>';
    };
    const foot = () => { const n = cityLeads().filter(matches).length; return '<b>' + n + '</b> ' + (n === 1 ? 'lead' : 'leaduri'); };
    const dr = K.drawer({
      title: 'Filtre', icon: 'filter', width: 460, 
      body: '<div data-fbody>' + body() + '</div>',
      footer: '<span class="pl-fcount-foot" data-ffoot>' + foot() + '</span><span class="k-grow"></span><button type="button" class="k-btn is-ghost" data-fx>Șterge filtrele</button><button type="button" class="k-btn is-primary" data-fok>Gata</button>',
      onClose() { fRepaint = null; },
      onMount(el) {
        const repaint = () => { el.querySelector('[data-fbody]').innerHTML = body(); el.querySelector('[data-ffoot]').innerHTML = foot(); };
        fRepaint = repaint;
        el.addEventListener('change', (e) => {
          const t = e.target; if (!t.name || !(t.name in S.f)) return;
          S.f[t.name] = t.value;
          if (t.name === 'campaign') S.f.ad = '';
          if (t.name === 'stage' && t.value && (stageById(t.value) || {}).kind === 'lost') S.showLost = true;
          renderAll(); repaint();
        });
        el.querySelector('[data-fx]').addEventListener('click', () => { Object.keys(S.f).forEach((k) => { S.f[k] = ''; }); clearPeriod(); renderAll(); repaint(); });
        el.querySelector('[data-fok]').addEventListener('click', () => dr.close());
      },
    });
  }

  // Owner view: what the front desk did in the pipeline today (the pipeline itself is reception's).
  function renderTeam() {
    const el = root && root.querySelector('[data-team]');
    if (!el) return;
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const per = {};
    cityLeads().forEach((l) => (l.activities || []).forEach((a) => {
      if (!a.author || a.type === 'created' || new Date(a.at) < today) return;
      const p = per[a.author] = per[a.author] || { calls: 0, bookings: 0, moves: 0, last: null, lead: '' };
      if (a.type === 'contact') p.calls++;
      if (a.type === 'booking') p.bookings++;
      if (a.type === 'stage') p.moves++;
      if (!p.last || a.at > p.last.at) { p.last = a; p.lead = l.name; }
    }));
    const people = Object.keys(per).sort((a, b) => per[b].calls + per[b].bookings - (per[a].calls + per[a].bookings));
    el.innerHTML = '<span class="pl-team-label">' + ic('users') + 'Echipa azi</span>' + (people.length ? people.map((n) => {
      const p = per[n];
      const what = p.last.type === 'contact' ? 'a contactat-o pe ' : p.last.type === 'booking' ? 'a programat-o pe ' : p.last.type === 'stage' ? 'a mutat-o pe ' : 'a lucrat la ';
      return '<span class="pl-team-person"><b>' + esc(n) + '</b>' + p.calls + ' contactări · ' + p.bookings + ' programări' +
        '<em>' + what + esc(p.lead) + ', ' + agoLong(p.last.at) + '</em></span>';
    }).join('') : '<span class="pl-team-empty">Nimeni n-a lucrat încă în pipeline azi.</span>');
  }

  function renderStats() {
    const el = root.querySelector('[data-stats]');
    const w = cityLeads().filter(isWorking);
    const overdue = w.filter((l) => l.followUpState === 'overdue');
    const fresh = w.filter((l) => l.neverContacted);
    const callNow = w.filter((l) => l.followUpState === 'overdue' || l.neverContacted);
    const booked = cityLeads().filter((l) => l.kind === 'booked');
    const ms = new Date(); ms.setDate(1); ms.setHours(0, 0, 0, 0);
    const won = cityLeads().filter((l) => l.kind === 'won' && new Date(l.stageChangedAt) >= ms);
    const oldest = fresh.slice().sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))[0];
    const bookedStage = S.stages.find((s) => s.kind === 'booked');
    const card = (key, icon, label, value, sub, tone) =>
      '<button type="button" class="pl-stat' + (tone ? ' is-' + tone : '') + (S.filter === key ? ' is-on' : '') + '" data-stat="' + key + '">' +
      '<span class="pl-stat-ic">' + ic(icon) + '</span><span class="pl-stat-label">' + label + '</span>' +
      '<b class="pl-stat-value">' + value + '</b><span class="pl-stat-sub">' + sub + '</span></button>';
    el.innerHTML =
      card('all', 'users', 'Leaduri active', w.length, fmtLei(w.reduce((s, l) => s + (l.value || 0), 0)) + ' în pipeline') +
      card('queue', 'zap', 'De sunat acum', callNow.length, overdue.length + ' întârziate · ' + fresh.length + ' noi', callNow.length ? 'hot' : '') +
      card('new', 'flame', 'Necontactați', fresh.length, oldest ? 'cel mai vechi: ' + agoLong(oldest.createdAt) : 'toți au fost sunați', fresh.length ? 'warn' : 'good') +
      card('booked', 'calendar', 'Programați', booked.length, bookedStage ? 'în „' + esc(bookedStage.name) + '”' : '-') +
      card('won', 'trophy', 'Câștigați luna asta', won.length, fmtLei(won.reduce((s, l) => s + (l.value || 0), 0)), won.length ? 'good' : '');
    const q = queueList().length;
    const qc = root.querySelector('[data-queue-count]');
    qc.textContent = q;
    qc.classList.toggle('is-zero', !q);
    if (window.K) window.K.badge('pipeline', queueList(true).length, 'hot'); // the menu: the calls of Cliente and Carduri together
  }

  function renderChips() {
    const el = root.querySelector('[data-chips]');
    const counts = {
      all: cityLeads().filter((l) => S.showLost || l.kind !== 'lost').length,
      queue: cityLeads().filter((l) => isWorking(l) && (l.followUpState === 'overdue' || l.followUpState === 'today' || l.neverContacted)).length,
      overdue: cityLeads().filter((l) => l.followUpState === 'overdue').length,
      new: cityLeads().filter((l) => l.neverContacted).length,
      idle: cityLeads().filter((l) => l.isInactive).length,
    };
    const chips = [['all', 'Toate'], ['queue', 'De sunat azi'], ['overdue', 'Întârziate'], ['new', 'Necontactați'], ['idle', 'Fără activitate']];
    el.innerHTML = chips.map(([k, label]) =>
      '<button type="button" class="pl-chip' + (S.filter === k ? ' is-on' : '') + (k === 'overdue' && counts.overdue ? ' is-alert' : '') + '" data-chip="' + k + '">' +
      label + '<span>' + counts[k] + '</span></button>').join('');
    const lostBtn = root.querySelector('[data-act="lost"]');
    lostBtn.setAttribute('aria-pressed', S.showLost ? 'true' : 'false');
  }

  // ------------------------------------------------------------------ render: board
  function fitBoard() {
    if (!boardEl || !isActive()) return;
    const top = boardEl.getBoundingClientRect().top + window.scrollY;
    const phone = window.matchMedia && window.matchMedia('(max-width:720px)').matches;
    // on a phone, room for the bottom bar (its real height: the iPhone's home bar adds to it)
    const bar = phone && document.querySelector('.c360-tabbar');
    const h = Math.max(phone ? 360 : 440, window.innerHeight - top - (bar ? bar.getBoundingClientRect().height + 16 : 24));
    boardEl.style.height = h + 'px';
  }

  function renderBoard() {
    if (!boardEl || !S.loaded) return;
    const scroll = { left: boardEl.scrollLeft, lists: {} };
    boardEl.querySelectorAll('.pl-list').forEach((l) => { scroll.lists[l.dataset.stage] = l.scrollTop; });

    if (!boardEl.dataset.entered) {
      boardEl.dataset.entered = '1';
      boardEl.classList.add('is-enter');
      setTimeout(() => boardEl.classList.remove('is-enter'), 700);
    }
    const visible = cityLeads().filter(matches);
    const stages = S.stages.filter((s) => (s.kind !== 'lost' || S.showLost) && (!S.f.stage || s.id === S.f.stage));
    // Stats "Programați"/"Câștigați" filters are column focus, not lead filters.
    const focus = S.filter === 'booked' ? 'booked' : S.filter === 'won' ? 'won' : '';
    boardEl.innerHTML = stages.map((s) => {
      const all = visible.filter((l) => l.stage === s.id).sort((a, b) => (a.position || 0) - (b.position || 0));
      const limit = S.expanded[s.id] ? all.length : COLUMN_PAGE;
      const value = all.reduce((sum, l) => sum + (l.value || 0), 0);
      return '<section class="pl-col is-' + s.kind + (focus && s.kind !== focus ? ' is-dim' : '') + '" data-stage="' + s.id + '" style="--c:' + s.color + '">' +
        '<header class="pl-col-head"><span class="pl-dot"></span><b>' + esc(s.name) + '</b>' +
        (s.kind === 'won' ? '<span class="pl-star" title="Etapa de câștig">★</span>' : '') +
        '<span class="pl-col-count">' + all.length + '</span>' +
        (value ? '<span class="pl-col-value">' + fmtLei(value) + '</span>' : '') + '</header>' +
        '<div class="pl-list" data-stage="' + s.id + '">' +
          (all.length ? all.slice(0, limit).map(cardHtml).join('') : '<div class="pl-col-empty">' + (S.q || S.filter !== 'all' || S.source || activeFilters().length ? 'Nimic aici pentru filtrul ales' : 'Trage un lead aici') + '</div>') +
          (all.length > limit ? '<button type="button" class="pl-more" data-more="' + s.id + '">Arată încă ' + (all.length - limit) + '</button>' : '') +
        '</div>' +
        (s.kind === 'won' || s.kind === 'lost' ? '' : '<button type="button" class="pl-add" data-add="' + s.id + '">' + ic('plus') + 'Adaugă lead</button>') +
      '</section>';
    }).join('');

    boardEl.scrollLeft = scroll.left;
    boardEl.querySelectorAll('.pl-list').forEach((l) => { if (scroll.lists[l.dataset.stage]) l.scrollTop = scroll.lists[l.dataset.stage]; });
    // the stage row (phones): each stage with its count, the one on screen lit
    const bar = root.querySelector('[data-stagebar]');
    if (bar) { delete bar.dataset.on; } if (bar) bar.innerHTML = stages.map((s) => '<button type="button" data-goto-stage="' + s.id + '" style="--c:' + s.color + '"><i></i>' + esc(s.name) + '<b>' + visible.filter((l) => l.stage === s.id).length + '</b></button>').join('');
    syncStagebar();
    fitBoard();
  }
  // a column's place inside the board (the board may or may not be its offset parent)
  const colLeft = (c) => (c.offsetParent === boardEl ? c.offsetLeft : c.offsetLeft - boardEl.offsetLeft);
  // which stage is on screen (the column closest to the board's left edge)
  function syncStagebar(target) {
    const bar = root && root.querySelector('[data-stagebar]');
    if (!bar || !boardEl) return;
    let id = target;
    if (!id) {
      let best = null, d = Infinity;
      boardEl.querySelectorAll('.pl-col').forEach((c) => { const x = Math.abs(colLeft(c) - boardEl.scrollLeft); if (x < d) { d = x; best = c; } });
      id = best && best.dataset.stage;
    }
    if (!id || bar.dataset.on === id) return; // the same stage: nothing to do this frame
    bar.dataset.on = id;
    bar.querySelectorAll('[data-goto-stage]').forEach((b) => {
      const on = b.dataset.gotoStage === id;
      b.classList.toggle('is-on', on);
      // keep it in view: only the row slides (scrollIntoView would also move the board and the page)
      if (on) bar.scrollTo({ left: b.offsetLeft - (bar.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' });
    });
  }

  // A lead on the board, calm: name and time on top, phone and city, the procedure on its own line,
  // then at most a few small tags. One colour only (the accent) for what needs her now: a new lead
  // not called yet and a call-back due; everything else is grey.
  function cardHtml(l) {
    const src = SOURCES[l.source] || SOURCES.altul;
    const chips = [];
    if (l.followUpState) {
      const due = l.followUpState === 'overdue' || l.followUpState === 'today';
      chips.push('<span class="pl-tag is-' + (due ? 'accent' : 'mute') + '" title="' + esc(l.nextAction || 'Revin la ea') + '">' + ic('clock') + (l.followUpState === 'overdue' ? 'Întârziat · ' : '') + when(l.followUpAt) + '</span>');
    }
    if (l.grade) chips.push('<span class="pl-tag pl-grade-t is-' + l.grade.toLowerCase() + '" title="Nota leadului">' + esc(l.grade) + '</span>');
    if (l.neverContacted) chips.push('<span class="pl-tag is-accent">Nesunat · ' + ago(l.createdAt) + '</span>');
    else if (l.isInactive) chips.push('<span class="pl-tag is-mute">' + l.idleDays + ' zile fără activitate</span>');
    if (l.appointmentAt && l.kind !== 'won') chips.push('<span class="pl-tag is-mute">' + ic('calendar') + esc(apptWhen(l.appointmentAt)) + '</span>');
    const nm = isWorking(l) ? misses(l) : 0;
    if (nm) chips.push('<span class="pl-tag is-' + (nm > 3 ? 'mute' : 'warn') + '" title="Apeluri la rând fără răspuns">' + ic('phone') + (nm > 3 ? 'Nu răspunde' : 'Fără răspuns · ' + nm) + '</span>');
    else if (l.contactCount) chips.push('<span class="pl-tag is-mute" title="Contactări">' + ic('phone') + l.contactCount + '</span>');
    if (l.kind === 'lost' && l.lostReason) chips.push('<span class="pl-tag is-mute">' + esc(l.lostReason) + '</span>');
    return '<article class="pl-card' + (l.neverContacted ? ' is-new' : '') + '" data-id="' + l.id + '" tabindex="0">' +
      '<div class="pl-card-top">' +
        (l.neverContacted ? '<i class="pl-newdot" title="Lead nou, încă nesunat"></i>' : '') +
        '<b class="pl-name">' + esc(l.name) + '</b>' +
        '<span class="pl-age" title="În etapă de ' + l.daysInStage + ' zile">' + ago(l.stageChangedAt || l.createdAt) + '</span>' +
      '</div>' +
      '<div class="pl-card-sub">' + esc(l.phone) + ' · ' + esc(cityName(l.location)) + '</div>' +
      '<div class="pl-meta" title="' + esc(src.label) + '">' + ic(src.icon) + '<span>' + esc(l.interest || src.label) + '</span>' + (l.value ? '<b>' + fmtLei(l.value) + '</b>' : '') + '</div>' +
      (chips.length ? '<div class="pl-tags">' + chips.join('') + '</div>' : '') +
      '<div class="pl-quick">' +
        '<a href="' + telLink(l) + '" class="pl-qbtn" title="Sună" data-quick="call">' + ic('phone') + '</a>' +
        '<a href="#mesaje" class="pl-qbtn is-wa" title="Conversația pe WhatsApp" data-quick="wa" data-chat="' + esc(l.phone) + '" data-chat-name="' + esc(l.name || '') + '" data-chat-city="' + esc(l.location || '') + '" data-chat-interest="' + esc(l.interest || '') + '">' + ic('chat') + '</a>' +
        (window.C360SendCardLink && window.C360SendCardLink.can() ? '<button type="button" class="pl-qbtn" title="Trimite linkul de plată"' + window.C360SendCardLink.attrs({ phone: l.phone, name: l.name, city: l.location }) + '>' + K.icon('link', 'pl-ic') + '</button>' : '') +
      '</div>' +
    '</article>';
  }

  // ------------------------------------------------------------------ events: panel
  function onRootClick(e) {
    const t = e.target;
    const kb = t.closest('[data-kind]');
    if (kb) { if (kb.dataset.kind !== leadTab()) setMode(kb.dataset.kind); return; }
    const dm = t.closest('[data-devmkt]');
    if (dm) { S.devMkt = dm.dataset.devmkt; renderDevices(); return; }
    const hn = t.closest('[data-hire-note]');
    if (hn) { candidateNotes(hn.dataset.hireNote); return; }
    const ha = t.closest('[data-hire-acc]');
    if (ha) {
      const c = (hireList || []).find((x) => x.id === ha.dataset.hireAcc);
      if (c) K.emit('team:new', { name: c.name || '', location: c.location ? cityName(c.location) : '', role: /recep/i.test(c.job || '') ? 'receptie' : /manager/i.test(c.job || '') ? 'manager' : 'cosmetician', candidateId: c.id, from: ha });
      return;
    }
    const dl = t.closest('[data-dev] .pl-card[data-id]');
    if (dl && !t.closest('[data-quick]')) return openLead(dl.dataset.id);
    if (t.closest('[data-dev]')) return;
    const hl = t.closest('[data-hire] .pl-card[data-id]');
    if (hl && !t.closest('[data-quick]')) return openLead(hl.dataset.id);
    if (t.closest('[data-hire]')) return; // the candidates' board has its own controls (portal-whatsapp opens the chats)
    const fc = t.closest('[data-fclear]');
    if (fc) { if (fc.dataset.fclear === '*') { Object.keys(S.f).forEach((k) => { S.f[k] = ''; }); clearPeriod(); } else if (fc.dataset.fclear === 'period') clearPeriod(); else S.f[fc.dataset.fclear] = ''; return renderAll(); }
    const act = t.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'new') return openNew();
      if (a === 'queue') return openQueue();
      if (a === 'stages') return openStageEditor();
      if (a === 'reload') return load();
      if (a === 'lost') { S.showLost = !S.showLost; return renderAll(); }
      if (a === 'filters') return openFilters();
    }
    const stat = t.closest('[data-stat]');
    if (stat) { const k = stat.dataset.stat; S.filter = S.filter === k ? 'all' : k; return renderAll(); }
    const chip = t.closest('[data-chip]');
    if (chip) { S.filter = chip.dataset.chip; return renderAll(); }
    const more = t.closest('[data-more]');
    if (more) { S.expanded[more.dataset.more] = true; return renderBoard(); }
    const add = t.closest('[data-add]');
    if (add) return openNew(add.dataset.add);
    const quick = t.closest('[data-quick]');
    if (quick) {
      const card = quick.closest('.pl-card');
      const l = card && leadById(card.dataset.id);
      // WhatsApp opens her conversation in Mesaje (portal-whatsapp.js); after a call, land on the outcome form so it gets logged
      if (quick.dataset.quick === 'wa') return;
      if (l) setTimeout(() => openLead(l.id, { section: 'log', channel: quick.dataset.quick === 'wa' ? 'whatsapp' : 'call' }), 250);
      return;
    }
    const card = t.closest('.pl-card');
    if (card) openLead(card.dataset.id);
  }

  function typingTarget(el) {
    return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
  }
  function onKey(e) {
    if (!isActive() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (document.querySelector('.c360-dialog-root, .c360-palette-root, .pl-stage-root, .c360-select.is-open')) return;
    if (e.key === 'Escape' && S.drawer) { e.preventDefault(); closeDrawer(); return; }
    if (typingTarget(document.activeElement)) return;
    const k = e.key.toLowerCase();
    if (S.drawer && S.drawer.mode === 'lead') {
      if (k === 'j' || e.key === 'ArrowDown') { e.preventDefault(); stepDrawer(1); return; }
      if (k === 'k' || e.key === 'ArrowUp') { e.preventDefault(); stepDrawer(-1); return; }
      if (k === 'l') { e.preventDefault(); showSection('log'); return; }
      if (k === 'p') { e.preventDefault(); const l = leadById(S.drawer.id); if (l) bookInCalendar(l); return; }
    }
    if (S.drawer) return;
    if (k === 'n') { e.preventDefault(); openNew(); }
    else if (e.key === '/') { e.preventDefault(); root.querySelector('[data-search]').focus(); }
    else if (k === 'q') { e.preventDefault(); openQueue(); }
    else if (e.key === 'Enter' && document.activeElement && document.activeElement.classList.contains('pl-card')) openLead(document.activeElement.dataset.id);
  }

  // ------------------------------------------------------------------ drag & drop
  let drag = null;
  let lastDropAt = 0;
  function onPointerDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const card = e.target.closest('.pl-card');
    if (!card || e.target.closest('a, button')) return;
    drag = { card, id: card.dataset.id, sx: e.clientX, sy: e.clientY, x: e.clientX, y: e.clientY, type: e.pointerType, started: false, timer: 0 };
    if (e.pointerType !== 'mouse') {
      card.classList.add('is-pressing');
      drag.timer = setTimeout(() => { if (drag && !drag.started) beginDrag(); }, 320);
    }
    window.addEventListener('pointermove', onPointerMove, { passive: false });
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    document.addEventListener('touchmove', blockTouchScroll, { passive: false });
  }
  function blockTouchScroll(e) { if (drag && drag.started) e.preventDefault(); }
  function onPointerMove(e) {
    if (!drag) return;
    drag.x = e.clientX; drag.y = e.clientY;
    if (!drag.started) {
      const dist = Math.hypot(drag.x - drag.sx, drag.y - drag.sy);
      if (drag.type === 'mouse' ? dist > 6 : false) beginDrag();
      else if (drag.type !== 'mouse' && dist > 10) endPointer(); // it's a scroll, not a long-press
      return;
    }
    e.preventDefault();
    moveGhost();
    placePlaceholder();
  }
  function beginDrag() {
    const d = drag;
    clearTimeout(d.timer);
    d.card.classList.remove('is-pressing');
    d.started = true;
    S.dragging = true;
    const r = d.card.getBoundingClientRect();
    d.ox = d.sx - r.left; d.oy = d.sy - r.top;
    d.ghost = d.card.cloneNode(true);
    d.ghost.classList.add('pl-ghost');
    d.ghost.style.width = r.width + 'px';
    document.body.appendChild(d.ghost);
    d.ph = document.createElement('div');
    d.ph.className = 'pl-placeholder';
    d.ph.style.height = r.height + 'px';
    d.card.after(d.ph);
    d.card.classList.add('is-src');
    boardEl.classList.add('is-dragging');
    document.documentElement.classList.add('pl-grabbing');
    if (navigator.vibrate && d.type !== 'mouse') navigator.vibrate(8);
    moveGhost();
    placePlaceholder();
    autoScroll();
  }
  function moveGhost() {
    const d = drag;
    d.ghost.style.transform = 'translate3d(' + (d.x - d.ox) + 'px,' + (d.y - d.oy) + 'px,0) rotate(2.2deg)';
  }
  function columnAt(x) {
    const cols = boardEl.querySelectorAll('.pl-col');
    for (const c of cols) { const r = c.getBoundingClientRect(); if (x >= r.left - 6 && x <= r.right + 6) return c; }
    return null;
  }
  function placePlaceholder() {
    const d = drag;
    const col = columnAt(d.x);
    boardEl.querySelectorAll('.pl-col.is-over').forEach((c) => { if (c !== col) c.classList.remove('is-over'); });
    if (!col) return;
    col.classList.add('is-over');
    const list = col.querySelector('.pl-list');
    const cards = Array.from(list.querySelectorAll('.pl-card:not(.is-src)'));
    let before = null;
    for (const c of cards) { const r = c.getBoundingClientRect(); if (d.y < r.top + r.height / 2) { before = c; break; } }
    const empty = list.querySelector('.pl-col-empty');
    if (empty) empty.style.display = 'none';
    if (!before) before = list.querySelector('.pl-more');
    if (before) { if (d.ph.nextElementSibling !== before) list.insertBefore(d.ph, before); }
    else if (list.lastElementChild !== d.ph) list.appendChild(d.ph);
  }
  function autoScroll() {
    if (!drag || !drag.started) return;
    const d = drag;
    const br = boardEl.getBoundingClientRect();
    const edge = 80;
    let moved = false;
    if (d.x < br.left + edge) { boardEl.scrollLeft -= Math.ceil((br.left + edge - d.x) / 4); moved = true; }
    else if (d.x > br.right - edge) { boardEl.scrollLeft += Math.ceil((d.x - (br.right - edge)) / 4); moved = true; }
    const col = columnAt(d.x);
    const list = col && col.querySelector('.pl-list');
    if (list) {
      const lr = list.getBoundingClientRect();
      if (d.y < lr.top + 56) { list.scrollTop -= Math.ceil((lr.top + 56 - d.y) / 3); moved = true; }
      else if (d.y > lr.bottom - 56) { list.scrollTop += Math.ceil((d.y - (lr.bottom - 56)) / 3); moved = true; }
    }
    if (moved) placePlaceholder();
    requestAnimationFrame(autoScroll);
  }
  function onPointerCancel() { if (drag && drag.started) finishDrag(false); else endPointer(); }
  function onPointerUp() {
    if (!drag) return;
    if (!drag.started) { endPointer(); return; }
    finishDrag(true);
  }
  function endPointer() {
    if (drag) { clearTimeout(drag.timer); drag.card.classList.remove('is-pressing'); }
    drag = null;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    window.removeEventListener('pointercancel', onPointerCancel);
    document.removeEventListener('touchmove', blockTouchScroll);
  }
  function finishDrag(commit) {
    const d = drag;
    lastDropAt = Date.now();
    const col = d.ph.closest('.pl-col');
    const stageId = col && col.dataset.stage;
    const prev = d.ph.previousElementSibling && d.ph.previousElementSibling.classList.contains('pl-card') ? leadById(d.ph.previousElementSibling.dataset.id) : null;
    let nextEl = d.ph.nextElementSibling;
    while (nextEl && nextEl.classList.contains('is-src')) nextEl = nextEl.nextElementSibling;
    const next = nextEl && nextEl.classList.contains('pl-card') ? leadById(nextEl.dataset.id) : null;
    const position = prev && next ? (prev.position + next.position) / 2 : prev ? prev.position + 1 : next ? next.position - 1 : 0;

    const pr = d.ph.getBoundingClientRect();
    const ghost = d.ghost;
    ghost.style.transition = reduceMotion ? 'none' : 'transform .18s cubic-bezier(.2,.8,.2,1), box-shadow .18s ease';
    ghost.style.transform = 'translate3d(' + pr.left + 'px,' + pr.top + 'px,0) rotate(0deg)';
    ghost.classList.add('is-landing');
    setTimeout(() => ghost.remove(), reduceMotion ? 0 : 190);

    boardEl.classList.remove('is-dragging');
    document.documentElement.classList.remove('pl-grabbing');
    boardEl.querySelectorAll('.pl-col.is-over').forEach((c) => c.classList.remove('is-over'));
    S.dragging = false;
    const id = d.id;
    endPointer();
    const lead = leadById(id);
    if (!commit || !stageId || !lead) { renderBoard(); return; }
    if (lead.stage === stageId && Math.abs((lead.position || 0) - position) < 1e-9) { renderBoard(); return; }
    setTimeout(() => moveLead(id, stageId, position), reduceMotion ? 0 : 150);
  }

  async function askLostReason(lead) {
    return ui().prompt({
      title: 'De ce s-a pierdut ' + firstName(lead.name) + '?', message: 'Motivul ne arată ce trebuie schimbat în ofertă sau în ritmul de follow-up.',
      label: 'Motiv', options: LOST_REASONS.map((r) => [r, r]), value: LOST_REASONS[0], confirmText: 'Marchează pierdut',
    });
  }

  async function moveLead(id, stageId, position, opts) {
    const lead = leadById(id);
    const target = stageById(stageId);
    if (!lead || !target) return;
    const changed = lead.stage !== stageId;
    let lostReason = '';
    if (changed && target.kind === 'lost') {
      lostReason = (opts && opts.lostReason) || await askLostReason(lead);
      if (lostReason == null) { renderBoard(); return; }
    }
    const before = { stage: lead.stage, position: lead.position, kind: lead.kind };
    lead.stage = stageId; lead.kind = target.kind;
    if (position != null) lead.position = position;
    renderAll();
    if (S.drawer && S.drawer.id === id) syncStepper(stageId);
    flashCard(id);
    try {
      const j = await api('move_stage', { leadId: id, stage: stageId, position, lostReason });
      replaceLead(j.lead);
      renderAll();
      if (S.drawer && S.drawer.id === id) renderDrawer();
      if (!changed) return;
      // moved by hand into the booked stage: it just moves (the desk may have booked her elsewhere); "Programează" stays on
      // her card for when the Calendar still needs it
      if (target.kind === 'won') ui().toast('Felicitări - ' + lead.name + ' e client nou. L-am adăugat în baza de clienți.', 'success');
      else ui().toast(lead.name + ' → ' + target.name, 'success');
    } catch (e) {
      Object.assign(lead, before);
      renderAll();
      ui().toast(errText(e), 'error');
    }
  }
  // The stage of the open lead: a thin bar that always fits (one piece per stage, a tap moves there),
  // under it the current stage (a tap lists every stage) and a button for the next one.
  function stageBarHtml(l, flow) {
    const at = flow.findIndex((x) => x.id === l.stage);
    const cur = flow[at] || stageById(l.stage) || { name: '', color: '#888' };
    // the next step of the way, never a side column („Anulat”, „Mesaj nelivrat”: a lead waits there, it doesn't go there
    // next); from a side column, the step it waits for (Anulat: the booked one again)
    const side = (s) => !!s && (s.id === 'anulat' || s.id === 'undelivered' || /^anulat|undeliver|nelivrat/i.test(String(s.name || '')));
    let next = null;
    if (cur.id === 'anulat' || /^anulat/i.test(String(cur.name || ''))) next = flow.find((s) => s.kind === 'booked') || null;
    else if (at >= 0) next = flow.slice(at + 1).find((s) => !side(s)) || null;
    return '<div class="pl-stage" data-stagebar>' +
      '<div class="pl-stage-bars" role="group" aria-label="Etape">' + flow.map((s, i) => '<button type="button" class="pl-sbar' + (i === at ? ' is-on' : '') + (i < at ? ' is-past' : '') + '" data-move="' + s.id + '" style="--c:' + s.color + ';--i:' + i + '" title="' + esc(s.name) + '" aria-label="Mută în ' + esc(s.name) + '"></button>').join('') + '</div>' +
      '<div class="pl-stage-row">' +
        '<button type="button" class="pl-stage-pick" data-stage-pick style="--c:' + cur.color + '"><i></i><span><small>Etapa ' + (at >= 0 ? (at + 1) + ' din ' + flow.length : '') + '</small><b>' + esc(cur.name) + '</b></span>' + ic('down') + '</button>' +
        (next ? '<button type="button" class="pl-btn is-ghost is-sm pl-stage-next" data-move="' + next.id + '" style="--c:' + next.color + '"><span>Următoarea: <b>' + esc(next.name) + '</b></span>' + ic('right') + '</button>' : '') +
      '</div></div>';
  }
  function stageMenu(btn) {
    const l = S.drawer && leadById(S.drawer.id);
    if (!l) return;
    const old = document.querySelector('.pl-stage-menu');
    if (old) { old.remove(); return; }
    const m = document.createElement('div');
    m.className = 'k-menu pl-stage-menu';
    m.innerHTML = '<div class="k-menu-label">Mută în etapa</div>' + S.stages.map((s) => '<button type="button" class="k-menu-item' + (s.id === l.stage ? ' is-current' : '') + '" data-to="' + s.id + '" style="--c:' + s.color + '"><i class="pl-mdot"></i>' + esc(s.name) + (s.id === l.stage ? ic('check') : '') + '</button>').join('');
    document.body.appendChild(m);
    const r = btn.getBoundingClientRect();
    const h = m.offsetHeight, below = r.bottom + 6 + h < window.innerHeight;
    m.style.top = (below ? r.bottom + 6 : Math.max(8, r.top - 6 - h)) + 'px';
    m.style.left = Math.max(8, Math.min(r.left, window.innerWidth - m.offsetWidth - 8)) + 'px';
    m.style.transformOrigin = below ? 'top left' : 'bottom left';
    requestAnimationFrame(() => m.classList.add('is-open'));
    const close = () => { m.classList.remove('is-open'); setTimeout(() => m.remove(), 180); document.removeEventListener('mousedown', out, true); document.removeEventListener('keydown', esc1, true); };
    const out = (e) => { if (!m.contains(e.target) && !e.target.closest('[data-stage-pick]')) close(); };
    const esc1 = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    setTimeout(() => { document.addEventListener('mousedown', out, true); document.addEventListener('keydown', esc1, true); }, 0);
    m.addEventListener('click', (e) => {
      const b = e.target.closest('[data-to]'); if (!b) return;
      close();
      if (b.dataset.to !== l.stage) moveLead(l.id, b.dataset.to, null);
    });
  }
  function centerStep() { /* the stage bar always fits now */ }
  function syncStepper(stageId) {
    const bar = drawerEl().querySelector('[data-stagebar]');
    const l = S.drawer && leadById(S.drawer.id);
    if (!bar || !l) return;
    const flow = S.stages.filter((s) => s.kind !== 'lost');
    bar.outerHTML = stageBarHtml(Object.assign({}, l, { stage: stageId }), flow);
  }
  function flashCard(id) {
    const c = boardEl.querySelector('.pl-card[data-id="' + id + '"]');
    if (c) { c.classList.add('is-flash'); setTimeout(() => c.classList.remove('is-flash'), 900); }
  }
  function replaceLead(fresh) {
    const i = S.leads.findIndex((l) => l.id === fresh.id);
    if (i === -1) S.leads.push(fresh); else S.leads[i] = fresh;
  }

  // ------------------------------------------------------------------ drawer
  function ensureDrawer() {
    if (drawerRoot) return;
    drawerRoot = document.createElement('div');
    drawerRoot.className = 'pl-drawer-root';
    drawerRoot.innerHTML = '<div class="pl-drawer-backdrop" data-close></div><aside class="pl-drawer" role="dialog" aria-modal="true" aria-label="Fișa leadului"></aside>';
    document.body.appendChild(drawerRoot);
    drawerRoot.addEventListener('click', onDrawerClick);
    drawerRoot.addEventListener('input', onDrawerInput);
    drawerRoot.addEventListener('change', onDrawerInput);
    drawerRoot.addEventListener('submit', onDrawerSubmit);
  }
  const drawerEl = () => drawerRoot.querySelector('.pl-drawer');
  function drawerBusy() {
    if (!S.drawer) return false;
    if (S.drawer.dirty || S.drawer.saving) return true;
    const a = document.activeElement;
    return !!(a && drawerRoot.contains(a) && typingTarget(a));
  }
  // the phone's Back closes the lead's sheet (one step in the history while it is open, 16.11), and she is back on the
  // board where she was, on the card she opened
  let plPushed = false;
  const onPhone = () => !!(window.matchMedia && window.matchMedia('(max-width:720px)').matches);
  window.addEventListener('popstate', () => { if (plPushed) { plPushed = false; closeDrawer(true); } });
  function openDrawerShell() {
    ensureDrawer();
    if (!drawerRoot.classList.contains('is-open')) {
      document.documentElement.classList.add('c360-noscroll');
      requestAnimationFrame(() => drawerRoot.classList.add('is-open'));
      // (a drawer that just closed for this sheet, her contact card going back to her lead: its step becomes this sheet's, as
      // K.drawer does for the sheet; the phone's Back then closes the sheet, never a step left behind)
      if (!plPushed && onPhone()) { try { if (history.state && history.state.kd) history.replaceState({ pld: 1 }, '', location.href); else history.pushState({ pld: 1 }, '', location.href); plPushed = true; } catch (e) { /* no history */ } }
    }
  }
  function closeDrawer(fromBack) {
    if (!S.drawer) return;
    const was = S.drawer.id;
    S.drawer = null;
    drawerRoot.classList.remove('is-open');
    document.documentElement.classList.remove('c360-noscroll');
    boardEl && boardEl.querySelectorAll('.pl-card.is-current').forEach((c) => c.classList.remove('is-current'));
    // closed by its X: its step goes too (a moment later: when something else took the step meanwhile, it stays theirs)
    if (plPushed && fromBack !== true) { plPushed = false; setTimeout(() => { if (history.state && history.state.pld) { try { history.back(); } catch (e) { /* none */ } } }, 0); }
    // back on the card it came from
    const card = was && boardEl && boardEl.querySelector('.pl-card[data-id="' + was + '"]');
    if (card && card.scrollIntoView) { try { card.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* old browser */ } }
  }
  function openLead(id, opts) {
    const lead = leadById(id);
    if (!lead) return false;
    if (root && tabOf(lead) !== leadTab()) setMode(tabOf(lead), true);
    const o = opts || {};
    S.drawer = { mode: 'lead', id, section: o.section || '', tab: o.section === 'log' ? 'contact' : o.section === 'details' ? 'details' : '', channel: o.channel || 'call', queue: o.queue || (S.drawer && S.drawer.queue) || null, dirty: false };
    openDrawerShell();
    renderDrawer(true);
    boardEl.querySelectorAll('.pl-card.is-current').forEach((c) => c.classList.remove('is-current'));
    const c = boardEl.querySelector('.pl-card[data-id="' + id + '"]');
    if (c) c.classList.add('is-current');
    return true;
  }
  function openNew(stageId) {
    S.drawer = { mode: 'new', stageId: stageId || '', dirty: false };
    openDrawerShell();
    renderDrawer(true);
    setTimeout(() => { const f = drawerEl().querySelector('[name="name"]'); if (f) f.focus(); }, 260);
  }
  // the city a link asked for (TM / AR / the name): the board and the queue show that clinic (when this account picks cities)
  function queueCity(c) {
    const city = { TM: 'Timișoara', AR: 'Arad' }[String(c || '').toUpperCase()] || (['Timișoara', 'Arad'].includes(c) ? c : '');
    if (!city || !pickCity() || S.location === city) return;
    S.location = city;
    const seg = root && root.querySelector('[data-k-seg="plcity"]');
    if (seg) { seg.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b.dataset.v === city)); const i = seg.querySelector('input'); if (i) i.value = city; }
    renderAll();
  }
  // the button on the board: the calls of the tab on screen; from Panou or a notification (all): every call due, Cliente
  // and Carduri together (the same number they showed), each sheet over its own tab
  function openQueue(all) {
    const q = queueList(all === true);
    if (!q.length) { ui().toast('Coada e goală, toate leadurile au fost contactate la timp.', 'success'); return; }
    openLead(q[0].id, { queue: q.map((l) => l.id), section: 'log' });
  }
  function stepDrawer(dir) {
    const d = S.drawer;
    if (!d || d.mode !== 'lead') return;
    const ids = d.queue || Array.from(boardEl.querySelectorAll('.pl-card')).map((c) => c.dataset.id);
    const i = ids.indexOf(d.id);
    const nextId = ids[i + dir];
    if (nextId && leadById(nextId)) openLead(nextId, { queue: d.queue, section: d.queue ? 'log' : '' });
    else if (d.queue && dir > 0) { ui().toast('Ai terminat coada de apeluri. Bravo!', 'success'); closeDrawer(); }
  }
  function showSection(name) {
    if (!S.drawer || S.drawer.mode !== 'lead') return;
    S.drawer.section = S.drawer.section === name ? '' : name;
    renderDrawer();
    const el = drawerEl().querySelector('[data-section="' + name + '"]');
    if (el) {
      el.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      const f = el.querySelector('textarea, input:not([type=hidden])');
      if (f && name !== 'log') setTimeout(() => f.focus({ preventScroll: true }), 200);
    }
  }

  function renderDrawer(fresh) {
    if (!S.drawer) return;
    const el = drawerEl();
    const body = el.querySelector('.pl-dbody');
    const keep = body && !fresh ? body.scrollTop : 0;
    el.innerHTML = S.drawer.mode === 'new' ? newLeadHtml() : leadHtml(leadById(S.drawer.id));
    const nb = el.querySelector('.pl-dbody');
    if (nb) nb.scrollTop = keep;
    centerStep(true);
    if (fresh) {
      el.classList.remove('is-swap'); void el.offsetWidth; el.classList.add('is-swap');
      clearTimeout(el._swapT);
      el._swapT = setTimeout(() => el.classList.remove('is-swap'), 450);
    }
  }

  function offerOptions(current) {
    const known = OFFERS.some((o) => o.label === current);
    return '<option value="">- alege oferta</option>' +
      OFFERS.map((o) => '<option value="' + esc(o.label) + '"' + (o.label === current ? ' selected' : '') + '>' + esc(o.label) + ' · ' + o.value + ' lei' + (o.where ? ' (' + o.where + ')' : '') + '</option>').join('') +
      (current && !known ? '<option selected>' + esc(current) + '</option>' : '') +
      '<option value="__custom">Altceva…</option>';
  }
  const sourceOptions = (cur) => Object.keys(SOURCES).map((k) => '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + SOURCES[k].label + '</option>').join('');
  const locationOptions = (cur) => ['Timișoara', 'Arad'].map((k) => '<option' + (k === cur ? ' selected' : '') + '>' + k + '</option>').join('');

  function newLeadHtml() {
    const d = S.drawer;
    const workStages = S.stages.filter((s) => s.kind === 'open' || s.kind === 'booked');
    return '<header class="pl-dhead"><div class="pl-dtitle"><span class="pl-avatar is-new">' + ic('userPlus') + '</span><div><h3>Lead nou</h3><p>Dacă numărul există deja, deschid fișa existentă, fără dubluri.</p></div></div>' +
      '<button type="button" class="pl-icon-btn" data-close aria-label="Închide">' + ic('x') + '</button></header>' +
      '<form class="pl-dbody pl-form" data-form="new" autocomplete="off">' +
        '<div class="pl-grid">' +
          field('Nume', '<input name="name" required maxlength="150" placeholder="ex: Andreea Popescu">', 'full') +
          field('Telefon', '<input name="phone" type="tel" required maxlength="30" placeholder="07xx xxx xxx">') +
          field('Email (opțional)', '<input name="email" type="email" maxlength="150">') +
          field('Sursă', '<select name="source">' + sourceOptions('telefon') + '</select>') +
          field('Locație', '<select name="location">' + locationOptions('Timișoara') + '</select>') +
          field('Interesată de', '<select name="interest">' + offerOptions(S.mode === 'carduri' ? 'Card de Sărbători' : '') + '</select>', 'full') +
          '<div class="pl-field full is-hidden" data-custom-interest><span>Descrie interesul</span><input name="interestCustom" maxlength="120"></div>' +
          field('Valoare estimată (lei)', '<input name="value" type="number" min="0" step="10" placeholder="0">') +
          field('Etapă', '<select name="stageId">' + workStages.map((s) => '<option value="' + s.id + '"' + (s.id === d.stageId ? ' selected' : '') + '>' + esc(s.name) + '</option>').join('') + '</select>') +
          field('Notă (opțional)', '<textarea name="note" rows="3" maxlength="1000" placeholder="Ce știm despre ea, ce a întrebat…"></textarea>', 'full') +
        '</div>' +
        '<div class="pl-form-actions"><button type="button" class="pl-btn is-ghost" data-close>Renunță</button><button type="submit" class="pl-btn is-primary">' + ic('check') + 'Adaugă lead</button></div>' +
      '</form>';
  }
  const field = (label, control, cls) => '<label class="pl-field' + (cls ? ' ' + cls : '') + '"><span>' + label + '</span>' + control + '</label>';

  // the questions of the Facebook form with her answers (end of Detalii)
  const qaHtml = (f) => (f.answers && f.answers.length ? '<dl class="pl-qa">' + f.answers.map((a) => '<div><dt>' + esc(a.q) + '</dt><dd>' + esc(a.a) + '</dd></div>').join('') + '</dl>' : '<p class="pl-muted">Formularul n-a avut întrebări.</p>');

  // The lead's sheet: name, stage and the three big actions stay on top; the rest sits in tabs, so
  // nothing is far down a long page. A new lead from a form opens on its answers, the others on
  // Contactare. Switching a tab only shows / hides (what's typed in the others stays).
  const LTABS = [['contact', 'Contactare', 'phone'], ['details', 'Detalii', 'pen'], ['history', 'Istoric', 'note']];
  const curTab = () => S.drawer.tab || 'contact';
  function tabsBar(l) {
    const t = curTab(l);
    return '<div class="pl-tabs" role="tablist">' + LTABS.map(([k, label, icn]) =>
      '<button type="button" role="tab" aria-label="' + label + '" aria-selected="' + (k === t) + '" data-ltab="' + k + '" class="' + (k === t ? 'is-on' : '') + '">' + ic(icn) + '<span>' + label + '</span>' +
      (k === 'history' ? '<em>' + (l.activities || []).length + '</em>' : '') + '</button>').join('') + '</div>';
  }
  const pane = (l, k) => ' data-pane="' + k + '"' + (curTab(l) === k ? '' : ' hidden');

  function leadHtml(l) {
    if (!l) return '<div class="pl-dbody"><p class="pl-muted">Leadul nu mai există.</p></div>';
    const d = S.drawer;
    const stage = stageById(l.stage) || { name: l.stage, color: '#8a8580', kind: 'open' };
    const src = SOURCES[l.source] || SOURCES.altul;
    const ids = d.queue || Array.from(boardEl.querySelectorAll('.pl-card')).map((c) => c.dataset.id);
    const idx = ids.indexOf(l.id);
    const nav = idx > -1 ? '<div class="pl-dnav">' +
      (d.queue ? '<span class="pl-queue-pill">' + ic('zap') + 'Coadă ' + (idx + 1) + '/' + ids.length + '</span>' : '') +
      '<button type="button" class="pl-icon-btn" data-step="-1" ' + (idx <= 0 ? 'disabled' : '') + ' title="Anterior (K)">' + ic('up') + '</button>' +
      '<button type="button" class="pl-icon-btn" data-step="1" ' + (idx >= ids.length - 1 && !d.queue ? 'disabled' : '') + ' title="Următorul (J)">' + ic('down') + '</button></div>' : '';
    const flow = S.stages.filter((s) => s.kind !== 'lost');
    const lostStage = S.stages.find((s) => s.kind === 'lost');

    return '<header class="pl-dhead">' +
        '<div class="pl-dtitle"><span class="pl-avatar" style="--c:' + avatarColor(l.name) + '">' + esc(initials(l.name)) + '</span>' +
        // her name: her contact card, on her history (2.12); its ‹ comes back to this sheet
        '<div><h3>' + (K.openPerson && K.personAttrs && K.personAttrs({ phone: l.phone }) ? '<button type="button" class="k-person" data-pl-person title="Deschide contactul"><span>' + esc(l.name) + '</span></button>' : esc(l.name)) + '</h3><p><span class="pl-src-inline is-' + l.source + '">' + ic(src.icon) + src.label + '</span> · ' + esc(cityName(l.location)) + ' · creat ' + agoLong(l.createdAt) + '</p></div></div>' +
        nav + '<button type="button" class="pl-icon-btn" data-close aria-label="Închide (Esc)">' + ic('x') + '</button>' +
      '</header>' +
      '<div class="pl-dbody">' +
        // stage stepper
        stageBarHtml(l, flow) +
        // the lead's grade (20.11): A = knows what she wants, open to a program; B = interested; C = only the offer
        '<div class="pl-grade" role="group" aria-label="Nota leadului"><span>Nota</span>' + [['A', 'Vrea program'], ['B', 'Interesată'], ['C', 'Doar oferta']].map((g) =>
          '<button type="button" class="pl-grade-b is-' + g[0].toLowerCase() + (l.grade === g[0] ? ' is-on' : '') + '" data-grade="' + g[0] + '" aria-pressed="' + (l.grade === g[0]) + '"><b>' + g[0] + '</b><small>' + g[1] + '</small></button>').join('') + '</div>' +
        (l.kind === 'lost' ? '<div class="pl-banner is-bad">' + ic('ban') + '<div><b>Pierdut</b>' + (l.lostReason ? ' · ' + esc(l.lostReason) : '') + '</div><button type="button" class="pl-btn is-ghost is-sm" data-move="' + (S.stages.find((s) => s.kind === 'open') || {}).id + '">Redeschide</button></div>' : '') +
        (l.kind === 'won' ? '<div class="pl-banner is-good">' + ic('trophy') + '<div><b>Client câștigat</b> · e în baza de clienți a clinicii.</div></div>' : '') +
        // contact row
        '<div class="pl-contact">' +
          '<a class="pl-big-action" href="' + telLink(l) + '" data-dial="call">' + ic('phone') + '<span><b>Sună</b><small>' + esc(l.phone) + '</small></span></a>' +
          '<a class="pl-big-action is-wa" href="#mesaje" data-dial="whatsapp" data-chat="' + esc(l.phone) + '" data-chat-name="' + esc(l.name || '') + '" data-chat-city="' + esc(l.location || '') + '" data-chat-interest="' + esc(l.interest || '') + '">' + ic('chat') + '<span><b>WhatsApp</b><small>conversația din Mesaje</small></span></a>' +
          // a booking is reception's (Regulament intern, 18.11): a cosmetician has no booking button, one quiet line instead
          (cosm() ? '' : '<button type="button" class="pl-big-action is-book" data-book>' + ic('calPlus') + '<span><b>' + (l.appointmentId ? 'Altă programare' : 'Programează') + '</b><small>direct în calendar</small></span></button>') +
          (window.C360SendCardLink && window.C360SendCardLink.can() ? '<button type="button" class="pl-big-action"' + window.C360SendCardLink.attrs({ phone: l.phone, name: l.name, city: l.location }) + '>' + K.icon('link', 'pl-ic') + '<span><b>Trimite linkul de plată</b><small data-cl-at>Card de Sărbători</small></span></button>' : '') +
        '</div>' + (cosm() ? '<p class="pl-quiet">Programările le face recepția.</p>' : '') +
        (l.appointmentId && l.kind !== 'won' ? '<div class="pl-appt"><span>' + ic('calendar') + '<b>Programare</b> ' + esc(apptWhen(l.appointmentAt)) + '</span>' + (cosm() ? '' : '<button type="button" class="pl-btn is-ghost is-sm" data-open-appt>' + ic('pen') + 'Modifică</button>') + '</div>' : '') +

        tabsBar(l) +
        '<div class="pl-pane"' + pane(l, 'contact') + '>' +
        // log contact
        '<section class="pl-card-sec' + (d.section === 'log' ? ' is-focus' : '') + '" data-section="log">' +
          '<div class="pl-sec-head"><h4>' + ic('phone') + 'Cum a mers contactul?</h4><span class="pl-muted">' + (l.contactCount ? l.contactCount + (l.contactCount === 1 ? ' contactare' : ' contactări') + ' · ultima ' + agoLong(l.lastContactAt) : 'Încă necontactată') + '</span></div>' +
          (l.followUpAt ? '<div class="pl-followup-now"><span class="pl-tag is-' + (l.followUpState === 'overdue' ? 'bad' : l.followUpState === 'today' ? 'warn' : 'info') + '">' + ic('clock') + 'Revin la ea ' + esc(whenLow(l.followUpAt)) + '</span><span class="pl-muted">apare în Sarcini în ziua respectivă</span><button type="button" class="pl-btn is-ghost is-sm" data-clear-next>Anulează</button></div>' : '') +
          (isWorking(l) ? noAnswerHtml(l) : '') +
          '<div class="pl-seg" data-seg="channel">' + PICK_CHANNELS.map((k) => '<button type="button" data-val="' + k + '" class="' + (k === (d.channel || 'call') ? 'is-on' : '') + '">' + CHANNELS[k] + '</button>').join('') + '</div>' +
          '<div class="pl-outcomes" data-seg="outcome">' + Object.keys(OUTCOMES).map((k) => '<button type="button" data-val="' + k + '" class="is-' + OUTCOMES[k].tone + '">' + OUTCOMES[k].label + '</button>').join('') + '</div>' +
          '<textarea class="pl-input" data-log-text rows="2" maxlength="1000" placeholder="Ce a spus? (opțional)"></textarea>' +
          '<div class="pl-follow"><span class="pl-follow-label">' + ic('clock') + 'Revin la ea</span>' +
            '<div class="pl-quickpicks" data-picks="log">' + QUICK.map(([k, t]) => '<button type="button" data-pick="' + k + '">' + t + '</button>').join('') + '</div>' +
            '<input type="datetime-local" class="pl-input" data-log-follow></div>' +
          '<div class="pl-sec-actions"><button type="button" class="pl-btn is-primary" data-save-log disabled>' + ic('check') + 'Salvează contactul</button></div>' +
        '</section>' +
        '</div>' +
        '<div class="pl-pane"' + pane(l, 'details') + '>' +
        // details
        '<section class="pl-card-sec pl-details" data-section="details"><div class="pl-sec-head"><h4>' + ic('pen') + 'Detalii</h4><span class="pl-muted">se salvează cu butonul de jos</span></div>' +
          '<form class="pl-form" data-form="details" autocomplete="off"><div class="pl-grid">' +
            field('Nume', '<input name="name" required maxlength="150" value="' + esc(l.name) + '">', 'full') +
            field('Telefon', '<input name="phone" type="tel" required maxlength="30" value="' + esc(l.phone) + '">') +
            field('Email', '<input name="email" type="email" maxlength="150" value="' + esc(l.email) + '">') +
            field('Sursă', '<select name="source">' + sourceOptions(l.source) + '</select>') +
            field('Locație', '<select name="location">' + locationOptions(l.location) + '</select>') +
            field('Interesată de', '<select name="interest">' + offerOptions(l.interest) + '</select>', 'full') +
            // the offers she signed up for before (newest first): the one above is the latest (the owner, 22.11)
            ((l.interestHistory || []).length ? '<p class="pl-field full" style="margin-top:-4px;font-size:12.5px;color:var(--muted)">Înainte: ' + l.interestHistory.slice().reverse().map((h) => esc(h.interest) + (h.until ? ' (până pe ' + esc(new Date(h.until).toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' })) + ')' : '')).join(' · ') + '</p>' : '') +
            '<div class="pl-field full is-hidden" data-custom-interest><span>Descrie interesul</span><input name="interestCustom" maxlength="120"></div>' +
            field('Valoare estimată (lei)', '<input name="value" type="number" min="0" step="10" value="' + (l.value || '') + '">') +
          '</div><div class="pl-form-actions"><button type="submit" class="pl-btn is-primary" data-save-details disabled>' + ic('check') + 'Salvează detaliile</button></div></form>' +
          // after all the details: what she answered in the Facebook form
          ((l.forms || []).length ? '<div class="pl-details-form"><h5>' + ic('facebook') + 'Răspunsuri din formularul Facebook</h5>' + qaHtml(l.forms[l.forms.length - 1]) + '</div>' : '') +
        '</section>' +
        '</div>' +
        '<div class="pl-pane"' + pane(l, 'history') + '>' +
        // note + timeline
        '<section class="pl-card-sec" data-section="timeline">' +
          '<div class="pl-sec-head"><h4>' + ic('note') + 'Istoric</h4><span class="pl-muted">' + (l.activities || []).length + ' evenimente</span></div>' +
          '<form class="pl-note" data-form="note"><textarea class="pl-input" name="text" rows="2" maxlength="1000" placeholder="Adaugă o notă… (Ctrl+Enter salvează)"></textarea><button type="submit" class="pl-btn is-ghost">Adaugă</button></form>' +
          '<ol class="pl-timeline">' + (l.activities || []).slice().reverse().map(activityHtml).join('') + '</ol>' +
        '</section>' +
        '</div>' +
        '<footer class="pl-dfoot">' +
          (l.kind !== 'lost' && lostStage ? '<button type="button" class="pl-btn is-ghost is-sm is-danger-text" data-move="' + lostStage.id + '">' + ic('ban') + 'Marchează pierdut</button>' : '') +
          (S.ctx.isAdmin ? '<button type="button" class="pl-btn is-ghost is-sm is-danger-text" data-delete>' + ic('trash') + 'Șterge definitiv</button>' : '') +
          '<span class="pl-muted">În „' + esc(stage.name) + '” de ' + l.daysInStage + (l.daysInStage === 1 ? ' zi' : ' zile') + '</span>' +
        '</footer>' +
      '</div>';
  }

  function activityHtml(a) {
    const map = {
      created: ['userPlus', 'Lead creat' + (a.text ? ' · ' + (SOURCES[a.text] ? SOURCES[a.text].label : esc(a.text)) : '')],
      stage: ['arrow', esc(a.text)],
      note: ['note', 'Notă'],
      contact: [a.channel === 'whatsapp' ? 'chat' : 'phone', (CHANNELS[a.channel] || 'Contact') + ' · ' + ((OUTCOMES[a.outcome] || {}).label || '')],
      followup: ['clock', 'Revenire'],
      booking: ['calendar', 'Programare făcută · ' + esc(String(a.text || '').replace(/^\d{4}-\d{2}-\d{2}(?: \d{1,2}:\d{2})?/, (m) => apptWhen(m)))],
      // moved, cancelled or deleted in the Calendar ("Programare mutată: 2026-10-22 14:00")
      booking_change: ['calendar', esc(String(a.text || '').replace(/\d{4}-\d{2}-\d{2}(?: \d{1,2}:\d{2})?/, (m) => apptWhen(m)))],
      edit: ['pen', 'Detalii modificate: ' + esc(String(a.text || '').split(', ').map((k) => FIELD_LABELS[k] || k).join(', '))],
      returned: ['repeat', esc(a.text)],
      // she came, paid, got money back (Calendar, Încasări): the lead follows the visit and the money (16.11)
      visit: ['check', 'A venit · ' + esc(String(a.text || '').replace(/^\d{4}-\d{2}-\d{2}(?: \d{1,2}:\d{2})?/, (m) => apptWhen(m)))],
      payment: ['coins', 'Încasare · ' + fmtLei(a.amount || 0)],
      refund: ['repeat', 'Rambursare · ' + fmtLei(a.amount || 0)],
    };
    const [icon, title] = map[a.type] || ['note', esc(a.type)];
    let detail = '';
    if (a.type === 'note' || a.type === 'contact') detail = a.text ? esc(a.text) : '';
    if (a.type === 'followup') detail = esc(String(a.text || '').replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/, (m) => when(m)));
    if (a.type === 'payment' || a.type === 'refund') detail = a.text ? esc(a.text) : '';
    const tone = a.type === 'contact' ? ' is-' + ((OUTCOMES[a.outcome] || {}).tone || 'info') : a.type === 'booking' || a.type === 'visit' || a.type === 'payment' ? ' is-good' : a.type === 'refund' ? ' is-bad' : '';
    return '<li class="pl-tl' + tone + '"><span class="pl-tl-ic">' + ic(icon) + '</span><div><div class="pl-tl-title">' + title + '</div>' +
      (detail ? '<div class="pl-tl-text">' + detail + '</div>' : '') +
      '<div class="pl-tl-meta" title="' + esc(fullDate(a.at)) + '">' + (a.author ? esc(a.author) + ' · ' : '') + agoLong(a.at) + '</div></div></li>';
  }

  // ------------------------------------------------------------------ drawer events
  function onDrawerClick(e) {
    const t = e.target;
    if (t.closest('[data-close]')) return closeDrawer();
    const d = S.drawer;
    if (!d) return;
    const step = t.closest('[data-step]');
    if (step) return stepDrawer(+step.dataset.step);
    if (d.mode !== 'lead') return;
    const l = leadById(d.id);
    if (!l) return;
    if (t.closest('[data-pl-person]')) return personOf(l);
    const stagePick = t.closest('[data-stage-pick]');
    if (stagePick) return stageMenu(stagePick);
    const gr = t.closest('[data-grade]');
    if (gr) {
      const g = l.grade === gr.dataset.grade ? '' : gr.dataset.grade;
      api('set_grade', { leadId: l.id, grade: g }).then((j) => { if (j && j.lead) { replaceLead(j.lead); renderAll(); renderDrawer(); } }).catch((e) => K.ui().toast(e.message || 'Nu am putut salva nota.', 'error'));
      return;
    }
    const move = t.closest('[data-move]');
    if (move && move.dataset.move && move.dataset.move !== l.stage) return moveLead(l.id, move.dataset.move, null);
    const lt = t.closest('[data-ltab]');
    if (lt) {
      d.tab = lt.dataset.ltab;
      drawerEl().querySelectorAll('[data-ltab]').forEach((b) => { const on = b === lt; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
      drawerEl().querySelectorAll('.pl-pane').forEach((p) => { p.hidden = p.dataset.pane !== d.tab; });
      return;
    }
    if (t.closest('[data-book]')) { const l = leadById(d.id); if (l) bookInCalendar(l); return; }
    if (t.closest('[data-open-appt]')) {
      const l = leadById(d.id);
      if (l && l.appointmentId && K.openAppointment) { closeDrawer(); K.openAppointment(l.appointmentId, String(l.appointmentAt || '').slice(0, 10)); }
      return;
    }
    const sect = t.closest('[data-section-toggle]');
    if (sect) return showSection(sect.dataset.sectionToggle);
    const dial = t.closest('[data-dial]');
    if (dial) {
      if (dial.dataset.dial === 'whatsapp') { closeDrawer(); return; } // her conversation opens in Mesaje
      d.channel = dial.dataset.dial;
      setTimeout(() => { d.section = 'log'; d.tab = 'contact'; renderDrawer(); const s = drawerEl().querySelector('[data-section="log"]'); s && s.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 300);
      return;
    }
    const segBtn = t.closest('[data-seg] > button');
    if (segBtn) {
      const seg = segBtn.parentElement;
      seg.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b === segBtn));
      if (seg.dataset.seg === 'channel') d.channel = segBtn.dataset.val;
      if (seg.dataset.seg === 'outcome') {
        const out = segBtn.dataset.val;
        const sec = seg.closest('[data-section]');
        sec.querySelector('[data-save-log]').disabled = false;
        // Smart default for "when do I try again": unanswered calls retry fast, then back off.
        const pick = out === 'nu_raspunde' ? (RETRY[misses(l)] || '') : out === 'revine' ? '3d' : out === 'interesat' || out === 'raspuns' ? 'tomorrow' : '';
        const input = sec.querySelector('[data-log-follow]');
        sec.querySelectorAll('[data-pick]').forEach((b) => b.classList.toggle('is-on', b.dataset.pick === pick));
        input.value = pick ? toLocalInput(quickWhen(pick).toISOString()) : '';
      }
      return;
    }
    const pick = t.closest('[data-pick]');
    if (pick) {
      const wrap = pick.closest('.pl-follow');
      const on = !pick.classList.contains('is-on');
      wrap.querySelectorAll('[data-pick]').forEach((b) => b.classList.toggle('is-on', on && b === pick));
      wrap.querySelector('input[type=datetime-local]').value = on ? toLocalInput(quickWhen(pick.dataset.pick).toISOString()) : '';
      return;
    }
    if (t.closest('[data-save-log]')) return saveLog(l);
    if (t.closest('[data-noanswer]')) return noAnswer(l, t.closest('[data-noanswer]'));
    if (t.closest('[data-clear-next]')) return clearFollowUp(l, t.closest('[data-clear-next]'));
    if (t.closest('[data-delete]')) return deleteLead(l);
    const sum = t.closest('summary');
    if (sum) setTimeout(() => { d.detailsOpen = sum.parentElement.open; }, 0);
  }

  function onDrawerInput(e) {
    const t = e.target;
    const form = t.closest('form');
    if (t.name === 'interest') {
      const custom = form.querySelector('[data-custom-interest]');
      custom.classList.toggle('is-hidden', t.value !== '__custom');
      if (t.value === '__custom') setTimeout(() => custom.querySelector('input').focus(), 30);
      const offer = OFFERS.find((o) => o.label === t.value);
      const val = form.querySelector('[name="value"]');
      if (offer && val && (!val.value || OFFERS.some((o) => String(o.value) === val.value))) val.value = offer.value;
      if (offer && offer.where) { const loc = form.querySelector('[name="location"]'); if (loc && e.type === 'change') loc.value = offer.where; }
    }
    if (t.matches('[data-log-follow], [data-next-follow]')) t.closest('.pl-follow').querySelectorAll('[data-pick]').forEach((b) => b.classList.remove('is-on'));
    if (form && form.dataset.form === 'details') {
      S.drawer.dirty = true;
      form.querySelector('[data-save-details]').disabled = false;
    }
    if (form && form.dataset.form === 'new') S.drawer.dirty = true;
  }

  function onDrawerSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const kind = form.dataset.form;
    if (kind === 'new') return submitNew(form);
    const l = leadById(S.drawer && S.drawer.id);
    if (!l) return;
    if (kind === 'details') return submitDetails(form, l);
    if (kind === 'note') return submitNote(form, l);
  }
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && drawerRoot && drawerRoot.contains(document.activeElement)) {
      const form = document.activeElement.closest('form');
      if (form) { e.preventDefault(); form.requestSubmit(); }
      else if (document.activeElement.matches('[data-log-text]')) { e.preventDefault(); const b = drawerEl().querySelector('[data-save-log]'); if (!b.disabled) b.click(); }
    }
  });

  function formData(form) {
    const o = {};
    new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v; });
    if (o.interest === '__custom') o.interest = o.interestCustom || '';
    delete o.interestCustom;
    return o;
  }
  async function busy(btn, fn) {
    if (btn) { btn.disabled = true; btn.classList.add('is-busy'); }
    S.drawer && (S.drawer.saving = true);
    try { return await fn(); }
    finally { if (S.drawer) S.drawer.saving = false; if (btn && btn.isConnected) { btn.disabled = false; btn.classList.remove('is-busy'); } }
  }

  async function submitNew(form) {
    const data = formData(form);
    await busy(form.querySelector('[type=submit]'), async () => {
      try {
        const j = await api('create', data);
        replaceLead(j.lead);
        S.drawer.dirty = false;
        renderAll();
        if (j.duplicate) ui().toast(j.reopened ? 'Numărul era la Pierduți, am redeschis leadul existent.' : 'Numărul există deja, am deschis fișa existentă.', 'info');
        else ui().toast('Lead adăugat. Sună-l acum, primele 5 minute contează cel mai mult.', 'success');
        openLead(j.lead.id, { section: j.duplicate ? '' : 'log' });
        flashCard(j.lead.id);
      } catch (e) { ui().toast(errText(e), 'error'); }
    });
  }
  async function submitDetails(form, l) {
    const data = formData(form);
    data.leadId = l.id;
    data.value = Number(data.value || 0);
    await busy(form.querySelector('[type=submit]'), async () => {
      try {
        const j = await api('update_details', data);
        replaceLead(j.lead); S.drawer.dirty = false; renderAll(); renderDrawer();
        ui().toast('Detalii salvate.', 'success');
      } catch (e) { ui().toast(errText(e), 'error'); }
    });
  }
  async function submitNote(form, l) {
    const text = form.text.value.trim();
    if (!text) { form.text.focus(); return; }
    await busy(form.querySelector('[type=submit]'), async () => {
      try {
        const j = await api('add_note', { leadId: l.id, text });
        replaceLead(j.lead); renderAll(); renderDrawer();
      } catch (e) { ui().toast(errText(e), 'error'); }
    });
  }
  async function saveLog(l) {
    const sec = drawerEl().querySelector('[data-section="log"]');
    const outcomeBtn = sec.querySelector('[data-seg="outcome"] .is-on');
    if (!outcomeBtn) { ui().toast(ERR.invalid_outcome, 'error'); return; }
    const outcome = outcomeBtn.dataset.val;
    const followUpAt = fromLocalInput(sec.querySelector('[data-log-follow]').value);
    const payload = {
      leadId: l.id, channel: S.drawer.channel || 'call', outcome,
      text: sec.querySelector('[data-log-text]').value.trim(),
      followUpAt,
    };
    if (outcome === 'nu_raspunde' && followUpAt && !l.nextAction) payload.nextAction = 'Sună din nou';
    if (outcome === 'nu_raspunde' && !followUpAt && misses(l) >= RETRY.length) payload.nextAction = 'Nu răspunde';
    await busy(sec.querySelector('[data-save-log]'), async () => {
      try {
        const j = await api('log_contact', payload);
        replaceLead(j.lead); renderAll();
        // she answered: a lead still at the start moved to „Contactat” on the server (j.moved); the bar shows it
        if (j.moved && S.drawer && S.drawer.id === l.id) { syncStepper(j.lead.stage); flashCard(l.id); }
        ui().toast((j.moved ? 'Contact salvat · ' + j.moved : 'Contact salvat') + (followUpAt ? ' · revii ' + whenLow(followUpAt) : ''), 'success');
        if (S.drawer && S.drawer.queue) { stepDrawer(1); return; }
        S.drawer.section = '';
        renderDrawer();
      } catch (e) { ui().toast(errText(e), 'error'); }
    });
  }
  // one tap: the call wasn't answered; the next try by the rule (or stop after the fourth)
  function noAnswerHtml(l) {
    const n = misses(l), next = RETRY[n];
    return '<div class="pl-noans"><span class="pl-muted">' + (n ? n + (n === 1 ? ' apel' : ' apeluri') + ' la rând fără răspuns' : 'Sună, apoi alege cum a mers') + '</span>' +
      '<button type="button" class="pl-btn is-ghost is-sm" data-noanswer>' + ic('phone') + 'Nu răspunde · ' + (next ? 'reîncerc ' + RETRY_TXT[next] : 'opresc') + '</button></div>';
  }
  async function noAnswer(l, btn) {
    const next = RETRY[misses(l)];
    const followUpAt = next ? quickWhen(next).toISOString() : '';
    await busy(btn, async () => {
      try {
        const j = await api('log_contact', { leadId: l.id, channel: 'call', outcome: 'nu_raspunde', text: '', followUpAt, nextAction: next ? 'Sună din nou' : 'Nu răspunde' });
        replaceLead(j.lead); renderAll();
        ui().toast(next ? 'Notat · reîncerci ' + whenLow(followUpAt) : 'Notat · nu mai sunăm, nu răspunde', 'success');
        if (S.drawer && S.drawer.queue) { stepDrawer(1); return; }
        renderDrawer();
      } catch (e) { ui().toast(errText(e), 'error'); }
    });
  }
  async function clearFollowUp(l, btn) {
    await busy(btn, async () => {
      try {
        const j = await api('set_followup', { leadId: l.id, followUpAt: '', nextAction: '' });
        replaceLead(j.lead); renderAll(); renderDrawer();
        ui().toast('Am scos revenirea.', 'success');
      } catch (e) { ui().toast(errText(e), 'error'); }
    });
  }
  // her contact card (her name in the sheet): the sheet closes for it, as for „Programează”; the card's ‹ opens the sheet again
  // (a number too short to find her by stays on the sheet; the ‹ comes back to the same queue, section, tab and channel)
  function personOf(l) {
    const id = l.id;
    if (String(l.phone || '').replace(/\D/g, '').length < 9) return;
    const d = S.drawer || {};
    const prev = { queue: d.queue || null, section: d.section || '', channel: d.channel || 'call' }, tab = d.tab;
    closeDrawer();
    K.openPerson({ phone: l.phone, name: l.name, city: l.location, tab: 'istoric', back: { label: 'lead', go: () => {
      K.closeDrawer();
      if (openLead(id, prev) !== false && S.drawer && tab != null && S.drawer.tab !== tab) { S.drawer.tab = tab; renderDrawer(true); }
    } } });
  }
  // "Programează": the Calendar's own form (cosmetician, end, price, a package, a note, the checks for a blocked time and
  // for a second booking that day); the booking links and moves her lead on the server (api/portal-appointments.js)
  function bookInCalendar(l) {
    if (cosm()) return;
    closeDrawer();
    window.K.emit('calendar:new', { clientName: l.name, clientPhone: l.phone, location: l.location, treatment: l.interest || '', amount: l.value || '', leadId: l.id });
  }
  async function deleteLead(l) {
    const ok = await ui().confirm({ title: 'Ștergi definitiv leadul?', message: l.name + ' și tot istoricul lui dispar. Dacă doar nu mai e interesat, folosește „Marchează pierdut”.', confirmText: 'Șterge definitiv', danger: true });
    if (!ok) return;
    try {
      await api('delete', { leadId: l.id });
      S.leads = S.leads.filter((x) => x.id !== l.id);
      closeDrawer(); renderAll();
      ui().toast('Lead șters.', 'success');
    } catch (e) { ui().toast(errText(e), 'error'); }
  }

  // ------------------------------------------------------------------ stage editor (admin)
  function openStageEditor() {
    if (!S.ctx.isAdmin) return;
    const draft = S.stages.map((s) => Object.assign({}, s, { count: S.leads.filter((l) => l.stage === s.id).length }));
    const reassign = {};
    let colorOpen = -1;
    const wrap = document.createElement('div');
    wrap.className = 'c360-dialog-root pl-stage-root';
    wrap.innerHTML = '<div class="c360-dialog-backdrop" data-x></div><div class="c360-dialog pl-stage-dialog" role="dialog" aria-modal="true" aria-label="Etapele pipeline-ului"></div>';
    document.body.appendChild(wrap);
    document.documentElement.classList.add('c360-noscroll');
    const box = wrap.querySelector('.pl-stage-dialog');

    function render() {
      box.innerHTML =
        '<div class="pl-stage-head"><div><h3 class="c360-dialog-title">Etapele pipeline-ului</h3><p class="c360-dialog-msg">Ordinea de aici e ordinea coloanelor. ★ Câștigat adaugă automat clientul în bază; „Programare” e etapa în care ajunge un lead programat.</p></div>' +
        '<button type="button" class="pl-icon-btn" data-x aria-label="Închide">' + ic('x') + '</button></div>' +
        '<div class="pl-stage-list">' + draft.map((s, i) =>
          '<div class="pl-st-row" data-i="' + i + '">' +
            '<div class="pl-st-move"><button type="button" data-up ' + (i === 0 ? 'disabled' : '') + ' aria-label="Mută sus">' + ic('up') + '</button><button type="button" data-down ' + (i === draft.length - 1 ? 'disabled' : '') + ' aria-label="Mută jos">' + ic('down') + '</button></div>' +
            '<button type="button" class="pl-st-color" data-color style="--c:' + s.color + '" aria-label="Culoare"></button>' +
            '<input class="pl-input pl-st-name" data-name maxlength="40" value="' + esc(s.name) + '" placeholder="Nume etapă">' +
            '<select data-kind aria-label="Tip">' + Object.keys(KIND_LABELS).map((k) => '<option value="' + k + '"' + (k === s.kind ? ' selected' : '') + '>' + KIND_LABELS[k] + '</option>').join('') + '</select>' +
            '<span class="pl-st-count">' + (s.count || 0) + '</span>' +
            '<button type="button" class="pl-icon-btn" data-del aria-label="Șterge etapa">' + ic('trash') + '</button>' +
          '</div>' +
          (colorOpen === i ? '<div class="pl-st-palette">' + COLORS.map((c) => '<button type="button" data-pick-color="' + c + '" style="--c:' + c + '"' + (c === s.color ? ' class="is-on"' : '') + '></button>').join('') + '</div>' : '')
        ).join('') + '</div>' +
        '<button type="button" class="pl-btn is-ghost pl-st-add" data-add-stage>' + ic('plus') + 'Adaugă etapă</button>' +
        '<div class="c360-dialog-actions"><button type="button" class="c360-btn is-ghost" data-x>Anulează</button><button type="button" class="c360-btn is-primary" data-save>Salvează etapele</button></div>';
    }
    function close() {
      wrap.classList.remove('is-open'); wrap.classList.add('is-closing');
      document.documentElement.classList.toggle('c360-noscroll', !!S.drawer);
      document.removeEventListener('keydown', onEsc, true);
      setTimeout(() => wrap.remove(), reduceMotion ? 0 : 200);
    }
    function onEsc(e) { if (e.key === 'Escape' && !document.querySelector('.c360-dialog-root:not(.pl-stage-root)')) { e.preventDefault(); close(); } }
    document.addEventListener('keydown', onEsc, true);
    wrap.addEventListener('input', (e) => { const row = e.target.closest('[data-i]'); if (row && e.target.matches('[data-name]')) draft[+row.dataset.i].name = e.target.value; });
    wrap.addEventListener('change', (e) => { const row = e.target.closest('[data-i]'); if (row && e.target.matches('[data-kind]')) draft[+row.dataset.i].kind = e.target.value; });
    wrap.addEventListener('click', async (e) => {
      const t = e.target;
      if (t.closest('[data-x]')) return close();
      const row = t.closest('[data-i]');
      const i = row ? +row.dataset.i : -1;
      if (t.closest('[data-up]') && i > 0) { [draft[i - 1], draft[i]] = [draft[i], draft[i - 1]]; colorOpen = -1; return render(); }
      if (t.closest('[data-down]') && i < draft.length - 1) { [draft[i + 1], draft[i]] = [draft[i], draft[i + 1]]; colorOpen = -1; return render(); }
      if (t.closest('[data-color]')) { colorOpen = colorOpen === i ? -1 : i; return render(); }
      const pc = t.closest('[data-pick-color]');
      if (pc) { draft[colorOpen].color = pc.dataset.pickColor; colorOpen = -1; return render(); }
      if (t.closest('[data-add-stage]')) {
        const lostAt = draft.findIndex((s) => s.kind === 'won');
        draft.splice(lostAt > -1 ? lostAt : draft.length, 0, { id: '', name: '', color: COLORS[draft.length % COLORS.length], kind: 'open', count: 0 });
        render();
        const inputs = box.querySelectorAll('[data-name]');
        inputs[lostAt > -1 ? lostAt : inputs.length - 1].focus();
        return;
      }
      if (t.closest('[data-del]')) {
        const s = draft[i];
        if (s.count) {
          const others = draft.filter((x, j) => j !== i && x.id);
          const target = await ui().prompt({
            title: 'Unde muți cele ' + s.count + ' leaduri?', message: '„' + (s.name || 'Etapa') + '” se șterge când salvezi.',
            label: 'Etapa nouă', options: others.map((x) => [x.id, x.name]), value: (others[0] || {}).id, confirmText: 'Mută și șterge',
          });
          if (target == null) return;
          reassign[s.id] = target;
          const dest = draft.find((x) => x.id === target);
          if (dest) dest.count = (dest.count || 0) + s.count;
        }
        draft.splice(i, 1);
        colorOpen = -1;
        return render();
      }
      if (t.closest('[data-save]')) {
        const btn = t.closest('[data-save]');
        btn.disabled = true;
        try {
          const j = await api('stages_save', { stages: draft.map(({ id, name, color, kind }) => ({ id, name, color, kind })), reassign });
          close();
          ui().toast('Etapele au fost salvate' + (j.moved ? ' · ' + j.moved + ' leaduri mutate' : '') + '.', 'success');
          load();
        } catch (err) { ui().toast(errText(err), 'error'); btn.disabled = false; }
      }
    });
    render();
    requestAnimationFrame(() => wrap.classList.add('is-open'));
  }

  // ------------------------------------------------------------------ Ctrl+K integration
  (window.c360PaletteProviders = window.c360PaletteProviders || []).push(() => {
    const open = () => { const b = document.querySelector('nav button[data-tab="pipeline"]'); if (b && !isActive()) b.click(); };
    const items = [
      { group: 'Pipeline', label: 'Lead nou', hint: 'N', icon: P.userPlus, run: () => { open(); setTimeout(() => openNew(), 120); } },
      { group: 'Pipeline', label: 'Coada de apeluri', hint: 'Q', icon: P.zap, run: () => { open(); setTimeout(() => (S.loaded ? openQueue() : load().then(openQueue)), 160); } },
    ];
    S.leads.slice(0, 400).forEach((l) => items.push({
      group: 'Leaduri', label: l.name + ' · ' + l.phone, icon: P.users,
      run: () => { open(); setTimeout(() => openLead(l.id), 160); },
    }));
    return items;
  });

  // ------------------------------------------------------------------ public
  window.C360Pipeline = {
    init(ctx) { S.ctx = Object.assign(S.ctx, ctx || {}); },
    // the leads of one form (Formulare → "Vezi leadurile"): the search box gets its name
    search(q) {
      S.q = String(q || '');
      const box = root && root.querySelector('[data-search]');
      if (box) box.value = S.q;
      renderBoard(); renderChips();
    },
    open() {
      if (window.C360_CTX) S.ctx = Object.assign(S.ctx, window.C360_CTX);
      mount();
      requestAnimationFrame(fitBoard);
      load(S.loaded);
      startTimer();
    },
    openLead, openNew, openQueue,
    // a lead's sheet opened over another section (Mesaje: the contact's picture), the Pipeline not shown (the owner, 9.11)
    async show(id, opts) {
      if (window.C360_CTX) S.ctx = Object.assign(S.ctx, window.C360_CTX);
      mount();
      if (!S.loaded || !leadById(id)) await load(S.loaded);
      return openLead(id, opts);
    },
  };
  // Lead names should be searchable from Ctrl+K before the tab is ever opened.
  if (window.K) {
    window.K.on('remote', () => { if (isActive()) refresh(); });
    window.K.on('pipeline:new', () => { if (window.C360_CTX) S.ctx = Object.assign(S.ctx, window.C360_CTX); mount(); openNew(); });
    // city (16.11, Panou → „TM 1 lead nesunat”): the queue of that clinic only, its city picked on the board too
    window.K.on('pipeline:queue', (city) => { mount(); (S.loaded ? Promise.resolve() : load()).then(() => { queueCity(city); openQueue(true); }); });
    window.K.on('pipeline:sub', (sub) => { const [p, c] = String(sub || '').split('/'); if (p === 'coada' && c) window.K.emit('pipeline:queue', c); });
    // booked from her card (or anywhere): her lead shows it at once
    window.K.on('appointment:created', (a) => { if (a && a.leadId && S.loaded) load(true); });
  }
  // Plain fetch (no login redirect), this is a background nicety, not a page load.
  document.addEventListener('DOMContentLoaded', () => setTimeout(() => {
    if (S.loaded) return;
    fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: '{"action":"list"}' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j && !S.loaded) { S.stages = j.stages || []; S.leads = j.leads || []; } })
      .catch(() => {});
  }, 1500));
})();
