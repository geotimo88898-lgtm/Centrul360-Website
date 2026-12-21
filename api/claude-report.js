// Centrul360, the admin's numbers for Claude (the owner, 28.11: „tu ai făcut tot, doar fă rost și verifică tot”). Read only,
// totals only: each ad's spend, leads, bookings, clients and money (Reclame → Clasament), the site's orders by sum and state;
// never a name, a phone or a message. Sealed for one reader: encrypted to the public key below, whose private half lives only
// in Claude's working session, never in this public repository. Anyone may ask; only that key opens the answer. A new key
// there means a new public key here.
//   GET /api/claude-report?what=ads&period=today|yesterday|7d|30d|max   (Reclame → Clasament)
//                                                                         (4.12: each website ad's row has kpi, our own numbers
//                                                                         from every visitor, and metaPixel; google: the Google
//                                                                         Ads campaigns per utm_campaign, ours and their spend)
//   GET /api/claude-report?what=pay&days=1..60                          (Site → Comenzi și plăți, without who)
//   GET /api/claude-report?what=once&job=<id>                            (a one-time ads job of api/_lib/ads-once.js: done,
//                                                                         its ids, its last steps; kept 1 minute, not 10)
//   GET /api/claude-report?what=transit                                  (Transit reclame, 2.12: each card that waits for his
//                                                                         yes or that he decided, his note, what of it is on
//                                                                         Meta; read only, kept 1 minute)
//   GET /api/claude-report?what=live                                     (every running ad of ours as Meta sees it now: in
//                                                                         review, approved, refused and why; kept 1 minute)
//   GET /api/claude-report?what=paydiag&days=1..14                       (each site order's way to the payment: her device,
//                                                                         the taps, the myPOS page, myPOS's errors; no who)
//   GET /api/claude-report?what=funnel&period=today|yesterday|7d        (each ad of ours as women saw it: impressions,
//                                                                         clicks, the video watched, the site's steps)
//   GET /api/claude-report?what=form&ad=<formId>                         (a lead form of our page as Meta keeps it: its state,
//                                                                         its questions, how many leads it has had; no lead)
//   GET /api/claude-report?what=cardsales&days=1..60                     (each Card de Sărbători paid and its line in
//                                                                         Încasări, or none; no name, no phone)
//   GET /api/claude-report?what=activity&days=1..7                       (the ad account's changes as Meta logs them: what,
//                                                                         on which campaign, by whom (the app or a person))
//   GET /api/claude-report?what=adset&ad=<adsetId>                       (an ad set of ours as Meta keeps it: its state,
//                                                                         budget, goal and whole audience)
//   GET /api/claude-report?what=store                                    (the online store as the admin sees it, its last
//                                                                         notification, the 1 leu tests and myPOS's whole word
//                                                                         on each; kept 1 minute)
//   GET /api/claude-report?what=gads                                     (Google Ads, 30.11: the connection (no token), the
//                                                                         account, its campaigns over 30 days, the days, the
//                                                                         conversions and their tags, billing; kept 1 minute)
//   GET /api/claude-report?what=landings&days=1..60                     (4.12: the landings from Meta ads the site counted
//                                                                         itself, per ad id: visits, served, ran; the test ids
//                                                                         (starting with 0) apart; kept 1 minute)
//   GET /api/claude-report?what=gaql&q=<base64url GAQL>                  (any read-only Google Ads query on the clinic's
//                                                                         account, up to 500 rows; kept 1 minute)
// → { v: 1, at, k, iv, data } in base64: the answer as AES-256-GCM, its key wrapped with RSA-OAEP (SHA-256). The same question
// is answered from the last answer for 10 minutes (kept), so asking often costs Meta and the store nothing.
const store = require('./_lib/store');

const PUB = 'MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEA3Q3hcmbTd982MnedMdQxfO1hJ+lN6hcxONdxWibWjoPlBS+0UeAp2JBnRmJ35tGTTc0C35TrNrVe83BCbqSzeqltCEz4ZTkrYgD499r1as4vUrzGqhhhcKuAIJZATn9x7Urad55WFvIZNsUJg+1bQNGDRMZR6c2OG/73upIGV2kmyQDgtaZmbD1sVzNT6MGlaLfU2XjkOfbpzL/6Uok1nDXynUPMcW4trp4im3lnOkXdxkXq2zFwF8r5b0x9lU9+jMg5d8GH8sepGz33ZSEi+wcG/2UGbWU+436Tv4rK9idyQEGbNQeE5ceHDTpu8IKbQz8V2UxxfsUrFi+3zJvl5OOkVtkkaiROv4O1hrty38yg07euTJxH3moiPjLTU2nhuK8G2v2JtiI2ovhlhfrXvqKX5WJB+x/ocwyc/Bmj++Mb8DKk9G59nY9HeMM75wM2+vo18TwPOfuxAl0JV9jebHeZ/lc/vGO4u9/fyAOeaNArfc2/m9F35uBEQYKHI1PZAgMBAAE=';
const KEEP = 10 * 60e3;
const subtle = () => (globalThis.crypto && globalThis.crypto.subtle) || require('crypto').webcrypto.subtle;
const b64 = (buf) => Buffer.from(buf).toString('base64');

async function seal(obj) {
  const S = subtle();
  const pub = await S.importKey('spki', Buffer.from(PUB, 'base64'), { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['encrypt']);
  const key = await S.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']);
  const iv = (globalThis.crypto || require('crypto').webcrypto).getRandomValues(new Uint8Array(12));
  const data = await S.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  const k = await S.encrypt({ name: 'RSA-OAEP' }, pub, await S.exportKey('raw', key));
  return { v: 1, at: new Date().toISOString(), k: b64(k), iv: b64(iv), data: b64(data) };
}

async function ads(period, sl) {
  const AM = require('./ads-manager');
  const { conn, problem } = await AM.connection();
  if (problem) return { ok: false, reason: problem };
  // (14.12) slads: the Summitlane store's campaigns only (their names start with SUMMITLANE), the same rows
  if (sl) {
    const rows = await require('./_lib/ads-top').top(Object.create(conn, { scope: { value: require('./_lib/ads-scope').store() } }), period);
    // what the store's campaign maker did (api/_lib/sl-ads-once.js): ids, refusals, waiting for the store
    rows.made = await require('./_lib/store').readJSON('data/sl-ads.json', null).catch(() => null);
    return rows;
  }
  const r = await require('./_lib/ads-top').top(conn, period);
  // the ads' own words and pictures stay (they are the ads); nothing of a person is in these rows
  // (4.12) each website ad's row: kpi (our own numbers from every visitor once the period is counted by the site, from 4.12, else
  // Meta's; kpi.by says whose), metaPixel (Meta's, only who accepted the cookies); and the Google Ads campaigns the same way
  r.google = await googleKpi(period).catch((e) => ({ error: e.message }));
  return r;
}

// The Google Ads campaigns' results on the site from every visitor (4.12, api/_lib/ad-kpi.js): per utm_campaign of a Google
// click, the visits, carts, checkouts, paid orders and lei the site counted itself, with each campaign's spend in the same days
// when the API answers (its finalUrlSuffix names the utm_campaign). Counts and sums only.
async function googleKpi(period) {
  const AK = require('./_lib/ad-kpi');
  const { periodRange, bucharestDay } = require('./_lib/ads-funnel');
  const today = bucharestDay(Date.now());
  const days = periodRange(period) || { since: AK.FIRST, until: today };
  const o = await AK.ours(days);
  const rows = Object.keys(o.google).map((k) => Object.assign({ utm: k }, o.google[k]));
  let spendBy = null, spendError = '';
  try {
    const GA = require('./_lib/google-ads');
    const q = "SELECT campaign.id, campaign.name, campaign.final_url_suffix, metrics.cost_micros, metrics.clicks FROM campaign WHERE segments.date BETWEEN '" + days.since + "' AND '" + days.until + "'";
    const got = await Promise.race([GA.search(q, { max: 300 }), new Promise((ok) => setTimeout(() => ok({ error: 'timeout' }), 15e3))]);
    if (got && got.error) spendError = String(got.message || got.error).slice(0, 160);
    else {
      spendBy = {};
      ((got && got.rows) || []).forEach((x) => {
        const c = x.campaign || {}, m = x.metrics || {};
        let utm = '';
        try { utm = new URLSearchParams(String(c.finalUrlSuffix || '')).get('utm_campaign') || ''; } catch (e) { /* none */ }
        const k = require('./_lib/ad-landings').gKey(utm).slice(2);
        const b = spendBy[k] = spendBy[k] || { spend: 0, clicks: 0, campaigns: [] };
        b.spend = Math.round((b.spend + Number(m.costMicros || 0) / 1e6) * 100) / 100; b.clicks += Number(m.clicks || 0);
        if (!b.campaigns.includes(c.name)) b.campaigns.push(c.name);
      });
    }
  } catch (e) { spendError = String(e.message || e).slice(0, 160); }
  if (spendBy) Object.keys(spendBy).forEach((k) => { if (!rows.find((r) => r.utm === k)) rows.push({ utm: k, visits: 0, carts: 0, checkouts: 0, paid: 0, lei: 0 }); });
  rows.forEach((r) => {
    const sp = spendBy && spendBy[r.utm];
    if (sp) Object.assign(r, { spend: sp.spend, clicks: sp.clicks, campaigns: sp.campaigns });
    const s = Number(r.spend) || 0;
    r.costVisit = r.visits && s ? Math.round(s / r.visits * 100) / 100 : null;
    r.costSale = r.paid && s ? Math.round(s / r.paid * 100) / 100 : null;
    r.roas = s > 0 && r.lei > 0 ? Math.round(r.lei / s * 100) / 100 : null;
  });
  rows.sort((a, b) => (Number(b.spend) || 0) - (Number(a.spend) || 0) || b.visits - a.visits);
  return { by: o.covered ? 'site' : 'site (din ' + AK.FIRST + ')', from: AK.FIRST, days, rows, spendError: spendError || undefined };
}

// the landings from Meta ads the site counted itself (api/_lib/ad-landings.js), per ad id, over the last days (today in)
async function landings(days) {
  const AL = require('./_lib/ad-landings');
  const today = require('./_lib/booking').roNow().date;
  const t = new Date(today + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() - (days - 1));
  return AL.byAd({ since: t.toISOString().slice(0, 10), until: today });
}

async function once(job) {
  const d = (await store.readJSON('data/ads-once.json', {})) || {};
  return { job, done: (d.done || {})[job] || '', site: (d.site || {})[job] || null, log: (d.log || []).filter((e) => e.job === job).slice(-20), running: d.running || null };
}

// Transit reclame (George, 2.12): each card as it stands (waiting, approved, rejected, a change asked, with his note), when,
// and what of it is on Meta. Read only: the 5-minute clock keeps the cards in step with the code (api/_lib/ads-transit.js).
async function transit() {
  const TA = require('./_lib/ads-transit'), doc = await TA.load();
  const d = (await store.readJSON('data/ads-once.json', {})) || {};
  // on Meta as his page says it (ads-transit.js made()): a job given up, or one Google Ads refused, is not
  const madeOf = (r) => (!TA.made(d, { id: r.job }, r) ? '' : r.campaign || r.ad ? ((((d.site || {})[r.job] || {})[r.campaign] || {}).ads || {})[r.ad] || '' : (d.done || {})[r.job] || '');
  const items = Object.values(doc.items || {}).map((r) => ({ id: r.id, job: r.job, campaign: r.campaign || '', ad: r.ad || '', status: r.status, at: r.at || '', decidedAt: r.decidedAt || '', redone: r.redone || '', note: r.note || '', made: madeOf(r) }));
  const jobs = [...new Set(items.map((x) => x.job))].map((id) => ({ id, done: (d.done || {})[id] || '', log: (d.log || []).filter((e) => e.job === id).slice(-8) }));
  return { items, jobs, running: d.running || null };
}

// every ad of ours Meta runs or reviews now (a new one has no spend yet, so the numbers above don't show it): its state,
// Meta's review and issues, its campaign; not its words or pictures
async function live() {
  const AM = require('./ads-manager');
  const { conn, problem } = await AM.connection();
  if (problem) return { ok: false, reason: problem };
  const r = await require('./_lib/ads-edit').activeAds(conn);
  if (!r.ok) return { ok: false, reason: r.error || 'failed' };
  return { ok: true, ads: r.ads.map((a) => ({ id: a.id, name: a.name, status: a.status, review: a.review, issues: a.issues, campaignStatus: a.campaignStatus, campaignId: a.campaignId, campaign: a.campaign, adset: a.adset })) };
}

// 13.12: the account's custom audiences and their size (Meta's lower and upper bound), to size a retargeting budget
// 13.12, George: „pagina de facebook ia-o pe aia cu lolafit… editeaz-o, fă-i ce vrei”: the Facebook pages the admin's Meta
// login can manage (from the saved connection), with what each shows today; read only, never a token in the answer
async function pages() {
  const conn = await require('./_lib/store').readJSON('data/fb-connection.json', {});
  const list = Array.isArray(conn && conn.pages) ? conn.pages : [];
  const G = require('./_lib/facebook').GRAPH_BASE;
  const out = [];
  for (const p of list) {
    const row = { id: p.id, name: p.name };
    if (p.access_token) {
      try {
        const r = await fetch(G + '/' + p.id + '?' + new URLSearchParams({ fields: 'name,category,about,description,website,link,fan_count,followers_count,instagram_business_account{username},picture{url}', access_token: p.access_token }));
        const j = await r.json().catch(() => ({}));
        if (r.ok) Object.assign(row, { category: j.category || '', about: j.about || '', description: (j.description || '').slice(0, 200), website: j.website || '', link: j.link || '', fans: j.fan_count || 0, followers: j.followers_count || 0, ig: (j.instagram_business_account || {}).username || '', picture: ((j.picture || {}).data || {}).url || '' });
        else row.error = ((j.error || {}).message || 'meta').slice(0, 160);
      } catch (e) { row.error = String(e.message).slice(0, 120); }
    }
    out.push(row);
  }
  // what the once-only change of the unused page into Summitlane Home did (api/_lib/page-summitlane-once.js)
  const change = await require('./_lib/store').readJSON('data/page-summitlane-once-2.json', null).catch(() => null);
  // (14.12) the store's own pixel (api/_lib/sl-pixel-once.js): its id, made and shared, or why not
  const pixel = await require('./_lib/store').readJSON('data/sl-pixel-once-2.json', null).catch(() => null);
  return { ok: true, connectedPage: conn.pageName || '', pages: out, change, pixel };
}
async function auds() {
  const AM = require('./ads-manager');
  const { conn, problem } = await AM.connection();
  if (problem) return { ok: false, reason: problem };
  const r = await require('./_lib/meta-ads').audienceList(conn);
  if (r.error) return { ok: false, reason: r.error };
  return { ok: true, audiences: r.audiences };
}

// each site order's way to the payment (George, 28.11: „websiteul 100% funcțional fără erori”, before any ad): where it
// stopped. The steps the page and the server noted (her device in one word, the taps, a page that did not get ready), the
// myPOS page and myPOS's own error, refused, paid. Never her name, phone or messages.
async function paydiag(days, ask) {
  const P = require('./_lib/pay');
  const r = await require('./_lib/pay-orders').list({ days });
  const rows = [];
  for (let i = 0; i < r.rows.length; i += 16) {
    const part = await Promise.all(r.rows.slice(i, i + 16).map((row) => P.readOrder(row.id).then((x) => [row, x.data], () => [row, null])));
    part.forEach(([row, o]) => {
      if (!o) return;
      const le = o.linkError || null;
      rows.push({ id: o.id, at: o.createdAt, kind: o.kind, amount: o.amount, city: o.city || '', state: row.state, status: o.status, failWhy: o.failWhy || '', src: row.src, heard: (o.heard && o.heard.answer) || '', tries: row.tries,
        trace: (o.trace || []).map((t) => ({ at: t.at, step: t.step, code: t.code })),
        contactAt: (o.notice && o.notice.at) || '', request: o.request ? { at: o.request.at, part: o.request.part || 0, recovered: !!o.request.recovered } : null,
        oldRequests: (o.requestsOld || []).length, requestTried: o.requestTried || '',
        linkError: le ? { code: le.code, status: le.status, message: String(le.message || '').slice(0, 200), at: le.at } : null,
        refusedAt: o.refusedAt || '', probableAt: (o.probable && o.probable.at) || '', paidAt: o.paidAt || '', parts: row.parts || null, reopened: (o.reopened || []).length });
    });
  }
  // ask=1: what myPOS says now of each unpaid order's payment page (Pending: never opened, Seen: opened, Failed: a try that
  // did not pass, Expired), read only, at most 40
  if (ask) {
    const todo = rows.filter((x) => !x.paidAt && x.request).slice(0, 40);
    for (let i = 0; i < todo.length; i += 8) {
      await Promise.all(todo.slice(i, i + 8).map(async (x) => { const st = await P.requestState(x.id).catch((e) => ({ error: e.code || 'failed' })); x.mypos = st ? { status: st.status || '', error: st.error || '' } : null; }));
    }
  }
  return { days: r.days, at: r.at, rows };
}

// the online store (myPOS's card form in the page): its state, its last notification, and the 1 leu tests (the owner's own,
// no client): each test order's steps on the page and myPOS's whole answer about it now (28.11: his card test refused)
async function storeDiag() {
  const P = require('./_lib/pay'), IPC = require('./_lib/mypos-ipc');
  const S = { readJSON: store.readJSON, writeJSON: store.writeJSON };
  const c = await IPC.load(S);
  const a = IPC.adminOf(c);
  const test = (await store.readJSON(P.TEST, null)) || {};
  const open = (await store.readJSON('data/pay-open.json', [])) || [];
  const ids = Array.from(new Set([].concat(test.orders || [], open.map((x) => x && x.id).filter(Boolean)))).slice(-40);
  const rows = [];
  for (const id of ids) {
    const o = (await P.readOrder(id).catch(() => ({ data: null }))).data;
    if (!o || o.kind !== 'test') continue;
    const now = IPC.ready(c) && o.provider === 'embedded' ? await IPC.paymentRaw(c, o.id) : null;
    rows.push({ id: o.id, at: o.createdAt, amount: o.amount, provider: o.provider, status: o.status, paidAt: o.paidAt || '', settle: o.settle || '', walletInfo: o.walletInfo || '', trace: o.trace || [], mypos: o.mypos || {}, myposNow: now });
  }
  // the myPOS accounts the admin's balance sees (no balances): which currencies can receive a payment (myPOS refused the
  // store's tests with 83 „No accounts”, 28.11)
  const bal = (await store.readJSON('data/mypos-balance.json', null).catch(() => null)) || {};
  const accounts = (bal.accounts || []).map((x) => ({ number: x.number, name: x.name, currency: x.currency, reserve: !!x.reserve }));
  // the lei account the store's payments now name (AccountSettlement): whether it is known and its shape, never the number
  let settle;
  try { const v = await require('./_lib/mypos').settleAccount(S); settle = { known: !!v, digits11: /^\d{11}$/.test(v || ''), len: String(v || '').length, last4: v ? String(v).slice(-4) : '' }; }
  catch (e) { settle = { error: e.code || 'failed', status: e.status || 0 }; }
  // what myPOS says the store takes: a wallets' session (not a charge, as the keys check makes one), its info without the
  // store's identifier: the card schemes (V Visa, M Mastercard), Apple Pay and Google Pay on (1) or off (0), the currency,
  // the sum, the country (29.11: a Mastercard refused with 83 on the store, a Visa passed)
  let takes = '';
  if (IPC.ready(c)) {
    try {
      const t = await IPC.sessionCreate(c, { orderId: 'check-' + Date.now().toString(36) + '-' + require('crypto').randomBytes(3).toString('hex'), amount: 1, title: 'Verificare' });
      const f = String(JSON.parse(Buffer.from(String(t.token), 'base64').toString('utf8')).info || '').split('-').slice(1);
      takes = { info: f.join('-').slice(0, 80), visa: /V/.test(f[0] || ''), mastercard: /M/.test(f[0] || ''), applePay: f[1] === '1', googlePay: f[2] === '1' };
    } catch (e) { takes = { error: e.code || 'failed', message: String(e.message || '').slice(0, 120) }; }
  }
  return { store: { saved: !!a.saved, live: !!a.live, sandbox: !!a.sandbox, testPassedAt: a.testPassedAt || '', lastNotify: a.lastNotify || null, checkedAt: a.checkedAt || '', error: a.error || '', walletAt: a.walletAt || '', certTill: a.certTill || '' }, takes, accounts, accountsAt: bal.at || '', settle, testAt: test.at || '', rows };
}

// the calendar, read only, for the ads that fill it (George 28.11 ~21:00: „e gol tot calendarul… să umplem tot. tot. tot.”):
// per clinic the next 14 days (the team's hours, booked, free, the target with the no-shows: the KPI's numbers), each day
// with who works (c1, c2…, hours only) and the booked minutes by hour, what is booked ahead and what came in 60 days by
// treatment. Counts and hours only, never a name.
async function calendar() {
  const C = require('./_lib/clinic'), B = require('./_lib/booking'), T = require('./_lib/team-schedule');
  const [appts, sales, clients, emps, cfg, doc] = await Promise.all([store.readJSON('data/appointments.json', []), store.readJSON('data/sales.json', []),
    store.readJSON('data/clients.json', []), store.readJSON('data/employees.json', []), B.settings({ team: true }), T.load()]);
  const N = C.normalize({ leads: [], appts, sales, convos: [], emps });
  const today = B.roNow().date, paid = C.paidDays(sales);
  const tg = C.fillTargets(N.appts, N.sales, C.CITIES, today, clients);
  const real = (a) => a && !a.block && a.status !== 'concediu' && a.status !== 'anulata' && !/^\s*test\b/i.test(a.clientName || '');
  const out = {};
  C.CITIES.forEach((city) => {
    const team = emps.filter((e) => e && e.role === 'cosmetician' && e.active !== false && C.clinicOf(e.location) === city);
    const days = C.fillDays(cfg, city, today, 14, N.appts, tg[city].target).map((x) => {
      const shifts = team.map((e, i) => {
        const d = T.dayOf(doc, e.id, x.date);
        const leave = T.onLeave(N.appts, e.id, x.date);
        return d && d.on && !leave && (!d.location || C.clinicOf(d.location) === city) ? 'c' + (i + 1) + ' ' + d.from + '-' + d.to : null;
      }).filter(Boolean);
      const byHour = {};
      N.appts.filter((a) => real(a) && a.location === city && a.date === x.date && a.time).forEach((a) => {
        const s = C.toMin(a.time); let e = C.toMin(a.endTime); if (s == null) return; if (e == null || e <= s) e = s + 60;
        for (let m = s; m < e; m += 30) { const h = Math.floor(m / 60); byHour[h] = (byHour[h] || 0) + 30; }
      });
      return Object.assign({}, x, { dow: T.isoDow(x.date), shifts, bookedByHour: byHour });
    });
    // the treatment by its kind only: the field holds the desk's own notes, names included, so only the kind leaves here
    const kind = (t) => {
      const x = String(t || '').toLowerCase();
      if (/hifu/.test(x) && /gu[sș]/.test(x)) return 'HIFU gușă';
      if (/hifu/.test(x) && /full|fa[tț]/.test(x)) return 'HIFU față';
      if (/hifu/.test(x)) return 'HIFU alte zone';
      if (/lipo/.test(x)) return 'Liposonix';
      if (/restart/.test(x)) return 'Restart';
      if (/\bems\b/.test(x)) return 'EMS';
      if (/cav|40k/.test(x)) return '40K Slim';
      if (/\brf\b|radiofrec|sculpt/.test(x)) return 'RF / Red Sculpt';
      if (/epi|laser/.test(x)) return 'Epilare';
      if (/consult|lead filter/.test(x)) return 'Consultație';
      if (/masaj|drenaj/.test(x)) return 'Masaj';
      if (/card/.test(x)) return 'Card';
      return 'Altele';
    };
    const ahead = {}, done60 = {}, from60 = C.addDay(today, -60), to14 = C.addDay(today, 14);
    N.appts.filter((a) => real(a) && a.location === city).forEach((a) => {
      const p = kind(a.treatment);
      if (a.date >= today && a.date < to14) ahead[p] = (ahead[p] || 0) + 1;
      else if (a.date >= from60 && a.date < today && C.cameBy(a, paid)) done60[p] = (done60[p] || 0) + 1;
    });
    out[city] = { target: tg[city], team: team.length, days, ahead, done60 };
  });
  return { today, cities: out };
}

// the Pipeline, for the lead work (George 21.12: „Giovanna lasă lead-urile nesunate … 25 la lead nou după 3-4 zile”): per city,
// over the last 45 days, the leads by stage, how long the new ones wait, how fast the first call came and what it led to,
// the tries, the stopped ones, who called. Counts and minutes only, no names or phones of clients
async function pipe() {
  const C = require('./_lib/clinic'), B = require('./_lib/booking');
  const [leads, stagesRaw, emps] = await Promise.all([store.readJSON('data/leads.json', []), store.readJSON('data/pipeline-stages.json', null), store.readJSON('data/employees.json', [])]);
  const stages = Array.isArray(stagesRaw) && stagesRaw.length ? stagesRaw : [{ id: 'lead_nou', name: 'Lead nou', kind: 'open' }, { id: 'contactat', name: 'Contactat', kind: 'open' }, { id: 'programare_stabilita', name: 'Programare stabilită', kind: 'booked' }];
  const kind = (id) => (stages.find((x) => x.id === id) || {}).kind || 'open';
  const nameOf = (id) => (stages.find((x) => x.id === id) || {}).name || id;
  const emp = new Map(emps.map((e) => [e.id, (e.name || '').split(' ')[0]]));
  const now = Date.now(), since = now - 45 * 864e5;
  const real = leads.filter((l) => l && !/^\s*test\b/i.test(l.name || '') && Date.parse(l.createdAt) >= since);
  const out = {};
  ['Timișoara', 'Arad', ''].forEach((city) => {
    const L = real.filter((l) => (city ? C.clinicOf(l.location) === city : !C.CITIES.includes(C.clinicOf(l.location))));
    if (!L.length) return;
    const byStage = {}, waiting = { lt1h: 0, h1to24: 0, d1to3: 0, gt3d: 0 }, speed = { lt5m: 0, m5to60: 0, h1to24: 0, gt24h: 0, never: 0 };
    const booked = { lt5m: [0, 0], m5to60: [0, 0], h1to24: [0, 0], gt24h: [0, 0], never: [0, 0] };
    const tries = {}, callers = {}, bySource = {}, weeks = {};
    let stopped = 0;
    L.forEach((l) => {
      byStage[nameOf(l.stage)] = (byStage[nameOf(l.stage)] || 0) + 1;
      bySource[l.source || '?'] = (bySource[l.source || '?'] || 0) + 1;
      // the first time a person touched her (a call logged, a column moved, a note, a booking), not the automatic messages
      const AUTO = ['', 'Automatizare', 'Facebook Lead Ads', 'Pipeline', 'WhatsApp automat', 'Site'];
      const human = (l.activities || []).filter((a) => a && a.type !== 'created' && !AUTO.includes(String(a.author || ''))).sort((a, b) => String(a.at).localeCompare(String(b.at)));
      const acts = human.filter((a) => a.type === 'contact');
      const t0 = Date.parse(l.createdAt), first = human[0] ? Date.parse(human[0].at) : null;
      const isBooked = !!l.appointmentId || kind(l.stage) === 'booked' || kind(l.stage) === 'won';
      const b = first == null ? 'never' : first - t0 < 5 * 60e3 ? 'lt5m' : first - t0 < 3600e3 ? 'm5to60' : first - t0 < 864e5 ? 'h1to24' : 'gt24h';
      speed[b]++; booked[b][0]++; if (isBooked) booked[b][1]++;
      if (!human.length && kind(l.stage) === 'open' && !l.appointmentId && !l.noAnswerAt) {
        const age = now - t0; waiting[age < 3600e3 ? 'lt1h' : age < 864e5 ? 'h1to24' : age < 3 * 864e5 ? 'd1to3' : 'gt3d']++;
      }
      tries[acts.length] = (tries[acts.length] || 0) + 1;
      if (l.noAnswerAt) stopped++;
      acts.forEach((a) => { const n = String(a.author || '?').split(' ')[0]; callers[n] = (callers[n] || 0) + 1; });
      const wk = B.roNow(t0).date; const mon = new Date(Date.parse(wk + 'T12:00:00Z')); mon.setUTCDate(mon.getUTCDate() - ((mon.getUTCDay() + 6) % 7)); const wkey = mon.toISOString().slice(0, 10);
      const w = (weeks[wkey] = weeks[wkey] || { leads: 0, called: 0, calledFast: 0, booked: 0 }); w.leads++; if (first != null) w.called++; if (first != null && first - t0 < 3600e3) w.calledFast++; if (isBooked) w.booked++;
    });
    out[city || 'altele'] = { leads: L.length, byStage, bySource, waitingNoCall: waiting, firstCall: speed, bookedBySpeed: booked, tries, stopped, callers, weeks };
  });
  return { days: 45, stages: stages.map((x) => ({ id: x.id, name: x.name, kind: x.kind })), cities: out };
}

// the clinic's hours, hour by hour (George 21.12: „ar trebui să mai angajăm pe cineva seara la Timișoara?”): for each city,
// over the last 60 days and the next 14, the minutes the cosmeticians were on shift and the minutes booked in each hour,
// by weekday, plus the bookings that started outside every shift. Read only; counts only, no names
async function hours() {
  const C = require('./_lib/clinic'), B = require('./_lib/booking'), T = require('./_lib/team-schedule');
  const [appts, sales, emps, doc] = await Promise.all([store.readJSON('data/appointments.json', []), store.readJSON('data/sales.json', []),
    store.readJSON('data/employees.json', []), T.load()]);
  const N = C.normalize({ leads: [], appts, sales, convos: [], emps });
  const today = B.roNow().date, paid = C.paidDays(sales);
  const real = (a) => a && !a.block && a.status !== 'concediu' && a.status !== 'anulata' && !/^\s*test\b/i.test(a.clientName || '');
  const out = {};
  C.CITIES.forEach((city) => {
    const team = emps.filter((e) => e && e.role === 'cosmetician' && C.clinicOf(e.location) === city);
    const span = (from, to) => {
      const byH = {}, byDow = {}, outside = { n: 0, byH: {} };
      let days = 0;
      for (let d = from; d < to; d = C.addDay(d, 1)) {
        days++;
        const dow = T.isoDow(d);
        const shifts = team.map((e) => { const x = T.dayOf(doc, e.id, d); return x && x.on && !T.onLeave(N.appts, e.id, d) && (!x.location || C.clinicOf(x.location) === city) ? [C.toMin(x.from), C.toMin(x.to)] : null; })
          .filter((x) => x && x[0] != null && x[1] != null && x[1] > x[0]);
        const add = (h, k, v) => { byH[h] = byH[h] || { cap: 0, booked: 0, came: 0 }; byH[h][k] += v; const w = (byDow[dow] = byDow[dow] || {}); w[h] = w[h] || { cap: 0, booked: 0 }; if (k !== 'came') w[h][k] += v; };
        shifts.forEach(([s, e]) => { for (let m = s; m < e; m += 30) add(Math.floor(m / 60), 'cap', Math.min(30, e - m)); });
        N.appts.filter((a) => real(a) && a.location === city && a.date === d && a.time).forEach((a) => {
          const s = C.toMin(a.time); let e = C.toMin(a.endTime); if (s == null) return; if (e == null || e <= s) e = s + 60;
          const came = d < today && C.cameBy(a, paid);
          for (let m = s; m < e; m += 30) { add(Math.floor(m / 60), 'booked', 30); if (came) add(Math.floor(m / 60), 'came', 30); }
          if (!shifts.some(([x, y]) => s >= x && s < y)) { outside.n++; const h = Math.floor(s / 60); outside.byH[h] = (outside.byH[h] || 0) + 1; }
        });
      }
      return { from, to, days, byHour: byH, byDow, outside };
    };
    out[city] = { cosmeticians: team.filter((e) => e.active !== false).length, past60: span(C.addDay(today, -60), today), next14: span(today, C.addDay(today, 14)) };
  });
  return { today, cities: out };
}

// one ad of ours as Meta keeps it (George 28.11: „avem videouri foarte bune deja făcute, alea cu iPad… să le schimbăm vocea
// și elementele de pe ecran”): its text, title and picture, and for a video Meta's own link to the file (short lived), so the
// winning videos can be cut again. Read only; only ads of our campaigns (C360, or the centru pls ones not of another business).
async function creative(adId) {
  const AM = require('./ads-manager'), A = require('./_lib/meta-ads');
  const { conn, problem } = await AM.connection();
  if (problem) return { ok: false, reason: problem };
  const tok = conn.userToken;
  const r = await A.call('GET', '/' + adId, tok, { fields: 'name,effective_status,configured_status,ad_review_feedback,issues_info,adset{daily_budget,effective_status,targeting},campaign{name,effective_status},insights.date_preset(today){spend,impressions,clicks,actions},creative{id,video_id,image_url,thumbnail_url,body,title,object_story_spec,asset_feed_spec,degrees_of_freedom_spec,contextual_multi_ads,url_tags}' });
  if (!r.ok) return { ok: false, error: (r.j && r.j.error && r.j.error.message) || 'meta' };
  const camp = String((r.j.campaign && r.j.campaign.name) || '');
  if (/^(ARANCA|BRAZI)/i.test(camp)) return { ok: false, error: 'not ours' };
  const cr = r.j.creative || {}, oss = cr.object_story_spec || {}, vd = oss.video_data || {}, afs = cr.asset_feed_spec || {};
  const vids = [].concat(cr.video_id || vd.video_id || [], (afs.videos || []).map((v) => v.video_id)).filter((x, i, l) => x && l.indexOf(x) === i).slice(0, 4);
  const videos = [];
  for (const v of vids) {
    let x = await A.call('GET', '/' + v, tok, { fields: 'source,length,picture,title,format' });
    // the file's link is given to the page that owns the video: asked again with the page's token (kept here, never sent)
    if ((!x.ok || !x.j.source) && conn.pageAccessToken) { const y = await A.call('GET', '/' + v, conn.pageAccessToken, { fields: 'source,length,picture' }); if (y.ok && y.j.source) x = y; }
    videos.push(x.ok ? { id: v, source: x.j.source || '', length: x.j.length || 0, picture: x.j.picture || '' } : { id: v, error: (x.j && x.j.error && x.j.error.message) || 'meta' });
  }
  // a carousel's cards (6.12, the laser): each card's title, description, picture and where it leads, to check them as Meta has them
  const ld = oss.link_data || {};
  const cards = (ld.child_attachments || []).map((c) => ({ name: c.name || '', description: c.description || '', hash: c.image_hash || '', link: c.link || '', cta: (c.call_to_action || {}).type || '', form: ((c.call_to_action || {}).value || {}).lead_gen_form_id || '' }));
  // (13.12) what Meta keeps of the extras we switched off, and the titles it rotates
  const vcta = vd.call_to_action || {};
  // (17.12) Meta's ad relevance diagnostics since the start (quality, engagement and conversion rankings), with the basics
  const rk = await A.call('GET', '/' + adId + '/insights', tok, { date_preset: 'maximum', fields: 'quality_ranking,engagement_rate_ranking,conversion_rate_ranking,impressions,reach,spend,cpm,ctr,inline_link_clicks,inline_link_click_ctr,cost_per_inline_link_click,actions,purchase_roas' });
  const rank = rk.ok ? ((rk.j.data || [])[0] || {}) : { error: (rk.j && rk.j.error && rk.j.error.message) || 'meta' };
  return { ok: true, rank, dof: cr.degrees_of_freedom_spec || null, multiAds: cr.contextual_multi_ads || null, titles: ((cr.asset_feed_spec || {}).titles || []).map((x) => x.text),
    go: { cta: vcta.type || (afs.call_to_action_types || [])[0] || '', link: (vcta.value || {}).link || ((afs.link_urls || [])[0] || {}).website_url || '', tags: cr.url_tags || '', descriptions: (afs.descriptions || []).map((x) => x.text).concat(vd.link_description ? [vd.link_description] : []), ig: oss.instagram_user_id || '' }, name: r.j.name, campaign: camp, title: cr.title || vd.title || '', body: cr.body || vd.message || ld.message || '', image: cr.image_url || '', thumb: cr.thumbnail_url || vd.image_url || '', videos, cards,
    cta: ((ld.call_to_action || {}).type) || '', form: (((ld.call_to_action || {}).value) || {}).lead_gen_form_id || '',
    // where the ad stands (6.12): Meta's status and review, the ad set's budget and audience, today's numbers
    status: r.j.effective_status || '', review: r.j.ad_review_feedback || null, issues: r.j.issues_info || null, campaignStatus: (r.j.campaign || {}).effective_status || '',
    adset: r.j.adset ? { status: r.j.adset.effective_status || '', daily: r.j.adset.daily_budget || '', geo: (r.j.adset.targeting || {}).geo_locations || null } : null,
    today: ((r.j.insights || {}).data || [])[0] || null };
}

// each ad of ours as women saw it and what they did after (30.11: the video ads are judged in their first hours, before
// the leads and the orders come): impressions, reach, frequency, the price of a thousand views, link clicks and their
// share, the video watched (3 seconds, a quarter to the whole, the average seconds) and Meta's actions (the form's leads,
// the site's pixel: page viewed, added to cart, checkout started, paid). Numbers only, no person.
async function funnel(period) {
  const AM = require('./ads-manager'), A = require('./_lib/meta-ads');
  const { conn, problem } = await AM.connection();
  if (problem) return { ok: false, reason: problem };
  const today = require('./_lib/booking').roNow().date;
  const day = (n) => { const t = new Date(today + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const range = period === 'yesterday' ? { since: day(-1), until: day(-1) } : period === '7d' ? { since: day(-6), until: today } : { since: today, until: today };
  const r = await A.call('GET', '/' + conn.adAccountId + '/insights', conn.userToken, { level: 'ad', limit: '200', time_range: JSON.stringify(range),
    fields: 'ad_id,ad_name,campaign_id,campaign_name,spend,impressions,reach,frequency,cpm,inline_link_clicks,inline_link_click_ctr,actions,video_thruplay_watched_actions,video_p25_watched_actions,video_p50_watched_actions,video_p75_watched_actions,video_p100_watched_actions,video_avg_time_watched_actions' });
  if (!r.ok) return { ok: false, error: (r.j && r.j.error && r.j.error.message) || 'meta' };
  const first = (l) => Number(((l || [])[0] || {}).value) || 0;
  const keep = /video_view|link_click|landing_page_view|lead|view_content|add_to_cart|initiate_checkout|add_payment_info|purchase|post_engagement/;
  const rows = (r.j.data || []).filter((x) => A.ours(conn, x.campaign_name)).map((x) => {
    const actions = {};
    (x.actions || []).forEach((a) => { if (keep.test(a.action_type)) actions[a.action_type] = Number(a.value) || 0; });
    return { adId: String(x.ad_id || ''), ad: x.ad_name || '', campaignId: String(x.campaign_id || ''), campaign: x.campaign_name || '',
      spend: A.inLei(conn, x.spend), impressions: Number(x.impressions) || 0, reach: Number(x.reach) || 0, frequency: Number(x.frequency) || 0,
      cpm: A.inLei(conn, x.cpm), linkClicks: Number(x.inline_link_clicks) || 0, linkCtr: Number(x.inline_link_click_ctr) || 0,
      video: { p25: first(x.video_p25_watched_actions), p50: first(x.video_p50_watched_actions), p75: first(x.video_p75_watched_actions), p100: first(x.video_p100_watched_actions), thruplay: first(x.video_thruplay_watched_actions), avgSec: first(x.video_avg_time_watched_actions) },
      actions };
  });
  return { ok: true, period, range, rows };
}

// a lead form of the page as Meta keeps it (30.11: a form opened by 27 women and no lead sent; is the form whole?): its
// state, the questions (labels only), the privacy link, how many leads it has had in all; never a lead or an answer
async function form(formId) {
  const AM = require('./ads-manager'), A = require('./_lib/meta-ads');
  const { conn, problem } = await AM.connection();
  if (problem) return { ok: false, reason: problem };
  const tok = conn.pageAccessToken || conn.userToken;
  const r = await A.call('GET', '/' + formId, tok, { fields: 'id,name,status,created_time,leads_count,expired_leads_count,is_optimized_for_quality,block_display_for_non_targeted_viewer,privacy_policy_url,follow_up_action_url,questions{key,type,label,options},page{id,name},context_card,thank_you_page,question_page_custom_headline' });
  if (!r.ok) return { ok: false, error: (r.j && r.j.error && r.j.error.message) || 'meta' };
  const j = r.j || {};
  return { ok: true, id: j.id, name: j.name || '', status: j.status || '', locale: j.locale || '', created: j.created_time || '', leads: Number(j.leads_count) || 0, expired: Number(j.expired_leads_count) || 0,
    quality: !!j.is_optimized_for_quality, onlyTargeted: !!j.block_display_for_non_targeted_viewer, privacy: j.privacy_policy_url || '', followUp: j.follow_up_action_url || '',
    page: (j.page && j.page.name) || '', questions: ((j.questions && j.questions.data) || j.questions || []).map((q) => ({ type: q.type, label: q.label || '', key: q.key || '', options: (q.options || []).map((o) => o.value) })),
    intro: j.context_card ? { title: j.context_card.title || '', content: j.context_card.content || [] } : null, headline: j.question_page_custom_headline || '',
    ending: j.thank_you_page ? { title: j.thank_you_page.title || '', body: j.thank_you_page.body || '', button: j.thank_you_page.button_text || '', type: j.thank_you_page.button_type || '', url: j.thank_you_page.website_url || '' } : null };
}

// the Card de Sărbători paid in the last days and its payment in Încasări (30.11, the desk: „a plătit cardul în 24 noiembrie,
// prin link… nu găsesc la încasări”): each paid card order (when, how much, the city, online or at the clinic, how many
// cards) and the line in Încasări tied to it (its day, sum, method, place), or none. Never a name or a phone.
// who: a one way print of the name (its words without diacritics, sorted, SHA-256, 16 characters), so a name the desk
// asks about can be matched where it is asked, never sent or shown here
const whoOf = (name) => { const w = String(name || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean).sort().join(' '); return w ? require('crypto').createHash('sha256').update(w).digest('hex').slice(0, 16) : ''; };
async function cardsales(days) {
  const C = require('./_lib/card-sarbatori');
  const [orders, sales, po] = await Promise.all([store.readJSON(C.KEY || 'data/card-sarbatori.json', []), store.readJSON('data/sales.json', []), require('./_lib/pay-orders').list({ days }).catch(() => ({ rows: [] }))]);
  const since = Date.now() - days * 864e5;
  const all = (Array.isArray(orders) ? orders : []).filter((r) => r && (Date.parse(r.paidAt || r.created || r.createdAt || '') || 0) >= since).map((r) => {
    const x = C.saleOf(sales, r.id);
    return { id: r.id, status: r.status || '', createdAt: r.created || r.createdAt || '', paidAt: r.paidAt || '', pay: r.pay || '', cancelledBy: r.cancelledBy || '', amount: Number(r.paidAmount) || Number(r.amount) || 0, tier: Number(r.tier) || 0, city: r.city || '', via: r.paidVia || '', method: r.payMethod || '', cards: (r.cards || []).length, who: whoOf(r.name),
      sale: x ? { date: x.date || '', amount: Number(x.amount) || 0, method: x.method || '', location: x.location || '', label: x.label || '', status: x.status || '', online: !!x.online } : null };
  }).sort((a, b) => ((a.paidAt || a.createdAt) < (b.paidAt || b.createdAt) ? 1 : -1));
  const rows = all.filter((r) => r.status === 'platit');
  // every payment of the site's list too (a link of payment, a cart), with its print: a card paid some other way shows here
  const payments = (po.rows || []).map((x) => ({ id: x.id, at: x.at, kind: x.kind, title: String(x.title || '').slice(0, 60), amount: x.amount, city: x.city || '', state: x.state, paidAt: x.paidAt || '', src: x.src || '', who: whoOf(x.name) }));
  // the payments myPOS showed that no order took by itself („De verificat”, api/_lib/card-sarbatori.js CHECK): the sum, when,
  // its state, the orders it could be (their prints); and what the last read of myPOS's transactions saw
  const checks = ((await store.readJSON('data/card-sarbatori-check.json', []).catch(() => [])) || []).filter((c) => c && (Date.parse(c.at || '') || 0) >= since)
    .map((c) => ({ id: c.id, amount: c.amount, at: c.at, src: c.src || '', state: c.state || '', found: c.found || '', doneAt: c.doneAt || '', order: c.order || '',
      cands: (c.cands || []).map((oid) => { const o = (orders || []).find((x) => x && x.id === oid); return { id: oid, status: (o && o.status) || '', who: o ? whoOf(o.name) : '' }; }) }));
  const probe = await store.readJSON('data/card-sarbatori-probe.json', null).catch(() => null);
  return { days, rows, withoutSale: rows.filter((r) => !r.sale).length, orders: all, payments, checks, probe: probe ? { at: probe.at, days: probe.days, read: probe.read, online: probe.online, groups: probe.groups } : null };
}

// the ad account's last changes as Meta logs them (30.11: a campaign of ours found paused that no job paused): the kind
// of change, when, on what (ours only), and who made it (the app's token or a person of the business)
// the leads' alerts (3.12, „nu mi-a venit notificarea”): who hears of a new lead in each clinic (role, the owner or not, an
// id's first 8 characters, never a name), how many devices each has, the newest sends (per person: devices tried, taken;
// the push services' answers when not taken) and the Facebook leads still being worked on. No message text, no endpoint.
async function pushDiag() {
  const P = require('./_lib/push'), L = require('./portal-leads'), N = require('./_lib/notify');
  const [subs, log, emps, pend, dead] = await Promise.all([store.readJSON(P.SUBS_KEY, []), store.readJSON(P.LOG_KEY, []), store.readJSON('data/employees.json', []),
    store.readJSON(require('./_lib/fb-leads').PENDING_KEY, {}), store.readJSON(P.DEAD_KEY, [])]);
  const shown = (await store.readJSON(P.SEEN_KEY, {}).catch(() => ({}))) || {}; // the last notification each device really showed
  const owners = new Set(['admin'].concat(await N.ownerIds(store)));
  const short = (id) => String(id).slice(0, 8);
  const who = (id) => { const e = (emps || []).find((x) => x.id === id); return { id: short(id), role: id === 'admin' ? 'admin (login comun)' : (e && e.role) || '?', owner: owners.has(id),
    devices: (subs || []).filter((x) => x.employeeId === id).map((x) => ({ device: x.device || '', since: x.at || '', install: !!x.install, lastShown: (shown[P.receipt(x.endpoint)] || {}).at || '' })) }; };
  const per = {};
  for (const city of ['Timișoara', 'Arad']) per[city] = (await L.alertIds({ location: city, interest: '' })).map(who);
  const allSubs = {};
  (subs || []).forEach((x) => { allSubs[short(x.employeeId)] = (allSubs[short(x.employeeId)] || 0) + 1; });
  const shortMap = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [short(k), v]));
  return { recipients: per, subscriptionsByAccount: allSubs, droppedDevices: (dead || []).length,
    sends: (log || []).slice(0, 40).map((x) => ({ at: x.at, tag: String(x.tag || '').replace(/^(lead-[0-9a-f]{8})[0-9a-f-]*/, '$1'), to: shortMap(x.to), errors: (x.errors || []).map((e) => ({ id: short(e.id), host: e.host, device: e.device, code: e.code, why: e.why })) })),
    pendingLeads: Object.values(pend || {}).map((x) => ({ at: x.at, formId: x.formId, tries: x.tries })) };
}

// the leads' audit (3.12: alerts, forms, messages; api/_lib/lead-audit.js): the forms our running ads send into and what
// a lead of each gets, the owner's devices and WhatsApp channel, the day's leads (ids only) and what is wrong
async function leadsDiag() {
  const AM = require('./ads-manager');
  const { conn, problem } = await AM.connection();
  return require('./_lib/lead-audit').audit({ conn: problem ? null : conn });
}

// the site's online bookings of the last days (5.12, George: „primesc mesaje clientele?”): each booking (no name, no phone),
// its hour, how it is paid, and every WhatsApp message tied to it (template, Meta's status, error), plus the confirm step
// the new-lead messages that went twice (5.12): for each lead of the last `days` days, the outgoing templates in her chat
// after the lead came in, counted per template; ids and counts only, never a phone or a name
async function wadup(days) {
  const since = Date.now() - days * 864e5;
  const [leads, convos] = await Promise.all([store.readJSON('data/leads.json', []), store.readJSON('data/whatsapp-conversations.json', [])]);
  const norm = (p) => String(p || '').replace(/\D/g, '').slice(-9);
  const byPhone = new Map((convos || []).map((c) => [norm(c.phone), c]));
  const rows = [];
  for (const l of leads || []) {
    const t0 = Date.parse(l.createdAt || '') || 0, forms = (l.forms || []).map((f) => Date.parse(f.sentAt || f.at || '') || 0), t = Math.max(t0, ...forms);
    if (t < since || l.source !== 'facebook') continue;
    const c = byPhone.get(norm(l.phone));
    const out = ((c && c.messages) || []).filter((m) => m.direction === 'out' && (Date.parse(m.timestamp || '') || 0) >= t - 60e3);
    const per = {};
    for (const m of out) { const k = (m.templateId || (m.type === 'template' ? 'tpl?' : 'text')) + (m.sentByName ? ' · ' + m.sentByName : ''); (per[k] = per[k] || []).push(String(m.timestamp || '').slice(11, 16)); }
    rows.push({ id: String(l.id).slice(0, 8), at: new Date(t).toISOString(), per });
  }
  return { rows };
}
async function books(days) { const srcOf = 1; void srcOf;
  const store2 = require('./_lib/store');
  const since = Date.now() - days * 864e5;
  const [appts, convos, sc, tdoc] = await Promise.all([store2.readJSON('data/appointments.json', []), store2.readJSON('data/whatsapp-conversations.json', []),
    store2.readJSON('data/site-confirm.json', {}), require('./_lib/wa-templates').load().catch(() => ({ templates: [] }))]);
  const label = (id) => ((tdoc.templates || []).find((t) => t.id === id) || {}).label || id || '';
  const out = {};
  for (const c of convos || []) for (const m of c.messages || []) if (m.appt && m.direction === 'out') (out[m.appt] = out[m.appt] || []).push({ at: m.timestamp || '', template: label(m.templateId), status: m.status || '', error: m.error ? String(m.error).slice(0, 160) : undefined });
  const scs = (sc && (sc.appts || sc.items || sc)) || {};
  const runsDoc = await store2.readJSON('data/workflow-runs.json', { runs: [] }).catch(() => ({ runs: [] }));
  const wfDoc = await store2.readJSON('data/workflows.json', {}).catch(() => ({}));
  const wfName = (id) => (((wfDoc && wfDoc.workflows) || []).find((w) => w.id === id) || {}).name || id;
  const runsOf = (id) => ((runsDoc && runsDoc.runs) || []).filter((r) => JSON.stringify(r).includes(id)).map((r) => ({ wf: wfName(r.wf), status: r.status, step: r.step != null ? r.step : r.pos, error: r.error || r.why || r.reason || undefined, at: r.updatedAt || r.createdAt, log: Array.isArray(r.log) ? r.log.slice(-4).map((x) => String(typeof x === 'string' ? x : JSON.stringify(x)).replace(/\+?\d[\d\s.-]{6,}\d/g, '…').slice(0, 200)) : undefined }));
  const rows = (appts || []).filter((a) => a && a.online && Date.parse(a.createdAt || 0) >= since).map((a) => ({
    id: String(a.id).slice(0, 8), createdAt: a.createdAt, date: a.date, time: a.time, city: a.location || a.city || '', status: a.status || '',
    src: a.src ? (typeof a.src === 'string' ? a.src : (a.src.label || a.src.source || a.src.utm_source || JSON.stringify(a.src).slice(0, 160))) : '', pay: a.paidOnSite ? 'plătit online' : a.deposit ? 'avans' : a.pay || '', service: String(a.service || a.serviceName || (a.createdBy === 'site' ? a.treatment : '') || '').slice(0, 120), endTime: a.endTime || '', createdBy: a.createdBy || '', note: String(a.note || '').replace(/\+?\d[\d\s.-]{6,}\d/g, '…').slice(0, 160),
    messages: out[a.id] || [], confirm: scs[a.id] || null, runs: runsOf(a.id) }));
  const catchup = await store2.readJSON('data/site-confirm-catchup-once-v2.json', null).catch(() => null);
  return { ok: true, days, rows, catchup };
}

// 9.12: every WhatsApp message sent out in the last days (no names or phones): which template, which appointment, which run
async function wasent(days) {
  const store2 = require('./_lib/store');
  const since = Date.now() - days * 864e5;
  const [convos, tdoc, appts, runsDoc, wfDoc] = await Promise.all([store2.readJSON('data/whatsapp-conversations.json', []), require('./_lib/wa-templates').load().catch(() => ({ templates: [] })),
    store2.readJSON('data/appointments.json', []), store2.readJSON('data/workflow-runs.json', { runs: [] }).catch(() => ({ runs: [] })), store2.readJSON('data/workflows.json', {}).catch(() => ({}))]);
  const label = (id) => ((tdoc.templates || []).find((t) => t.id === id) || {}).label || id || '';
  const wfName = (id) => (((wfDoc && wfDoc.workflows) || []).find((w) => w.id === id) || {}).name || id;
  const apOf = (id) => (appts || []).find((a) => a && a.id === id);
  const rows = [];
  for (const c of convos || []) for (const m of c.messages || []) {
    const at = Date.parse(m.timestamp || 0);
    if (m.direction !== 'out' || !(at >= since)) continue;
    const ap = m.appt ? apOf(m.appt) : null;
    rows.push({ at: m.timestamp, convo: require('crypto').createHash('sha1').update(String(c.id || c.phone || c.waId || c.wa_id || c.contactId || JSON.stringify(Object.keys(c)))).digest('hex').slice(0, 8), ckeys: Object.keys(c).join(','), line: String(c.line || c.from || c.phoneNumberId || '').slice(-4), template: label(m.templateId), text: m.templateId ? undefined : String(m.text || m.body || '').replace(/\+?\d[\d\s.-]{6,}\d/g, '…').slice(0, 80),
      by: m.by || m.sentBy || m.source || m.via || '', wf: m.wf ? wfName(m.wf) : m.workflow ? wfName(m.workflow) : '', run: m.run ? String(m.run).slice(0, 8) : undefined, status: m.status || '', error: m.error ? String(m.error).slice(0, 120) : undefined,
      appt: m.appt ? String(m.appt).slice(0, 8) : undefined, apptDate: ap ? ap.date + ' ' + ap.time : undefined, apptStatus: ap ? ap.status : undefined, apptCity: ap ? ap.location || ap.city : undefined });
  }
  rows.sort((a, b) => String(a.at).localeCompare(String(b.at)));
  const runs = ((runsDoc && runsDoc.runs) || []).filter((r) => Date.parse(r.updatedAt || r.createdAt || 0) >= since).map((r) => ({ id: String(r.id || '').slice(0, 8), wf: wfName(r.wf), status: r.status, at: r.updatedAt || r.createdAt, created: r.createdAt,
    log: Array.isArray(r.log) ? r.log.slice(-6).map((x) => String(typeof x === 'string' ? x : JSON.stringify(x)).replace(/\+?\d[\d\s.-]{6,}\d/g, '…').slice(0, 200)) : undefined }));
  const sample = (convos || []).flatMap((c) => (c.messages || []).filter((m) => m.direction === 'out').slice(-1)).slice(-1).map((m) => Object.keys(m));
  return { ok: true, days, rows, runs, keys: sample[0] || [] };
}

async function activity(days) {
  const AM = require('./ads-manager'), A = require('./_lib/meta-ads');
  const { conn, problem } = await AM.connection();
  if (problem) return { ok: false, reason: problem };
  const since = Math.floor((Date.now() - days * 864e5) / 1000);
  const r = await A.call('GET', '/' + conn.adAccountId + '/activities', conn.userToken, { fields: 'event_type,event_time,actor_id,actor_name,application_name,object_id,object_name,object_type,extra_data', since: String(since), limit: '200' });
  if (!r.ok) return { ok: false, error: (r.j && r.j.error && r.j.error.message) || 'meta' };
  const rows = (r.j.data || []).filter((x) => !x.object_name || A.ours(conn, x.object_name) || /^C360/.test(String(x.object_name)))
    .map((x) => ({ at: x.event_time, type: x.event_type, objectId: x.object_id, object: x.object_name || '', objectType: x.object_type || '', by: x.actor_name || '', app: x.application_name || '', extra: String(x.extra_data || '').slice(0, 300) }));
  return { ok: true, days, rows };
}

// an ad set of ours as Meta keeps it (30.11: is the retargeting really only the warm women, or did Meta widen it?): its
// state, budget, goal and its whole audience (targeting, with Meta's widening switches)
async function adset(id) {
  const AM = require('./ads-manager'), A = require('./_lib/meta-ads');
  const { conn, problem } = await AM.connection();
  if (problem) return { ok: false, reason: problem };
  // (13.12, George: „Facebook te poate prinde… dintr-o setare pe care nu ai văzut-o”): every setting that spends, campaign and ad set
  // (17.12) an ad's id is taken too: its ad set is read
  const ad = await A.call('GET', '/' + id, conn.userToken, { fields: 'adset_id' });
  if (ad.ok && ad.j && ad.j.adset_id) id = String(ad.j.adset_id);
  const r = await A.call('GET', '/' + id, conn.userToken, { fields: 'name,campaign{name,objective,buying_type,bid_strategy,special_ad_categories,daily_budget,lifetime_budget,spend_cap,status,effective_status,smart_promotion_type,budget_rebalance_flag,is_skadnetwork_attribution},status,effective_status,daily_budget,lifetime_budget,optimization_goal,billing_event,bid_strategy,bid_amount,promoted_object,targeting,attribution_spec,destination_type,pacing_type,start_time,end_time,dsa_beneficiary,dsa_payor,is_dynamic_creative,multi_optimization_goal_weight,daily_min_spend_target,daily_spend_cap,frequency_control_specs' });
  if (!r.ok) return { ok: false, error: (r.j && r.j.error && r.j.error.message) || 'meta' };
  const camp = String((r.j.campaign && r.j.campaign.name) || '');
  if (!A.ours(conn, camp)) return { ok: false, error: 'not ours' };
  const c = r.j.campaign || {};
  return { ok: true, name: r.j.name, campaign: camp, status: r.j.status, effective: r.j.effective_status, daily: A.budLei(conn, r.j.daily_budget), goal: r.j.optimization_goal, promoted: r.j.promoted_object || null, attribution: r.j.attribution_spec || null, targeting: r.j.targeting || null,
    set: { billing: r.j.billing_event, bid: r.j.bid_strategy || '', bidAmount: r.j.bid_amount || null, lifetime: r.j.lifetime_budget || null, dest: r.j.destination_type || '', pacing: r.j.pacing_type || null, start: r.j.start_time || '', end: r.j.end_time || '', dsa: [r.j.dsa_beneficiary || '', r.j.dsa_payor || ''], dynamic: !!r.j.is_dynamic_creative, minSpend: r.j.daily_min_spend_target || null, spendCap: r.j.daily_spend_cap || null, freq: r.j.frequency_control_specs || null },
    camp: { objective: c.objective, buying: c.buying_type, bid: c.bid_strategy || '', special: c.special_ad_categories || [], daily: c.daily_budget ? A.budLei(conn, c.daily_budget) : null, lifetime: c.lifetime_budget || null, spendCap: c.spend_cap || null, status: c.status, effective: c.effective_status, smart: c.smart_promotion_type || '', cbo: c.budget_rebalance_flag } };
}

async function pay(days) {
  const r = await require('./_lib/pay-orders').list({ days });
  const rows = (r.rows || []).map(({ name, phone, msg, lead, ...x }) => Object.assign(x, { messaged: !!msg }));
  // the fast recovery message with the gift (api/_lib/pay-recovery-fast.js, 4.12): its switch, its template at Meta, counts
  const fast = await require('./_lib/pay-recovery-fast').status().then(({ text, ...x }) => x, (e) => ({ error: e.message }));
  return { days: r.days, at: r.at, totals: r.totals, fast, rows };
}

// the package bonus (from 23.11) against the 2 weeks before: per person and day, the upsell payments of 1.500+, the lei they
// brought (bonus) and what the same payments would have brought at 4%, plus all the upsell money in; periods of `days` days
// ending yesterday (Bucharest) and the same length before it
async function bonus(days) {
  const CM = require('./_lib/commission'), { commissionOf } = require('./_lib/cats');
  const [sales, dues, emps] = await Promise.all([store.readJSON('data/sales.json', []), store.readJSON('data/client-dues.json', []), store.readJSON('data/employees.json', [])]);
  const C = CM.context(sales, dues, emps);
  const day = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(t));
  const end = day(Date.now() - 864e5), mid = day(Date.parse(end + 'T12:00:00Z') - (days - 1) * 864e5), start = day(Date.parse(mid + 'T12:00:00Z') - days * 864e5);
  const r2 = (n) => Math.round(n * 100) / 100;
  const P = { before: { from: start, to: day(Date.parse(mid + 'T12:00:00Z') - 864e5) }, test: { from: mid, to: end } };
  const blank = () => ({ upsellCash: 0, pays: 0, big: 0, bigCash: 0, lei: 0, at4: 0, leiAll: 0, extras: 0, days: {} });
  const out = { before: { all: blank(), people: {} }, test: { all: blank(), people: {} } };
  const empOf = new Map(emps.filter(Boolean).map((e) => [e.id, e]));
  sales.forEach((u) => {
    if (!CM.isUpsellReq(u) || u.status === 'rejected') return;
    CM.linesOf(u, C).forEach((l) => {
      if (l.kind !== 'pay' && l.kind !== 'whole') return;
      const k = l.date >= P.test.from && l.date <= P.test.to ? 'test' : l.date >= P.before.from && l.date <= P.before.to ? 'before' : '';
      if (!k) return;
      const e = empOf.get(u.employeeId) || {};
      const who = out[k].people[u.employeeId] || (out[k].people[u.employeeId] = Object.assign({ name: String(e.name || '').split(' ')[0], location: e.location || '' }, blank()));
      [out[k].all, who].forEach((x) => {
        x.upsellCash += l.cash; x.pays += 1; x.leiAll += l.lei;
        if (l.cash >= 1500) {
          x.big += 1; x.bigCash += l.cash; x.lei += l.lei; x.at4 += commissionOf(l.cash);
          if (l.extras) x.extras += l.lei - (l.packLei || l.lei);
          x.days[l.date] = (x.days[l.date] || 0) + 1;
        }
      });
    });
  });
  ['before', 'test'].forEach((k) => [out[k].all, ...Object.values(out[k].people)].forEach((x) => { ['upsellCash', 'bigCash', 'lei', 'at4', 'leiAll', 'extras'].forEach((f) => { x[f] = r2(x[f]); }); }));
  return { periods: P, pack: CM.PACK, extra: CM.EXTRA, ...out };
}

// Google Ads (30.11): the account through the API when Google lets the project in, otherwise as the Google Ads script in
// the account last carried it (api/_lib/gads-bridge.js, every hour); the same questions either way (BR.REPORTS)
async function gads() {
  const GA = require('./_lib/google-ads'), BR = require('./_lib/gads-bridge');
  const [conn, br] = await Promise.all([GA.summary(), BR.summary()]);
  const apiOk = !!(conn.connected && conn.customerId && conn.check && conn.check.ok);
  const bridge = { seen: br.seen, version: br.version, jobs: br.jobs, asksWaiting: br.asksWaiting };
  const R = {};
  let via = '', at = '';
  if (apiOk) {
    via = 'api'; at = new Date().toISOString();
    await Promise.all(BR.REPORTS.map(async (x) => {
      try { const r = await GA.search(x.query, { max: x.max }); R[x.id] = r.error ? { error: r.error, message: r.message, hint: r.hint } : r.rows; }
      catch (e) { R[x.id] = { error: e.message }; }
    }));
  } else if (br.state) {
    via = 'script'; at = br.state.at;
    for (const [id, v] of Object.entries(br.state.reports || {})) R[id] = v && v.error ? { error: v.error } : (v && v.rows) || [];
  }
  if (!via) return { conn, bridge };
  const m = (x) => Math.round(Number(x || 0) / 1e4) / 100; // micros → lei, 2 decimals
  const met = (r) => ({ cost: m(r.metrics && r.metrics.costMicros), clicks: Number((r.metrics || {}).clicks || 0), impressions: Number((r.metrics || {}).impressions || 0),
    conversions: Number((r.metrics || {}).conversions || 0), value: Number((r.metrics || {}).conversionsValue || 0) });
  const list = (x, f) => (Array.isArray(x) ? x.map(f) : x || null);
  const byId = (x) => new Map(Array.isArray(x) ? x.map((r) => [String((r.campaign || {}).id), met(r)]) : []);
  const p30 = byId(R.perf30), today = byId(R.today);
  // a conversion's tag: the send_to of its web snippet (AW-…/label), not the whole snippet
  const sendTo = (c) => { const t = (c.tagSnippets || []).map((x) => x.eventSnippet || '').join(' '); const mm = t.match(/send_to['"]?\s*:\s*['"](AW-[\w/-]+)['"]/); return mm ? mm[1] : ''; };
  const cu = Array.isArray(R.customer) && R.customer[0] ? R.customer[0].customer || {} : null;
  return {
    conn, bridge, via, at,
    customer: cu ? { id: String(cu.id || ''), name: cu.descriptiveName || '', currency: cu.currencyCode || '', timeZone: cu.timeZone || '', autoTagging: !!cu.autoTaggingEnabled, status: cu.status || '',
      tag: String((cu.conversionTrackingSetting || {}).conversionTrackingId || '') } : R.customer || null,
    campaigns: list(R.campaigns, (r) => ({ id: String(r.campaign.id), name: r.campaign.name, status: r.campaign.status, serving: r.campaign.servingStatus, type: r.campaign.advertisingChannelType,
      bidding: r.campaign.biddingStrategyType, daily: m((r.campaignBudget || {}).amountMicros), d30: p30.get(String(r.campaign.id)) || null, today: today.get(String(r.campaign.id)) || null })),
    days: list(R.days, (r) => Object.assign({ date: r.segments.date }, met(r))),
    conversions: list(R.conversions, (r) => { const c = r.conversionAction; return { id: String(c.id), name: c.name, status: c.status, type: c.type, category: c.category, primary: !!c.primaryForGoal, counting: c.countingType, sendTo: sendTo(c) }; }),
    billing: list(R.billing, (r) => ({ id: String(r.billingSetup.id), status: r.billingSetup.status })),
    terms: list(R.terms, (r) => Object.assign({ term: (r.searchTermView || {}).searchTerm || '', campaign: (r.campaign || {}).name || '' }, met(r))),
  };
}
// any read-only question in GAQL (a search can't change anything): through the API at once, or queued for the script's next
// run (its last answer to the same question comes back meanwhile, with its time)
// Google Keyword Planner: monthly searches in Romania (Romanian) for seed words, ideas included (5.12, the device brand's
// market research). Read only, nothing changes in the account
async function kwideas(seeds) {
  const GA = require('./_lib/google-ads');
  const conn = await GA.summary();
  if (!(conn.connected && conn.customerId)) return { error: 'not_connected' };
  const cid = String(conn.customerId).replace(/\D/g, '');
  const out = [];
  let pageToken;
  for (let i = 0; i < 5; i++) {
    const r = await GA.call('POST', 'customers/' + cid + ':generateKeywordIdeas', Object.assign({ language: 'languageConstants/1032', geoTargetConstants: ['geoTargetConstants/2642'],
      keywordPlanNetwork: 'GOOGLE_SEARCH', includeAdultKeywords: false, keywordSeed: { keywords: seeds.slice(0, 20) }, pageSize: 500 }, pageToken ? { pageToken } : {}));
    if (!r.ok) return { error: r.code, message: r.message, rows: out };
    (r.j.results || []).forEach((x) => { const m = x.keywordIdeaMetrics || {}; out.push({ k: x.text, n: Number(m.avgMonthlySearches) || 0, comp: m.competition || '', lo: m.lowTopOfPageBidMicros ? Math.round(m.lowTopOfPageBidMicros / 1e4) / 100 : null, hi: m.highTopOfPageBidMicros ? Math.round(m.highTopOfPageBidMicros / 1e4) / 100 : null, months: (m.monthlySearchVolumes || []).map((v) => Number(v.monthlySearches) || 0) }); });
    pageToken = r.j.nextPageToken;
    if (!pageToken) break;
  }
  out.sort((a, b) => b.n - a.n);
  return { seeds, rows: out };
}
async function gaql(query) {
  const GA = require('./_lib/google-ads'), BR = require('./_lib/gads-bridge');
  const conn = await GA.summary();
  if (conn.connected && conn.customerId && conn.check && conn.check.ok) {
    const r = await GA.search(query, { max: 500 });
    return { via: 'api', query, error: r.error || undefined, message: r.message || undefined, hint: r.hint || undefined, rows: r.rows };
  }
  const id = await BR.ask(query);
  const br = await BR.summary();
  return { via: 'script', query, id, queued: true, answer: (br.state && br.state.asks && br.state.asks[id]) || null, seen: br.seen };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') { res.status(405).json({ error: 'method' }); return; }
  const q = req.query || {};
  // 9.12: the Ad Engine's reference videos (George: „la referințe în Ad Engine mai avem câteva ugc … analizează-le”): the list
  // with what the engine already read from each, and one 4 MB part of a video at a time, to watch and hear it. Not kept.
  // 9.12: the filming in Content → Filmări (George: „filmăm direct la noi în sistem… tu le iei direct de acolo”): the shoots
  // with their shots and files, and a slice of one file (6 MB) at a time to fetch it. Not kept.
  // 9.12: Content's page data, timed (George: „se încarcă la nesfârșit”): each part's time, the size, the error
  // a once job's own state (data/<name>-once.json): done, when, how many
  if (q.what === 'oncestate' && /^[a-z0-9-]{3,60}-once$/.test(String(q.k || ''))) {
    const v = await require('./_lib/store').readJSON('data/' + q.k + '.json', null);
    res.status(200).json(await seal({ what: 'oncestate', answer: v })); return;
  }
  // 10.12: the ad account's own state (why the ads stopped spending): status, limits, what was spent, the payment
  // 10.12: how a video ad is watched (its whole life): 3-second views, the quarters, ThruPlay, the average time, link clicks
  if (q.what === 'vidstats') {
    const ads = require('./_lib/meta-ads'), conn = await require('./_lib/facebook').loadConnection(require('./_lib/store').readJSON);
    const ids = String(q.ads || '').split(',').filter((x) => /^\d{6,24}$/.test(x)).slice(0, 12);
    const F = 'ad_name,impressions,spend,inline_link_clicks,actions,video_play_actions,video_thruplay_watched_actions,video_p25_watched_actions,video_p50_watched_actions,video_p75_watched_actions,video_p100_watched_actions,video_avg_time_watched_actions';
    const answer = {};
    for (const id of ids) {
      const r = await ads.call('GET', '/' + id + '/insights', conn.userToken, { fields: F, date_preset: 'maximum' });
      answer[id] = r.ok ? ((r.j && r.j.data) || [])[0] || {} : { error: (r.j && r.j.error && r.j.error.message) || 'meta' };
    }
    res.status(200).json(await seal({ what: 'vidstats', answer })); return;
  }
  // 10.12 (a correction asked through George): the pontaj of a few days (who by role and first name, the times, the
  // overtime each day made) and the clinic payments of a few days, sealed; nothing kept, nothing logged
  // the hours balance of the team's people by role (the ledger Condică shows), sealed
  if (q.what === 'sswarm') {
    const st = require('./_lib/store'), W = require('./_lib/ss-warm-once');
    res.status(200).json(await seal({ what: 'sswarm', answer: Object.assign({ start: W.START }, await st.readJSON(W.KEY, {})) })); return;
  }
  if (q.what === 'tbal') {
    const st = require('./_lib/store'), TB = require('./_lib/timebank');
    const emps = await st.readJSON('data/employees.json', []), data = await TB.loadAll(st.readJSON);
    const answer = (emps || []).filter((e) => e && e.active !== false && (!q.role || e.role === q.role)).map((e) => {
      const l = TB.ledger(e.id, data);
      return { id: e.id, first: String(e.name || '').trim().split(/\s+/)[0], role: e.role, debt: l.debt, bank: l.bank, kept: l.kept, paid: l.paid, used: l.used, byMonth: l.byMonth,
        payouts: (data.payouts || []).filter((p) => p.employeeId === e.id).map((p) => ({ at: p.at, minutes: p.minutes })), corrections: (data.corrections || []).filter((c) => c.employeeId === e.id).map((c) => ({ at: c.at, minutes: c.minutes })),
        adj: (data.adjustments || []).filter((a) => a.employeeId === e.id && String(a.date || '') >= (/^\d{4}-\d{2}-\d{2}$/.test(String(q.from || '')) ? String(q.from) : '2026-11-15')).map((a) => ({ date: a.date, minutes: a.minutes, approved: a.approvedMinutes, status: a.status })) };
    });
    res.status(200).json(await seal({ what: 'tbal', answer })); return;
  }
  if (q.what === 'attsales') {
    const st = require('./_lib/store');
    const from = /^\d{4}-\d{2}-\d{2}$/.test(String(q.from || '')) ? String(q.from) : '2026-12-06';
    const to = /^\d{4}-\d{2}-\d{2}$/.test(String(q.to || '')) ? String(q.to) : '2026-12-10';
    const [emps, att, adj, sales] = await Promise.all([st.readJSON('data/employees.json', []), st.readJSON('data/attendance.json', []), st.readJSON('data/time-adjust.json', []), st.readJSON('data/sales.json', [])]);
    const who = (id) => { const e = (emps || []).find((x) => x && x.id === id); return e ? { id, first: String(e.name || '').trim().split(/\s+/)[0], role: e.role, loc: e.location || e.locations || '' } : { id }; };
    const inR = (d) => d >= from && d <= to;
    const answer = {
      att: (att || []).filter((e) => e && inR(String(e.date || ''))).map((e) => ({ id: e.id, who: who(e.employeeId), date: e.date, checkIn: e.checkIn, checkOut: e.checkOut, location: e.location || '', history: (e.history || []).map((h) => ({ at: h.at, kind: h.kind, by: h.byName, before: h.before, after: h.after, reason: h.reason })),
        adjust: (adj || []).filter((x) => x && x.attendanceId === e.id).map((x) => ({ id: x.id, minutes: x.minutes, status: x.status, kind: x.kind })) })),
      sales: (sales || []).filter((x) => x && inR(String(x.date || '')) && (!q.loc || String(x.location || '') === String(q.loc))).map((x) => ({ id: x.id, date: x.date, at: x.createdAt || x.at, location: x.location, client: x.client, amount: x.amount, method: x.method, split: x.split, source: x.source, treatment: x.treatment, parts: x.parts, upsell: x.upsell, performedBy: who(x.performedBy), note: x.note, appointmentId: x.appointmentId })),
    };
    res.status(200).json(await seal({ what: 'attsales', answer })); return;
  }
  if (q.what === 'acct') {
    const ads = require('./_lib/meta-ads'), conn = await require('./_lib/facebook').loadConnection(require('./_lib/store').readJSON);
    const r = await ads.call('GET', '/act_4502494523405059', conn.userToken, { fields: 'account_status,disable_reason,spend_cap,amount_spent,balance,currency,is_prepay_account,funding_source_details,min_daily_budget,timezone_name' });
    // 14.12: fields Meta may refuse one by one, and the account's history (billing charges, failures, spend limits, status changes) since yesterday
    const extra = {};
    for (const f of ['current_unbilled_spend', 'adtrust_dsl', 'failed_delivery_checks', 'expired_funding_source_details', 'is_in_3ds_authorization_enabled_market']) {
      const x = await ads.call('GET', '/act_4502494523405059', conn.userToken, { fields: f });
      extra[f] = x.ok ? (x.j || {})[f] : { error: ((x.j || {}).error || {}).message || 'failed' };
    }
    const since = Math.floor(Date.now() / 1000) - 36 * 3600;
    const ac = await ads.call('GET', '/act_4502494523405059/activities', conn.userToken, { fields: 'event_type,event_time,translated_event_type,object_name,extra_data', since, limit: 60 });
    const activities = ac.ok ? ((ac.j || {}).data || []).map((x) => ({ at: x.event_time, type: x.event_type, what: x.translated_event_type, obj: String(x.object_name || '').slice(0, 80), extra: String(x.extra_data || '').slice(0, 300) })) : { error: ((ac.j || {}).error || {}).message || 'failed' };
    const d = await ads.call('GET', '/act_4502494523405059/insights', conn.userToken, { fields: 'spend,impressions', date_preset: 'today', time_increment: 1 });
    // 14.12: when delivery stops, by the hour (the account's time zone) and the account's daily spending limit (adtrust_dsl, above)
    const h = await ads.call('GET', '/act_4502494523405059/insights', conn.userToken, { fields: 'spend,impressions', date_preset: q.period === 'yesterday' ? 'yesterday' : 'today', breakdowns: 'hourly_stats_aggregated_by_advertiser_time_zone', limit: 48 });
    res.status(200).json(await seal({ what: 'acct', answer: { ok: r.ok, acct: r.j, extra, activities, today: d.j, hourly: h.ok ? ((h.j || {}).data || []).map((x) => ({ h: x.hourly_stats_aggregated_by_advertiser_time_zone, spend: x.spend, imp: x.impressions })) : { error: (h.j && h.j.error && h.j.error.message) || 'failed' } } })); return;
  }
  if (q.what === 'clientlog') {
    const l = await require('./_lib/store').readJSON('data/content/clientlog.json', []);
    res.status(200).json(await seal({ what: 'clientlog', answer: (Array.isArray(l) ? l : []).map((x) => ({ at: x.at, msg: x.msg, ua: x.ua })) })); return;
  }
  if (q.what === 'contentload') {
    const t0 = Date.now(); let answer;
    try {
      const d = await Promise.race([require('./portal-content').payload(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout 25s')), 25000))]);
      answer = { ok: true, ms: Date.now() - t0, bytes: JSON.stringify(d).length, shoots: (d.shoots || []).length, shots: (d.shoots || []).reduce((a, x) => a + (x.shots || []).length, 0), data: q.full === '1' ? d : undefined };
    } catch (e) { answer = { ok: false, ms: Date.now() - t0, error: String(e && e.message).slice(0, 300), stack: String(e && e.stack).slice(0, 600) }; }
    res.status(200).json(await seal({ what: 'contentload', answer })); return;
  }
  if (q.what === 'shoots' || q.what === 'shootpart') {
    try {
      const S = require('./_lib/content-shoots');
      if (q.what === 'shoots') {
        const l = await S.list();
        const answer = { ok: true, shoots: l.map((x) => ({ id: x.id, idea: x.idea, at: x.at, state: x.state, shots: (x.shots || []).map((y) => ({ id: y.id, what: y.what, say: y.say, files: (y.files || []).map((f) => ({ n: f.n, name: f.name, size: f.size, mime: f.mime, at: f.at, by: f.by })), links: (y.links || []).map((k) => k.url) })) })) };
        res.status(200).json(await seal({ what: 'shoots', answer })); return;
      }
      const id = String(q.s || ''), n = String(q.f || '');
      if (!require('./_lib/content-requests').isId(id) || !S.isFile(n)) { res.status(400).json({ error: 'file' }); return; }
      const from = Math.max(0, Number(q.o) || 0), to = from + 6 * 1024 * 1024 - 1;
      const blob = require('@vercel/blob');
      const got = await blob.get(S.pathOf(id, n), { access: 'private', useCache: false, headers: { range: 'bytes=' + from + '-' + to } }).catch(() => null);
      if (!got || !got.stream) { res.status(200).json(await seal({ what: 'shootpart', answer: { ok: false } })); return; }
      const b = Buffer.from(await new Response(got.stream).arrayBuffer());
      const cr = (got.headers && got.headers.get && got.headers.get('content-range')) || '';
      const size = Number((/\/(\d+)$/.exec(cr) || [])[1]) || 0;
      res.status(200).json(await seal({ what: 'shootpart', answer: { ok: true, o: from, size, b64: b.toString('base64') } }));
    } catch (e) { console.error('claude-report shoots', e.message); res.status(500).json({ error: 'failed' }); }
    return;
  }
  if (q.what === 'refs' || q.what === 'refpart') {
    try {
      const CB = globalThis.__C360_CREATIVE_BLOB;
      if (!CB) { res.status(200).json(await seal({ what: q.what, answer: { ok: false, reason: 'no creative blob' } })); return; }
      const read = async (p) => { const r = await CB.get(p, { access: 'private' }); if (!r || r.statusCode !== 200) return null; return Buffer.from(await new Response(r.stream).arrayBuffer()); };
      const rb = await read('data/references.json');
      const refs = rb ? JSON.parse(rb.toString('utf8')) : [];
      if (q.what === 'refs') {
        const answer = { ok: true, refs: refs.filter((r) => r && (r.media === 'video' || q.all)).map((r) => ({ id: r.id, media: r.media, mime: r.mime, name: r.name, kind: r.kind, note: r.note, size: r.size, parts: r.parts, uploaded: r.uploaded, createdAt: r.createdAt, analysisStatus: r.analysisStatus, analysis: r.analysis })) };
        res.status(200).json(await seal({ what: 'refs', answer })); return;
      }
      const r = refs.find((x) => x && x.id === String(q.id || '') && (x.media === 'video' || q.all));
      const n = Math.max(0, Number(q.n) || 0);
      if (r && r.media === 'image' && r.path) { const b = await read(r.path); res.status(200).json(await seal({ what: 'refpart', answer: { ok: !!b, id: r.id, n: 0, parts: 1, mime: r.mime, b64: b ? b.toString('base64') : '' } })); return; }
      if (!r || n >= (r.parts || 0)) { res.status(200).json(await seal({ what: 'refpart', answer: { ok: false, reason: 'not found' } })); return; }
      const b = await read(r.path + '/p-' + String(n).padStart(4, '0'));
      res.status(200).json(await seal({ what: 'refpart', answer: { ok: !!b, id: r.id, n, parts: r.parts, mime: r.mime, b64: b ? b.toString('base64') : '' } }));
    } catch (e) { console.error('claude-report refs', e.message); res.status(500).json({ error: 'failed' }); }
    return;
  }
  const what = ['ads', 'pay', 'once', 'transit', 'live', 'paydiag', 'store', 'calendar', 'creative', 'funnel', 'form', 'cardsales', 'activity', 'adset', 'gads', 'gaql', 'push', 'leads', 'landings', 'books', 'wadup', 'wasent', 'kwideas', 'bonus', 'auds', 'pages', 'slads', 'hours', 'pipe'].includes(q.what) ? q.what : '';
  if (!what) { res.status(400).json({ error: 'what' }); return; }
  const period = ['today', 'yesterday', '7d', '30d', 'max'].includes(q.period) ? q.period : '7d';
  const days = Math.max(1, Math.min(60, Number(q.days) || 14));
  const job = String(q.job || '').replace(/[^\w-]/g, '').slice(0, 80);
  if (what === 'once' && !job) { res.status(400).json({ error: 'job' }); return; }
  const adId = String(q.ad || '').replace(/\D/g, '').slice(0, 24);
  if ((what === 'creative' || what === 'form' || what === 'adset') && !adId) { res.status(400).json({ error: 'ad' }); return; }
  let gq = '';
  if (what === 'gaql') { try { gq = Buffer.from(String(q.q || ''), 'base64url').toString('utf8').trim(); } catch (e) { gq = ''; } }
  if (what === 'gaql' && !/^select\s/i.test(gq)) { res.status(400).json({ error: 'q' }); return; }
  const gqKey = gq ? require('crypto').createHash('sha256').update(gq).digest('hex').slice(0, 16) : what === 'kwideas' ? require('crypto').createHash('sha256').update(String(q.k || '')).digest('hex').slice(0, 16) : '';
  const name = 'data/claude-report/' + what + (what === 'push' || what === 'leads' || what === 'live' || what === 'transit' || what === 'store' || what === 'calendar' || what === 'gads' ? '' : what === 'gaql' || what === 'kwideas' ? '-' + gqKey : '-' + (what === 'ads' || what === 'slads' || what === 'funnel' ? period : what === 'once' ? job : what === 'creative' || what === 'form' || what === 'adset' ? adId : days)) + (what === 'paydiag' && q.ask === '1' ? '-ask' : '') + '.json';
  try {
    const kept = await store.readJSON(name, null).catch(() => null);
    if (kept && kept.at && Date.now() - Date.parse(kept.at) < (what === 'push' || what === 'leads' || what === 'once' || what === 'transit' || what === 'live' || what === 'paydiag' || what === 'store' || what === 'calendar' || what === 'creative' || what === 'form' || what === 'cardsales' || what === 'activity' || what === 'adset' || what === 'gads' || what === 'gaql' || what === 'landings' || what === 'books' || what === 'wadup' || what === 'wasent' || what === 'bonus' || what === 'pages' || what === 'slads' || what === 'pipe' || what === 'hours' ? 60e3 : KEEP) && kept.data) { res.status(200).json(kept); return; }
    const answer = what === 'slads' ? await ads(period, true) : what === 'pages' ? await pages() : what === 'auds' ? await auds() : what === 'ads' ? await ads(period) : what === 'funnel' ? await funnel(period === '30d' || period === 'max' ? '7d' : period) : what === 'once' ? await once(job) : what === 'transit' ? await transit() : what === 'live' ? await live() : what === 'paydiag' ? await paydiag(Math.min(days, 14), q.ask === '1') : what === 'store' ? await storeDiag() : what === 'calendar' ? await calendar() : what === 'hours' ? await hours() : what === 'pipe' ? await pipe() : what === 'creative' ? await creative(adId) : what === 'form' ? await form(adId) : what === 'cardsales' ? await cardsales(days) : what === 'activity' ? await activity(Math.min(days, 7)) : what === 'adset' ? await adset(adId) : what === 'gads' ? await gads() : what === 'gaql' ? await gaql(gq) : what === 'push' ? await pushDiag() : what === 'leads' ? await leadsDiag() : what === 'landings' ? await landings(days) : what === 'kwideas' ? await kwideas(String(q.k || '').split(',').map((x) => x.trim().slice(0, 80)).filter(Boolean)) : what === 'wasent' ? await wasent(Math.min(days, 3)) : what === 'wadup' ? await wadup(Math.min(days, 3)) : what === 'books' ? await books(Math.min(days, 14)) : what === 'bonus' ? await bonus(Math.min(days, 30)) : await pay(days);
    const sealed = await seal({ what, period: what === 'ads' || what === 'slads' || what === 'funnel' ? period : undefined, days: what === 'pay' || what === 'paydiag' || what === 'cardsales' || what === 'activity' || what === 'landings' || what === 'books' || what === 'wasent' || what === 'bonus' ? days : undefined, job: what === 'once' ? job : undefined, answer });
    await store.writeJSON(name, sealed, { quiet: true }).catch(() => {});
    res.status(200).json(sealed);
  } catch (e) {
    console.error('claude-report:', e.message);
    res.status(500).json({ error: 'failed' });
  }
};
module.exports.transit = transit; // (qa/api-checks.cjs reads it before it is sealed)
module.exports.seal = seal; // (api/ai-media.js: a ticket for the tools, sealed the same way)
