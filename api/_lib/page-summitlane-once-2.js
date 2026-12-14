// Once, second pass (14.12): the store became Summitlane Kitchen (knives), so the page's description and cover follow;
// the name stays for George to change in Facebook (Meta refuses it from the API: code 3). First pass (13.12, George: „pagina de facebook ia-o pe aia cu lolafit sau ceva și editeaz-o te rog, fă-i ce vrei, că am
// renunțat la proiectul ăla… trebuie doar să-i schimbăm tot”): the unused page „FitAgain App” becomes the page of his new
// store, Summitlane Home (its ads run in this ad account, his call: „știu ce înseamnă asta, îmi asum”). One go: the name
// (if Meta lets the API change it; otherwise he changes it in Facebook), the short description, the profile picture and
// the cover; each step on its own, so one refusal does not stop the others. What Meta answered is kept (no token ever)
// and shown by api/claude-report.js?what=pages. Run by the minute clock (api/leads-tick.js) and the hourly one until done.
const { readJSON, writeJSON } = require('./store');
const KEY = 'data/page-summitlane-once-2.json';
const PAGE = '1384063851464432';
const FILES = 'https://www.centrul360.com/brand_asset/ext/';
const NAME = 'Summitlane Kitchen';
const ABOUT = 'Damascus-pattern chef knives and kitchen tools. Free US shipping. Gift box included.';
const FIELDS = 'name,about,category,website,link,picture{url},cover{source}';

const msg = (j) => { const e = (j && j.error) || {}; return String(e.error_user_msg || e.message || 'no answer').slice(0, 240) + (e.code ? ' (' + e.code + (e.error_subcode ? '/' + e.error_subcode : '') + ')' : ''); };

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  // the minute clock and the hourly one can meet: the first one claims it for 10 minutes
  if (st.claimed && Date.now() - Date.parse(st.claimed) < 10 * 60e3) return { skipped: 'running' };
  await writeJSON(KEY, { claimed: new Date().toISOString() });
  const { call } = require('./meta-ads');
  const out = { done: true, at: '', page: PAGE, steps: {} };
  const step = async (name, fn) => { try { out.steps[name] = await fn(); } catch (e) { out.steps[name] = 'error: ' + String(e.message).slice(0, 200); } };
  const conn = (await readJSON('data/fb-connection.json', {})) || {};
  const page = (conn.pages || []).find((p) => String(p.id) === PAGE);
  if (!page || !page.access_token) {
    out.steps.page = 'the page is not in the saved Facebook login';
  } else {
    const t = page.access_token;
    const get = async () => { const r = await call('GET', '/' + PAGE, t, { fields: FIELDS }); return r.ok ? { name: r.j.name, about: r.j.about || '', category: r.j.category || '', website: r.j.website || '', picture: ((r.j.picture || {}).data || {}).url ? 'yes' : 'no', cover: (r.j.cover || {}).source ? 'yes' : 'no' } : 'error: ' + msg(r.j); };
    const post = async (path, params) => { const r = await call('POST', path, t, params); return r.ok && !(r.j && r.j.error) ? Object.assign({ ok: true }, r.j && r.j.id ? { id: String(r.j.id) } : {}) : 'error: ' + msg(r.j); };
    await step('before', get);
    await step('about', () => post('/' + PAGE, { about: ABOUT }));
    await step('cover', async () => {
      const ph = await post('/' + PAGE + '/photos', { url: FILES + 'summitlane-kitchen-cover.png', published: false });
      if (!ph || !ph.id) return { upload: ph };
      return { upload: 'ok', set: await post('/' + PAGE, { cover: ph.id, no_feed_story: true }) };
    });
    await step('after', get);
  }
  out.at = new Date().toISOString();
  await writeJSON(KEY, out);
  return out;
}

module.exports = { run, KEY };
