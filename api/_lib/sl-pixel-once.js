// Once (14.12): the Meta pixel of George's new US store, Summitlane Kitchen (its ads run in this ad account, his call on
// 13.12: „știu ce înseamnă asta, îmi asum”). A web pixel named "Summitlane Kitchen" in the same Business as Centrul360's
// (reused if one with this name is already there), shared with the connected ad account so the store's campaigns can
// optimise for its purchases. It never touches Centrul360's own pixel or its Conversions API settings.
// data/sl-pixel-once.json: { done, at, pixelId, name, created, shared, error, tries } (no secrets), shown by
// api/claude-report.js?what=pages. Run by the minute clock (api/leads-tick.js) until done, at most 3 tries.
const { readJSON, writeJSON } = require('./store');
const { loadConnection } = require('./facebook');

const KEY = 'data/sl-pixel-once-2.json';
const NAME = 'Summitlane Kitchen';
const GRAPH = 'https://graph.facebook.com/v25.0';
const MAX_TRIES = 3;

const short = (j, status) => {
  const e = (j && j.error) || {};
  return String((e.error_user_msg || e.message || 'Meta a răspuns ' + status) + (e.code ? ' (cod ' + e.code + (e.error_subcode ? '/' + e.error_subcode : '') + ')' : '')).replace(/\s+/g, ' ').slice(0, 300);
};
async function call(method, path, token, params) {
  const p = new URLSearchParams(Object.assign({}, params || {}, { access_token: token }));
  const r = method === 'GET'
    ? await fetch(GRAPH + path + '?' + p.toString())
    : await fetch(GRAPH + path, { method, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: p.toString() });
  const j = await r.json().catch(() => ({}));
  return { ok: r.ok && !j.error, status: r.status, j };
}

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done || (st.tries || 0) >= MAX_TRIES) return { skipped: true };
  const save = (x) => writeJSON(KEY, Object.assign(st, x, { at: new Date().toISOString() }));
  st.tries = (st.tries || 0) + 1;
  await save({});
  const conn = await loadConnection(readJSON).catch(() => null);
  const token = conn && conn.userToken, act = conn && conn.adAccountId;
  if (!token || !act) { await save({ error: 'Lipsește tokenul sau contul de reclame (Integrări → Facebook).' }); return { error: true }; }
  // the Business that owns the connected ad account (14.12: Centrul360's own Business is not reachable with this login)
  const own = await call('GET', '/' + act, token, { fields: 'business{id,name},owner' });
  const business = own.ok ? String(((own.j.business || {}).id) || own.j.owner || '') : '';
  st.business = business;
  let pixelId = st.pixelId || '';
  if (!pixelId) {
    // one with this name already in the account, else made in the account itself (it then belongs to the account's
    // Business and is usable by it at once), else made in the Business and shared with the account
    const have = await call('GET', '/' + act + '/adspixels', token, { fields: 'id,name', limit: '100' });
    const same = have.ok && (have.j.data || []).find((p) => String(p.name || '').trim().toLowerCase() === NAME.toLowerCase());
    if (same) { pixelId = String(same.id); st.shared = true; }
    else {
      const made = await call('POST', '/' + act + '/adspixels', token, { name: NAME });
      if (made.ok && made.j.id) { pixelId = String(made.j.id); st.created = true; st.shared = true; }
      else {
        st.actError = short(made.j, made.status);
        if (!business) { await save({ error: 'Crearea în cont: ' + st.actError + '; Business-ul contului nu se poate citi' }); return { error: true }; }
        const made2 = await call('POST', '/' + business + '/adspixels', token, { name: NAME });
        if (!made2.ok || !made2.j.id) { await save({ error: 'Crearea pixelului: cont: ' + st.actError + ' | Business: ' + short(made2.j, made2.status) }); return { error: true }; }
        pixelId = String(made2.j.id); st.created = true;
      }
    }
    await save({ pixelId, name: NAME, error: '' });
  }
  if (!st.shared) {
    const sh = await call('POST', '/' + pixelId + '/shared_accounts', token, { account_id: String(act).replace(/^act_/, ''), business });
    if (!sh.ok) { await save({ error: 'Partajarea cu contul de reclame: ' + short(sh.j, sh.status) }); return { error: true, pixelId }; }
    st.shared = true;
  }
  await save({ done: true, error: '', act });
  return { done: true, pixelId };
}

module.exports = { run, KEY };
