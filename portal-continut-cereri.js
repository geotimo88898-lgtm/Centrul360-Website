// Centrul360 portal, Content: „Filmări” and „Cere content” (the owner, 2.12), drawn inside portal-continut.js.
//  - „Cere content” (the big button in Content's header, and in an empty Transit): what (Reel-uri, Video, Poze), how
//    many, about what (optional) → a request for the producer (api/_lib/content-requests.js). Under Transit, „Cerute”:
//    each request with its state (Cerut, În lucru, În Transit, Gata); one nobody started yet can be taken back.
//  - „Filmări” (#continut/filmari; the push of a new one opens #continut/filmari~<id>): a card per filming request Claude
//    made: the idea in one line, the tip, the shots as a checklist (what to film, how long, vertical or horizontal, what
//    is said, the reference picture: a tap makes it big in place), a big „Încarcă” under each shot (the phone's videos
//    or photos, up to 500 MB each, in parts, straight to the store; a bigger one by link). Every shot uploaded: „Gata de
//    montat”, the files wait there for the edit (api/_lib/content-shoots.js); then „Se montează”, „În Transit”, „Gata”.
// An upload keeps going while the page changes tab or section; closing the page asks first. Every „Încarcă” opens the
// panel's one file input (outside what is drawn again, so a pick in progress survives any repaint); an upload done
// draws only its card again, and a link being typed keeps its text. A clip uploaded but not saved (the network) is saved
// again from its row, never uploaded twice; a shot takes at most 20 clips.
(function () {
  'use strict';
  const K = window.K;
  if (!K) return;
  const { esc, icon } = K;
  let ctx = null;
  const still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the marks the kit doesn't have
  const IC = {
    up: '<path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 20h14"/>',
    reel: '<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10.5 9.3v5.4l4.2-2.7z"/>',
    cam: '<path d="m16 10.2 5-3v9.6l-5-3"/><rect x="2.5" y="6" width="13.5" height="12" rx="2.5"/>',
    vert: '<rect x="7.5" y="2.5" width="9" height="19" rx="2.3"/>',
    horz: '<rect x="2.5" y="7.5" width="19" height="9" rx="2.3"/>',
  };
  const ic = (n) => '<svg class="k-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + IC[n] + '</svg>';
  const pl = (n, one, many) => (n === 1 ? '1 ' + one : n + (n % 100 >= 20 ? ' de ' : ' ') + many);
  const mb = (n) => (n >= 1e9 ? (Math.round(n / 1e8) / 10).toLocaleString('ro-RO') + ' GB' : n >= 1e6 ? Math.round(n / 1e6) + ' MB' : Math.max(1, Math.round((n || 0) / 1e3)) + ' KB');
  // the server's links are absolute (the producer fetches them); the page asks its own origin
  const rel = (u) => String(u || '').replace(/^https?:\/\/[^/]+/, '');
  function ago(iso) {
    const ms = Date.now() - (Date.parse(iso) || Date.now()), m = Math.round(ms / 60e3);
    if (m < 60) return m <= 1 ? 'acum' : 'acum ' + m + ' min';
    const h = Math.round(m / 60);
    if (h < 24) return 'acum ' + pl(h, 'oră', 'ore');
    const d = new Date(iso);
    return d.getDate() + '.' + String(d.getMonth() + 1).padStart(2, '0');
  }

  // ------------------------------------------------------------------ Cere content
  const ASK = { reel: ['reel', 'reel-uri', 'Reel-uri', 'reel'], video: ['video', 'video-uri', 'Video', 'cam'], poze: ['poză', 'poze', 'Poze', 'image'] };
  const ASK_ST = { cerut: ['Cerut', ''], lucru: ['În lucru', 'is-info'], transit: ['În Transit', 'is-warn'], gata: ['Gata', 'is-good'] };
  const kIc = (k) => (k === 'poze' ? icon('image') : ic((ASK[k] || ASK.reel)[3]));
  const askButton = () => '<button type="button" class="k-btn is-primary cn-ask-b" data-ctask>' + icon('sparkles') + '<span>Cere content</span></button>';
  // a request the producer closed with fewer than he asked for reads „Închisă · 1 din 3”, never a „Gata” check; the
  // producer's note (why) under it, in quotes
  function askRow(r) {
    const k = ASK[r.kind] || ASK.reel, short = r.state === 'gata' && r.short, s = short ? ['Închisă', ''] : ASK_ST[r.state] || ASK_ST.cerut;
    const more = r.state === 'transit' && r.waiting ? ' · ' + r.waiting : (r.state === 'lucru' && r.made) || short ? ' · ' + (r.made || 0) + ' din ' + r.count : '';
    return '<div class="cn-ask is-' + esc(r.state) + '"><span class="cn-ask-ic">' + kIc(r.kind) + '</span><span class="cn-main"><b>' + esc(pl(r.count, k[0], k[1])) + '</b>' +
      (r.about ? '<small>' + esc(r.about) + '</small>' : '') + (r.note ? '<small>„' + esc(r.note) + '”</small>' : '') + '</span><span class="k-tag ' + s[1] + '">' + (r.state === 'gata' && !short ? icon('check') : '') + esc(s[0] + more) + '</span>' +
      (r.state === 'cerut' ? '<button type="button" class="k-icon-btn cn-ask-x" data-ctask-x="' + esc(r.id) + '" aria-label="Anulează cererea">' + icon('x') + '</button>' : '') + '</div>';
  }
  // „Cerute”, under Transit: what he asked for and where it is
  function asks() {
    const list = (ctx && ctx.data() && ctx.data().requests) || [];
    return '<div data-ctasks>' + (list.length ? '<section class="cn-sec cn-asks"><h3>Cerute</h3><div class="cn-list">' + list.map(askRow).join('') + '</div></section>' : '') + '</div>';
  }
  function paintAsks() { const h = ctx && ctx.panel.querySelector('[data-ctasks]'); if (h) h.outerHTML = asks(); }
  function openAsk(from) {
    const D = { kind: 'reel', count: 3, about: '' };
    const body = '<div class="cn-askf">' +
      '<div class="cn-askf-r"><small>Ce</small><div class="cn-askf-k" role="radiogroup" aria-label="Ce">' + ['reel', 'video', 'poze'].map((k) =>
        '<button type="button" role="radio" aria-checked="' + (D.kind === k) + '" class="' + (D.kind === k ? 'is-on' : '') + '" data-askk="' + k + '">' + kIc(k) + '<span>' + ASK[k][2] + '</span></button>').join('') + '</div></div>' +
      '<div class="cn-askf-r"><small>Câte</small><div class="cn-askf-n"><button type="button" class="k-icon-btn" data-askn="-1" aria-label="Mai puține">' + icon('minus') + '</button>' +
      '<b data-askv aria-live="polite">' + D.count + '</b><button type="button" class="k-icon-btn" data-askn="1" aria-label="Mai multe">' + icon('plus') + '</button></div></div>' +
      '<label class="cn-askf-r"><small>Despre ce <i>(opțional)</i></small><textarea data-aska rows="3" maxlength="300" placeholder="Ex.: HIFU pe gușă, înainte de sărbători"></textarea></label></div>';
    const foot = '<button type="button" class="k-btn is-ghost" data-k-close2>Renunță</button><span class="k-grow"></span><button type="button" class="k-btn is-primary is-lg" data-asksend>' + icon('sparkles') + 'Cere</button>';
    return K.drawer({
      title: 'Cere content', icon: 'sparkles', width: 460, from, body, footer: foot, focus: false,
      onMount(el, h) {
        el.addEventListener('input', (e) => { if (e.target.matches('[data-aska]')) D.about = e.target.value; });
        el.addEventListener('click', async (e) => {
          if (e.target.closest('[data-k-close2]')) return h.close();
          const kb = e.target.closest('[data-askk]');
          if (kb) { D.kind = kb.dataset.askk; el.querySelectorAll('[data-askk]').forEach((b) => { const on = b === kb; b.classList.toggle('is-on', on); b.setAttribute('aria-checked', String(on)); }); return; }
          const nb = e.target.closest('[data-askn]');
          if (nb) {
            D.count = Math.max(1, Math.min(10, D.count + Number(nb.dataset.askn)));
            el.querySelector('[data-askv]').textContent = D.count;
            el.querySelectorAll('[data-askn]').forEach((b) => { b.disabled = Number(b.dataset.askn) < 0 ? D.count <= 1 : D.count >= 10; });
            return;
          }
          const s = e.target.closest('[data-asksend]'); if (!s) return;
          s.disabled = true;
          try {
            const r = await ctx.api({ action: 'ask', kind: D.kind, count: D.count, about: D.about.trim() });
            h.close();
            ctx.apply(r);
            K.ui().toast('Cerut. Îl urmărești în Transit, la „Cerute”.', 'success');
          } catch (err) { K.ui().toast(K.errText(err, 'Nu am putut trimite cererea.'), 'error'); }
          finally { if (s.isConnected) s.disabled = false; }
        });
        const first = el.querySelector('[data-askk].is-on'); if (first) setTimeout(() => first.focus({ preventScroll: true }), 300);
      },
    });
  }
  async function cancelAsk(btn, id) {
    if (!(await K.ui().confirm({ title: 'Anulezi cererea?', message: 'Nu se mai face.', confirmText: 'Anulează cererea', danger: true }))) return;
    btn.disabled = true;
    try { ctx.apply(await ctx.api({ action: 'ask_cancel', id })); K.ui().toast('Cererea e anulată.', 'success'); }
    catch (err) { K.ui().toast(err && err.code === 'already_started' ? 'Am început-o deja: o vezi în curând în Transit.' : K.errText(err, 'Nu am putut anula.'), 'error'); }
    finally { if (btn.isConnected) btn.disabled = false; }
  }

  // ------------------------------------------------------------------ Filmări
  const SH_ST = { filmare: ['De filmat', 'is-warn'], de_montat: ['Gata de montat', 'is-good'], montaj: ['Se montează', 'is-info'], transit: ['În Transit', 'is-accent'], gata: ['Gata', 'is-good'] };
  const ORDER = ['filmare', 'de_montat', 'montaj', 'transit', 'gata'];
  const toFilm = (d) => ((d && d.shoots) || []).filter((s) => s.state === 'filmare').length;
  // the uploads in progress (per shot: shootId~shotId), the shots whose link field is open, the ones being saved
  const UPS = new Map(), LINK = new Set();
  let busy = 0;
  const FILE_MAX = 500 * 1024 * 1024, FILES = 20;
  const TYPES = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm', '3gp': 'video/3gpp', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', heic: 'image/heic', heif: 'image/heif', webp: 'image/webp' };
  const EXT = { 'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/x-m4v': 'm4v', 'video/webm': 'webm', 'video/3gpp': '3gp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/heic': 'heic', 'image/heif': 'heif', 'image/webp': 'webp' };
  const extOf = (f) => { const e = (/\.([a-z0-9]{2,5})$/i.exec(f.name || '') || [])[1]; const x = e && TYPES[e.toLowerCase()] ? e.toLowerCase() : EXT[String(f.type || '').toLowerCase()] || ''; return x === 'jpeg' ? 'jpg' : x; };
  const rid = () => { const a = new Uint8Array(12); (window.crypto || window.msCrypto).getRandomValues(a); return Array.from(a, (b) => (b % 36).toString(36)).join(''); };
  let blobLib = null;
  function uploader() {
    if (window.C360BlobUpload) return Promise.resolve(window.C360BlobUpload);
    if (!blobLib) blobLib = new Promise((ok, fail) => { const s = document.createElement('script'); s.src = '/vendor/blob-upload.js'; s.onload = () => ok(window.C360BlobUpload); s.onerror = () => { blobLib = null; fail(new Error('lib')); }; document.head.appendChild(s); });
    return blobLib;
  }
  window.addEventListener('beforeunload', (e) => { if (busy > 0) { e.preventDefault(); e.returnValue = ''; } });

  function shootsTab() {
    const d = ctx && ctx.data();
    const list = ((d && d.shoots) || []).slice().sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state) || String(b.at).localeCompare(String(a.at)));
    if (!list.length) return '<div class="cn-fm0"><span class="cn-fm0-ic">' + ic('cam') + '</span><b>Nimic de filmat acum</b><p>Când ceva iese mai bine filmat de voi, primiți o notificare și apare aici: ce filmați și cum.</p></div>';
    return '<div class="cn-fms">' + list.map(card).join('') + '</div>';
  }
  function card(s) {
    const st = SH_ST[s.state] || SH_ST.filmare, open = s.state === 'filmare' || s.state === 'de_montat';
    const head = '<header class="cn-fm-h"><span class="k-tag ' + st[1] + '">' + (s.state === 'de_montat' || s.state === 'gata' ? icon('check') : '') + esc(st[0]) + '</span>' +
      (s.state === 'filmare' ? '<span class="cn-fm-n"><b>' + s.done + '</b> din ' + s.total + '</span>' : '') + '<small>' + esc(ago(s.at)) + '</small></header>' +
      '<h3 class="cn-fm-t">' + esc(s.idea) + '</h3>' + (s.tip ? '<p class="cn-fm-tip">' + icon('info') + '<span>' + esc(s.tip) + '</span></p>' : '');
    const foot = s.state === 'de_montat' ? '<p class="cn-fm-f">' + icon('checkCircle') + '<span>Gata de montat. Montajul vine în Transit.</span></p>'
      : s.state === 'transit' ? '<button type="button" class="k-btn is-outline cn-fm-go" data-cttab-go="tr">' + icon('checkCircle') + 'Vezi în Transit' + icon('right') + '</button>' : '';
    return '<article class="cn-fm is-' + esc(s.state) + '" data-shoot="' + esc(s.id) + '">' + head + '<ol class="cn-fm-l">' + s.shots.map((x, i) => shot(s, x, i, open)).join('') + '</ol>' + foot + '</article>';
  }
  function shot(s, x, i, open) {
    const key = s.id + '~' + x.id, done = (x.files || []).length + (x.links || []).length > 0;
    // (George 9.12: „regie, replică, plus… minimalist”) the code and the place in the list on one quiet line, the direction
    // in grey, the line to say big, one + under it; a title „T18-1 · …” gives its code to the chip
    const m = /^([A-Z]\d{1,2}(?:-[A-Z0-9]{1,2})?) · ([\s\S]*)$/.exec(x.what || '');
    const code = m ? m[1] : '', regie = m ? m[2] : x.what;
    return '<li class="cn-shot' + (done ? ' is-done' : '') + '" data-shot="' + esc(key) + '">' +
      '<div class="cn-shot-head">' + (code ? '<span class="cn-shot-code">' + esc(code) + '</span>' : '') + '<span class="cn-shot-i">' + (i + 1) + ' / ' + s.shots.length + '</span>' +
      (done ? '<span class="cn-shot-ok">' + icon('check') + 'Filmat</span>' : '') + '</div>' +
      (x.ref ? '<button type="button" class="cn-shot-ref" data-shref aria-label="Cazul, mai mare" aria-expanded="false"><img src="' + esc(rel(x.ref)) + '" alt="Poza pentru filmarea ' + (i + 1) + '" loading="lazy"></button>' : '') +
      '<p class="cn-shot-w"><b>Regie</b>' + esc(regie) + '</p>' +
      (x.say ? '<p class="cn-shot-say">„' + esc(x.say) + '”</p>' : '') +
      '<ul class="cn-shfs" data-shups>' + filesHtml(s, x, key, open) + '</ul>' + (open ? upButton(key, done) + (LINK.has(key) ? linkPart(key) : '') : '') + '</li>';
  }
  // the big „Încarcă” while a shot has nothing; once it has a clip, a small „Încă un clip” (another take); a label for
  // the panel's one file input (attach), naming its shot
  // (George 9.12: „îmi deschide camera iPhone-ului și de acolo filmez… retake… upload”) „Filmează” opens the phone's camera
  // straight away (its own Retake / Use Video), „Din galerie” the pick as before; once a shot has a clip: „Filmează din nou”
  const upButton = (key, done) => '<div class="cn-shot-ups"><label for="cn-shcam" class="cn-shot-plus' + (done ? ' is-again' : '') + '" data-shup="' + esc(key) + '">' + icon('plus') + '<span>' + (done ? 'Încă o dată' : 'Filmează') + '</span></label>' +
    '<label for="cn-shpick" class="cn-shot-gal" data-shup="' + esc(key) + '">din galerie</label></div>';
  const linkPart = (key) => (LINK.has(key)
    ? '<form class="cn-shot-lk" data-shlink="' + esc(key) + '" autocomplete="off" novalidate><input type="url" name="link" inputmode="url" enterkeyhint="done" placeholder="Linkul (Drive, WeTransfer, iCloud)" aria-label="Linkul spre fișier"><button type="submit" class="k-btn is-outline">' + icon('plus') + 'Adaugă</button></form>'
    : '<button type="button" class="cn-shot-lb" data-shlinkon="' + esc(key) + '">' + icon('link') + 'Fișier prea mare? Pune un link</button>');
  function filesHtml(s, x, key, open) {
    const rm = (v, what) => (open ? '<button type="button" class="k-icon-btn" data-shrm="' + esc(v) + '" aria-label="Scoate ' + what + '">' + icon('x') + '</button>' : '');
    const reg = (x.files || []).map((f) => '<li class="cn-shf is-ok">' + (f.kind === 'image' ? icon('image') : icon('video')) + '<span class="cn-main"><b>' + esc(f.name) + '</b><small>' + esc(mb(f.size) + (f.by ? ' · ' + f.by : '')) + '</small></span>' + rm(f.n, 'clipul') + '</li>');
    const links = (x.links || []).map((l) => '<li class="cn-shf is-ok">' + icon('link') + '<span class="cn-main"><a href="' + esc(l.url) + '" target="_blank" rel="noopener">' + esc(l.url.replace(/^https?:\/\/(www\.)?/, '')) + '</a>' + (l.by ? '<small>' + esc(l.by) + '</small>' : '') + '</span>' + rm(l.url, 'linkul') + '</li>');
    const list = (UPS.get(key) || []).filter((u) => !u.gone);
    const ups = list.map((u) => '<li class="cn-shf ' + (u.err ? 'is-err' : 'is-up') + '">' + (u.kind === 'image' ? icon('image') : icon('video')) + '<span class="cn-main"><b>' + esc(u.name) + '</b><small>' +
      esc(u.err || (u.saving ? 'Se salvează…' : 'Se urcă… ' + Math.round(u.pct) + '% din ' + mb(u.size))) + '</small>' + (u.err ? '' : '<span class="cn-shf-pb"><i style="width:' + Math.min(100, u.pct).toFixed(1) + '%"></i></span>') + '</span>' +
      (u.err && u.retry ? '<button type="button" class="k-icon-btn" data-shupr="' + esc(u.id) + '" aria-label="Salvează din nou">' + icon('refresh') + '</button>' : '') +
      (u.err ? '<button type="button" class="k-icon-btn" data-shupx="' + esc(u.id) + '" aria-label="Scoate">' + icon('x') + '</button>' : '') + '</li>');
    const wait = list.some((u) => !u.err) ? '<li class="cn-shf-w">' + icon('info') + '<span>Nu închide pagina până se urcă.</span></li>' : '';
    return reg.concat(links, ups).join('') + wait;
  }
  // one shot's list (the progress), without touching the rest of the page
  function paintShot(key) {
    const li = ctx && ctx.panel.querySelector('[data-shot="' + key + '"]');
    const ul = li && li.querySelector('[data-shups]');
    const s = (ctx.data().shoots || []).find((y) => y.id === key.split('~')[0]);
    const x = s && s.shots.find((y) => y.id === key.split('~')[1]);
    if (!ul || !s || !x) return;
    ul.innerHTML = filesHtml(s, x, key, s.state === 'filmare' || s.state === 'de_montat');
  }
  // what is typed or opened survives drawing again: a link being written (its text, its focus), a picture made big
  function keep(root, swap) {
    const typed = {}, big = [], a = document.activeElement, f = a && a.closest && a.closest('[data-shlink]');
    root.querySelectorAll('[data-shlink] input').forEach((x) => { if (x.value) typed[x.closest('[data-shlink]').dataset.shlink] = x.value; });
    root.querySelectorAll('[data-shref].is-big').forEach((x) => big.push(x.closest('[data-shot]').dataset.shot));
    const foc = f && root.contains(f) ? f.dataset.shlink : '', el = swap();
    Object.keys(typed).forEach((k) => { const x = el.querySelector('[data-shlink="' + k + '"] input'); if (x) { x.value = typed[k]; if (k === foc) x.focus({ preventScroll: true }); } });
    big.forEach((k) => { const b = el.querySelector('[data-shot="' + k + '"] [data-shref]'); if (b) { b.classList.add('is-big'); b.setAttribute('aria-expanded', 'true'); } });
  }
  function paintTab() { const h = ctx && ctx.panel.querySelector('[data-ctfilhost]'); if (h) keep(h, () => { h.innerHTML = shootsTab(); return h; }); }
  // an upload done: only its card is drawn again (its state, the count, the shot's list), the rest of the tab stays
  function paintCard(id) {
    const el = ctx && ctx.panel.querySelector('[data-shoot="' + id + '"]');
    const s = ((ctx && ctx.data() && ctx.data().shoots) || []).find((y) => y.id === id);
    if (!el || !s) return paintTab();
    keep(el, () => { const tmp = document.createElement('div'); tmp.innerHTML = card(s); const n = tmp.firstElementChild; el.replaceWith(n); return n; });
  }
  const settle = (key) => { busy = Math.max(0, busy - 1); UPS.set(key, (UPS.get(key) || []).filter((y) => !y.gone)); paintShot(key); if (!busy) done(key); };
  async function addFiles(key, files) {
    const [id, shot] = key.split('~');
    const lib = await uploader().catch(() => null);
    const list = (UPS.get(key) || []).filter((u) => !u.gone);
    UPS.set(key, list);
    // a shot takes at most 20 clips (the server's limit): the ones over it don't go up at all
    const s = ((ctx.data() && ctx.data().shoots) || []).find((y) => y.id === id), x = s && s.shots.find((y) => y.id === shot);
    let room = FILES - ((x && x.files) || []).length - list.filter((u) => !u.err).length;
    Array.from(files || []).slice(0, FILES).forEach((file) => {
      const ext = extOf(file), type = TYPES[ext] || '';
      const u = { id: rid(), name: file.name || 'clip', size: file.size || 0, kind: /^image\//.test(type) ? 'image' : 'video', pct: 0, err: '' };
      list.push(u);
      if (!ext) { u.err = 'Doar video sau poze.'; return; }
      if (file.size > FILE_MAX) { u.err = 'Are ' + mb(file.size) + ', prea mare. Pune un link.'; LINK.add(key); return; }
      if (room <= 0) { u.err = 'Cadrul are deja ' + FILES + ' de clipuri.'; return; }
      if (!lib) { u.err = 'Nu am putut porni urcarea. Încearcă din nou.'; return; }
      room--;
      u.path = 'content/shoots/' + id + '/' + shot + '-' + rid() + '.' + ext;
      busy++;
      lib.upload(u.path, file, { access: 'private', handleUploadUrl: '/api/portal-content?upload=1', contentType: type, multipart: true,
        onUploadProgress: (p) => { u.pct = p.percentage || 0; paintShot(key); } })
        .then(() => save(key, u), (err) => {
          const big = err && err.code === 'too_large';
          u.err = big ? 'E prea mare. Pune un link.' : 'Nu s-a urcat. Încearcă din nou.';
          if (big) LINK.add(key);
        })
        .then(() => settle(key));
    });
    paintShot(key);
  }
  // the file is in the store: it counts once saved. A save that didn't go (the network, a busy moment) keeps its row with
  // „Salvează din nou”, the same file, never uploaded twice; one refused (the filming closed, the shot full) the server
  // deleted
  async function save(key, u) {
    const [id, shot] = key.split('~');
    Object.assign(u, { pct: 100, saving: true, err: '', retry: false });
    paintShot(key);
    try {
      const r = await ctx.api({ action: 'shoot_file', id, shot, path: u.path, name: u.name });
      u.gone = true;
      ctx.apply(r, true);
      paintCard(id);
      // (George 9.12: „am filmat, am dat upload, trec la următorul”) the next shot comes up by itself
      const li = ctx.panel.querySelector('[data-shot="' + key + '"]'), nx = li && li.nextElementSibling;
      if (nx && !(UPS.get(key) || []).some((y) => !y.gone && !y.err)) nx.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    } catch (err) {
      u.saving = false;
      u.retry = !(err && err.status >= 400 && err.status < 500);
      u.err = u.retry ? 'S-a urcat, dar nu s-a salvat.' : err.code === 'too_many_files' ? 'Cadrul are deja ' + FILES + ' de clipuri.' : err.code === 'not_found' ? 'Filmarea nu mai primește clipuri.'
        : err.code === 'too_large' ? 'E prea mare. Pune un link.' : 'Nu s-a urcat. Încearcă din nou.';
      if (err && err.code === 'too_large') LINK.add(key);
    }
  }
  // the last upload of a batch: a word, the card in view (its state may have changed: „Gata de montat”)
  function done(key) {
    if ([...UPS.values()].flat().some((u) => u.err)) return;
    const s = (ctx.data().shoots || []).find((y) => y.id === key.split('~')[0]);
    K.ui().toast(s && s.state === 'de_montat' ? 'Toate cadrele sunt urcate: gata de montat.' : 'Urcat.', 'success');
  }
  async function addLink(form, key) {
    const [id, shot] = key.split('~');
    let v = form.elements.link.value.trim();
    if (v && !/^https?:\/\//i.test(v)) v = 'https://' + v;
    try { const u = new URL(v); if (u.protocol !== 'https:' || !u.hostname.includes('.')) throw new Error('x'); } catch (e) { K.ui().toast('Linkul nu pare bun.', 'error'); form.elements.link.focus(); return; }
    const b = form.querySelector('button'); b.disabled = true;
    try { const r = await ctx.api({ action: 'shoot_link', id, shot, link: v }); LINK.delete(key); ctx.apply(r); K.ui().toast('Link adăugat.', 'success'); }
    catch (err) { K.ui().toast(K.errText(err, 'Nu am putut salva linkul.'), 'error'); }
    finally { if (b.isConnected) b.disabled = false; }
  }
  async function remove(btn, key, n) {
    const [id, shot] = key.split('~');
    const link = /^https:\/\//.test(n);
    if (!(await K.ui().confirm({ title: link ? 'Scoți linkul?' : 'Scoți clipul?', message: link ? '' : 'Se șterge fișierul urcat.', confirmText: 'Scoate', danger: true }))) return;
    btn.disabled = true;
    try { ctx.apply(await ctx.api({ action: 'shoot_rm', id, shot, n })); }
    catch (err) { K.ui().toast(K.errText(err, 'Nu am putut scoate.'), 'error'); }
    finally { if (btn.isConnected) btn.disabled = false; }
  }
  // a push opened a filming request: its card in view, a flash
  function focusShoot(id) {
    const el = id && ctx && ctx.panel.querySelector('[data-shoot="' + id + '"]');
    if (!el) return false;
    el.scrollIntoView({ behavior: still ? 'auto' : 'smooth', block: 'start' });
    el.classList.remove('is-flash'); void el.offsetWidth; el.classList.add('is-flash');
    return true;
  }

  // (George 9.12: „opțiunea de a o face full screen, poza before and after… pentru tabletă”) the picture over the whole
  // screen, on black, as big as it fits; the device's own full screen where it has one (iPad, desktop); a tap closes it
  function full(src, alt) {
    const o = document.createElement('div');
    o.className = 'cn-full'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-label', 'Poza pe tot ecranul');
    o.innerHTML = '<img src="' + esc(src) + '" alt="' + esc(alt || '') + '"><button type="button" class="cn-full-x" aria-label="Închide">' + icon('x') + '</button>';
    const close = () => { try { if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) {} o.remove(); document.removeEventListener('keydown', esc_); };
    const esc_ = (e) => { if (e.key === 'Escape') close(); };
    o.addEventListener('click', close);
    document.addEventListener('keydown', esc_);
    document.body.appendChild(o);
    const fs = o.requestFullscreen || o.webkitRequestFullscreen;
    if (fs) { try { const r = fs.call(o); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
  }

  // ------------------------------------------------------------------ wiring (once, on Content's panel)
  function attach(c) {
    ctx = c;
    const p = c.panel;
    // the one file input of every „Încarcă”, outside what is drawn again: the label tapped names its shot
    const pick = document.createElement('input');
    Object.assign(pick, { type: 'file', accept: 'video/*,image/*', multiple: true, hidden: true, id: 'cn-shpick' });
    pick.dataset.shfile = '';
    p.appendChild(pick);
    // the camera: one video at a time, straight from the phone's camera (the back one; the phone can turn it)
    const cam = document.createElement('input');
    Object.assign(cam, { type: 'file', accept: 'video/*', hidden: true, id: 'cn-shcam' });
    cam.setAttribute('capture', 'environment');
    cam.dataset.shfile = '';
    p.appendChild(cam);
    p.addEventListener('click', (e) => {
      const up = e.target.closest('[data-shup]'); if (up) { pick.dataset.shfile = up.dataset.shup; cam.dataset.shfile = up.dataset.shup; return; }
      const ab = e.target.closest('[data-ctask]'); if (ab) { openAsk(ab); return; }
      const ax = e.target.closest('[data-ctask-x]'); if (ax) { cancelAsk(ax, ax.dataset.ctaskX); return; }
      const rf = e.target.closest('[data-shref]');
      if (rf) { const img = rf.querySelector('img'); if (img) full(img.src, img.alt); return; }
      const lo = e.target.closest('[data-shlinkon]');
      if (lo) { const key = lo.dataset.shlinkon; LINK.add(key); const tmp = document.createElement('div'); tmp.innerHTML = linkPart(key); lo.replaceWith(tmp.firstChild); const f = p.querySelector('[data-shlink="' + key + '"] input'); if (f) f.focus(); return; }
      const ur = e.target.closest('[data-shupr]');
      if (ur) { const key = ur.closest('[data-shot]').dataset.shot, u = (UPS.get(key) || []).find((y) => y.id === ur.dataset.shupr); if (u && u.path && !u.saving) { busy++; save(key, u).then(() => settle(key)); } return; }
      const ux = e.target.closest('[data-shupx]');
      if (ux) { const key = ux.closest('[data-shot]').dataset.shot; UPS.set(key, (UPS.get(key) || []).filter((u) => u.id !== ux.dataset.shupx)); paintShot(key); return; }
      const rm = e.target.closest('[data-shrm]'); if (rm) { remove(rm, rm.closest('[data-shot]').dataset.shot, rm.dataset.shrm); }
    });
    p.addEventListener('change', (e) => {
      const f = e.target.closest('[data-shfile]'); if (!f) return;
      const files = Array.from(f.files || []); f.value = '';
      if (files.length && f.dataset.shfile) addFiles(f.dataset.shfile, files);
    });
    p.addEventListener('submit', (e) => {
      const f = e.target.closest('[data-shlink]'); if (!f) return;
      e.preventDefault();
      addLink(f, f.dataset.shlink);
    });
  }

  window.C360ContentAsks = { attach, askButton, asks, paintAsks, openAsk, shootsTab, paintTab, toFilm, focusShoot, busy: () => busy };
})();
