// What a Google Ads job in Transit reclame looks like to a client (the owner, 3.12: on the Google cards, „cum arată
// reclama”, not settings): read from the job's own operations (gads.ops, exactly what the Google Ads script makes), so the
// preview is what goes live. Derived data only: the card's fingerprint (ads-transit.js proposalsOf) hashes the job, never
// this, so a new look here never sends a card back to him as „Refăcută”.
//   search: per city, per ad group: its name, a search that shows it (one of its keywords), its responsive ads (titles and
//           descriptions as made), the sitelinks and callouts the job adds, where the ad leads
//   pmax:   per asset group: titles, long titles, descriptions, pictures (landscape, square, portrait), the logo, the name
//   dg:     per ad: titles, descriptions, pictures (a video ad: its videos' thumbnails), the logo, the name
// Google's {COUNTDOWN(...)} reads as a sample („3 zile”). Pictures are file names of brand_asset/ads/ (gads-push.js IMG).

const GP = require('./gads-plan');
const GX = require('./gads-push');

const CD_SAMPLE = '3 zile';
const plain = (s) => String(s || '').replace(/\{COUNTDOWN\([^)]*\)\}/g, CD_SAMPLE);
const texts = (list) => (list || []).map((x) => plain(x && x.text)).filter(Boolean);
const uniq = (a) => [...new Set(a)];
// a responsive ad's titles as Google joins them, three at a time: one pinned first (the offer), one pinned second (or a free
// one), a free one; three such looks in a row, then the rest (the card shows looks 0-2 as titles 0-2, 3-5, 6-8)
function pinned(list) {
  const all = list || [], p1 = all.filter((x) => x && x.pinnedField === 'HEADLINE_1'), p2 = all.filter((x) => x && x.pinnedField === 'HEADLINE_2');
  const free = all.filter((x) => x && !x.pinnedField);
  if (!p1.length && !p2.length) return texts(all);
  let f = 0;
  const nextFree = () => (free.length ? free[f++ % free.length] : null);
  const out = [];
  for (let i = 0; i < 3; i++) out.push(p1.length ? p1[i % p1.length] : nextFree(), p2.length ? p2[i % p2.length] : nextFree(), nextFree());
  return out.map((x) => plain(x && x.text)).concat(texts(free));
}
const CITY_OF = Object.fromEntries(Object.entries(GP.CITIES).map(([k, c]) => [c.slug, k]));
// a picture named by the job that uploaded it ({made:gads-img-…:n}) → its file
function fileOf(ref) {
  const m = /^\{made:(gads-img-[^:]+):(\d+)\}$/.exec(String(ref || ''));
  return m && GX.IMG[m[1]] ? GX.IMG[m[1]][Number(m[2])] || '' : '';
}
// the city of an address of ours (?oras=… or the city's own page), '' for none
function cityOfUrl(u) {
  try {
    const x = new URL(String(u || ''));
    const o = x.searchParams.get('oras'), p = x.pathname.replace(/^\/+|\/+$/g, '');
    return CITY_OF[o] || CITY_OF[p] || '';
  } catch (e) { return ''; }
}
// „www.centrul360.com/epilare-laser/timisoara”, as Google shows a responsive ad's address (its two paths)
const shownUrl = (p1, p2) => ['www.centrul360.com'].concat([p1, p2].filter(Boolean)).join('/');
// a search that shows the group: one of its keywords, the city's own first
function sample(kws, k) {
  const slug = k ? GP.CITIES[k].slug : '';
  const list = uniq(kws.filter(Boolean));
  return list.find((w) => slug && w.includes(slug) && w.split(' ').length >= 3) || list.find((w) => slug && w.includes(slug)) || list[0] || '';
}
const lei = (micros) => Math.round(Number(micros) / 1e6);

function search(ops) {
  const groups = new Map(); // ad group resource → { name, kws, ads, k }
  const camps = new Map(Object.entries(GP.IDS).filter(([, v]) => v && v.campaign).map(([k, v]) => ['customers/{cid}/campaigns/' + v.campaign, k]));
  const extras = {}; // k → { sitelinks, callouts }
  const assets = new Map();
  const budgets = {};
  // a group or a campaign another job of gads-local.js made ({made:…}): its name, city and keywords from that job
  const GL = require('./gads-local');
  const groupOf = (res) => { if (!groups.has(res)) { const m = GL.groupOfRef(res); groups.set(res, m ? { res, name: m.name, kws: m.kws, ads: [], k: m.k, local: true } : { res, name: '', kws: [], ads: [], k: '' }); } return groups.get(res); };
  const made = {}, local = new Set(); // a budget this job makes → lei a day; the campaigns of gads-local.js
  Object.keys(GP.CITIES).forEach((k) => { const r = '{made:' + GL.JOB(k) + ':' + GL.mainAt(k).camp + '}'; camps.set(r, k); local.add(r); });
  for (const o of ops) {
    const bc = o.campaignBudgetOperation && o.campaignBudgetOperation.create;
    if (bc) { made[bc.resourceName] = lei(bc.amountMicros); continue; }
    const cc = o.campaignOperation && o.campaignOperation.create, ck = cc && GL.cityOfName(cc.name);
    if (ck) { camps.set(cc.resourceName, ck); local.add(cc.resourceName); if (made[cc.campaignBudget]) budgets[ck] = made[cc.campaignBudget]; continue; }
    const ag = o.adGroupOperation && o.adGroupOperation.create;
    if (ag) { const g = groupOf(ag.resourceName); g.name = ag.name; g.k = camps.get(ag.campaign) || ''; g.fresh = true; g.local = local.has(ag.campaign); continue; }
    const kc = o.adGroupCriterionOperation && o.adGroupCriterionOperation.create;
    if (kc && kc.keyword && !kc.negative) { groupOf(kc.adGroup).kws.push(kc.keyword.text); continue; }
    const ad = o.adGroupAdOperation && o.adGroupAdOperation.create, rsa = ad && ad.ad && ad.ad.responsiveSearchAd;
    if (rsa) {
      const g = groupOf(ad.adGroup), url = (ad.ad.finalUrls || [])[0] || '';
      g.ads.push({ heads: pinned(rsa.headlines), tri: true, descs: texts(rsa.descriptions), url: shownUrl(rsa.path1, rsa.path2), p1: rsa.path1 || '' });
      g.k = g.k || CITY_OF[rsa.path2] || cityOfUrl(url);
      continue;
    }
    const a = o.assetOperation && o.assetOperation.create;
    if (a && (a.sitelinkAsset || a.calloutAsset)) { assets.set(a.resourceName, a); continue; }
    const ca = o.campaignAssetOperation && o.campaignAssetOperation.create;
    if (ca && assets.has(ca.asset)) {
      const k = camps.get(ca.campaign) || '', x = assets.get(ca.asset), e = extras[k] = extras[k] || { sitelinks: [], callouts: [] };
      if (x.sitelinkAsset) e.sitelinks.push({ t: x.sitelinkAsset.linkText, d1: x.sitelinkAsset.description1 || '', d2: x.sitelinkAsset.description2 || '' });
      if (x.calloutAsset) e.callouts.push(x.calloutAsset.calloutText);
      continue;
    }
    const bu = o.campaignBudgetOperation && o.campaignBudgetOperation.update;
    if (bu && bu.amountMicros) {
      const k = Object.keys(GP.IDS).find((c) => GP.IDS[c] && GP.IDS[c].budget && String(bu.resourceName).endsWith('/' + GP.IDS[c].budget));
      if (k) budgets[k] = lei(bu.amountMicros);
    }
  }
  // a group made before (1.12, or by the launch): its name and keywords from the plan, by its first path
  const known = GP.GROUPS.concat(GX.NEW_GROUPS);
  const cities = [];
  for (const g of groups.values()) {
    if (!g.ads.length) continue;
    const plan = g.local ? null : known.find((x) => x.p1 === g.ads[0].p1 && (!g.name || x.name === g.name)) || null;
    const k = g.k || 'tm';
    // the group's own searches (as planned, for a group made before), else what this job gives it
    const own = plan && !GX.NEW_GROUPS.includes(plan) ? (plan.kw || []).filter((w) => !(plan.kwOff || []).includes(w)).map((w) => GP.fill(w, k)) : [];
    const kws = own.length ? own : g.kws;
    let c = cities.find((x) => x.k === k);
    if (!c) { c = { k, city: GP.CITIES[k].name, groups: [] }; cities.push(c); }
    c.groups.push({ name: g.name || (plan && plan.name) || '', fresh: !!g.fresh, q: sample(kws, k), ads: g.ads.map(({ heads, descs, url, tri }) => ({ heads, descs, url, tri })) });
  }
  // the groups this job makes first (what is new), then the new ads in the groups there are
  cities.forEach((c) => { Object.assign(c, extras[c.k] || { sitelinks: [], callouts: [] }); c.groups.sort((a, b) => b.fresh - a.fresh); });
  cities.sort((a, b) => Object.keys(GP.CITIES).indexOf(a.k) - Object.keys(GP.CITIES).indexOf(b.k));
  const onlyLocal = groups.size > 0 && [...groups.values()].filter((g) => g.ads.length).every((g) => g.local);
  const budget = cities.map((c) => (budgets[c.k] ? c.city + ' ' + budgets[c.k] + ' lei/zi' : '')).filter(Boolean).join(', ') ||
    (onlyLocal ? cities.map((c) => 'din „' + GL.NAME(c.k) + '” (' + GL.BUDGET[c.k] + ' lei/zi)').join(', ') : '') ||
    (GX.SEARCH_BUDGET ? 'din căutările ' + cities.map((c) => c.city + (GX.SEARCH_BUDGET[c.k] ? ' (' + GX.SEARCH_BUDGET[c.k] + ' lei/zi)' : '')).join(', ') : '');
  return { type: 'search', cities, budget };
}

// Performance Max: the asset groups as made (texts by their asset, pictures by the upload job)
function pmax(ops, job) {
  const P = GX.PMAX[job] || {};
  const txt = new Map(), groups = new Map();
  let business = 'Centrul360', logo = '', budget = 0;
  for (const o of ops) {
    const a = o.assetOperation && o.assetOperation.create;
    if (a && a.textAsset) { txt.set(a.resourceName, a.textAsset.text); continue; }
    const b = o.campaignBudgetOperation && o.campaignBudgetOperation.create;
    if (b) { budget = lei(b.amountMicros); continue; }
    const ca = o.campaignAssetOperation && o.campaignAssetOperation.create;
    if (ca && ca.fieldType === 'BUSINESS_NAME') { business = txt.get(ca.asset) || business; continue; }
    if (ca && ca.fieldType === 'LOGO') { logo = fileOf(ca.asset); continue; }
    const g = o.assetGroupOperation && o.assetGroupOperation.create;
    if (g) { groups.set(g.resourceName, { name: g.name, url: (g.finalUrls || [])[0] || '', heads: [], longs: [], descs: [], land: [], square: [], portrait: [] }); continue; }
    const ga = o.assetGroupAssetOperation && o.assetGroupAssetOperation.create, G = ga && groups.get(ga.assetGroup);
    if (!G) continue;
    const put = { HEADLINE: 'heads', LONG_HEADLINE: 'longs', DESCRIPTION: 'descs', MARKETING_IMAGE: 'land', SQUARE_MARKETING_IMAGE: 'square', PORTRAIT_MARKETING_IMAGE: 'portrait' }[ga.fieldType];
    if (!put) continue;
    const v = /IMAGE$/.test(ga.fieldType) ? fileOf(ga.asset) : plain(txt.get(ga.asset));
    if (v) G[put].push(v);
  }
  const k = P.k || 'tm';
  return { type: 'pmax', city: GP.CITIES[k].name, business, logo, budget,
    groups: [...groups.values()].map((g) => Object.assign(g, { url: shownHost(g.url) })) };
}
const shownHost = (u) => { try { const x = new URL(u); return x.hostname + x.pathname.replace(/\/$/, ''); } catch (e) { return 'www.centrul360.com'; } };

// Demand Gen: its ads as made
// (a video ad, gads-dg-video: its YouTube videos shown by their thumbnails, gads-push.js VIDEOS: 16:9 as the landscape
// picture, 1:1 the square, 9:16 the portrait one Shorts shows)
function dg(ops, names) {
  const ads = [], vids = new Map();
  let budget = 0, groupName = '';
  for (const o of ops) {
    const b = o.campaignBudgetOperation && o.campaignBudgetOperation.create;
    if (b) { budget = lei(b.amountMicros); continue; }
    const g = o.adGroupOperation && o.adGroupOperation.create;
    if (g) { groupName = g.name; continue; }
    const va = o.assetOperation && o.assetOperation.create && o.assetOperation.create.youtubeVideoAsset;
    if (va) { const m = /^\{ytv:([\w-]+)\}$/.exec(String(va.youtubeVideoId || '')), v = m && (GX.VIDEOS || []).find((x) => x.key === m[1]); if (v) vids.set(o.assetOperation.create.resourceName, v); continue; }
    const ad = o.adGroupAdOperation && o.adGroupAdOperation.create, m = ad && ad.ad && ad.ad.demandGenMultiAssetAd, vr = ad && ad.ad && ad.ad.demandGenVideoResponsiveAd;
    if (vr) {
      const vs = (vr.videos || []).map((x) => vids.get(x.asset)).filter(Boolean), slot = (s) => vs.filter((v) => v.slot === s).map((v) => v.thumb);
      ads.push({ heads: texts(vr.headlines), longs: texts(vr.longHeadlines), descs: texts(vr.descriptions), business: (vr.businessName && vr.businessName.text) || 'Centrul360',
        logo: (vr.logoImages || []).map((x) => fileOf(x.asset)).filter(Boolean)[0] || '', land: slot('land'), square: slot('square'), portrait: slot('portrait'), video: true,
        url: shownHost((ad.ad.finalUrls || [])[0] || '') });
      continue;
    }
    if (!m) continue;
    const pics = (l) => (l || []).map((x) => fileOf(x.asset)).filter(Boolean);
    ads.push({ heads: texts(m.headlines), descs: texts(m.descriptions), business: m.businessName || 'Centrul360', logo: pics(m.logoImages)[0] || '',
      land: pics(m.marketingImages), square: pics(m.squareMarketingImages), portrait: pics(m.portraitMarketingImages), url: shownHost((ad.ad.finalUrls || [])[0] || '') });
  }
  names = names || (GX.DG && GX.DG.ads) || [];
  ads.forEach((a, i) => { a.name = (names[i] && names[i].name) || ''; });
  return { type: 'dg', city: GP.CITIES[(GX.DG && GX.DG.k) || 'tm'].name, budget, audience: groupName, ads };
}

// the preview of a Google Ads job, or null (a job with nothing a client sees: budgets, pictures, measuring)
function previewOf(j) {
  const ops = j && j.gads && Array.isArray(j.gads.ops) ? j.gads.ops : null;
  if (!ops) return null;
  try {
    if (GX.PMAX[j.id]) return pmax(ops, j.id);
    if (j.id === GX.DG_JOB) return dg(ops);
    if (j.id === GX.DG_VIDEO_JOB) return dg(ops, [GX.DG_VIDEO]);
    const s = search(ops);
    return s.cities.length ? s : null;
  } catch (e) {
    console.error('gads-preview', j.id, e.message);
    return null;
  }
}

module.exports = { previewOf, CD_SAMPLE };
