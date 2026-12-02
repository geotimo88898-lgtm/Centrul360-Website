// Local harness for qa/: the repo's api/*.js on a plain Node server (Vercel Blob mocked on the folder qa/.data, no outbound network), the portal's static files.
//   node qa/seed.cjs && node qa/server.cjs      then open http://127.0.0.1:8787 (PORT=... for another port)
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto'), Module = require('module');
const REPO = process.env.REPO || path.join(__dirname, '..');
const DATA = process.env.DATA || path.join(__dirname, '.data');
process.env.PORTAL_SECRET = process.env.PORTAL_SECRET || 'dev-secret-only-local';
fs.mkdirSync(DATA, { recursive: true });
const fileOf = (p) => path.join(DATA, p.replace(/\//g, '__'));
const etagOf = (buf) => '"' + crypto.createHash('md5').update(buf).digest('hex') + '"';
class BlobNotFoundError extends Error { constructor() { super('not found'); this.name = 'BlobNotFoundError'; } }
class BlobPreconditionFailedError extends Error { constructor() { super('precondition failed'); this.name = 'BlobPreconditionFailedError'; } }
const blob = {
  async put(p, body, o) {
    const f = fileOf(p), buf = Buffer.isBuffer(body) ? body : Buffer.from(typeof body === 'string' ? body : body instanceof Uint8Array ? body : String(body));
    if (o && o.ifMatch && fs.existsSync(f) && etagOf(fs.readFileSync(f)) !== o.ifMatch) throw new BlobPreconditionFailedError();
    if (o && o.allowOverwrite === false && fs.existsSync(f)) throw new Error('already exists');
    fs.writeFileSync(f, buf);
    return { pathname: p, url: 'http://blob/' + p, etag: etagOf(buf) };
  },
  async get(p, o) {
    const f = fileOf(p);
    if (!fs.existsSync(f)) return null;
    const buf = fs.readFileSync(f), etag = etagOf(buf);
    if (o && o.ifNoneMatch && o.ifNoneMatch === etag) return { statusCode: 304 };
    const { Readable } = require('stream');
    return { statusCode: 200, stream: Readable.from([buf]), blob: { etag, size: buf.length, pathname: p } };
  },
  async head(p) { const f = fileOf(p); if (!fs.existsSync(f)) throw new BlobNotFoundError(); const buf = fs.readFileSync(f); return { size: buf.length, etag: etagOf(buf), pathname: p }; },
  async del(p) { [].concat(p).forEach((x) => { try { fs.unlinkSync(fileOf(x)); } catch (e) {} }); },
  // the files under a prefix (the campaigns' marks: fc360/ev/..., cardblast/ev/...), with the file's time as uploadedAt
  async list(o) {
    const pre = (o && o.prefix) || '', enc = pre.replace(/\//g, '__');
    if (!pre) return { blobs: [], hasMore: false };
    const blobs = fs.readdirSync(DATA).filter((n) => n.startsWith(enc)).map((n) => { const st = fs.statSync(path.join(DATA, n)); return { pathname: pre + n.slice(enc.length), size: st.size, uploadedAt: st.mtime, url: 'http://blob/' + n }; });
    return { blobs, hasMore: false };
  },
  BlobNotFoundError, BlobPreconditionFailedError,
};
// the portal's big uploads (a change request's files, Filmări's clips, the Academy's videos) as on Cloudflare: the
// browser half is cf/blob-upload-r2.js (served at /vendor/blob-upload.js, as the Worker's build does), this half keeps
// cf/blob-client-r2.js's protocol (start, parts of 8 MB, complete, abort) and writes the file into the data folder
const PART = 8 * 1024 * 1024, ups = new Map();
const blobClient = {
  async handleUpload({ body, request, onBeforeGenerateToken }) {
    const q = (request && request.query) || {};
    if (q.r2part) {
      const key = String(q.key || ''), up = ups.get(String(q.uploadId || '')), n = Number(q.r2part);
      if (!up || up.key !== key || !(n >= 1 && n <= 10000)) throw new Error('invalid_part');
      const rules = (await onBeforeGenerateToken(key, null, true)) || {};
      if (rules.maximumSizeInBytes && (n - 1) * PART >= rules.maximumSizeInBytes) throw new Error('too_large');
      const data = Buffer.isBuffer(body) ? body : Buffer.from(body || '');
      up.parts.set(n, data);
      return { type: 'blob.r2-part', partNumber: n, etag: etagOf(data) };
    }
    const b = body || {}, key = String(b.pathname || '');
    if (!key) throw new Error('invalid_path');
    const rules = (await onBeforeGenerateToken(key, b.clientPayload || null, true)) || {};
    if (b.type === 'blob.r2-start') {
      if (rules.maximumSizeInBytes && Number(b.size) > rules.maximumSizeInBytes) throw new Error('too_large');
      if (rules.allowedContentTypes && rules.allowedContentTypes.length && !rules.allowedContentTypes.includes(String(b.contentType || ''))) throw new Error('content_type_not_allowed');
      if (rules.allowOverwrite === false && fs.existsSync(fileOf(key))) throw new Error('already_exists');
      const uploadId = crypto.randomUUID();
      ups.set(uploadId, { key, parts: new Map() });
      return { type: 'blob.r2-started', uploadId, key, partSize: PART };
    }
    if (b.type === 'blob.r2-complete') {
      const up = ups.get(String(b.uploadId || ''));
      if (!up || up.key !== key) throw new Error('invalid_upload');
      const order = (Array.isArray(b.parts) ? b.parts : []).map((p) => Number(p.partNumber)).sort((x, y) => x - y);
      fs.writeFileSync(fileOf(key), Buffer.concat(order.map((n) => up.parts.get(n) || Buffer.alloc(0))));
      ups.delete(String(b.uploadId));
      return { type: 'blob.r2-completed', pathname: key };
    }
    if (b.type === 'blob.r2-abort') { ups.delete(String(b.uploadId || '')); return { type: 'blob.r2-aborted' }; }
    throw new Error('invalid_request');
  },
};
const origLoad = Module._load;
Module._load = function (req, parent, isMain) {
  if (req === '@vercel/blob') return blob;
  if (req === '@vercel/blob/client') return blobClient;
  if (req === 'web-push') return { setVapidDetails() {}, sendNotification: async () => ({}), generateVAPIDKeys: () => ({ publicKey: 'x', privateKey: 'y' }) };
  return origLoad.apply(this, arguments);
};
// no outbound network from the API in the harness; the site's own files (brand_asset/…, as ads-once.js asks GitHub or the
// site for an ad's picture) come from this repository, as Cloudflare's asset server gives them (an ETag, the length, HEAD)
const realFetch = global.fetch;
global.fetch = async (u, o) => {
  const s = String(u && u.url || u);
  if (/^http:\/\/127\.0\.0\.1/.test(s)) return realFetch(u, o);
  const own = s.match(/^https:\/\/(?:www\.centrul360\.com|raw\.githubusercontent\.com\/[\w.-]+\/[\w.-]+\/main)\/(brand_asset\/[\w./-]+)$/);
  const file = own && path.join(REPO, decodeURIComponent(own[1]));
  if (file && file.startsWith(path.join(REPO, 'brand_asset')) && fs.existsSync(file)) {
    const st = fs.statSync(file), head = String((o && o.method) || (u && u.method) || 'GET').toUpperCase() === 'HEAD';
    const headers = { etag: '"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"', 'content-length': String(st.size) };
    return new Response(head ? null : fs.readFileSync(file), { status: 200, headers });
  }
  throw new Error('offline harness: ' + s.slice(0, 60));
};
// Transit reclame (api/_lib/ads-transit.js): the seed's made-up ad jobs (qa/seed.cjs, qa-ads-jobs.json) join ads-once's list
// in this harness only, and making an ad never reaches Meta: a publish, a video, a budget or a switch is written down in
// qa-meta-calls.json and answered with made-up ids
const QA_JOBS = path.join(DATA, 'qa-ads-jobs.json');
if (fs.existsSync(QA_JOBS)) {
  try {
    require(path.join(REPO, 'api/_lib/ads-once.js')).JOBS.push(...JSON.parse(fs.readFileSync(QA_JOBS, 'utf8')));
    const M = require(path.join(REPO, 'api/_lib/meta-ads.js')), calls = path.join(DATA, 'qa-meta-calls.json');
    const note = (x) => { const l = fs.existsSync(calls) ? JSON.parse(fs.readFileSync(calls, 'utf8')) : []; l.push(Object.assign({ at: new Date().toISOString() }, x)); fs.writeFileSync(calls, JSON.stringify(l)); return l.length; };
    M.publish = async (conn, media, s) => { const n = note({ fn: 'publish', campaign: s.campaignName, adset: s.adsetId || s.adsetName, ad: s.adName, budget: s.budget, city: s.city, formId: s.formId, link: s.link, video: !!media.videoId, picture: !!media.base64 });
      return { campaignId: s.adsetId ? '' : String(91000000 + n), adsetId: s.adsetId || String(92000000 + n), adId: String(93000000 + n), started: true }; }; // (ids of digits, as Meta's: the next ad joins its ad set)
    M.videoUpload = async (conn, url) => { note({ fn: 'videoUpload', url }); return { videoId: 'qa-v' + Date.now() }; };
    M.act = async (conn, a) => { note({ fn: 'act', action: a.action, id: a.id, status: a.status, daily: a.daily }); return { ok: true }; };
    M.budgetOf = async (conn, id) => ({ id: 'qa-b' + id, daily: 50 });
  } catch (e) { console.error('qa transit jobs:', e.message); }
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.woff2': 'font/woff2' };
function wrapRes(res) {
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (o) => { if (!res.getHeader('content-type')) res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(o)); return res; };
  res.send = (b) => { if (b && typeof b === 'object' && !Buffer.isBuffer(b)) return res.json(b); res.end(b); return res; };
  return res;
}
const log = [];
http.createServer(async (req, res) => {
  wrapRes(res);
  const u = new URL(req.url, 'http://localhost');
  try {
    if (u.pathname.startsWith('/api/')) {
      const name = u.pathname.slice(5).replace(/\/$/, '');
      const file = path.join(REPO, 'api', name + '.js');
      if (!/^[\w-]+$/.test(name) || !fs.existsSync(file)) { res.status(404).json({ error: 'no_api' }); return; }
      const chunks = []; for await (const c of req) chunks.push(c);
      const buf = Buffer.concat(chunks), ct = req.headers['content-type'] || '', raw = buf.toString('utf8');
      // raw bytes stay bytes (an upload's part, a file the producer hands in), as the Worker's adapter gives them
      req.body = /octet-stream|^(video|image|audio)\//.test(ct) ? buf : raw && /json/.test(ct) ? JSON.parse(raw) : raw || undefined;
      req.query = Object.fromEntries(u.searchParams);
      const h = require(file);
      await (h.default || h)(req, res);
      log.push(req.method + ' ' + u.pathname + ' ' + (req.body && req.body.action || '') + ' ' + res.statusCode);
      if (res.statusCode >= 500) console.log('500', u.pathname, req.body && req.body.action);
      return;
    }
    let p = u.pathname === '/' ? '/portal.html' : u.pathname;
    if (p === '/login') p = '/portal-login.html';
    // the uploader the Worker serves (cf/build.mjs copies cf/blob-upload-r2.js there)
    if (p === '/vendor/blob-upload.js') p = '/cf/blob-upload-r2.js';
    const f = path.join(REPO, decodeURIComponent(p));
    if (!f.startsWith(REPO) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; res.end('nf'); return; }
    res.setHeader('Content-Type', MIME[path.extname(f)] || 'application/octet-stream');
    res.end(fs.readFileSync(f));
  } catch (e) { console.error('ERR', u.pathname, e.stack); if (!res.headersSent) res.status(500).json({ error: String(e.message) }); }
}).listen(Number(process.env.PORT || 8787), '127.0.0.1', () => console.log('dev on', process.env.PORT || 8787));
process.on('unhandledRejection', (e) => console.error('UNHANDLED', e && e.stack));
