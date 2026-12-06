// Centrul360 portal, "Mesaje": the WhatsApp inbox of both clinic numbers (Timișoara, Arad) inside the
// portal, like LeadConnector's conversations. The list (search, unread, city), the conversation (days,
// delivery ticks, who answered, her lead), a free answer within Meta's 24h window, an approved template
// after it or to write first ("Mesaj nou"). On a phone the list and the conversation each take the whole
// screen, the answer box stays at the bottom. Live: every new message comes in by itself.
// Data: /api/portal-whatsapp (numbers, templates, conversations); the numbers are connected in Integrări.
(function () {
  'use strict';
  const K = window.K;
  const { esc, icon } = K;

  const C = { snippets: [], conversations: [], numbers: {}, templates: [], q: '', show: 'all', loc: 'all', selectedPhone: null, thread: null, loadingThread: false, loaded: false, pushed: false };
  let panel;
  const CITY_SHORT = { 'Timișoara': 'TM', Arad: 'AR' };
  // the delivery marks, drawn (sent: one check · delivered: two · read: two, blue · failed: ! · leaving: a clock)
  const CHECK1 = '<path d="M1.6 6.4 5 9.8 12.2 1.8"/>';
  const CHECK2 = '<path d="M1.2 6.4 4.6 9.8 11.8 1.8"/><path d="M7.4 9.6 7.6 9.8 14.8 1.8"/>';
  const TICK_SVG = {
    sent: '<svg class="mx-tk" viewBox="0 0 16 12" aria-hidden="true">' + CHECK1 + '</svg>',
    delivered: '<svg class="mx-tk" viewBox="0 0 16 12" aria-hidden="true">' + CHECK2 + '</svg>',
    read: '<svg class="mx-tk" viewBox="0 0 16 12" aria-hidden="true">' + CHECK2 + '</svg>',
    failed: '<svg class="mx-tk" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.4"/><path d="M8 4.8v3.6M8 11.1v.1"/></svg>',
    pending: '<svg class="mx-tk" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><path d="M8 4.9V8l2 1.3"/></svg>',
  };
  const TICK = { sent: 1, delivered: 1, read: 1, failed: 1 };
  const tickHtml = (status, title) => { const s = TICK_SVG[status] ? status : 'pending'; return '<i class="mx-tick is-' + s + '"' + (title ? ' title="' + esc(title) + '"' : '') + ' aria-label="' + ({ sent: 'Trimis', delivered: 'Livrat', read: 'Văzut', failed: 'Nelivrat', pending: 'Se trimite' })[s] + '">' + TICK_SVG[s] + '</i>'; };
  const SEND = '<svg class="k-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 2 11 13"/><path d="m22 2-7 20-4-9-9-4z"/></svg>';
  const phone = () => !!(window.matchMedia && window.matchMedia('(max-width:720px)').matches);

  function mount(p) {
    panel = p;
    panel.classList.add('k-panel', 'mx');
    panel.innerHTML =
      '<div class="k-head"><div><div class="k-eyebrow">Echipă</div><h2>Mesaje</h2></div>' +
      '<div class="k-head-actions"><button type="button" class="k-btn is-ghost" data-act="snips">' + icon('zap') + 'Mesaje rapide</button><button type="button" class="k-btn is-accent" data-act="new">' + icon('pen') + 'Mesaj nou</button></div></div>' +
      '<div data-body><div class="k-skel" style="height:320px"></div></div>';
    panel.addEventListener('click', onClick);
    panel.addEventListener('submit', onSubmit);
    panel.addEventListener('keydown', onKeydown);
    panel.addEventListener('input', onInput);
    panel.addEventListener('change', (e) => { if (e.target.name === 'waloc') { C.loc = e.target.value; paintList(); } if (e.target.matches('[data-attach]')) attach(e.target); });
  }

  // the list loads one at a time: a change announced while one is on the way brings one more after it, and the changes
  // that come in a burst (a campaign's statuses, the automations) load it at most every few seconds. A list already on
  // screen stays when a load fails (the next change or check tries again); only a first load shows the error.
  let loading = null, again = false, lastLoad = 0, laterT = 0;
  const GAP = 4000;
  function load(force) {
    if (loading) { again = true; return loading; }
    const wait = force === true ? 0 : lastLoad + GAP - Date.now();
    if (wait > 0) { clearTimeout(laterT); laterT = setTimeout(() => load(true), wait); return Promise.resolve(); }
    clearTimeout(laterT);
    loading = loadNow().finally(() => {
      loading = null; lastLoad = Date.now();
      if (again) { again = false; clearTimeout(laterT); laterT = setTimeout(() => load(true), GAP); }
    });
    return loading;
  }
  async function loadNow() {
    try {
      const j = await K.api('/api/portal-whatsapp', { action: 'list' });
      const prev = C.selectedPhone && C.conversations.find((c) => c.phone === C.selectedPhone);
      const was = prev ? [prev.lastMessageAt, prev.lastStatus, prev.unreadCount].join('|') : '';
      C.conversations = j.conversations || [];
      C.numbers = j.numbers || {};
      C.templates = j.templates || [];
      C.snippets = j.snippets || [];
      C.loaded = true;
      C.loads = (C.loads || 0) + 1;
      C.failed = 0;
      if (C.selectedPhone && !C.conversations.find((c) => c.phone === C.selectedPhone)) closeThread();
      if (!panel.querySelector('[data-mx-list]')) render(); else { paintStatus(); paintList(); }
      fitWrap();
      // the open conversation loads again only when something in it moved (a message, a status)
      const now = C.selectedPhone && C.conversations.find((c) => c.phone === C.selectedPhone);
      if (now && (!prev || [now.lastMessageAt, now.lastStatus, now.unreadCount].join('|') !== was)) loadThread(C.selectedPhone, false);
    } catch (e) {
      C.failed = (C.failed || 0) + 1;
      if (C.loaded && panel.querySelector('[data-mx-list]')) { if (C.failed >= 3) K.ui().toast('Mesajele se actualizează greu. Încerc din nou.', 'info'); clearTimeout(laterT); laterT = setTimeout(() => load(true), Math.min(30e3, 3000 * C.failed)); return; }
      panel.querySelector('[data-body]').innerHTML = K.empty('alert', 'Nu am putut încărca mesajele', 'Verifică conexiunea și reîncearcă.', '<button type="button" class="k-btn is-primary" data-act="refresh">Reîncearcă</button>');
    }
  }

  async function loadThread(ph, showSkeleton) {
    if (showSkeleton) { C.loadingThread = true; paintThread(); }
    const body = panel.querySelector('.mx-tbody');
    const atBottom = !body || body.scrollHeight - body.scrollTop - body.clientHeight < 60;
    try {
      const j = await K.api('/api/portal-whatsapp', { action: 'thread', phone: ph });
      if (C.selectedPhone !== ph) return;
      const same = C.thread && JSON.stringify(C.thread.messages) === JSON.stringify(j.messages) && C.thread.within24h === j.within24h;
      C.thread = j;
      const convo = C.conversations.find((c) => c.phone === ph);
      if (convo && convo.unreadCount) { convo.unreadCount = 0; paintList(); }
      if (same && !showSkeleton) return; // nothing new: the conversation stays as it is (and the draft too)
    } catch (e) {
      K.ui().toast(K.errText(e), 'error');
    } finally {
      C.loadingThread = false;
    }
    paintThread();
    if (atBottom || showSkeleton) scrollToBottom();
    keepPicked();
  }
  function scrollToBottom() { const b = panel && panel.querySelector('.mx-tbody'); if (b) b.scrollTop = b.scrollHeight; }

  // ------------------------------------------------------------------ helpers
  const dayKey = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : K.iso(d); };
  function fmtTime(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    if (isNaN(d)) return '';
    const today = K.today(), day = K.iso(d);
    if (day === today) return K.pad(d.getHours()) + ':' + K.pad(d.getMinutes());
    if (day === K.addDays(today, -1)) return 'ieri';
    return K.dateShort(day);
  }
  const hm = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : K.pad(d.getHours()) + ':' + K.pad(d.getMinutes()); };
  const pretty = (p) => { const d = String(p || '').replace(/\D/g, ''); return /^0\d{9}$/.test(d) ? d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7) : String(p || ''); };
  const named = (c) => !!(c.clientName && c.clientName !== c.phone && /[a-zA-ZăâîșțĂÂÎȘȚ]/.test(c.clientName));
  const nameOf = (c) => (named(c) ? c.clientName : pretty(c.phone));
  const face = (c, size) => (named(c) ? K.avatar(c.clientName, size) : '<span class="k-avatar mx-anon" style="--s:' + size + 'px">' + icon('user') + '</span>');
  const connected = () => Object.keys(C.numbers).filter((c) => C.numbers[c].connected);
  const isAdmin = () => !!(K.data && K.data.isAdmin);
  // a conversation of the clinic's Instagram or Facebook Page (its key is "ig:<her id>" / "fb:<her id>" where WhatsApp
  // has the phone): a written answer only
  const chanOf = (c) => (c && (c.channel === 'ig' || c.channel === 'fb') ? c.channel : (/^(ig|fb):/.exec(String((c && c.phone) || '')) || [])[1] || '');
  const isIg = (c) => !!chanOf(c);
  const CHAN = { ig: 'Instagram', fb: 'Facebook' };

  // ------------------------------------------------------------------ the page
  function render() {
    panel.querySelector('[data-body]').innerHTML =
      '<div data-mx-status></div>' +
      '<div class="mx-wrap">' +
        '<section class="k-card mx-list-col"><div class="mx-tools"><label class="mx-search">' + icon('search') + '<input data-q type="search" placeholder="Caută o clientă sau un număr…" value="' + esc(C.q) + '"></label>' +
          '<div class="mx-filters"><div class="k-chips" data-chips></div>' + K.seg('waloc', [['all', 'Toate'], ['Timișoara', 'TM'], ['Arad', 'AR'], ['ig', 'Insta'], ['fb', 'FB']], C.loc) + '</div></div>' +
          '<div class="mx-list" data-mx-list></div></section>' +
        '<section class="k-card mx-thread-col" data-mx-thread></section>' +
      '</div>';
    paintStatus(); paintList(); paintThread();
    fitWrap();
  }

  // which numbers are connected: a quiet line when both are, a clear card when not
  // a computer: the two columns end at the bottom of the window (the answer box stays in sight)
  function fitWrap() {
    const w = panel && panel.querySelector('.mx-wrap');
    if (!w) return;
    if (phone()) { w.style.height = ''; return; }
    const top = w.getBoundingClientRect().top + window.scrollY;
    w.style.height = Math.max(440, window.innerHeight - top - 20) + 'px';
    keepPicked();
  }
  window.addEventListener('resize', () => { if (panel && K.isActive('mesaje')) fitWrap(); });

  function paintStatus() {
    const box = panel.querySelector('[data-mx-status]');
    if (!box) return;
    const cities = Object.keys(C.numbers);
    const on = connected();
    if (on.length === cities.length && cities.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="k-card mx-status">' + icon(on.length ? 'info' : 'chat') + '<div><b>' + (on.length ? 'Un număr nu e conectat încă' : 'WhatsApp nu e conectat încă') + '</b><span>' +
      cities.map((c) => '<i class="' + (C.numbers[c].connected ? 'is-on' : '') + '">' + esc(c) + (C.numbers[c].connected ? ' · ' + esc(C.numbers[c].display) : ' · neconectat') + '</i>').join('') +
      '</span></div>' +
      (isAdmin() ? '<button type="button" class="k-btn is-sm is-primary" data-act="connect">Conectează</button>' : '') + '</div>';
  }

  function visible() {
    const q = K.norm(C.q || ''), qd = C.q.replace(/\D/g, '');
    return C.conversations.filter((c) => (C.loc === 'all' || (C.loc === 'ig' || C.loc === 'fb' ? c.channel === C.loc : c.location === C.loc)) && (C.show === 'all' || (C.show === 'wait' && c.waiting) || (C.show === 'unread' && c.unreadCount) || (C.show === 'open' && c.within24h) || (C.show === 'hire' && c.hire) || (C.show === 'aparat' && c.aparat)) &&
      (!q || K.norm(nameOf(c)).includes(q) || (!isIg(c) && K.phoneHit(c.phone, C.q))));
  }
  function paintList() {
    const box = panel.querySelector('[data-mx-list]');
    if (!box) return;
    const unread = C.conversations.filter((c) => c.unreadCount).length;
    const open = C.conversations.filter((c) => c.within24h).length;
    const owed = C.conversations.filter((c) => c.waiting && c.waiting.needs !== false).length;
    // the owner and the manager: the candidates of the job ads, in one place (15.11)
    const hire = K.canManage && K.canManage() ? C.conversations.filter((c) => c.hire) : [];
    if (C.show === 'hire' && !hire.length) C.show = 'all';
    // the owner's device number (George, 6.12): the salons' chats, his only (the server sends them to him alone)
    const aparat = C.conversations.filter((c) => c.aparat);
    if (C.show === 'aparat' && !aparat.length) C.show = 'all';
    panel.querySelector('[data-chips]').innerHTML = [['all', 'Toate', C.conversations.length], ['wait', 'Fără răspuns', C.conversations.filter((c) => c.waiting).length], ['unread', 'Necitite', unread], ['open', 'Deschise 24h', open]]
      .concat(hire.length ? [['hire', 'Angajări', hire.filter((c) => c.unreadCount).length || hire.length]] : [])
      .concat(aparat.length ? [['aparat', 'Aparate', aparat.filter((c) => c.unreadCount).length || aparat.length]] : [])
      .map(([k, l, n]) => '<button type="button" class="k-chip' + (C.show === k ? ' is-on' : '') + (k === 'wait' && owed ? ' is-wait' : '') + '" data-show="' + k + '">' + l + (n ? '<span>' + n + '</span>' : '') + '</button>').join('');
    const list = visible();
    // the list stays where she scrolled it (picking a conversation repaints it: it jumped back to the top)
    const top = box.scrollTop;
    // the ones still waiting for an answer come first (the owner, 8.11): the ones owed an answer, the longest wait first
    const waitOrder = (a, b) => ((a.waiting.needs === false) - (b.waiting.needs === false)) || String(a.waiting.since).localeCompare(String(b.waiting.since));
    const wait = C.show === 'all' && !C.q ? list.filter((c) => c.waiting).sort(waitOrder) : [];
    const rest = wait.length ? list.filter((c) => !c.waiting) : C.show === 'wait' ? list.slice().sort(waitOrder) : list;
    box.innerHTML = wait.length ? '<div class="mx-wait-h"><b>Fără răspuns</b><span>' + wait.length + '</span></div>' + wait.map(row).join('') + (rest.length ? '<div class="mx-wait-h is-rest"><b>Celelalte</b></div>' + rest.map(row).join('') : '')
      : list.length ? rest.map(row).join('')
      : C.conversations.length ? K.empty('search', 'Nimic aici', 'Schimbă filtrul sau căutarea.')
        : K.empty('chat', 'Nicio conversație încă', connected().length ? 'Când îți scrie o clientă pe WhatsApp, apare aici imediat. Poți și să scrii tu primul, cu „Mesaj nou”.' : 'După ce se conectează numerele, mesajele clientelor apar aici singure.');
    box.scrollTop = top;
    keepPicked();
  }
  // the conversation she picked stays in sight in the list (Safari on a Mac reset the list to the top while the
  // conversation opened)
  function keepPicked() {
    const box = panel && panel.querySelector('[data-mx-list]');
    const r = box && box.querySelector('.mx-row.is-on');
    if (!r || phone() || Date.now() > (C.keepUntil || 0)) return; // later refreshes pulled her back up to the open conversation
    const y = r.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    // far from it (the list was reset): back to it, in the middle; just at an edge: only as much as it takes
    const far = y + r.offsetHeight < box.scrollTop || y > box.scrollTop + box.clientHeight;
    if (far) box.scrollTop = Math.max(0, y - (box.clientHeight - r.offsetHeight) / 2);
    else if (y < box.scrollTop) box.scrollTop = y;
    else if (y + r.offsetHeight > box.scrollTop + box.clientHeight) box.scrollTop = y + r.offsetHeight - box.clientHeight;
  }
  // how long she has been waiting: „12 min”, „3 h”, „2 zile”
  const waited = (t) => { const m = Math.max(1, Math.round((Date.now() - Date.parse(t)) / 60e3)); return m < 60 ? m + ' min' : m < 1440 ? Math.round(m / 60) + ' h' : Math.round(m / 1440) + (Math.round(m / 1440) === 1 ? ' zi' : ' zile'); };
  function waitLine(c) {
    const w = c.waiting; if (!w) return '';
    return '<span class="mx-wait' + (w.needs === false ? ' is-calm' : '') + '"><span>' + (w.needs === false ? 'Nu pare să ceară răspuns' : 'Așteaptă de ' + waited(w.since)) + (w.why ? ' · ' + esc(w.why) : '') + '</span>' +
      '<span role="button" tabindex="0" class="mx-done" data-done="' + esc(c.phone) + '" title="Rezolvat (am vorbit cu ea altfel)">' + icon('check') + 'Rezolvat</span></span>';
  }
  function row(c) {
    const preview = (c.lastDirection === 'out' ? (TICK[c.lastStatus] ? tickHtml(c.lastStatus) : 'Tu: ') : '') + esc(c.lastText || '');
    return '<button type="button" class="mx-row' + (c.phone === C.selectedPhone ? ' is-on' : '') + (c.unreadCount ? ' is-unread' : '') + (c.waiting ? ' is-waiting' : '') + '" data-pick="' + esc(c.phone) + '">' +
      face(c, 44) +
      '<span class="mx-row-main"><span class="mx-row-top"><b>' + esc(nameOf(c)) + '</b><small>' + esc(fmtTime(c.lastMessageAt)) + '</small></span>' +
        '<span class="mx-row-bottom"><span class="mx-row-prev">' + preview + '</span>' +
        (c.hire ? '<em class="mx-city mx-hire" title="' + esc('Candidată' + (c.hire.job ? ', ' + c.hire.job : '')) + '">Candidată</em>' : '') +
        (c.aparat ? '<em class="mx-city mx-aparat" title="Pe numărul pentru aparate">Aparat</em>' : '') +
        (isIg(c) ? '<em class="mx-city mx-' + chanOf(c) + '">' + (chanOf(c) === 'ig' ? 'Insta' : 'FB') + '</em>' : c.location ? '<em class="mx-city">' + esc(CITY_SHORT[c.location] || c.location) + '</em>' : '') +
        (c.unreadCount ? '<i class="mx-unread">' + (c.unreadCount > 99 ? '99+' : c.unreadCount) + '</i>' : '') + '</span>' + waitLine(c) + '</span></button>';
  }
  // „Rezolvat”: out of the waiting ones until she writes again
  async function resolveWait(key) {
    const c = C.conversations.find((x) => x.phone === key); if (!c || !c.waiting) return;
    const was = c.waiting; delete c.waiting; paintList();
    try { await K.api('/api/portal-whatsapp', { action: 'resolve', phone: key }); K.ui().toast('Rezolvat.', 'success'); }
    catch (err) { c.waiting = was; paintList(); K.ui().toast(K.errText(err), 'error'); }
  }

  // the state of a message we sent, with its times: "Trimis 14:02 · Livrat 14:02 · Văzut 14:05"
  const stateLine = (m) => [['Trimis', m.timestamp], ['Livrat', m.deliveredAt], ['Văzut', m.readAt], ['Nelivrat', m.failedAt]]
    .filter(([, t]) => t).map(([l, t]) => l + ' ' + hm(t)).join(' · ');
  // a photo, a video, a voice note or a document inside a message (kept privately by the portal)
  const MEDIA_WORDS = ['Poză', 'Document', 'Mesaj vocal', 'Video', 'Sticker'];
  const fileUrl = (md) => md.href || '/api/portal-file?p=' + encodeURIComponent(md.path) + (md.filename ? '&n=' + encodeURIComponent(md.filename) : '');
  function mediaHtml(m) {
    const md = m.media;
    if (!md) return '';
    if (!md.path && !md.href) return '<span class="mx-doc is-missing">' + icon('alert') + 'Fișierul nu a putut fi descărcat de la WhatsApp</span>';
    const u = esc(fileUrl(md));
    // a photo and a document open in a preview over the portal (the app has no "back" from a file opened outside it)
    const pv = (kind) => ' data-preview="' + u + '" data-pv-kind="' + kind + '" data-pv-name="' + esc(md.filename || '') + '"';
    if (md.kind === 'image') return '<a class="mx-media-img" href="' + u + '"' + pv('img') + '><img src="' + u + '" alt="" loading="lazy"></a>';
    if (md.kind === 'video') return '<video class="mx-media-vid" controls preload="metadata" src="' + u + '"></video>';
    if (md.kind === 'audio') return '<audio class="mx-media-aud" controls preload="none" src="' + u + '"></audio>';
    const pdf = /pdf/i.test(md.mime || '') || /\.pdf$/i.test(md.filename || '');
    const img = /^image\//i.test(md.mime || '') || /\.(jpe?g|png|webp|heic)$/i.test(md.filename || '');
    return '<a class="mx-doc" href="' + u + '"' + pv(pdf ? 'pdf' : img ? 'img' : 'other') + '>' + icon('file') + '<span>' + esc(md.filename || 'Document') + '</span>' + icon('download') + '</a>';
  }
  // her voice note written out (Gemini, api/_lib/media-read.js), a quiet line under it; „Transcrie” when it has none yet and
  // the file is there; a video's line (what is shown and said) the same way
  function heardHtml(m) {
    const md = m.media;
    if (!md || m.direction !== 'in') return '';
    if (md.kind === 'audio') {
      if (m.transcript != null) return '<span class="mx-heard"><b>Transcriere:</b> ' + esc(m.transcript) + '</span>';
      if ((md.path || md.href) && !md.missing && m.transcriptErr !== 'no_file' && m.transcriptErr !== 'too_big') return '<button type="button" class="mx-heard-btn" data-act="transcribe" data-id="' + esc(m.id) + '">' + icon('mic') + '<span>Transcrie</span></button>';
      return '';
    }
    if (md.kind === 'video' && m.seen) return '<span class="mx-heard"><b>Video:</b> ' + esc(m.seen) + '</span>';
    return '';
  }
  // the clinic's pin, as the client got it on WhatsApp (a tap opens the map)
  const pinHtml = (p) => '<a class="mx-pin" href="https://www.google.com/maps?q=' + encodeURIComponent(p.lat + ',' + p.lng) + '" target="_blank" rel="noopener">' +
    '<span class="mx-pin-ic">' + icon('pin') + '</span><span><b>' + esc(p.name) + '</b><small>' + esc(p.address) + '</small></span></a>';
  function bubble(m) {
    const out = m.direction === 'out';
    const text = m.pin ? String(m.text || '').replace(/^📍 Locația clinicii[^\n]*\n?/, '') : m.text;
    return '<div class="mx-msg is-' + (out ? 'out' : 'in') + (m.status === 'failed' ? ' is-failed' : '') + '"><div class="mx-bub">' +
      (m.type === 'template' ? '<span class="mx-tpl-tag">' + icon('file') + 'Șablon</span>' : '') +
      (m.pin ? pinHtml(m.pin) : '') +
      mediaHtml(m) + heardHtml(m) +
      (m.media && MEDIA_WORDS.includes(text) || (m.media && text === m.media.filename) ? '' : '<span class="mx-text">' + esc(text) + '</span>') +
      (m.buttons && m.buttons.length ? '<span class="mx-btns">' + m.buttons.map((b) => '<span class="mx-btn">' + icon('undo') + esc(b) + '</span>').join('') + '</span>' : '') +
      (m.reaction ? '<span class="mx-react">' + esc(m.reaction) + '</span>' : '') +
      (out && m.status === 'failed' ? '<span class="mx-fail">' + icon('alert') + 'NELIVRAT' + (m.error ? ' · ' + esc(m.error) : '') + '</span>' : '') +
      '<span class="mx-meta"><span class="mx-time">' + (out && m.sentByName ? esc(m.sentByName) + ' · ' : out && m.fromApp ? 'din aplicație · ' : '') + esc(hm(m.timestamp)) + '</span>' + (out ? tickHtml(m.status || 'sent', stateLine(m)) : '') + '</span></div></div>';
  }
  function dayLabel(day) {
    const t = K.today();
    return day === t ? 'Azi' : day === K.addDays(t, -1) ? 'Ieri' : K.dateLong(day).split(', ')[1] || K.dateShort(day);
  }
  function paintThread() {
    const box = panel.querySelector('[data-mx-thread]');
    if (!box) return;
    panel.classList.toggle('is-thread', !!C.selectedPhone);
    document.documentElement.classList.toggle('mx-thread-open', !!C.selectedPhone && phone() && K.isActive('mesaje'));
    if (!C.selectedPhone) {
      box.innerHTML = K.empty('chat', 'Alege o conversație', 'Mesajele, răspunsurile și șabloanele, într-un singur loc.');
      return;
    }
    if (C.loadingThread || !C.thread) {
      const c = C.conversations.find((x) => x.phone === C.selectedPhone) || {};
      delete box.dataset.for;
      box.innerHTML = headHtml({ clientName: c.clientName || C.selectedPhone, phone: C.selectedPhone, location: c.location }) + '<div class="mx-tbody"><div class="k-skel" style="height:220px"></div></div>';
      return;
    }
    const t = C.thread;
    let last = '', msgs = '';
    (t.messages || []).forEach((m) => { const d = dayKey(m.timestamp); if (d !== last) { msgs += '<div class="mx-day"><span>' + esc(dayLabel(d)) + '</span></div>'; last = d; } msgs += bubble(m); });
    const left = t.windowEnds ? Math.max(0, Math.floor((new Date(t.windowEnds) - Date.now()) / 3600e3)) : 0;
    const windowLine = icon('clock') + 'Poți răspunde liber încă ' + (left < 1 ? 'mai puțin de o oră' : left === 1 ? 'o oră' : left + (left >= 20 ? ' de ore' : ' ore')) + '.';
    // the same conversation, still open for answers: only the messages change, the answer box stays
    if (t.within24h && box.dataset.for === t.phone && box.querySelector('.mx-compose')) {
      box.querySelectorAll('.mx-appt').forEach((x) => x.remove());
      box.querySelector('.mx-thead').outerHTML = headHtml(t);
      box.querySelector('.mx-tbody').innerHTML = msgs;
      box.querySelector('.mx-window').innerHTML = windowLine;
      nukiSlot();
      return;
    }
    const draft = (box.querySelector('textarea') || {}).value || '';
    box.dataset.for = t.phone;
    box.innerHTML = headHtml(t) +
      '<div class="mx-tbody">' + (msgs || K.empty('chat', 'Nimic încă', '')) + '</div>' +
      (t.within24h
        ? '<form class="mx-compose" data-send><button type="button" class="k-icon-btn" data-act="snip" title="Mesaje rapide">' + icon('plus') + '</button>' +
          (isIg(t) ? '' : '<label class="k-icon-btn mx-attach" title="Poză sau fișier">' + icon('image') + '<input type="file" data-attach hidden accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.txt,video/mp4,audio/*"></label>' +
          '<button type="button" class="k-icon-btn" data-act="tpl" title="Trimite un șablon">' + icon('file') + '</button>' +
          '<button type="button" class="k-icon-btn" data-act="catalog" title="Catalogul de rezultate">' + icon('book') + '</button>') +
          (nukiOk() ? '<button type="button" class="k-icon-btn mx-nuki" data-act="nuki" title="Nuki îți scrie răspunsul" aria-label="Nuki îți scrie răspunsul"><img src="/brand_asset/mascota/ipostaze/gandeste.webp" alt=""></button>' : '') +
          '<textarea name="text" maxlength="' + (isIg(t) ? (chanOf(t) === 'ig' ? 1000 : 2000) : 4000) + '" placeholder="' + (isIg(t) ? 'Scrie un mesaj pe ' + CHAN[chanOf(t)] + '…' : 'Scrie un mesaj…') + '" rows="1">' + esc(draft) + '</textarea>' +
          '<button type="submit" class="mx-send-btn" aria-label="Trimite">' + SEND + '</button></form>' +
          '<p class="mx-window">' + windowLine + '</p>'
        : isIg(t) ? '<div class="mx-closed">' + icon('info') + '<span>Au trecut 24 de ore de la ultimul ei mesaj. Îi poți răspunde acum doar din ' + (chanOf(t) === 'ig' ? 'aplicația Instagram' : 'Meta Business Suite sau Messenger') + '.</span></div>'
        : '<div class="mx-closed">' + icon(bounced(t) ? 'alert' : 'info') + '<span>' + (bounced(t) ? 'Șablonul nu a ajuns la ea: verifică numărul sau sun-o.' : waiting(t) ? 'Șablonul a plecat. Când îți răspunde, îi poți scrie liber.' : (t.messages || []).some((m) => m.direction === 'in') ? 'Au trecut 24 de ore de la ultimul ei mesaj. Îi poți scrie doar cu un șablon aprobat.' : 'Primul mesaj către ea pleacă doar cu un șablon aprobat.') + '</span>' +
          '<button type="button" class="k-btn ' + (waiting(t) ? '' : 'is-primary ') + 'is-sm" data-act="tpl">' + icon('file') + (waiting(t) ? 'Alt șablon' : 'Trimite un șablon') + '</button></div>');
    autoGrow(box.querySelector('textarea'));
    nukiSlot();
    // a message prepared elsewhere (a task's text): in the answer box, to check and send
    if (C.draftFor && C.draftFor.phone === t.phone) {
      const ta = box.querySelector('textarea');
      if (ta && !ta.value) { ta.value = C.draftFor.text; autoGrow(ta); }
      C.draftFor = null;
    }
  }
  // our template is the last word: we wait for her answer
  function waiting(t) {
    const msgs = t.messages || [];
    const last = msgs[msgs.length - 1];
    return !!(last && last.direction === 'out' && last.type === 'template' && last.status !== 'failed');
  }
  // the last template didn't reach her (Meta said so)
  function bounced(t) {
    const msgs = t.messages || [];
    const last = msgs[msgs.length - 1];
    return !!(last && last.direction === 'out' && last.type === 'template' && last.status === 'failed');
  }
  // a number a phone can dial: 40755… (how WhatsApp keeps it) → +40755…, 0755… stays as it is
  const telOf = (p) => { const d = String(p || '').replace(/[^\d+]/g, ''); return /^\+/.test(d) || /^0/.test(d) ? d : d.length >= 11 ? '+' + d : d; };
  function headHtml(t) {
    return '<header class="mx-thead"><button type="button" class="k-icon-btn mx-back" data-act="back" aria-label="Înapoi">' + icon('left') + '</button>' +
      '<button type="button" class="mx-thead-who" data-act="contact" title="' + (isIg(t) ? CHAN[chanOf(t)] : 'Deschide contactul') + '">' + face(t, 40) + '<div class="mx-thead-main"><b>' + esc(nameOf(t)) + '</b><small>' +
      esc((isIg(t) ? [CHAN[chanOf(t)], t.username && '@' + t.username !== nameOf(t) ? '@' + t.username : ''] : [named(t) ? pretty(t.phone) : '', t.location || '', t.appointment ? 'programare ' + K.dateShort(t.appointment.date) + (t.appointment.time ? ' ' + t.appointment.time : '') : '']).filter(Boolean).join(' · ')) + '</small></div></button>' +
      (isIg(t) ? '' : '<a class="k-icon-btn" href="tel:' + esc(telOf(t.phone)) + '" title="Sună" data-act="call">' + icon('phone') + '</a>') +
      (isIg(t) || !(window.C360SendCardLink && window.C360SendCardLink.can()) ? '' : '<button type="button" class="k-icon-btn" title="Trimite linkul de plată"' + window.C360SendCardLink.attrs({ phone: t.phone, name: named(t) ? nameOf(t) : '', city: t.location }) + '>' + icon('link') + '</button>') +
      (K.frontDesk && K.frontDesk() ? '<button type="button" class="k-icon-btn" data-act="book" title="Programează">' + icon('calendar') + '</button>' : '') +
      (t.lead && K.frontDesk && K.frontDesk() ? '<button type="button" class="k-icon-btn" data-act="lead" title="Deschide leadul">' + icon('users') + '</button>' : '') + '</header>' +
      // her next appointment: a tap opens it in the Calendar, to change it
      (t.appointment && t.appointment.id ? '<button type="button" class="mx-appt" data-act="appt">' + icon('calendar') + '<span>Programare ' + esc(K.dateShort(t.appointment.date) + (t.appointment.time ? ' ' + t.appointment.time : '')) + (t.appointment.treatment ? ' · ' + esc(t.appointment.treatment) : '') + '</span><b>' + (K.frontDesk && K.frontDesk() ? 'Modifică' : 'Vezi') + '</b></button>' : '');
  }
  function autoGrow(ta) { if (!ta) return; ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight + 2, 140) + 'px'; ta.style.overflowY = ta.scrollHeight > 138 ? 'auto' : 'hidden'; }

  function openThread(ph) {
    const box = panel.querySelector('[data-mx-thread]');
    if (box && box.dataset.for !== ph) { delete box.dataset.for; box.innerHTML = ''; }
    C.selectedPhone = ph; C.thread = null;
    C.keepUntil = Date.now() + 2500; // the list shows the picked row for a moment (Safari reset it), never again while she reads on
    // on a phone the conversation is a screen of its own: the phone's back button returns to the list
    if (phone() && !C.pushed) { try { history.pushState({ mx: 1 }, '', location.href); C.pushed = true; } catch (e) { /* no history */ } }
    paintList();
    loadThread(ph, true);
  }
  function closeThread() {
    C.selectedPhone = null; C.thread = null;
    if (panel) { paintList(); paintThread(); }
  }
  // "back" in the conversation: the same step back as the phone's own button
  function goBack() {
    if (C.pushed) { history.back(); return; } // popstate closes it
    closeThread();
  }
  window.addEventListener('popstate', () => {
    if (pvEl || pvBack) { pvBack = false; return; } // back closes the file's preview first (below), the conversation stays open
    if (K.drawerPopped && Date.now() - K.drawerPopped < 100) return; // that Back closed a drawer, the conversation stays
    // still on the conversation's own step: a sheet over it (her card from her name) went back, whichever heard it first
    if (history.state && history.state.mx) return;
    if (!C.pushed) return;
    C.pushed = false;
    if (C.selectedPhone) closeThread();
  });
  // her lead's sheet, opened over Mesaje: the conversation stays where it is (the owner, 9.11: „să nu mă scoată din mesaje”)
  async function openLead(id) {
    const P = window.C360Pipeline;
    try { if (P && P.show && (await P.show(id))) return; } catch (e) { /* the old way below */ }
    C.pushed = false;
    closeThread();
    K.go('pipeline');
    const until = Date.now() + 5000;
    (function tryOpen() {
      const Q = window.C360Pipeline;
      if ((Q && Q.openLead(id)) || Date.now() > until) return;
      setTimeout(tryOpen, 200);
    })();
  }

  // ------------------------------------------------------------------ templates
  // what we don't know about her yet shows red (it leaves as "-")
  const fill = (text, v) => esc(text).replace(/\{(\w+)\}/g, (m, k) => (v[k] ? '<mark>' + esc(v[k]) + '</mark>' : '<mark class="is-bad" title="Nu știm încă, pleacă „-”">' + esc(k) + '</mark>'));
  function sampleFor(name, city, interest) {
    return { prenume: String(name || '').split(/\s+/)[0] || 'Clienta', nume: name || '', locatie: city || '', interes: interest || '', procedura: interest || '', tratament: interest || '' };
  }
  function pickTemplate(opts) {
    const city = opts.city;
    const list = C.templates.filter((t) => !city || (t.cities || {})[city] === 'APPROVED');
    if (!list.length) {
      return K.ui().toast(C.templates.length ? 'Niciun șablon aprobat pentru numărul ' + city + '.' : 'Niciun șablon aprobat încă' + (isAdmin() ? ' (Integrări → Șabloane WhatsApp).' : '.'), 'info');
    }
    const v = sampleFor(opts.name, city, opts.interest);
    const d = K.drawer({
      title: 'Alege șablonul', icon: 'file', width: 520, 
      body: '<div class="mx-tpls">' + list.map((t) => '<button type="button" class="mx-tpl" data-tpl="' + esc(t.id) + '"><b>' + esc(t.label) + '</b>' +
        '<span class="mx-tpl-text">' + (t.header ? '<strong>' + esc(t.header) + '</strong>\n' : '') + fill(t.text, v) + '</span></button>').join('') + '</div>',
      onMount(el) {
        el.addEventListener('click', (e) => {
          const b = e.target.closest('[data-tpl]');
          if (!b || b.disabled) return;
          b.disabled = true;
          K.busy(b, async () => {
            try {
              const r = await K.api('/api/portal-whatsapp', { action: 'send_template', phone: opts.phone, templateId: b.dataset.tpl, name: opts.name || '', location: city || '' });
              d.close();
              K.ui().toast('Trimis pe WhatsApp.', 'success');
              await load(true);
              openThread(r.phone);
            } catch (err) { b.disabled = false; K.ui().toast(err.data && err.data.message ? err.data.message : K.errText(err), 'error'); }
          });
        });
      },
    });
  }

  // "Mesaj nou": write first to a client (always with an approved template)
  function openNew() {
    const on = connected();
    if (!on.length) return K.ui().toast('WhatsApp nu e conectat încă.', 'info');
    const st = { phone: '', name: '', city: on.includes(K.data && K.data.me && K.data.me.location) ? K.data.me.location : on[0] };
    const d = K.drawer({
      title: 'Mesaj nou', icon: 'pen', width: 480, 
      body: '<div class="k-form">' +
        K.field('Telefonul clientei', '<input data-n="phone" type="tel" inputmode="tel" placeholder="07xx xxx xxx" autocomplete="off">', 'full') +
        K.field('Numele (opțional)', '<input data-n="name" placeholder="ex. Ioana Pop" autocomplete="off">', 'full') +
        '<div class="k-field full"><span>De pe numărul</span>' + (on.length > 1 ? K.seg('wanew', on.map((c) => [c, c]), st.city, 'mx-newcity') : '') +
        '<small data-num>' + esc(st.city + ' · ' + (C.numbers[st.city].display || '')) + '</small></div>' +
        '</div>',
      footer: '<span class="k-grow"></span><button type="button" class="k-btn" data-k-close2>Renunță</button><button type="button" class="k-btn is-primary" data-go>' + icon('file') + 'Alege șablonul</button>',
      onMount(el) {
        const num = () => { el.querySelector('[data-num]').textContent = st.city + ' · ' + (C.numbers[st.city].display || ''); };
        const setCity = (c) => {
          st.city = c; num();
          el.querySelectorAll('[data-k-seg="wanew"] > button').forEach((b) => b.classList.toggle('is-on', b.dataset.v === c));
          const h = el.querySelector('input[name="wanew"]'); if (h) h.value = c;
        };
        // a number we know: her name and her clinic's number come by themselves
        const known = async () => {
          const key = st.phone.replace(/\D/g, '').slice(-9);
          if (key.length < 9 || !(K.frontDesk && K.frontDesk())) return;
          try {
            const j = await K.leads();
            const lead = (j.leads || []).find((l) => String(l.phone || '').replace(/\D/g, '').slice(-9) === key);
            if (!lead || st.phone.replace(/\D/g, '').slice(-9) !== key) return;
            const nameIn = el.querySelector('[data-n="name"]');
            if (!st.name && lead.name) { nameIn.value = lead.name; st.name = lead.name; }
            st.interest = lead.interest || '';
            if (on.includes(lead.location)) setCity(lead.location);
          } catch (err) { /* only a convenience */ }
        };
        el.addEventListener('input', (e) => { if (e.target.dataset.n) st[e.target.dataset.n] = e.target.value.trim(); if (e.target.dataset.n === 'phone') known(); });
        el.addEventListener('change', (e) => { if (e.target.name === 'wanew') { st.city = e.target.value; num(); } });
        el.querySelector('[data-k-close2]').addEventListener('click', () => d.close());
        el.querySelector('[data-go]').addEventListener('click', () => {
          if (st.phone.replace(/\D/g, '').length < 9) return K.ui().toast('Scrie numărul de telefon.', 'error');
          d.close();
          setTimeout(() => pickTemplate({ phone: st.phone, name: st.name, city: st.city, interest: st.interest || '' }), 230);
        });
      },
    });
  }

  // ------------------------------------------------------------------ events
  function onClick(e) {
    const act = e.target.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'refresh') return load(true);
      if (a === 'new') return openNew();
      if (a === 'connect') { K.go('integrari'); return; }
      if (a === 'back') return goBack();
      // the call: the link opens the phone's dialer (on a computer, the calls app, as in Pipeline);
      // the number is copied too, for a computer with nothing to call from
      if (a === 'call') {
        const num = telOf(C.thread ? C.thread.phone : C.selectedPhone);
        if (navigator.clipboard && !(window.matchMedia && window.matchMedia('(pointer: coarse)').matches)) navigator.clipboard.writeText(num).catch(() => {});
        return;
      }
      if (a === 'tpl' && C.thread) return pickTemplate({ phone: C.thread.phone, name: named(C.thread) ? C.thread.clientName : '', city: C.thread.location, interest: C.thread.lead ? C.thread.lead.interest : '' });
      if (a === 'lead' && C.thread && C.thread.lead) return openLead(C.thread.lead.id);
      // book her from the conversation: the Calendar's form over the chat, her name, phone and city filled in
      if (a === 'appt' && C.thread && C.thread.appointment && K.openAppointment) return K.openAppointment(C.thread.appointment.id, C.thread.appointment.date);
      if (a === 'book' && C.thread) return K.emit('calendar:new', { clientName: named(C.thread) ? C.thread.clientName : (C.thread.lead && C.thread.lead.name && !/fără nume/i.test(C.thread.lead.name) ? C.thread.lead.name : ''), clientPhone: isIg(C.thread) ? '' : localPhone(C.thread.phone), location: C.thread.location || '', treatment: C.thread.lead ? C.thread.lead.interest || '' : '' });
      if (a === 'nuki') return nukiReply(act);
      if (a === 'transcribe') return transcribe(act);
      if (a === 'snip') return toggleSnips(act);
      if (a === 'catalog' && C.selectedPhone) return catalog(C.selectedPhone);
      // her name on top of the chat: her contact card, on her history, out of the name (2.12, as everywhere in the admin)
      if (a === 'contact') {
        if (isIg({ phone: C.selectedPhone })) return undefined;
        const t = C.thread || {};
        return K.emit('contacts:open-phone', { phone: telOf(t.phone || C.selectedPhone), name: named(t) ? t.clientName : '', city: t.location || '', tab: 'istoric', from: act });
      }
      if (a === 'snips') return manageSnips();
    }
    if (e.target.closest('[data-slot-book]')) return slotBook();
    const sa = e.target.closest('[data-slot-alt]');
    if (sa) { const a = C.slot && C.slot.d && C.slot.d.alt[Number(sa.dataset.slotAlt)]; if (a) slotBook(a); return; }
    const sm = e.target.closest('[data-slot-move]');
    if (sm) return slotMove(Number(sm.dataset.slotMove));
    if (e.target.closest('[data-slot-x]')) { if (C.slot) { (C.slotOff = C.slotOff || {})[C.slot.key] = 1; } const el = e.target.closest('.mx-nkslot'); if (el) el.remove(); return; }
    const done = e.target.closest('[data-done]');
    if (done) { e.preventDefault(); e.stopPropagation(); return resolveWait(done.dataset.done); }
    const sh = e.target.closest('[data-show]');
    if (sh) { C.show = sh.dataset.show; return paintList(); }
    const pick = e.target.closest('[data-pick]');
    if (pick) openThread(pick.dataset.pick);
  }
  // ------------------------------------------------------------------ Nuki: „Programăm?” (the owner, 8.11)
  // She names a day and an hour: Nuki reads what she wants, the Calendar says if it is free (api/portal-nuki.js 'slot').
  // Free: „Programăm?” opens the booking filled in, the desk saves it. Taken: who is there, what each brings, the nearest
  // free hours, and a message ready for the client already booked, if they decide to ask her to move. Nothing happens
  // without a tap (the owner, 8.11: de început, orice face Nuki e cu aprobarea sau acțiunea noastră).
  const SLOT_DAY = /\b(azi|ast[aă]zi|m[aâ]ine|poim[aâ]ine|luni|mar[tț]i|miercuri|joi|vineri|s[aâ]mb[aă]t[aă]|duminic[aă]|s[aă]pt[aă]m[aâ]na viitoare)\b|\b\d{1,2}[./]\d{1,2}\b|\b\d{1,2}\s*(ian|feb|mar|apr|mai|iun|iul|aug|sep|oct|noi|nov|dec)/i;
  const SLOT_HOUR = /\b(la|ora|pe la|după|dupa|în jur de|in jur de)\s*\d{1,2}([:.]\d{2})?\b|\b\d{1,2}:\d{2}\b|\b\d{1,2}\s*(fix|jumătate|jumatate)\b/i;
  const RO_WD = ['Duminică', 'Luni', 'Marți', 'Miercuri', 'Joi', 'Vineri', 'Sâmbătă'];
  const slotDay = (d) => RO_WD[new Date(d + 'T12:00:00Z').getUTCDay()] + ' ' + d.slice(8, 10) + '.' + d.slice(5, 7);
  function slotAsk(t) {
    const ms = t.messages || [];
    let i = ms.length - 1; const ins = [];
    while (i >= 0 && ms[i].direction === 'in' && ins.length < 4) { ins.unshift(ms[i]); i--; }
    if (!ins.length || Date.now() - Date.parse(ins[ins.length - 1].timestamp) > 3 * 864e5) return null;
    const txt = ins.map((m) => m.transcript || m.text || '').join(' '); // (a voice note: what she said)
    return SLOT_DAY.test(txt) && SLOT_HOUR.test(txt) ? t.phone + '|' + ins[ins.length - 1].timestamp : null;
  }
  async function nukiSlot() {
    const box = panel && panel.querySelector('[data-mx-thread]'); const t = C.thread;
    if (!box || !t || !nukiOk()) return;
    const key = slotAsk(t);
    const old = box.querySelector('.mx-nkslot');
    if (!key || (C.slotOff || {})[key]) { if (old) old.remove(); return; }
    if (C.slot && C.slot.key === key) { if (C.slot.d) placeSlot(box, C.slot.d); return; }
    if (C.slotBusy === key) return;
    C.slotBusy = key;
    try {
      const d = await K.api('/api/portal-nuki', { action: 'slot', thread: nukiThread() }, { timeout: 45e3 }); // the server stops at 30 s
      C.slot = { key, d: d && d.found ? d : null };
      if (C.thread && C.thread.phone === t.phone && C.slot.d) placeSlot(panel.querySelector('[data-mx-thread]'), C.slot.d);
    } catch (e) { C.slot = { key, d: null }; } finally { C.slotBusy = null; }
  }
  function placeSlot(box, d) {
    if (!box) return;
    const lei = (n) => (K.lei ? K.lei(n) : Math.round(n) + ' lei');
    const when = slotDay(d.date) + ', ' + d.time;
    const what = [d.treatment, d.price ? lei(d.price) : '', d.city].filter(Boolean).join(' · ');
    const alts = (d.alt || []).map((a, i) => '<button type="button" class="k-chip" data-slot-alt="' + i + '">' + esc(slotDay(a.date) + ' ' + a.time) + '</button>').join('');
    let body;
    if (d.free) body = '<b>' + esc(when) + ' e liber</b><small>' + esc(what) + '</small>';
    else if (!d.open || !d.inHours) body = '<b>' + esc(when) + ': clinica e închisă</b><small>' + esc(what) + '</small>' + (alts ? '<div class="mx-nk-alts"><span>Ore libere</span>' + alts + '</div>' : '');
    else {
      const who = d.who.map((w, i) => '<li><span><b>' + esc(w.name) + '</b> · ' + esc([w.treatment, w.session > 1 ? 'ședința ' + w.session : '', w.paid ? 'achitat' : w.amount ? 'de încasat ' + lei(w.amount) : ''].filter(Boolean).join(' · ')) + '</span>' +
        (w.phone ? '<button type="button" class="k-btn is-ghost is-sm" data-slot-move="' + i + '">Scrie-i</button>' : '') + '</li>').join('');
      const paidOne = d.who.find((w) => w.paid);
      const rec = d.price && paidOne ? 'Ea ar aduce ' + lei(d.price) + '; ' + paidOne.name.split(' ')[0] + ' are ședința deja plătită. Dacă doar atunci poate, îi poți propune lui ' + paidOne.name.split(' ')[0] + ' altă oră.'
        : 'Propune-i una dintre orele libere de mai jos.';
      body = '<b>' + esc(when) + ' e ocupat</b><small>Ea vrea: ' + esc(what) + '</small><ul>' + who + '</ul><p class="mx-nk-rec">' + esc(rec) + '</p>' + (alts ? '<div class="mx-nk-alts"><span>Ore libere</span>' + alts + '</div>' : '');
    }
    const html = '<div class="mx-nkslot ' + (d.free ? 'is-free' : 'is-busy') + '"><img src="/brand_asset/mascota/ipostaze/calendar.webp" alt=""><div class="mx-nk-t">' + body + '</div>' +
      '<div class="mx-nk-a">' + (K.data && K.data.me && K.data.me.role === 'cosmetician' && !K.data.isAdmin ? '' : d.free ? '<button type="button" class="k-btn is-accent is-sm" data-slot-book>Programăm?</button>' : d.open && d.inHours ? '<button type="button" class="k-btn is-outline is-sm" data-slot-book>Programează oricum</button>' : '') +
      '<button type="button" class="k-icon-btn" data-slot-x aria-label="Ascunde">' + icon('x') + '</button></div></div>';
    let el = box.querySelector('.mx-nkslot');
    const anchorEl = box.querySelector('.mx-compose') || box.querySelector('.mx-closed');
    if (!el) { el = document.createElement('div'); if (anchorEl) anchorEl.parentNode.insertBefore(el, anchorEl); else box.appendChild(el); }
    el.outerHTML = html;
  }
  function slotBook(at) {
    const t = C.thread, d = C.slot && C.slot.d; if (!t || !d) return;
    const when = at || { date: d.date, time: d.time };
    const end = (() => { const m = /^(\d{2}):(\d{2})$/.exec(when.time); if (!m) return ''; const x = Number(m[1]) * 60 + Number(m[2]) + (d.minutes || 60); return String(Math.floor(x / 60)).padStart(2, '0') + ':' + String(x % 60).padStart(2, '0'); })();
    K.emit('calendar:new', { clientName: named(t) ? t.clientName : (t.lead && t.lead.name && !/fără nume/i.test(t.lead.name) ? t.lead.name : ''), clientPhone: isIg(t) ? '' : localPhone(t.phone), location: d.city || t.location || '', treatment: d.treatment || (t.lead ? t.lead.interest || '' : ''), date: when.date, time: when.time, endTime: end });
  }
  // a message for the client already booked there, asking her kindly to move, with two free hours: in her conversation, to send by hand
  function slotMove(i) {
    const d = C.slot && C.slot.d, w = d && d.who[i]; if (!w) return;
    const first = String(w.name || '').split(' ')[0];
    const two = (d.alt || []).slice(0, 2).map((a) => slotDay(a.date).toLowerCase() + ' la ' + a.time);
    // (with „dumneavoastră”, as Nuki writes to every client, 16.11)
    const text = 'Bună ziua, ' + first + '! 😊 Vă rugăm frumos, ne-ar ajuta mult dacă am putea muta ședința dumneavoastră de ' + slotDay(d.date).toLowerCase() + ', ora ' + w.time + '. ' +
      (two.length ? 'V-ar conveni ' + two.join(' sau ') + '?' : 'Ce altă oră v-ar conveni?') + ' Vă mulțumim mult pentru înțelegere!';
    const d9 = String(w.phone).replace(/\D/g, '').slice(-9);
    const c = C.conversations.find((x) => !isIg(x) && String(x.phone).replace(/\D/g, '').slice(-9) === d9);
    if (c) { C.draftFor = { phone: c.phone, text }; openThread(c.phone); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(text).catch(() => {});
    K.ui().toast(first + ' nu are o conversație aici. Mesajul e copiat: îl poți trimite din WhatsApp.', 'info');
  }

  // ------------------------------------------------------------------ Nuki (the owner, 8.11: „să mă ajute să-i răspund când nu știu ce să-i scriu”)
  // Nuki reads the conversation on the screen, the offers, the rules and the free hours (api/portal-nuki.js, Claude) and writes the
  // next message into the box: empty box, a new answer; a started one, made better. Nothing goes until the person sends it.
  const nukiOk = () => { const d = K.data || {}; return !!(d.isAdmin || (d.me && (d.me.role === 'receptie' || d.me.role === 'manager' || d.me.role === 'cosmetician'))); };
  function nukiThread() {
    const t = C.thread;
    if (!t) return null;
    const ap = t.appointment;
    // phone: the server reads the conversation itself (her voice notes heard, her photos and files, api/portal-nuki.js);
    // the messages below are what it uses only if it can't
    return {
      phone: t.phone, name: named(t) ? t.clientName : '', city: t.location || '', channel: isIg(t) ? CHAN[chanOf(t)] : 'WhatsApp',
      interest: t.lead ? t.lead.interest || '' : '',
      appointment: ap ? [ap.date, ap.time, ap.treatment].filter(Boolean).join(' ') : '',
      messages: (t.messages || []).slice(-30).map((m) => ({ dir: m.direction === 'out' ? 'out' : 'in', at: m.timestamp || '',
        text: m.media && m.media.kind === 'audio' && m.transcript ? 'Mesaj vocal: „' + m.transcript + '”' : m.media && m.media.kind === 'video' && m.seen ? 'Video: ' + m.seen
          : m.text || (m.media ? '[' + (m.media.kind === 'image' ? 'poză' : 'fișier') + ']' : '') })),
    };
  }
  // the chat with Nuki (portal-nuki.js) sees the conversation that is open here
  window.C360Nuki = Object.assign(window.C360Nuki || {}, { thread: () => (location.hash.slice(1) === 'mesaje' && C.selectedPhone && C.thread && C.thread.phone === C.selectedPhone ? nukiThread() : null) });
  async function nukiReply(btn) {
    const form = panel.querySelector('.mx-compose');
    const ta = form && form.querySelector('textarea');
    const th = nukiThread();
    if (!ta || !th) return;
    btn.classList.add('is-thinking');
    btn.disabled = true;
    try {
      const r = await K.api('/api/portal-nuki', { action: 'reply', thread: th, draft: ta.value.trim() }, { timeout: 60e3 }); // the server stops at 45 s
      if (r.text) { ta.value = r.text; autoGrow(ta); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
      else K.ui().toast(r.message || 'Nuki nu a putut scrie un răspuns aici.', 'info');
    } catch (err) {
      K.ui().toast((err.data && err.data.message) || (err.code === 'timeout' ? 'Nuki nu a răspuns la timp. Încearcă din nou.' : 'Nuki nu a răspuns. Încearcă din nou.'), 'error');
    } finally { btn.classList.remove('is-thinking'); btn.disabled = false; }
  }
  // „Transcrie”: her voice note written out now (api/portal-whatsapp.js transcribe), the line in place of the button
  async function transcribe(btn) {
    const t = C.thread, id = btn.dataset.id;
    if (!t || !id || btn.disabled) return;
    const label = btn.querySelector('span');
    btn.disabled = true;
    btn.classList.add('is-busy');
    if (label) label.textContent = 'Ascult…';
    try {
      const r = await K.api('/api/portal-whatsapp', { action: 'transcribe', phone: t.phone, id }, { timeout: 60e3 });
      const m = (t.messages || []).find((x) => x.id === id);
      if (m && r.transcript != null) { m.transcript = r.transcript; m.transcriptAt = r.transcriptAt || ''; }
      if (m && btn.isConnected) btn.outerHTML = heardHtml(m);
    } catch (err) {
      K.ui().toast((err.data && err.data.message) || (err.code === 'timeout' ? 'Transcrierea durează prea mult. Încearcă din nou.' : 'Transcrierea nu a mers acum. Încearcă din nou.'), 'error');
      btn.disabled = false;
      btn.classList.remove('is-busy');
      if (label) label.textContent = 'Transcrie';
    }
  }
  // ------------------------------------------------------------------ snippets
  // "+" in the chat: the team's quick answers above the box; a tap puts one in, her name filled in
  function fillSnip(text) {
    const t = C.thread || {};
    const full = named(t) ? String(t.clientName).trim() : '';
    const first = full.split(/\s+/)[0] || '';
    return String(text)
      .replace(/\s*\{prenume\}/g, (m) => (first ? m.replace('{prenume}', first) : ''))
      .replace(/\{nume\}/g, full).replace(/\{locatie\}/g, t.location || '');
  }
  function snipRows(q) {
    const n = K.norm ? K.norm(q || '') : String(q || '').toLowerCase();
    const list = C.snippets.filter((s) => !n || (K.norm ? K.norm(s.title + ' ' + s.text) : (s.title + ' ' + s.text).toLowerCase()).includes(n));
    return list.length ? list.map((s) => '<button type="button" class="mx-snip" data-snip="' + esc(s.id) + '"><b>' + esc(s.title) + '</b><span>' + esc(s.text) + '</span></button>').join('')
      : '<p class="k-muted mx-snip-none">' + (C.snippets.length ? 'Niciun mesaj rapid găsit.' : 'Niciun mesaj rapid încă.') + '</p>';
  }
  function closeSnips() { const pop = panel.querySelector('.mx-snips'); if (pop) pop.remove(); document.removeEventListener('pointerdown', outsideSnips, true); }
  function outsideSnips(e) { if (!e.target.closest('.mx-snips') && !e.target.closest('[data-act="snip"]')) closeSnips(); }
  function toggleSnips() {
    if (panel.querySelector('.mx-snips')) return closeSnips();
    const form = panel.querySelector('.mx-compose');
    if (!form) return;
    const pop = document.createElement('div');
    pop.className = 'mx-snips';
    pop.innerHTML = '<div class="mx-snips-top"><input type="search" data-snip-q placeholder="Caută un mesaj rapid…" autocomplete="off"><button type="button" class="k-btn is-ghost is-sm" data-act="snips">' + icon('pen') + 'Editează</button></div>' +
      '<div class="mx-snips-list" data-snip-list>' + snipRows('') + '</div>';
    form.parentNode.insertBefore(pop, form);
    pop.addEventListener('input', (e) => { if (e.target.matches('[data-snip-q]')) pop.querySelector('[data-snip-list]').innerHTML = snipRows(e.target.value); });
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('[data-snip]');
      if (!b) return;
      const s = C.snippets.find((x) => x.id === b.dataset.snip);
      const ta = form.querySelector('textarea');
      if (s && ta) {
        const add = fillSnip(s.text);
        ta.value = ta.value.trim() ? ta.value.replace(/\s*$/, '') + '\n' + add : add;
        autoGrow(ta); ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
      closeSnips();
    });
    if (!phone()) pop.querySelector('[data-snip-q]').focus();
    document.addEventListener('pointerdown', outsideSnips, true);
  }
  // "Snippeturi": add, edit, delete (shared by the whole team)
  function manageSnips() {
    closeSnips();
    let el = null, editing = null;
    const dr = K.drawer({
      title: 'Mesaje rapide', icon: 'zap', width: 520,
      body: '<div data-snip-box></div>',
      footer: '<span class="k-grow"></span><button type="button" class="k-btn" data-close>Închide</button>',
      onMount(root) {
        el = root;
        el.querySelector('[data-close]').addEventListener('click', () => dr.close());
        el.addEventListener('click', onClickBox);
        paint();
      } });
    const formHtml = (s) => '<form class="k-form wa-form mx-snip-form" data-snip-form>' +
      K.field('Nume', '<input name="title" maxlength="60" required value="' + esc(s.title || '') + '" placeholder="Ex. Adresa Timișoara">', 'full') +
      K.field('Text', '<textarea name="text" rows="5" maxlength="2000" required>' + esc(s.text || '') + '</textarea>', 'full', '{prenume} se înlocuiește cu prenumele clientei.') +
      '<div class="k-field full mx-snip-acts">' + (s.id ? '<button type="button" class="k-btn is-ghost is-sm" data-snip-del="' + esc(s.id) + '">' + icon('trash') + 'Șterge</button>' : '') +
      '<span class="k-grow"></span><button type="button" class="k-btn is-sm" data-snip-cancel>Renunță</button><button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Salvează</button></div></form>';
    function paint() {
      const box = el.querySelector('[data-snip-box]');
      box.innerHTML = (editing ? formHtml(editing) : '<button type="button" class="k-btn is-primary mx-snip-new" data-snip-new>' + icon('plus') + 'Mesaj rapid nou</button>') +
        '<div class="mx-snip-all">' + (C.snippets.length ? C.snippets.map((s) => '<button type="button" class="mx-snip' + (editing && editing.id === s.id ? ' is-on' : '') + '" data-snip-edit="' + esc(s.id) + '"><b>' + esc(s.title) + '</b><span>' + esc(s.text) + '</span></button>').join('')
          : K.empty('zap', 'Niciun mesaj rapid încă', '')) + '</div>';
      const f = box.querySelector('[data-snip-form]');
      if (f) {
        f.addEventListener('submit', (e) => { e.preventDefault(); K.busy(f.querySelector('[type=submit]'), () => save(f)); });
        if (!phone()) f.querySelector('[name=title]').focus();
      }
    }
    async function save(f) {
      try {
        const r = await K.api('/api/portal-whatsapp', { action: 'snip_save', snippet: { id: editing && editing.id, title: f.title.value, text: f.text.value } });
        C.snippets = r.snippets || [];
        editing = null; paint();
        K.ui().toast('Mesaj rapid salvat.', 'success');
      } catch (err) { K.ui().toast((err.data && err.data.message) || K.errText(err), 'error'); }
    }
    async function onClickBox(e) {
      if (e.target.closest('[data-snip-new]')) { editing = {}; return paint(); }
      if (e.target.closest('[data-snip-cancel]')) { editing = null; return paint(); }
      const ed = e.target.closest('[data-snip-edit]');
      if (ed) { editing = Object.assign({}, C.snippets.find((x) => x.id === ed.dataset.snipEdit)); return paint(); }
      const del = e.target.closest('[data-snip-del]');
      if (del) {
        if (!(await K.ui().confirm({ title: 'Ștergi mesajul rapid?', confirmText: 'Șterge', danger: true }))) return;
        try { const r = await K.api('/api/portal-whatsapp', { action: 'snip_delete', id: del.dataset.snipDel }); C.snippets = r.snippets || []; editing = null; paint(); } catch (err) { K.ui().toast(K.errText(err), 'error'); }
      }
    }
  }

  // ------------------------------------------------------------------ photos and files
  // a photo goes smaller first (WhatsApp shows them at most ~1600 px anyway), as JPEG
  const smaller = (file) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas');
      cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      URL.revokeObjectURL(img.src);
      resolve(cv.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => reject(new Error('Nu pot citi poza.'));
    img.src = URL.createObjectURL(file);
  });
  const asDataUrl = (file) => new Promise((resolve, reject) => { const fr = new FileReader(); fr.onload = () => resolve(fr.result); fr.onerror = () => reject(new Error('Nu pot citi fișierul.')); fr.readAsDataURL(file); });
  // the results catalog (before / after, PDF in brand_asset/): seen here, or sent to her in one tap
  const CATALOG = '/brand_asset/catalog-rezultate-centrul360.pdf';
  const CATALOG_PAGES = 47; // the whole catalog (brand_asset/catalog-rezultate-centrul360.pdf)
  function catalog(ph) {
    const dr = K.drawer({
      title: 'Catalogul de rezultate', icon: 'book', width: 420,
      body: '<p class="k-muted">Rezultate reale înainte și după, cu acordul clientelor. PDF, ' + CATALOG_PAGES + ' de pagini, 9 MB.</p>' +
        '<button type="button" class="k-btn is-outline" data-cat-see>' + icon('eye') + 'Vezi catalogul</button>',
      footer: '<span class="k-grow"></span><button type="button" class="k-btn" data-cancel>Renunță</button><button type="button" class="k-btn is-primary" data-cat-send>' + SEND + 'Trimite catalogul</button>',
      onMount(el) {
        el.querySelector('[data-cancel]').addEventListener('click', () => dr.close());
        el.querySelector('[data-cat-see]').addEventListener('click', () => openPreview(CATALOG, 'pdf', 'Catalog rezultate Centrul360.pdf'));
        el.querySelector('[data-cat-send]').addEventListener('click', (e) => K.busy(e.currentTarget, async () => {
          try {
            await K.api('/api/portal-whatsapp', { action: 'send_catalog', phone: ph });
            dr.close();
            await loadThread(ph, false);
            scrollToBottom();
            load(true);
          } catch (err) { K.ui().toast((err.data && err.data.message) || K.errText(err), 'error'); }
        }));
      } });
  }
  // the browser's uploader to storage (the same as Traininguri's videos)
  let blobLib = null;
  function uploader() {
    if (window.C360BlobUpload) return Promise.resolve(window.C360BlobUpload);
    if (!blobLib) blobLib = new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = '/vendor/blob-upload.js';
      s.onload = () => ok(window.C360BlobUpload); s.onerror = () => { blobLib = null; fail(new Error('Nu am putut pregăti trimiterea.')); };
      document.head.appendChild(s);
    });
    return blobLib;
  }
  const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(12))).map((b) => b.toString(16).padStart(2, '0')).join('');
  async function attach(input) {
    const file = input.files && input.files[0];
    input.value = '';
    if (!file || !C.selectedPhone) return;
    const isPhoto = /^image\/(jpeg|png|webp|heic|heif)$/i.test(file.type) || /\.(jpe?g|png|webp|heic)$/i.test(file.name);
    let dataUrl, name = file.name;
    try {
      if (isPhoto) { dataUrl = await smaller(file); name = name.replace(/\.\w+$/, '') + '.jpg'; }
      else if (/^(video|audio)\//.test(file.type) && file.size > 16 * 1024 * 1024) return K.ui().toast('Un video sau un audio poate avea cel mult 16 MB pe WhatsApp.', 'error');
      else if (/^video\//.test(file.type) && !/mp4|3gpp/.test(file.type)) return K.ui().toast('WhatsApp primește doar video MP4.', 'error');
      else if (file.size > 100 * 1024 * 1024) return K.ui().toast('Fișierul e prea mare (WhatsApp primește cel mult 100 MB).', 'error');
      else if (file.size <= 3e6) dataUrl = await asDataUrl(file);
      // a big one (a catalog): straight to storage when it's sent, not through the portal (capped at ~4 MB)
    } catch (err) { return K.ui().toast(err.message, 'error'); }
    const ph = C.selectedPhone;
    const ta = panel.querySelector('.mx-compose textarea');
    const dr = K.drawer({
      title: isPhoto ? 'Trimite poza' : 'Trimite fișierul', icon: isPhoto ? 'image' : 'file', width: 460,
      body: '<div class="mx-send-file">' + (isPhoto ? '<img src="' + dataUrl + '" alt="">' : '<div class="mx-doc">' + icon('file') + '<span>' + esc(name) + '</span><small class="k-muted" data-pages></small></div>') +
        // a catalog with fewer pages than ours (13.11: a 3-page copy from a phone went instead of the whole catalog)
        '<div class="mx-catnote" data-catnote hidden></div>' +
        K.field('Text (opțional)', '<textarea data-cap rows="2" maxlength="1024">' + esc(ta && isPhoto ? ta.value.trim() : '') + '</textarea>', 'full') + '</div>',
      footer: '<span class="k-grow"></span><button type="button" class="k-btn" data-cancel>Renunță</button><button type="button" class="k-btn is-primary" data-go>' + SEND + 'Trimite</button>',
      onMount(el) {
        el.querySelector('[data-cancel]').addEventListener('click', () => dr.close());
        // a PDF: how many pages it has, said before it goes; one named „catalog” but shorter than the clinic's catalog
        // gets the whole one offered instead (the catalog button sends the full PDF from the server)
        if (!isPhoto && (/pdf/i.test(file.type) || /\.pdf$/i.test(name))) {
          loadPdfJs().then((lib) => file.arrayBuffer().then((ab) => lib.getDocument({ data: ab }).promise)).then((doc) => {
            const n = doc.numPages, pg = el.querySelector('[data-pages]'), note = el.querySelector('[data-catnote]');
            if (pg) pg.textContent = n === 1 ? '1 pagină' : n + ' pagini';
            if (note && /catalog/i.test(name) && n < CATALOG_PAGES) {
              note.innerHTML = '<p>Fișierul ăsta are doar ' + (n === 1 ? 'o pagină' : n + ' pagini') + '. Catalogul complet are ' + CATALOG_PAGES + ' de pagini.</p>' +
                '<button type="button" class="k-btn is-primary" data-cat-full>' + SEND + 'Trimite catalogul complet</button>';
              note.hidden = false;
              note.querySelector('[data-cat-full]').addEventListener('click', (e) => K.busy(e.currentTarget, async () => {
                try {
                  await K.api('/api/portal-whatsapp', { action: 'send_catalog', phone: ph });
                  dr.close();
                  await loadThread(ph, false);
                  scrollToBottom();
                  load(true);
                } catch (err) { K.ui().toast((err.data && err.data.message) || K.errText(err), 'error'); }
              }));
            }
          }).catch(() => { /* no page count: it goes as it is */ });
        }
        el.querySelector('[data-go]').addEventListener('click', (e) => K.busy(e.currentTarget, async () => {
          const caption = el.querySelector('[data-cap]').value.trim();
          try {
            if (dataUrl) await K.api('/api/portal-whatsapp', { action: 'send_media', phone: ph, dataUrl, filename: name, caption });
            else {
              const lib = await uploader();
              const ext = (name.match(/\.(\w+)$/) || [, 'pdf'])[1].toLowerCase();
              const path = 'wa-out/' + rid() + '.' + ext;
              await lib.upload(path, file, { access: 'private', handleUploadUrl: '/api/portal-whatsapp?upload=1', contentType: file.type || 'application/pdf', multipart: file.size > 25 * 1024 * 1024 });
              await K.api('/api/portal-whatsapp', { action: 'send_media', phone: ph, path, mime: file.type || 'application/pdf', filename: name, caption });
            }
            if (ta && isPhoto && caption && ta.value.trim() === caption) { ta.value = ''; autoGrow(ta); }
            dr.close();
            await loadThread(ph, false);
            scrollToBottom();
            load(true);
          } catch (err) { K.ui().toast((err.data && err.data.message) || K.errText(err), 'error'); }
        }));
      } });
  }

  function onInput(e) {
    if (e.target.matches('[data-q]')) { C.q = e.target.value; paintList(); }
    if (e.target.matches('.mx-compose textarea')) autoGrow(e.target);
  }
  function onKeydown(e) {
    // Enter sends on a computer; on a phone Enter is a new line and the arrow sends
    if (e.key === 'Enter' && !e.shiftKey && !phone() && e.target.closest('.mx-compose textarea')) {
      e.preventDefault();
      const form = e.target.closest('form[data-send]');
      if (form) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  }
  function onSubmit(e) {
    const form = e.target.closest('form[data-send]');
    if (!form) return;
    e.preventDefault();
    const ta = form.querySelector('textarea[name="text"]');
    const text = (ta.value || '').trim();
    if (!text || !C.selectedPhone) return;
    const ph = C.selectedPhone;
    // in the chat right away, with a small clock; the real message (and its marks) takes its place when WhatsApp answers
    const tmp = { id: 'tmp-' + Date.now(), direction: 'out', type: 'text', text, status: 'pending', timestamp: new Date().toISOString(), sentBy: '', sentByName: (K.data && K.data.me && K.data.me.name) || '' };
    if (C.thread) { C.thread.messages = (C.thread.messages || []).concat(tmp); paintThread(); scrollToBottom(); }
    ta.value = ''; autoGrow(ta);
    K.api('/api/portal-whatsapp', { action: 'send', phone: ph, text }).then(async (j) => {
      if (C.selectedPhone === ph) {
        if (j && Array.isArray(j.messages) && C.thread) { C.thread.messages = j.messages; paintThread(); scrollToBottom(); }
        else await loadThread(ph, false);
      }
      load(true);
    }).catch((err) => {
      tmp.status = 'failed';
      if (err.code === 'outside_24h_window' && C.thread) { C.thread.within24h = false; C.thread.messages = (C.thread.messages || []).filter((m) => m !== tmp); }
      if (C.selectedPhone === ph && C.thread) paintThread();
      if (err.code !== 'outside_24h_window' && !ta.value) { ta.value = text; autoGrow(ta); }
      K.ui().toast(err.data && err.data.message ? err.data.message : K.errText(err), 'error');
    });
  }

  // the open conversation follows the phone's keyboard (its height is what's left above it)
  function fitViewport(e) {
    const vv = window.visualViewport, root = document.documentElement;
    if (!vv) return;
    root.style.setProperty('--mx-vh', vv.height + 'px');
    root.style.setProperty('--mx-top', vv.offsetTop + 'px');
    if (e && e.type === 'resize' && C.selectedPhone && phone()) scrollToBottom();
  }
  if (window.visualViewport) { window.visualViewport.addEventListener('resize', fitViewport); window.visualViewport.addEventListener('scroll', fitViewport); }

  // Any "WhatsApp" in the portal (a contact, an appointment, a lead, a task) opens her conversation here, not the
  // phone's WhatsApp app: the clinic's numbers live in the portal. No conversation with her yet: the first message,
  // with an approved template (Meta's rule), and then the conversation.
  const tail = (p) => String(p || '').replace(/\D/g, '').slice(-9);
  function localPhone(p) { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? '0' + d.slice(-9) : String(p || ''); }
  async function chatWith(ph, o) {
    o = o || {};
    // a lead from an Instagram / Messenger private message: her conversation in Mesaje, not WhatsApp
    if (/^(ig|fb):\d+$/.test(String(ph))) { const b = C.loads || 0; K.go('mesaje'); const u = Date.now() + 8000; while ((C.loads || 0) <= b && Date.now() < u) await new Promise((r) => setTimeout(r, 120)); return C.loaded ? openThread(ph) : undefined; }
    if (tail(ph).length < 9) return K.ui().toast('Numărul de telefon nu e complet.', 'error');
    const before = C.loads || 0;
    K.go('mesaje');
    const until = Date.now() + 8000;
    while ((C.loads || 0) <= before && Date.now() < until) await new Promise((r) => setTimeout(r, 120));
    if (!C.loaded) return;
    const convo = C.conversations.find((c) => !isIg(c) && tail(c.phone) === tail(ph));
    if (convo) { if (o.text) C.draftFor = { phone: convo.phone, text: o.text }; return openThread(convo.phone); }
    if (o.none) return o.none(); // no conversation yet: what the caller wants instead (Contacte: her sheet)
    const on = connected();
    if (!on.length) return K.ui().toast('WhatsApp nu e conectat încă.', 'info');
    const mine = K.data && K.data.me && K.data.me.location;
    const city = on.includes(o.city) ? o.city : on.includes(mine) ? mine : on[0];
    pickTemplate({ phone: localPhone(ph), name: o.name || '', city, interest: o.interest || '' });
  }
  K.chat = chatWith;

  // ---- the preview of a photo or a document (a CV in PDF: every page, scrolled; a Word file: download only)
  let pvEl = null, pvPushed = false, pvBack = false;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise((ok, no) => {
      const sc = document.createElement('script');
      sc.src = '/vendor/pdfjs/pdf.min.js';
      sc.onload = () => { window.pdfjsLib.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/pdf.worker.min.js'; ok(window.pdfjsLib); };
      sc.onerror = () => no(new Error('pdf.js'));
      document.head.appendChild(sc);
    });
  }
  function closePreview(fromBack) {
    if (!pvEl) return;
    pvEl.remove(); pvEl = null;
    document.documentElement.classList.remove('mx-pv-open');
    if (pvPushed && !fromBack) { pvPushed = false; pvBack = true; history.back(); } else pvPushed = false;
  }
  window.addEventListener('popstate', () => { if (pvEl) closePreview(true); });
  async function openPreview(url, kind, name) {
    closePreview(true);
    pvEl = document.createElement('div');
    pvEl.className = 'mx-pv';
    pvEl.innerHTML = '<div class="mx-pv-head"><b>' + esc(name || (kind === 'img' ? 'Poză' : 'Document')) + '</b>' +
      '<a class="k-icon-btn" href="' + esc(url) + '" download title="Descarcă" aria-label="Descarcă">' + icon('download') + '</a>' +
      '<button type="button" class="k-icon-btn" data-pv-close title="Închide" aria-label="Închide">' + icon('x') + '</button></div>' +
      '<div class="mx-pv-body">' + (kind === 'img' ? '<img src="' + esc(url) + '" alt="">' : kind === 'pdf' ? '<div class="mx-pv-wait">Se deschide…</div>' :
        '<div class="mx-pv-wait">Fișierul ăsta nu se poate previzualiza aici (merge pentru PDF și poze).<br><a class="k-btn is-primary" href="' + esc(url) + '" download>' + icon('download') + 'Descarcă</a></div>') + '</div>';
    document.body.appendChild(pvEl);
    document.documentElement.classList.add('mx-pv-open');
    try { history.pushState({ mxpv: 1 }, '', location.href); pvPushed = true; } catch (e) { /* no history */ }
    pvEl.addEventListener('click', (e) => { if (e.target.closest('[data-pv-close]') || e.target === pvEl) closePreview(); });
    if (kind !== 'pdf') return;
    const box = pvEl.querySelector('.mx-pv-body'), mine = pvEl;
    try {
      const lib = await loadPdfJs();
      const doc = await lib.getDocument({ url, withCredentials: true }).promise;
      if (pvEl !== mine) return;
      box.innerHTML = '';
      const w = Math.min(box.clientWidth - 16, 900), dpr = Math.min(window.innerWidth < 720 ? 1.5 : 2, window.devicePixelRatio || 1);
      const first = await doc.getPage(1);
      if (pvEl !== mine) return;
      const vp0 = first.getViewport({ scale: 1 }), scale = (w / vp0.width) * dpr, v0 = first.getViewport({ scale });
      const slots = [];
      for (let n = 1; n <= Math.min(doc.numPages, 80); n++) {
        const cv = document.createElement('canvas');
        cv.width = v0.width; cv.height = v0.height; cv.style.width = (v0.width / dpr) + 'px'; cv.dataset.page = n;
        box.appendChild(cv); slots.push(cv);
      }
      const drawn = new Set();
      const draw = async (cv) => {
        const n = Number(cv.dataset.page);
        if (drawn.has(n)) return; drawn.add(n);
        try {
          const page = n === 1 ? first : await doc.getPage(n);
          if (pvEl !== mine) return;
          const v = page.getViewport({ scale });
          cv.width = v.width; cv.height = v.height; cv.style.width = (v.width / dpr) + 'px';
          await page.render({ canvasContext: cv.getContext('2d'), viewport: v }).promise;
        } catch (e) { drawn.delete(n); }
      };
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((entries) => entries.forEach((x) => { if (x.isIntersecting) draw(x.target); }), { root: box.closest('.mx-pv-scroll') || null, rootMargin: '1200px 0px' });
        slots.forEach((cv) => io.observe(cv));
      } else for (const cv of slots) await draw(cv);
    } catch (err) {
      if (pvEl === mine) box.innerHTML = '<div class="mx-pv-wait">Nu am putut deschide PDF-ul aici.<br><a class="k-btn is-primary" href="' + esc(url) + '" download>' + icon('download') + 'Descarcă</a></div>';
    }
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && pvEl) closePreview(); });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-preview]');
    if (!a) return;
    e.preventDefault();
    openPreview(a.dataset.preview, a.dataset.pvKind, a.dataset.pvName);
  });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('[data-chat]');
    if (!a) return;
    e.preventDefault();
    if (K.drawerOpen && K.closeDrawer) K.closeDrawer();
    chatWith(a.dataset.chat, { name: a.dataset.chatName || '', city: a.dataset.chatCity || '', interest: a.dataset.chatInterest || '', text: a.dataset.chatText || '' });
  });
  // booked from the conversation: its header shows the new appointment
  K.on('appointment:created', (a) => { if (panel && C.selectedPhone && a && tail(a.clientPhone) === tail(C.selectedPhone)) loadThread(C.selectedPhone, false); });

  K.section('mesaje', { mount, show() { if (C.loaded) { paintThread(); requestAnimationFrame(fitWrap); } load(true); } });
  // opened on a filter from elsewhere (K.go('mesaje/wait'): the manager's KPI, „mesaje care așteaptă”)
  K.on('mesaje:sub', (v) => { if (!['all', 'wait', 'unread', 'open'].includes(v)) return; C.show = v; if (panel && panel.querySelector('[data-mx-list]')) paintList(); });
  K.on('remote', () => { if (panel && K.isActive('mesaje')) load(); });
  // leaving Mesaje on a phone gives the bottom bar back
  window.addEventListener('hashchange', () => { if (!K.isActive('mesaje')) document.documentElement.classList.remove('mx-thread-open'); });
})();
