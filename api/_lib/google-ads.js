// Centrul360 on Google Ads (the owner, 30.11: „Putem să te integram pe tine cu Google ads?”): the clinic's Google Ads
// account, through the owner's own Google Cloud OAuth client (Integrări → Google Ads), the way YouTube is connected.
//  - The client: its own (data/gads-app.json) or, while none is saved here, YouTube's (data/yt-app.json): one Google Cloud
//    project can carry both. With YouTube's client the login comes back through YouTube's address (api/yt-oauth.js hands
//    it here by the state), so nothing new has to be registered at Google.
//  - The login: Google's consent screen with the adwords scope, offline, so a refresh token comes back; the access token
//    (an hour) is made again from it. A refresh Google refuses marks the connection lost; Integrări says to connect again.
//  - The account: every account the login reaches, directly or under a manager. The clinic's is the one whose conversion
//    tracking id is the site's Google tag (AW-18608794841, the account made on 2.12), picked on its own; another can be chosen in Integrări.
//  - Since 9.9.2026 Google wants no developer token (sent, it is ignored): the access belongs to the Cloud project (Test,
//    Explorer, Basic, Standard). A project with Test access only can't touch a real account
//    (CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION): Integrări says so, and where to ask for Explorer access.
// data/gads-app.json { clientId, clientSecret, savedAt, savedBy } and data/gads-connection.json { refreshToken, accessToken,
// expiresAt, scopes, via, version, accounts, customerId, loginCustomerId, account, currency, timeZone, connectedAt,
// connectedBy, lost, check }: private in the store, read only by the server; Integrări never gets a token or the secret.

const { readJSON, writeJSON } = require('./store');
const YT = require('./content-yt');
const C = require('./content');

const APP_KEY = 'data/gads-app.json';
const CONN_KEY = 'data/gads-connection.json';
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const SCOPE = 'https://www.googleapis.com/auth/adwords';
const API = 'https://googleads.googleapis.com/';
const VERSIONS = ['v26', 'v25']; // the newest first (v26: October 2026, sunset November 2027); a 404 tries the next
const SITE_TAG = '18608794841'; // the Google tag on centrul360.com (AW-18608794841): the clinic's account
const ownRedirect = () => C.ORIGIN() + '/api/gads-oauth?cb=1';
const digits = (x) => String(x || '').replace(/\D/g, '');
const dashed = (id) => { const d = digits(id); return d.length === 10 ? d.slice(0, 3) + '-' + d.slice(3, 6) + '-' + d.slice(6) : d; };
const fail = (code, status) => Object.assign(new Error(code), { status: status || 400 });

// ---------------------------------------------------------------- the client
const okClientId = (x) => /^[\w.-]{8,120}\.apps\.googleusercontent\.com$/.test(x);
const okSecret = (x) => /^[\w-]{10,100}$/.test(x);
// the client in use: this card's own, or YouTube's while none is saved here
async function app() {
  const own = (await readJSON(APP_KEY, {})) || {};
  if (own.clientId && own.clientSecret) return { clientId: own.clientId, clientSecret: own.clientSecret, via: 'own' };
  const yt = await YT.app().catch(() => ({}));
  if (yt.clientId && yt.clientSecret) return { clientId: yt.clientId, clientSecret: yt.clientSecret, via: 'yt' };
  return { clientId: '', clientSecret: '', via: '' };
}
const redirectFor = (via) => (via === 'yt' ? YT.redirectUri() : ownRedirect());
// the owner's OAuth client for Google Ads; an empty secret keeps the saved one; another client means connecting again
async function saveApp(input, by) {
  const clientId = String((input && input.clientId) || '').trim(), clientSecret = String((input && input.clientSecret) || '').trim();
  if (!okClientId(clientId)) throw fail('invalid_client_id');
  if (clientSecret && !okSecret(clientSecret)) throw fail('invalid_client_secret');
  const prev = (await readJSON(APP_KEY, {})) || {};
  const same = prev.clientId === clientId;
  if (!clientSecret && !(same && prev.clientSecret)) throw fail('missing_client_secret');
  await writeJSON(APP_KEY, { clientId, clientSecret: clientSecret || prev.clientSecret, savedAt: new Date().toISOString(), savedBy: by || '' });
  if (!same) await writeJSON(CONN_KEY, {});
}

// ---------------------------------------------------------------- the login
const isState = (state) => YT.checkState(state, 'gads');
async function authUrl() {
  const a = await app();
  if (!a.clientId) throw fail('gads_not_configured');
  return AUTH_URL + '?' + new URLSearchParams({ client_id: a.clientId, redirect_uri: redirectFor(a.via), response_type: 'code', scope: SCOPE,
    access_type: 'offline', prompt: 'consent', state: YT.signState('gads') });
}
async function tokenCall(params) {
  const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(params).toString() });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && !!j.access_token, status: r.status, j };
}
const connection = async () => (await readJSON(CONN_KEY, {})) || {};
// Google's answer to the consent screen (through `via`'s address): the code made into tokens, the accounts read, the
// clinic's picked, all kept
async function connect(code, by, via) {
  const a = await app();
  if (!a.clientId) return { error: 'notconfigured' };
  if (a.via !== via) return { error: 'error' }; // the login started with the other client
  const t = await tokenCall({ code: String(code || ''), client_id: a.clientId, client_secret: a.clientSecret, redirect_uri: redirectFor(via), grant_type: 'authorization_code' });
  if (!t.ok) { console.error('gads connect: token', t.status, String((t.j && (t.j.error_description || t.j.error)) || '').slice(0, 200)); return { error: 'error' }; }
  const prev = await connection();
  const refreshToken = t.j.refresh_token || (prev.via === via ? prev.refreshToken : '') || '';
  if (!refreshToken) return { error: 'norefresh' };
  const scopes = String(t.j.scope || '').split(/\s+/).filter(Boolean);
  if (!scopes.includes(SCOPE)) return { error: 'noscope' };
  const c = { refreshToken, accessToken: t.j.access_token, expiresAt: Date.now() + (Number(t.j.expires_in) || 3600) * 1000, scopes, via,
    version: prev.version || VERSIONS[0], connectedAt: new Date().toISOString(), connectedBy: by || '', lost: '' };
  await writeJSON(CONN_KEY, c);
  const r = await discover(c);
  return r.error ? { error: r.error } : { ok: true, account: c.account || '' };
}

// a valid access token (made again from the refresh token a minute before it ends)
async function token(c) {
  c = c || (await connection());
  if (!c.refreshToken) throw fail('gads_not_connected', 409);
  if (c.lost) throw fail('gads_lost', 409);
  if (c.accessToken && Number(c.expiresAt) - 60e3 > Date.now()) return c.accessToken;
  const a = await app();
  if (!a.clientId || a.via !== c.via) throw fail('gads_not_configured', 409);
  const t = await tokenCall({ client_id: a.clientId, client_secret: a.clientSecret, refresh_token: c.refreshToken, grant_type: 'refresh_token' });
  if (!t.ok) {
    const why = String((t.j && (t.j.error_description || t.j.error)) || 'Google a răspuns ' + t.status).slice(0, 200);
    if (t.status === 400 || t.status === 401) { c.lost = why; await writeJSON(CONN_KEY, c); }
    throw fail('gads_token: ' + why, 409);
  }
  c.accessToken = t.j.access_token; c.expiresAt = Date.now() + (Number(t.j.expires_in) || 3600) * 1000;
  await writeJSON(CONN_KEY, c);
  return c.accessToken;
}

// ---------------------------------------------------------------- the API
// Google's error in a few words: its code (e.g. authorizationError.CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION, or
// SERVICE_DISABLED) and its message
function gErr(j, status) {
  const e = (j && j.error) || {};
  const det = Array.isArray(e.details) ? e.details : [];
  const fail1 = det.find((x) => x && Array.isArray(x.errors));
  const first = fail1 && fail1.errors[0];
  const info = det.find((x) => x && x.reason);
  const code = first && first.errorCode ? Object.entries(first.errorCode).map(([k, v]) => k + '.' + v)[0] : (info && info.reason) || e.status || String(status || '');
  return { code, message: String((first && first.message) || e.message || 'Google a răspuns ' + status).slice(0, 300) };
}
// what the owner can do about an error, in a line (Integrări and the report)
function hint(code, message) {
  const s = String(code || '') + ' ' + String(message || '');
  if (/CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION|ACTION_NOT_PERMITTED/.test(s)) return 'Proiectul din Google Cloud are doar acces de test. În Google Cloud → Google Ads API → Overview cere „Explorer access” (de obicei se aprobă singur).';
  if (/SERVICE_DISABLED|has not been used in project|is disabled/i.test(s)) return 'Pornește Google Ads API în proiectul din Google Cloud (APIs & Services → Library → Google Ads API → Enable), apoi apasă „Verifică din nou”.';
  if (/USER_PERMISSION_DENIED/.test(s)) return 'Contul Google cu care te-ai logat n-are acces la acest cont Google Ads. Reconectează cu contul care intră în Google Ads.';
  if (/CUSTOMER_NOT_ENABLED|CUSTOMER_NOT_ACTIVE/.test(s)) return 'Contul Google Ads nu e activ (anulat sau neterminat de configurat).';
  if (/gads_lost|invalid_grant|UNAUTHENTICATED|authenticationError/i.test(s)) return 'Legătura cu Google a expirat. Apasă „Reconectează”.';
  if (/NOT_ADS_USER/.test(s)) return 'Contul Google cu care te-ai logat nu are niciun cont Google Ads.';
  return '';
}
// one call; the version moves on by itself when Google retires it (a 404)
async function call(method, path, body, opts) {
  const c = (opts && opts.c) || (await connection());
  const tok = await token(c);
  const versions = [c.version || VERSIONS[0]].concat(VERSIONS.filter((v) => v !== c.version));
  let last;
  for (const ver of versions) {
    const headers = { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' };
    const login = opts && opts.login !== undefined ? opts.login : c.loginCustomerId;
    if (login) headers['login-customer-id'] = digits(login);
    const r = await fetch(API + ver + '/' + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let j = {};
    try { j = text ? JSON.parse(text) : {}; } catch (e) { j = { error: { message: text.slice(0, 200) } }; }
    last = { ok: r.ok && !j.error, status: r.status, j, ver };
    if (r.status === 404 && !(j.error && Array.isArray(j.error.details) && j.error.details.length)) continue; // this version is gone
    if (ver !== c.version) { c.version = ver; await writeJSON(CONN_KEY, c).catch(() => {}); }
    break;
  }
  if (!last.ok) Object.assign(last, gErr(last.j, last.status));
  return last;
}
// a GAQL query on an account (the chosen one by default), every page up to `max` rows
async function search(query, opts) {
  opts = opts || {};
  const c = opts.c || (await connection());
  const cid = digits(opts.customerId || c.customerId);
  if (!cid) throw fail('gads_no_account', 409);
  const rows = [];
  let pageToken;
  for (let i = 0; i < 20; i++) {
    const r = await call('POST', 'customers/' + cid + '/googleAds:search', Object.assign({ query }, pageToken ? { pageToken } : {}), { c, login: opts.login });
    if (!r.ok) return { error: r.code, message: r.message, hint: hint(r.code, r.message), rows };
    (r.j.results || []).forEach((x) => rows.push(x));
    pageToken = r.j.nextPageToken;
    if (!pageToken || rows.length >= (opts.max || 2000)) break;
  }
  return { rows: rows.slice(0, opts.max || 2000) };
}
// changes, all or nothing (validateOnly: Google checks them and changes nothing)
async function mutate(ops, opts) {
  opts = opts || {};
  const c = await connection();
  const cid = digits(opts.customerId || c.customerId);
  if (!cid) throw fail('gads_no_account', 409);
  ops = JSON.parse(JSON.stringify(ops).split('{cid}').join(cid)); // the jobs write customers/{cid}/… (the script fills it the same way)
  const r = await call('POST', 'customers/' + cid + '/googleAds:mutate', { mutateOperations: ops, partialFailure: false, validateOnly: !!opts.validateOnly }, { c });
  if (!r.ok) return { error: r.code, message: r.message, hint: hint(r.code, r.message) };
  return { results: (r.j.mutateOperationResponses || []).map((x) => { const k = Object.keys(x)[0]; return k ? { kind: k, resourceName: (x[k] || {}).resourceName || '' } : {}; }) };
}

// ---------------------------------------------------------------- the accounts
// every account the login reaches: those it reaches directly, and the clients one level under a manager it reaches; each
// with its conversion tracking id, so the clinic's (the site's tag) is known
async function discover(c) {
  c = c || (await connection());
  const r = await call('GET', 'customers:listAccessibleCustomers', null, { c, login: '' });
  if (!r.ok) {
    c.check = { at: new Date().toISOString(), ok: false, error: r.code, message: r.message, hint: hint(r.code, r.message) };
    await writeJSON(CONN_KEY, c);
    return { error: /NOT_ADS_USER/.test(r.code) ? 'noaccounts' : 'noaccess' };
  }
  const ids = (r.j.resourceNames || []).map((x) => digits(x)).filter(Boolean).slice(0, 15);
  const seen = new Map();
  let lastErr = null;
  const Q = 'SELECT customer.id, customer.descriptive_name, customer.manager, customer.test_account, customer.currency_code, customer.time_zone, ' +
    'customer.status, customer.auto_tagging_enabled, customer.conversion_tracking_setting.conversion_tracking_id, ' +
    'customer.conversion_tracking_setting.cross_account_conversion_tracking_id FROM customer LIMIT 1';
  const one = (x, login, via) => { const k = x.customer || {}, t = k.conversionTrackingSetting || {};
    return { id: digits(k.id), name: k.descriptiveName || '', manager: !!k.manager, test: !!k.testAccount, currency: k.currencyCode || '', timeZone: k.timeZone || '',
      status: k.status || '', autoTagging: !!k.autoTaggingEnabled, tag: digits(t.conversionTrackingId), crossTag: digits(t.crossAccountConversionTrackingId), login: login || '', via }; };
  for (const id of ids) {
    const s = await search(Q, { c, customerId: id, login: '' });
    if (s.error) { lastErr = s; seen.set(id, { id, name: '', error: s.error, login: '' }); continue; }
    const me = s.rows[0] ? one(s.rows[0], '', 'direct') : { id };
    seen.set(id, me);
    if (!me.manager) continue;
    // a manager: its clients one level down (the clinic's account may be reached only through it)
    const k = await search('SELECT customer_client.id, customer_client.descriptive_name, customer_client.manager, customer_client.level, customer_client.status, ' +
      'customer_client.test_account FROM customer_client WHERE customer_client.level = 1', { c, customerId: id, login: id, max: 50 });
    for (const row of (k.rows || []).slice(0, 25)) {
      const cc = row.customerClient || {}, cid = digits(cc.id);
      if (!cid || seen.has(cid) || cc.manager || cc.status === 'CANCELED' || cc.status === 'CLOSED') continue;
      const d = await search(Q, { c, customerId: cid, login: id });
      seen.set(cid, d.error ? { id: cid, name: cc.descriptiveName || '', error: d.error, login: id, via: 'manager' } : Object.assign(one(d.rows[0] || {}, id, 'manager'), { id: cid, name: (d.rows[0] && d.rows[0].customer && d.rows[0].customer.descriptiveName) || cc.descriptiveName || '' }));
    }
  }
  const accounts = [...seen.values()];
  c.accounts = accounts.map((x) => ({ id: x.id, name: x.name, manager: !!x.manager, test: !!x.test, currency: x.currency || '', timeZone: x.timeZone || '', status: x.status || '',
    autoTagging: x.autoTagging, tag: x.tag || '', crossTag: x.crossTag || '', login: x.login || '', error: x.error || '' }));
  // the clinic's: the site's tag; else the only real account; else the owner chooses
  const real = c.accounts.filter((x) => !x.manager && !x.error);
  const pick = c.accounts.find((x) => !x.manager && (x.tag === SITE_TAG || x.crossTag === SITE_TAG)) || (real.length === 1 ? real[0] : null);
  if (pick && !c.customerId) Object.assign(c, { customerId: pick.id, loginCustomerId: pick.login || '', account: pick.name, currency: pick.currency, timeZone: pick.timeZone });
  if (c.customerId) {
    const cur = c.accounts.find((x) => x.id === c.customerId);
    if (cur) Object.assign(c, { loginCustomerId: cur.login || '', account: cur.name || c.account, currency: cur.currency || c.currency, timeZone: cur.timeZone || c.timeZone });
  }
  const bad = !real.length && (lastErr || c.accounts.find((x) => x.error));
  c.check = bad ? { at: new Date().toISOString(), ok: false, error: bad.error, message: bad.message || '', hint: hint(bad.error, bad.message) }
    : { at: new Date().toISOString(), ok: !!c.customerId, error: c.customerId ? '' : 'choose', hint: c.customerId ? '' : 'Alege contul clinicii.' };
  await writeJSON(CONN_KEY, c);
  if (bad) return { error: 'noaccess' };
  if (!accounts.length) return { error: 'noaccounts' };
  return c.customerId ? { ok: true } : { error: 'choose' };
}
// the account the owner picks in Integrări (one of those the login reaches)
async function choose(customerId) {
  const c = await connection();
  const id = digits(customerId), x = (c.accounts || []).find((a) => a.id === id && !a.manager);
  if (!x) throw fail('invalid_account');
  Object.assign(c, { customerId: x.id, loginCustomerId: x.login || '', account: x.name, currency: x.currency, timeZone: x.timeZone });
  await writeJSON(CONN_KEY, c);
  return check();
}
// a light question on the chosen account: does Google let this project in?
async function check() {
  const c = await connection();
  if (!c.refreshToken) return { ok: false, error: 'not_connected' };
  if (!c.customerId) return discover(c).catch((e) => ({ ok: false, error: e.message, hint: hint(e.message) }));
  let s;
  try { s = await search('SELECT customer.id, customer.descriptive_name, customer.auto_tagging_enabled FROM customer LIMIT 1', { c }); }
  catch (e) { s = { error: e.message, message: e.message, hint: hint(e.message) }; }
  c.check = s.error ? { at: new Date().toISOString(), ok: false, error: s.error, message: s.message, hint: s.hint } : { at: new Date().toISOString(), ok: true, error: '', hint: '' };
  if (!s.error && s.rows[0] && s.rows[0].customer) c.autoTagging = !!s.rows[0].customer.autoTaggingEnabled;
  await writeJSON(CONN_KEY, c);
  return c.check;
}
async function disconnect() {
  const c = await connection();
  // YouTube's client: the grant is shared with YouTube, so it is only forgotten here (a revoke would stop YouTube too)
  const t = c.via === 'own' && (c.refreshToken || c.accessToken);
  if (t) await fetch(REVOKE_URL + '?' + new URLSearchParams({ token: t }), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).catch(() => null);
  await writeJSON(CONN_KEY, {});
}
// Integrări → Google Ads (no call to Google: the last check is shown; „Verifică din nou” asks again)
async function status() {
  const [own, a, c, yt] = await Promise.all([readJSON(APP_KEY, {}).then((x) => x || {}), app(), connection(), YT.app().catch(() => ({}))]);
  const acc = (c.accounts || []).filter((x) => !x.manager).map((x) => ({ id: x.id, label: dashed(x.id), name: x.name || dashed(x.id), test: !!x.test, site: x.tag === SITE_TAG || x.crossTag === SITE_TAG, error: x.error || '' }));
  return { configured: !!a.clientId, via: a.via, shared: a.via === 'yt', clientId: own.clientId || (a.via === 'yt' ? a.clientId : ''), hasSecret: !!own.clientSecret,
    ytClient: !!(yt.clientId && yt.clientSecret), redirectUri: ownRedirect(), connected: !!(c.refreshToken && !c.lost && a.clientId && a.via === c.via), lost: c.lost || '',
    account: c.account || '', customerId: c.customerId ? dashed(c.customerId) : '', accounts: acc, check: c.check || null, connectedAt: c.connectedAt || '', siteTag: 'AW-' + SITE_TAG };
}
// the report's view of the connection (no token, no secret): what Claude needs to know to work on the account
async function summary() {
  const [a, c, yt] = await Promise.all([app(), connection(), YT.app().catch(() => ({}))]);
  const project = (id) => (String(id || '').match(/^(\d+)-/) || [])[1] || '';
  return { configured: !!a.clientId, via: a.via, project: project(a.clientId), ytProject: project(yt.clientId), connected: !!(c.refreshToken && !c.lost && a.via === c.via), lost: c.lost || '',
    version: c.version || '', customerId: c.customerId || '', login: c.loginCustomerId || '', account: c.account || '', currency: c.currency || '', timeZone: c.timeZone || '',
    autoTagging: c.autoTagging, accounts: c.accounts || [], check: c.check || null, connectedAt: c.connectedAt || '' };
}

module.exports = { APP_KEY, CONN_KEY, SCOPE, SITE_TAG, app, saveApp, isState, authUrl, connect, token, call, search, mutate, discover, choose, check, disconnect, status, summary, hint, dashed, digits };
