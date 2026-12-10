// Once (10.12, ~12:00): the ad account is unsettled (a payment that did not go through), so Meta stopped delivering the ads
// this morning. George is told once, as „ADS ACTION NEEDED” (the same alert as api/ads-publish.js notify).
const { readJSON, writeJSON } = require('./store');
const KEY = 'data/ads-alert-1012-once.json';
async function run() {
  if (((await readJSON(KEY, {})) || {}).done) return { skipped: true };
  const N = require('./notify');
  const ids = ['admin'].concat(await N.ownerIds({ readJSON }));
  const text = 'Contul de reclame are o plată neachitată, așa că Meta a oprit reclamele de azi dimineață. Intră în Meta → Facturare și plătește soldul (sau schimbă cardul); reclamele pornesc singure după plată.';
  await N.notifyMany({ readJSON, writeJSON }, ids, { kind: 'alert', tone: 'warn', title: 'ADS ACTION NEEDED', text, go: 'reclame', ownerPush: true, tag: 'ads-claude-unsettled-1012' });
  await writeJSON(KEY, { done: true, at: new Date().toISOString() });
  return { done: true };
}
module.exports = { run, KEY };
