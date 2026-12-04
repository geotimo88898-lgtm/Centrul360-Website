// The leads' audit (3.12, George: „să fiu anunțat mereu de fiecare lead, niciun lead pierdut, fiecare formular legat de
// tratament, fiecare lead cu mesajele potrivite”). Read only, ids and counts, never a name or a phone:
//   forms   every lead form an ad of ours sends into (Meta, live) and every form registered here: polled, its kind, offer
//           and city, and whether a lead from it gets a new-lead WhatsApp (its offer's templates approved for the city's
//           number), with what is wrong (problems)
//   owners  every account that hears of every lead (the shared admin login, the admins): devices, the last notification
//           each device really showed (its receipt), the owner's WhatsApp channel (number set, template approved)
//   leads   the day's leads: the form and campaign, the offer and city, alerted or not, the new-lead message (sent / why)
// Used by /api/claude-report?what=leads and qa/push-alert.cjs (verdict).
const { readJSON } = require('./store');

const id8 = (x) => String(x || '').slice(0, 8);
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const cityOf = (l) => (/arad/i.test(String(l || '')) ? 'Arad' : 'Timișoara');

// what a lead of this form gets: { route, offer, messages: { city: [labels approved] }, problems }
// form: data/fb-forms.json's entry; offers: active offers; tpls: WhatsApp templates; cfg: WhatsApp numbers ({ numbers })
function verdict(form, offers, tpls, cfg) {
  const f = form || {};
  const problems = [];
  const name = String(f.name || '');
  const device = f.kind === 'b2b' || (/v[aâ]nzare|vand|vând/i.test(name) && /elysion|aparat|laser/i.test(name));
  if (f.kind === 'hiring') return { route: 'candidat (Angajări)', problems };
  if (device) return { route: 'vânzare aparat (doar proprietarul, fără mesaje către client)', problems };
  if (f.kind === 'leadfilter') return { route: 'lead filter (mesajul pachetului)', problems };
  if (f.kind === 'card') return { route: 'Cardul de Sărbători', problems };
  const offer = f.offerId ? (offers || []).find((o) => o.id === f.offerId) : null;
  if (f.offerId && !offer) problems.push('oferta legată (' + f.offerId + ') nu mai e activă în Oferte');
  if (!f.offerId && !f.noDetect) problems.push('nelegat de ofertă: oferta se ghicește din cuvinte la fiecare lead');
  if (!f.offerId && f.noDetect) problems.push('nicio ofertă în Oferte pentru acest formular: fără mesaj automat');
  if (!f.location) problems.push('fără oraș în setările formularului');
  const messages = {};
  if (offer) {
    const mine = (tpls || []).filter((t) => (t.leadOffers || []).includes(offer.key));
    const cities = f.location ? [cityOf(f.location)] : ['Timișoara', 'Arad'];
    cities.forEach((c) => {
      const n = (cfg && cfg.numbers && cfg.numbers[c]) || {};
      messages[c] = mine.filter((t) => n.wabaId && ((t.meta || {})[n.wabaId] || {}).status === 'APPROVED').map((t) => t.label);
      if (!messages[c].length) problems.push(mine.length ? 'mesajul de lead nou nu e aprobat de Meta pentru numărul din ' + c : 'oferta „' + offer.title + '” nu are mesaj de lead nou (Se trimite singur la lead nou)');
    });
  }
  return { route: offer ? 'ofertă: ' + offer.title : 'fără ofertă', offer: offer ? { id: offer.id, title: offer.title, key: offer.key } : null, messages, problems };
}

async function audit(opts) {
  const o = opts || {};
  const [fdoc, poll, emps, subs, seen, notes, leads, offersAll, tdoc, cfg, oalert, once1, once2, pend, admin, once3, once4, once5] = await Promise.all([
    readJSON('data/fb-forms.json', {}), readJSON('data/fb-poll.json', {}), readJSON('data/employees.json', []), readJSON('data/push-subs.json', []),
    readJSON('data/push-seen.json', {}), readJSON('data/notifications.json', []), readJSON('data/leads.json', []),
    require('./offers').loadOffers(readJSON), require('./wa-templates').load(), require('./whatsapp').loadConfig(),
    readJSON('data/owner-alert.json', {}), readJSON('data/form-offer-once.json', {}), readJSON('data/lead-resend-once.json', {}),
    readJSON('data/fb-leads-pending.json', {}), readJSON('data/admin-profile.json', {}), readJSON('data/lead-welcome-catchup.json', {}),
    readJSON('data/o145-msg-once.json', {}), readJSON('data/sarb-msg-once.json', {}),
  ]);
  const offers = (offersAll || []).filter((x) => x && x.active !== false);
  const tpls = (tdoc && tdoc.templates) || [];
  const forms = (fdoc && fdoc.forms) || {};
  const P = require('./push');
  const problems = [];

  // the ads' forms (Meta, live): which forms our running ads send into
  let adRows = [];
  if (o.conn) {
    const r = await require('./meta-ads').adForms(o.conn).catch((e) => ({ error: e.message }));
    if (r.error) problems.push('Meta: ' + r.error); else adRows = r.rows || [];
  }
  const polled = new Set(((poll && poll.forms) || []).map((x) => String(x.id)));
  const activeIds = [...new Set(adRows.filter((x) => x.status === 'ACTIVE').map((x) => x.formId))];
  const formsOut = activeIds.map((fid) => {
    const f = forms[fid];
    const v = verdict(f, offers, tpls, cfg);
    if (!f) v.problems.unshift('formularul nu e înregistrat în portal (leadurile vin, dar fără setări)');
    if (!polled.has(fid)) v.problems.push('nu e în lista citită din minut în minut (încă): îl prinde următoarea citire a formularelor');
    const ads = adRows.filter((x) => x.formId === fid && x.status === 'ACTIVE').map((x) => ({ id: x.adId, name: x.adName }));
    v.problems.forEach((p) => problems.push('formular ' + fid + ': ' + p));
    return { id: fid, name: (f && f.name) || '', kind: (f && f.kind) || '', location: (f && f.location) || '', offerId: (f && f.offerId) || '', copyOf: (f && f.copyOf) || '', noDetect: !!(f && f.noDetect),
      leadsHere: (f && f.leads) || 0, lastAt: (f && f.lastAt) || '', ads, route: v.route, messages: v.messages, problems: v.problems };
  });

  // who hears of every lead
  const N = require('./notify');
  const owners = new Set(['admin'].concat(await N.ownerIds({ readJSON }).catch(() => [])));
  const admins = ['admin'].concat((emps || []).filter((e) => e && e.active !== false && e.role === 'admin').map((e) => e.id));
  const ownersOut = [...new Set(admins)].map((id) => {
    const mine = (subs || []).filter((x) => x.employeeId === id);
    const e = (emps || []).find((x) => x.id === id);
    const phone = id === 'admin' ? (admin || {}).phone : (e || {}).phone;
    return { id: id8(id), owner: owners.has(id), phoneSet: String(phone || '').replace(/\D/g, '').length >= 9,
      devices: mine.map((x) => ({ device: x.device || '', since: x.at || '', install: !!x.install, lastShown: ((seen || {})[P.receipt(x.endpoint)] || {}).at || '' })) };
  });
  if (!ownersOut.some((x) => x.owner && x.devices.length)) problems.push('niciun dispozitiv al proprietarului nu primește notificări');
  const waTpl = tpls.find((t) => t.purpose === 'owner-lead');
  const waState = waTpl ? require('./wa-templates').overall(waTpl) : 'nefăcut';
  if (waState !== 'APPROVED') problems.push('WhatsApp-ul de lead către proprietar: șablonul e ' + waState);
  if (!ownersOut.some((x) => x.owner && x.phoneSet)) problems.push('WhatsApp-ul de lead către proprietar: lipsește numărul lui (Contul meu → telefon)');

  // the day's leads (Romania's day; ?date=YYYY-MM-DD another one)
  const day = o.date || new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date());
  const dayOf = (t) => (t ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(t)) : '');
  const tags = new Set((notes || []).map((x) => String(x.tag || '')));
  const leadsOut = (leads || []).filter((l) => l && (dayOf(l.createdAt) === day || (l.forms || []).some((f) => dayOf(f.sentAt || f.at) === day))).map((l) => {
    const f = (l.forms || []).slice(-1)[0] || {};
    const auto = (l.activities || []).filter((a) => a.author === 'WhatsApp automat' || a.author === 'Lead filter').map((a) => ({ at: a.at, text: String(a.text || '').replace(/\+?\d[\d\s.-]{6,}\d/g, '…').slice(0, 160) }));
    const welcomed = auto.some((a) => /^WhatsApp de bun venit trimis|trimis/i.test(a.text) && !/n-a plecat/.test(a.text));
    const alerted = tags.has('lead-' + l.id) || tags.has('lead-' + l.id + ':again');
    const device = /^aparate\b/i.test(String(l.interest || ''));
    const x = { id: id8(l.id), createdAt: l.createdAt, source: l.source, createdBy: l.createdBy, formId: f.id || '', campaignId: f.campaignId || '', adId: f.adId || '', campaign: f.campaign || '',
      interest: l.interest || '', location: l.location || '', stage: l.stage, device, alerted, welcomed, auto };
    if (['facebook-webhook', 'site-form'].includes(l.createdBy) || l.source === 'facebook') {
      if (!alerted) problems.push('lead ' + x.id + ': fără alertă în clopoțel');
      if (!welcomed && !device) problems.push('lead ' + x.id + ': fără mesaj de lead nou');
    }
    return x;
  });

  return {
    at: new Date().toISOString(), day, problems, forms: formsOut, owners: ownersOut,
    ownerWhatsApp: { template: waState, log: ((oalert && oalert.log) || []).slice(0, 20) },
    leads: leadsOut, pendingLeads: Object.keys(pend || {}).length,
    once: { formOffers: once1 || null, resend: once2 || null, catchup: once3 || null, o145: once4 || null, sarb: once5 || null },
  };
}

module.exports = { audit, verdict };
