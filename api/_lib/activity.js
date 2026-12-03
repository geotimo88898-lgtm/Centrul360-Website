// Activitate: every change anyone makes in the portal, in words ("Bianca a mutat programarea Ioanei Pop:
// ora 10:00 → 11:00"). Recorded in one place for every API route (auth.js calls watch() on each signed-in
// request): when a change answers OK, a line is added for the day. Nothing is written for reading, and a
// password, a token or a secret is never part of a line. The owner reads it in Admin → Activitate.
//
//   data/activity/<YYYY-MM-DD>.json  [{ id, at, by, name, role, area, go, verb, subject, detail, path, action }]
//
// The line is added after the answer is ready; on Vercel the function is kept alive for it (waitUntil),
// elsewhere the answer waits for it. A day's file is read, added to and checked, so two changes at the
// same moment both stay.

const crypto = require('crypto');
const { readJSON, writeJSON } = require('./store');

// where a change happened: the portal section (and its link), the document holding the thing changed
const ROUTES = {
  'portal-appointments': { area: 'Programări', go: 'programari', doc: 'data/appointments.json', ids: ['id'] },
  'portal-schedule': { area: 'Programări', go: 'programari' },
  'portal-leads': { area: 'Pipeline', go: 'pipeline', doc: 'data/leads.json', ids: ['leadId', 'id'] },
  'portal-contacts': { area: 'Contacte', go: 'contacte', doc: 'data/clients.json', ids: ['id'] },
  'portal-incasari': { area: 'Încasări', go: 'incasari', doc: 'data/sales.json', ids: ['id'] },
  'portal-sale': { area: 'Încasări', go: 'incasari', doc: 'data/appointments.json', ids: ['appointmentId'] },
  'portal-approve': { area: 'Aprobări', go: 'aprobari', doc: 'data/sales.json', ids: ['saleId'] },
  'portal-employees': { area: 'Echipa', go: 'angajati', doc: 'data/employees.json', ids: ['employeeId'] },
  'portal-attendance': { area: 'Condică', go: 'condica' },
  'portal-leave': { area: 'Concedii', go: 'condica', doc: 'data/leave-requests.json', ids: ['id'] },
  'portal-offers': { area: 'Oferte', go: 'oferte' },
  'portal-workflows': { area: 'Automatizări', go: 'fluxuri' },
  'portal-automation-tasks': { area: 'Sarcini', go: 'automatizari' },
  'portal-whatsapp': { area: 'Mesaje', go: 'mesaje' },
  'card-sarbatori': { area: 'Carduri de Sărbători', go: 'carduri' },
  'portal-wa': { area: 'WhatsApp', go: 'integrari' },
  'portal-integrations': { area: 'Integrări', go: 'integrari' },
  'portal-mypos': { area: 'Integrări', go: 'integrari' },
  'portal-ghl': { area: 'Integrări', go: 'integrari' },
  'portal-live': { area: 'Integrări', go: 'integrari' },
  'portal-capi': { area: 'Integrări', go: 'integrari' },
  'portal-comments': { area: 'Integrări', go: 'integrari' },
  'portal-config': { area: 'Setări', go: 'integrari' },
  'portal-academy': { area: 'Traininguri', go: 'traininguri' },
  'portal-nuki': { area: 'Traininguri', go: 'traininguri' },
  'yt-oauth': { area: 'Integrări', go: 'integrari' },
  'tt-oauth': { area: 'Integrări', go: 'integrari' },
  'portal-ai-keys': { area: 'Integrări', go: 'integrari' }, // ElevenLabs and Kling AI: saved or deleted, never the key // only „Aplică” on a change Nuki proposed is a change
  'portal-account': { area: 'Contul meu', go: '' },
  'ads-manager': { area: 'Reclame', go: 'reclame' },
  'ads-publish': { area: 'Reclame', go: 'reclame' },
  'ads-transit': { area: 'Transit reclame', go: 'transit' },
  'portal-manager': { area: 'Manager', go: 'manager' },
  'portal-legal': { area: 'Acte și autorizații', go: 'acte' },
  'portal-followups': { area: 'De sunat și pachete', go: 'programari' },
  'portal-plati': { area: 'Cheltuieli', go: 'cheltuieli' },
  'portal-salariu': { area: 'Cheltuieli și bonus', go: 'cheltuieli' },
  'portal-content': { area: 'Content', go: 'continut' },
  'portal-candidates': { area: 'Angajări', go: 'pipeline/angajari' },
  'portal-booking': { area: 'Programări online', go: 'programari' },
};
// what is only read (never a line), and routes that are not changes of the clinic's work
const READS = ['list', 'search', 'get', 'unpaid', 'thread', 'balance', 'balance_all', 'timebank', 'adjust_list', 'check', 'discover', 'profile_get',
  'details', 'defaults', 'fix_list', 'fb_form_info', 'form_info', 'push_key', 'push_test', 'push_on', 'push_off', 'prefs', 'login_config', 'tpl_sync', 'media_image', 'sync', 'step', 'pause', 'test',
  'transcribe', 'stats', 'context', 'feedback_list', 'close_prefill', 'closes_list', 'pos', 'report_draft', 'reports_list']; // (a voice note written out in Mesaje: no change of the clinic's work)
// what only reads in one route (an action name another route uses for a change stays a change there)
const READS_IN = {
  'card-sarbatori': ['scan'],
  'portal-followups': ['free', 'packages', 'counts', 'recontact', 'people', 'sheet'],
  'portal-appointments': ['orphans'],
  'portal-schedule': ['break_info', 'preview_weeks'],
  'portal-employees': ['manual_list'],
  'portal-incasari': ['dues', 'refund_preview'],
  'portal-contacts': ['orders'],
  'portal-content': ['results', 'gallery', 'funnel'],
  'portal-nuki': ['chat', 'reply', 'slot'],
  'ads-transit': ['seen'], // his Transit page on screen (no change: his phone just doesn't ring for what he sees)
  'portal-manager': ['rules', 'today', 'ready'],
};
const SKIP = ['portal-prefs', 'portal-pulse', 'portal-impersonate', 'portal-creative-sso', 'portal-file', 'portal-leave-pdf', 'portal-avatar', 'portal-data', 'portal-login', 'portal-logout', 'portal-activity', 'portal-game', 'ai-media'];

// the words for each change (route:action; route: for the routes without actions)
const VERBS = {
  'card-sarbatori:confirm': 'a confirmat plata Cardului de Sărbători', 'card-sarbatori:add': 'a adăugat un Card de Sărbători plătit', 'card-sarbatori:cancel': 'a anulat comanda de Card de Sărbători',
  'card-sarbatori:redeem': 'a folosit creditul cardului', 'card-sarbatori:undo': 'a anulat ultima folosire a cardului', 'card-sarbatori:resend': 'a retrimis pe WhatsApp cardul',
  'card-sarbatori:rename': 'a schimbat numele de pe cardul', 'card-sarbatori:void': 'a anulat Cardul de Sărbători plătit (rambursare în Încasări)', 'card-sarbatori:stock': 'a schimbat valurile Cardurilor de Sărbători', 'card-sarbatori:delete': 'a șters comanda de Card de Sărbători', 'card-sarbatori:request': 'a adăugat o cerere de Card de Sărbători', 'card-sarbatori:edit': 'a modificat comanda de Card de Sărbători', 'card-sarbatori:open_wave': 'a deschis acum următorul val de Carduri de Sărbători', 'card-sarbatori:int_add': 'a adăugat o interesată de Card de Sărbători', 'card-sarbatori:int_hide': 'a marcat „Nu e interesată” la Card de Sărbători', 'card-sarbatori:int_note': 'a scris o notă la o interesată de Card de Sărbători', 'card-sarbatori:to_interested': 'a mutat o cerere de Card de Sărbători la Interesate',
  'portal-appointments:create': 'a programat', 'portal-appointments:update': 'a modificat programarea', 'portal-appointments:delete': 'a șters programarea',
  'portal-schedule:save_week': 'a modificat programul pentru', 'portal-schedule:save_weeks': 'a modificat programul pe săptămâni pentru', 'portal-schedule:save_date': 'a modificat programul dintr-o zi pentru',
  'portal-schedule:break_set': 'a mutat pauza pentru', 'portal-schedule:break_off': 'a scos pauza de azi pentru', 'portal-schedule:break_reset': 'a pus pauza la mijlocul programului pentru',
  'portal-schedule:extra_set': 'a pus ore suplimentare pentru', 'portal-schedule:extra_del': 'a scos orele suplimentare pentru',
  'portal-leads:create': 'a adăugat leadul', 'portal-leads:update_details': 'a modificat leadul', 'portal-leads:move_stage': 'a mutat leadul',
  'portal-leads:add_note': 'a notat la', 'portal-leads:log_contact': 'a contactat', 'portal-leads:set_followup': 'a setat follow-up la',
  'portal-leads:link_appointment': 'a programat leadul', 'portal-leads:delete': 'a șters leadul', 'portal-leads:stages_save': 'a modificat etapele din Pipeline',
  'portal-contacts:create': 'a adăugat contactul', 'portal-contacts:update': 'a modificat contactul', 'portal-contacts:import': 'a importat contacte',
  'portal-contacts:note_add': 'a adăugat o notă la', 'portal-contacts:note_delete': 'a șters o notă la', 'portal-contacts:file_add': 'a adăugat un fișier la',
  'portal-contacts:file_delete': 'a șters un fișier la', 'portal-contacts:session_add': 'a adăugat o ședință la', 'portal-contacts:session_update': 'a modificat o ședință la',
  'portal-contacts:session_delete': 'a șters o ședință la', 'portal-contacts:photo_set': 'a pus o poză înainte / după la', 'portal-contacts:photo_delete': 'a șters o poză la',
  'portal-contacts:consent': 'a setat acordul pentru poze la', 'portal-contacts:frames_set': 'a aliniat pozele la', 'portal-contacts:publish': 'a publicat pe site rezultatele',
  'portal-contacts:unpublish': 'a scos de pe site rezultatele',
  'portal-incasari:update': 'a modificat încasarea', 'portal-incasari:delete': 'a șters încasarea',
  'portal-incasari:refund': 'a făcut o rambursare la', 'portal-incasari:refund_undo': 'a anulat rambursarea la',
  'portal-ghl:connect': 'a conectat HighLevel', 'portal-ghl:mapping': 'a potrivit calendarele HighLevel', 'portal-ghl:start': 'a pornit importul din HighLevel', 'portal-ghl:disconnect': 'a deconectat HighLevel',
  'portal-live:connect': 'a pornit sincronizarea instantă', 'portal-live:disconnect': 'a oprit sincronizarea instantă',
  'portal-comments:toggle': 'a schimbat răspunsul automat la comentarii', 'portal-comments:retry': 'a trimis din nou răspunsul la un comentariu', 'portal-comments:skip': 'a oprit răspunsul la un comentariu',
  'portal-capi:save': 'a schimbat setările Conversions API', 'portal-capi:live': 'a schimbat trimiterea live din Conversions API',
  'portal-mypos:connect': 'a conectat myPOS', 'portal-mypos:device': 'a ales orașul unui aparat POS', 'portal-mypos:disconnect': 'a deconectat myPOS',
  'portal-nuki:apply': 'a aplicat modificarea propusă de Nuki la',
  'portal-sale:': 'a înregistrat o încasare la', 'portal-approve:': 'a decis vânzarea',
  'portal-employees:create': 'a adăugat în echipă pe', 'portal-employees:update_details': 'a modificat datele pentru', 'portal-employees:reset_password': 'a resetat parola pentru',
  'portal-employees:set_active': 'a schimbat accesul pentru', 'portal-employees:set_goals': 'a setat obiectivele pentru',
  'portal-employees:manual_add': 'a adăugat o ajustare pentru', 'portal-employees:manual_delete': 'a șters o ajustare',
  'portal-attendance:clock_in': 'a pontat intrarea', 'portal-attendance:clock_out': 'a pontat ieșirea', 'portal-attendance:update': 'a corectat pontajul pentru',
  'portal-attendance:create': 'a adăugat o zi în pontaj pentru', 'portal-attendance:fix_request': 'a cerut corectarea pontajului',
  'portal-attendance:fix_decide': 'a decis corectarea pontajului pentru', 'portal-attendance:fix_dismiss': 'a scos din De rezolvat',
  'portal-attendance:adjust_decide': 'a decis o corecție de pontaj', 'portal-attendance:payout': 'a plătit ore suplimentare',
  'portal-manager:feedback': 'a trimis feedback pentru reclame', 'portal-manager:close': 'a închis ziua', 'portal-manager:report_send': 'a trimis raportul săptămânal',
  'portal-leave:create': 'a cerut concediu', 'portal-leave:decide': 'a decis o cerere de concediu', 'portal-leave:admin_create': 'a adăugat un concediu',
  'portal-offers:create': 'a adăugat oferta', 'portal-offers:update': 'a modificat oferta', 'portal-offers:delete': 'a șters oferta', 'portal-offers:reorder': 'a reordonat ofertele',
  'portal-workflows:save': 'a salvat automatizarea', 'portal-workflows:toggle': 'a pornit / oprit automatizarea', 'portal-workflows:delete': 'a șters automatizarea',
  'portal-workflows:run_now': 'a rulat automatizarea',
  'portal-automation-tasks:create': 'a adăugat o sarcină',
  'portal-whatsapp:send': 'a răspuns pe WhatsApp', 'portal-whatsapp:send_template': 'a trimis un șablon WhatsApp', 'portal-whatsapp:send_media': 'a trimis un fișier pe WhatsApp',
  'portal-whatsapp:send_results': 'a trimis rezultatele înainte / după', 'portal-whatsapp:snip_save': 'a salvat snippetul', 'portal-whatsapp:snip_delete': 'a șters un snippet',
  'portal-wa:connect': 'a conectat numărul WhatsApp', 'portal-wa:disconnect': 'a deconectat numărul WhatsApp', 'portal-wa:tpl_save': 'a salvat șablonul WhatsApp',
  'portal-wa:tpl_submit': 'a trimis la aprobare șablonul', 'portal-wa:tpl_delete': 'a șters un șablon WhatsApp', 'portal-wa:profile_save': 'a modificat profilul WhatsApp',
  'portal-account:password': 'și-a schimbat parola', 'portal-account:profile': 'și-a actualizat profilul', 'portal-account:photo_set': 'și-a schimbat poza',
  'portal-account:photo_delete': 'și-a scos poza', 'portal-account:username': 'și-a schimbat utilizatorul',
  'ads-manager:edit_ad': 'a modificat o reclamă', 'ads-manager:edit_adset': 'a modificat un set de reclame',
  'ads-transit:approve': 'a aprobat o reclamă nouă', 'ads-transit:reject': 'a respins o reclamă nouă', 'ads-transit:change': 'a cerut o schimbare la o reclamă nouă', 'ads-transit:undo': 'a pus înapoi în Transit o reclamă',
  'portal-academy:read': 'a citit', 'portal-academy:quiz': 'a dat testul', 'portal-academy:case': 'a rezolvat cazul',
  'portal-followups:resolve': 'a rezolvat de pe lista de sunat', 'portal-followups:unresolve': 'a pus înapoi pe lista de sunat',
  'portal-followups:attempt': 'a notat un apel la', 'portal-followups:sheet_save': 'a scris discuția lunară pentru',
  'portal-plati:pay': 'a bifat ca plătit', 'portal-plati:unpay': 'a scos bifa de plătit', 'portal-plati:note': 'a scris o notă la o plată',
  'portal-plati:rec_add': 'a adăugat o cheltuială', 'portal-plati:rec_del': 'a șters o cheltuială',
  'portal-salariu:costs_save': 'a salvat costurile lunii', 'portal-salariu:final_set': 'a stabilit bonusul lunii',
  'portal-salariu:propose': 'a trimis costurile variabile ale lunii', 'portal-salariu:proposal_decide': 'a decis costurile trimise',
  'portal-content:settings': 'a schimbat setările de content', 'portal-content:apply_hours': 'a pus orele recomandate', 'portal-content:approve': 'a aprobat un clip',
  'portal-content:redo': 'a cerut refacerea unui clip', 'portal-content:unreview': 'a anulat o decizie pe un clip', 'portal-content:approve_week': 'a aprobat săptămâna',
  'portal-content:approve_all': 'a aprobat tot ce aștepta', 'portal-content:fav': 'a marcat un favorit', 'portal-content:captions': 'a modificat textul unui clip',
  'portal-content:post_now': 'a postat acum', 'portal-content:skip': 'a scos o postare', 'portal-content:idea_add': 'a adăugat o idee', 'portal-content:idea_del': 'a șters o idee',
  'portal-candidates:': 'a schimbat o candidată',
  'portal-academy:task': 'a bifat sarcina', 'portal-academy:confirm': 'a decis sarcina', 'portal-academy:path': 'a setat drumul de început pentru',
};
const generic = (a) => (/create|add|new/.test(a) ? 'a adăugat' : /delete|remove/.test(a) ? 'a șters' : 'a modificat');

// what changed, in words ("ora 10:00 → 11:00")
const FIELDS = { date: 'data', time: 'ora', endTime: 'ora de final', status: 'statusul', treatment: 'tratamentul', location: 'locația', cosmeticianName: 'cosmeticiana',
  amount: 'suma', name: 'numele', clientName: 'clienta', phone: 'telefonul', email: 'e-mailul', value: 'valoarea', followUpAt: 'follow-up', nextAction: 'pasul următor',
  interest: 'interesul', priceNew: 'prețul', priceOld: 'prețul vechi', title: 'titlul', active: 'activ', role: 'rolul', note: 'nota' };
const STATUS = { programata: 'programată', confirmata: 'confirmată', anulata: 'anulată', reprogramata: 'reprogramată', finalizata: 'finalizată', concediu: 'concediu', scheduled: 'programată', confirmed: 'confirmată', done: 'finalizată', completed: 'finalizată', cancelled: 'anulată', canceled: 'anulată', no_show: 'neprezentată', noshow: 'neprezentată', pending: 'în așteptare', approved: 'aprobată', rejected: 'respinsă' };
const OUTCOME = { raspuns: 'a răspuns', interesat: 'interesată', programat: 'vrea programare', revine: 'revine', nu_raspunde: 'nu răspunde', refuz: 'nu e interesată', numar_gresit: 'număr greșit' };
const clip = (s, n) => { const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };
function pretty(k, v) {
  if (v == null || v === '') return '-';
  if (typeof v === 'boolean') return v ? 'da' : 'nu';
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s.slice(8, 10) + '.' + s.slice(5, 7);
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) { const d = new Date(s); return isNaN(d) ? s : d.toLocaleString('ro-RO', { timeZone: 'Europe/Bucharest', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
  if (k === 'status') return STATUS[s] || s.replace(/_/g, ' ');
  if (k === 'amount' || k === 'value' || k === 'priceNew' || k === 'priceOld') return s + ' lei';
  return clip(s, 40);
}
function diff(before, after) {
  if (!before || !after) return '';
  return Object.keys(FIELDS).filter((k) => k in before || k in after)
    .filter((k) => JSON.stringify(before[k] == null ? '' : before[k]) !== JSON.stringify(after[k] == null ? '' : after[k]))
    .slice(0, 4).map((k) => FIELDS[k] + ' ' + pretty(k, before[k]) + ' → ' + pretty(k, after[k])).join(', ');
}

// the thing in a document by its id (a list, or lists inside an object)
function findById(doc, id) {
  if (!doc || !id) return null;
  const lists = Array.isArray(doc) ? [doc] : Object.values(doc).filter(Array.isArray);
  for (const l of lists) { const x = l.find((r) => r && String(r.id) === String(id)); if (x) return x; }
  return null;
}
const nameOfThing = (x) => (x && (x.clientName || x.name || x.title || x.label)) || '';
const idOf = (route, body) => { const r = ROUTES[route]; if (!r || !r.ids) return ''; for (const k of r.ids) if (body && body[k]) return String(body[k]); return ''; };

// who did it: the team member's name (the owner's from her profile)
let people = { at: 0, map: null };
async function whoName(id) {
  if (!people.map || Date.now() - people.at > 60e3) {
    const map = new Map();
    (await readJSON('data/employees.json', [])).forEach((e) => map.set(e.id, e.name));
    const admin = await readJSON('data/admin-profile.json', {});
    if (!map.has('admin')) map.set('admin', (admin && String(admin.name || '').trim()) || 'George');
    people = { at: Date.now(), map };
  }
  return people.map.get(id) || (id === 'admin' ? 'George' : 'Cineva');
}

// the words for one change
function describe(route, action, body, before, after, out) {
  const b = body || {};
  const verb = VERBS[route + ':' + (action || '')] || VERBS[route + ':*'] || generic(action || '');
  let subject = nameOfThing(after) || nameOfThing(before) || b.clientName || b.name || b.title || b.label ||
    (b.snippet && b.snippet.title) || (b.template && b.template.label) || (b.workflow && b.workflow.name) || '';
  if (route === 'portal-approve') { const x = after || before; if (x) subject = [x.treatment, x.client].filter(Boolean).join(' · ') || subject; }
  if (!subject && b.phone) subject = String(b.phone);
  if (route === 'portal-wa' && b.city) subject = subject || b.city;
  if (route === 'portal-config' && b.academy) {
    const a = b.academy, it = (a.upsert && a.upsert.item) || {};
    subject = it.name || it.title || (a.remove ? 'un element' : '') || (a.manualId ? 'manualul ' + a.manualId : '') || (a.rules ? 'regulile ofertei' : '') || (a.paths ? 'drumul de început' : '') || 'Traininguri';
  }
  if (route === 'card-sarbatori' && b.code) subject = String(b.code);
  if (route === 'portal-ai-keys') subject = { elevenlabs: 'cheia ElevenLabs', kling: 'cheia Kling AI' }[b.provider] || '';
  // Transit reclame: the ads decided now, by name (the answer's lists), and how many
  let verbN = '';
  if (route === 'ads-transit' && out && Array.isArray(out.done)) {
    const rows = [].concat(out.decided || [], out.waiting || []), n = out.done.length;
    const names = out.done.map((id) => rows.find((x) => x && x.id === id)).filter(Boolean).map((x) => [x.cityShort, x.title].filter(Boolean).join(' '));
    subject = names.slice(0, 3).join(', ') + (names.length > 3 ? ' și încă ' + (names.length - 3) : '');
    const many = n % 100 >= 20 || (n % 100 === 0 && n > 0) ? n + ' de reclame' : n + ' reclame';
    if (n > 1) verbN = { approve: 'a aprobat ' + many + ' noi', reject: 'a respins ' + many + ' noi', change: 'a cerut o schimbare la ' + many + ' noi', undo: 'a pus înapoi în Transit ' + many }[action] || '';
  }
  let detail = '';
  if (route === 'card-sarbatori' && action === 'stock') detail = 'val de ' + (out && out.wave ? out.wave.size : b.wave) + ' · maxim ' + (out && out.wave ? out.wave.max : b.max) + (out && out.wave ? ' · valul ' + out.wave.n + ' din ' + out.wave.of : '');
  if (route === 'card-sarbatori' && action === 'open_wave' && out) detail = 'valul ' + out.opened;
  if (route === 'card-sarbatori' && action === 'redeem' && out && out.claim) detail = (out.claim.items || []).map((i) => i.name).join(', ') + ' · ' + out.claim.applied + ' lei · rămân ' + out.left + ' lei';
  if (detail) { /* said above */ }
  else if (route === 'portal-appointments' && action === 'create') detail = [b.treatment, [pretty('date', b.date), b.time].filter((x) => x && x !== '-').join(' '), b.location].filter(Boolean).join(' · ');
  else if (route === 'portal-leads' && action === 'move_stage' && after && (after.activities || []).length) detail = clip(after.activities[after.activities.length - 1].text, 80);
  else if (route === 'portal-schedule' && /^break_/.test(action || '')) detail = [pretty('date', b.date), action === 'break_set' ? 'la ' + b.from : ''].filter((x) => x && x !== '-').join(' · ');
  else if (route === 'portal-leads' && action === 'log_contact') detail = [b.channel === 'whatsapp' ? 'pe WhatsApp' : 'telefonic', OUTCOME[b.outcome] || '', clip(b.text, 60)].filter(Boolean).join(' · ');
  else if (route === 'portal-leads' && action === 'add_note') detail = clip(b.text, 80);
  else if (route === 'portal-whatsapp' && (action === 'send' || action === 'send_media')) detail = clip(b.text || b.caption || b.filename, 80);
  else if (route === 'portal-incasari' && (action === 'refund' || action === 'refund_undo')) detail = [b.amount ? b.amount + ' lei' : '', b.close ? 'pachet închis' : '', clip(b.reason, 60)].filter(Boolean).join(' · ');
  else if (route === 'portal-sale') detail = [b.amount ? b.amount + ' lei' : '', b.cashAmount ? 'cash ' + b.cashAmount : '', b.cardAmount ? 'card ' + b.cardAmount : ''].filter(Boolean).join(' · ');
  else if (route === 'portal-approve') detail = (b.decision === 'approve' || b.decision === 'approved' ? 'aprobată' : b.decision ? 'respinsă' + (b.reason ? ': ' + clip(b.reason, 60) : '') : '') + ((after || before) && Number((after || before).amount) ? ' · ' + Number((after || before).amount) + ' lei' : '');
  else if (route === 'portal-employees' && action === 'manual_add') detail = (b.kind === 'commission' ? b.value + ' lei' : b.value + ' min') + (b.note ? ' · ' + clip(b.note, 60) : '');
  else if (route === 'portal-leave' && action === 'decide') detail = b.decision === 'approve' || b.decision === 'approved' ? 'aprobată' : 'respinsă';
  else if (route === 'portal-employees' && action === 'set_active') detail = b.active ? 'activ' : 'dezactivat';
  else if (route === 'portal-academy' && action === 'quiz' && out) detail = out.score + ' din ' + out.total;
  else if (route === 'portal-academy' && action === 'case' && out) detail = out.right ? 'corect' : 'greșit';
  else if (route === 'portal-academy' && action === 'task') detail = b.done ? 'făcută, de confirmat' : 'anulată';
  else if (route === 'portal-academy' && action === 'confirm') detail = b.ok ? 'confirmată' : 'trimisă înapoi';
  else if (route === 'portal-academy' && action === 'path') detail = b.role === 'receptie' ? 'recepție' : b.role === 'cosmetician' ? 'cosmeticiană' : 'oprit';
  else if (route === 'portal-config' && b.academy) detail = b.academy.remove ? 'scos' : (b.academy.upsert && b.academy.upsert.item && b.academy.upsert.item.verified ? 'verificat' : '');
  else if (/update|session_update|update_details/.test(action || '')) detail = diff(before, after);
  if (!detail && before && after) detail = diff(before, after);
  // the pontaj's own words (api/portal-attendance.js answers with them): whose, which day, before → after, why
  if ((route === 'portal-attendance' || (route === 'portal-schedule' && ['save_weeks', 'extra_set', 'extra_del'].includes(action))) && out && out.log) { subject = out.log.subject || subject; detail = out.log.detail || detail; }
  // a payment changed in a month before this one (its salaries are closed): said first, so it is seen
  if (route === 'portal-incasari' && out && out.closedMonth) detail = ['luna ' + out.closedMonth + ' închisă', detail].filter(Boolean).join(' · ');
  // a booking that moved her break (Calendar, the booking form): said on the same line
  if (route === 'portal-appointments' && b.breakMove && (b.breakMove.from || b.breakMove.off)) detail = [detail, b.breakMove.off ? 'fără pauză în ziua aceea' : 'pauza mutată la ' + b.breakMove.from].filter(Boolean).join(' · ');
  return { verb: verbN || verb, subject: clip(subject, 80), detail: clip(detail, 160) };
}

// the day a line belongs to, the clinic's day (Bucharest)
const dayOf = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' });
const keyOf = (day) => 'data/activity/' + day + '.json';

// one line added to its day, checked, so two changes at the same moment both stay
async function append(entry) {
  const key = keyOf(dayOf(entry.at));
  for (let i = 0; i < 4; i++) {
    const list = await readJSON(key, []);
    if (!list.some((e) => e.id === entry.id)) list.push(entry);
    await writeJSON(key, list, { quiet: true });
    const check = await readJSON(key, []);
    if (check.some((e) => e.id === entry.id)) return true;
  }
  return false;
}

// Vercel keeps the function alive for work after the answer (its request context's waitUntil)
function waitUntil() {
  try {
    const c = globalThis[Symbol.for('@vercel/request-context')];
    const ctx = c && typeof c.get === 'function' ? c.get() : null;
    return ctx && typeof ctx.waitUntil === 'function' ? (p) => ctx.waitUntil(p) : null;
  } catch (e) { return null; }
}

// Called by auth.js for each signed-in request: a change (not a read) that answers OK gets its line.
function watch(req, res, session) {
  try {
    if (!req || !res || !session || session.viewer || res.__activity) return;
    if (!req.method || req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return;
    const route = (String(req.url || '').split('?')[0].match(/\/api\/([\w-]+)/) || [])[1] || '';
    if (!route || SKIP.includes(route)) return;
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if (typeof body.type === 'string' && body.type.startsWith('blob.')) return;
    const action = String(body.action || (req.method === 'DELETE' ? 'delete' : ''));
    if (READS.includes(action) || (READS_IN[route] || []).includes(action)) return;
    if (route === 'portal-content' && req.query && req.query.upload) return; // a file of reference on its way (the change is the „De refăcut” after it)
    res.__activity = true;
    const r = route === 'portal-config' && body.academy ? { area: 'Traininguri', go: 'traininguri' } : ROUTES[route] || { area: route.replace(/^portal-/, ''), go: '' };
    // the thing as it was, read before the route changes it
    const id = idOf(route, body);
    const beforeP = r.doc && id ? readJSON(r.doc, null).then((d) => JSON.parse(JSON.stringify(findById(d, id) || null))).catch(() => null) : Promise.resolve(null);
    const orig = res.json.bind(res);
    res.json = (out) => {
      const status = res.statusCode || 200;
      // nothing changed, nothing to tell: a failed call, or a contact that was already there (create answers existed: true),
      // or a Transit decision that decided nothing (a card changed meanwhile, already decided elsewhere)
      if (status >= 300 || (out && (out.error || out.existed === true)) || (route === 'ads-transit' && !(out && Array.isArray(out.done) && out.done.length))) return orig(out);
      const job = (async () => {
        const before = await beforeP;
        const after = r.doc && id ? findById(await readJSON(r.doc, null), id) : null;
        const words = describe(route, action, body, before, after, out);
        const entry = { id: crypto.randomUUID().slice(0, 12), at: new Date().toISOString(), by: session.employeeId, name: await whoName(session.employeeId), role: session.role,
          area: r.area, go: r.go || '', verb: words.verb, subject: words.subject, detail: words.detail, path: route, action };
        await append(entry);
      })().catch((err) => console.error('activity:', err.message));
      const wu = waitUntil();
      if (wu) { wu(job); return orig(out); }
      job.finally(() => orig(out));
      return res;
    };
  } catch (err) { console.error('activity.watch:', err.message); }
}

// the lines of the last days, newest first (Admin → Activitate). days: N (the last N, at most 31), or a range (2.12: exact
// days, Tot timpul; api/_lib/range.js): at most MAX_DAYS of it, the newest (each day is a read), and `cut` says so; days all
// before the log's first: none.
const FIRST = '2026-10-14'; // the log's first day
const MAX_DAYS = 92;
async function lines(days) {
  if (days && typeof days === 'object') {
    const R = require('./range');
    const r = R.dayRange(days, { first: FIRST }) || R.dayRange({ days: 1 });
    const { list, cut } = R.daysOf(r, MAX_DAYS, FIRST);
    const all = (await Promise.all(list.map((d) => readJSON(keyOf(d), [])))).flat().sort((a, b) => (a.at < b.at ? 1 : -1));
    const out = all.slice(0, 3000);
    Object.defineProperty(out, 'info', { value: { since: list[0] || r.since, until: r.until, cut, more: all.length > out.length } });
    return out;
  }
  const n = Math.max(1, Math.min(31, Number(days) || 1));
  const keys = [];
  for (let i = 0; i < n; i++) keys.push(keyOf(dayOf(new Date(Date.now() - i * 864e5).toISOString())));
  const all = (await Promise.all(keys.map((k) => readJSON(k, [])))).flat();
  return all.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 3000);
}

module.exports = { watch, lines, describe, append, dayOf, whoName };
