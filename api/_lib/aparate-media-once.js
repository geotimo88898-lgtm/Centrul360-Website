// 6.12, George: nothing for the device (the laser sold to salons in the EU) on the public website: its ad pictures and its
// WhatsApp video live in the admin's private store, under aparate/media/. Once: copied there from where they were put first
// (brand_asset/ads, removed from the site right after), each checked by its size; a manifest says what is there
const { readJSON, writeJSON, writeBinary, readBinary } = require('./store');
const FILES = [
  ['ely-eu-1.jpg', 'image/jpeg'], ['ely-eu-2.jpg', 'image/jpeg'], ['ely-eu-3.jpg', 'image/jpeg'], ['ely-eu-4.jpg', 'image/jpeg'],
  ['ely-eu-5.jpg', 'image/jpeg'], ['ely-eu-6.jpg', 'image/jpeg'], ['elysion-working.mp4', 'video/mp4'],
];
const BASES = ['https://www.centrul360.com/brand_asset/ads/', 'https://raw.githubusercontent.com/geotimo88898-lgtm/centrul360-website/f6026473/brand_asset/ads/'];
const MANIFEST = 'aparate/media/manifest.json';

async function run() {
  const m = await readJSON(MANIFEST, { files: {} });
  m.files = m.files || {};
  let changed = false;
  for (const [name, type] of FILES) {
    if (m.files[name] && m.files[name].bytes > 10000) continue;
    for (const base of BASES) {
      try {
        const r = await fetch(base + name);
        if (!r.ok) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length < 10000) continue;
        await writeBinary('aparate/media/' + name, buf, type);
        const back = await readBinary('aparate/media/' + name);
        if (!back || back.length !== buf.length) continue;
        m.files[name] = { bytes: buf.length, type, at: new Date().toISOString() };
        changed = true;
        break;
      } catch (e) { console.error('aparate-media-once:', name, e.message); }
    }
  }
  if (changed) await writeJSON(MANIFEST, m);
  return m;
}

// a picture or the video by its name: the private store
async function read(name) { const b = await readBinary('aparate/media/' + name); return b && b.length ? b : null; }

module.exports = { run, read, MANIFEST };
