// Once (George 9.12 night: „2 hook-uri la început, alea în care trebuie să-mi zic și prenumele, alea șterge-le”): the two
// openings „Bună, sunt [prenumele] de la Centrul360 din …” (I2-TM, I2-AR) leave the list „Locul 1 · Specialista ·
// începuturile”; only shots with no clip go. Run by the minute clock until done.
const { readJSON, writeJSON } = require('./store');
const KEY = 'data/shoot-0912-noname-once.json';

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  const made = ((await readJSON('data/shoot-0912-once.json', {})) || {}).made || {};
  const id = Object.entries(made).find(([idea]) => /începuturile/.test(idea));
  if (!id) return { skipped: true, why: 'no list' };
  let gone = 0;
  await require('./content').updateKey('data/content/shoots.json', (l) => {
    const sh = l.find((x) => x.id === id[1]); if (!sh) return;
    const keep = (sh.shots || []).filter((y) => !(/^I2-(TM|AR)\b/.test(String(y.what)) && /prenumele/.test(String(y.say)) && !(y.files || []).length));
    gone = (sh.shots || []).length - keep.length; sh.shots = keep;
  });
  await writeJSON(KEY, { done: true, at: new Date().toISOString(), gone });
  return { done: true, gone };
}
module.exports = { run, KEY };
