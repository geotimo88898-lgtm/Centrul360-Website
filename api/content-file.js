// GET /api/content-file?i=<item id>&n=<file name>: a file of Conținut (a reel, its clean video without music, a cover, a
// carousel photo), served to anyone with the link, because Instagram and Facebook fetch them by URL to post them
// (api/_lib/content-post.js). The ids are random UUIDs and the files are posts meant for the public anyway. Range
// requests for the video (a player seeks, Meta may fetch in pieces); HEAD gives the size. &dl=1 (De postat, when the
// phone can't share a file): saved as a download, named &as=<name> when it is a plain file name.
// GET ?i=<item id>&att=<file>: a file of reference the owner attached to a change request (Content → Transit, „De
// refăcut”: a photo, a video, a song), at content/<id>/notes/<file>. Private: only an admin's session or the producer's
// key (Authorization: Bearer, as api/content-intake.js) gets it.
// GET ?s=<filming request id>&f=<file>: a clip the team uploaded for a filming request (Content → Filmări, „Încarcă”:
// <shot>-<random>.<ext>, a phone's .mov / .mp4 / photo) or a shot's reference picture (ref-<shot>.<ext>), at
// content/shoots/<id>/<file> (api/_lib/content-shoots.js). Private, the same way: an admin's session or the producer's key.
// The private ones check the session against the roster (an account set inactive, a password changed since, a role
// changed in Echipa: no file), as every admin page does. A file goes at the reader's pace (a clip is up to 500 MB): on
// Cloudflare the store's own stream is the answer (cf/node-adapter.js sendStream), never held whole in memory.

const C = require('./_lib/content');

const TYPES = { mp4: 'video/mp4', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png' };
const allowed = async (req) => C.fromProducer(req) || !!(await require('./_lib/auth').adminSession(req));

// "bytes=a-b", "bytes=a-", "bytes=-n" → [from, to] within size; null: no range; false: can't be served
function range(h, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(h || '').trim());
  if (!m) return null;
  if (m[1] === '' && m[2] === '') return false;
  let from, to;
  if (m[1] === '') { const n = Number(m[2]); if (!n) return false; from = Math.max(0, size - n); to = size - 1; }
  else { from = Number(m[1]); to = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (from >= size || to < from) return false;
  return [from, to];
}

module.exports = async (req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); res.status(405).json({ error: 'method_not_allowed' }); return; }
  const q = req.query || {};
  // a filming request's file: private, like a change request's
  const shoot = q.s != null ? String(q.s) : '';
  const SH = shoot ? require('./_lib/content-shoots') : null;
  const id = shoot || String(q.i || ''), att = shoot ? String(q.f || '') : q.att != null ? String(q.att) : '';
  const name = att || String(q.n || '');
  if (!C.isId(id) || !(shoot ? SH.isFile(att) || SH.isRef(att) : att ? C.isAtt(att) : C.isName(name))) { res.status(400).json({ error: 'invalid_path' }); return; }
  if (att && !(await allowed(req))) { res.setHeader('Cache-Control', 'no-store'); res.status(401).json({ error: 'unauthorized' }); return; }
  const path = shoot ? SH.pathOf(id, att) : att ? C.attPath(id, att) : C.pathOf(id, name);
  const blob = require('@vercel/blob');
  let meta = null;
  try { meta = await blob.head(path); } catch (e) { meta = null; }
  if (!meta || !meta.size) { res.status(404).json({ error: 'not_found' }); return; }
  const size = meta.size;
  const ext = name.split('.').pop().toLowerCase();
  res.setHeader('Content-Type', (shoot ? SH.TYPES[ext] : att ? C.ATT_TYPES[ext] : TYPES[ext]) || 'application/octet-stream');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (att) { res.setHeader('Cache-Control', 'private, max-age=3600'); res.setHeader('Content-Disposition', (q.dl ? 'attachment' : 'inline') + '; filename="' + att + '"'); }
  else { res.setHeader('Cache-Control', 'public, max-age=86400'); res.setHeader('Access-Control-Allow-Origin', '*'); }
  if (q.dl && !att) {
    const as = String(q.as || '');
    const file = /^[\w-]{1,80}\.(mp4|jpe?g|png)$/i.test(as) && as.split('.').pop().toLowerCase() === ext ? as : name;
    res.setHeader('Content-Disposition', 'attachment; filename="' + file + '"');
  }
  if (meta.etag) res.setHeader('ETag', meta.etag);
  const r = range(req.headers && (req.headers.range || req.headers.Range), size);
  if (r === false) { res.setHeader('Content-Range', 'bytes */' + size); res.status(416).end(); return; }
  const [from, to] = r || [0, size - 1];
  res.setHeader('Content-Length', String(to - from + 1));
  if (r) res.setHeader('Content-Range', 'bytes ' + from + '-' + to + '/' + size);
  res.statusCode = r ? 206 : 200;
  if (req.method === 'HEAD') { res.end(); return; }
  const got = await blob.get(path, r ? { access: 'private', useCache: false, headers: { range: 'bytes=' + from + '-' + to } } : { access: 'private', useCache: false }).catch(() => null);
  if (!got || !got.stream) { res.removeHeader('Content-Length'); res.removeHeader('Content-Range'); res.status(404).json({ error: 'not_found' }); return; }
  if (typeof res.sendStream === 'function' && typeof got.stream.getReader === 'function') { res.sendStream(got.stream); return; }
  // Node (the QA harness): a write waits while the socket is full
  for await (const chunk of got.stream) {
    if (res.write(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)) === false) await new Promise((ok) => { const go = () => { res.off('drain', go); res.off('close', go); ok(); }; res.on('drain', go); res.on('close', go); });
    if (res.destroyed) break;
  }
  res.end();
};
module.exports.range = range;
