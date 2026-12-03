// Every Facebook lead rings (3.12: a lead came in from a lead form, the webhook's request was cut after she was marked
// seen, Meta's retry found her „deja primit” and no phone rang). api/_lib/fb-leads.js + api/portal-leads.js: the team's
// alert goes right after the save, before the automations and the welcome WhatsApp; a lead left half done (pending) is
// taken again by Meta's retry or by the minute clock (api/leads-tick.js) and rings once; a lead typed at the desk who
// then fills a form rings too. An in-memory store, Graph answered here, no network.   node qa/lead-alert.cjs   Exits 1 on a failure.
const path = require('path'), Module = require('module');
const LIB = path.join(__dirname, '..', 'api', '_lib');
const fake = (file, exports) => { const p = require.resolve(file); require.cache[p] = new Module(p); Object.assign(require.cache[p], { filename: p, loaded: true, exports }); };
const quiet = (o) => new Proxy(o, { get: (t, k) => (k in t ? t[k] : k === 'then' ? undefined : async () => ({})) });
const mem = new Map();
const clone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)));
let hangOn = null; // a key whose next write never ends (the request cut there)
const never = new Promise(() => {});
fake(path.join(LIB, 'store.js'), {
  async readJSON(p, d) { return mem.has(p) ? clone(mem.get(p)) : d; },
  async writeJSON(p, d) { if (hangOn === p) { hangOn = null; return never; } mem.set(p, clone(d)); return { ok: true }; },
  async readJSONTagged(p, d) { return { data: mem.has(p) ? clone(mem.get(p)) : d, etag: '' }; },
  async writeJSONIf(p, d) { mem.set(p, clone(d)); return { ok: true }; },
  async readRev() { return ''; }, async writeBinary() {}, async readBinary() { return null; }, async removeBinary() {},
  async createOnce(p, v) { if (mem.has(p)) return false; mem.set(p, v); return true; }, async writeLog() {}, merge3: (a, b) => b,
});
const pushed = [];
fake(path.join(LIB, 'push.js'), quiet({ async sendPush(store, ids, msg) { pushed.push({ ids, msg }); return ids.length; } }));
fake(path.join(LIB, 'meta-capi.js'), quiet({ soon: () => 0 }));
let hangFlows = false; // the automations take longer than the request lives
const welcomed = [];
fake(path.join(LIB, 'workflows.js'), quiet({ async emit() { if (hangFlows) return never; }, async welcome(l, o) { welcomed.push({ phone: l.phone, source: (o && o.source) || l.source }); return { sent: 1 }; }, tick: async () => 0 }));
const ownerWa = [];
fake(path.join(LIB, 'owner-alert.js'), quiet({ async leadAlert(l, again) { ownerWa.push({ phone: l.phone, again: !!again, interest: l.interest }); return { sent: 1 }; } }));
fake(path.join(LIB, 'offers.js'), quiet({ async loadOffers() { return [{ id: 'hg', key: 'hifu-gusa', title: 'HIFU · Gușă', active: true, locations: ['timisoara', 'arad'] }]; }, shortName: () => 'HIFU G' }));
// Graph: the lead and its form
const LEADS = {};
globalThis.fetch = async (url) => {
  const u = new URL(url), id = decodeURIComponent(u.pathname.split('/').pop());
  const body = LEADS[id] || (id === 'F1' ? { name: 'HIFU Gușă 190 · Timișoara', questions: [] } : id === 'FB2B' ? { name: 'Elysion Pro U · formular saloane', questions: [] } : null);
  return { ok: !!body, status: body ? 200 : 404, json: async () => body || { error: { message: 'not found' } } };
};
const FL = require(path.join(LIB, 'fb-leads.js'));
let bad = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) bad++; };
const bell = () => (mem.get('data/notifications.json') || []).filter((x) => x.kind === 'lead');
const leads = () => mem.get('data/leads.json') || [];
const pending = () => Object.keys(mem.get(FL.PENDING_KEY) || {});
const agePending = () => { const p = mem.get(FL.PENDING_KEY) || {}; Object.values(p).forEach((x) => { x.at = new Date(Date.now() - 5 * 60e3).toISOString(); }); mem.set(FL.PENDING_KEY, p); };
const lead = (id, phone, name, form) => (LEADS[id] = { id, form_id: form || 'F1', created_time: new Date(Date.now() - 30e3).toISOString(), ad_name: 'HIFU Gușă', campaign_name: 'TM HIFU G · hifu gușă',
  field_data: [{ name: 'full_name', values: [name] }, { name: 'phone_number', values: [phone] }] });
const race = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r('CUT'), ms))]);

(async () => {
  mem.set('data/employees.json', []);
  mem.set('data/fb-forms.json', { forms: { F1: { name: 'HIFU Gușă 190 · Timișoara', questions: [], location: 'Timișoara', offerId: 'hg' } }, seen: [] });

  // 1. a plain lead: in the Pipeline, one alert, nothing left pending
  lead('L1', '0722000001', 'Test Unu');
  let t = await FL.processLeadgenEvent({ leadgen_id: 'L1', form_id: 'F1' }, 'tok');
  ok(/^lead nou/.test(t), 'a new lead comes in (' + t.slice(0, 30) + ')');
  ok(bell().length === 1 && pushed.length === 1, 'and rings once (bell + phone)');
  ok(!pending().length, 'nothing left pending');

  // 2. the request cut during the automations (after the save): the alert went already
  hangFlows = true; pushed.length = 0;
  lead('L2', '0722000002', 'Test Doi');
  t = await race(FL.processLeadgenEvent({ leadgen_id: 'L2', form_id: 'F1' }, 'tok'), 300);
  hangFlows = false;
  ok(t === 'CUT', 'the request is cut in the automations');
  ok(leads().some((l) => l.phone === '0722000002'), 'she is in the Pipeline');
  ok(bell().length === 2 && pushed.length === 1, 'and the phone rang before the cut (the alert goes right after the save)');
  ok(pending().includes('L2'), 'she stays pending (not finished)');
  // Meta's retry within the minute: the first request may still be working, so it is left alone
  t = await FL.processLeadgenEvent({ leadgen_id: 'L2', form_id: 'F1' }, 'tok');
  ok(t === 'deja primit', 'a retry within the minute: „deja primit”');
  agePending();
  t = await FL.processLeadgenEvent({ leadgen_id: 'L2', form_id: 'F1' }, 'tok');
  ok(/^reluat/.test(t), 'Meta\'s retry after a minute takes her again (' + t.slice(0, 30) + ')');
  ok(bell().length === 2 && pushed.length === 1, 'without a second ring (her alert is in the bell)');
  ok(leads().filter((l) => l.phone === '0722000002').length === 1, 'and without a second card');
  ok(!pending().includes('L2'), 'no longer pending');

  // 3. the request cut before the lead was saved (seen already): the clock finishes her and she rings
  pushed.length = 0;
  lead('L3', '0722000003', 'Test Trei');
  hangOn = 'data/leads.json';
  t = await race(FL.processLeadgenEvent({ leadgen_id: 'L3', form_id: 'F1' }, 'tok'), 300);
  ok(t === 'CUT', 'the request is cut while saving her');
  ok(!leads().some((l) => l.phone === '0722000003') && pushed.length === 0, 'not in the Pipeline, no ring yet');
  ok((mem.get('data/fb-forms.json').seen || []).includes('L3') && pending().includes('L3'), 'seen, but pending');
  agePending();
  const n = await FL.recoverPending({ pageId: 'P1', pageAccessToken: 'tok', pages: [] });
  ok(n === 1, 'the clock (recoverPending) finishes her');
  ok(leads().some((l) => l.phone === '0722000003'), 'she is in the Pipeline');
  ok(pushed.length === 1 && /^LEAD TM/.test(bell().slice(-1)[0].title), 'and the phone rings (' + bell().slice(-1)[0].title + ')');
  ok(!pending().length, 'nothing left pending');

  // 4. a lead typed at the desk (a call) who then fills the form: rings as a returning lead
  pushed.length = 0;
  const L = leads();
  L.push({ id: 'desk1', name: 'Test Patru', phone: '0722000004', source: 'telefon', location: 'Timișoara', stage: 'lead_nou', createdBy: 'emp-desk', activities: [], forms: [], createdAt: new Date().toISOString() });
  mem.set('data/leads.json', L);
  lead('L4', '0722000004', 'Test Patru');
  t = await FL.processLeadgenEvent({ leadgen_id: 'L4', form_id: 'F1' }, 'tok');
  ok(/^lead existent/.test(t), 'the desk\'s lead is updated');
  ok(pushed.length === 1 && /REVENIT/.test(bell().slice(-1)[0].title), 'and rings (' + bell().slice(-1)[0].title + ')');

  // 5. given up after the tries: said in the log, not kept forever
  mem.set(FL.PENDING_KEY, { LX: { at: new Date(Date.now() - 5 * 60e3).toISOString(), formId: 'F1', tries: 5 } });
  await FL.recoverPending({ pageId: 'P1', pageAccessToken: 'tok', pages: [] });
  ok(!pending().length && /renunțat/.test(((mem.get(FL.LOG_KEY) || [])[0] || {}).text || ''), 'a lead that fails 5 times is given up, in the log');

  // 6. the minute clock asks for it (cf/worker.js → api/leads-tick.js)
  const fs = require('fs');
  const w = fs.readFileSync(path.join(__dirname, '..', 'cf', 'worker.js'), 'utf8');
  ok(/\/api\/leads-tick/.test(w) && fs.existsSync(path.join(__dirname, '..', 'api', 'leads-tick.js')), 'the minute clock runs api/leads-tick.js');

  // 7. every lead's new-lead message and the owner's WhatsApp (3.12, second round)
  const wn = (ph) => welcomed.filter((x) => x.phone === ph).length;
  ok(wn('0722000001') === 1, 'a plain lead gets her new-lead message');
  ok(wn('0722000002') === 1, 'a lead cut before her message gets it when taken again (' + wn('0722000002') + ')');
  ok(wn('0722000003') === 1, 'a lead cut while saving gets it once finished');
  ok(welcomed.some((x) => x.phone === '0722000004' && x.source === 'facebook'), 'a lead typed at the desk who fills a form gets the form\'s message');
  ok(['0722000001', '0722000002', '0722000003'].every((ph) => ownerWa.some((x) => x.phone === ph && !x.again)) && ownerWa.some((x) => x.phone === '0722000004' && x.again), 'every lead goes to the owner\'s WhatsApp too (new and back)');
  // the machine's sale form (kind b2b, whatever its name): the owner's lead, no clinic message, no clinic team
  const fd = mem.get('data/fb-forms.json');
  fd.forms.FB2B = { name: 'Elysion Pro U · formular saloane', kind: 'b2b', questions: [], location: '' };
  mem.set('data/fb-forms.json', fd);
  mem.set('data/employees.json', [{ id: 'own1', role: 'admin', name: 'Owner' }, { id: 'mtm', role: 'manager', manages: ['Timișoara'] }]);
  pushed.length = 0;
  lead('L9', '0722000009', 'Salon Test', 'FB2B');
  t = await FL.processLeadgenEvent({ leadgen_id: 'L9', form_id: 'FB2B' }, 'tok');
  const l9 = leads().find((l) => l.phone === '0722000009');
  ok(!!l9 && /^Aparate/.test(l9.interest), 'a b2b form\'s lead is the machine\'s sale (' + (l9 && l9.interest) + ')');
  ok(wn('0722000009') === 0, 'no clinic message to the salon');
  const to9 = pushed.flatMap((x) => x.ids);
  ok(to9.includes('own1') && to9.includes('admin') && !to9.includes('mtm') && ownerWa.some((x) => x.phone === '0722000009'), 'the owner hears (push and WhatsApp), not the clinic\'s manager');

  console.log(bad ? bad + ' FAIL' : 'all ok');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
