// SummitSkin (George's US store for the LED face and neck mask): the warm-up before its sales campaign (George 17.12, after
// a reel on high CPMs: „sunt de acord cu tine … fă să poți crea”). Two small campaigns, about 10 dollars a day each, in the
// centru pls ad account, from the store's own Facebook page:
//   1. post engagement on the three posts of his sales campaign „SummitSkin · US · Vânzări · Contour Face 60% · 16.12”
//      (the same posts, so the likes and comments they gather stay on the ads when the sales campaign starts again);
//   2. page likes for the SummitSkin page (no American followers yet), with the comparison picture of that campaign.
// Made PAUSED as soon as this is on (GO), and switched on at START (Bucharest time); nothing else of his is touched.
// Names start with SUMMITLANE, so the clinic's rules, reports and guard never count or touch them (api/_lib/ads-scope.js).
// One step per run of the 5-minute clock (api/ads-site-tick.js); what was made is kept in data/ss-warm.json and shown by
// api/claude-report.js?what=sswarm. Never a token in the state or a log.
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/ss-warm.json';
const GO = true;
const START = '2026-12-26T08:00'; // Bucharest
const SWAP_NOW = true; // 18.12: engagement on now, page likes off (George)
// (18.12, George: „hai să pornim și campania de vânzări”) his sales campaign on, its campaign budget at LEI (about 10 dollars)
const SALES_NOW = true;
const SALES_CAMPAIGN = '120252502909230103';
// (18.12 prânz, George: „trece campania SummitSkin pe adăugări în coș” și „stingem campania de încălzire și lăsăm doar cea pe
// adăugări în coș”) its ad set optimised for add to cart, not purchase; the engagement campaign off
const ATC_NOW = true;
// (19.12, George: „fă orice, doar să avem CPM mai mic”; „reclamele știu că sunt bune … doar ne trebuie CPM-ul lor”) a set
// optimised for landing page views, the cheapest way to the page, same broad US audience and the same three ads (their
// creatives unchanged); the add to cart set off. Budget stays the campaign's.
const LPV_NOW = true;
const ACT = 'act_4502494523405059';
const LEI = 46; // about 10 dollars a day, per campaign
// the three ads of his sales campaign: the comparison picture, the Holiday Sale picture, the video
const SALES_ADS = ['120252502909250103', '120252516333840103', '120252516403260103'];
// (17.12, George: „haide să o punem largă, să lăsăm Meta să facă”; „lăsăm Advantage+ plasări”) the whole US, Advantage+
// audience (Meta finds the people), every placement Meta chooses (no placement listed)
const TARGET = {
  geo_locations: { countries: ['US'], location_types: ['home', 'recent'] },
  age_min: 18, age_max: 65,
  targeting_automation: { advantage_audience: 1 },
};
const PPE = { name: 'SUMMITLANE · SummitSkin · Încălzire · interacțiune · 26.12', adset: 'US femei 30-65 · interacțiune' };
const LIKES = { name: 'SUMMITLANE · SummitSkin · Încălzire · like-uri pagină · 26.12', adset: 'US femei 30-65 · like-uri' };
const LIKE_TEXT = 'LED light therapy for your face and neck, at home, in 10 minutes a day.\n\nFollow SummitSkin for routines, tips and our offers.';

const bucharestNow = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date()).map((x) => [x.type, x.value]));
  return p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute;
};
const err = (r) => ((r.j && r.j.error && (r.j.error.error_user_msg || r.j.error.message)) || 'Meta').slice(0, 200);

async function run() {
  if (!GO) return { skipped: 'off' };
  const st = (await readJSON(KEY, {})) || {};
  if (st.started && !(SALES_NOW && !st.salesOn) && !(ATC_NOW && !st.atcOn) && !(LPV_NOW && !st.lpvOn)) return { skipped: 'done' };
  if (LPV_NOW && !st.lpvOn && (st.lpv2Tries || 0) >= 4) return { skipped: 'gave up' };
  if (st.claimed && Date.now() - Date.parse(st.claimed) < 12 * 60e3) return { skipped: 'running' };
  if ((st.tries || 0) >= 6 && !(ATC_NOW && !st.atcOn)) return { skipped: 'gave up' };
  if (ATC_NOW && !st.atcOn && (st.atcTries || 0) >= 4) return { skipped: 'gave up' };
  st.claimed = new Date().toISOString(); st.log = st.log || [];
  await writeJSON(KEY, st);
  const save = () => writeJSON(KEY, st);
  const note = (x) => { st.log.push(Object.assign({ at: new Date().toISOString() }, x)); };
  try {
    const { loadConnection } = require('./facebook');
    const ads = require('./meta-ads');
    const conn = await loadConnection(readJSON);
    if (!conn || !conn.userToken || conn.adAccountId !== ACT) { st.error = 'contul de reclame conectat nu e centru pls'; st.claimed = ''; await save(); return { skipped: 'account' }; }
    const tok = conn.userToken;
    if (st.started && LPV_NOW && st.atcOn && !st.lpvOn) {
      const fail = async (why) => { st.error = why; st.lpv2Tries = (st.lpv2Tries || 0) + 1; st.claimed = ''; await save(); return { error: why }; };
      // a sales campaign refuses landing page views (Meta): its own traffic campaign, the budget on its set (LEI)
      if (!st.lpvCamp) {
        const c = await ads.call('POST', '/' + ACT + '/campaigns', tok, { name: 'SUMMITLANE · SummitSkin · US · Vizite pe pagină · 19.12', objective: 'OUTCOME_TRAFFIC',
          status: 'ACTIVE', special_ad_categories: [], buying_type: 'AUCTION', is_adset_budget_sharing_enabled: false });
        note({ step: 'lpv campaign', ok: c.ok, error: c.ok ? undefined : err(c) });
        if (!c.ok) return fail('campania de vizite: ' + err(c));
        st.lpvCamp = String(c.j.id); await save();
      }
      if (!st.lpvSet) {
        const g = await ads.call('GET', '/' + st.atcSet, tok, { fields: 'targeting' });
        if (!g.ok || !g.j.targeting) return fail('publicul setului pe coș nu se găsește: ' + err(g));
        const a = await ads.call('POST', '/' + ACT + '/adsets', tok, { name: 'SummitSkin · US · larg · Vizite pe pagină', campaign_id: st.lpvCamp,
          daily_budget: ads.cents(conn, LEI), optimization_goal: 'LANDING_PAGE_VIEWS', billing_event: 'IMPRESSIONS', destination_type: 'WEBSITE',
          bid_strategy: 'LOWEST_COST_WITHOUT_CAP', targeting: g.j.targeting, status: 'ACTIVE' });
        note({ step: 'lpv set', ok: a.ok, error: a.ok ? undefined : err(a) });
        if (!a.ok) return fail('setul pe vizite: ' + err(a));
        st.lpvSet = String(a.j.id); st.lpvAds = []; await save();
      }
      for (const id of SALES_ADS) {
        if ((st.lpvAds || []).some((x) => x.from === id)) continue;
        const c = await ads.call('GET', '/' + id, tok, { fields: 'name,creative{id}' });
        const crId = c.ok && c.j && c.j.creative ? String(c.j.creative.id) : '';
        if (!crId) return fail('reclama ' + id + ' nu are creativ');
        const n = await ads.call('POST', '/' + ACT + '/ads', tok, { name: String(c.j.name || 'SummitSkin') + ' · vizite', adset_id: st.lpvSet, creative: { creative_id: crId }, status: 'ACTIVE' });
        note({ step: 'lpv ad ' + id, ok: n.ok, error: n.ok ? undefined : err(n) });
        if (!n.ok) return fail('reclama nouă pentru ' + id + ': ' + err(n));
        st.lpvAds.push({ from: id, ad: String(n.j.id) }); await save();
      }
      const off = await ads.call('POST', '/' + SALES_CAMPAIGN, tok, { status: 'PAUSED' });
      note({ step: 'sales campaign off', ok: off.ok, error: off.ok ? undefined : err(off) });
      if (!off.ok) return fail('oprirea campaniei de vânzări: ' + err(off));
      st.lpvOn = new Date().toISOString(); st.error = ''; st.claimed = ''; await save();
      return { ok: true };
    }
    if (st.started && ATC_NOW && !st.atcOn && (!SALES_NOW || st.salesOn)) {
      // Meta does not let a published set change its conversion event: a new set in the same campaign (its budget is the
      // campaign's), the same targeting and the same three ads, optimised for add to cart; then the old set off
      const ad = await ads.call('GET', '/' + SALES_ADS[0], tok, { fields: 'adset_id,campaign{id,name}' });
      const oldSet = ad.ok && ad.j && ad.j.adset_id ? String(ad.j.adset_id) : '';
      if (!oldSet || String(((ad.j || {}).campaign || {}).id || '') !== SALES_CAMPAIGN) { st.error = 'setul campaniei de vânzări nu se găsește'; st.atcTries = (st.atcTries || 0) + 1; st.claimed = ''; await save(); return { error: st.error }; }
      if (!st.atcSet) {
        const g = await ads.call('GET', '/' + oldSet, tok, { fields: 'targeting,promoted_object' });
        const pixel = g.ok && g.j && g.j.promoted_object ? g.j.promoted_object.pixel_id : '';
        if (!pixel || !g.j.targeting) { st.error = 'setul de vânzări: pixelul sau publicul lipsește'; st.atcTries = (st.atcTries || 0) + 1; st.claimed = ''; await save(); return { error: st.error }; }
        const a = await ads.call('POST', '/' + ACT + '/adsets', tok, { name: 'SummitSkin · US · larg · Adăugare în coș', campaign_id: SALES_CAMPAIGN,
          optimization_goal: 'OFFSITE_CONVERSIONS', billing_event: 'IMPRESSIONS', promoted_object: { pixel_id: pixel, custom_event_type: 'ADD_TO_CART' },
          targeting: g.j.targeting, status: 'ACTIVE' });
        note({ step: 'atc set', ok: a.ok, error: a.ok ? undefined : err(a) });
        if (!a.ok) { st.error = 'setul nou pe adăugări în coș: ' + err(a); st.atcTries = (st.atcTries || 0) + 1; st.claimed = ''; await save(); return { error: st.error }; }
        st.atcSet = String(a.j.id); st.atcAds = []; await save();
      }
      for (const id of SALES_ADS) {
        if ((st.atcAds || []).some((x) => x.from === id)) continue;
        const c = await ads.call('GET', '/' + id, tok, { fields: 'name,creative{id}' });
        const crId = c.ok && c.j && c.j.creative ? String(c.j.creative.id) : '';
        if (!crId) { st.error = 'reclama ' + id + ' nu are creativ'; st.atcTries = (st.atcTries || 0) + 1; st.claimed = ''; await save(); return { error: st.error }; }
        const n = await ads.call('POST', '/' + ACT + '/ads', tok, { name: String(c.j.name || 'SummitSkin') + ' · coș', adset_id: st.atcSet, creative: { creative_id: crId }, status: 'ACTIVE' });
        note({ step: 'atc ad ' + id, ok: n.ok, error: n.ok ? undefined : err(n) });
        if (!n.ok) { st.error = 'reclama nouă pentru ' + id + ': ' + err(n); st.atcTries = (st.atcTries || 0) + 1; st.claimed = ''; await save(); return { error: st.error }; }
        st.atcAds.push({ from: id, ad: String(n.j.id) }); await save();
      }
      const off = await ads.call('POST', '/' + oldSet, tok, { status: 'PAUSED' });
      note({ step: 'old purchase set off', ok: off.ok, error: off.ok ? undefined : err(off) });
      if (off.ok) st.atcOn = new Date().toISOString();
      st.error = off.ok ? '' : 'oprirea setului vechi: ' + err(off); if (!off.ok) st.atcTries = (st.atcTries || 0) + 1; st.claimed = ''; await save();
      return { ok: off.ok };
    }
    if (st.started && SALES_NOW && !st.salesOn) {
      const g = await ads.call('GET', '/' + SALES_CAMPAIGN, tok, { fields: 'name,status,daily_budget' });
      if (!g.ok || !/^SummitSkin/i.test(String(g.j.name || ''))) { st.error = 'campania de vânzări SummitSkin nu se găsește'; st.tries = (st.tries || 0) + 1; st.claimed = ''; await save(); return { error: st.error }; }
      const b = await ads.call('POST', '/' + SALES_CAMPAIGN, tok, { daily_budget: ads.cents(conn, LEI) });
      note({ step: 'sales budget (George 18.12)', ok: b.ok, from: g.j.daily_budget, error: b.ok ? undefined : err(b) });
      if (!b.ok) { st.error = 'bugetul campaniei de vânzări: ' + err(b); st.tries = (st.tries || 0) + 1; st.claimed = ''; await save(); return { error: st.error }; }
      const on = await ads.call('POST', '/' + SALES_CAMPAIGN, tok, { status: 'ACTIVE' });
      note({ step: 'sales on (George 18.12)', ok: on.ok, error: on.ok ? undefined : err(on) });
      if (on.ok) st.salesOn = new Date().toISOString();
      st.error = on.ok ? '' : 'pornirea campaniei de vânzări: ' + err(on); st.claimed = ''; await save();
      return { ok: on.ok };
    }
    // 1. the posts and the page of his sales ads
    if (!st.posts) {
      const posts = [];
      for (const id of SALES_ADS) {
        const r = await ads.call('GET', '/' + id, tok, { fields: 'name,campaign{name},creative{effective_object_story_id,image_hash,object_story_spec}' });
        if (!r.ok) { st.error = 'reclama ' + id + ': ' + err(r); st.tries = (st.tries || 0) + 1; st.claimed = ''; await save(); return { error: st.error }; }
        if (!/^SummitSkin/i.test(String((r.j.campaign || {}).name || ''))) { st.error = 'reclama ' + id + ' nu e din campania SummitSkin'; st.claimed = ''; await save(); return { error: st.error }; }
        const cr = r.j.creative || {}, oss = cr.object_story_spec || {};
        posts.push({ adId: id, post: cr.effective_object_story_id || '', page: oss.page_id || String(cr.effective_object_story_id || '').split('_')[0], hash: cr.image_hash || ((oss.link_data || {}).image_hash) || '' });
      }
      st.posts = posts.filter((p) => p.post);
      st.page = (posts.find((p) => p.page) || {}).page || '';
      st.hash = (posts.find((p) => p.hash) || {}).hash || '';
      if (!st.posts.length || !st.page) { st.error = 'postările sau pagina reclamelor SummitSkin nu se găsesc'; st.tries = (st.tries || 0) + 1; st.claimed = ''; await save(); return { error: st.error }; }
      note({ step: 'posts', n: st.posts.length });
      await save();
    }
    const campaign = async (c) => {
      const r = await ads.call('POST', '/' + ACT + '/campaigns', tok, { name: c.name, objective: 'OUTCOME_ENGAGEMENT', status: 'PAUSED', special_ad_categories: [], buying_type: 'AUCTION', is_adset_budget_sharing_enabled: false });
      if (!r.ok) throw new Error(c.name + ': ' + err(r));
      return String(r.j.id);
    };
    // 2. post engagement on his three posts
    if (!st.ppe) {
      const campaignId = await campaign(PPE);
      const a = await ads.call('POST', '/' + ACT + '/adsets', tok, { name: PPE.adset, campaign_id: campaignId, daily_budget: ads.cents(conn, LEI), billing_event: 'IMPRESSIONS',
        optimization_goal: 'POST_ENGAGEMENT', destination_type: 'ON_POST', bid_strategy: 'LOWEST_COST_WITHOUT_CAP', status: 'ACTIVE',
        targeting: TARGET });
      if (!a.ok) throw new Error(PPE.adset + ': ' + err(a));
      const made = [];
      for (const p of st.posts) {
        const cr = await ads.call('POST', '/' + ACT + '/adcreatives', tok, { name: 'Încălzire · ' + p.adId, object_story_id: p.post });
        if (!cr.ok) { note({ step: 'ppe creative', adId: p.adId, error: err(cr) }); continue; }
        const ad = await ads.call('POST', '/' + ACT + '/ads', tok, { name: 'Încălzire · postarea reclamei ' + p.adId, adset_id: String(a.j.id), creative: { creative_id: String(cr.j.id) }, status: 'ACTIVE' });
        if (!ad.ok) { note({ step: 'ppe ad', adId: p.adId, error: err(ad) }); continue; }
        made.push(String(ad.j.id));
      }
      if (!made.length) throw new Error('nicio reclamă de interacțiune nu s-a putut face');
      st.ppe = { campaignId, adsetId: String(a.j.id), ads: made };
      note({ step: 'ppe', campaignId, ads: made.length });
      await save();
    }
    // 3. page likes, with the comparison picture
    if (!st.likes) {
      if (!st.hash) throw new Error('poza pentru like-uri nu se găsește');
      const campaignId = await campaign(LIKES);
      const a = await ads.call('POST', '/' + ACT + '/adsets', tok, { name: LIKES.adset, campaign_id: campaignId, daily_budget: ads.cents(conn, LEI), billing_event: 'IMPRESSIONS',
        optimization_goal: 'PAGE_LIKES', destination_type: 'ON_PAGE', promoted_object: { page_id: st.page }, bid_strategy: 'LOWEST_COST_WITHOUT_CAP', status: 'ACTIVE',
        targeting: Object.assign({}, TARGET, { publisher_platforms: ['facebook'], facebook_positions: ['feed'] }) });
      if (!a.ok) throw new Error(LIKES.adset + ': ' + err(a));
      const cr = await ads.call('POST', '/' + ACT + '/adcreatives', tok, { name: 'Încălzire · like-uri pagină', object_story_spec: { page_id: st.page,
        link_data: { image_hash: st.hash, link: 'https://www.facebook.com/' + st.page, message: LIKE_TEXT, call_to_action: { type: 'LIKE_PAGE', value: { page: st.page } } } } });
      if (!cr.ok) throw new Error('like-uri, reclama: ' + err(cr));
      const ad = await ads.call('POST', '/' + ACT + '/ads', tok, { name: 'Încălzire · like-uri pagină', adset_id: String(a.j.id), creative: { creative_id: String(cr.j.id) }, status: 'ACTIVE' });
      if (!ad.ok) throw new Error('like-uri, anunțul: ' + err(ad));
      st.likes = { campaignId, adsetId: String(a.j.id), ads: [String(ad.j.id)] };
      note({ step: 'likes', campaignId });
      await save();
    }
    // (17.12) the sets made before George's „largă, Advantage+ plasări”: the engagement set broad with every placement, the
    // page likes set broad (page likes run on Facebook only)
    if (st.ppe && !st.ppePlaces) {
      const r = await ads.call('POST', '/' + st.ppe.adsetId, tok, { targeting: TARGET });
      const r2 = st.likes ? await ads.call('POST', '/' + st.likes.adsetId, tok, { targeting: Object.assign({}, TARGET, { publisher_platforms: ['facebook'], facebook_positions: ['feed'] }) }) : { ok: true };
      if (!r2.ok) note({ step: 'likes broad', error: err(r2) });
      note({ step: 'ppe places', ok: r.ok, error: r.ok ? undefined : err(r) });
      if (r.ok) st.ppePlaces = true;
      await save();
    }
    // (18.12, George: „să pornim cea pe interacțiuni și s-o stingem pe cealaltă”) the engagement campaign on now, the page likes
    // one off; done here, so nothing more starts on 26.12
    if (SWAP_NOW && st.ppe && st.likes) {
      const on = await ads.call('POST', '/' + st.ppe.campaignId, tok, { status: 'ACTIVE' });
      note({ step: 'start ppe (George 18.12)', ok: on.ok, error: on.ok ? undefined : err(on) });
      const off = await ads.call('POST', '/' + st.likes.campaignId, tok, { status: 'PAUSED' });
      note({ step: 'stop likes (George 18.12)', ok: off.ok, error: off.ok ? undefined : err(off) });
      if (on.ok && off.ok) st.started = new Date().toISOString();
      st.error = on.ok && off.ok ? '' : 'pornirea interacțiunii sau oprirea like-urilor nu a mers'; st.claimed = ''; await save();
      return { ok: on.ok && off.ok, started: !!st.started };
    }
    // 4. both on at START
    if (bucharestNow() >= START) {
      for (const k of ['ppe', 'likes']) {
        const r = await ads.call('POST', '/' + st[k].campaignId, tok, { status: 'ACTIVE' });
        note({ step: 'start ' + k, ok: r.ok, error: r.ok ? undefined : err(r) });
      }
      st.started = new Date().toISOString();
    }
    st.error = ''; st.claimed = ''; await save();
    return { ok: true, started: !!st.started };
  } catch (e) {
    st.tries = (st.tries || 0) + 1; st.error = String(e.message).slice(0, 240); st.claimed = ''; await save();
    return { error: st.error };
  }
}

module.exports = { run, KEY, START };
