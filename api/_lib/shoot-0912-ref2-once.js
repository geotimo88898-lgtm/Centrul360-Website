// Once (George 9.12: „nu vreau cazuri împărțite în 4… doar în 2, să avem clar un singur before și un singur after”): the four
// cases whose picture had four panels (two angles) get on their tablet shots the same real picture cut to one angle, the
// before on the left and the after on the right (brand_asset/catalog/doua/). Run by the minute clock until done.
const { readJSON, writeJSON } = require('./store');
const KEY = 'data/shoot-0912-ref2-once.json';
const SITE = 'https://www.centrul360.com/brand_asset/catalog/doua/';
const TWO = new Set(['cazul-03-hifu-gusa-tm.webp', 'cazul-07-hifu-full-face-arad.webp', 'cazul-10-liposonix-abdomen-profil.webp', 'cazul-14-liposonix-abdomen-total-arad.webp']);

async function run() {
  const st = (await readJSON(KEY, {})) || {};
  if (st.done) return { skipped: true };
  const T = require('./shoot-0912-text-once');
  if (!((await readJSON(T.KEY, {})) || {}).done) return { skipped: true, why: 'the texts first' };
  const made = ((await readJSON('data/shoot-0912-once.json', {})) || {}).made || {};
  const S = require('./content-shoots');
  const shoots = (await readJSON('data/content/shoots.json', [])) || [];
  const todo = [];
  for (const [idea, id] of Object.entries(made)) {
    const sh = shoots.find((x) => x.id === id); if (!sh || !T.PLAN[idea]) continue;
    const pic = new Map(T.PLAN[idea].filter((d) => d.pic && TWO.has(d.pic)).map((d) => [d.code, d.pic]));
    for (const y of sh.shots || []) { const p = pic.get(T.codeOf(y.what)); if (p) todo.push({ id, shot: y.id, pic: p }); }
  }
  const cache = new Map(); let n = 0, bad = 0;
  for (const r of todo) {
    try {
      let buf = cache.get(r.pic);
      if (!buf) { const res = await fetch(SITE + r.pic); if (!res.ok) throw new Error('HTTP ' + res.status); buf = Buffer.from(await res.arrayBuffer()); cache.set(r.pic, buf); }
      await S.setRef(r.id, r.shot, 'image/webp', buf); n++;
    } catch (e) { bad++; console.error('shoot ref2', r.pic, e.message); }
  }
  if (bad) return { done: false, n, bad };
  await writeJSON(KEY, { done: true, at: new Date().toISOString(), n });
  return { done: true, n };
}

module.exports = { run, KEY };
