// /api/ads-manager, Admin → Reclame: a small Ads Manager over the connected ad account (admin only).
//   GET  ?period=today|yesterday|7d|30d|max   (or ?since=YYYY-MM-DD&until=YYYY-MM-DD) the campaigns with their ad sets and ads, the period's
//                                             spend / leads, the connection (token expiry), the defaults
//   POST { action: 'status', id, status }     ACTIVE / PAUSED, for a campaign, an ad set or an ad
//   POST { action: 'budget', id, daily }      daily budget in lei (an ad set, or a campaign with its own budget)
//   POST { action: 'rename', id, name }
//   POST { action: 'delete', id }
//   POST { action: 'details', campaignId }        its ad sets (audience, budget) and ads (texts, images)
//   POST { action: 'edit_ad', adId, texts, headlines, descriptions, cta, formId }
//   POST { action: 'edit_adset', adsetId, budget, ageMin, ageMax, women, radiusKm, placements }
//   GET  ?view=top&period=…|since=&until=     Clasament: every ad of ours in the three ad accounts, Meta's numbers and what came
//                                             after (api/_lib/ads-top.js), read only
//   GET  ?media=<link>                       an ad's picture, to save it
//   POST { action: 'defaults', defaults }     what the "Publică pe Meta" window starts with
// The Meta side lives in _lib/meta-ads.js.

const ME = require('./_lib/meta-error');
const { readJSON, writeJSON } = require('./_lib/store');
const { requireAdmin } = require('./_lib/auth');
const { loadConnection, appCreds } = require('./_lib/facebook');
const ads = require('./_lib/meta-ads');
const { funnel, periodRange, bucharestDay } = require('./_lib/ads-funnel');
const KPI = require('./_lib/kpi');
const edit = require('./_lib/ads-edit');
const AC = require('./_lib/ads-cache');
const guard = require('./_lib/ads-guard');
const SCOPE = require('./_lib/ads-scope');

// after the form: booked, showed, clients, revenue, upsells, on every campaign / ad set / ad. From 16.10.2026, 22:05
// on (the owner's call: what came before was brought over from HighLevel): only the leads from then on, the bookings
// made in the portal from then on (not imported), their payments; and "spendNew", what the ads spent in the same days,
// so the cost per booking / visit / client compares like with like.
async function withFunnel(view, period, range, conn) {
  const [allLeads, allAppts, allSales, stages] = await Promise.all([
    readJSON('data/leads.json', []), readJSON('data/appointments.json', []), readJSON('data/sales.json', []), readJSON('data/pipeline-stages.json', null),
  ]);
  const START = KPI.cfg.start;
  const at = (x) => Date.parse(x) || 0;
  const leads = allLeads.filter((l) => at(l.createdAt) >= START || (l.activities || []).some((a) => a.type === 'returned' && at(a.at) >= START));
  const appointments = allAppts.filter((a) => at(a.createdAt) >= START && a.createdBy !== 'highlevel' && !a.importedAt && !a.ghlId);
  const fresh = new Set(appointments.map((a) => a.id));
  const sales = allSales.filter((s) => (s.appointmentId ? fresh.has(s.appointmentId) : at(s.createdAt || s.date) >= START));
  const flat = [];
  view.campaigns.forEach((c) => c.adsets.forEach((s) => s.ads.forEach((a) => flat.push({ id: a.id, name: a.name, adsetId: s.id, campaignId: c.id, campaignName: c.name }))));
  const f = funnel({ leads, appointments, sales, stages: Array.isArray(stages) && stages.length ? stages : DEFAULT_STAGES, ads: flat, period, range });
  const put = (x, m) => Object.assign(x, { pLeads: 0, contacted: 0, lost: 0, booked: 0, showed: 0, clients: 0, revenue: 0, upsells: 0, upsellValue: 0 }, renameLeads(m.get(x.id)));
  view.campaigns.forEach((c) => { put(c, f.campaigns); c.adsets.forEach((s) => { put(s, f.adsets); s.ads.forEach((a) => put(a, f.ads)); }); });
  view.unmatched = renameLeads(f.unmatched);
  // the spend of the same days (the period, from START's day on), per ad, added up per ad set and campaign
  const today = bucharestDay(Date.now()), first = bucharestDay(START);
  const r0 = periodRange(period, range) || { since: first, until: today };
  const days = { since: r0.since < first ? first : r0.since, until: r0.until };
  const perAd = new Map(), perSet = new Map(), perCamp = new Map();
  let known = false;
  if (days.since <= days.until && conn) {
    const st = await KPI.adsFor(conn, days);
    known = !!st.rows; // Meta refused it: the costs after the form use the period's spend and the page says so
    if (!known) view.spendNote = 'Meta n-a dat acum cheltuiala de pe 16 oct încoace: costurile de după formular sunt pe cheltuiala perioadei.';
    (st.rows || []).forEach((x) => {
      perAd.set(x.adId, (perAd.get(x.adId) || 0) + x.spend);
      if (x.adsetId) perSet.set(x.adsetId, (perSet.get(x.adsetId) || 0) + x.spend);
      if (x.campaignId) perCamp.set(x.campaignId, (perCamp.get(x.campaignId) || 0) + x.spend);
    });
  }
  const r2 = (n) => Math.round(n * 100) / 100;
  const sn = (m, id) => (known ? r2(m.get(id) || 0) : null);
  view.campaigns.forEach((c) => { c.spendNew = sn(perCamp, c.id); c.adsets.forEach((s) => { s.spendNew = sn(perSet, s.id); s.ads.forEach((a) => { a.spendNew = sn(perAd, a.id); }); }); });
  view.since = new Date(START).toISOString();
  return view;
}
// the website campaigns (23.11): what each of their ads brought on the site (cards paid / reserved / started, bookings, the
// checkout's paid orders, leads), from the site's own records of the same days (api/_lib/site-sources.js byAd). A record
// goes to one ad only: the ad of its c360_ad (Meta's ad id in the link), else the ad whose link has its utm_campaign and
// utm_content; one with only a campaign's utm_campaign counts for that campaign, not for an ad.
const SITE_KEYS = { cardPaid: 'sCardPaid', cardPaidLei: 'sCardPaidLei', cardRes: 'sCardRes', cardResLei: 'sCardResLei', cardOpen: 'sCardOpen', book: 'sBook', pay: 'sPay', payLei: 'sPayLei', lead: 'sLead' };
async function withSite(view, period, range, conn) {
  const SS = require('./_lib/site-sources');
  const camps = view.campaigns.filter((c) => c.site);
  const zero = (x) => { Object.values(SITE_KEYS).forEach((k) => { x[k] = 0; }); return x; };
  const addTo = (x, box) => { Object.keys(SITE_KEYS).forEach((k) => { x[SITE_KEYS[k]] = Math.round(((Number(x[SITE_KEYS[k]]) || 0) + (Number(box[k]) || 0)) * 100) / 100; }); };
  camps.forEach((c) => { zero(c); c.adsets.forEach((s) => { zero(s); s.ads.forEach(zero); }); });
  // Meta's landing_page_view as lpv on every row (the lead-form ads' too: their visits stay Meta's), for the column next to visits
  const lp = (x) => { if (x.lpv == null) x.lpv = Number(x.visits) || 0; };
  view.campaigns.forEach((c) => { lp(c); (c.adsets || []).forEach((s) => { lp(s); (s.ads || []).forEach(lp); }); });
  if (!camps.length) return [];
  const adsOf = (c) => c.adsets.flatMap((s) => s.ads.map((a) => ({ a, s, c })));
  const all = camps.flatMap(adsOf);
  const key = require('crypto').createHash('sha1').update(all.map((x) => x.a.id).sort().join('.')).digest('hex').slice(0, 16);
  const [ours, linked, landed] = await Promise.all([
    SS.byAd(periodRange(period, range)),
    AC.cached('site-links-' + key, 12 * 3600e3, () => ads.adLinks(conn, camps.map((c) => c.id)), { keep: true }).catch((e) => ({ error: e.message })),
    require('./_lib/ad-landings').byAd(periodRange(period, range)).catch((e) => { console.error('site landings:', e.message); return null; }),
  ]);
  // the visits (4.12): Meta's landing_page_view needs the pixel, which loads only after „Accept” on the cookie bar (a few
  // of the clicks); the site counts every landing with the ad's id itself (api/_lib/ad-landings.js). Meta's stays as lpv;
  // the site's is the visits once the whole period is counted (from 4.12), else Meta's as before (visitsBy says which).
  // Again on the same view (a kept reading) gives the same numbers: lpv is taken once, the visits always from it.
  if (landed) {
    camps.forEach((c) => {
      let dc = 0;
      c.adsets.forEach((s) => {
        let ds = 0;
        s.ads.forEach((a) => {
          const l = landed.ads[a.id] || { visits: 0, landed: 0, ran: 0, served: 0 };
          a.siteVisits = l.visits; a.siteLanded = l.landed; a.siteRan = l.ran; a.siteServed = l.served;
          a.visits = landed.covered ? l.visits : a.lpv; a.visitsBy = landed.covered ? 'site' : 'meta';
          ds += a.visits - a.lpv;
        });
        s.visits = s.lpv + ds; dc += ds;
      });
      c.visits = c.lpv + dc;
    });
    view.visitsBy = landed.covered ? 'site' : 'meta'; view.visitsFrom = landed.from;
  }
  const links = (linked && linked.links) || {};
  const byId = new Map(all.map((x) => [x.a.id, x]));
  // the ads of a utm_campaign + utm_content, and the campaigns of a utm_campaign (the running ads first)
  const on = (x) => (x.a.status === 'ACTIVE' ? 0 : 1);
  const tagged = all.filter((x) => links[x.a.id]).sort((p, q) => on(p) - on(q));
  const adOf = (camp, content) => tagged.find((x) => links[x.a.id].campaign === camp && content && links[x.a.id].content === content);
  const campOf = (camp) => { const x = tagged.find((y) => links[y.a.id].campaign === camp); return x ? x.c : null; };
  let unmatched = 0;
  const give = (x, box) => { addTo(x.a, box); addTo(x.s, box); addTo(x.c, box); };
  Object.keys(ours.ads || {}).forEach((id) => {
    const box = ours.ads[id], x = byId.get(id) || adOf(box.campaign, box.content);
    if (x) give(x, box);
    else { const c = campOf(box.campaign); if (c) addTo(c, box); else unmatched++; }
  });
  (ours.pairs || []).forEach((box) => {
    const x = adOf(box.campaign, box.content);
    if (x) give(x, box);
    else { const c = campOf(box.campaign); if (c) addTo(c, box); else unmatched++; }
  });
  view.siteMatch = { linksRead: !(linked && linked.error), unmatched };
  // our own results per ad, from every visitor (4.12, api/_lib/ad-kpi.js): visits, carts, checkouts from the site's own
  // counting, the paid orders and their lei from its records (above, sPay + sCardPaid); added up per ad set and campaign.
  // kBy: whose numbers the page shows first ('site' once the whole period is counted by the site, from 4.12; else 'meta').
  const kpi = await require('./_lib/ad-kpi').ours(periodRange(period, range), ours).catch((e) => { console.error('ads kpi:', e.message); return null; });
  const KEYS = ['siteVisits', 'siteCarts', 'siteCheckouts', 'siteSales', 'siteLei'];
  const covered = !!(kpi && kpi.covered);
  camps.forEach((c) => {
    KEYS.forEach((k) => { c[k] = 0; });
    c.adsets.forEach((s) => {
      KEYS.forEach((k) => { s[k] = 0; });
      s.ads.forEach((a) => {
        const o = (kpi && kpi.ads[a.id]) || {};
        if (a.siteVisits == null) a.siteVisits = o.visits || 0;
        a.siteCarts = o.carts || 0; a.siteCheckouts = o.checkouts || 0;
        a.siteSales = (Number(a.sPay) || 0) + (Number(a.sCardPaid) || 0);
        a.siteLei = Math.round(((Number(a.sPayLei) || 0) + (Number(a.sCardPaidLei) || 0)) * 100) / 100;
        a.kBy = covered ? 'site' : 'meta';
        KEYS.forEach((k) => { s[k] = Math.round((s[k] + (Number(a[k]) || 0)) * 100) / 100; });
      });
      s.kBy = covered ? 'site' : 'meta';
      KEYS.forEach((k) => { c[k] = Math.round((c[k] + s[k]) * 100) / 100; });
    });
    // a campaign's sales and lei: also its records with only the campaign's tags (no ad of the list)
    c.siteSales = (Number(c.sPay) || 0) + (Number(c.sCardPaid) || 0);
    c.siteLei = Math.round(((Number(c.sPayLei) || 0) + (Number(c.sCardPaidLei) || 0)) * 100) / 100;
    c.kBy = covered ? 'site' : 'meta';
  });
  view.kpiBy = covered ? 'site' : 'meta'; view.kpiFrom = (kpi && kpi.from) || require('./_lib/ad-kpi').FIRST;
  // the site's touches, each with its ad (or only its campaign), for the matching by phone (withOutcomes; never sent)
  return (ours.touches || []).map((t) => {
    const x = (t.ad && byId.get(t.ad)) || adOf(t.campaign, t.content);
    const c = x ? x.c : campOf(t.campaign);
    const base = { phone: t.phone, t: t.t, kind: t.kind, id: t.id, ref: t.ref };
    return x ? Object.assign(base, { adId: x.a.id, campaignId: x.c.id }) : c ? Object.assign(base, { adId: '', campaignId: c.id }) : null;
  }).filter(Boolean);
}
// every ad's outcome by her phone (api/_lib/ad-outcomes.js): o* on every ad, ad set and campaign, for the same tiles on a
// lead-form ad and a website ad. From 16.10.2026, 22:05 on, like withFunnel (the leads, the bookings and their payments).
const O_KEYS = { booked: 'oBooked', showed: 'oShowed', cardRes: 'oCardRes', cardPaid: 'oCardPaid', cardPaidLei: 'oCardPaidLei', cardOpen: 'oCardOpen', cashed: 'oCashed', cashedOnline: 'oCashedOnline',
  clients: 'oClients', exact: 'oExact', byPhone: 'oByPhone' };
async function withOutcomes(view, period, range, siteTouches) {
  const O = require('./_lib/ad-outcomes');
  const [allLeads, allAppts, allSales, cards, clients] = await Promise.all([
    readJSON('data/leads.json', []), readJSON('data/appointments.json', []), readJSON('data/sales.json', []), readJSON('data/card-sarbatori.json', []), readJSON('data/clients.json', []),
  ]);
  const START = KPI.cfg.start, at = (x) => Date.parse(x) || 0;
  const flat = [];
  view.campaigns.forEach((c) => c.adsets.forEach((s) => s.ads.forEach((a) => flat.push({ id: a.id, name: a.name, campaignId: c.id, campaignName: c.name }))));
  const o = O.outcomes({
    leads: allLeads.filter((l) => at(l.createdAt) >= START || (l.forms || []).some((f) => at(f.sentAt || f.at) >= START)),
    appointments: allAppts.filter((a) => at(a.createdAt) >= START && a.createdBy !== 'highlevel' && !a.importedAt && !a.ghlId),
    sales: allSales.filter((x) => at(x.createdAt || x.date) >= START), cards: Array.isArray(cards) ? cards : [], clients: Array.isArray(clients) ? clients : [],
    siteTouches: siteTouches || [], orders: ((await require('./_lib/site-sources').byAd(null).catch(() => null)) || {}).orders || [], ads: flat, range: periodRange(period, range),
  });

  const zero = (x) => { Object.values(O_KEYS).forEach((k) => { x[k] = 0; }); };
  const addTo = (x, box) => { if (box) Object.keys(O_KEYS).forEach((k) => { x[O_KEYS[k]] = Math.round(((x[O_KEYS[k]] || 0) + (box[k] || 0)) * 100) / 100; }); };
  view.campaigns.forEach((c) => {
    zero(c);
    c.adsets.forEach((s) => { zero(s); s.ads.forEach((a) => { zero(a); addTo(a, o.ads.get(a.id)); addTo(s, o.ads.get(a.id)); addTo(c, o.ads.get(a.id)); }); });
    addTo(c, o.campaigns.get(c.id)); // the touches of its campaign without an ad of the list
  });
  // how exact the matching was on these campaigns: actions matched by the record's own ad / by her phone (kept, not shown)
  view.outcomeMatch = view.campaigns.reduce((m, c) => ({ exact: m.exact + (c.oExact || 0), byPhone: m.byPhone + (c.oByPhone || 0) }), { exact: 0, byPhone: 0 });
  return view;
}
// what the guard saw on each campaign (api/_lib/ads-guard.js: TOP / ATENȚIE / DE URMĂRIT on the days it really ran,
// the same as its notifications), laid on the campaign in Reclame: only on a running campaign and only a fresh one
function adNotes(view, verdicts, at) {
  const fresh = Date.parse(at || '') > Date.now() - 864e5;
  view.campaigns.forEach((c) => { const v = fresh && c.status === 'ACTIVE' && (verdicts || {})[c.id]; c.notes = v && v.flag !== 'ok' ? [{ flag: v.flag, why: v.why, ad: '' }] : []; });
}
// what was done to the campaigns (the guard's and the asked-for changes, last 3 days), only what is still so now (the owner,
// 27.10: no note that the account says otherwise): for each campaign its last switch and its last budget change, a stop
// only while the campaign (or the ad) is still off, a budget only while it is still that much; budgets not on a stopped one
function standing(log, view) {
  const camps = new Map(view.campaigns.map((c) => [c.id, c]));
  const ads = new Map(), sets = new Map();
  view.campaigns.forEach((c) => c.adsets.forEach((s) => { sets.set(s.id, s); s.ads.forEach((a) => ads.set(a.id, a)); }));
  const seen = new Set();
  return log.filter((e) => {
    const c = camps.get(e.campaignId);
    if (!c || e.unchanged || e.expired) return false;
    const switched = e.type === 'stop' || e.type === 'start';
    const k = e.campaignId + '|' + (switched ? (e.job ? 'camp' : 'ad' + e.adId) : 'budget');
    if (seen.has(k)) return false; // an older one, overtaken
    seen.add(k);
    e.campaignName = c.name; // as it is called now (a job's list names it as it was)
    if (switched) {
      // a whole campaign off (asked for, or its last ad stopped by the guard), or one ad of a campaign that goes on
      const whole = !!e.job || !!e.campaignOff;
      if (whole) return e.type === 'stop' && c.status !== 'ACTIVE';
      const a = ads.get(e.adId);
      if (!a) return false; // the ad is gone (deleted, or out of the list)
      e.adOnly = true; e.adName = a.name;
      return e.type === 'stop' && a.status !== 'ACTIVE' && c.status === 'ACTIVE';
    }
    if (c.status !== 'ACTIVE' || Number(e.from) === Number(e.to)) return false;
    const now = e.budgetId && sets.get(e.budgetId) ? sets.get(e.budgetId).daily : c.daily;
    return Math.abs((Number(now) || 0) - Number(e.to)) < 0.5;
  });
}
// what the page says on top of the list: the account not delivering, the guard silent for too long
const ACCOUNT_WHY = { 2: 'Contul de reclame e dezactivat de Meta: nimic nu rulează.', 3: 'Plata contului de reclame n-a trecut: Meta a oprit livrarea. De rezolvat în Ads Manager.', 7: 'Contul de reclame e în verificare la Meta.', 9: 'Contul de reclame e în perioadă de grație la plată.', 100: 'Contul de reclame se închide.', 101: 'Contul de reclame e închis.' };
function notices(view, g) {
  const out = [];
  const st = view.account && view.account.status;
  if (st != null && st !== 1) out.push({ tone: 'bad', text: ACCOUNT_WHY[st] || 'Meta a oprit livrarea contului de reclame (stare ' + st + ').' });
  if (g && g.on === false) out.push({ tone: 'warn', text: 'Garda reclamelor e oprită: nimic nu se oprește sau se mărește singur.' });
  else if (g && g.lastOk && Date.now() - g.lastOk > guard.DEAD_H * 3600e3) out.push({ tone: 'warn', text: 'Garda n-a mai verificat reclamele de ' + Math.round((Date.now() - g.lastOk) / 3600e3) + ' ore' + (g.lastError && g.lastError.why ? ': ' + g.lastError.why : '') + '.' });
  if (view.spendNote) out.push({ tone: 'warn', text: view.spendNote });
  return out;
}
const renameLeads = (x) => { if (!x) return {}; const o = Object.assign({}, x); o.pLeads = o.leads; delete o.leads; return o; };
// the pipeline's first stages, if none were ever saved (same as api/portal-leads.js)
const DEFAULT_STAGES = [
  { id: 'lead_nou', kind: 'open' }, { id: 'contactat', kind: 'open' }, { id: 'programare_stabilita', kind: 'booked' },
  { id: 'venit_la_programare', kind: 'open' }, { id: 'client_fidel', kind: 'won' }, { id: 'pierdut', kind: 'lost' },
];

const REASONS = {
  not_connected: 'Facebook nu e conectat. Integrări → Facebook.',
  no_user_token: 'Lipsește tokenul pentru reclame. Integrări → Facebook → Reclame: lipește un token cu ads_management.',
  no_ad_account: 'Alege contul de reclame: Integrări → Facebook → Setări conexiune.',
  no_ads_permission: 'Tokenul pentru reclame n-are permisiunea ads_management. Integrări → Facebook → Reclame: lipește un token care o are.',
};

// Meta gives the numbers of the last 37 months only (its insights refuse an earlier start): the first day it still has
function metaFirst(today) {
  const t = today || bucharestDay(Date.now());
  const f = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7) - 1 - 37, 1));
  const last = new Date(Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + 1, 0)).getUTCDate();
  const same = f.toISOString().slice(0, 8) + String(Math.min(+t.slice(8, 10), last)).padStart(2, '0');
  return bucharestDay(Date.parse(same + 'T12:00:00Z') + 864e5); // the same day 37 months ago, and one more
}
const shortDay = (d) => Number(d.slice(8, 10)) + ' ' + ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'][Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4);
// a custom range: two real days, in order, not in the future, not before Meta's 37 months (cut: the day asked, said on the
// page in one line; ?from=&to= work as ?since=&until=)
function dayRange(qs) {
  const ok = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T00:00:00Z'));
  const a = qs.since != null ? qs.since : qs.from, b = qs.until != null ? qs.until : qs.to;
  if (!ok(a) || !ok(b)) return null;
  let [since, until] = [String(a), String(b)].sort();
  const today = bucharestDay(Date.now()), first = metaFirst(today);
  if (until > today) until = today;
  if (since > until) since = until;
  const out = { since, until };
  if (since < first) { Object.defineProperty(out, 'cut', { value: since, enumerable: false }); out.since = first; if (out.until < first) out.until = first; }
  return out;
}
// the one line the page shows when the period reaches past what Meta keeps (never totals that look whole but aren't)
function limitOf(period, range, created) {
  const first = metaFirst();
  if (range && range.cut) return 'Meta păstrează cifrele doar pe ultimele 37 de luni: sunt de la ' + shortDay(first) + ', nu de la ' + shortDay(range.cut) + '.';
  const made = String(created || '').slice(0, 10);
  if (period === 'max' && !range && made && made < first) return 'Tot timpul, la Meta: ultimele 37 de luni (de la ' + shortDay(first) + '); contul e mai vechi.';
  return '';
}

// the period's campaigns from Meta, kept a while: at most every 3 minutes for today, every 20 for past days (the same for
// every open portal, and for the read-only checks of api/ads-publish.js)
function readView(conn, period, range) {
  const today = bucharestDay(Date.now());
  const past = range ? range.until < today : ['yesterday', '7d', '30d'].includes(period);
  return AC.cached('ov-' + (range ? range.since + '_' + range.until : period) + '-' + today, past ? 20 * 60e3 : 3 * 60e3, async () => {
    const recent = await AC.cached('recent-campaigns', 30 * 60e3, () => ads.recentCampaigns(conn), { keep: true });
    if (recent.error) return { error: recent.error };
    const noted = await guard.recent().then((g) => g.log.map((e) => e.campaignId)).catch(() => []);
    return ads.overview(conn, period, range, (recent.ids || []).concat(noted));
  });
}

async function connection() {
  const conn = await loadConnection(readJSON);
  if (!conn.pageId) return { conn, problem: 'not_connected' };
  if (!conn.userToken) return { conn, problem: 'no_user_token' };
  if (!conn.adAccountId) return { conn, problem: 'no_ad_account' };
  return { conn };
}

module.exports = async (req, res) => {
  const session = await requireAdmin(req, res);
  if (!session) return;
  res.setHeader('Cache-Control', 'no-store');
  try {
    const { conn, problem } = await connection();
    const defaults = await ads.loadDefaults(readJSON);
    // which campaigns of the shared account are Centrul360's (_lib/ads-scope.js), shown on the page
    const sc = SCOPE.forAccount(await SCOPE.load(readJSON), conn && conn.adAccountId);
    const scope = Object.assign({ text: SCOPE.describe(sc) }, sc);
    // a picture of an ad, to save it (?media=<Meta link>)
    if (req.method === 'GET' && req.query && req.query.media) {
      const m = await edit.media(req.query.media);
      if (m.error) { res.status(400).json({ error: m.error }); return; }
      res.setHeader('Content-Type', m.type);
      res.setHeader('Content-Disposition', 'attachment; filename="reclama.' + (m.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg') + '"');
      res.status(200).send(m.buf);
      return;
    }
    // Clasament (24.11): every ad of ours in the three ad accounts, with what came after, ranked on the page (read only)
    if (req.method === 'GET' && req.query && req.query.view === 'top') {
      if (problem) { res.status(200).json({ ok: true, ready: false, reason: problem, message: REASONS[problem] }); return; }
      const period = ads.PERIODS[req.query.period] ? req.query.period : 'max';
      const range = dayRange(req.query);
      const top = await require('./_lib/ads-top').top(conn, period, range);
      if (top && top.accounts) top.limit = limitOf(range ? 'custom' : period, range, top.accounts.map((a) => a.created).filter(Boolean).sort()[0]);
      res.status(200).json(top);
      return;
    }
    if (req.method === 'GET') {
      if (problem) { res.status(200).json({ ok: true, ready: false, reason: problem, message: REASONS[problem], defaults, scope }); return; }
      const period = ads.PERIODS[req.query && req.query.period] ? req.query.period : '7d';
      const range = dayRange(req.query || {});
      const creds = await appCreds(readJSON);
      const [view, token] = await Promise.all([
        readView(conn, period, range),
        AC.cached('token', 10 * 60e3, () => ads.tokenInfo(conn.userToken, creds)),
      ]);
      if (view.error) {
        ME.log('ads-manager view', view.error);
        const expired = token && !token.valid;
        const noScope = token && token.valid && !(token.scopes || []).some((x) => x === 'ads_management' || x === 'ads_read');
        res.status(200).json({ ok: true, ready: false, reason: expired ? 'token_expired' : noScope ? 'no_ads_permission' : 'meta_error', defaults, scope,
          message: expired ? 'Conexiunea pentru reclame a expirat. Integrări → Facebook → Reclame: lipește un token nou.' : noScope ? REASONS.no_ads_permission : ME.ui(view.error) });
        return;
      }
      // an older reading shown because Meta refused the new one: why, in a short sentence (never Meta's raw words)
      if (view.staleWhy) { ME.log('ads-manager stale', view.staleWhy); view.staleWhy = ME.ui(view.staleWhy); }
      // a switch made from the portal shows switched also in a reading older than it (Meta's own status lags behind)
      await AC.laySwitches(view);
      // without ads_management the page only reads (the switches would be refused)
      const readOnly = !!(token && token.valid && !(token.scopes || []).includes('ads_management'));
      await withFunnel(view, period, range, conn).catch((e) => { console.error('ads-manager funnel:', e.message); });
      const touches = await withSite(view, period, range, conn).catch((e) => { console.error('ads-manager site:', e.message); return []; });
      await withOutcomes(view, period, range, touches).catch((e) => { console.error('ads-manager outcomes:', e.message); });
      const stopped = await guard.recent().catch(() => null);
      adNotes(view, stopped && stopped.verdicts, stopped && stopped.verdictsAt);
      // the one-off changes asked for (api/_lib/ads-once.js) show with the guard's, under their campaign
      const once = (await readJSON('data/ads-once.json', {}).catch(() => ({}))) || {};
      if (stopped) stopped.log = standing((once.log || []).filter((e) => e.campaignId && Date.parse(e.at) > Date.now() - 3 * 864e5)
        .map((e) => Object.assign({ type: e.status ? (e.status === 'ACTIVE' ? 'start' : 'stop') : e.to < e.from ? 'down' : 'up', trim: !e.status && e.to < e.from, why: 'cerut de voi' }, e)).concat(stopped.log).sort((a, b) => (a.at < b.at ? 1 : -1)), view);
      res.status(200).json(Object.assign({ ready: true, defaults, scope, token, readOnly, adsManager: ads.adsManagerUrl(conn.adAccountId), guard: stopped, notices: notices(view, stopped),
        limit: limitOf(range ? 'custom' : period, range, view.account && view.account.created) }, view));
      return;
    }
    if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }
    const body = req.body || {};
    // the prefixes of the other businesses in the same ad account (or the one prefix that is ours)
    if (body.action === 'scope') {
      const c = SCOPE.clean(body.scope);
      await writeJSON(SCOPE.KEY, c);
      await AC.clear().catch(() => {});
      res.status(200).json({ ok: true, scope: Object.assign({ text: SCOPE.describe(c) }, c) });
      return;
    }
    if (body.action === 'defaults') {
      const d = ads.cleanDefaults(body.defaults);
      await writeJSON(ads.DEFAULTS_KEY, d);
      res.status(200).json({ ok: true, defaults: d });
      return;
    }
    if (problem) { res.status(400).json({ error: problem, message: REASONS[problem] }); return; }
    // Previzualizare / Editează a running campaign
    // a change from here: the next reading comes from Meta (thrown away once the change is made, below)
    const changes = !['details', 'active_ads', 'creative_of', 'guard_run'].includes(body.action);
    // the guard now, not at its next turn (dry: only what would go off)
    if (body.action === 'guard_run') {
      const at = body.dry && Number(body.at) > 0 ? Number(body.at) : undefined;
      res.status(200).json(await guard.guard({ force: true, dry: !!body.dry, now: at }));
      return;
    }
    if (body.action === 'creative_of') {
      const d = await edit.creativeOf(conn, body.adId);
      if (d.error) { ME.log('ads-manager ' + body.action, d.error); res.status(400).json({ error: 'meta_refused', message: ME.action(d.error) }); return; }
      res.status(200).json(d);
      return;
    }
    if (body.action === 'active_ads') {
      const d = await edit.activeAds(conn);
      if (d.error) { ME.log('ads-manager ' + body.action, d.error); res.status(400).json({ error: 'meta_refused', message: ME.action(d.error) }); return; }
      res.status(200).json(d);
      return;
    }
    if (body.action === 'details') {
      const d = await edit.details(conn, body.campaignId);
      if (d.error) { ME.log('ads-manager ' + body.action, d.error); res.status(400).json({ error: 'meta_refused', message: ME.action(d.error) }); return; }
      res.status(200).json(d);
      return;
    }
    if (body.action === 'edit_ad' || body.action === 'edit_adset') {
      const r = body.action === 'edit_ad' ? await edit.editAd(conn, body) : await edit.editAdset(conn, body);
      if (r.error) { ME.log('ads-manager ' + body.action, r.error); res.status(400).json({ error: 'meta_refused', message: ME.action(r.error) }); return; }
      if (changes) await AC.clear().catch(() => {});
      res.status(200).json(r);
      return;
    }
    const r = await ads.act(conn, body);
    if (r.error) { ME.log('ads-manager ' + body.action, r.error); res.status(400).json({ error: 'meta_refused', message: ME.action(r.error) }); return; }
    if (body.action === 'status') await AC.switched(String(body.id), body.status);
    if (changes) await AC.clear().catch(() => {});
    res.status(200).json({ ok: true });
  } catch (err) {
    ME.log('ads-manager error', err && err.message);
    res.status(500).json({ error: 'ads_failed', message: ME.ui(err && err.message) });
  }
};

module.exports.config = { maxDuration: 60 };
// for Creative's results (api/ads-publish.js ?action=results)
module.exports.withFunnel = withFunnel;
module.exports.withSite = withSite;
module.exports.withOutcomes = withOutcomes;
module.exports.connection = connection;
module.exports.readView = readView;
module.exports.dayRange = dayRange;
// (api/_lib tests)
module.exports.standing = standing;
module.exports.notices = notices;
