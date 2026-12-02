// Încărcarea fișierelor mari din portal pe Cloudflare (servit la /vendor/blob-upload.js doar acolo; pe Vercel rămâne
// biblioteca Vercel). Aceeași interfață: window.C360BlobUpload.upload(cale, fișier, { handleUploadUrl, contentType,
// onUploadProgress }). Fișierul pleacă pe bucăți de 8 MB la aceeași adresă a portalului, care le scrie în R2.
(function () {
  var PART = 8 * 1024 * 1024;
  function url(base, extra) { return base + (base.indexOf("?") >= 0 ? "&" : "?") + extra; }
  async function call(u, body, raw) {
    var r = await fetch(u, { method: "POST", credentials: "same-origin", headers: { "content-type": raw ? "application/octet-stream" : "application/json" }, body: raw ? body : JSON.stringify(body) });
    var j = null;
    try { j = await r.json(); } catch (e) { j = null; }
    if (!r.ok) { var err = new Error((j && (j.message || j.error)) || "upload_failed"); err.code = j && j.error; err.status = r.status; throw err; }
    return j;
  }
  // a part that didn't go (the phone changed networks, a busy moment) is sent again, a little later each time (1, 2, 4 s),
  // before the whole upload is given up: the store keeps the last copy of a part number. Not when it can't help: a file
  // too big, a path refused, a session gone.
  async function part(u, chunk) {
    for (var i = 0; ; i++) {
      try { return await call(u, chunk, true); }
      catch (e) {
        if (i >= 3 || e.code === "too_large" || e.code === "invalid_path" || e.status === 401 || e.status === 403) throw e;
        await new Promise(function (ok) { setTimeout(ok, 1000 * Math.pow(2, i)); });
      }
    }
  }
  async function upload(pathname, file, opts) {
    opts = opts || {};
    var base = opts.handleUploadUrl;
    var type = opts.contentType || file.type || "application/octet-stream";
    var start = await call(base, { type: "blob.r2-start", pathname: pathname, contentType: type, size: file.size, clientPayload: opts.clientPayload || null });
    var size = start.partSize || PART, parts = [], done = 0;
    try {
      for (var n = 1, off = 0; off < file.size || n === 1; n++, off += size) {
        var chunk = file.slice(off, Math.min(file.size, off + size));
        var p = await part(url(base, "r2part=" + n + "&key=" + encodeURIComponent(start.key) + "&uploadId=" + encodeURIComponent(start.uploadId)), chunk);
        parts.push({ partNumber: p.partNumber, etag: p.etag });
        done += chunk.size;
        if (opts.onUploadProgress) try { opts.onUploadProgress({ loaded: done, total: file.size, percentage: file.size ? (done / file.size) * 100 : 100 }); } catch (e) { /* doar afișare */ }
        if (off + size >= file.size) break;
      }
      await call(base, { type: "blob.r2-complete", pathname: start.key, uploadId: start.uploadId, parts: parts });
    } catch (e) {
      call(base, { type: "blob.r2-abort", pathname: start.key, uploadId: start.uploadId }).catch(function () {});
      throw e;
    }
    return { pathname: start.key, url: "r2://" + start.key, contentType: type };
  }
  window.C360BlobUpload = { upload: upload };
})();
