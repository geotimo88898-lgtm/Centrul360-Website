// The Summitlane Kitchen store's campaigns (George, 13-14.12: „mă bazez pe tine… pornim reclamele”, test at 1.000 lei a
// day, in the centru pls ad account, his call: „știu ce înseamnă asta, îmi asum”). Kept apart from everything of
// Centrul360: every name starts with SUMMITLANE (api/_lib/ads-scope.js keeps those out of the clinic's rules and
// reports), the ads run from the store's own Facebook page and optimise for the store's own pixel (Purchase).
// One campaign = one ad set = one ad, its budget in lei per day; US, ages 25-65, Advantage+ audience, feeds, stories and
// reels. Made by the 5-minute clock (api/ads-site-tick.js), one campaign per run (a video waits for Meta's processing),
// only while GO is true and the store answers. What was made (ids, or Meta's refusal) is kept in data/sl-ads.json and
// shown by api/claude-report.js?what=slads. Never a token in the state or a log.
const { readJSON, writeJSON } = require('./store');

const KEY = 'data/sl-ads.json';
const GO = false; // switched on in the code once the store is live and checked
const PAGE = '1384063851464432';
const PIXEL = '1636648637719562';
const STORE = 'https://kitchen.summitlane.app';
const FILES = 'https://www.centrul360.com/brand_asset/ext/sl/';
const DAY = '14.12';
const TARGET = {
  geo_locations: { countries: ['US'], location_types: ['home', 'recent'] },
  age_min: 25, age_max: 65,
  publisher_platforms: ['facebook', 'instagram'],
  facebook_positions: ['feed', 'story', 'facebook_reels'],
  instagram_positions: ['stream', 'story', 'reels'],
  device_platforms: ['mobile', 'desktop'],
  targeting_automation: { advantage_audience: 1 },
};
const TALL = { publisher_platforms: ['facebook', 'instagram'], facebook_positions: ['story', 'facebook_reels'], instagram_positions: ['story', 'reels'] };
const ALL_PLACES = ['fb_feed', 'fb_story', 'fb_reels', 'ig_feed', 'ig_story', 'ig_reels'];

const GIFT = [
  'Shopping for someone who loves to cook?\n\nThis Damascus-pattern chef knife arrives in a black gift box, ready to give.\n\n• Approx. 8.3" blade with a Damascus pattern\n• Stabilized wood or blue resin & wood handle\n• Free US shipping from our US warehouse\n\n$129. Or $149 with a leather honing strop to keep the edge sharp.',
  'The gift that gets used every single day 🔪\n\nA Damascus-pattern chef knife with a stabilized wood handle, packed in a black gift box. Nothing to wrap, nothing to explain.\n\nFree US shipping. $129.',
];
const UPGRADE = [
  'If your knife crushes tomatoes instead of slicing them, it\'s not you. It\'s the knife.\n\nSwap it for a Damascus-pattern chef knife with a stabilized wood handle that feels as good as it looks.\n\n• Approx. 8.3" blade\n• Arrives in a black gift box\n• Free US shipping\n\n$129, or the Complete Set (chef knife, bread knife, honing strop and steel board) for $229.',
  'Still sawing through dinner with a dull knife?\n\nThis is the upgrade: a Damascus-pattern chef knife, a handle you\'ll want to hold, and a gift box it ships in.\n\nFree US shipping. $129.',
];
// the store's page of the knife (path from the store), with the campaign named in the visit
const link = (utm, q) => STORE + '/chef-knife/?' + (q ? q + '&' : '') + 'utm_source=facebook&utm_medium=paid&utm_campaign=' + utm;
const CAMPAIGNS = [
  { name: 'SUMMITLANE · Chef knife · gift video · ' + DAY, utm: 'sl-gift-video', budget: 200, video: 'v1-gift-4x5.mp4', thumb: 'v1-gift-4x5.jpg',
    texts: GIFT, headlines: ['A chef knife worth gifting', 'Arrives in a gift box · Free US shipping', 'Damascus-Pattern Chef Knife · $129'], description: 'Free shipping from our US warehouse' },
  { name: 'SUMMITLANE · Chef knife · upgrade video · ' + DAY, utm: 'sl-upgrade-video', budget: 200, video: 'v2-upgrade-4x5.mp4', thumb: 'v2-upgrade-4x5.jpg',
    texts: UPGRADE, headlines: ['Swap the dull knife for this one', 'Damascus-Pattern Chef Knife · $129', 'Free US shipping · Gift box'], description: 'Free shipping from our US warehouse' },
  { name: 'SUMMITLANE · Chef knife · gift static wood · ' + DAY, utm: 'sl-static-wood', budget: 200, image: 'ad1-gift-wood-4x5.jpg', story: 'ad1-gift-wood-9x16.jpg', q: 'v=wood',
    texts: ['One knife, every day: a Damascus-pattern chef knife with a stabilized wood handle.\n\nIt ships in a black gift box from our US warehouse, free.\n\n$129, or $149 with a leather honing strop.'],
    headlines: ['A chef knife worth gifting', 'Free US shipping · Gift box'], description: 'Damascus-pattern blade · stabilized wood handle' },
  { name: 'SUMMITLANE · Chef knife · gift static blue · ' + DAY, utm: 'sl-static-blue', budget: 200, image: 'ad2-gift-blue-4x5.jpg', story: 'ad2-gift-blue-9x16.jpg', q: 'v=blue',
    texts: ['The knife they\'ll reach for every day.\n\nDamascus-pattern blade, blue resin & wood handle, black gift box. Free US shipping.\n\n$129.'],
    headlines: ['The knife they\'ll reach for every day', 'Free US shipping · Gift box'], description: 'Damascus-pattern blade · blue resin & wood handle' },
  { name: 'SUMMITLANE · Chef knife · gift video 9x16 · ' + DAY, utm: 'sl-gift-story', budget: 200, video: 'v1-gift-9x16.mp4', thumb: 'v1-gift-9x16.jpg', tall: true,
    texts: GIFT, headlines: ['A chef knife worth gifting', 'Damascus-Pattern Chef Knife · $129'], description: 'Free shipping from our US warehouse' },
];

// changes on the store's campaigns, each applied once and written down (log): { id, target: '<campaign name>', status:
// 'PAUSED' | 'ACTIVE' } on the campaign, or { id, target, budget: <lei per day> } on its ad set (budgets live on the sets)
const ACTIONS = [];

const b64 = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error('fișierul ' + url.split('/').pop() + ': ' + r.status); return Buffer.from(await r.arrayBuffer()).toString('base64'); };

async function run() {
  if (!GO) return { skipped: 'off' };
  const st = (await readJSON(KEY, {})) || {};
  st.campaigns = st.campaigns || {}; st.done = st.done || {}; st.log = st.log || [];
  const todo = CAMPAIGNS.filter((c) => !(st.campaigns[c.name] || {}).adId && ((st.campaigns[c.name] || {}).tries || 0) < 3);
  const acts = ACTIONS.filter((a) => !st.done[a.id] && (st.campaigns[a.target] || {}).campaignId);
  if (!todo.length && !acts.length) return { skipped: 'done' };
  // one run at a time (the clock can meet a slow run): a claim of 12 minutes
  if (st.claimed && Date.now() - Date.parse(st.claimed) < 12 * 60e3) return { skipped: 'running' };
  st.claimed = new Date().toISOString(); await writeJSON(KEY, st);
  const save = () => writeJSON(KEY, st);
  try {
    // the store must answer with the knife's page before any money goes to it
    const live = await fetch(link('check')).then((r) => r.ok && r.text()).catch(() => '');
    if (!live || !/Damascus/i.test(live)) { st.waiting = 'magazinul nu răspunde încă la ' + STORE + '/chef-knife/'; st.claimed = ''; await save(); return { skipped: 'store' }; }
    delete st.waiting;
    const { loadConnection } = require('./facebook');
    const ads = require('./meta-ads'), SCOPE = require('./ads-scope');
    const conn = await loadConnection(readJSON);
    if (!conn || !conn.userToken || conn.adAccountId !== 'act_4502494523405059') { st.error = 'contul de reclame conectat nu e centru pls'; st.claimed = ''; await save(); return { skipped: 'account' }; }
    const page = (conn.pages || []).find((p) => String(p.id) === PAGE);
    if (!page || !page.access_token) { st.error = 'pagina magazinului nu e în login-ul Facebook'; st.claimed = ''; await save(); return { skipped: 'page' }; }
    // the store's page and scope, the rest of the connection as it is (its currency rate included)
    const cn = Object.create(conn, { pageId: { value: PAGE }, pageName: { value: 'Summitlane Kitchen' }, pageAccessToken: { value: page.access_token }, scope: { value: SCOPE.store() } });
    for (const a of acts) {
      const sc = st.campaigns[a.target];
      const r = a.budget ? await ads.act(cn, { action: 'budget', id: sc.adsetId, daily: a.budget }) : await ads.act(cn, { action: 'status', id: sc.campaignId, status: a.status });
      st.done[a.id] = new Date().toISOString();
      st.log.push(Object.assign({ id: a.id, at: st.done[a.id], target: a.target }, a.budget ? { budget: a.budget } : { status: a.status }, r.error ? { error: r.error } : { ok: true }));
      await save();
    }
    if (!todo.length) { st.claimed = ''; await save(); return { actions: acts.length }; }
    const c = todo[0];
    const sc = st.campaigns[c.name] = Object.assign({ tries: 0 }, st.campaigns[c.name]);
    sc.tries += 1; sc.at = new Date().toISOString(); await save();
    let media;
    if (c.video) {
      const v = await ads.videoUpload(cn, FILES + c.video, c.name, sc.videoId);
      if (v.videoId) sc.videoId = v.videoId;
      if (v.error || !v.videoId) { sc.error = v.error || 'video'; sc.tries -= v.pending ? 1 : 0; st.claimed = ''; await save(); return { error: sc.error }; }
      if (v.pending) { sc.tries -= 1; st.claimed = ''; await save(); return { pending: c.name }; }
      media = { videoId: v.videoId, thumbUrl: FILES + c.thumb };
    } else {
      media = { base64: await b64(FILES + c.image), name: c.image, story: c.story ? await b64(FILES + c.story) : undefined };
    }
    const s = {
      adsetId: '', campaignName: c.name, adsetName: 'US 25-65 · Advantage+ · ' + c.utm, adName: c.utm + ' · ' + DAY,
      placements: c.tall ? ['fb_story', 'fb_reels', 'ig_story', 'ig_reels'] : ALL_PLACES,
      budget: c.budget, link: link(c.utm, c.q), goal: 'purchase', pixelId: PIXEL, urlTags: 'utm_content={{ad.name}}&sl_ad={{ad.id}}',
      primaryText: c.texts[0], primaryText2: c.texts[1] || '', headline: c.headlines[0], headline2: c.headlines[1] || '', headline3: c.headlines[2] || '',
      description: c.description, cta: 'SHOP_NOW', startNow: true, paused: false, endTime: '', audiences: [], excludeAudiences: [],
      rawTargeting: c.tall ? Object.assign({}, TARGET, TALL) : TARGET,
    };
    const r = await ads.publish(cn, media, s);
    if (r.error) { sc.error = r.error; st.claimed = ''; await save(); return { error: r.error }; }
    Object.assign(sc, { campaignId: String(r.campaignId), adsetId: String(r.adsetId), adId: String(r.adId), started: !!r.started, warning: r.warning || '', error: '' });
    st.claimed = ''; await save();
    return { made: c.name, adId: sc.adId };
  } catch (e) {
    st.claimed = ''; st.error = String(e.message).slice(0, 200); await save();
    return { error: st.error };
  }
}

module.exports = { run, KEY, CAMPAIGNS, ACTIONS };
