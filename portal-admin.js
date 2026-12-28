// Centrul360 portal, owner sections: Aprobări, Echipa (people · salaries · Condică), Oferte, Integrări.
// Aprobări: decision cards (A / R keys), optional reason on reject, bulk approve.
// Echipa: one card per person (role, salary, month numbers); a drawer to edit profile,
// reset password, (de)activate, the net salary (what she sees in "Salariu"). Oferte: the ONE offer list (website + portal + Creative) as
// site-like cards with live preview, toggles, drag-to-reorder and the marketing brief Creative
// writes ads from. Integrări: Facebook Lead Ads, YouTube and TikTok (Conținut), WhatsApp, Creative, the site, ElevenLabs and Kling AI (keys for api/ai-media.js).
(function () {
  'use strict';
  const K = window.K;
  const { esc, icon } = K;
  // „din 34 (13 din 2026), 2 folosite anul acesta”: the year's days plus what she brings from last year (api/portal-attendance.js)
  const leaveSub = (b) => { const c = Number(b.carry) || 0, y = Number(b.year) - 1; return 'din ' + (Number(b.annualLeaveDays) + c) + (c > 0 ? ' (' + c + ' din ' + y + ')' : c < 0 ? ' (' + -c + (c === -1 ? ' luată' : ' luate') + ' în plus în ' + y + ')' : '') + ', ' + b.daysUsed + ' folosite anul acesta'; };
  const cat = (k) => (K.cats && (K.cats[k] || K.cats[K.catKey(k)])) || k || '';
  const ROLES = [['receptie', 'Recepție'], ['cosmetician', 'Cosmeticiană'], ['manager', 'Manager'], ['admin', 'Admin']];
  const LOCS = [['Timișoara', 'Timișoara'], ['Arad', 'Arad']];
  const monthOf = K.monthOf;

  // =====================================================================================
  // APROBĂRI
  // =====================================================================================
  let apanel;
  function mountApprovals(p) {
    apanel = p;
    apanel.classList.add('k-panel', 'ad');
    apanel.innerHTML = '<div class="k-head"><div><div class="k-eyebrow">Echipă</div><h2>Aprobări</h2></div>' +
      '<div class="k-head-actions" data-head></div></div><div data-body></div>' +
      // (7.12) the recommended programs the cosmeticians photographed, for the owner and the manager
      '<section class="k-card" style="margin-top:1rem"><div class="k-card-head"><h3>' + icon('file') + 'Programe recomandate</h3></div><div data-prog><div class="k-skel" style="height:64px"></div></div></section>' +
      (K.data && K.data.isAdmin ? '<section class="k-card" style="margin-top:1rem"><div class="k-card-head"><h3>' + icon('clock') + 'Pontaj: ore peste / sub program</h3></div><div data-time></div></section>' +
      '<section class="k-card" style="margin-top:1rem"><div class="k-card-head"><h3>' + icon('calendar') + 'Cereri de concediu</h3></div><div data-leave></div></section>' : '');
    apanel.addEventListener('click', onApprovalClick);
    loadPrograms();
    if (K.data && K.data.isAdmin) { loadLeaveApprovals(); loadTimeApprovals(); }
    document.addEventListener('keydown', (e) => {
      if (!K.isActive('aprobari') || K.drawerOpen || K.typing(document.activeElement) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('.c360-dialog-root, .c360-palette-root')) return;
      const first = apanel.querySelector('.ad-card[data-sale]:not(.is-leaving)');
      if (!first) return;
      if (e.key.toLowerCase() === 'a') { e.preventDefault(); decide(first.dataset.sale, 'approve'); }
      if (e.key.toLowerCase() === 'r') { e.preventDefault(); decide(first.dataset.sale, 'reject'); }
    });
  }
  // what an upsell has brought her so far, the number Salariu counts (api/_lib/commission.js summaryOf: from November 2026
  // 4% of the money received, minus the refunds); a line added by hand: its own sum
  const commOfSale = (s) => (s && s.cash ? Number(s.cash.lei) || 0 : Number(s && s.commission) || 0);
  function renderApprovals() {
    if (!apanel || !K.data || !K.data.admin) return;
    const pend = K.data.admin.pendingSales.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
    const month = K.thisMonth();
    const decided = K.data.admin.allSales.filter((s) => s.status !== 'pending' && s.decidedAt).sort((a, b) => (a.decidedAt < b.decidedAt ? 1 : -1)).slice(0, 8);
    const totalComm = pend.reduce((a, s) => a + (s.cash && s.cash.rule === 'cash' ? s.cash.lei : K.commissionOf(s.amount)), 0);
    apanel.querySelector('[data-head]').innerHTML = pend.length > 1 ? '<button type="button" class="k-btn is-good" data-all>' + icon('check') + 'Aprobă toate (' + pend.length + ')</button>' : '';
    const approvedMonth = K.data.admin.allSales.filter((s) => s.status === 'approved' && monthOf(s.date) === month);
    apanel.querySelector('[data-body]').innerHTML =
      '<div class="k-grid c3 k-stagger" style="margin-bottom:1rem">' +
        '<div class="k-stat is-warn"><div class="k-stat-top"><span class="k-stat-ic">' + icon('clock') + '</span>În așteptare</div><div class="k-stat-value" data-count="' + pend.length + '" data-key="ad-p">0</div><div class="k-stat-sub">' + K.lei(pend.reduce((a, s) => a + Number(s.amount || 0), 0)) + ' vândut</div></div>' +
        '<div class="k-stat is-accent"><div class="k-stat-top"><span class="k-stat-ic">' + icon('percent') + '</span>Comision de plătit dacă aprobi</div><div class="k-stat-value" data-count="' + Math.round(totalComm) + '" data-fmt="lei" data-key="ad-c">0</div><div class="k-stat-sub">4% din banii încasați până acum</div></div>' +
        '<div class="k-stat is-good"><div class="k-stat-top"><span class="k-stat-ic">' + icon('check') + '</span>Aprobate luna asta</div><div class="k-stat-value" data-count="' + approvedMonth.length + '" data-key="ad-a">0</div><div class="k-stat-sub">' + K.lei(approvedMonth.reduce((a, s) => a + Number(s.cash && s.cash.rule === 'cash' ? s.cash.lei : s.commission || 0), 0)) + ' comision</div></div>' +
      '</div>' +
      (pend.length ? '<p class="ad-keys">' + icon('info') + 'Scurtături: <kbd>A</kbd> aprobă, <kbd>R</kbd> respinge prima vânzare din listă.</p><div class="ad-list">' + pend.map((s) => {
        return '<article class="ad-card" data-sale="' + esc(s.id) + '">' + K.avatar(s.employeeName, 44) +
          '<div class="ad-main"><div class="ad-top"><b>' + esc(s.employeeName) + '</b><span class="k-tag">' + icon('pin') + esc(s.employeeLocation) + '</span><span class="k-muted">' + esc(K.dateLong(s.date)) + '</span></div>' +
          '<div class="ad-what">' + esc(s.treatment) + '</div><div class="ad-sub">' + esc(cat(s.category)) + (s.client ? ' · ' + esc(s.client) : '') + (s.note && s.origin !== 'upsell' ? ' · „' + esc(s.note) + '”' : '') + '</div></div>' +
          (s.cash && s.cash.rule === 'cash'
            // from November 2026: the commission comes with the money (4% of each payment); what was paid so far, what is still to come
            ? '<div class="ad-money"><span class="ad-label">upsell</span><b>' + K.lei(s.amount, 2) + '</b><span>încasat ' + K.lei(s.cash.paid, 2) + ' · comision acum <b>' + K.lei(s.cash.lei, 2) + '</b>' + (s.cash.rest > 0 ? ' · încă ' + K.lei(s.cash.restLei, 2) + ' la restul' : '') + '</span></div>'
            : '<div class="ad-money"><span class="ad-label">upsell</span><b>' + K.lei(s.amount, 2) + '</b><span>profit ' + K.lei(K.profitOf(s.amount), 2) + ' · comision <b>' + K.lei(K.commissionOf(s.amount), 2) + '</b></span></div>') +
          '<div class="ad-actions"><button type="button" class="k-btn is-danger" data-reject="' + esc(s.id) + '">' + icon('x') + 'Respinge</button><button type="button" class="k-btn is-good" data-approve="' + esc(s.id) + '">' + icon('check') + 'Aprobă</button></div></article>';
      }).join('') + '</div>'
        : '<section class="k-card">' + K.empty('shield', 'Nimic de aprobat', 'Când la o încasare se bifează „Upsell efectuat”, cererea de comision apare aici. Cererile de concediu sunt mai jos.') + '</section>') +
      (decided.length ? '<section class="k-card" style="margin-top:1rem"><div class="k-card-head"><h3>' + icon('clock') + 'Decise recent</h3></div><div class="k-list">' + decided.map((s) =>
        '<div class="k-row">' + K.avatar(s.employeeName, 30) + '<div class="k-row-main"><div class="k-row-title">' + esc(s.treatment) + '</div><div class="k-row-sub">' + esc(s.employeeName) + ' · ' + esc(K.dateShort(s.date)) + ' · ' + K.lei(s.amount) + (s.decisionNote ? ' · „' + esc(s.decisionNote) + '”' : '') + '</div></div>' +
        '<div class="k-row-end"><span class="k-tag is-' + (s.status === 'approved' ? 'good' : 'bad') + '">' + (s.status === 'approved' ? 'Aprobată · ' + K.lei(commOfSale(s), 2) : 'Respinsă') + '</span></div></div>').join('') + '</div></section>' : '');
    K.countAll(apanel);
  }
  async function decide(id, decision) {
    const card = apanel.querySelector('[data-sale="' + id + '"]');
    let reason = '';
    if (decision === 'reject') {
      reason = await K.ui().prompt({ title: 'Respingi vânzarea?', message: 'Spune-i pe scurt de ce, vede motivul în „Salariu”.', label: 'Motiv (opțional)', confirmText: 'Respinge' });
      if (reason === null) return;
    }
    if (card) card.classList.add('is-leaving', decision === 'approve' ? 'is-yes' : 'is-no');
    try {
      await K.api('/api/portal-approve', { saleId: id, decision, reason });
      K.ui().toast(decision === 'approve' ? 'Aprobată.' : 'Respinsă.', decision === 'approve' ? 'success' : 'info');
      setTimeout(() => K.reload(), 260);
    } catch (e) { if (card) card.classList.remove('is-leaving', 'is-yes', 'is-no'); K.ui().toast(e.code === 'already_decided' ? 'Ziua a fost deja decisă.' : K.errText(e), 'error'); }
  }
  async function onApprovalClick(e) {
    const a = e.target.closest('[data-approve]'); if (a) return decide(a.dataset.approve, 'approve');
    const r = e.target.closest('[data-reject]'); if (r) return decide(r.dataset.reject, 'reject');
    const ap = e.target.closest('[data-approve-prog]'); if (ap) return decideProgram(ap.dataset.approveProg, 'approve');
    const rp = e.target.closest('[data-reject-prog]'); if (rp) return decideProgram(rp.dataset.rejectProg, 'reject');
    const cp = e.target.closest('[data-prog-client]'); if (cp) { const id = cp.dataset.progClient; K.go('contacte'); setTimeout(() => K.emit('contacts:open', id), 250); return; }
    const al = e.target.closest('[data-approve-leave]'); if (al) return decideLeave(al.dataset.approveLeave, 'approved');
    const rl = e.target.closest('[data-reject-leave]'); if (rl) return decideLeave(rl.dataset.rejectLeave, 'rejected');
    const at = e.target.closest('[data-approve-time]'); if (at) return decideTime(at.dataset.approveTime, 'approve');
    const rt = e.target.closest('[data-reject-time]'); if (rt) return decideTime(rt.dataset.rejectTime, 'reject');
    if (e.target.closest('[data-all]')) {
      const pend = K.data.admin.pendingSales;
      if (!(await K.ui().confirm({ title: 'Aprobi toate cele ' + pend.length + ' vânzări?', message: 'Comisionul se calculează pentru fiecare cu regulile de acum.', confirmText: 'Aprobă toate' }))) return;
      let bad = 0;
      for (const s of pend) { try { await K.api('/api/portal-approve', { saleId: s.id, decision: 'approve' }); } catch (err) { if (err.code !== 'already_decided') bad++; } }
      K.ui().toast(bad ? 'Aprobate ' + (pend.length - bad) + ' din ' + pend.length + ', restul nu. Încearcă din nou.' : 'Toate vânzările au fost aprobate.', bad ? 'error' : 'success');
      K.reload();
    }
  }
  // ---------------------------------------------------------------- Programe recomandate (7.12)
  // The paper „Program recomandat și ofertă” a cosmetician photographed at a client's booking (her sheet → „Program
  // recomandat”), with the sheet of that day and the offer saved on the booking: approved, its +5 lei counts in Salariu.
  const PG = { items: [], decided: [] };
  const fileUrl = (p) => '/api/portal-file?p=' + encodeURIComponent(p);
  async function loadPrograms() {
    if (!apanel) return;
    try { const j = await K.api('/api/portal-appointments', { action: 'programs' }); PG.items = j.items || []; PG.decided = j.decided || []; }
    catch (e) { PG.items = []; PG.decided = []; }
    renderPrograms();
  }
  function renderPrograms() {
    const box = apanel && apanel.querySelector('[data-prog]');
    if (!box) return;
    const D = K.data || {};
    K.badge('aprobari', PG.items.length + (D.isAdmin && D.admin ? D.admin.pendingSales.length + (D.admin.pendingTime || 0) + (D.admin.pendingLeave || 0) : 0), 'hot');
    const thumbs = (list, label) => list.map((f) => f.mime === 'application/pdf'
      ? '<a class="ad-prog-file" href="' + fileUrl(f.path) + '" target="_blank" rel="noopener">' + icon('file') + esc(label) + '</a>'
      : '<a class="ad-prog-ph" href="' + fileUrl(f.path) + '" target="_blank" rel="noopener" title="' + esc(label) + '"><img src="' + fileUrl(f.path) + '" alt="' + esc(label) + '" loading="lazy"><span>' + esc(label) + '</span></a>').join('');
    const offerTxt = (o) => !o ? '' : '<div class="ad-sub">' + icon('percent') + '<span>' + esc((o.lines || []).map((l) => l.name + (l.zone ? ', ' + l.zone : '') + ' × ' + l.sessions).join(' + ')) + (o.total ? ' · ' + K.lei(o.total) : '') + '</span></div>';
    box.innerHTML = (PG.items.length ? '<div class="ad-list">' + PG.items.map((a) =>
      '<article class="ad-card ad-prog" data-prog-card="' + esc(a.id) + '">' + K.avatar(a.cosmeticianName || '?', 44) +
        '<div class="ad-main"><div class="ad-top"><b>' + esc(a.cosmeticianName || '-') + '</b><span class="k-tag">' + icon('pin') + esc(a.location || '') + '</span><span class="k-muted">' + esc(K.dateLong(a.date)) + '</span></div>' +
          '<div class="ad-what">' + (a.clientId ? '<button type="button" class="ad-prog-client" data-prog-client="' + esc(a.clientId) + '">' + esc(a.clientName || 'Clienta') + '</button>' : esc(a.clientName || 'Clienta')) + (a.treatment ? ' · ' + esc(a.treatment) : '') + '</div>' +
          offerTxt(a.offer) +
          '<div class="ad-prog-files">' + thumbs(a.program, 'Program recomandat') + thumbs(a.sheets, 'Fișa de consultație') + '</div></div>' +
        '<div class="ad-money"><span class="ad-label">bonus</span><b>+5 lei</b><span>' + (a.status === 'finalizata' ? 'ședința s-a încheiat' : 'după ședință') + '</span></div>' +
        '<div class="ad-actions"><button type="button" class="k-btn is-danger" data-reject-prog="' + esc(a.id) + '">' + icon('x') + 'Respinge</button><button type="button" class="k-btn is-good" data-approve-prog="' + esc(a.id) + '">' + icon('check') + 'Aprobă</button></div></article>').join('') + '</div>'
      : '<p class="k-muted">Niciun program recomandat de aprobat.</p>') +
      (PG.decided.length ? '<div class="k-list" style="margin-top:.75rem">' + PG.decided.map((d) => '<div class="k-row">' + K.avatar(d.cosmeticianName || '?', 30) + '<div class="k-row-main"><div class="k-row-title">' + esc(d.clientName || 'Clienta') + '</div><div class="k-row-sub">' + esc(d.cosmeticianName || '') + ' · ' + esc(K.dateShort(d.date)) + (d.reason ? ' · „' + esc(d.reason) + '”' : '') + '</div></div><div class="k-row-end"><span class="k-tag is-' + (d.status === 'approved' ? 'good' : 'bad') + '">' + (d.status === 'approved' ? 'Aprobat' : 'Respins') + '</span></div></div>').join('') + '</div>' : '');
  }
  async function decideProgram(id, decision) {
    const card = apanel.querySelector('[data-prog-card="' + id + '"]');
    let reason = '';
    if (decision === 'reject') {
      reason = await K.ui().prompt({ title: 'Respingi programul?', message: 'Spune-i pe scurt de ce.', label: 'Motiv (opțional)', confirmText: 'Respinge' });
      if (reason === null) return;
    }
    if (card) card.classList.add('is-leaving', decision === 'approve' ? 'is-yes' : 'is-no');
    try {
      await K.api('/api/portal-appointments', { action: 'program_decide', id, decision, reason });
      K.ui().toast(decision === 'approve' ? 'Aprobat. +5 lei la bonus.' : 'Respins.', decision === 'approve' ? 'success' : 'info');
      setTimeout(loadPrograms, 260);
    } catch (e) { if (card) card.classList.remove('is-leaving', 'is-yes', 'is-no'); K.ui().toast(e.code === 'already_decided' ? 'A fost deja decis.' : K.errText(e), 'error'); if (e.code === 'already_decided') loadPrograms(); }
  }
  K.section('aprobari', { mount: mountApprovals, show() { renderApprovals(); loadPrograms(); if (K.data && K.data.isAdmin) { loadLeaveApprovals(); loadTimeApprovals(); } }, data() { if (apanel && K.isActive('aprobari')) renderApprovals(); } });

  // ---------------------------------------------------------------- Cereri de concediu
  // Second, clearly separate list inside the same Aprobări tab, leave requests aren't tied to
  // commission, but it's the same "admin decides, team sees the result" mental model.
  const LEAVE_TYPE_LABELS = { odihna: 'Concediu de odihnă', fara_plata: 'Concediu fără plată', medical: 'Concediu medical', alta: 'Alt tip de concediu', suplimentare: 'Ore libere din suplimentare' };
  // "1h 05" / "45 min", with the sign when asked
  const fmtMin = (m, sign) => { const a = Math.abs(Math.round(m || 0)); const h = Math.floor(a / 60), r = a % 60; return (sign ? (m > 0 ? '+' : m < 0 ? '-' : '') : '') + (h ? h + 'h' + (r ? ' ' + K.pad(r) : '') : r + ' min'); };
  const LV = { requests: [] };
  function empNameFor(id) {
    if (id === 'admin') return 'Admin';
    const e = (K.data.admin.employees || []).find((x) => x.id === id);
    return e ? e.name : id;
  }
  async function loadLeaveApprovals() {
    if (!apanel) return;
    try { const j = await K.api('/api/portal-leave', { action: 'list' }); LV.requests = j.requests || []; renderLeaveApprovals(); }
    catch (e) { /* badge-less, best effort */ }
  }
  function renderLeaveApprovals() {
    const box = apanel && apanel.querySelector('[data-leave]');
    if (!box) return;
    const pending = LV.requests.filter((r) => r.status === 'pending');
    const decided = LV.requests.filter((r) => r.status !== 'pending').slice(0, 8);
    box.innerHTML = (pending.length ? '<div class="ad-list">' + pending.map((r) => leaveCardHtml(r)).join('') + '</div>'
      : '<p class="k-muted">Nicio cerere în așteptare.</p>') +
      (decided.length ? '<div class="k-list" style="margin-top:.8rem">' + decided.map((r) =>
        '<div class="k-row"><div class="k-row-main"><div class="k-row-title">' + esc(empNameFor(r.employeeId)) + ' · ' + esc(LEAVE_TYPE_LABELS[r.type] || r.type) + '</div>' +
        '<div class="k-row-sub">' + esc(K.dateShort(r.startDate)) + ' - ' + esc(K.dateShort(r.endDate)) + (r.rejectionNote ? ' · „' + esc(r.rejectionNote) + '”' : '') + '</div></div>' +
        '<span class="k-tag is-' + (r.status === 'approved' ? 'good' : 'bad') + '">' + (r.status === 'approved' ? 'Aprobată' : 'Respinsă') + '</span>' +
        (r.status === 'approved' ? '<a class="k-icon-btn" target="_blank" rel="noopener" href="/api/portal-leave-pdf?id=' + esc(r.id) + '" title="PDF">' + icon('file') + '</a>' : '') + '</div>').join('') + '</div>' : '');
  }
  function leaveCardHtml(r) {
    return '<article class="ad-card" data-leave-req="' + esc(r.id) + '">' + K.avatar(empNameFor(r.employeeId), 44) +
      '<div class="ad-main"><div class="ad-top"><b>' + esc(empNameFor(r.employeeId)) + '</b><span class="k-tag">' + esc(LEAVE_TYPE_LABELS[r.type] || r.type) + '</span>' + (r.short ? '<span class="k-tag is-warn">sub 2 luni</span>' : '') + '<span class="k-muted">' + esc(K.dateLong(r.startDate)) + '</span></div>' +
      '<div class="ad-what">' + esc(K.dateShort(r.startDate)) + ' - ' + esc(K.dateShort(r.endDate)) + ' · ' + K.plural(r.workDays, 'zi', 'zile') + '</div>' +
      (r.reason ? '<div class="ad-sub">„' + esc(r.reason) + '”</div>' : '') +
      (r.type === 'suplimentare' ? '<div class="ad-plan"><b>' + icon('trend') + 'Folosește ' + fmtMin(r.minutes) + ' din orele suplimentare</b><span>Nu mai are de recuperat.</span></div>' : '') +
      (r.recovery ? '<div class="ad-plan"><b>' + icon('refresh') + 'Cu recuperare: ' + fmtMin(r.recovery.minutes) + '</b><span>' + (r.recovery.plan || []).map((x) => esc(K.dateShort(x.date)) + ' · ' + fmtMin(x.minutes)).join('  ·  ') + '</span></div>' : '') + '</div>' +
      '<div class="ad-actions"><button type="button" class="k-btn is-danger" data-reject-leave="' + esc(r.id) + '">' + icon('x') + 'Respinge</button><button type="button" class="k-btn is-good" data-approve-leave="' + esc(r.id) + '">' + icon('check') + 'Aprobă</button></div></article>';
  }
  // ---------------------------------------------------------------- Pontaj: days over / under
  // Each finished day that's 15+ minutes off the 8 hours (or any weekend time). Shows what approving
  // does right now (covers hours to make up, goes to overtime, comes out of overtime, or becomes
  // hours to make up); the minutes can be corrected before approving.
  const TM = { list: [], balances: {}, rate: 40 };
  async function loadTimeApprovals() {
    if (!apanel) return;
    try { const j = await K.api('/api/portal-attendance', { action: 'adjust_list' }); TM.list = j.adjustments || []; TM.balances = j.balances || {}; TM.rate = j.rate || 40; renderTimeApprovals(); }
    catch (e) { /* best effort */ }
  }
  function effectText(bal, m) {
    if (m > 0) {
      const cover = Math.min(bal.debt || 0, m), bank = m - cover;
      return (cover ? fmtMin(cover) + ' acoperă din orele de recuperat (are ' + fmtMin(bal.debt) + ')' : '') + (cover && bank ? ', ' : '') +
        (bank ? fmtMin(bank) + ' la ore suplimentare = ' + K.lei(Math.round(bank / 60 * TM.rate * 100) / 100) + ', cu salariul' : '');
    }
    const miss = -m, take = Math.min(bal.bank || 0, miss), debt = miss - take;
    return (take ? fmtMin(take) + ' se scad din orele suplimentare (are ' + fmtMin(bal.bank) + ')' : '') + (take && debt ? ', ' : '') + (debt ? fmtMin(debt) + ' trec la recuperat' : '');
  }
  function renderTimeApprovals() {
    const box = apanel && apanel.querySelector('[data-time]');
    if (!box) return;
    if (!TM.list.length) { box.innerHTML = '<p class="k-muted">Nicio zi peste sau sub program în așteptare.</p>'; return; }
    box.innerHTML = '<div class="ad-list">' + TM.list.map((a) => {
      const bal = TM.balances[a.employeeId] || { debt: 0, bank: 0 };
      const up = a.minutes > 0;
      const h = Math.floor(Math.abs(a.minutes) / 60), mi = Math.abs(a.minutes) % 60;
      return '<article class="ad-card ad-time" data-time-card="' + esc(a.id) + '">' + K.avatar(a.employeeName, 44) +
        '<div class="ad-main"><div class="ad-top"><b>' + esc(a.employeeName) + '</b>' + (a.location ? '<span class="k-tag">' + icon('pin') + esc(a.location) + '</span>' : '') + '<span class="k-muted">' + esc(K.dateLong(a.date)) + '</span>' + (a.weekend ? '<span class="k-tag is-accent">weekend</span>' : '') + (a.extraSpans && a.extraSpans.length ? '<span class="k-tag is-purple">ore suplimentare ' + esc(a.extraSpans.join(', ')) + '</span>' : '') + '</div>' +
          '<div class="ad-what">Sosire ' + esc(a.checkIn || '-') + ' · Plecare ' + esc(a.checkOut || '-') + ' · ' + fmtMin(a.worked) + ' lucrate' + (a.weekend ? '' : ' (program ' + fmtMin(a.expected) + ')') + '</div>' +
          '<div class="ad-sub ad-effect" data-effect>' + icon('info') + '<span>La aprobare: ' + effectText(bal, a.minutes) + '.</span></div></div>' +
        '<div class="ad-money ' + (up ? 'is-up' : 'is-down') + '"><span class="ad-label">' + (a.weekend ? 'suplimentar' : up ? 'peste program' : 'sub program') + '</span><b>' + fmtMin(a.minutes, true) + '</b>' +
          '<label class="ad-edit"><span>Aprobă</span><input type="number" min="0" max="24" data-th value="' + h + '" aria-label="Ore">h<input type="number" min="0" max="59" data-tm value="' + mi + '" aria-label="Minute">min</label></div>' +
        '<div class="ad-actions"><button type="button" class="k-btn is-danger" data-reject-time="' + esc(a.id) + '">' + icon('x') + 'Respinge</button><button type="button" class="k-btn is-good" data-approve-time="' + esc(a.id) + '">' + icon('check') + 'Aprobă</button></div></article>';
    }).join('') + '</div>';
    // a corrected number shows its effect right away
    box.querySelectorAll('[data-time-card]').forEach((card) => card.addEventListener('input', () => {
      const a = TM.list.find((x) => x.id === card.dataset.timeCard);
      const m = Math.sign(a.minutes) * ((Number(card.querySelector('[data-th]').value) || 0) * 60 + (Number(card.querySelector('[data-tm]').value) || 0));
      card.querySelector('[data-effect] span').textContent = m ? 'La aprobare: ' + effectText(TM.balances[a.employeeId] || { debt: 0, bank: 0 }, m) + '.' : 'Cu 0 minute nu se schimbă nimic.';
    }));
  }
  async function decideTime(id, decision) {
    const card = apanel.querySelector('[data-time-card="' + id + '"]');
    const a = TM.list.find((x) => x.id === id);
    let note = '';
    if (decision === 'reject') {
      note = await K.ui().prompt({ title: 'Respingi ziua?', message: 'Ex.: a uitat să ponteze plecarea. Vede motivul în notificări.', label: 'Motiv (opțional)', confirmText: 'Respinge' });
      if (note === null) return;
    }
    const minutes = card ? (Number(card.querySelector('[data-th]').value) || 0) * 60 + (Number(card.querySelector('[data-tm]').value) || 0) : Math.abs(a.minutes);
    if (card) card.classList.add('is-leaving', decision === 'approve' ? 'is-yes' : 'is-no');
    try {
      await K.api('/api/portal-attendance', { action: 'adjust_decide', id, decision, minutes, note });
      K.ui().toast(decision === 'approve' ? 'Aprobat.' : 'Respins.', decision === 'approve' ? 'success' : 'info');
      setTimeout(loadTimeApprovals, 260);
      K.reload();
    } catch (e) { if (card) card.classList.remove('is-leaving', 'is-yes', 'is-no'); K.ui().toast(K.errText(e), 'error'); }
  }

  async function decideLeave(id, decision) {
    const card = apanel.querySelector('[data-leave-req="' + id + '"]');
    let rejectionNote = '';
    if (decision === 'rejected') {
      rejectionNote = await K.ui().prompt({ title: 'Respingi cererea de concediu?', message: 'Spune-i pe scurt de ce, vede motivul la cererea ei.', label: 'Motiv (opțional)', confirmText: 'Respinge' });
      if (rejectionNote === null) return;
    }
    const req = LV.requests.find((x) => x.id === id) || {};
    try {
      // approved: the hours asked when needed („Ore libere”), her bookings those days in a sheet (portal-calendar.js)
      if (decision === 'approved') { if (!(await K.approveLeave(id, card, empNameFor(req.employeeId), req.minutes))) return; }
      if (card) card.classList.add('is-leaving', decision === 'approved' ? 'is-yes' : 'is-no');
      if (decision !== 'approved') await K.api('/api/portal-leave', { action: 'decide', id, decision, rejectionNote });
      K.ui().toast(decision === 'approved' ? 'Cerere aprobată, PDF-ul e generat.' : 'Cerere respinsă.', decision === 'approved' ? 'success' : 'info');
      setTimeout(loadLeaveApprovals, 260);
      K.reload();
    } catch (e) { if (card) card.classList.remove('is-leaving', 'is-yes', 'is-no'); K.ui().toast(e.code === 'not_enough_overtime' ? 'Nu mai are destule ore suplimentare pentru cererea asta.' : e.code === 'already_decided' ? 'Cererea a fost deja decisă.' : e.code === 'employee_left' ? 'A plecat din echipă, cererea nu se mai aprobă.' : K.errText(e), 'error'); }
  }

  // =====================================================================================
  // ECHIPA
  // =====================================================================================
  const METRICS = {
    incasari_atribuite_luna: { label: 'Încasări din tratamentele făcute de ea (luna)', ron: true, roles: ['cosmetician'] },
    programari_finalizate_luna: { label: 'Tratamente făcute și încasate (luna)', roles: ['cosmetician'] },
    comision_aprobat_luna: { label: 'Comision din upsell, aprobat (luna)', ron: true, roles: ['cosmetician', 'receptie'] },
    vanzari_aprobate_luna: { label: 'Upselluri aprobate (luna)', roles: ['cosmetician', 'receptie'] },
    leaduri_contactate_luna: { label: 'Leaduri contactate (luna)', roles: ['receptie'] },
    leaduri_programate_luna: { label: 'Leaduri programate din pipeline (luna)', roles: ['receptie'] },
    incasari_inregistrate_luna: { label: 'Încasări înregistrate de ea (luna)', ron: true, roles: ['receptie'] },
    programari_confirmate_azi: { label: 'Programări confirmate azi', roles: ['cosmetician'] },
    programari_anulate_azi: { label: 'Programări anulate azi', roles: ['cosmetician'] },
    manual: { label: 'Manual (valoare introdusă de tine)', roles: ['cosmetician', 'receptie'] },
  };
  let epanel;
  const TEAM = { tab: 'people' };
  // where someone works, one source everywhere (Oameni, the card, Salarii): a manager's clinics (`manages`), else her clinic
  const whereOf = (e) => {
    const full = e && e.role === 'manager' && !e.manages ? ((K.data && K.data.admin && K.data.admin.employees) || []).find((x) => x.id === e.id) : null;
    const m = (full || e || {}).manages;
    return e && e.role === 'manager' ? (m && m.length ? m : ['Timișoara', 'Arad']).join(' și ') : (e && e.location) || '';
  };
  function showTeamTab() {
    epanel.querySelectorAll('[data-pane]').forEach((x) => { x.hidden = x.dataset.pane !== TEAM.tab; });
    if (TEAM.tab === 'salarii') renderPayroll();
    if (TEAM.tab === 'condica' && K.mountCondica) K.mountCondica(epanel.querySelector('[data-cond]'));
    if (TEAM.tab === 'manual') loadManual();
  }
  // ---- the managers' pay at a glance (probation, this month's bonus), for the cards and Salarii (api/portal-salariu.js)
  const MGRS = { list: null, at: 0, busy: false };
  function loadManagers() {
    if (MGRS.busy || (MGRS.list && Date.now() - MGRS.at < 60e3)) return;
    if (!((K.data && K.data.admin && K.data.admin.employees) || []).some((e) => e.role === 'manager' && e.active)) return;
    MGRS.busy = true;
    K.api('/api/portal-salariu?view=managers').then((r) => { MGRS.list = r.managers || []; MGRS.at = Date.now(); MGRS.busy = false; if (epanel && K.isActive('angajati')) { renderTeam(); if (TEAM.tab === 'salarii') renderPayroll(); } })
      .catch(() => { MGRS.busy = false; });
  }
  const mgrOf = (id) => (MGRS.list || []).find((m) => m.id === id) || null;
  const mgrBonusText = (m) => (!m ? '-' : m.final ? K.lei(m.final.lei) : m.estimate ? '~' + K.lei(m.estimate.bonus) : '-');
  // (the candidates: Pipeline → Angajări, the one place of the hiring, with „Creează contul” on a hired one, 16.11)
  K.on('team:new', (pre) => { if (K.data && K.data.isAdmin) openNewEmployee(pre); });
  function mountTeam(p) {
    epanel = p;
    epanel.classList.add('k-panel', 'ad');
    epanel.innerHTML = '<div class="k-head"><div><div class="k-eyebrow">Timișoara și Arad</div><h2>Echipa</h2></div>' +
      '<div class="k-head-actions"><button type="button" class="k-btn is-accent" data-new>' + icon('userPlus') + 'Angajat nou</button></div></div>' +
      '<div class="ad-teamtabs">' + K.seg('teamtab', [['people', 'Oameni', 'users'], ['salarii', 'Salarii', 'wallet'], ['manual', 'Ajustări', 'sliders'], ['condica', 'Condică', 'clock']], TEAM.tab, 'is-big') + '</div>' +
      '<div data-pane="people"><div data-body></div></div><div data-pane="salarii" hidden><div data-pay></div></div><div data-pane="manual" hidden><div data-man></div></div><div data-pane="condica" hidden><div data-cond></div></div>';
    epanel.addEventListener('click', (e) => {
      if (e.target.closest('[data-new]')) return openNewEmployee();
      const c = e.target.closest('[data-emp]');
      if (c) openEmployee(c.dataset.emp);
      const po = e.target.closest('[data-payout]');
      if (po) payOvertime(po.dataset.payout);
      const pm = e.target.closest('[data-pm]');
      if (pm && !pm.disabled) payMonth(pm.dataset.pm === '0' ? K.thisMonth() : monthStep(PM.month || K.thisMonth(), +pm.dataset.pm));
      const pc = e.target.closest('[data-pr-comm]');
      if (pc) openComm(pc.dataset.prComm);
      const pk = e.target.closest('[data-pr-cash]');
      if (pk) openCash(pk.dataset.prCash);
      const mp = e.target.closest('[data-mgr-pay]');
      if (mp && K.openManagerPay) K.openManagerPay(mp.dataset.mgrPay);
      const ma = e.target.closest('[data-man-add]');
      if (ma) openManual(ma.dataset.manAdd);
      const md = e.target.closest('[data-man-del]');
      if (md) delManual(md.dataset.manDel, md.dataset.kind);
    });
    epanel.addEventListener('change', async (e) => {
      if (e.target.name === 'teamtab') { TEAM.tab = e.target.value; showTeamTab(); }
    });
  }
  function empStats(e) {
    const A = K.data.admin, month = K.thisMonth();
    const sales = A.allSales.filter((s) => s.employeeId === e.id);
    const appr = sales.filter((s) => s.status === 'approved' && monthOf(s.date) === month);
    const pend = sales.filter((s) => s.status === 'pending');
    const recorded = (K.data.incasari || []).filter((s) => s.employeeId === e.id && monthOf(s.date) === month);
    const performed = (K.data.incasari || []).filter((s) => s.performedBy === e.id && monthOf(s.date) === month);
    // the month's commission as Salariu counts it (Echipa → Salarii, the same row): never the whole value of the upsells
    const pay = ((A.payroll || []).find((x) => x.id === e.id)) || null;
    return {
      comm: pay ? Number(pay.commission) || 0 : appr.reduce((a, s) => a + commOfSale(s), 0), approved: appr.length, pending: pend.length,
      recorded: recorded.reduce((a, s) => a + Number(s.amount || 0), 0), performed: performed.reduce((a, s) => a + Number(s.amount || 0), 0),
    };
  }
  // a new salary's first day, by default: today, or the end of the manager's probation (its post-probation salary) when
  // that falls in this month or later
  function salaryFromDefault(e) {
    const t = K.today();
    if (e.role === 'manager' && /^\d{4}-\d{2}-\d{2}$/.test(e.roleSince || '')) { const end = K.addDays(e.roleSince, 30); if (end.slice(0, 7) >= t.slice(0, 7)) return end; }
    return t;
  }
  // her salaries with their days, when there is more than one or one starts later (Echipa → the person → Profil)
  function salaryHistoryHtml(e) {
    const h = (e.salaryHistory || []).filter((x) => x && x.from);
    const t = K.today();
    if (h.length < 2 && !h.some((x) => x.from > t)) return '';
    return '<div class="k-field full ad-salhist"><span>Istoricul salariului</span><ul>' + h.slice(-4).reverse().map((x) =>
      '<li><b>' + K.lei(x.lei) + '</b><span>' + (x.from > t ? 'din ' + esc(K.dateLong(x.from)) + ', programat' : 'din ' + esc(K.dateLong(x.from))) + '</span></li>').join('') + '</ul></div>';
  }
  // „a plecat pe 16 nov” (an account turned off before the day was kept: „a plecat”)
  const leftText = (e) => 'a plecat' + (e.leftAt ? ' pe ' + K.dateShort(e.leftAt) : '');
  function renderTeam() {
    if (!epanel || !K.data || !K.data.admin) return;
    const emps = K.data.admin.employees.filter((e) => e.id !== 'admin');
    const active = emps.filter((e) => e.active), inactive = emps.filter((e) => !e.active);
    loadManagers();
    const card = (e) => {
      const st = empStats(e);
      const pay = (K.data.admin.payroll || []).find((x) => x.id === e.id) || {};
      const mg = e.role === 'manager' ? mgrOf(e.id) : null, pb = mg && mg.probation;
      const kv = e.role === 'manager'
        ? [['Salariu', e.netSalary ? K.lei(e.netSalary) : '-'], ['Bonus', mgrBonusText(mg)], ['Probă', pb ? (pb.inProbation ? 'până ' + K.dateShort(pb.end) : 'încheiată') : '-']]
        : e.role === 'receptie'
        ? [['Salariu', e.netSalary ? K.lei(e.netSalary) : '-'], ['Bonus', K.lei(pay.bonus || 0)], ['Media/zi', pay.booking ? K.num(pay.booking.avg) : '-']]
        : [['Salariu', e.netSalary ? K.lei(e.netSalary) : '-'], ['Comision', K.lei(st.comm)], ['Tratamente', K.lei(st.performed)]];
      return '<button type="button" class="ad-emp' + (e.active ? '' : ' is-off') + '" data-emp="' + esc(e.id) + '"><div class="ad-emp-top">' + K.avatar(e.name, 46) +
        '<div><b>' + esc(e.name) + '</b><span>' + K.roleTag(e.role) + esc(whereOf(e)) + (e.active ? '' : ' · ' + leftText(e)) + '</span></div></div>' +
        '<dl class="ad-emp-kv" title="Luna curentă">' + kv.map(([k, v]) => '<div><dt>' + k + '</dt><dd>' + v + '</dd></div>').join('') + '</dl>' +
        (e.netSalary ? '' : '<div class="ad-emp-empty">' + icon('wallet') + 'Salariul nu e setat, apasă ca să-l pui</div>') +
        // the manager's probation is over and her salary is still the probation's: a reminder for the owner
        (pb && pb.remind ? '<div class="ad-emp-empty is-remind">' + icon('calendar') + 'Perioada de probă s-a încheiat pe ' + esc(K.dateShort(pb.end)) + (pb.after ? '. Salariul după probă: ' + K.lei(pb.after) : '. Verifică salariul') + '</div>' : '') +
        (e.active ? '<div class="ad-emp-push' + (e.pushDevices ? ' is-on' : '') + '">' + icon('bell') + (e.pushDevices ? 'Notificări pe ' + K.plural(e.pushDevices, 'telefon', 'telefoane') : 'Fără notificări pe telefon') + '</div>' : '') + '</button>';
    };
    epanel.querySelector('[data-body]').innerHTML =
      (active.length ? '<div class="ad-emps k-stagger">' + active.map(card).join('') + '</div>' : '<section class="k-card">' + K.empty('users', 'Niciun angajat încă', 'Adaugă primul om din echipă, primește username și parolă pentru portal.', '<button type="button" class="k-btn is-primary" data-new>' + icon('userPlus') + 'Angajat nou</button>') + '</section>') +
      // who left („A plecat”): out of the list, under a closed group, the newest first (her history stays on her card)
      (inactive.length ? '<details class="ad-inactive"><summary>Au plecat <b>' + inactive.length + '</b></summary><div class="ad-emps">' +
        inactive.slice().sort((a, b) => String(b.leftAt || '').localeCompare(String(a.leftAt || ''))).map(card).join('') + '</div></details>' : '');
  }

  function goalRowHtml(g, i, role) {
    g = g || { title: '', metric: role === 'receptie' ? 'leaduri_programate_luna' : 'comision_aprobat_luna', target: '', reward: '', currentValue: 0 };
    const keys = Object.keys(METRICS).sort((a, b) => (METRICS[b].roles.includes(role) ? 1 : 0) - (METRICS[a].roles.includes(role) ? 1 : 0));
    return '<div class="ad-goal" data-g="' + i + '"><div class="ad-goal-row"><input data-f="title" placeholder="Nume obiectiv (ex: 25 de programări din pipeline)" value="' + esc(g.title) + '">' +
      '<button type="button" class="k-icon-btn" data-rmg="' + i + '" aria-label="Șterge obiectivul">' + icon('trash') + '</button></div>' +
      '<div class="ad-goal-grid"><label class="k-field"><span>Se măsoară</span><select data-f="metric">' + K.options(keys.map((k) => [k, METRICS[k].label + (METRICS[k].roles.includes(role) ? '' : ' ·')]), g.metric) + '</select></label>' +
      '<label class="k-field"><span>Țintă</span><input data-f="target" type="number" min="0" value="' + esc(g.target) + '"></label>' +
      '<label class="k-field" title="Se plătește când obiectivul e atins"><span>Bonus (lei)</span><input data-f="reward" type="number" min="0" step="10" value="' + esc(g.reward || '') + '" placeholder="0"></label>' +
      '<label class="k-field" data-cur style="' + (g.metric === 'manual' ? '' : 'display:none') + '"><span>Valoare curentă</span><input data-f="currentValue" type="number" value="' + esc(g.currentValue || 0) + '"></label></div>' +
      (g.current != null && g.metric !== 'manual' ? '<div class="ad-goal-now">' + icon('trend') + 'Acum: <b>' + (METRICS[g.metric] && METRICS[g.metric].ron ? K.lei(g.current) : g.current) + '</b> din ' + (METRICS[g.metric] && METRICS[g.metric].ron ? K.lei(g.target) : g.target) + '</div>' : '') + '</div>';
  }

  function openEmployee(id, tab) {
    const e = K.data.admin.employees.find((x) => x.id === id);
    if (!e) return;
    tab = tab || 'profile';
    let goals = JSON.parse(JSON.stringify(e.goals || []));
    const st = empStats(e);
    const sales = K.data.admin.allSales.filter((s) => s.employeeId === e.id).sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 25);
    const d = K.drawer({
      title: e.name, lead: K.avatar(e.name, 44), width: 600,
      subtitle: K.roleTag(e.role) + esc(whereOf(e)) + ' · @' + esc(e.username) + (e.active ? '' : ' · <b>' + esc(leftText(e)) + '</b>'),
      body:
        '<div class="ad-tabs">' + K.seg('emptab', [['profile', 'Profil & salariu', 'user'], ['condica', 'Condică', 'clock'], ['sales', 'Vânzări', 'receipt']], tab, 'is-big') + '</div>' +
        '<div data-pane="goals" hidden><div data-goals></div><button type="button" hidden data-addg></button></div>' +
        '<div data-pane="profile"' + (tab === 'profile' ? '' : ' hidden') + '><form class="k-form" data-profile>' +
          K.field('Salariu net (în mână)', '<div class="k-money"><input name="netSalary" type="number" min="0" step="50" inputmode="numeric" value="' + esc(e.netSalary || '') + '" placeholder="0"></div>', 'full', 'Cât primește în mână pe lună. Apare la ' + esc(e.name.split(' ')[0]) + ' în „Salariu”, împreună cu orele suplimentare și ' + (e.role === 'manager' ? 'bonusul.' : e.role === 'receptie' ? 'bonusul de programări.' : 'comisionul.')) +
          // a new salary counts from a day (the months before keep theirs); shown once the salary is changed
          '<div class="k-field full ad-salfrom" data-salfrom hidden><span>De la ce dată</span><input name="netSalaryFromDate" type="date" value="' + esc(salaryFromDefault(e)) + '">' +
            '<small class="k-muted">Lunile dinainte rămân cu salariul vechi. Luna schimbării se plătește pe zile.</small><small class="is-warn" data-salwarn hidden></small></div>' +
          salaryHistoryHtml(e) +
          // the day her net salary is paid (only the owner sees it: Cheltuieli)
          (e.role === 'admin' ? '' : K.field('Ziua salariului', '<input name="payDay" type="number" min="1" max="31" step="1" inputmode="numeric" value="' + esc(e.payDay || 15) + '">', 'full', 'Ziua din lună în care îi plătești salariul net. Apare doar la tine, în Cheltuieli.')) +
          K.field('Nume', '<input name="name" value="' + esc(e.name) + '" maxlength="100">', 'full') +
          K.field('Rol', K.seg('role', ROLES, e.role, 'is-big'), 'full', 'Conduce clinicile alese mai jos: tot ce face recepția acolo, plus programul echipei, pontajul și concediile, actele și pagina Manager. Nu vede profitul, costurile, salariile și reclamele.') +
          K.field('Locație', K.seg('location', LOCS, e.location, 'is-big'), 'full') +
          // the manager: the clinics she runs (a clinic opened later is added here by hand, never by itself)
          '<div class="k-field full ad-manages" data-manages' + (e.role === 'manager' ? '' : ' style="display:none"') + '><span>Clinicile pe care le conduce</span><div class="ad-manages-list">' +
            LOCS.map(([c]) => K.toggle('mg|' + c, e.role === 'manager' ? (e.manages && e.manages.length ? e.manages : LOCS.map((x) => x[0])).includes(c) : true, c)).join('') + '</div></div>' +
          // the manager: the salary after the probation (30 days from the day she became manager)
          (e.role === 'manager' ? K.field('Salariu net după perioada de probă', '<div class="k-money"><input name="netSalaryAfter" type="number" min="0" step="50" inputmode="numeric" value="' + esc(e.netSalaryAfter || '') + '" placeholder="0"></div>', 'full',
            (/^\d{4}-\d{2}-\d{2}$/.test(e.roleSince || '') ? 'Proba ține 30 de zile, până pe ' + esc(K.dateLong(K.addDays(e.roleSince, 30))) + '. ' : '') + 'Apare la ea ca informație. Salariul se schimbă doar când schimbi salariul net de mai sus; Echipa îți amintește după probă.') +
            '<div class="k-field full"><button type="button" class="k-btn is-outline" data-mgr-open>' + icon('trophy') + 'Bonusul și profitul lunii</button></div>' : '') +
          // a cosmetician counts in the manager's bonus condition once she finished the official training
          (e.role === 'cosmetician' ? '<div class="k-field full ad-trained">' + K.toggle('trainedOfficial', e.trainedOfficial !== false, 'A terminat trainingul oficial') + '<small class="k-muted">Doar cosmeticienele cu trainingul terminat intră în condiția bonusului (peste 1.500 lei pe zi lucrată).</small></div>' : '') +
          K.field('Zile de concediu pe an', '<input name="annualLeaveDays" type="number" min="0" max="60" value="' + esc(e.annualLeaveDays != null ? e.annualLeaveDays : 21) + '">', '', 'Minimul legal e 20; implicit 21.') +
          K.field('Ore contractate / zi', '<input name="contractedHoursPerDay" type="number" min="1" max="16" step="0.5" value="' + esc(e.contractedHoursPerDay != null ? e.contractedHoursPerDay : 8) + '">') + '</form>' +
          '<div class="ad-access"><button type="button" class="k-btn is-outline" data-pass>' + icon('key') + 'Resetează parola</button>' +
          (e.role === 'admin' || (K.data.me && e.id === K.data.me.id) ? '' : e.active
            ? '<button type="button" class="k-btn is-danger" data-left>' + icon('power') + 'A plecat</button>'
            : '<button type="button" class="k-btn is-outline" data-left>' + icon('calendar') + 'Schimbă ultima zi</button><button type="button" class="k-btn is-good" data-toggle>' + icon('power') + 'Reactivează contul</button>') + '</div>' +
          (e.role === 'admin' || (K.data.me && e.id === K.data.me.id) ? '' : '<p class="k-muted">' + (e.active
            ? 'Contul se oprește. Încasările și istoricul ei rămân.'
            : (e.leftAt ? 'Ultima zi: ' + esc(K.dateLong(e.leftAt)) + '. ' : '') + 'Încasările, istoricul și actele ei rămân.') + '</p>') + '</div>' +
        '<div data-pane="condica"' + (tab === 'condica' ? '' : ' hidden') + '><div data-balance><div class="k-skel" style="height:90px"></div></div></div>' +
        '<div data-pane="sales"' + (tab === 'sales' ? '' : ' hidden') + '>' +
          (e.role === 'admin' ? '' : '<div class="ad-bar" style="margin-bottom:.8rem"><button type="button" class="k-btn is-accent" data-add-ups>' + icon('plus') + 'Adaugă upsell</button><span class="k-muted">Unul sau mai multe, intră direct aprobate.</span></div>') +
          '<div class="k-grid c3" style="margin-bottom:.8rem">' +
          '<div class="k-stat is-good"><div class="k-stat-top">Comision luna</div><div class="k-stat-value">' + K.lei(st.comm) + '</div></div>' +
          '<div class="k-stat"><div class="k-stat-top">Aprobate</div><div class="k-stat-value">' + st.approved + '</div></div>' +
          '<div class="k-stat is-warn"><div class="k-stat-top">În așteptare</div><div class="k-stat-value">' + st.pending + '</div></div></div>' +
          (sales.length ? '<div class="k-list">' + sales.map((s) => { const t = Date.parse(s.createdAt || ''); const hhmm = Number.isFinite(t) ? ', ' + new Date(t).toLocaleTimeString('ro-RO', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' }) : '';
            // her client and the hour (the owner, 25.11)
            return '<div class="k-row"><div class="k-row-main"><div class="k-row-title">' + esc(s.treatment) + '</div><div class="k-row-sub">' + esc(K.dateShort(s.date) + hhmm) + (s.client ? ' · <b>' + esc(s.client) + '</b>' : '') + ' · ' + esc(cat(s.category)) + ' · ' + K.lei(s.amount) + '</div></div>' +
            '<span class="k-tag is-' + (s.status === 'approved' ? 'good' : s.status === 'pending' ? 'warn' : 'bad') + '">' + (s.status === 'approved' ? K.lei(commOfSale(s), 2) : s.status === 'pending' ? 'În așteptare' : 'Respinsă') + '</span></div>'; }).join('') + '</div>'
            : K.empty('receipt', 'Nicio vânzare logată', '')) + '</div>',
      footer: (e.active && e.role !== 'admin' ? '<button type="button" class="k-btn is-outline" data-preview title="Vezi portalul exact cum îl vede ' + esc(e.name.split(' ')[0]) + '">' + icon('eye') + 'Intră în cont</button>' : '') +
        '<span class="k-grow"></span><button type="button" class="k-btn" data-cancel>Închide</button><button type="button" class="k-btn is-primary" data-save' + (tab === 'profile' ? '' : ' hidden') + '>' + icon('check') + 'Salvează</button>',
      onMount(el) {
        const box = el.querySelector('[data-goals]');
        const pv = el.querySelector('[data-preview]');
        const au = el.querySelector('[data-add-ups]');
        if (au) au.addEventListener('click', () => openUpsells(e));
        if (tab === 'condica') loadBalance();
        if (pv) pv.addEventListener('click', () => K.busy(pv, () => K.previewAs(e.id)));
        const mo = el.querySelector('[data-mgr-open]');
        if (mo) mo.addEventListener('click', () => { d.close(); if (K.openManagerPay) K.openManagerPay(e.id); });
        const readGoals = () => { box.querySelectorAll('[data-g]').forEach((row) => { const g = goals[+row.dataset.g]; row.querySelectorAll('[data-f]').forEach((f) => { g[f.dataset.f] = f.value; }); }); };
        const paint = () => {
          box.innerHTML = goals.length ? goals.map((g, i) => goalRowHtml(g, i, e.role)).join('') : '<div class="ad-emp-empty" style="margin-bottom:.7rem">' + icon('target') + 'Niciun obiectiv. Adaugă unul, de ex. un bonus de 200 lei la 25 de programări.</div>';
          el.querySelector('[data-addg]').disabled = goals.length >= 4;
        };
        paint();
        box.addEventListener('change', (ev) => { if (ev.target.dataset.f === 'metric') { const row = ev.target.closest('[data-g]'); row.querySelector('[data-cur]').style.display = ev.target.value === 'manual' ? '' : 'none'; } });
        el.querySelector('[data-addg]').addEventListener('click', () => { readGoals(); goals.push({ title: '', metric: e.role === 'receptie' ? 'leaduri_programate_luna' : 'comision_aprobat_luna', target: '', reward: '' }); paint(); const t = box.querySelectorAll('[data-f="title"]'); t[t.length - 1].focus(); });
        box.addEventListener('click', (ev) => { const rm = ev.target.closest('[data-rmg]'); if (rm) { readGoals(); goals.splice(+rm.dataset.rmg, 1); paint(); } });
        let balanceLoaded = false;
        async function loadBalance() {
          if (balanceLoaded) return;
          balanceLoaded = true;
          const box = el.querySelector('[data-balance]');
          try {
            const [b, t] = await Promise.all([K.api('/api/portal-attendance', { action: 'balance', employeeId: e.id }), K.api('/api/portal-attendance', { action: 'timebank', employeeId: e.id })]);
            const hm = (m) => { const a = Math.abs(Math.round(m || 0)); const h = Math.floor(a / 60), r = a % 60; return a ? (h ? h + 'h' + (r ? ' ' + K.pad(r) : '') : r + ' min') : '0'; };
            box.innerHTML = '<div class="k-grid c3">' +
              '<div class="k-stat"><div class="k-stat-top">' + icon('calendar') + 'Zile de concediu rămase</div><div class="k-stat-value">' + b.daysLeft + '</div><div class="k-stat-sub">' + leaveSub(b) + '</div></div>' +
              '<div class="k-stat' + (t.debt ? ' is-warn' : '') + '"><div class="k-stat-top">' + icon('refresh') + 'De recuperat</div><div class="k-stat-value">' + hm(t.debt) + '</div></div>' +
              '<div class="k-stat' + (t.bank ? ' is-good' : '') + '"><div class="k-stat-top">' + icon('trend') + 'Ore suplimentare</div><div class="k-stat-value">' + hm(t.bank) + '</div><div class="k-stat-sub">' + K.lei(t.bankLei) + ' de plătit cu salariul</div></div></div>';
          } catch (err) { box.innerHTML = '<span class="k-muted">Nu am putut calcula.</span>'; }
        }
        el.querySelector('input[name=emptab]').addEventListener('change', (ev) => {
          el.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== ev.target.value; });
          el.querySelector('[data-save]').hidden = ev.target.value === 'sales' || ev.target.value === 'condica';
          if (ev.target.value === 'condica') loadBalance();
        });
        el.querySelector('[data-cancel]').addEventListener('click', () => d.close());
        el.querySelector('[data-pass]').addEventListener('click', async () => {
          const pw = await K.ui().prompt({ title: 'Parolă nouă pentru ' + e.name, message: 'Spune-i parola nouă; o poate folosi imediat.', label: 'Parolă (minim 6 caractere)', confirmText: 'Resetează' });
          if (pw == null) return;
          if (pw.length < 6) { K.ui().toast('Parola trebuie să aibă minim 6 caractere.', 'error'); return; }
          try { await K.api('/api/portal-employees', { action: 'reset_password', employeeId: e.id, newPassword: pw }); K.ui().toast('Parola a fost resetată.', 'success'); }
          catch (err) { K.ui().toast(K.errText(err), 'error'); }
        });
        // „A plecat”: her last working day (today unless another is picked); the account goes off, nothing she did is lost
        const lf = el.querySelector('[data-left]');
        if (lf) lf.addEventListener('click', async () => {
          const first = e.name.split(' ')[0];
          const day = await K.ui().prompt({ title: e.active ? first + ' a plecat?' : 'Ultima zi de lucru', type: 'date', value: e.leftAt || K.today(), label: 'Ultima zi de lucru',
            message: e.active ? 'Contul se oprește acum. Încasările ei rămân în totaluri, iar din luna asta nu mai intră în ținte și în bonus. Programările de după rămân în Calendar, pentru altă cosmeticiană.' : first + ' a plecat. Schimbă ziua dacă nu e cea bună.',
            confirmText: e.active ? 'A plecat' : 'Salvează', danger: e.active });
          if (day == null) return;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > K.today()) { K.ui().toast('Alege o zi de azi sau din urmă.', 'error'); return; }
          try {
            const j = await K.api('/api/portal-employees', { action: 'set_active', employeeId: e.id, active: false, leftAt: day });
            d.close(); K.reload();
            K.ui().toast(j && j.orphans ? first + ' are ' + K.plural(j.orphans, 'programare', 'programări') + ' după ' + K.dateShort(day) + '. Le găsești în Calendar, ca să le dai altcuiva.' : e.active ? 'Gata, ' + first + ' e la „Au plecat”.' : 'Ziua e schimbată.', j && j.orphans ? 'info' : 'success');
          } catch (err) { K.ui().toast(K.errText(err), 'error'); }
        });
        const tg = el.querySelector('[data-toggle]');
        if (tg) tg.addEventListener('click', async () => {
          try { await K.api('/api/portal-employees', { action: 'set_active', employeeId: e.id, active: true }); d.close(); K.ui().toast('Cont reactivat.', 'success'); K.reload(); }
          catch (err) { K.ui().toast(K.errText(err), 'error'); }
        });
        // the clinics of a manager show while the role picked is Manager
        const prof = el.querySelector('[data-profile]');
        if (prof) prof.addEventListener('change', (ev) => { if (ev.target.name === 'role') { const m = el.querySelector('[data-manages]'); if (m) m.style.display = ev.target.value === 'manager' ? '' : 'none'; } });
        // the salary changed: „de la ce dată” appears (a day in a month before: that month's pay changes, said under it)
        const salIn = prof && prof.querySelector('input[name=netSalary]'), salFrom = prof && prof.querySelector('[data-salfrom]');
        const salChanged = () => !!salIn && String(Math.round(Number(salIn.value) || 0)) !== String(Math.round(Number(e.netSalary) || 0));
        const salWarn = () => {
          const w = prof.querySelector('[data-salwarn]'), d = prof.querySelector('input[name=netSalaryFromDate]').value;
          const past = d && d.slice(0, 7) < K.today().slice(0, 7);
          w.hidden = !past; if (past) w.textContent = 'Luna ' + K.monthLabel(d.slice(0, 7)).split(' ')[0].toLowerCase() + ' e deja închisă: schimbarea modifică salariile și bonusul lunii.';
        };
        if (salIn && salFrom) {
          salIn.addEventListener('input', () => { const on = salChanged(); if (on && salFrom.hidden) { salFrom.hidden = false; if (K.reveal) K.reveal(salFrom); } else if (!on) salFrom.hidden = true; salWarn(); });
          prof.querySelector('input[name=netSalaryFromDate]').addEventListener('change', salWarn);
        }
        el.querySelector('[data-save]').addEventListener('click', (ev) => K.busy(ev.currentTarget, async () => {
          readGoals();
          const tab = el.querySelector('input[name=emptab]').value;
          try {
            if (tab === 'profile') {
              const v = K.formValues(el.querySelector('[data-profile]'));
              if (!v.name) { K.ui().toast('Numele e obligatoriu.', 'error'); return; }
              const manages = LOCS.map(([c]) => c).filter((c) => v['mg|' + c]);
              if (v.role === 'manager' && !manages.length) { K.ui().toast('Alege cel puțin o clinică pentru manager.', 'error'); return; }
              await K.api('/api/portal-employees', { action: 'update_details', employeeId: e.id, name: v.name, location: v.location, role: v.role, annualLeaveDays: v.annualLeaveDays, contractedHoursPerDay: v.contractedHoursPerDay, netSalary: salChanged() ? v.netSalary : undefined, netSalaryFromDate: salChanged() ? v.netSalaryFromDate : undefined, payDay: e.role === 'admin' ? undefined : v.payDay, manages: v.role === 'manager' ? manages : undefined,
                netSalaryAfter: e.role === 'manager' && v.role === 'manager' ? v.netSalaryAfter : undefined, trainedOfficial: e.role === 'cosmetician' && v.role === 'cosmetician' ? !!v.trainedOfficial : undefined });
              MGRS.at = 0;
            } else if (tab === 'goals') {
              const clean = goals.filter((g) => String(g.title).trim()).map((g) => ({ title: String(g.title).trim(), metric: g.metric, target: Number(g.target) || 0, reward: Number(g.reward) || 0, currentValue: Number(g.currentValue) || 0 }));
              if (clean.some((g) => !g.target)) { K.ui().toast('Fiecare obiectiv are nevoie de o țintă.', 'error'); return; }
              await K.api('/api/portal-employees', { action: 'set_goals', employeeId: e.id, goals: clean });
            }
            d.close(); K.ui().toast('Salvat.', 'success'); K.reload();
          } catch (err) { K.ui().toast(K.errText(err), 'error'); }
        }));
      },
    });
  }

  // pre (Pipeline → Angajări → „Creează contul”, 16.11): { name, role, location, candidateId, from } of the hired candidate
  function openNewEmployee(pre) {
    pre = pre && typeof pre === 'object' && !pre.target ? pre : {};
    const gen = () => { const a = 'abcdefghjkmnpqrstuvwxyz23456789'; let s = ''; const r = crypto.getRandomValues(new Uint32Array(10)); for (let i = 0; i < 10; i++) s += a[r[i] % a.length]; return s; };
    const role0 = ROLES.slice(0, 3).some(([v]) => v === pre.role) ? pre.role : 'receptie';
    const loc0 = LOCS.some(([v]) => v === pre.location) ? pre.location : 'Timișoara';
    const d = K.drawer({
      title: 'Angajat nou', icon: 'userPlus', from: pre.from,
      subtitle: pre.candidateId ? 'Din candidații angajați' : '',
      body: '<form class="k-form" data-form>' +
        K.field('Nume complet', '<input name="name" required maxlength="100" placeholder="ex: Giovanna Marin" value="' + esc(pre.name || '') + '" autofocus>', 'full') +
        K.field('Rol', K.seg('role', ROLES.slice(0, 3), role0, 'is-big'), 'full', 'Recepția face programările și are Sarcini. Cosmeticiana vede calendarul, contactele (fișe, poze), încasările și comisionul ei. Rolul Manager vede ambele clinici: cifrele, echipa și casa.') +
        K.field('Locație', K.seg('location', LOCS, loc0, 'is-big'), 'full') +
        K.field('Username', '<input name="username" required maxlength="60" autocomplete="off">') +
        K.field('Parolă temporară', '<div class="ad-pass"><input name="password" required minlength="6" autocomplete="off" value="' + gen() + '"><button type="button" class="k-icon-btn" data-gen title="Generează alta">' + icon('refresh') + '</button></div>') +
        '</form>',
      footer: '<span class="k-grow"></span><button type="button" class="k-btn" data-cancel>Renunță</button><button type="button" class="k-btn is-accent" data-save>' + icon('check') + 'Creează contul</button>',
      onMount(el) {
        const f = el.querySelector('[data-form]');
        f.name.addEventListener('input', () => { if (!f.username.dataset.touched) f.username.value = K.norm(f.name.value).trim().split(/\s+/)[0] || ''; });
        f.username.addEventListener('input', () => { f.username.dataset.touched = '1'; });
        if (pre.name) f.username.value = K.norm(pre.name).trim().split(/\s+/)[0] || '';
        el.querySelector('[data-gen]').addEventListener('click', () => { f.password.value = gen(); });
        el.querySelector('[data-cancel]').addEventListener('click', () => d.close());
        el.querySelector('[data-save]').addEventListener('click', (ev) => K.busy(ev.currentTarget, async () => {
          const v = K.formValues(f);
          if (!v.name || !v.username || (v.password || '').length < 6) { K.ui().toast('Completează numele, username-ul și o parolă de minim 6 caractere.', 'error'); return; }
          try {
            await K.api('/api/portal-employees', Object.assign({ action: 'create' }, v, pre.candidateId ? { candidateId: pre.candidateId } : {}));
            d.close();
            if (pre.candidateId) K.emit('candidates:changed');
            // the password is shown once more, here: after this nothing shows it again
            await K.ui().confirm({ title: 'Cont creat pentru ' + v.name, message: 'Username: ' + String(v.username).trim().toLowerCase() + '\nParolă: ' + v.password + '\n\nSpune-i-le acum. Parola nu se mai vede după; și-o schimbă singură din Contul meu.', confirmText: 'Am notat' });
            K.reload();
          } catch (err) { K.ui().toast(K.errText(err), 'error'); }
        }));
      },
    });
  }
  // ---------------- Salarii: each person's pay of a month, as a bill that adds up (George 21.12: „salariul net, orele
  // suplimentare, comisionul, dintre care am plătit deja X, și cât a rămas … să dea matematica”): every part named, then
  // Câștigat, then Plătit deja cash, then De plătit. Comision opens every sale of the month (with „Am plătit cash” on each),
  // Plătit deja cash opens what was handed over; any month, with the commission system of that month
  const PM = { month: '', rows: null, busy: false };
  const payRows = () => (PM.month && PM.month !== K.thisMonth() ? PM.rows || [] : K.data.admin.payroll || []);
  const monthStep = (m, n) => { let y = +m.slice(0, 4), mo = +m.slice(5, 7) + n; while (mo < 1) { mo += 12; y--; } while (mo > 12) { mo -= 12; y++; } return y + '-' + String(mo).padStart(2, '0'); };
  const lei2 = (v) => K.lei(v, Math.round(v * 100) % 100 ? 2 : 0);
  const roWhen = (iso) => { const t = new Date(iso); if (!iso || isNaN(t)) return ''; const f = (o) => new Intl.DateTimeFormat('ro-RO', Object.assign({ timeZone: 'Europe/Bucharest' }, o)).format(t); return f({ day: 'numeric', month: 'short' }) + ' ' + f({ hour: '2-digit', minute: '2-digit' }); };
  async function payMonth(m) {
    PM.month = m;
    if (m === K.thisMonth()) { PM.rows = null; renderPayroll(); return; }
    PM.rows = null; PM.busy = true; renderPayroll();
    try { PM.rows = (await K.api('/api/portal-employees', { action: 'pay_month', month: m })).rows || []; }
    catch (e) { PM.rows = []; K.ui().toast(K.errText(e), 'error'); }
    PM.busy = false; renderPayroll();
  }
  function renderPayroll() {
    const box = epanel && epanel.querySelector('[data-pay]');
    if (!box || !K.data || !K.data.admin) return;
    if (!PM.month) PM.month = K.thisMonth();
    const cur = PM.month === K.thisMonth();
    const rows = payRows();
    loadManagers();
    const hm = (m) => { const a = Math.abs(Math.round(m || 0)); const h = Math.floor(a / 60), r = a % 60; return h ? h + 'h' + (r ? ' ' + K.pad(r) : '') : r + ' min'; };
    const sumOf = (f) => rows.reduce((a, r) => a + (Number(f(r)) || 0), 0);
    const earnedOf = (r) => (r.earned != null ? r.earned : r.total), toPayOf = (r) => (r.toPay != null ? r.toPay : r.total), cashOf = (r) => (r.cash ? r.cash.lei : 0);
    const nav = '<div class="pr-month"><button type="button" class="k-icon-btn" data-pm="-1" title="Luna dinainte">' + icon('left') + '</button>' +
      '<b>' + esc(K.monthLabel(PM.month)) + (cur ? ', până azi' : '') + '</b>' +
      '<button type="button" class="k-icon-btn" data-pm="1" title="Luna următoare"' + (cur ? ' disabled' : '') + '>' + icon('right') + '</button>' +
      (cur ? '' : '<button type="button" class="k-btn is-ghost is-sm" data-pm="0">Luna asta</button>') + '</div>';
    if (PM.busy) { box.innerHTML = nav + '<div class="k-skel" style="height:220px"></div>'; return; }
    box.innerHTML = nav +
      '<div class="k-grid c4 k-stagger" style="margin-bottom:1rem">' +
        '<div class="k-stat"><div class="k-stat-top">' + icon('users') + 'Câștigat de echipă</div><div class="k-stat-value">' + K.lei(sumOf(earnedOf)) + '</div></div>' +
        '<div class="k-stat"><div class="k-stat-top">' + icon('percent') + 'Din care comision</div><div class="k-stat-value">' + K.lei(sumOf((r) => r.commission)) + '</div></div>' +
        '<div class="k-stat"><div class="k-stat-top">' + icon('wallet') + 'Plătit deja cash</div><div class="k-stat-value">' + K.lei(sumOf(cashOf)) + '</div></div>' +
        '<div class="k-stat is-accent"><div class="k-stat-top">' + icon('wallet') + 'De plătit</div><div class="k-stat-value">' + K.lei(sumOf(toPayOf)) + '</div></div>' +
      '</div>' +
      (rows.length ? '<div class="pr-list">' + rows.map((r) => {
        const sub = { overtime: r.overtimeMinutes ? hm(r.overtimeMinutes) + (r.overtimeDueLei ? ', de plătit' : ', plătite') : '',
          commission: K.plural((r.commissionLines || []).length, 'vânzare', 'vânzări') + (r.commissionWaiting ? ' · ' + lei2(r.commissionWaiting) + ' în așteptare' : ''),
          booking: r.booking && r.booking.days ? 'media ' + K.num(r.booking.avg) + ' programări/zi' : '', plan: r.plan ? K.plural(r.plan.count, 'program', 'programe') + ' × ' + r.plan.rate + ' lei' : '',
          adjust: 'adăugate de mână', manager: 'confirmat la închiderea lunii' };
        const parts = r.parts || [{ k: 'base', label: 'Salariu net', lei: r.base }, { k: 'overtime', label: 'Ore suplimentare', lei: r.overtimeLei }, { k: 'commission', label: 'Comision', lei: r.commission }];
        const line = (sign, p) => {
          const tap = p.k === 'commission' ? ' data-pr-comm="' + esc(r.id) + '"' : '';
          return '<li class="pr-l' + (tap ? ' is-tap' : '') + '"' + (tap ? ' role="button" tabindex="0"' + tap : '') + '><span class="pr-s">' + sign + '</span><span class="pr-n">' + esc(p.label) + (sub[p.k] ? '<small>' + esc(sub[p.k]) + '</small>' : '') + '</span><b>' + lei2(p.lei) + '</b>' + (tap ? icon('right') : '') + '</li>';
        };
        const cash = cashOf(r);
        const mg0 = r.role === 'manager' && !r.managerFinal ? mgrOf(r.id) : null, mg = mg0 && mgrBonusText(mg0) !== '-' ? mg0 : null;
        return '<article class="pr-row"><button type="button" class="pr-who" data-emp="' + esc(r.id) + '">' + K.avatar(r.name, 40) + '<span><b>' + esc(r.name) + '</b><small>' + esc(K.roleLabel(r.role)) + ' · ' + esc(whereOf(r)) + (r.active === false ? ' · a plecat' : '') + '</small></span></button>' +
          '<ul class="pr-bill">' + parts.map((p, i) => line(i ? '+' : '', p)).join('') +
            '<li class="pr-l is-sum"><span class="pr-s">=</span><span class="pr-n">Câștigat</span><b>' + lei2(earnedOf(r)) + '</b></li>' +
            '<li class="pr-l is-tap" role="button" tabindex="0" data-pr-cash="' + esc(r.id) + '"><span class="pr-s">−</span><span class="pr-n">Plătit deja cash' + (r.cash && r.cash.items.length ? '<small>' + K.plural(r.cash.items.length, 'plată', 'plăți') + '</small>' : '') + '</span><b>' + lei2(cash) + '</b>' + icon('right') + '</li>' +
            '<li class="pr-l is-total"><span class="pr-s">=</span><span class="pr-n">De plătit</span><b>' + lei2(toPayOf(r)) + '</b></li>' +
            (mg ? '<li class="pr-l is-note"><span class="pr-s"></span><span class="pr-n">Bonus manager: ' + mgrBonusText(mg) + '<small>se adaugă după închiderea lunii</small></span></li>' : '') +
          '</ul>' +
          '<div class="pr-acts">' + (cur && r.overtimeDueLei ? '<button type="button" class="k-btn is-sm is-good" data-payout="' + esc(r.id) + '">' + icon('check') + 'Ore plătite cu salariul</button>' : '') +
          (r.role === 'manager' ? '<button type="button" class="k-btn is-sm is-outline" data-mgr-pay="' + esc(r.id) + '">' + icon('trophy') + 'Bonus și profit</button>' : '') + '</div></article>';
      }).join('') + '</div>' : K.empty('users', 'Nimeni de plătit în ' + K.monthLabel(PM.month), ''));
  }
  // one sale of the commission: what was sold, what came in, the rule, the lei, and whether it was handed over in cash
  function commRow(r, l) {
    const rule = l.kind === 'whole' ? (l.old ? 'comision pe toată valoarea (sistemul vechi)' : 'comision pe toată valoarea') : l.kind === 'pay' ? (l.pack ? 'bonus pachet ' + K.lei(l.pack) + '+' : l.sameDay ? 'aceeași zi, inclus mai sus' : '4% din plată')
      : l.kind === 'refund' ? 'rambursare' : 'rest anulat';
    const what = esc(l.what || 'upsell') + (l.client ? ', ' + esc(l.client) : '');
    const money = l.kind === 'pay' ? 'încasat ' + lei2(l.cash) + (l.total > l.cash ? ' (' + lei2(l.paidSoFar) + ' din ' + lei2(l.total) + ')' : '') : l.kind === 'whole' ? 'vândut ' + lei2(l.cash) : lei2(Math.abs(l.cash)) + ' înapoi';
    let st = '';
    if (l.status === 'pending') st = '<span class="k-tag is-warn">în așteptare</span>';
    else if (l.paidCash === 'recorded') st = '<span class="k-tag is-good">' + icon('check') + 'plătit cash' + (l.cashAt ? ' ' + esc(roWhen(l.cashAt)) : '') + (l.cashBy ? ', ' + esc(l.cashBy.split(' ')[0]) : '') + '</span>';
    else if (l.paidCash === 'daily') st = '<span class="k-tag">dat cash în ziua lui</span>';
    else if (l.paidCash === 'day') st = '<span class="k-tag">plătit deja</span>';
    else if (l.lei > 0 && l.status === 'approved') st = '<button type="button" class="k-btn is-sm ' + (l.pack ? 'is-accent' : 'is-outline') + '" data-cash-key="' + esc(l.key || '') + '" data-cash-emp="' + esc(r.id) + '">' + icon('wallet') + 'Am plătit cash</button>';
    return '<li class="pc-l' + (l.lei < 0 ? ' is-cut' : '') + '"><div class="pc-main"><b>' + what + '</b><small>' + esc(K.dateShort(l.date)) + ' · ' + money + ' · ' + esc(rule) + '</small></div>' +
      '<div class="pc-end"><span class="pc-lei">' + (l.lei < 0 ? '−' : '+') + lei2(Math.abs(l.lei)) + '</span>' + st + '</div></li>';
  }
  function openComm(id) {
    const r = payRows().find((x) => x.id === id);
    if (!r) return;
    const lines = (r.commissionLines || []).filter((l) => l.lei || l.kind !== 'pay');
    const unpaid = lines.filter((l) => l.status === 'approved' && l.lei > 0 && !l.paidCash).reduce((a, l) => a + l.lei, 0);
    const come = r.toCome || [];
    const d = K.drawer({
      title: 'Comision · ' + r.name.split(' ')[0], icon: 'percent', width: 620, subtitle: K.monthLabel(r.month || PM.month),
      body: '<p class="pc-rule">' + esc(r.rule || '') + '</p>' +
        '<div class="pc-sum"><div><small>Comision</small><b>' + lei2(r.commission) + '</b></div><div><small>Vânzări</small><b>' + lines.length + '</b></div><div><small>Încă nedate cash</small><b>' + lei2(unpaid) + '</b></div></div>' +
        (lines.length ? '<ul class="pc-list">' + lines.map((l) => commRow(r, l)).join('') + '</ul>' : K.empty('percent', 'Nicio vânzare cu comision luna asta', '')) +
        (come.length ? '<h4 class="pc-h">Urmează, când clientele plătesc restul</h4><ul class="pc-list">' + come.map((t) => '<li class="pc-l is-come"><div class="pc-main"><b>' + esc(t.what || 'pachet') + (t.client ? ', ' + esc(t.client) : '') + '</b><small>plătit ' + lei2(t.paid) + ' din ' + lei2(t.total) + ' · mai are ' + lei2(t.rest) + '</small></div><div class="pc-end"><span class="pc-lei">+' + lei2(t.lei) + '</span></div></li>').join('') + '</ul>' : ''),
      onMount(el) {
        el.addEventListener('click', (e) => {
          const b = e.target.closest('[data-cash-key]');
          if (!b) return;
          K.busy(b, async () => {
            try { const x = await K.api('/api/portal-employees', { action: 'cash_paid', employeeId: b.dataset.cashEmp, key: b.dataset.cashKey }); K.ui().toast('Trecut: ' + lei2(x.lei) + ' plătiți cash.', 'success'); d.close(); refreshPay(); }
            catch (err) { K.ui().toast(err.code === 'already_paid' ? 'E trecut deja ca plătit.' : K.errText(err), 'error'); }
          });
        });
      },
    });
  }
  function openCash(id) {
    const r = payRows().find((x) => x.id === id);
    if (!r) return;
    const items = (r.cash && r.cash.items) || [];
    const how = (x) => (x.how === 'recorded' ? 'trecut' + (x.by ? ' de ' + x.by.split(' ')[0] : '') + (x.at ? ' pe ' + roWhen(x.at) : '') : x.how === 'auto' ? 'luat ca dat la sfârșitul zilei (înainte de butonul „Am plătit cash”)' : 'plătit de mână');
    const d = K.drawer({
      title: 'Plătit cash · ' + r.name.split(' ')[0], icon: 'wallet', width: 560, subtitle: K.monthLabel(r.month || PM.month) + ' · ' + lei2(r.cash ? r.cash.lei : 0),
      body: items.length ? '<ul class="pc-list">' + items.map((x) => '<li class="pc-l"><div class="pc-main"><b>' + esc(x.what) + '</b><small>' + esc(K.dateShort(x.date)) + ' · ' + esc(how(x)) + '</small></div>' +
          '<div class="pc-end"><span class="pc-lei">' + lei2(x.lei) + '</span>' + (x.how === 'recorded' && x.id ? '<button type="button" class="k-btn is-ghost is-sm" data-cash-undo="' + esc(x.id) + '">Anulează</button>' : '') + '</div></li>').join('') + '</ul>'
        : K.empty('wallet', 'Nimic plătit cash luna asta', 'Din Comision, apasă „Am plătit cash” la ce ai dat pe loc.'),
      onMount(el) {
        el.addEventListener('click', async (e) => {
          const b = e.target.closest('[data-cash-undo]');
          if (!b) return;
          if (!(await K.ui().confirm({ title: 'Anulezi plata cash?', message: 'Suma revine la „De plătit”.', confirmText: 'Anulează', danger: true }))) return;
          try { await K.api('/api/portal-employees', { action: 'cash_undo', id: b.dataset.cashUndo }); K.ui().toast('Anulat.', 'success'); d.close(); refreshPay(); }
          catch (err) { K.ui().toast(K.errText(err), 'error'); }
        });
      },
    });
  }
  function refreshPay() { if (PM.month && PM.month !== K.thisMonth()) payMonth(PM.month); else K.reload(); }
  // ---------------- Ajustări: commissions and overtime added by hand, when the automatic count missed something
  // or got it wrong. Plus or minus; the person is told (bell + phone). The automatic count goes on as before.
  const MAN = { items: null };
  const empName = (id) => ((K.data.admin.employees || []).find((x) => x.id === id) || {}).name || 'Cont șters';
  const manHm = (m) => { const a = Math.abs(Math.round(m || 0)); const h = Math.floor(a / 60), r = a % 60; return (m < 0 ? '-' : '+') + (h ? h + 'h' + (r ? ' ' + K.pad(r) : '') : r + ' min'); };
  async function loadManual(force) {
    const box = epanel && epanel.querySelector('[data-man]');
    if (!box) return;
    if (!MAN.items || force) {
      if (!MAN.items) box.innerHTML = '<div class="k-skel" style="height:160px"></div>';
      try { MAN.items = (await K.api('/api/portal-employees', { action: 'manual_list' })).items || []; } catch (e) { box.innerHTML = K.empty('alert', 'Nu am putut încărca ajustările', K.errText(e)); return; }
    }
    paintManual();
  }
  function paintManual() {
    const box = epanel && epanel.querySelector('[data-man]');
    if (!box || !MAN.items) return;
    const val = (x) => (x.kind === 'commission' ? (x.value > 0 ? '+' : '-') + K.lei(Math.abs(x.value), x.value % 1 ? 2 : 0) : manHm(x.value));
    box.innerHTML = '<div class="tm-man-acts"><button type="button" class="k-btn is-accent" data-man-add="commission">' + icon('percent') + 'Adaugă comision</button>' +
        '<button type="button" class="k-btn is-outline" data-man-add="overtime">' + icon('clock') + 'Adaugă ore suplimentare</button></div>' +
      (MAN.items.length ? '<div class="k-card tm-man-list">' + MAN.items.map((x) => '<div class="tm-man-row">' + K.avatar(empName(x.employeeId), 36) +
          '<div class="tm-man-main"><b>' + esc(empName(x.employeeId)) + '</b><span>' + (x.kind === 'commission' ? 'Comision' : 'Ore suplimentare') + ' · ' + esc(K.dateShort(x.date)) + (x.note ? ' · „' + esc(x.note) + '”' : '') + '</span></div>' +
          '<span class="k-tag is-' + (x.value > 0 ? 'good' : 'warn') + '">' + esc(val(x)) + '</span>' +
          '<button type="button" class="k-icon-btn" data-man-del="' + esc(x.id) + '" data-kind="' + esc(x.kind) + '" title="Șterge">' + icon('trash') + '</button></div>').join('') + '</div>'
        : K.empty('sliders', 'Nicio ajustare', 'Comisioanele și orele adăugate de mână apar aici.'));
  }
  // one or several upsells for a team member, added by the owner and approved on the spot
  function openUpsells(e) {
    let n = 0;
    const rowHtml = () => {
      n++;
      return '<fieldset class="up-row" data-up-row><legend>Upsell <b data-up-n></b><button type="button" class="k-btn is-ghost is-sm" data-up-rm>' + icon('x') + 'Scoate</button></legend>' +
        '<div class="k-form">' +
        K.field('Ce a vândut', '<input data-f="treatment" required maxlength="200" placeholder="ex. pachet 6 ședințe LipoSonix, o zonă în plus">', 'full') +
        K.field('Categorie', K.catPicker([]), 'full') +
        K.field('Valoarea upsell-ului', '<div class="k-money"><input data-f="amount" type="number" inputmode="decimal" min="1" step="1" required placeholder="0"></div>') +
        K.field('Data', '<input data-f="date" type="date" value="' + K.today() + '" max="' + K.today() + '">') +
        K.field('Clienta (opțional)', '<input data-f="client" maxlength="150" placeholder="numele clientei">', 'full') +
        '</div></fieldset>';
    };
    const d = K.drawer({
      title: 'Upselluri pentru ' + e.name.split(' ')[0], icon: 'percent', width: 560,
      body: '<div data-up-list>' + rowHtml() + '</div><button type="button" class="k-btn is-outline" data-up-add>' + icon('plus') + 'Încă un upsell</button>',
      footer: '<span class="k-grow k-muted" data-up-est></span><button type="button" class="k-btn" data-cancel>Renunță</button><button type="button" class="k-btn is-accent" data-save>' + icon('check') + 'Adaugă</button>',
      onMount(el) {
        const list = el.querySelector('[data-up-list]'), est = el.querySelector('[data-up-est]'), save = el.querySelector('[data-save]');
        const rows = () => Array.from(list.querySelectorAll('[data-up-row]'));
        const read = () => rows().map((r) => ({
          treatment: r.querySelector('[data-f=treatment]').value.trim(), categories: String(r.querySelector('input[name=categories]').value || '').split(',').filter(Boolean),
          amount: Number(r.querySelector('[data-f=amount]').value) || 0, date: r.querySelector('[data-f=date]').value, clientName: r.querySelector('[data-f=client]').value.trim(),
        }));
        const paint = () => {
          rows().forEach((r, i) => { r.querySelector('[data-up-n]').textContent = i + 1; r.querySelector('[data-up-rm]').hidden = rows().length < 2; });
          const items = read(), sum = items.reduce((a, x) => a + K.commissionOf(x.amount), 0);
          est.innerHTML = items.length > 1 || sum > 0 ? K.plural(items.length, 'upsell', 'upselluri') + ' · comision <b>' + K.lei(sum, 2) + '</b>' : '';
          save.innerHTML = icon('check') + (items.length > 1 ? 'Adaugă ' + items.length + ' upselluri' : 'Adaugă');
        };
        paint();
        el.addEventListener('input', paint);
        el.addEventListener('change', paint);
        el.querySelector('[data-up-add]').addEventListener('click', () => { list.insertAdjacentHTML('beforeend', rowHtml()); paint(); const last = rows().pop(); last.querySelector('[data-f=treatment]').focus(); });
        list.addEventListener('click', (ev) => { const rm = ev.target.closest('[data-up-rm]'); if (rm && rows().length > 1) { rm.closest('[data-up-row]').remove(); paint(); } });
        el.querySelector('[data-cancel]').addEventListener('click', () => d.close());
        save.addEventListener('click', (ev) => K.busy(ev.currentTarget, async () => {
          const items = read();
          for (let i = 0; i < items.length; i++) {
            const x = items[i], w = 'Upsell ' + (i + 1) + ': ';
            if (!x.treatment) { K.ui().toast(w + 'scrie ce a vândut.', 'error'); return; }
            if (!x.categories.length) { K.ui().toast(w + 'alege categoria.', 'error'); return; }
            if (!(x.amount > 0)) { K.ui().toast(w + 'scrie valoarea.', 'error'); return; }
            if (!x.date) { K.ui().toast(w + 'alege data.', 'error'); return; }
          }
          try {
            const r = await K.api('/api/portal-sale', { source: 'comision_admin', employeeId: e.id, items });
            d.close();
            K.ui().toast(K.plural(items.length, 'upsell adăugat', 'upselluri adăugate') + ' pentru ' + e.name.split(' ')[0] + ': ' + K.lei(r.commission || 0, 2) + ' comision.', 'success');
            await K.reload();
            openEmployee(e.id, 'sales');
          } catch (err) { K.ui().toast(err.code === 'invalid_date' ? 'Data nu poate fi în viitor.' : K.errText(err), 'error'); }
        }));
      },
    });
  }
  function openManual(kind) {
    const people = (K.data.admin.employees || []).filter((e) => e.id !== 'admin' && e.active);
    const d = K.drawer({
      title: kind === 'commission' ? 'Comision adăugat manual' : 'Ore suplimentare adăugate manual', icon: kind === 'commission' ? 'percent' : 'clock', width: 520,
      body: '<form class="k-form" data-man-form>' +
        K.field('Persoana', '<select name="employeeId" required>' + K.options([['', 'Alege…']].concat(people.map((e) => [e.id, e.name + ' · ' + K.roleLabel(e.role)])), '') + '</select>', 'full') +
        K.field('Ce faci', K.seg('sign', [['plus', kind === 'commission' ? 'Adaug' : 'Adaug ore', 'plus'], ['minus', kind === 'commission' ? 'Scad (corectez)' : 'Scad ore', 'minus']], 'plus', 'is-big'), 'full') +
        (kind === 'commission'
          ? K.field('Suma', '<div class="k-money"><input name="lei" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0" required></div>', 'full')
          : '<div class="k-field full"><span>Cât</span><div class="tm-man-hm"><label><input name="h" type="number" min="0" max="100" step="1" inputmode="numeric" placeholder="0"><small>ore</small></label><label><input name="m" type="number" min="0" max="59" step="1" inputmode="numeric" placeholder="0"><small>minute</small></label></div></div>') +
        K.field('Data', '<input name="date" type="date" value="' + esc(K.today()) + '" required>', 'full', kind === 'commission' ? 'Intră în salariul lunii acestei date.' : 'Intră în soldul de ore suplimentare (acoperă întâi orele de recuperat, ca o zi aprobată).') +
        K.field('Motivul (îl vede și persoana)', '<input name="note" maxlength="200" placeholder="ex. upsell nebifat la încasare, 12.10">', 'full') +
        '</form>',
      footer: '<span class="k-grow"></span><button type="button" class="k-btn" data-cancel>Renunță</button><button type="button" class="k-btn is-primary" data-save>' + icon('check') + 'Adaugă</button>',
      onMount(el) {
        el.querySelector('[data-cancel]').addEventListener('click', () => d.close());
        el.querySelector('[data-save]').addEventListener('click', (ev) => K.busy(ev.currentTarget, async () => {
          const v = K.formValues(el.querySelector('[data-man-form]'));
          const sign = v.sign === 'minus' ? -1 : 1;
          const value = kind === 'commission' ? Math.round(Number(v.lei) * 100) / 100 : (Number(v.h) || 0) * 60 + (Number(v.m) || 0);
          if (!v.employeeId) { K.ui().toast('Alege persoana.', 'error'); return; }
          if (!(value > 0)) { K.ui().toast(kind === 'commission' ? 'Scrie suma.' : 'Scrie orele sau minutele.', 'error'); return; }
          try {
            MAN.items = (await K.api('/api/portal-employees', { action: 'manual_add', kind, employeeId: v.employeeId, value: sign * value, date: v.date, note: v.note })).items || [];
            d.close();
            K.ui().toast((kind === 'commission' ? 'Comision ' : 'Ore ') + (sign > 0 ? 'adăugat' : 'scăzut') + (kind === 'commission' ? '' : 'e') + ' pentru ' + empName(v.employeeId) + '.', 'success');
            paintManual();
            K.reload();
          } catch (err) { K.ui().toast(err.code === 'invalid_value' ? 'Valoarea nu e bună.' : K.errText(err), 'error'); }
        }));
      },
    });
  }
  async function delManual(id, kind) {
    const x = (MAN.items || []).find((i) => i.id === id);
    if (!x || !(await K.ui().confirm({ title: 'Ștergi ajustarea?', message: empName(x.employeeId) + ': ' + (kind === 'commission' ? 'comisionul' : 'orele') + ' adăugate de mână ies din calcul.', confirmText: 'Șterge', danger: true }))) return;
    try { MAN.items = (await K.api('/api/portal-employees', { action: 'manual_delete', kind, id })).items || []; paintManual(); K.ui().toast('Ștearsă.', 'success'); K.reload(); }
    catch (err) { K.ui().toast(K.errText(err), 'error'); }
  }
  async function payOvertime(id) {
    const r = (K.data.admin.payroll || []).find((x) => x.id === id);
    if (!r || !(await K.ui().confirm({ title: 'Ore suplimentare plătite?', message: r.name + ': ' + K.lei(r.overtimeDueLei, 2) + ', cu salariul. Orele ies din sold.', confirmText: 'Da, plătite' }))) return;
    try { await K.api('/api/portal-attendance', { action: 'payout', employeeId: id, month: r.month }); K.ui().toast('Marcat plătit.', 'success'); K.reload(); }
    catch (e) { K.ui().toast(K.errText(e), 'error'); }
  }

  K.section('angajati', { mount: mountTeam, show() { renderTeam(); showTeamTab(); }, data() { if (epanel && K.isActive('angajati')) { renderTeam(); if (TEAM.tab === 'salarii') renderPayroll(); } } });

  // =====================================================================================
  // OFERTE
  // =====================================================================================
  const O = { list: null, images: [], filter: 'active' };
  const SITE_CATS = [['epilare', 'Epilare'], ['faciale', 'Faciale'], ['remodelare', 'Remodelare']];
  const LOC = { timisoara: 'Timișoara', arad: 'Arad' };
  let opanel;
  const imgUrl = (key) => { const i = O.images.find((x) => x.key === key); return i ? '/' + i.path : ''; };
  const disc = (o) => (Number(o.priceOld) > 0 ? Math.round(100 - (Number(o.priceNew) / Number(o.priceOld)) * 100) : 0);

  function mountOffers(p) {
    opanel = p;
    opanel.classList.add('k-panel', 'of');
    opanel.innerHTML = '<div class="k-head"><div><div class="k-eyebrow">Vânzări</div><h2>Oferte</h2></div>' +
      '<div class="k-head-actions"><a class="k-btn is-outline" href="/oferte" target="_blank" rel="noopener">' + icon('eye') + 'Vezi pe site</a><button type="button" class="k-btn is-accent" data-new>' + icon('plus') + 'Ofertă nouă</button></div></div>' +
      '<div class="of-flow">' + ['Site public', 'Recepție & încasări', 'Comision', 'Creative · reclame'].map((x, i) => '<span>' + icon(['globe', 'wallet', 'percent', 'sparkles'][i] || 'tag') + x + '</span>').join(icon('arrow')) + '</div>' +
      '<div data-kpi></div><div data-body><div class="k-skel" style="height:260px"></div></div>';
    opanel.addEventListener('click', onOfferClick);
    opanel.addEventListener('change', (e) => {
      const sw = e.target.closest('.of-toggles .k-switch input');
      if (!sw) return;
      const o = O.list.find((x) => x.id === sw.closest('[data-offer]').dataset.offer);
      if (o) quickSave(o, { [sw.name]: sw.checked });
  // #angajati/salarii (Nuki, the guide, a link): that tab of Echipa
  K.on('angajati:sub', (t) => {
    // the candidates have one place, Pipeline → Angajări (16.11): an old link to „Candidați” goes there
    if (t === 'candidati') { K.go('pipeline/angajari'); return; }
    if (!['people', 'salarii', 'manual', 'condica'].includes(t)) return;
    TEAM.tab = t;
    if (!epanel) return;
    const seg = epanel.querySelector('[data-k-seg="teamtab"]');
    if (seg) { seg.querySelectorAll('button').forEach((b) => b.classList.toggle('is-on', b.dataset.v === t)); seg.querySelector('input').value = t; }
    showTeamTab();
    if (K.glow) K.glow('[data-k-seg="teamtab"] button.is-on', { max: 1 });
  });
    });
  }
  // What each offer brought through the door: the payments of the clients its leads became (upsells included), the
  // leads, the clients, and its share of the ad spend (/api/offers-kpi). Biggest first. From 16.10.2026, 22:05 on (what
  // came before was brought over from HighLevel). The period: the portal's one control (portal-range.js, 2.12), today each
  // time the page opens (the owner, 20.10); the columns of the table: Coloane.
  const KPI = { d: null, seq: 0, got: 0 };
  const KPI_R = K.range.use('oferte', { def: 'today', min: '2026-10-16', minNote: 'Cifrele portalului încep pe', onChange: () => loadKpi(true) });
  const KPI_COLS = [['revenue', 'Încasat'], ['upsell', 'Upsell'], ['leads', 'Leaduri'], ['clients', 'Clienți'], ['perLead', 'Încasat / lead'], ['spend', 'Reclame'], ['roas', 'La 1 leu'], ['cpl', 'Cost / lead'],
    ['booked', 'Programate'], ['came', 'Au venit'], ['payments', 'Plăți'], ['bookRate', '% programate'], ['cameRate', '% venite'], ['cpa', 'Cost / client']];
  const KPI_C = K.cols.use('oferte', { title: 'Coloane', items: KPI_COLS.map(([id, label]) => ({ id, label })), def: KPI_COLS.slice(0, 8).map((x) => x[0]), onChange: () => paintKpi() });
  // the period as it is asked for; the card's head with its period and Coloane (also when the numbers can't be read)
  const kpiQ = (r) => (r.p === 'custom' ? 'period=custom&since=' + r.since + '&until=' + r.until : 'period=' + r.p);
  const kpiHead = (from) => '<div class="of-kpi-h"><h3>' + icon('trend') + 'Bani aduși de fiecare ofertă' + (from ? '<small class="of-kpi-from">' + from + '</small>' : '') + '</h3>' +
    '<div class="of-kpi-per">' + KPI_R.html() + KPI_C.html() + '</div></div>';
  async function loadKpi(force) {
    const box = opanel && opanel.querySelector('[data-kpi]');
    if (!box) return;
    if (force) { KPI.d = null; KPI.got = 0; } // another period: the last one's numbers are never drawn under the new button
    // while it reads, the card keeps its head (the period and Coloane): another period can be picked at any time
    if (!KPI.d) box.innerHTML = '<section class="k-card of-kpi">' + kpiHead('') + '<div class="k-skel" style="height:180px"></div></section>';
    const q = kpiQ(KPI_R.get()), my = ++KPI.seq;
    let d;
    // a failed read keeps the numbers drawn (KPI.d is always this period's); with none, the card stays, with its period and
    // Coloane, and one line that says so (the period picked again reads them again); a read that never answers gives up
    // after a minute the same way
    try { d = await K.api('/api/offers-kpi?' + q, undefined, { timeout: 60e3 }); }
    catch (e) { if (my === KPI.seq && !KPI.d && q === kpiQ(KPI_R.get())) box.innerHTML = '<section class="k-card of-kpi">' + kpiHead('') + '<p class="k-muted of-kpi-note">' + icon('alert') + 'Nu s-au putut citi cifrele. Încearcă din nou.</p></section>'; return; }
    // drawn only under the period it was asked for (one picked meanwhile has its own answer), never over a newer one of it
    if (q !== kpiQ(KPI_R.get()) || my < KPI.got) return;
    KPI.d = d; KPI.got = my;
    paintKpi();
  }
  function paintKpi() {
    const box = opanel && opanel.querySelector('[data-kpi]');
    const d = KPI.d;
    if (!box || !d) return;
    const t = d.totals, sp = d.spend || {};
    const top = Math.max(1, ...d.rows.map((x) => x.revenue));
    const roas = sp.ready && sp.total > 0 ? Math.round(((t.ads || 0) / sp.total) * 10) / 10 : null; // what the ads brought, per leu they cost
    const cell = (label, v, cls) => '<div class="of-kpi-c' + (cls ? ' ' + cls : '') + '" data-l="' + label + '">' + v + '</div>';
    const dash = '<span class="k-muted">-</span>';
    const rg = d.range || {};
    // the table's columns (Coloane): id → [its head, its cell]
    const pc = (v) => (v != null ? String(v).replace('.', ',') + '%' : dash);
    const OFC = {
      revenue: ['Încasat', (x) => cell('Încasat', '<b>' + K.lei(x.revenue) + '</b>')],
      upsell: ['Upsell', (x) => cell('Upsell', x.upsell ? K.lei(x.upsell) + ' <small>' + K.plural(x.upsells, 'dată', 'ori') + '</small>' : dash)],
      leads: ['Leaduri', (x) => cell('Leaduri', x.key === 'org:direct' ? dash : K.num(x.leads))],
      clients: ['Clienți', (x) => cell('Clienți', K.num(x.clients))],
      perLead: ['Încasat / lead', (x) => cell('Încasat / lead', x.perLead != null ? K.lei(x.perLead) : dash)],
      spend: ['Reclame', (x) => cell('Reclame', sp.ready && x.spend ? K.lei(x.spend) : dash)],
      roas: ['La 1 leu', (x) => cell('La 1 leu', x.roas != null ? K.num(x.roas) + ' lei' : dash, x.roas != null && x.roas >= 1 ? 'is-good' : '')],
      cpl: ['Cost / lead', (x) => cell('Cost / lead', x.cpl != null ? K.lei(x.cpl) : dash)],
      booked: ['Programate', (x) => cell('Programate', x.key === 'org:direct' ? dash : K.num(x.booked))],
      came: ['Au venit', (x) => cell('Au venit', x.key === 'org:direct' ? dash : K.num(x.came))],
      payments: ['Plăți', (x) => cell('Plăți', K.num(x.payments))],
      bookRate: ['% programate', (x) => cell('% programate', pc(x.bookRate))],
      cameRate: ['% venite', (x) => cell('% venite', pc(x.cameRate))],
      cpa: ['Cost / client', (x) => cell('Cost / client', x.cpa != null ? K.lei(x.cpa) : dash)],
    };
    const shown = KPI_C.get().filter((id) => OFC[id]);
    box.innerHTML = '<section class="k-card of-kpi">' + kpiHead(esc(rg.since === rg.until ? K.dateLong(rg.since) : K.dateShort(rg.since) + ' → ' + K.dateShort(rg.until)) + ' · de la 16 oct') +
      '<div class="of-kpi-sum">' +
        '<div><span>Încasat</span><b>' + K.lei(t.revenue) + '</b><small>din care upsell ' + K.lei(t.upsell) + '</small></div>' +
        '<div><span>Din reclame</span><b>' + K.lei(t.ads || 0) + '</b><small>' + (t.revenue ? Math.round(((t.ads || 0) / t.revenue) * 100) + '% din încasat' : 'Facebook') + '</small></div>' +
        '<div><span>Organic</span><b>' + K.lei(t.organic || 0) + '</b><small>site, recomandări, veniți direct</small></div>' +
        (sp.ready ? '<div><span>Reclame</span><b>' + K.lei(sp.total) + '</b><small>cheltuit în perioadă</small></div>' +
          '<div class="' + (roas && roas >= 1 ? 'is-good' : '') + '"><span>La 1 leu în reclame</span><b>' + (roas != null ? K.num(roas) + ' lei' : '-') + '</b><small>încasați</small></div>' : '') +
      '</div>' +
      (d.rows.length ? [['ads', 'Din reclame (Facebook)', 'Ofertă'], ['organic', 'Organic', 'Sursă']].map(([g, gl, first]) => {
        const rows = d.rows.filter((x) => (x.group || 'ads') === g);
        if (!rows.length) return '';
        return '<h4 class="of-kpi-g">' + icon(g === 'ads' ? 'zap' : 'globe') + gl + '<span>' + K.lei(rows.reduce((a, x) => a + x.revenue, 0)) + '</span></h4>' +
        '<div class="of-kpi-t" style="--of-n:' + shown.length + '"><div class="of-kpi-r is-head"><div>' + first + '</div>' + shown.map((id) => '<div>' + esc(OFC[id][0]) + '</div>').join('') + '</div>' +
        rows.map((x, i) => '<div class="of-kpi-r' + (i === 0 && x.revenue > 0 ? ' is-top' : '') + (x.key === '_ads' || x.key === 'org:direct' ? ' is-other' : '') + '">' +
          '<div class="of-kpi-name"><b>' + esc(x.title) + '</b><i style="--w:' + Math.round((x.revenue / top) * 100) + '%"></i></div>' +
          shown.map((id) => OFC[id][1](x)).join('') + '</div>').join('') + '</div>';
      }).join('')
        : K.empty('trend', 'Nimic în perioada asta', '')) +
      (!sp.ready ? '<p class="k-muted of-kpi-note">' + icon(sp.error ? 'alert' : 'info') + (sp.error ? 'Meta: ' + esc(sp.error) : 'Cheltuiala pe reclame apare după ce lipești tokenul pentru reclame (Integrări → Facebook).') + '</p>'
        : sp.unassigned > 0 ? '<p class="k-muted of-kpi-note">' + icon('info') + K.lei(sp.unassigned) + ' din reclame nu s-au putut lega de o ofertă (reclame fără leaduri).</p>' : '') +
      '</section>';
  }
  // live: a new payment, lead or booking anywhere redraws the numbers (at most every 15 s, only while Oferte is open)
  let kpiAt = 0;
  K.on('remote', () => { if (!opanel || !K.isActive('oferte') || Date.now() - kpiAt < 15e3) return; kpiAt = Date.now(); loadKpi(); });
  async function loadOffers() {
    loadKpi();
    try { const j = await K.api('/api/portal-offers', { action: 'list' }); O.list = j.offers || []; O.images = j.images || []; O.payT = j.payTreatment || null; renderOffers(); }
    catch (e) { opanel.querySelector('[data-body]').innerHTML = K.empty('alert', 'Nu am putut încărca ofertele', '', '<button type="button" class="k-btn is-primary" data-reload>Reîncearcă</button>'); }
  }
  function renderOffers() {
    const all = O.list.slice().sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0));
    const count = { all: all.length, active: all.filter((o) => o.active).length, ads: all.filter((o) => o.ads && o.active).length, off: all.filter((o) => !o.active).length };
    const list = all.filter((o) => O.filter === 'all' || (O.filter === 'active' && o.active) || (O.filter === 'ads' && o.ads && o.active) || (O.filter === 'off' && !o.active));
    opanel.querySelector('[data-body]').innerHTML =
      '<div class="k-toolbar"><div class="k-chips">' + [['active', 'Active pe site'], ['ads', 'În reclame'], ['off', 'Inactive'], ['all', 'Toate']].map(([k, l]) =>
        '<button type="button" class="k-chip' + (O.filter === k ? ' is-on' : '') + '" data-filter="' + k + '">' + l + '<span>' + count[k] + '</span></button>').join('') + '</div>' +
        '<span class="k-muted of-drag-hint">' + icon('grip') + 'Trage cardurile ca să schimbi ordinea de pe site</span>' +
        '<button type="button" class="k-btn is-outline is-sm" data-pay-treat>' + icon('card') + 'Plata online · tratamente: ' + esc(O.payT ? O.payT.line.replace(/ la plata online$/, '') : '-10%') + '</button></div>' +
      (list.length ? '<div class="of-grid" data-grid>' + list.map(offerCard).join('') + '</div>' : '<section class="k-card">' + K.empty('tag', 'Nicio ofertă aici', '', '<button type="button" class="k-btn is-primary" data-new>' + icon('plus') + 'Ofertă nouă</button>') + '</section>');
    wireDrag();
  }
  function offerCard(o) {
    const lines = String(o.description || '').split('\n').filter(Boolean);
    return '<article class="of-card' + (o.active ? '' : ' is-off') + '" data-offer="' + esc(o.id) + '" draggable="true">' +
      '<div class="of-img" style="background-image:url(\'' + esc(imgUrl(o.imageKey)) + '\')">' + (disc(o) ? '<span class="of-disc">-' + disc(o) + '%</span>' : '') + (o.featured ? '<span class="of-feat">' + icon('star') + 'Pachet</span>' : '') + '</div>' +
      '<div class="of-body"><div class="of-cat">' + esc((SITE_CATS.find((c) => c[0] === o.category) || [, o.category])[1]) + '</div><b>' + esc(o.title) + '</b>' +
      '<div class="of-price"><b>' + K.lei(o.priceNew) + '</b>' + (o.priceOld > o.priceNew ? '<s>' + K.lei(o.priceOld) + '</s>' : '') + '</div>' +
      (lines[0] ? '<p>' + esc(lines[0]) + '</p>' : '') +
      '<div class="of-tags">' + (o.locations || []).map((l) => '<span class="k-tag">' + icon('pin') + LOC[l] + '</span>').join('') + (o.guarantee ? '<span class="k-tag is-good">' + icon('shield') + 'Garanție</span>' : '') + '</div></div>' +
      '<footer class="of-toggles">' + K.toggle('active', o.active, 'Activă') + K.toggle('ads', o.ads, 'Reclame') +
      '<button type="button" class="k-icon-btn" data-edit="' + esc(o.id) + '" aria-label="Editează">' + icon('pen') + '</button></footer></article>';
  }
  async function quickSave(o, patch) {
    const before = Object.assign({}, o);
    Object.assign(o, patch);
    try {
      const j = await K.api('/api/portal-offers', Object.assign({ action: 'update' }, siteFields(o), { id: o.id, marketing: marketingFields(o) }));
      O.list = j.offers; renderOffers(); K.reload();
    } catch (e) { Object.assign(o, before); renderOffers(); K.ui().toast(K.errText(e), 'error'); }
  }
  const siteFields = (o) => ({ title: o.title, description: o.description || '', priceNew: Number(o.priceNew), priceOld: Number(o.priceOld), category: o.category, featured: !!o.featured, imageKey: o.imageKey, active: !!o.active, order: o.order });
  // the offer's lead form per city (one form per offer and city): the active forms of the Page to pick from
  let fbForms = null;
  const FORM_CITY = { timisoara: 'Timișoara', arad: 'Arad' };
  function offerFormsHtml(o) {
    if (!o.id) return '';
    const cities = (o.locations && o.locations.length ? o.locations : ['timisoara', 'arad']).map((l) => FORM_CITY[l]).filter(Boolean);
    if (!fbForms) return '<span class="k-muted">Se încarcă formularele…</span>';
    const act = fbForms.filter((f) => !f.status || f.status === 'ACTIVE');
    return cities.map((c) => {
      const cur = (o.forms || {})[c] || '';
      const list = act.filter((f) => f.id === cur || f.current || (f.location || (f.detected || {}).location) === c).sort((a, b) => Number(b.id === cur) - Number(a.id === cur) || Number(!!b.current) - Number(!!a.current));
      return K.field('Formular Facebook · ' + c, '<select data-oform="' + esc(c) + '">' + K.options([['', 'Niciunul']].concat(list.map((f) => [f.id, f.name + (f.current && f.id !== cur ? ' (al altei oferte)' : '')])), cur) + '</select>');
    }).join('');
  }
  async function loadFbForms(el, o) {
    try { if (!fbForms) fbForms = (await K.api('/api/portal-integrations')).fbForms || []; } catch (e) { fbForms = []; }
    const box = el.querySelector('[data-offer-forms]');
    if (box) box.innerHTML = offerFormsHtml(o);
  }
  // the short names the notifications use when an offer has none of its own (api/_lib/offers.js SHORT)
  const SHORT_DEF = { 'liposonix-2zone': 'Lipo', 'facial-restart': 'Facial', 'cavitatie-ems': 'Cav Ems', 'cavitatie-1plus1': 'Cav Cav', 'epilare-full-body': 'Laser Full Body' };
  const marketingFields = (o) => ({ payBonus: o.payBonus || '', payPct: Number(o.payPct) || 0, payGift: o.payGift || '', ads: !!o.ads, locations: o.locations, short: o.short || '', forms: o.forms || {}, adName: o.adName, mechanic: o.mechanic, includes: o.includes, device: o.device, dreamOutcome: o.dreamOutcome, mechanism: o.mechanism, objections: o.objections, zones: o.zones, guarantee: o.guarantee, notes: o.notes });

  function onOfferClick(e) {
    const t = e.target;
    if (t.closest('[data-new]')) return openOffer(null);
    if (t.closest('[data-reload]')) return loadOffers();
    if (t.closest('[data-pay-treat]')) return openPayTreatment();
    const f = t.closest('[data-filter]');
    if (f) { O.filter = f.dataset.filter; return renderOffers(); }
    if (t.closest('.of-toggles .k-switch')) return; // handled on change
    const card = t.closest('[data-offer]');
    if (card) openOffer(card.dataset.offer);
  }
  function wireDrag() {
    const grid = opanel.querySelector('[data-grid]');
    if (!grid) return;
    let dragEl = null;
    grid.addEventListener('dragstart', (e) => { dragEl = e.target.closest('.of-card'); if (dragEl) { dragEl.classList.add('is-drag'); e.dataTransfer.effectAllowed = 'move'; } });
    grid.addEventListener('dragover', (e) => {
      if (!dragEl) return;
      e.preventDefault();
      const over = e.target.closest('.of-card');
      if (!over || over === dragEl) return;
      const r = over.getBoundingClientRect();
      const after = (e.clientX - r.left) > r.width / 2;
      grid.insertBefore(dragEl, after ? over.nextSibling : over);
    });
    grid.addEventListener('dragend', async () => {
      if (!dragEl) return;
      dragEl.classList.remove('is-drag');
      dragEl = null;
      const visibleIds = Array.from(grid.querySelectorAll('.of-card')).map((c) => c.dataset.offer);
      // Keep offers outside the current filter in their relative place after the visible ones.
      const rest = O.list.slice().sort((a, b) => (Number(a.order) || 0) - (Number(b.order) || 0)).map((o) => o.id).filter((id) => !visibleIds.includes(id));
      try { const j = await K.api('/api/portal-offers', { action: 'reorder', ids: visibleIds.concat(rest) }); O.list = j.offers; renderOffers(); K.ui().toast('Ordinea de pe site a fost salvată.', 'success'); K.reload(); }
      catch (err) { K.ui().toast(K.errText(err), 'error'); loadOffers(); }
    });
  }

  // The bonus when paid online by card (the owner, 23.11: „la unele 10%, la altele tratamente gratis”): a percent off, or a
  // treatment as a gift at the full price. One line, as the client sees it on the pay step.
  function payBonusForm(o, attr) {
    const type = o.payBonus === 'gift' || o.type === 'gift' ? 'gift' : 'pct';
    const pct = Number(o.payPct || o.pct) || 10, gift = o.payGift || o.gift || '';
    return '<form class="k-form" ' + attr + '>' +
      K.field('Ce primește când plătește online', K.seg('payBonus', [['pct', 'Reducere %'], ['gift', 'Tratament cadou']], type), 'full') +
      K.field('Reducere (%)', '<input name="payPct" type="number" min="1" max="50" value="' + esc(pct) + '">', '', 'La reducere: plătește prețul minus atât.') +
      K.field('Tratamentul cadou', '<input name="payGift" maxlength="80" value="' + esc(gift) + '" placeholder="ex: BioLifting">', '', 'La cadou: plătește prețul întreg și primește tratamentul.') +
      '<p class="full k-muted" data-payb-line style="margin:0"></p></form>';
  }
  function wirePayBonus(f) {
    const line = () => {
      const v = K.formValues(f), g = v.payBonus === 'gift';
      f.querySelector('[name=payPct]').closest('.k-field').style.display = g ? 'none' : '';
      f.querySelector('[name=payGift]').closest('.k-field').style.display = g ? '' : 'none';
      f.querySelector('[data-payb-line]').textContent = 'Pe site: ' + (g ? '+ ' + (v.payGift || '…') + ' cadou la plata online' : '-' + (Number(v.payPct) || 10) + '% la plata online');
    };
    f.addEventListener('input', line); f.addEventListener('click', () => setTimeout(line, 0)); line();
  }
  function openPayTreatment() {
    const t = O.payT || { type: 'pct', pct: 10, gift: '' };
    const d = K.drawer({
      title: 'Plata online · tratamente', icon: 'card', width: 520,
      body: '<p class="k-muted" style="margin:0 0 12px">Pentru tratamentele din lista de prețuri. Ofertele au fiecare bonusul lor, din ofertă.</p>' + payBonusForm(t, 'data-payt'),
      footer: '<span class="k-grow"></span><button type="button" class="k-btn" data-cancel>Renunță</button><button type="button" class="k-btn is-accent" data-save>' + icon('check') + 'Salvează</button>',
      onMount(el) {
        const f = el.querySelector('[data-payt]');
        wirePayBonus(f);
        el.querySelector('[data-cancel]').addEventListener('click', () => d.close());
        el.querySelector('[data-save]').addEventListener('click', (ev) => K.busy(ev.currentTarget, async () => {
          const v = K.formValues(f);
          if (v.payBonus === 'gift' && !String(v.payGift || '').trim()) { K.ui().toast('Scrie tratamentul cadou.', 'error'); return; }
          try {
            const j = await K.api('/api/portal-offers', { action: 'pay_settings', treatment: { type: v.payBonus, pct: Number(v.payPct) || 10, gift: v.payGift || '' } });
            O.payT = j.treatment; d.close(); renderOffers(); K.ui().toast('Salvat: ' + j.treatment.line + '.', 'success');
          } catch (err) { K.ui().toast(K.errText(err), 'error'); }
        }));
      },
    });
  }

  function openOffer(id) {
    const src = id ? O.list.find((x) => x.id === id) : null;
    const o = src ? JSON.parse(JSON.stringify(src)) : { title: '', description: '', priceNew: '', priceOld: '', category: 'remodelare', featured: false, imageKey: (O.images[0] || {}).key, active: true,
      ads: false, locations: ['timisoara', 'arad'], short: '', adName: '', mechanic: '', includes: '', device: '', dreamOutcome: '', mechanism: '', objections: [], zones: [], guarantee: '', notes: '' };
    const lines = (a) => (a || []).join('\n');
    const d = K.drawer({
      title: src ? o.title : 'Ofertă nouă', icon: 'tag', width: 720, 
      body:
        '<div class="of-preview" data-preview></div>' +
        '<section class="k-section"><h4>' + icon('globe') + 'Pe site</h4><form class="k-form" data-site>' +
          K.field('Titlu', '<input name="title" maxlength="150" value="' + esc(o.title) + '" placeholder="ex: LipoSonix · 2 zone">', 'full') +
          K.field('Preț nou (lei)', '<input name="priceNew" type="number" min="0" value="' + esc(o.priceNew) + '">') +
          K.field('Preț vechi (lei)', '<input name="priceOld" type="number" min="0" value="' + esc(o.priceOld) + '">') +
          K.field('Descriere', '<textarea name="description" rows="4" maxlength="2000" placeholder="Prima linie = subtitlu. Liniile următoare = puncte (la pachete).">' + esc(o.description) + '</textarea>', 'full') +
          K.field('Categorie pe site', K.seg('category', SITE_CATS, o.category, 'is-big'), 'full') +
          K.field('Unde se face', '<div class="of-locs">' + Object.keys(LOC).map((l) => '<label class="k-switch"><input type="checkbox" name="loc_' + l + '"' + ((o.locations || []).includes(l) ? ' checked' : '') + '><i></i><span>' + LOC[l] + '</span></label>').join('') + '</div>', 'full') +
          '<div class="full of-flags">' + K.toggle('active', o.active, 'Activă (pe site și în portal)') + K.toggle('featured', o.featured, 'Card mare de pachet pe site') + '</div>' +
          K.field('Imagine', '<div class="of-imgs">' + O.images.map((img) => '<button type="button" data-img="' + esc(img.key) + '" class="' + (img.key === o.imageKey ? 'is-on' : '') + '" title="' + esc(img.label) + '" style="background-image:url(\'/' + esc(img.path) + '\')"></button>').join('') + '<input type="hidden" name="imageKey" value="' + esc(o.imageKey || '') + '"></div>', 'full') +
        '</form></section>' +
        '<section class="k-section"><h4>' + icon('card') + 'Plata online cu cardul</h4>' + payBonusForm(o, 'data-payb') + '</section>' +
        '<section class="k-section of-ads"><h4>' + icon('sparkles') + 'Reclame · Creative</h4>' +
          '<div class="of-flags">' + K.toggle('ads', o.ads, 'Promovată în reclame (Creative face creative doar pentru ofertele bifate)') + '</div>' +
          '<form class="k-form" data-mk>' +
          '<div class="full of-forms" data-offer-forms>' + offerFormsHtml(o) + '</div>' +
          K.field('Nume scurt în notificări', '<input name="short" maxlength="40" value="' + esc(o.short || '') + '" placeholder="' + esc(SHORT_DEF[o.key] || 'ex: Lipo') + '">', 'full', 'Pe telefon apare cu prețul: ' + esc((o.short || SHORT_DEF[o.key] || 'Lipo') + ' ' + (Number(o.priceNew) || 640)) + '.') +
          K.field('Nume în reclamă', '<input name="adName" maxlength="120" value="' + esc(o.adName) + '" placeholder="ex: LipoSonix · 2 zone la preț de una">', 'full') +
          K.field('Mecanica ofertei', '<input name="mechanic" value="' + esc(o.mechanic) + '" placeholder="ex: 1+1: 2 zone la prețul uneia">', 'full') +
          K.field('Rezultatul dorit de clientă', '<input name="dreamOutcome" value="' + esc(o.dreamOutcome) + '" placeholder="ex: talie mai definită, haine care vin mai bine">', 'full') +
          K.field('Cum funcționează (simplu)', '<input name="mechanism" value="' + esc(o.mechanism) + '">', 'full') +
          K.field('Obiecții eliminate (una pe linie)', '<textarea name="objections" rows="3">' + esc(lines(o.objections)) + '</textarea>') +
          K.field('Zone (una pe linie)', '<textarea name="zones" rows="3">' + esc(lines(o.zones)) + '</textarea>') +
          K.field('Ce include', '<input name="includes" value="' + esc(o.includes) + '">') +
          K.field('Aparat', '<input name="device" value="' + esc(o.device) + '">') +
          K.field('Garanție', '<input name="guarantee" value="' + esc(o.guarantee) + '" placeholder="Doar dacă există (azi: doar la epilare)">', 'full', 'Creative pune garanția doar la ofertele care o au aici.') +
          K.field('Note pentru Creative', '<textarea name="notes" rows="2">' + esc(o.notes) + '</textarea>', 'full') +
          '</form></section>',
      footer: (src ? '<button type="button" class="k-btn is-danger is-sm" data-del>' + icon('trash') + 'Șterge</button>' : '') + '<span class="k-grow"></span><button type="button" class="k-btn" data-cancel>Renunță</button><button type="button" class="k-btn is-accent" data-save>' + icon('check') + (src ? 'Salvează' : 'Publică oferta') + '</button>',
      onMount(el) {
        const site = el.querySelector('[data-site]'), mk = el.querySelector('[data-mk]');
        wirePayBonus(el.querySelector('[data-payb]'));
        loadFbForms(el, o);
        el.addEventListener('change', async (ev) => {
          const sel = ev.target.closest('[data-oform]');
          if (!sel || !o.id) return;
          ev.stopPropagation();
          try {
            const j = await K.api('/api/portal-offers', { action: 'set_form', id: o.id, city: sel.dataset.oform, formId: sel.value });
            o.forms = j.offer.forms || {};
            const x = O.list.find((y) => y.id === o.id); if (x) x.forms = o.forms;
            fbForms = null;
            K.ui().toast(sel.value ? 'Formularul ofertei pentru ' + sel.dataset.oform + ' e salvat.' : 'Oferta n-are formular pentru ' + sel.dataset.oform + '.', 'success');
          } catch (err) { K.ui().toast(K.errText(err), 'error'); }
        }, true);
        const collect = () => {
          const s = K.formValues(site), m = K.formValues(mk), pb = K.formValues(el.querySelector('[data-payb]'));
          const ads = el.querySelector('.of-ads input[name=ads]').checked;
          const split = (v) => String(v || '').split('\n').map((x) => x.trim()).filter(Boolean);
          return Object.assign(o, s, m, { payBonus: pb.payBonus === 'gift' ? 'gift' : 'pct', payPct: Number(pb.payPct) || 10, payGift: pb.payGift || '' }, {
            priceNew: Number(s.priceNew) || 0, priceOld: Number(s.priceOld) || 0, ads,
            locations: Object.keys(LOC).filter((l) => s['loc_' + l]), objections: split(m.objections), zones: split(m.zones),
          });
        };
        const preview = () => { const x = collect(); el.querySelector('[data-preview]').innerHTML = '<div class="of-grid is-single">' + offerCard(Object.assign({ id: 'preview' }, x)).replace('draggable="true"', '') + '</div><span class="k-muted">Previzualizare, așa arată cardul în listă.</span>'; };
        preview();
        el.addEventListener('input', preview);
        el.addEventListener('change', preview);
        el.querySelector('.of-imgs').addEventListener('click', (ev) => {
          const b = ev.target.closest('[data-img]'); if (!b) return;
          el.querySelectorAll('[data-img]').forEach((x) => x.classList.toggle('is-on', x === b));
          site.querySelector('input[name=imageKey]').value = b.dataset.img; preview();
        });
        el.querySelector('[data-cancel]').addEventListener('click', () => d.close());
        const del = el.querySelector('[data-del]');
        if (del) del.addEventListener('click', async () => {
          if (!(await K.ui().confirm({ title: 'Ștergi oferta?', message: '„' + src.title + '” dispare de pe site, din portal și din Creative. Dacă e doar temporară, dezactiveaz-o.', confirmText: 'Șterge', danger: true }))) return;
          try { const j = await K.api('/api/portal-offers', { action: 'delete', id: src.id }); O.list = j.offers; d.close(); renderOffers(); K.reload(); K.ui().toast('Ofertă ștearsă.', 'success'); }
          catch (err) { K.ui().toast(K.errText(err), 'error'); }
        });
        el.querySelector('[data-save]').addEventListener('click', (ev) => K.busy(ev.currentTarget, async () => {
          const x = collect();
          if (!x.title) { K.ui().toast('Completează titlul.', 'error'); return; }
          if (!(x.priceNew > 0)) { K.ui().toast('Completează prețul nou.', 'error'); return; }
          if (x.priceOld && x.priceOld < x.priceNew) { K.ui().toast('Prețul vechi e mai mic decât cel nou.', 'error'); return; }
          if (!x.locations.length) { K.ui().toast('Alege cel puțin o locație.', 'error'); return; }
          if (x.payBonus === 'gift' && !String(x.payGift || '').trim()) { K.ui().toast('Scrie tratamentul cadou la plata online.', 'error'); return; }
          try {
            const body = Object.assign(siteFields(x), { priceOld: x.priceOld || x.priceNew }, src ? { action: 'update', id: src.id, marketing: marketingFields(x) } : Object.assign({ action: 'create' }, marketingFields(x)));
            const j = await K.api('/api/portal-offers', body);
            O.list = j.offers; d.close(); renderOffers(); K.reload();
            K.ui().toast(src ? 'Ofertă salvată, e live pe site.' : 'Ofertă publicată pe site.', 'success');
          } catch (err) { K.ui().toast(K.errText(err), 'error'); }
        }));
      },
    });
  }
  K.section('oferte', { mount: mountOffers, show() { if (O.list) renderOffers(); loadOffers(); } });
  K.on('remote', () => { if (opanel && K.isActive('oferte')) loadOffers(); });

  // =====================================================================================
  // INTEGRĂRI
  // =====================================================================================
  // WhatsApp: a row per clinic (Timișoara, Arad), each connected on its own (portal-wa.js), and the owner's own number for
  // the device sale („Numărul pentru aparate”, George 6.12: never a clinic message; its one template, with the video)
  async function paintWa(box, force) {
    let d;
    try { d = await window.C360Wa.load(force); } catch (e) { box.innerHTML = '<span class="k-muted">Nu am putut verifica.</span>'; return; }
    const ok = Object.keys(d.numbers).filter((c) => d.numbers[c].connected).length;
    const row = (c, n, label, extra) => '<div class="st-fb-status wa-num ' + (n.connected ? 'is-ok' : 'is-wait') + '">' + icon(n.connected ? 'checkCircle' : 'pin') +
        '<div><b>' + esc(label) + '</b><span>' + (n.connected ? esc(n.display || n.phoneId) + (n.name ? ' · ' + esc(n.name) : '') + (n.coex ? ' · și în aplicația de pe telefon' : '') : 'Neconectat') + '</span>' + (extra || '') + '</div>' +
        (n.connected ? '<button type="button" class="k-btn is-ghost is-sm" data-wa-profile="' + esc(c) + '">Profil</button><button type="button" class="k-btn is-ghost is-sm" data-wa-connect="' + esc(c) + '">Schimbă</button><button type="button" class="k-icon-btn" data-wa-off="' + esc(c) + '" title="Deconectează ' + esc(label) + '">' + icon('x') + '</button>'
          : '<button type="button" class="k-btn is-primary is-sm" data-wa-connect="' + esc(c) + '" title="Conectează ' + esc(c === 'Aparate' ? label.toLowerCase() : 'numărul ' + label) + '">' + icon('plus') + 'Conectează</button>') + '</div>';
    const ap = d.aparate;
    const apExtra = ap && !ap.connected ? '<span>Doar pentru vânzarea laserului în UE, în engleză</span>' : '';
    box.innerHTML = '<div class="wa-nums">' + Object.keys(d.numbers).map((c) => row(c, d.numbers[c], c)).join('') +
      (ap ? row('Aparate', ap, 'Numărul pentru aparate', apExtra) : '') + '</div>' +
      '<div class="st-int-row">' +
        (ok ? '<button type="button" class="k-btn is-outline is-sm" data-goto="mesaje">Mesaje' + icon('arrow') + '</button>' : '<span class="k-muted">Până la conectare, mesajele automatizărilor nu pleacă.</span>') +
        '<button type="button" class="k-btn is-ghost is-sm" data-wa-check>' + icon('shield') + 'Verifică</button></div>';
    box.querySelectorAll('[data-wa-connect]').forEach((b) => b.addEventListener('click', () => window.C360Wa.connect(b.dataset.waConnect, { onDone: () => paintWa(box) })));
    box.querySelectorAll('[data-wa-profile]').forEach((b) => b.addEventListener('click', () => window.C360Wa.profile(b.dataset.waProfile)));
    box.querySelectorAll('[data-wa-off]').forEach((b) => b.addEventListener('click', async () => {
      const c = b.dataset.waOff;
      if (!(await K.ui().confirm(c === 'Aparate' ? { title: 'Deconectezi numărul pentru aparate?', message: 'Leadurile pentru aparat nu mai primesc mesajul cu video până îl conectezi la loc.', confirmText: 'Deconectează', danger: true }
        : { title: 'Deconectezi numărul ' + c + '?', message: 'Mesajele automatizărilor nu mai pleacă de pe el până îl conectezi la loc.', confirmText: 'Deconectează', danger: true }))) return;
      try { await window.C360Wa.post({ action: 'disconnect', city: c }); paintWa(box); K.ui().toast('Deconectat.', 'success'); } catch (err) { K.ui().toast(K.errText(err), 'error'); }
    }));
    box.querySelectorAll('[data-goto]').forEach((x) => x.addEventListener('click', () => K.go(x.dataset.goto)));
    const chk = box.querySelector('[data-wa-check]');
    if (chk) chk.addEventListener('click', () => window.C360Wa.check());
  }

  let ipanel;
  const I = { tab: 'int' };
  function mountIntegrations(p) {
    ipanel = p;
    ipanel.classList.add('k-panel', 'st');
    ipanel.innerHTML = '<div class="k-head"><div><div class="k-eyebrow">Setări</div><h2>Integrări</h2></div></div>' +
      '<div class="st-tabs">' + K.seg('intab', [['int', 'Integrări', 'layers'], ['forms', 'Formulare Facebook', 'file'], ['wa', 'Șabloane WhatsApp', 'chat']], I.tab) + '</div>' +
      '<div data-pane="int"><div data-int-body></div></div><div data-pane="forms" hidden></div><div data-pane="wa" hidden></div>';
    ipanel.addEventListener('change', (e) => { if (e.target.name === 'intab') setTab(e.target.value); });
  }
  // three tabs: the connections, the Facebook lead forms (portal-forms.js), the WhatsApp templates (portal-wa.js)
  function setTab(t) {
    I.tab = ['forms', 'wa'].includes(t) ? t : 'int';
    if (!ipanel) return;
    ipanel.querySelectorAll('[data-k-seg="intab"] > button').forEach((b) => b.classList.toggle('is-on', b.dataset.v === I.tab));
    ipanel.querySelector('[data-k-seg="intab"] input').value = I.tab;
    ipanel.querySelectorAll('[data-pane]').forEach((p) => { p.hidden = p.dataset.pane !== I.tab; });
    if (I.tab === 'forms' && window.C360Forms) {
      const pane = ipanel.querySelector('[data-pane="forms"]');
      if (!window.C360Forms.isMounted()) window.C360Forms.mount(pane);
      window.C360Forms.load();
    } else if (I.tab === 'wa' && window.C360Wa) window.C360Wa.list(ipanel.querySelector('[data-pane="wa"]'));
    else renderIntegrations();
  }
  K.on('integrari:forms', () => setTab('forms'));
  K.on('integrari:int', () => setTab('int'));
  K.on('integrari:wa', () => setTab('wa'));
  K.on('remote', () => {
    if (!ipanel || !K.isActive('integrari')) return;
    if (I.tab === 'forms' && window.C360Forms) window.C360Forms.load();
    else if (I.tab === 'wa' && window.C360Wa) window.C360Wa.list(ipanel.querySelector('[data-pane="wa"]'), true);
    else {
      const open = document.querySelector('.k-drawer-root.is-open .k-drawer');
      if (!open) { refreshTiles(); return; }
      const fb = open.querySelector('[data-fb]'); if (fb && !fb.contains(document.activeElement)) loadFb(fb);
      const mp = open.querySelector('[data-mypos]'); if (mp && !mp.contains(document.activeElement)) loadMypos(mp);
      const gh = open.querySelector('[data-ghl]'); if (gh && !ghlRun && !gh.contains(document.activeElement)) loadGhl(gh);
      const cp = open.querySelector('[data-capi]'); if (cp && !cp.contains(document.activeElement)) loadCapi(cp);
      ['yt', 'tt', 'ga'].forEach((k) => { const x = open.querySelector('[data-' + k + ']'); if (x && !x.contains(document.activeElement)) loadNet(x, k); });
      ['eleven', 'kling'].forEach((k) => { const x = open.querySelector('[data-' + k + ']'); if (x && !x.contains(document.activeElement)) loadAi(x, k); });
    }
  });
  // The page: one tile per connection, with its state and one useful line. A tap opens everything about it
  // (keys, mapping, tests, logs) in a drawer; the page itself stays a glance.
  const TILES = [
    { key: 'fb', title: 'Facebook Lead Ads', ic: 'facebook', style: 'background:rgba(24,119,242,.12);color:#1877f2' },
    { key: 'capi', title: 'Meta Conversions API', ic: 'target', style: 'background:rgba(24,119,242,.12);color:#1877f2' },
    { key: 'yt', title: 'YouTube', ic: 'video', style: 'background:rgba(255,0,51,.12);color:#ff0033' },
    { key: 'tt', title: 'TikTok', ic: 'zap', style: 'background:rgba(254,44,85,.12);color:#fe2c55' },
    { key: 'ga', title: 'Google Ads', ic: 'search', style: 'background:rgba(66,133,244,.12);color:#4285f4' },
    { key: 'wa', title: 'WhatsApp', ic: 'chat', cls: 'is-good' },
    { key: 'mypos', title: 'myPOS', ic: 'card', cls: 'is-warn' },
    { key: 'eleven', title: 'ElevenLabs', ic: 'mic', style: 'background:rgba(127,127,127,.16)' },
    { key: 'kling', title: 'Kling AI', ic: 'video', style: 'background:rgba(124,92,255,.14);color:#7c5cff' },
  ];
  const ST = { ok: 'Conectat', warn: 'De verificat', off: 'Neconectat' };
  function renderIntegrations() {
    if (!ipanel || I.tab !== 'int') return;
    const body = ipanel.querySelector('[data-int-body]');
    body.innerHTML = '<div class="st-tiles">' + TILES.map((t) => '<button type="button" class="st-tile" data-tile="' + t.key + '">' +
      '<span class="k-icon-chip' + (t.cls ? ' ' + t.cls : '') + '"' + (t.style ? ' style="' + t.style + '"' : '') + '>' + icon(t.ic) + '</span>' +
      '<span class="st-pill" data-tile-st><i></i><em></em></span>' +
      '<b>' + esc(t.title) + '</b><span class="st-tile-sub" data-tile-sub><span class="k-skel" style="height:12px;width:70%"></span></span>' +
      '<span class="st-tile-go">' + icon(t.key === 'site' ? 'arrow' : 'right') + '</span></button>').join('') + '</div>';
    body.querySelectorAll('[data-tile]').forEach((x) => x.addEventListener('click', () => openTile(x.dataset.tile)));
    refreshTiles();
  }
  function setTile(key, state, sub, label) {
    const t = ipanel && ipanel.querySelector('[data-tile="' + key + '"]');
    if (!t) return;
    const pill = t.querySelector('[data-tile-st]');
    pill.className = 'st-pill is-' + state;
    pill.querySelector('em').textContent = label || ST[state];
    t.querySelector('[data-tile-sub]').textContent = sub || '';
  }
  function ghlTile(d) {
    const accs = d.accounts || {}, n = Object.values(accs).filter((x) => x && x.connected).length, j = d.job;
    if (!n && !(j && j.status === 'done')) return setTile('ghl', 'off', 'Timișoara și Arad');
    if (j && j.status === 'running') return setTile('ghl', 'ok', 'Import în curs · ' + K.num((j.counts && j.counts.contacts) || 0) + ' contacte', 'Importă');
    if (j && j.status === 'paused') return setTile('ghl', 'warn', 'Importul s-a oprit');
    if (j && j.status === 'done') return setTile('ghl', 'ok', 'Importat ' + mpWhen(j.finishedAt) + ' · ' + K.num((j.counts && j.counts.contacts) || 0) + ' contacte', n ? ST.ok : 'Importat');
    setTile('ghl', 'ok', K.plural(n, 'subcont', 'subconturi') + ' · gata de import');
  }
  // every tile's state, all at once
  function refreshTiles() {
    if (!ipanel || I.tab !== 'int') return;
    K.api('/api/fb-connection-status').then((d) => {
      if (!d.connected) return setTile('fb', d.pending ? 'warn' : 'off', d.notConfigured ? 'Aplicația Meta nesetată' : d.pending ? 'Alege Pagina clinicii' : 'Pagina neconectată');
      // what needs looking at, in a few words; otherwise the Page and the last check
      const ads = d.ads || {}, days = ads.expiresAt ? Math.round((ads.expiresAt - Date.now()) / 864e5) : null;
      const why = d.poll && d.poll.ok === false ? 'Ultima citire a leadurilor n-a mers'
        : !ads.set ? 'Lipsește tokenul pentru reclame' : ads.valid === false ? 'Tokenul pentru reclame a expirat' : ads.publish === false ? 'Tokenul n-are ads_management'
        : days != null && days < 14 ? 'Tokenul pentru reclame expiră ' + (days <= 0 ? 'azi' : 'în ' + K.plural(days, 'zi', 'zile')) : '';
      setTile('fb', why ? 'warn' : 'ok', why || (d.pageName || 'Pagina') + (d.poll && d.poll.at ? ' · verificat ' + K.ago(d.poll.at) : ''));
    }).catch(() => setTile('fb', 'warn', 'Nu am putut verifica'));
    (window.C360Wa ? window.C360Wa.load() : Promise.reject()).then((d) => {
      const all = Object.keys(d.numbers || {}), on = all.filter((c) => d.numbers[c].connected);
      const off = all.filter((c) => !d.numbers[c].connected);
      setTile('wa', !off.length && all.length ? 'ok' : on.length ? 'warn' : 'off', !on.length ? 'Niciun număr' : off.length ? off.join(', ') + ' neconectat' : on.join(' · '));
    }).catch(() => setTile('wa', 'warn', 'Nu am putut verifica'));
    K.api('/api/portal-live').then((d) => {
      if (!d.configured) return setTile('live', 'off', 'Acum: verificare la 3 secunde', 'Oprită');
      if (d.lastError) return setTile('live', 'warn', 'Ultimul anunț n-a plecat');
      setTile('live', 'ok', (K.liveUp && K.liveUp() ? 'Activă pe portalul ăsta' : 'Pornită') + (d.lastMs ? ' · ' + d.lastMs + ' ms' : ''), 'Pornită');
    }).catch(() => setTile('live', 'warn', 'Nu am putut verifica'));
    K.api('/api/portal-mypos').then((d) => {
      if (!d.connected) return setTile('mypos', 'off', 'Plățile de pe POS');
      const why = !(d.live && d.live.ok) ? 'Plățile live nu sunt pornite' : d.history && !d.history.ok ? 'Istoricul nu s-a putut citi' : (d.devices || []).some((x) => !x.city) ? 'Alege orașul aparatelor' : '';
      if (why) return setTile('mypos', 'warn', why);
      setTile('mypos', 'ok', d.lastPayment ? 'Ultima plată ' + K.lei(d.lastPayment.amount) + ', ' + mpWhen(d.lastPayment.at) : K.plural((d.devices || []).length, 'aparat', 'aparate'));
    }).catch(() => setTile('mypos', 'warn', 'Nu am putut verifica'));
    K.api('/api/portal-ghl').then(ghlTile).catch(() => setTile('ghl', 'warn', 'Nu am putut verifica'));
    K.api('/api/portal-capi').then(capiTile).catch(() => setTile('capi', 'warn', 'Nu am putut verifica'));
    ['yt', 'tt', 'ga'].forEach((k) => K.api(NETS[k].api).then((d) => netTile(k, d)).catch(() => setTile(k, 'warn', 'Nu am putut verifica')));
    K.api('/api/portal-ai-keys').then(aiTiles).catch(() => ['eleven', 'kling'].forEach((k) => setTile(k, 'warn', 'Nu am putut verifica')));
    setTile('creative', 'ok', 'Citește ofertele din Oferte');
    setTile('site', 'ok', 'Oferte și prețuri, în câteva secunde', 'Sincronizat');
  }
  // everything about one connection, in a drawer (the same parts as before: keys, mapping, tests, logs)
  function openTile(key) {
    if (key === 'creative') return K.go('creative');
    if (key === 'site') return window.open('https://centrul360.com/oferte', '_blank', 'noopener');
    const t = TILES.find((x) => x.key === key);
    const d = K.drawer({
      title: t.title, icon: t.ic, width: 640, focus: false,
      body: '<div class="st-tile-body" data-' + key + '><div class="k-skel" style="height:120px"></div></div>',
      onClose() { refreshTiles(); },
      onMount(el) {
        const box = el.querySelector('[data-' + key + ']');
        // a link to another page closes the drawer first
        el.addEventListener('click', (e) => { if (e.target.closest('[data-goto]')) d.close(); }, true);
        ({ fb: loadFb, capi: loadCapi, yt: (x) => loadNet(x, 'yt'), tt: (x) => loadNet(x, 'tt'), ga: (x) => loadNet(x, 'ga'), wa: (x) => window.C360Wa && paintWa(x), live: loadLive, mypos: loadMypos, ghl: loadGhl,
          eleven: (x) => loadAi(x, 'eleven'), kling: (x) => loadAi(x, 'kling') })[key](box);
      },
    });
  }

  // Instant sync: the Supabase project (URL, anon key, service_role key), whether this portal is listening, and a
  // test that times a message there and back. The service_role key never comes back from the server.
  const LIVE_ERR = { invalid_url: 'Project URL arată așa: https://xxxx.supabase.co (din Project Settings → API).', invalid_anon: 'Cheia anon nu arată bine. Copiaz-o din nou.',
    invalid_service: 'Cheia service_role nu arată bine. Copiaz-o din nou.', live_failed: 'Supabase n-a primit mesajul. Verifică URL-ul și cheile.', not_configured: 'Sincronizarea instantă nu e pornită.' };
  const liveFail = (err) => K.ui().toast(LIVE_ERR[err.code] || K.errText(err), 'error');
  async function loadLive(box) {
    if (!box) return;
    let d;
    try { d = await K.api('/api/portal-live'); } catch (e) { box.innerHTML = '<span class="k-muted">Nu am putut verifica sincronizarea.</span>'; return; }
    const form = (open) => '<details class="st-fb-manual"' + (open ? ' open' : '') + '><summary>' + (d.configured ? 'Schimbă cheile' : 'Pornește sincronizarea instantă') + '</summary>' +
      '<form class="st-manual" data-live-connect autocomplete="off">' +
        '<label class="k-field full"><span>Project URL</span><input name="url" placeholder="https://xxxx.supabase.co" autocomplete="off" spellcheck="false"></label>' +
        '<label class="k-field full"><span>anon public key</span><input name="anonKey" autocomplete="off" spellcheck="false"></label>' +
        '<label class="k-field full"><span>service_role key</span><input name="serviceKey" type="password" autocomplete="new-password" spellcheck="false"></label>' +
        '<small class="k-muted">supabase.com → New project (gratuit) → Project Settings → API: Project URL, anon public și service_role.</small>' +
        '<button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Pornește</button></form></details>';
    if (!d.configured) box.innerHTML = '<div class="st-fb-status is-wait">' + icon('clock') + '<div><b>Acum: verificare la câteva secunde</b><span>Cu Supabase, orice schimbare apare la toți pe loc.</span></div></div>' + form(true);
    else {
      const up = K.liveUp && K.liveUp();
      box.innerHTML =
        '<div class="st-fb-status ' + (up ? 'is-ok' : 'is-wait') + '">' + icon(up ? 'checkCircle' : 'alert') + '<div><b>' + (up ? 'Pornită' : 'Pornită, dar portalul ăsta încă se conectează') + '</b><span>' + esc(d.url) + (d.source === 'env' ? ' · din Cloudflare' : '') + '</span></div></div>' +
        (d.lastError ? '<div class="st-fb-status is-wait">' + icon('alert') + '<div><b>Ultimul anunț n-a plecat</b><span>' + esc(d.lastError) + '</span></div></div>' : '') +
        '<div class="st-int-row"><button type="button" class="k-btn is-outline is-sm" data-live-test>' + icon('refresh') + 'Testează</button><span class="k-muted st-live-res" data-live-res></span></div>' +
        (d.source === 'env' ? '' : form(false) + '<button type="button" class="k-btn is-ghost is-sm st-mp-off" data-live-off>Oprește sincronizarea instantă</button>');
    }
    const f = box.querySelector('[data-live-connect]');
    if (f) f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = K.formValues(f);
      K.busy(f.querySelector('[type="submit"]'), async () => {
        try { await K.api('/api/portal-live', { action: 'connect', url: v.url, anonKey: v.anonKey, serviceKey: v.serviceKey }); f.reset(); K.ui().toast('Sincronizarea instantă e pornită. Portalurile deschise o iau la următoarea reîncărcare.', 'success'); K.reload(); setTimeout(() => loadLive(box), 2500); }
        catch (err) { liveFail(err); }
      });
    });
    // a message there and back: from this server to Supabase to this portal
    const t = box.querySelector('[data-live-test]');
    if (t) t.addEventListener('click', () => K.busy(t, async () => {
      const out = box.querySelector('[data-live-res]');
      const id = Math.random().toString(36).slice(2, 10);
      const t0 = performance.now();
      let got = false;
      const arrived = new Promise((ok) => { K.on('live:ping', (p) => { if (!got && p && p.id === id) { got = true; ok(Math.round(performance.now() - t0)); } }); setTimeout(() => ok(0), 6000); });
      try { await K.api('/api/portal-live', { action: 'test', id }); } catch (err) { liveFail(err); return; }
      const ms = await arrived;
      out.textContent = ms ? 'A ajuns înapoi în ' + ms + ' ms.' : (K.liveUp && K.liveUp() ? 'Nu a ajuns în 6 secunde.' : 'Portalul ăsta nu e încă conectat. Reîncarcă pagina și încearcă din nou.');
    }));
    const off = box.querySelector('[data-live-off]');
    if (off) off.addEventListener('click', async () => {
      if (!(await K.ui().confirm({ title: 'Oprești sincronizarea instantă?', message: 'Portalurile revin la verificarea la câteva secunde.', confirmText: 'Oprește', danger: true }))) return;
      try { await K.api('/api/portal-live', { action: 'disconnect' }); K.ui().toast('Oprită.', 'success'); loadLive(box); } catch (err) { liveFail(err); }
    });
  }
  K.on('live:status', () => {
    if (!K.isActive('integrari')) return;
    const b = document.querySelector('[data-live]'); if (b && !b.contains(document.activeElement)) loadLive(b);
    if (!K.drawerOpen) refreshTiles();
  });

  // Meta Conversions API: what the server tells Meta next to the pixel. The site's Lead and Schedule (counted once with
  // the pixel's), and for the leads of the Facebook forms the steps they reach in the Pipeline (contacted, booked, came,
  // client with what she paid), so the ads learn which leads are good (api/_lib/meta-capi.js). Nothing leaves until a
  // Test Events code is set (then only to Test Events) or "Trimite live" is on. The token is the ads' one (Facebook).
  const CAPI_ERR = {
    invalid_pixel: 'ID-ul pixelului are doar cifre. Îl găsești în Events Manager, la setările pixelului.',
    invalid_test_code: 'Codul de test arată ca TEST12345. Îl găsești în Events Manager → Testează evenimentele.',
  };
  const capiFail = (err) => K.ui().toast(CAPI_ERR[err.code] || K.errText(err), 'error');
  const CAPI_MODE = {
    live: ['is-ok', 'checkCircle', 'Live', 'Evenimentele merg la Meta, iar reclamele învață din ele.'],
    test: ['is-wait', 'clock', 'Doar test', 'Evenimentele merg doar în Test Events (Events Manager), cu codul {cod}. Reclamele nu le folosesc.'],
    idle: ['is-wait', 'pin', 'În așteptare', 'Nu pleacă nimic. Pune codul de test ca să verifici. „Trimite live” se pornește după ce aprobi textul din Politica de confidențialitate.'],
    nopixel: ['is-wait', 'pin', 'Lipsește pixelul', 'Nu pleacă nimic până pui ID-ul pixelului web (Events Manager, în Business-ul tău).'],
    off: ['is-wait', 'ban', 'Oprit', 'Serverul nu trimite nimic la Meta. Pixelul din pagini merge ca înainte.'],
  };
  const CAPI_KIND = { site: 'site', crm: 'CRM', test: 'verificare' };
  function capiTile(d) {
    const st = d.status || {};
    const errNew = st.lastError && (!st.lastOk || st.lastError.at > st.lastOk);
    if (d.mode === 'off') return setTile('capi', 'off', 'Serverul nu trimite nimic', 'Oprit');
    if (d.mode === 'nopixel') return setTile('capi', 'off', 'Pune ID-ul pixelului web', 'Fără pixel');
    if (!d.token) return setTile('capi', 'warn', 'Lipsește tokenul pentru reclame');
    if (errNew) return setTile('capi', 'warn', 'Ultima trimitere n-a mers');
    if (d.mode === 'test') return setTile('capi', 'warn', 'Doar în Test Events' + (st.lastOk ? ' · ultimul ' + K.ago(st.lastOk) : ''), 'Test');
    if (d.mode === 'idle') return setTile('capi', 'off', 'Pune codul de test din Events Manager', 'În așteptare');
    setTile('capi', 'ok', 'Lead, programări și etapele CRM' + (st.lastOk ? ' · ultimul ' + K.ago(st.lastOk) : ''), 'Live');
  }
  async function loadCapi(box, given) {
    if (!box) return;
    let d = given;
    if (!d) { try { d = await K.api('/api/portal-capi'); } catch (e) { box.innerHTML = '<span class="k-muted">Nu am putut citi setările Conversions API.</span>'; return; } }
    const c = d.config || {}, st = d.status || {}, m = CAPI_MODE[d.mode] || CAPI_MODE.idle;
    const errNew = st.lastError && (!st.lastOk || st.lastError.at > st.lastOk);
    const evOpts = [['', 'Nu se trimite']].concat((d.events || []).map((e) => [e.key, e.key + ' · ' + e.label]));
    const evName = (k) => { const e = (d.events || []).find((x) => x.key === k); return e ? e.key : 'nu se trimite'; };
    const count = (n) => K.plural(n || 0, 'eveniment', 'evenimente');
    box.innerHTML =
      '<div class="st-fb-status ' + m[0] + '">' + icon(m[1]) + '<div><b>' + esc(m[2]) + '</b><span>' + esc(m[3].replace('{cod}', c.testCode || '')) + '</span></div></div>' +
      (d.token ? '' : '<div class="st-fb-status is-wait">' + icon('alert') + '<div><b>Lipsește tokenul pentru reclame</b><span>Conversions API trimite cu tokenul salvat la Facebook Lead Ads → Reclame.</span></div></div>') +
      (errNew ? '<div class="st-fb-status is-wait">' + icon('alert') + '<div><b>Ultima trimitere n-a mers</b><span>' + esc(K.ago(st.lastError.at) + ' · ' + st.lastError.text) + '</span></div></div>' : '') +
      '<div class="st-int-row">' + K.toggle('live', !!c.live, 'Trimite live') + '<span class="k-muted">' + esc(c.live ? (c.testCode ? 'Pornit, dar cu codul de test pus evenimentele merg doar în Test Events.' : 'Pornit' + (c.liveAt ? ' ' + K.ago(c.liveAt) : '') + '.') : 'Oprit până aprobi textul din Politica de confidențialitate.') + '</span></div>' +
      '<form class="st-manual" data-capi-form autocomplete="off">' +
        K.field('ID-ul pixelului web', '<input name="pixelId" inputmode="numeric" spellcheck="false" value="' + esc(c.pixelId || '') + '" placeholder="ex. 1234567890123456">', 'full',
          'Din Events Manager → Surse de date → pixelul web al site-ului (în Business-ul tău). Gol: nu pleacă nimic.') +
        K.field('Cod Test Events', '<input name="testCode" spellcheck="false" autocomplete="off" value="' + esc(c.testCode || '') + '" placeholder="TEST12345">', 'full',
          'Din Events Manager → pixelul → Testează evenimentele. Cât timp e pus, evenimentele merg doar acolo; șterge-l ca să meargă live.') +
        '<div class="of-flags">' + K.toggle('on', c.on !== false, 'Conversions API pornit') + '</div>' +
        '<b>Etapele din Pipeline → Meta</b>' +
        '<div class="st-mp-devs">' + (d.stages || []).map((s) => '<label class="st-mp-dev"><span class="st-mp-dev-ic">' + icon(s.kind === 'won' ? 'trophy' : s.kind === 'booked' ? 'calendar' : s.kind === 'lost' ? 'ban' : 'users') + '</span>' +
          '<span class="st-mp-dev-txt"><b>' + esc(s.name) + '</b><small>' + esc(s.kind === 'lost' ? 'nu se trimite' : 'implicit: ' + evName(s.auto)) + '</small></span>' +
          (s.kind === 'lost' ? '' : '<select data-capi-stage="' + esc(s.id) + '">' + K.options(evOpts, s.event) + '</select>') + '</label>').join('') + '</div>' +
        '<small class="k-muted">Doar pentru leadurile din formularele Facebook. Fiecare etapă pleacă o singură dată pe lead, chiar dacă e pusă din nou. ' +
          'Contactat, Programat, Venit și Client pleacă și din fapte: un apel la care a răspuns, o programare, o programare finalizată, o încasare (Client merge cu suma plătită, în lei).</small>' +
        '<div class="st-int-row"><button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Salvează</button>' +
          (c.pixelId ? '<button type="button" class="k-btn is-ghost is-sm" data-capi-check>' + icon('shield') + 'Verifică pixelul</button>' : '') +
          (c.testCode && c.pixelId ? '<button type="button" class="k-btn is-ghost is-sm" data-capi-test>' + icon('zap') + 'Eveniment de test</button>' : '') + '</div>' +
        '<div class="k-muted" data-capi-out></div>' +
      '</form>' +
      '<div class="st-fb-log"><div class="st-fb-log-head"><b>Ultimele trimise</b><span class="k-muted">' + esc('test ' + K.num((st.counts || {}).test || 0) + ' · live ' + K.num((st.counts || {}).live || 0)) + '</span></div>' +
        ((st.last || []).length ? st.last.map((x) => '<div class="st-fb-logrow' + (x.ok ? '' : ' is-bad') + '"><span>' + esc(K.ago(x.at)) + '</span><em>' +
          esc((x.names || []).join(', ') + ' · ' + (CAPI_KIND[x.kind] || x.kind) + ' · ' + (x.mode === 'live' ? 'live' : 'test') + ' · ' + (x.ok ? count(x.n) : x.error || 'eroare')) + '</em></div>').join('')
          : '<p class="k-muted">Nimic trimis încă.</p>') + '</div>';

    const f = box.querySelector('[data-capi-form]');
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = K.formValues(f);
      const map = {};
      f.querySelectorAll('[data-capi-stage]').forEach((x) => { map[x.dataset.capiStage] = x.value; });
      K.busy(f.querySelector('[type="submit"]'), async () => {
        try {
          const r = await K.api('/api/portal-capi', { action: 'save', pixelId: v.pixelId, testCode: v.testCode, on: !!v.on, map });
          K.ui().toast('Salvat.', 'success');
          loadCapi(box, r);
        } catch (err) { capiFail(err); }
      });
    });
    const out = box.querySelector('[data-capi-out]');
    const chk = box.querySelector('[data-capi-check]');
    if (chk) chk.addEventListener('click', () => K.busy(chk, async () => {
      try {
        const r = await K.api('/api/portal-capi', { action: 'check' });
        const x = r.check || {};
        out.textContent = x.ok ? 'Tokenul ajunge la pixel' + (x.name ? ' „' + x.name + '”' : '') + (x.lastFired ? ', ultimul eveniment primit ' + K.ago(x.lastFired) : '') + '.' : 'Meta: ' + (x.error || 'nu răspunde');
      } catch (err) { capiFail(err); }
    }));
    const tst = box.querySelector('[data-capi-test]');
    if (tst) tst.addEventListener('click', () => K.busy(tst, async () => {
      try {
        const r = await K.api('/api/portal-capi', { action: 'test' });
        const x = r.test || {};
        if (x.ok) K.ui().toast('Trimis. Îl vezi în Events Manager → Testează evenimentele, în câteva secunde.', 'success');
        else out.textContent = 'Meta: ' + (x.error || 'a refuzat evenimentul');
        loadCapi(box, r);
      } catch (err) { capiFail(err); }
    }));
    const live = box.querySelector('.st-int-row input[name="live"]');
    live.addEventListener('change', async () => {
      const on = live.checked;
      if (on && !(await K.ui().confirm({ title: 'Trimiți live la Meta?', message: 'Telefonul și emailul (codificate ireversibil, ca hash) și etapele din Pipeline încep să ajungă la Meta pentru reclame. Pornește doar după ce textul din Politica de confidențialitate e aprobat și pus pe site.', confirmText: 'Trimite live' }))) { live.checked = false; return; }
      try { const r = await K.api('/api/portal-capi', { action: 'live', live: on }); K.ui().toast(on ? 'Live pornit.' : 'Live oprit.', 'success'); loadCapi(box, r); }
      catch (err) { live.checked = !on; capiFail(err); }
    });
  }

  // HighLevel: the clinic's two sub-accounts, Timișoara and Arad, each with its Private Integration token + Location
  // ID, which calendar is which city and category, which GHL user is which person here; then one import of both,
  // step by step while this page is open (it can stop and go on later). The tokens never come back from the server.
  const GHL_ERR = {
    invalid_location: 'Location ID are doar litere și cifre. Îl găsești în GHL: Settings → Business Profile.', invalid_token: 'Tokenul nu arată bine. Copiază-l din nou.',
    ghl_auth: 'HighLevel nu a acceptat tokenul. Verifică că e tokenul integrării din subcontul ăsta.', ghl_scope: 'Tokenul nu are acces: verifică Location ID-ul și permisiunile (citire pentru contacte, conversații, mesaje, calendare și utilizatori).',
    ghl_not_found: 'Location ID nu a fost găsit în HighLevel.', ghl_busy: 'HighLevel e ocupat acum. Mai încearcă puțin.', ghl_failed: 'HighLevel a dat o eroare. Încearcă din nou.', not_connected: 'Conectează întâi un subcont.',
    same_location: 'Location ID-ul ăsta e deja la celălalt oraș. Fiecare subcont are Location ID-ul lui.',
  };
  const GHL_ACC = [['tm', 'Timișoara'], ['ar', 'Arad']];
  const ghlFail = (err) => K.ui().toast(GHL_ERR[err.code] || K.errText(err), 'error');
  const CAT_OPTS = [['corporale', 'Corporale'], ['faciale', 'Faciale'], ['epilare-laser', 'Epilare laser']];
  let ghlRun = null; // the import loop, while this page is open
  const ghlKeys = (acc, open, has) => '<details class="st-fb-manual"' + (open ? ' open' : '') + '><summary>' + (has ? 'Schimbă tokenul' : 'Conectează subcontul') + '</summary>' +
    '<form class="st-manual" data-ghl-connect="' + acc + '" autocomplete="off">' +
      '<label class="k-field full"><span>Location ID</span><input name="locationId" autocomplete="off" spellcheck="false"></label>' +
      '<label class="k-field full"><span>Token (Private Integration)</span><input name="token" type="password" autocomplete="new-password" spellcheck="false"></label>' +
      '<button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Conectează</button></form></details>';
  function ghlAccHtml(acc, label, a, running) {
    if (!a || !a.connected) return '<section class="st-ghl-acc"><div class="st-ghl-acc-h"><b>' + label + '</b><span class="k-tag">Neconectat</span></div>' + ghlKeys(acc, true, false) + '</section>';
    const emps = ((K.data && K.data.activeEmployees) || []).filter((e) => e.role !== 'admin');
    const dis = running ? ' disabled' : '';
    return '<section class="st-ghl-acc" data-acc="' + acc + '"><div class="st-ghl-acc-h"><b>' + label + '</b><span class="k-tag is-good">' + icon('check') + 'Conectat</span><span class="k-muted st-mp-id">' + esc(a.locationId) + '</span></div>' +
      '<details class="st-ghl-map"><summary>Potrivirea: ' + K.plural((a.calendars || []).length, 'calendar', 'calendare') + ', ' + K.plural((a.users || []).length, 'utilizator', 'utilizatori') + '</summary>' +
        '<p class="st-ghl-h">Calendarele</p><div class="st-ghl-rows">' + (a.calendars || []).map((c) => '<div class="st-ghl-row" data-cal="' + esc(c.id) + '"><b>' + esc(c.name) + '</b>' +
          '<select data-k="city"' + dis + '>' + K.options([['Timișoara', 'Timișoara'], ['Arad', 'Arad']], c.city) + '</select>' +
          '<select data-k="category"' + dis + '>' + K.options(CAT_OPTS, c.category) + '</select>' +
          '<label class="st-ghl-skip"><input type="checkbox" data-k="skip"' + (c.skip ? ' checked' : '') + dis + '>nu aduce</label></div>').join('') + '</div>' +
        '<p class="st-ghl-h">Utilizatorii</p><div class="st-ghl-rows">' + (a.users || []).map((u) => '<div class="st-ghl-row is-user" data-user="' + esc(u.id) + '"><b>' + esc(u.name) + '</b>' +
          '<select data-k="employee"' + dis + '>' + K.options([['', 'Nimeni']].concat(emps.map((e) => [e.id, e.name + (e.location && e.location !== '-' ? ' · ' + e.location : '')])), u.employeeId || '') + '</select></div>').join('') + '</div>' +
        (running ? '' : '<button type="button" class="k-btn is-outline is-sm" data-ghl-save="' + acc + '">' + icon('check') + 'Salvează potrivirea</button>') + '</details>' +
      (running ? '' : '<button type="button" class="k-btn is-outline is-sm" data-ghl-go="new" data-ghl-acc="' + acc + '">' + icon('download') + 'Importă doar ' + label + '</button>') +
      ghlKeys(acc, false, true) +
      '<button type="button" class="k-btn is-ghost is-sm st-mp-off" data-ghl-off="' + acc + '">Deconectează ' + label + '</button></section>';
  }
  function ghlJobHtml(j) {
    if (!j || j.status === 'idle') return '';
    const c = j.counts || {};
    const accs = Object.entries(j.accs || {});
    // progress: each sub-account counts the same; in one, reading the contacts is the first 30%
    const part = (a) => (a.done ? 1 : a.phase === 'contacts' ? (a.total ? Math.min(0.3, (a.read / a.total) * 0.3) : 0.03) : a.read ? 0.3 + (a.pos / a.read) * 0.7 : 1);
    const pct = accs.length ? Math.round((accs.reduce((s, [, a]) => s + part(a), 0) / accs.length) * 100) : 0;
    const cur = j.current && j.accs[j.current];
    const city = (k) => (GHL_ACC.find((x) => x[0] === k) || [k, k])[1];
    const head = j.status === 'done' ? 'Import terminat' + (j.finishedAt ? ' · ' + mpWhen(j.finishedAt) : '') : j.status === 'paused' ? 'Import oprit'
      : cur ? city(j.current) + ': ' + (cur.phase === 'contacts' ? 'citesc contactele…' : 'aduc mențiunile, conversațiile și programările…') : 'Pornesc…';
    const err = j.lastError ? j.lastError.split(':') : null;
    return '<div class="st-ghl-job is-' + j.status + '"><div class="st-ghl-job-h"><b>' + esc(head) + '</b><span>' + (j.status === 'done' ? '' : pct + '%') + '</span></div>' +
      (j.status === 'done' ? '' : '<div class="k-bar"><i style="--w:' + pct + '%"></i></div>') +
      '<div class="st-ghl-counts"><span><b>' + K.num(c.contacts || 0) + '</b> contacte' + (c.created ? ' (' + K.num(c.created) + ' noi)' : '') + '</span><span><b>' + K.num(c.notes || 0) + '</b> mențiuni</span>' +
      '<span><b>' + K.num(c.messages || 0) + '</b> mesaje</span><span><b>' + K.num(c.appointments || 0) + '</b> programări</span></div>' +
      (cur && cur.phase === 'details' && j.status !== 'done' ? '<small class="k-muted">' + city(j.current) + ': ' + K.num(cur.pos) + ' din ' + K.num(cur.read) + ' contacte. Lasă pagina deschisă; dacă o închizi, continui de aici.</small>' : '') +
      (err ? '<small class="st-ghl-err">' + (err[1] ? city(err[1]) + ': ' : '') + esc(GHL_ERR[err[0]] || 'HighLevel a dat o eroare.') + '</small>' : '') + '</div>';
  }
  async function loadGhl(box) {
    if (!box) return;
    let d;
    try { d = await K.api('/api/portal-ghl'); } catch (e) { box.innerHTML = '<span class="k-muted">Nu am putut verifica HighLevel.</span>'; return; }
    paintGhl(box, d);
  }
  function paintGhl(box, d) {
    const j = d.job;
    const running = !!(j && j.status === 'running');
    const any = GHL_ACC.some(([k]) => d.accounts[k] && d.accounts[k].connected);
    box.innerHTML = '<div class="st-ghl-accs">' + GHL_ACC.map(([k, l]) => ghlAccHtml(k, l, d.accounts[k], running)).join('') + '</div>' +
      ghlJobHtml(j) +
      // the appointments the first import put 2 or 3 hours late (GHL's times have no zone)
      (d.timesToFix && !running ? '<div class="k-card ad-note is-warn">' + icon('info') + '<span>' + K.plural(d.timesToFix, 'programare importată are', 'programări importate au') + ' ora mutată cu 2 sau 3 ore (ex. 9:00 apare la 12:00). Le pun la ora lor, fără import din nou.</span>' +
        '<button type="button" class="k-btn is-primary is-sm" data-ghl-fix>' + icon('check') + 'Corectează orele</button></div>' : '') +
      (!d.timesToFix && !running && j && j.status === 'done' ? '<div class="st-int-row"><button type="button" class="k-btn is-ghost is-sm" data-ghl-fix>' + icon('refresh') + 'Verifică orele programărilor importate</button></div>' : '') +
      // the contacts lost from Contacte, back from HighLevel with their old ids (api/portal-ghl.js, restore)
      (any && !running ? restoreHtml(d.restore) : '') +
      // straight from the calendars, by date: the appointments the import missed or that came in since
      (any && !running ? '<div class="st-int-row st-ghl-sync"><span class="k-muted">Programările din calendarele HighLevel, de la</span><input type="date" data-ghl-from value="' + K.today() + '">' +
        '<button type="button" class="k-btn is-outline is-sm" data-ghl-sync>' + icon('download') + 'Adu programările</button></div>' : '') +
      (any ? '<div class="st-int-row st-ghl-actions">' +
        (running ? '<button type="button" class="k-btn is-ghost is-sm" data-ghl-pause>Oprește</button>'
          : j && j.status === 'paused' ? '<button type="button" class="k-btn is-primary is-sm" data-ghl-go="resume">' + icon('refresh') + 'Continuă importul</button><button type="button" class="k-btn is-ghost is-sm" data-ghl-go="new">De la capăt</button>'
          : '<button type="button" class="k-btn ' + (j && j.status === 'done' ? 'is-ghost' : 'is-primary') + ' is-sm" data-ghl-go="new">' + icon('download') + (j && j.status === 'done' ? 'Importă din nou' : 'Importă tot') + '</button>') + '</div>'
        : '<small class="k-muted st-ghl-help">În fiecare subcont din GHL: Settings → Private Integrations → Create, cu citire pentru contacte, conversații, mesaje, calendare, evenimente și utilizatori. Location ID e în Settings → Business Profile.</small>');
    box.querySelectorAll('[data-ghl-connect]').forEach((f) => f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = K.formValues(f);
      K.busy(f.querySelector('[type="submit"]'), async () => {
        try { const r = await K.api('/api/portal-ghl', { action: 'connect', acc: f.dataset.ghlConnect, locationId: v.locationId, token: v.token }); f.reset(); K.ui().toast('Subcontul e conectat. Verifică potrivirea.', 'success'); paintGhl(box, r); }
        catch (err) { ghlFail(err); }
      });
    }));
    const mappingOf = (sec) => {
      const calendars = {}, users = {};
      sec.querySelectorAll('[data-cal]').forEach((r) => { calendars[r.dataset.cal] = { city: r.querySelector('[data-k="city"]').value, category: r.querySelector('[data-k="category"]').value, skip: r.querySelector('[data-k="skip"]').checked }; });
      sec.querySelectorAll('[data-user]').forEach((r) => { users[r.dataset.user] = r.querySelector('[data-k="employee"]').value; });
      return { calendars, users };
    };
    const saveAll = () => Promise.all([...box.querySelectorAll('section[data-acc]')].map((sec) => K.api('/api/portal-ghl', Object.assign({ action: 'mapping', acc: sec.dataset.acc }, mappingOf(sec)))));
    box.querySelectorAll('[data-ghl-save]').forEach((sv) => sv.addEventListener('click', () => K.busy(sv, async () => {
      try { const r = await K.api('/api/portal-ghl', Object.assign({ action: 'mapping', acc: sv.dataset.ghlSave }, mappingOf(sv.closest('section[data-acc]')))); K.ui().toast('Potrivirea e salvată.', 'success'); paintGhl(box, r); } catch (err) { ghlFail(err); }
    })));
    box.querySelectorAll('[data-ghl-go]').forEach((b) => b.addEventListener('click', () => K.busy(b, async () => {
      try {
        await saveAll();
        const acc = b.dataset.ghlAcc || '';
        if (!acc && b.dataset.ghlGo === 'new' && b.classList.contains('is-ghost') && !(await K.ui().confirm({ title: 'Imporți din nou tot?', message: 'Aduce ce e nou în HighLevel. Programările mutate sau editate în portal rămân cum sunt.', confirmText: 'Importă' }))) return;
        if (acc && !(await K.ui().confirm({ title: 'Importă doar ' + ((GHL_ACC.find((x) => x[0] === acc) || ['', ''])[1]) + '?', message: 'Aduce contactele, mențiunile, conversațiile și programările doar din acest subcont. Celălalt nu se mai importă; ce e deja adus nu se dublează.', confirmText: 'Importă' }))) return;
        const r = await K.api('/api/portal-ghl', { action: 'start', resume: b.dataset.ghlGo === 'resume', acc });
        paintGhl(box, r); ghlLoop(box);
      } catch (err) { ghlFail(err); }
    })));
    const fx = box.querySelector('[data-ghl-fix]');
    if (fx) fx.addEventListener('click', () => K.busy(fx, async () => {
      try {
        const r = await K.api('/api/portal-ghl', { action: 'fix_times' });
        const f = r.fix || {};
        K.ui().toast(K.plural(f.fixed || 0, 'programare corectată', 'programări corectate') + (f.kept ? '; ' + K.plural(f.kept, 'mutată de mână, lăsată așa', 'mutate de mână, lăsate așa') : '') +
          (f.left ? '; mai sunt ' + f.left + ', apasă din nou' : '') + '. Din HighLevel: ' + (f.total || 0) + ' programări' + (f.done ? ', ' + f.done + ' corectate deja' : '') +
          (f.newer ? ', ' + f.newer + ' aduse după corectură' : '') + (f.noTime ? ', ' + f.noTime + ' fără oră' : '') + '.', f.left ? 'info' : 'success');
        paintGhl(box, r);
        K.reload && K.reload();
      } catch (err) { ghlFail(err); }
    }));
    const rg = box.querySelector('[data-restore-go]');
    if (rg) rg.addEventListener('click', () => K.busy(rg, async () => {
      try { const r = await K.api('/api/portal-ghl', { action: 'restore_start' }); paintGhl(box, r); restoreLoop(box); } catch (err) { ghlFail(err); }
    }));
    if (d.restore && d.restore.status === 'running' && !restoreRun) restoreLoop(box);
    const hg = box.querySelector('[data-history-go]');
    if (hg) hg.addEventListener('click', () => K.busy(hg, async () => {
      try { const r = await K.api('/api/portal-ghl', { action: 'history_start' }); paintGhl(box, r); historyLoop(box); } catch (err) { ghlFail(err); }
    }));
    if (d.restore && d.restore.history && d.restore.history.status === 'running' && !historyRun) historyLoop(box);
    const sy = box.querySelector('[data-ghl-sync]');
    if (sy) sy.addEventListener('click', () => K.busy(sy, async () => {
      const from = (box.querySelector('[data-ghl-from]') || {}).value || K.today();
      let state = null, r;
      try {
        // a step at a time (each under a minute), until every calendar is read
        for (let i = 0; i < 20; i++) {
          r = await K.api('/api/portal-ghl', { action: 'sync_appts', from, days: 180, state });
          state = r.sync;
          if (!state.left) break;
        }
        const f = r.sync || {};
        K.ui().toast(K.plural(f.added || 0, 'programare nouă adusă', 'programări noi aduse') + (f.clients ? ', ' + K.plural(f.clients, 'clientă nouă', 'cliente noi') : '') +
          '; ' + (f.existing || 0) + ' erau deja în portal' + (f.titled ? ', ' + K.plural(f.titled, 'a primit titlul', 'au primit titlul') + ' din HighLevel' : '') + '.', 'success');
        paintGhl(box, r);
        K.reload && K.reload();
      } catch (err) { ghlFail(err); }
    }));
    const pz = box.querySelector('[data-ghl-pause]');
    if (pz) pz.addEventListener('click', async () => { ghlRun = null; try { paintGhl(box, await K.api('/api/portal-ghl', { action: 'pause' })); } catch (err) { ghlFail(err); } });
    box.querySelectorAll('[data-ghl-off]').forEach((off) => off.addEventListener('click', async () => {
      const l = (GHL_ACC.find((x) => x[0] === off.dataset.ghlOff) || ['', ''])[1];
      if (!(await K.ui().confirm({ title: 'Deconectezi ' + l + '?', message: 'Tokenul se șterge din portal. Ce a fost importat rămâne.', confirmText: 'Deconectează', danger: true }))) return;
      try { ghlRun = null; paintGhl(box, await K.api('/api/portal-ghl', { action: 'disconnect', acc: off.dataset.ghlOff })); } catch (err) { ghlFail(err); }
    }));
    if (running && !ghlRun) ghlLoop(box);
  }
  // one step after another while the page is open and the import runs
  function restoreHtml(r) {
    const c = (r && r.counts) || {};
    const acc = r ? Object.values(r.accs || {}) : [];
    const read = acc.reduce((x, a) => x + (a.read || 0), 0), total = acc.reduce((x, a) => x + (a.total || 0), 0);
    if (r && r.status === 'running') return '<div class="k-card ad-note is-info" data-restore>' + icon('refresh') + '<span>Refac contactele din HighLevel… ' + K.num(read) + (total ? ' din ' + K.num(total) : '') + '. Lasă pagina deschisă.</span></div>';
    const hi = r && r.history;
    if (r && r.status === 'done' && hi && hi.status === 'running') return '<div class="k-card ad-note is-info" data-restore>' + icon('refresh') + '<span>Aduc mențiunile și conversațiile din HighLevel… ' + K.num(hi.pos) + ' din ' + K.num(hi.total) + ' contacte. Lasă pagina deschisă.</span></div>';
    if (r && r.status === 'done') return '<div class="k-card ad-note is-good" data-restore>' + icon('check') + '<span>Contacte refăcute: ' + K.num(c.created || 0) + ' aduse înapoi' + (r.fromAppts ? ', ' + K.num(r.fromAppts) + ' din programări' : '') + ', ' + K.num(c.updated || 0) + ' erau deja.' +
      (hi && hi.status === 'done' ? ' Istoric adus: ' + K.num(hi.notes) + ' mențiuni, ' + K.num(hi.messages) + ' mesaje.' : hi && hi.status === 'paused' ? ' Istoricul s-a oprit (' + esc(hi.lastError || 'HighLevel') + ').' : '') + '</span>' +
      (!hi || hi.status !== 'done' ? '<button type="button" class="k-btn is-primary is-sm" data-history-go>' + icon('download') + 'Adu mențiunile și conversațiile</button>' : '') +
      '<button type="button" class="k-btn is-ghost is-sm" data-restore-go>' + icon('refresh') + 'Din nou</button></div>';
    return '<div class="k-card ad-note is-warn" data-restore>' + icon('info') + '<span>' + (r && r.status === 'paused' ? 'Refacerea s-a oprit (' + esc(r.lastError || 'HighLevel') + '). ' : 'Lipsesc contacte importate din HighLevel? ') + 'Le aduc înapoi, cu programările, mențiunile și conversațiile lor.</span>' +
      '<button type="button" class="k-btn is-primary is-sm" data-restore-go>' + icon('download') + 'Refă contactele</button></div>';
  }
  let restoreRun = null;
  async function restoreLoop(box) {
    const me = {};
    restoreRun = me;
    while (restoreRun === me) {
      let r;
      try { r = await K.api('/api/portal-ghl', { action: 'restore_step' }); }
      catch (err) { await new Promise((ok) => setTimeout(ok, 5000)); continue; }
      const live = document.body.contains(box) ? box : document.querySelector('[data-ghl]');
      const st = r.restore && r.restore.status;
      if (st !== 'running') { restoreRun = null; if (live) paintGhl(live, r); if (st === 'done') { K.ui().toast('Contactele sunt înapoi.', 'success'); K.reload && K.reload(); } return; }
      const el = live && live.querySelector('[data-restore]');
      if (el) el.outerHTML = restoreHtml(r.restore);
    }
  }

  let historyRun = null;
  async function historyLoop(box) {
    const me = {};
    historyRun = me;
    while (historyRun === me) {
      let r;
      try { r = await K.api('/api/portal-ghl', { action: 'history_step' }); }
      catch (err) { await new Promise((ok) => setTimeout(ok, 5000)); continue; }
      // another open portal is working on it: wait and look again
      if (r.busy) await new Promise((ok) => setTimeout(ok, 15000));
      const live = document.body.contains(box) ? box : document.querySelector('[data-ghl]');
      const hi = r.restore && r.restore.history;
      const el = live && live.querySelector('[data-restore]');
      if (!hi || hi.status !== 'running') { historyRun = null; if (live) paintGhl(live, r); if (hi && hi.status === 'done') K.ui().toast('Mențiunile și conversațiile sunt înapoi.', 'success'); return; }
      if (el) el.outerHTML = restoreHtml(r.restore);
    }
  }

  // the history restore goes on from any page of an admin's open portal (a reload or another page doesn't stop it)
  setTimeout(async () => {
    try {
      if (!(K.data && K.data.isAdmin) || historyRun) return;
      const d = await K.api('/api/portal-ghl');
      if (d.restore && d.restore.history && d.restore.history.status === 'running' && !historyRun) historyLoop(null);
    } catch (e) { /* not now */ }
  }, 8000);

  async function ghlLoop(box) {
    const me = {};
    ghlRun = me;
    while (ghlRun === me) {
      let r;
      try { r = await K.api('/api/portal-ghl', { action: 'step' }); }
      catch (err) { await new Promise((ok) => setTimeout(ok, 5000)); continue; }
      const live = document.body.contains(box) ? box : document.querySelector('[data-ghl]');
      if (!r.job || r.job.status !== 'running') { ghlRun = null; if (live) paintGhl(live, r); ghlTile(r); if (r.job && r.job.status === 'done') K.ui().toast('Importul din HighLevel e gata.', 'success'); return; }
      ghlTile(r); // the drawer may be closed: the import goes on, the tile shows it
      if (!live) continue;
      const jb = live.querySelector('.st-ghl-job');
      if (jb) jb.outerHTML = ghlJobHtml(r.job); else paintGhl(live, r);
    }
  }

  // myPOS: the REST API credentials from the myPOS account (ID Client + Secret), then the terminals and their
  // city, whether the live payments come (webhook) and when the history was last read. The secret never
  // comes back from the server.
  const MP_ERR = {
    mypos_auth: 'myPOS nu a recunoscut ID-ul sau secretul. Copiază-le din nou din contul myPOS.', mypos_down: 'myPOS nu răspunde acum. Încearcă din nou în câteva minute.',
    invalid_client_id: 'ID-ul clientului nu arată bine. Copiază-l din nou.', invalid_client_secret: 'Secretul nu arată bine. Copiază-l din nou.',
    mypos_denied: 'myPOS nu dă voie cu cheile astea.', mypos_busy: 'Prea multe cereri la myPOS. Mai încearcă peste un minut.', mypos_failed: 'myPOS a dat o eroare. Încearcă din nou.', not_connected: 'myPOS nu e conectat.',
  };
  const mpFail = (err) => K.ui().toast(MP_ERR[err.code] || K.errText(err), 'error');
  const mpWhen = (iso) => { if (!iso) return ''; const r = K.relDay(dayOf(iso)); return (r === 'Azi' ? 'azi' : r === 'Ieri' ? 'ieri' : K.dateShort(dayOf(iso))) + ', ' + hhmm(iso); };
  const mpKeysForm = (open, has) => '<details class="st-fb-manual"' + (open ? ' open' : '') + '><summary>' + (has ? 'Schimbă cheile REST' : 'Cheile myPOS') + '</summary>' +
    '<form class="st-manual" data-mp-connect autocomplete="off">' +
      '<label class="k-field full"><span>ID Client</span><input name="clientId" autocomplete="off" spellcheck="false"></label>' +
      '<label class="k-field full"><span>Secretul clientului</span><input name="clientSecret" type="password" autocomplete="new-password" spellcheck="false"></label>' +
      '<small class="k-muted">Din contul myPOS: Integrări → REST API → Generați acreditări noi.</small>' +
      '<button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Conectează</button></form></details>';
  // The balance now: the six keys from the myPOS Partner Portal (an "Account management" integration the clinic's
  // myPOS account approved). The server tries them once and keeps them only if myPOS takes them; secrets never
  // come back. myPOS locks the clinic's keys after three refusals in a row, hence the warning.
  const GW_LABEL = { partnerId: 'Partner ID', appId: 'Application ID', clientId: 'Partner Client ID', clientSecret: 'Partner Secret', merchantId: 'Merchant Client ID', merchantSecret: 'Merchant Secret' };
  const GW_HINT = { partnerId: 'mps-p-…', appId: 'mps-app-…', clientId: 'client_…', clientSecret: 'secret_…', merchantId: 'cli_…', merchantSecret: 'sec_…' };
  const GW_ERR = {
    gw_partner: 'myPOS n-a primit cheile integrării (Partner Client ID / Partner Secret). Copiază-le din nou din Partner Portal.',
    gw_merchant: 'myPOS n-a primit cheile clinicii (Merchant Client ID / Merchant Secret). Verifică-le bine: după 3 încercări greșite la rând myPOS blochează accesul.',
    gw_denied: 'myPOS nu dă voie integrării la conturi. Trebuie să fie de tip Account management, aprobată de myPOS și din contul clinicii.',
  };
  function gwStatus(g) {
    g = g || { on: false };
    const st = g.on ? ['is-ok', 'checkCircle', 'Pornit · din cont, la minut']
      : g.error ? ['is-wait', 'alert', (g.error === 'gw_merchant' ? 'Oprit: myPOS a refuzat cheile clinicii.' : 'Oprit: myPOS a refuzat cheile integrării.') + ' Pune-le din nou mai jos.']
      : ['is-wait', 'clock', 'Acum din extrasul zilnic. Cu cheile de mai jos, soldul de acum.'];
    return '<div class="st-fb-status ' + st[0] + '">' + icon(st[1]) + '<div><b>Sold în timp real</b><span>' + esc(st[2]) + '</span></div></div>';
  }
  function gwForm(g) {
    g = g || {};
    const has = !!(g.on || g.error);
    return '<details class="st-fb-manual"' + (g.on ? '' : ' open') + '><summary>' + (has ? 'Schimbă cheile pentru sold' : 'Cheile pentru sold') + '</summary>' +
      '<form class="st-manual st-mp-gw" data-mp-gw autocomplete="off"><div class="st-mp-gw-grid">' +
        Object.keys(GW_LABEL).map((k) => '<label class="k-field"><span>' + GW_LABEL[k] + '</span><input name="' + k + '" type="text" autocomplete="off" data-lpignore="true" data-1p-ignore data-bwignore' +
          ' spellcheck="false" placeholder="' + GW_HINT[k] + '" value="' + esc(k === 'partnerId' || k === 'appId' ? g[k] || '' : '') + '"></label>').join('') + '</div>' +
        '<small class="k-muted">Din partners.mypos.com: integrare Account management, aprobată din contul myPOS al clinicii.</small>' +
        '<div class="st-int-row"><button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Salvează</button>' +
          (has ? '<button type="button" class="k-btn is-ghost is-sm" data-mp-gw-off>Scoate cheile</button>' : '') + '</div></form></details>';
  }
  // The site's online payment (myPOS Checkout, the embedded form): the online store's keys from the myPOS account. Checked
  // with myPOS before they are kept; the private key never comes back. Off on the site until a real 1 leu test passed.
  const CO_LABEL = { pack: 'Configuration Pack', sid: 'Store ID (SID)', walletNumber: 'Număr client (Wallet)', keyIndex: 'Key Index', privateKey: 'Cheia privată (Private key)', myposCert: 'Certificatul public myPOS' };
  const CO_ERR = {
    ipc_own_cert: 'Ai pus cheia publică a magazinului. Aici trebuie certificatul public myPOS (al doilea fișier din cont).',
    mypos_refused: 'myPOS a refuzat cheile', mypos_unsigned: 'Certificatul public myPOS nu se potrivește cu răspunsul myPOS. Ia-l din nou din cont.',
    mypos_down: 'myPOS nu răspunde acum. Încearcă din nou în câteva minute.', mypos_bad_answer: 'myPOS a dat un răspuns ciudat. Încearcă din nou.',
    test_first: 'Întâi testul de 1 leu, apoi pornirea pe site.', sandbox: 'Cu un cont de test nu se pornește pe site.', not_saved: 'Întâi cheile.',
  };
  function coStatus(c) {
    c = c || { saved: false };
    const st = !c.saved && c.provider === 'requests' ? ['is-ok', 'checkCircle', 'Magazinul online nu are încă chei: acum plata merge prin aplicația de parteneri (mai jos), pe pagina myPOS. Când îl aprobă myPOS, pune aici cheile lui și plata trece în pagină.']
      : !c.saved ? ['is-wait', 'clock', 'Oprită. Cu cheile magazinului online de mai jos plătește direct pe site, cu cardul.']
      : c.error ? ['is-wait', 'alert', 'Oprită: ' + c.error]
      : c.sandbox ? ['is-wait', 'clock', 'Cont de test myPOS: merge doar pe previzualizare (/v2), cu cardurile de test.']
      : c.live ? ['is-ok', 'checkCircle', 'Pornită pe site · testul de 1 leu a trecut ' + mpWhen(c.testPassedAt)]
      : c.testPassedAt ? ['is-ok', 'checkCircle', 'Testul de 1 leu a trecut. Merge pe previzualizare; pe site o pornești de aici.']
      : ['is-wait', 'clock', 'Cheile sunt bune. Urmează testul de 1 leu, cu un card adevărat.'];
    const last = c.lastNotify ? ' · ultima notificare myPOS ' + mpWhen(c.lastNotify.at) + (c.lastNotify.ok ? ', bună' : ', neverificată (' + c.lastNotify.why + ')') : '';
    // Apple Pay: off for now (api/_lib/pay.js APPLE_PAY); said here only once a payment with it has passed
    const ap = c.walletAt ? ' · Apple Pay: merge, prima plată ' + mpWhen(c.walletAt) : '';
    return '<div class="st-fb-status ' + st[0] + '">' + icon(st[1]) + '<div><b>Plata online pe site</b><span>' + esc(st[2] + last + ap) + '</span></div></div>';
  }
  // where each key is in the myPOS account (mypos.com), under its field
  const CO_HINT = {
    pack: 'Cel mai simplu: un singur text. mypos.com → Stores → magazinul online → Integration → + New Configuration → Custom integration (API checkout) → Private & Public Key. Se arată o singură dată: copiază-l imediat. Cu el, câmpurile de mai jos nu mai trebuie.',
    sid: 'Stores → magazinul online, la informațiile generale.',
    walletNumber: 'Company information, din colțul dreapta sus al contului myPOS.',
    keyIndex: 'Lângă certificat, în Integration (de obicei 1).',
    privateKey: 'Din aceeași configurare (Private & Public Key): cheia privată, tot textul, cu BEGIN și END.',
    myposCert: 'Din aceeași configurare: certificatul public myPOS (nu cheia publică a magazinului).',
  };
  function coForm(c) {
    c = c || {};
    const saved = (v) => (c.saved ? 'salvat ✓ ' + v : '');
    const hint = (k) => '<em class="k-muted" style="display:block;margin-top:5px;font-style:normal;font-size:.76rem;line-height:1.45">' + esc(CO_HINT[k]) + '</em>';
    const inp = (k, ph) => '<label class="k-field"><span>' + CO_LABEL[k] + '</span><input name="' + k + '" type="text" inputmode="numeric" autocomplete="off" data-lpignore="true" data-1p-ignore data-bwignore spellcheck="false" placeholder="' + esc(ph) + '">' + hint(k) + '</label>';
    const area = (k, ph) => '<label class="k-field full"><span>' + CO_LABEL[k] + '</span><textarea name="' + k + '" rows="3" autocomplete="off" spellcheck="false" placeholder="' + esc(ph) + '" style="font-family:ui-monospace,Menlo,monospace;font-size:.78rem"></textarea>' + hint(k) + '</label>';
    return '<details class="st-fb-manual"' + (c.saved || c.provider === 'requests' ? '' : ' open') + '><summary>' + (c.saved ? 'Schimbă cheile magazinului online' : 'Cheile magazinului online (Embedded, când e aprobat)') + '</summary>' +
      '<form class="st-manual" data-mp-co autocomplete="off">' +
        '<div class="k-field"><span>Mod</span>' + K.seg('mode', [['live', 'Live'], ['sandbox', 'Test (sandbox)']], c.sandbox ? 'sandbox' : 'live') + '</div>' +
        area('pack', c.saved ? 'Lasă gol ca să rămână cheile salvate.' : 'eyJzaWQiOi…') +
        '<div class="st-mp-gw-grid">' + inp('sid', saved(c.sid) || '000000000000000') + inp('walletNumber', saved(c.walletNumber) || '40000000000') + inp('keyIndex', c.saved ? 'salvat ✓ ' + c.keyIndex : '1') + '</div>' +
        area('privateKey', c.saved ? 'salvată ✓ Lasă gol ca să rămână.' : '-----BEGIN RSA PRIVATE KEY----- …') +
        area('myposCert', c.saved ? 'salvat ✓' + (c.certTill ? ' valabil până ' + c.certTill : '') + '. Lasă gol ca să rămână.' : '-----BEGIN CERTIFICATE----- …') +
        '<small class="k-muted">În setările magazinului myPOS (Settings): la Approved Links https://www.centrul360.com, moneda RON adăugată. Cheile stau doar pe server; aici nu se mai arată după salvare.</small>' +
        '<div class="st-int-row"><button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Verifică și salvează</button>' +
          (c.saved ? '<button type="button" class="k-btn is-ghost is-sm" data-mp-co-off>Scoate cheile</button>' : '') + '</div></form></details>';
  }
  // The Partners app („Centrul360 checkout”, partners.mypos.com): payment requests until the online store is approved. Six
  // keys, the same kinds as for the balance but of the checkout integration (Remote Payments / Online); stored on the server.
  const RQ_LABEL = { partnerId: 'Partner ID', appId: 'Application ID', clientId: 'Client ID', clientSecret: 'Client Secret', merchantId: 'Merchant Client ID', merchantSecret: 'Merchant Secret' };
  const RQ_PH = { partnerId: 'mps-p-…', appId: 'mps-app-…', clientId: 'client_…', clientSecret: 'secret_…', merchantId: 'cli_…', merchantSecret: 'sec_…' };
  const RQ_HINT = {
    partnerId: 'partners.mypos.com: ID-ul contului de partener, începe cu mps-p-.',
    appId: 'partners.mypos.com → integrarea „Centrul360 checkout”: Application ID, începe cu mps-app-.',
    clientId: 'Aceeași integrare, la credențiale: Client ID, începe cu client_.',
    clientSecret: 'Lângă Client ID: Client Secret, începe cu secret_ (se arată o singură dată când îl generezi).',
    merchantId: 'După ce contul myPOS al clinicii aprobă integrarea: Merchants → clinica → Generate. Începe cu cli_.',
    merchantSecret: 'Împreună cu Merchant Client ID: Merchant Secret, începe cu sec_. Atenție: după 3 încercări greșite myPOS blochează accesul.',
  };
  const RQ_ERR = {
    req_partner: 'myPOS n-a primit cheile integrării (Client ID / Client Secret).', req_merchant: 'myPOS n-a primit cheile clinicii (Merchant Client ID / Merchant Secret). Verifică-le bine: după 3 încercări greșite myPOS blochează accesul.',
    req_denied: 'myPOS nu dă voie integrării la plăți. Trebuie să fie Channel „Remote Payments”, Type „Online”, aprobată de clinică.',
  };
  function rqBlock(c, co) {
    c = c || { saved: false };
    const err = co && co.requestsError;
    const st = !c.saved ? ['is-wait', 'clock', 'Fără chei. Cu ele, plata online merge de acum, pe pagina myPOS, deschisă într-o filă nouă.']
      : err ? ['is-wait', 'alert', 'Oprită: ' + (RQ_ERR[err] || err) + ' Pune cheile din nou mai jos.']
      : co && co.provider === 'embedded' ? ['is-ok', 'checkCircle', co.site === 'requests' ? 'Pornită pe site până pornești magazinul online (după testul lui de 1 leu).' : 'Salvată, de rezervă: acum plătește prin magazinul online (în pagină).']
      : c.demo ? ['is-wait', 'clock', 'Cont demo myPOS: merge doar pe previzualizare (/v2).']
      : c.live ? ['is-ok', 'checkCircle', 'Pornită pe site · testul de 1 leu a trecut ' + mpWhen(c.testPassedAt)]
      : c.testPassedAt ? ['is-ok', 'checkCircle', 'Testul de 1 leu a trecut. Merge pe previzualizare; pe site o pornești de aici.']
      : ['is-wait', 'clock', 'Cheile sunt bune. Urmează testul de 1 leu, cu un card adevărat.'];
    const mine = co && co.provider === 'requests';
    const row = c.saved && !err ? '<div class="st-int-row"><button type="button" class="k-btn is-outline is-sm" data-mp-rq-check>' + icon('refresh') + 'Testează conexiunea</button>' +
      (mine ? '<button type="button" class="k-btn is-outline is-sm" data-mp-co-test>' + icon('card') + (c.testPassedAt ? 'Încă un test de 1 leu' : 'Test 1 leu') + '</button>' : '') +
      (mine && !c.demo && c.testPassedAt ? '<button type="button" class="k-btn ' + (c.live ? 'is-ghost' : 'is-primary') + ' is-sm" data-mp-rq-live="' + (c.live ? '0' : '1') + '">' + (c.live ? 'Oprește pe site' : 'Pornește pe site') + '</button>' : '') + '</div>' : '';
    const hint = (k) => '<em class="k-muted" style="display:block;margin-top:5px;font-style:normal;font-size:.76rem;line-height:1.45">' + esc(RQ_HINT[k]) + '</em>';
    const ph = (k) => (c.saved ? (k === 'partnerId' || k === 'appId' ? c[k] : /Secret/.test(k) ? 'salvat ✓' : 'salvat ✓ ' + (c[k] || '')) : RQ_PH[k]);
    return '<div class="st-fb-status ' + st[0] + '">' + icon(st[1]) + '<div><b>Aplicația de parteneri (până se aprobă magazinul online)</b><span>' + esc(st[2]) + '</span></div></div>' + row +
      '<details class="st-fb-manual"' + (c.saved ? '' : ' open') + '><summary>' + (c.saved ? 'Schimbă cheile aplicației de parteneri' : 'Cheile aplicației de parteneri') + '</summary>' +
      '<form class="st-manual" data-mp-rq autocomplete="off">' +
        '<div class="k-field"><span>Mod</span>' + K.seg('mode', [['live', 'Live'], ['demo', 'Demo']], c.demo ? 'demo' : 'live') + '</div>' +
        '<div class="st-mp-gw-grid">' + Object.keys(RQ_LABEL).map((k) => '<label class="k-field"><span>' + RQ_LABEL[k] + '</span><input name="' + k + '" type="text" autocomplete="off" data-lpignore="true" data-1p-ignore data-bwignore spellcheck="false" placeholder="' + esc(ph(k)) + '">' + hint(k) + '</label>').join('') + '</div>' +
        '<small class="k-muted">Integrarea „Centrul360 checkout” din partners.mypos.com (Channel: Remote Payments, Type: Online). Nu sunt cheile de la „Sold în timp real”: acelea nu pot face plăți. Câmpurile goale păstrează ce e salvat.</small>' +
        '<div class="st-int-row"><button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Verifică și salvează</button>' +
          (c.saved ? '<button type="button" class="k-btn is-ghost is-sm" data-mp-rq-off>Scoate cheile</button>' : '') + '</div></form></details>';
  }
  function rqWire(box) {
    const f = box.querySelector('[data-mp-rq]');
    if (f) f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = K.formValues(f);
      const ms = String(v.merchantSecret || '').replace(/[\s​-‍⁠﻿]/g, '');
      if (ms && !/^sec_/.test(ms) && !(await K.ui().confirm({ title: 'Merchant Secret nu începe cu sec_', message: 'Un secret greșit se numără la cele 3 încercări după care myPOS blochează accesul. Îl trimit oricum?', confirmText: 'Trimite oricum', cancelText: 'Verific întâi' }))) return;
      K.busy(f.querySelector('[type="submit"]'), async () => {
        try { await K.api('/api/portal-mypos', Object.assign({ action: 'requests' }, v)); K.ui().toast('Cheile aplicației de parteneri sunt bune și salvate.', 'success'); loadMypos(box); }
        catch (err) {
          const fl = err.data && err.data.field;
          K.ui().toast(err.code === 'req_format' && fl ? (err.data.same ? 'Merchant Secret e același cu Client Secret. E altă cheie.' : RQ_LABEL[fl] + ' lipsește sau nu arată bine (începe cu ' + RQ_PH[fl].replace('…', '') + ').')
            : (RQ_ERR[err.code] || MP_ERR[err.code] || K.errText(err)) + (err.data && err.data.status ? ' [myPOS ' + err.data.status + (err.data.message ? ': ' + err.data.message : '') + ']' : ''), 'error');
        }
      });
    });
    const ck = box.querySelector('[data-mp-rq-check]');
    if (ck) ck.addEventListener('click', () => K.busy(ck, async () => {
      try { await K.api('/api/portal-mypos', { action: 'requests_check' }); K.ui().toast('Conexiunea merge: myPOS a primit cheile aplicației de parteneri.', 'success'); loadMypos(box); }
      catch (err) { K.ui().toast((RQ_ERR[err.code] || MP_ERR[err.code] || K.errText(err)) + (err.data && err.data.status ? ' [myPOS ' + err.data.status + (err.data.message ? ': ' + err.data.message : '') + ']' : ''), 'error'); loadMypos(box); }
    }));
    const lv = box.querySelector('[data-mp-rq-live]');
    if (lv) lv.addEventListener('click', () => K.busy(lv, async () => {
      try { await K.api('/api/portal-mypos', { action: 'requests_live', on: lv.dataset.mpRqLive === '1' }); K.ui().toast(lv.dataset.mpRqLive === '1' ? 'Plata online e pornită pe site.' : 'Plata online e oprită pe site.', 'success'); loadMypos(box); }
      catch (err) { K.ui().toast(CO_ERR[err.code] || K.errText(err), 'error'); }
    }));
    const off = box.querySelector('[data-mp-rq-off]');
    if (off) off.addEventListener('click', async () => {
      if (!(await K.ui().confirm({ title: 'Scoți cheile aplicației de parteneri?', message: 'Plata online prin pagina myPOS se oprește.', confirmText: 'Scoate', danger: true }))) return;
      try { await K.api('/api/portal-mypos', { action: 'requests_off' }); K.ui().toast('Cheile sunt scoase.', 'success'); loadMypos(box); } catch (err) { mpFail(err); }
    });
  }
  function coRow(c) {
    if (!c || !c.saved) return '';
    if (c.error) return '<div class="st-int-row"><button type="button" class="k-btn is-outline is-sm" data-mp-co-check>' + icon('refresh') + 'Testează conexiunea</button></div>';
    return '<div class="st-int-row">' +
      '<button type="button" class="k-btn is-outline is-sm" data-mp-co-check>' + icon('refresh') + 'Testează conexiunea</button>' +
      (c.provider === 'embedded' ? '<button type="button" class="k-btn is-outline is-sm" data-mp-co-test>' + icon('card') + (c.testPassedAt ? 'Încă un test de 1 leu' : 'Test 1 leu') + '</button>' : '') +
      (!c.sandbox && c.testPassedAt ? '<button type="button" class="k-btn ' + (c.live ? 'is-ghost' : 'is-primary') + ' is-sm" data-mp-co-live="' + (c.live ? '0' : '1') + '">' + (c.live ? 'Oprește pe site' : 'Pornește pe site') + '</button>' : '') +
      (c.waiting ? '<span class="k-muted">' + esc(K.plural(c.waiting, 'plată așteaptă', 'plăți așteaptă') + ' răspunsul myPOS') + '</span>' : '') + '</div>';
  }
  function coWire(box) {
    const cf = box.querySelector('[data-mp-co]');
    if (cf) cf.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = K.formValues(cf);
      K.busy(cf.querySelector('[type="submit"]'), async () => {
        try {
          await K.api('/api/portal-mypos', Object.assign({ action: 'checkout' }, v));
          K.ui().toast('Cheile plății online sunt bune și salvate.', 'success');
          loadMypos(box);
        } catch (err) {
          const f = err.data && err.data.field;
          K.ui().toast(err.code === 'ipc_format' && f ? CO_LABEL[f] + (/privateKey|myposCert/.test(f) ? ' lipsește sau nu e întreg (copiază tot, cu BEGIN și END).' : ' nu arată bine (doar cifre).')
            : f === 'pack' ? 'Configuration Pack nu se poate citi. Copiază-l întreg, așa cum l-a dat myPOS.'
            : (CO_ERR[err.code] || MP_ERR[err.code] || K.errText(err)) + (err.data && err.data.message ? ': ' + err.data.message : ''), 'error');
        }
      });
    });
    const off = box.querySelector('[data-mp-co-off]');
    if (off) off.addEventListener('click', async () => {
      if (!(await K.ui().confirm({ title: 'Scoți cheile plății online?', message: 'Plata online de pe site se oprește. Programările merg mai departe, cu plata în clinică.', confirmText: 'Scoate', danger: true }))) return;
      try { await K.api('/api/portal-mypos', { action: 'checkout_off' }); K.ui().toast('Plata online e oprită.', 'success'); loadMypos(box); } catch (err) { mpFail(err); }
    });
    const ck = box.querySelector('[data-mp-co-check]');
    if (ck) ck.addEventListener('click', () => K.busy(ck, async () => {
      try { await K.api('/api/portal-mypos', { action: 'checkout_check' }); K.ui().toast('Conexiunea merge: myPOS a primit cheile și a răspuns semnat.', 'success'); loadMypos(box); }
      catch (err) { K.ui().toast((CO_ERR[err.code] || MP_ERR[err.code] || K.errText(err)) + (err.data && err.data.message ? ': ' + err.data.message : ''), 'error'); loadMypos(box); }
    }));
    const t = box.querySelector('[data-mp-co-test]');
    if (t) t.addEventListener('click', () => K.busy(t, async () => {
      try { const r = await K.api('/api/portal-mypos', { action: 'checkout_test' }); window.open(r.url, '_blank', 'noopener'); K.ui().toast('Plătește 1 leu în pagina deschisă. Apoi revino aici.', 'success'); }
      catch (err) { K.ui().toast(CO_ERR[err.code] || K.errText(err), 'error'); }
    }));
    const lv = box.querySelector('[data-mp-co-live]');
    if (lv) lv.addEventListener('click', () => K.busy(lv, async () => {
      try { await K.api('/api/portal-mypos', { action: 'checkout_live', on: lv.dataset.mpCoLive === '1' }); K.ui().toast(lv.dataset.mpCoLive === '1' ? 'Plata online e pornită pe site.' : 'Plata online e oprită pe site.', 'success'); loadMypos(box); }
      catch (err) { K.ui().toast(CO_ERR[err.code] || K.errText(err), 'error'); }
    }));
  }
  async function loadMypos(box) {
    if (!box) return;
    let d;
    try { d = await K.api('/api/portal-mypos'); } catch (e) { box.innerHTML = '<span class="k-muted">Nu am putut verifica myPOS.</span>'; return; }
    const errLine = (x) => (x && x.status ? 'myPOS a răspuns ' + x.status + (x.message ? ': ' + x.message : '') : (x && x.message) || 'myPOS n-a răspuns');
    const co = coStatus(d.checkout) + coRow(d.checkout) + coForm(d.checkout) + rqBlock(d.checkout && d.checkout.requests, d.checkout);
    if (!d.connected) {
      box.innerHTML = mpKeysForm(true, false) + co;
    } else {
      const live = d.live && d.live.ok, hist = d.history;
      const devs = d.devices || [];
      box.innerHTML =
        '<div class="st-fb-status ' + (live ? 'is-ok' : 'is-wait') + '">' + icon(live ? 'checkCircle' : 'alert') + '<div><b>Plăți în timp real</b><span>' +
          (live ? (d.lastHook && d.lastHook.ok && d.lastHook.amount ? 'Ultima: ' + esc(K.lei(d.lastHook.amount)) + ' · ' + esc(mpWhen(d.lastHook.at)) : 'Pornite. Prima plată pe POS apare aici.') : esc('Nu s-au putut porni. ' + errLine(d.live))) + '</span></div></div>' +
        '<div class="st-fb-status ' + (hist && hist.ok ? 'is-ok' : 'is-wait') + '">' + icon(hist && hist.ok ? 'checkCircle' : hist ? 'alert' : 'clock') + '<div><b>Istoricul plăților</b><span>' +
          (hist && hist.ok ? 'Citit ' + esc(mpWhen(d.syncedAt || hist.at)) + (d.lastPayment ? ' · ultima plată ' + esc(K.lei(d.lastPayment.amount)) + ', ' + esc(mpWhen(d.lastPayment.at)) : '') : hist ? esc('Nu s-a putut citi. ' + errLine(hist)) : 'Încă necitit.') + '</span></div></div>' +
        gwStatus(d.gateway) +
        (devs.length ? '<div class="st-mp-devs">' + devs.map((x) => '<label class="st-mp-dev"><span class="st-mp-dev-ic">' + icon('card') + '</span><span class="st-mp-dev-txt"><b>' + esc(x.model || 'POS') + '</b><small>TID ' + esc(x.tid) + '</small></span>' +
          '<select data-mp-city="' + esc(x.tid) + '">' + K.options([['', 'Orașul'], ['Timișoara', 'Timișoara'], ['Arad', 'Arad']], x.city || '') + '</select></label>').join('') + '</div>'
          : '<p class="k-muted st-mp-none">' + (d.devicesHealth && !d.devicesHealth.ok ? esc('Nu am putut citi aparatele. ' + errLine(d.devicesHealth)) : 'Niciun aparat POS găsit în cont.') + '</p>') +
        '<div class="st-int-row"><span class="k-tag is-good">' + icon('check') + 'Conectat</span><span class="k-muted st-mp-id">ID ' + esc(d.clientId) + '</span><span class="k-grow"></span>' +
          '<button type="button" class="k-btn is-ghost is-sm" data-mp-sync>' + icon('refresh') + 'Citește acum</button>' +
          '<button type="button" class="k-btn is-outline is-sm" data-goto="incasari">Încasări' + icon('arrow') + '</button></div>' +
        gwForm(d.gateway) +
        co +
        mpKeysForm(false, true) +
        '<button type="button" class="k-btn is-ghost is-sm st-mp-off" data-mp-off>Deconectează myPOS</button>';
    }
    coWire(box); rqWire(box);
    const f = box.querySelector('[data-mp-connect]');
    if (f) f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = K.formValues(f);
      const btn = f.querySelector('[type="submit"]');
      K.busy(btn, async () => {
        try {
          await K.api('/api/portal-mypos', { action: 'connect', clientId: v.clientId, clientSecret: v.clientSecret });
          f.reset();
          K.ui().toast('myPOS e conectat.', 'success');
          loadMypos(box);
        } catch (err) { mpFail(err); }
      });
    });
    const gf = box.querySelector('[data-mp-gw]');
    if (gf) gf.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = K.formValues(gf);
      const ms = String(v.merchantSecret || '').replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, '');
      if (ms && !/^sec_/.test(ms) && !(await K.ui().confirm({ title: 'Merchant Secret nu începe cu sec_', message: 'myPOS dă secretul clinicii cu sec_ la început (începe cu: ' + ms.slice(0, 7) + '…). Un secret greșit se numără la cele 3 încercări după care myPOS blochează accesul. Îl trimit oricum?', confirmText: 'Trimite oricum', cancelText: 'Verific întâi' }))) return;
      K.busy(gf.querySelector('[type="submit"]'), async () => {
        try {
          await K.api('/api/portal-mypos', Object.assign({ action: 'gateway' }, v));
          K.ui().toast('Gata: soldul vine direct din contul myPOS.', 'success');
          loadMypos(box);
        } catch (err) {
          const f = err.data && err.data.field;
          K.ui().toast(err.code === 'gw_format' && f ? (err.data.same ? 'Merchant Secret e același cu Partner Secret. E altă cheie: o iei din Merchants → Generate sau Regenerate.' : /Secret/.test(f) ? GW_LABEL[f] + ' lipsește.' : GW_LABEL[f] + ' nu arată bine (începe cu ' + GW_HINT[f].replace('…', '') + ').') : (GW_ERR[err.code] || MP_ERR[err.code] || K.errText(err)) + (err.data && err.data.status ? ' [myPOS ' + err.data.status + (err.data.message ? ' · ' + err.data.message : '') + ']' : ''), 'error');
        }
      });
    });
    const go = box.querySelector('[data-mp-gw-off]');
    if (go) go.addEventListener('click', async () => {
      if (!(await K.ui().confirm({ title: 'Scoți cheile pentru sold?', message: 'Soldul se citește din nou din extrasul zilnic.', confirmText: 'Scoate', danger: true }))) return;
      try { await K.api('/api/portal-mypos', { action: 'gateway_off' }); K.ui().toast('Cheile pentru sold sunt scoase.', 'success'); loadMypos(box); } catch (err) { mpFail(err); }
    });
    box.querySelectorAll('[data-mp-city]').forEach((s) => s.addEventListener('change', async () => {
      try { await K.api('/api/portal-mypos', { action: 'device', tid: s.dataset.mpCity, city: s.value }); K.ui().toast(s.value ? 'Aparatul e în ' + s.value + '.' : 'Orașul aparatului e scos.', 'success'); }
      catch (err) { mpFail(err); loadMypos(box); }
    }));
    const sy = box.querySelector('[data-mp-sync]');
    if (sy) sy.addEventListener('click', () => K.busy(sy, async () => {
      try { const r = await K.api('/api/portal-mypos', { action: 'sync' }); K.ui().toast(r.added ? K.plural(r.added, 'plată nouă', 'plăți noi') + ' de pe POS.' : 'Nicio plată nouă.', 'success'); loadMypos(box); }
      catch (err) { mpFail(err); loadMypos(box); }
    }));
    const off = box.querySelector('[data-mp-off]');
    if (off) off.addEventListener('click', async () => {
      if (!(await K.ui().confirm({ title: 'Deconectezi myPOS?', message: 'Plățile de pe POS nu mai vin în portal până îl conectezi la loc. Cele citite rămân.', confirmText: 'Deconectează', danger: true }))) return;
      try { await K.api('/api/portal-mypos', { action: 'disconnect' }); K.ui().toast('myPOS e deconectat.', 'success'); loadMypos(box); } catch (err) { mpFail(err); }
    });
    box.querySelectorAll('[data-goto]').forEach((x) => x.addEventListener('click', () => K.go(x.dataset.goto)));
  }

  // Facebook: one button logs in with Facebook (Meta's own window); back here, the admin picks the
  // clinic's Page (an account can manage several, e.g. the salon's too) and the ad account, which
  // can also be typed by hand when Facebook doesn't list it.
  // the ads (Admin → Reclame, "Publică pe Meta") use their own token; it can be replaced here
  // without touching the Page and the leads. A System User token never expires.
  function adsState(a) {
    a = a || { set: false };
    const days = a.expiresAt ? Math.round((a.expiresAt - Date.now()) / 86400e3) : null;
    const st = !a.set ? ['is-wait', 'alert', 'Lipsește tokenul pentru reclame. Lipește-l mai jos.']
      : a.valid === false ? ['is-wait', 'alert', 'Tokenul pentru reclame a expirat. Lipește unul nou mai jos.']
      : a.publish === false ? ['is-wait', 'alert', 'Tokenul n-are permisiunea ads_management. Lipește unul care o are.']
      : a.valid == null ? ['is-wait', 'clock', 'Token salvat; Meta nu l-a putut verifica acum.']
      : days != null && days < 14 ? ['is-wait', 'clock', 'Tokenul pentru reclame expiră ' + (days <= 0 ? 'azi' : 'în ' + K.plural(days, 'zi', 'zile')) + '. Apasă „Reconectează” sau lipește un token de utilizator de sistem (nu expiră).']
      : ['is-ok', 'checkCircle', 'Merge' + (a.expiresAt ? ' · expiră ' + (days <= 0 ? 'azi' : 'în ' + K.plural(days, 'zi', 'zile')) : ' · nu expiră')];
    return { a, st, needs: st[0] !== 'is-ok' || (days != null && days < 14) };
  }
  function adsStatus(x) {
    const { st } = adsState(x);
    return '<div class="st-fb-status st-fb-ads ' + st[0] + '">' + icon(st[1]) + '<div><b>Reclame</b><span>' + esc(st[2]) + '</span></div>' +
      (st[0] === 'is-ok' ? '<button type="button" class="k-btn is-ghost is-sm" data-goto="reclame">Deschide' + icon('arrow') + '</button>' : '') + '</div>';
  }
  // the clinic's Instagram and Facebook messages in Mesaje: on, or the two steps that turn them on
  function socialStatus(x) {
    if (!x) return '';
    if (x.ready) return '<div class="st-fb-status is-ok">' + icon('checkCircle') + '<div><b>Instagram și Facebook în Mesaje</b><span>' + esc((x.account ? '@' + x.account + ' · ' : '') + 'mesajele intră automat') + '</span></div>' +
      '<button type="button" class="k-btn is-ghost is-sm" data-goto="mesaje">Deschide' + icon('arrow') + '</button></div>';
    return '<div class="st-fb-status is-wait">' + icon('clock') + '<div><b>Mesajele de pe Instagram și Facebook: nu încă</b><span>1. În aplicația Instagram: Setări → Mesaje și răspunsuri la story → Controlul mesajelor → Instrumente conectate → Permite accesul la mesaje. ' +
      '2. Apasă Conectează și bifează tot ce cere Facebook.</span></div>' +
      '<a class="k-btn is-primary is-sm" href="/api/fb-oauth-start?scopes=1">' + icon('facebook') + 'Conectează</a></div>';
  }
  // the answers to the comments on posts and ads (api/portal-comments.js): the switch, what is missing, the last 50
  const CM_STATE = { new: ['', 'în lucru'], replied: ['is-good', 'răspuns'], skipped: ['is-warn', 'fără răspuns'], error: ['is-bad', 'eroare'], dm: ['is-good', 'mesaj privat'] };
  function commentsBox(x) {
    const miss = x && x.missing && x.missing.length;
    return '<details class="st-fb-manual st-cm" data-cm' + (miss ? ' open' : '') + '><summary>Comentarii' + (miss ? ' · lipsesc permisiuni' : '') + '</summary><div data-cm-body><div class="k-skel" style="height:58px"></div></div></details>';
  }
  function cmPaint(el, d) {
    const st = d.status || {};
    const miss = (st.missing || []).length ? '<p class="st-cm-miss">' + icon('alert') + 'Lipsesc permisiunile: ' + st.missing.map(esc).join(', ') + ' <a class="k-btn is-ghost is-sm" href="/api/fb-oauth-start?scopes=1">' + icon('facebook') + 'Reconectează</a></p>'
      : st.error ? '' : !st.feed || !st.igComments ? '<p class="st-cm-miss">' + icon('alert') + 'Nu vin încă: ' + [!st.feed ? 'Facebook' : '', !st.igComments ? 'Instagram' : ''].filter(Boolean).join(', ') + ' <a class="k-btn is-ghost is-sm" href="/api/fb-oauth-start?scopes=1">' + icon('facebook') + 'Reconectează</a></p>' : '';
    const rows = (d.comments || []).map((c) => {
      const s = CM_STATE[c.state] || CM_STATE.new;
      const act = c.state !== 'replied' && c.state !== 'dm' ? '<span class="st-cm-act"><button type="button" class="k-btn is-ghost is-sm" data-cm-retry="' + esc(c.id) + '">' + icon('refresh') + 'Răspunde</button>' +
        (c.state !== 'skipped' ? '<button type="button" class="k-btn is-ghost is-sm" data-cm-skip="' + esc(c.id) + '">Nu răspunde</button>' : '') + '</span>' : '';
      return '<div class="st-cm-row"><div class="st-cm-top"><span class="k-tag">' + (c.channel === 'ig' ? 'IG' : 'FB') + '</span><b>' + esc(c.name || 'Anonim') + '</b><span class="k-tag ' + s[0] + '">' + s[1] + '</span>' +
        '<span class="k-muted">' + esc(K.ago(c.at)) + '</span>' + (c.link ? '<a class="st-cm-link" href="' + esc(c.link) + '" target="_blank" rel="noopener">Postarea' + icon('arrow') + '</a>' : '') + '</div>' +
        '<p class="st-cm-text">' + esc(c.text || 'fără text') + '</p>' +
        (c.reply && (c.state === 'replied' || c.state === 'dm') ? '<p class="st-cm-reply">' + esc(c.reply) + '</p>' + (c.state === 'dm' && c.why ? '<p class="st-cm-why">' + esc(c.why) + '</p>' : '') : c.why ? '<p class="st-cm-why">' + esc(c.why) + '</p>' : '') + act + '</div>';
    }).join('');
    el.innerHTML = '<label class="k-switch st-cm-sw"><input type="checkbox" data-cm-on' + (d.on ? ' checked' : '') + '><i></i><span>Răspunde automat la comentarii</span></label>' + miss +
      (rows || '<p class="k-muted">Niciun comentariu încă.</p>');
  }
  function bindComments(box) {
    const det = box.querySelector('[data-cm]');
    if (!det) return;
    const body = det.querySelector('[data-cm-body]');
    const load = async (p) => { try { cmPaint(body, await p); } catch (err) { body.innerHTML = '<p class="k-muted">' + esc(K.errText(err)) + '</p>'; } };
    let loaded = false;
    const show = () => { if (det.open && !loaded) { loaded = true; load(K.api('/api/portal-comments')); } };
    det.addEventListener('toggle', show);
    show();
    body.addEventListener('change', (e) => {
      const sw = e.target.closest('[data-cm-on]');
      if (sw) load(K.api('/api/portal-comments', { action: 'toggle', on: sw.checked }));
    });
    body.addEventListener('click', (e) => {
      const r = e.target.closest('[data-cm-retry]'), k = e.target.closest('[data-cm-skip]');
      if (r) K.busy(r, () => load(K.api('/api/portal-comments', { action: 'retry', id: r.dataset.cmRetry }).then((x) => { if (x.result === 'replied' || x.result === 'dm') K.ui().toast(x.result === 'dm' ? 'Gata, i-am scris în privat.' : 'Gata, i-am răspuns.', 'success'); else K.ui().toast(x.result === 'skipped' ? 'Nu i-am răspuns public: vezi motivul.' : x.result === 'limit' ? 'Limita de 30 de răspunsuri pe oră: revine singur.' : 'N-a mers: vezi motivul.', 'error'); return x; })));
      if (k) K.busy(k, () => load(K.api('/api/portal-comments', { action: 'skip', id: k.dataset.cmSkip })));
    });
  }
  function adsToken(x) {
    const { a, needs } = adsState(x);
    return '<details class="st-fb-manual"' + (needs ? ' open' : '') + '><summary>' + (a.set ? 'Schimbă tokenul pentru reclame' : 'Lipește tokenul pentru reclame') + '</summary>' +
        '<form class="st-manual" data-adstoken><textarea name="t" rows="3" placeholder="Token de System User (nu expiră) sau User Access Token cu ads_management" autocomplete="off"></textarea>' +
        '<small class="k-muted">Din Graph API Explorer: aplicația Centrul360 ADMIN, cu ads_management, ads_read, business_management, pages_show_list, pages_read_engagement, leads_retrieval. Portalul îl face de 60 de zile. Unul de System User nu expiră deloc.</small>' +
        '<button type="submit" class="k-btn is-primary is-sm">Salvează tokenul</button></form></details>';
  }
  // Every Facebook form filled in, newest first: who, when exactly (the moment it was sent on
  // Facebook), the procedure and the city. A client who filled in twice shows twice.
  function fbEntries(leads) {
    const out = [];
    (leads || []).forEach((l) => {
      const forms = Array.isArray(l.forms) ? l.forms : [];
      if (forms.length) forms.forEach((f) => out.push({ id: l.id, name: l.name, at: f.sentAt || f.at || l.createdAt, proc: l.interest || f.name || '', city: l.location || '', form: f.name || '', ad: f.ad || '' }));
      else if (l.source === 'facebook') out.push({ id: l.id, name: l.name, at: l.createdAt, proc: l.interest || '', city: l.location || '', form: '', ad: '' });
    });
    return out.filter((x) => Number.isFinite(Date.parse(x.at))).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  }
  const hhmm = (ts) => { const d = new Date(ts); return K.pad(d.getHours()) + ':' + K.pad(d.getMinutes()); };
  const dayOf = (ts) => K.iso(new Date(ts));
  // "azi, 14:32" · "ieri, 09:05" · "12 oct, 18:40"
  const when = (ts) => { const r = K.relDay(dayOf(ts)); return (r === 'Azi' ? 'azi' : r === 'Ieri' ? 'ieri' : K.dateShort(dayOf(ts))) + ', ' + hhmm(ts); };
  const openLead = (id) => { K.go('pipeline'); setTimeout(() => window.C360Pipeline && window.C360Pipeline.openLead(id), 400); };
  const entryLine = (x) => [x.proc, x.city].filter(Boolean).map(esc).join(' · ');

  async function fillFbLeads(box) {
    const list = box.querySelector('[data-fb-leads]');
    let all;
    try { all = fbEntries((await K.leads(true)).leads); }
    catch (e) { list.innerHTML = '<p class="k-muted">Nu am putut citi leadurile. Apasă „Verifică acum”.</p>'; return; }
    if (!all.length) { list.innerHTML = '<p class="k-muted">Încă niciunul. Un lead apare aici în cel mult un minut după ce cineva completează un formular.</p>'; return; }
    list.innerHTML = all.slice(0, 2).map((x) => '<button type="button" class="st-fb-logrow is-lead" data-lead="' + esc(x.id) + '"><span>' + esc(when(x.at)) + '</span><em><b>' + esc(x.name) + '</b>' + (entryLine(x) ? ' · ' + entryLine(x) : '') + '</em></button>').join('') +
      (all.length > 2 ? '<button type="button" class="k-btn is-ghost is-sm st-fb-more" data-fb-all>Vezi toate (' + all.length + ')' + icon('arrow') + '</button>' : '');
    list.querySelectorAll('[data-lead]').forEach((b) => b.addEventListener('click', () => openLead(b.dataset.lead)));
    const more = list.querySelector('[data-fb-all]');
    if (more) more.addEventListener('click', () => allFbLeads(all));
  }

  // All of them, by day, with the exact hour; a tap opens the lead in Pipeline.
  function allFbLeads(all) {
    let q = '';
    const paint = (el) => {
      const f = K.norm(q);
      const rows = f ? all.filter((x) => K.norm(x.name + ' ' + x.proc + ' ' + x.city + ' ' + x.form).includes(f)) : all;
      let day = '';
      el.querySelector('[data-rows]').innerHTML = rows.length ? rows.map((x) => {
        const d = dayOf(x.at);
        const head = d !== day ? '<div class="st-fbl-day">' + esc(K.relDay(d)) + (K.relDay(d) === 'Azi' || K.relDay(d) === 'Ieri' ? ', ' + esc(K.dateShort(d)) : '') + '</div>' : '';
        day = d;
        return head + '<button type="button" class="st-fbl-row" data-lead="' + esc(x.id) + '"><span class="st-fbl-time">' + esc(hhmm(x.at)) + '</span>' +
          '<span class="st-fbl-main"><b>' + esc(x.name) + '</b><small>' + (entryLine(x) || 'procedură necunoscută') + (x.ad ? ' · reclama ' + esc(x.ad) : '') + '</small></span>' + icon('right') + '</button>';
      }).join('') : K.empty('search', 'Niciun lead găsit', 'Caută după nume, procedură sau oraș.');
    };
    const dr = K.drawer({
      title: 'Leaduri din Facebook', icon: 'facebook', width: 560,
      subtitle: K.plural(all.length, 'formular completat', 'formulare completate') + ', cu ora exactă la care a fost trimis.',
      body: '<label class="st-fbl-search">' + icon('search') + '<input type="search" data-q placeholder="Caută după nume, procedură sau oraș…" autocomplete="off"></label><div class="st-fbl-list" data-rows></div>',
      onMount(el) {
        paint(el);
        el.querySelector('[data-q]').addEventListener('input', (e) => { q = e.target.value; paint(el); });
        el.querySelector('[data-rows]').addEventListener('click', (e) => { const b = e.target.closest('[data-lead]'); if (b) { dr.close(); openLead(b.dataset.lead); } });
      },
    });
  }

  const FB_ERR = { login_expired: 'Logarea a expirat. Apasă din nou „Conectează cu Facebook”.', page_not_found: 'Pagina nu mai e disponibilă. Loghează-te din nou.',
    subscribe_failed: 'Facebook n-a permis primirea leadurilor pe Pagina asta: lipsește permisiunea pages_manage_metadata sau nu ești admin pe Pagină. Folosește „Conectare cu token”.', invalid_ad_account: 'ID-ul contului de reclame are doar cifre (ex. 1234567890 sau act_1234567890).',
    token_invalid: 'Tokenul nu e valid sau a expirat.', no_ads_management: 'Tokenul n-are permisiunea ads_management. Generează-l din nou cu ea bifată.',
    ad_account_unreachable: 'Cu tokenul ăsta nu se deschide contul de reclame ales. Atribuie contul utilizatorului (sau alege alt cont în Setări conexiune).', no_pages: 'Contul ăsta de Facebook nu administrează nicio Pagină.',
    invalid_app_id: 'App ID are doar cifre.', invalid_app_secret: 'App secret are litere și cifre (32 de caractere), copiază-l din nou.', invalid_config_id: 'Configuration ID are doar cifre.', missing_app_secret: 'Lipește și App secret pentru aplicația asta.' };
  const adOptions = (list, sel) => K.options([['', 'Niciunul încă']].concat((list || []).map((a) => [a.id, a.name + (a.business ? ' · ' + a.business : '')])).concat([['__manual', 'Nu e în listă, scriu ID-ul']]), sel);
  const adManual = '<input data-ad-manual hidden placeholder="ID cont de reclame, ex. 1234567890" inputmode="numeric" maxlength="24">';
  function bindAdSelect(root) {
    const sel = root.querySelector('[data-ad]'), man = root.querySelector('[data-ad-manual]');
    if (sel && man) sel.addEventListener('change', () => { man.hidden = sel.value !== '__manual'; if (!man.hidden) man.focus(); });
  }
  const adValue = (root) => { const sel = root.querySelector('[data-ad]'); return sel && sel.value === '__manual' ? root.querySelector('[data-ad-manual]').value.trim() : (sel ? sel.value : ''); };

  // The Meta app the portal uses (App ID + secret + the "Facebook Login for Business" configuration),
  // pasted here instead of in Vercel, and the two webhook values to paste back in Meta.
  function appHtml(app, open) {
    const copy = (label, val) => '<div class="st-fb-copy"><span>' + esc(label) + '</span><code>' + esc(val || '-') + '</code>' + (val ? '<button type="button" class="k-btn is-ghost is-sm" data-copy="' + esc(val) + '">' + icon('copy') + 'Copiază</button>' : '') + '</div>';
    return '<details class="st-fb-app"' + (open ? ' open' : '') + '><summary>' + icon('key') + '<b>Aplicația Meta</b><span class="k-muted">' + (app.appId ? 'ID ' + esc(app.appId) + (app.fromPortal ? '' : ' (din Cloudflare)') : 'nesetată') + '</span></summary>' +
      '<form class="st-fb-appform" data-fb-app autocomplete="off">' +
        '<label class="k-field full"><span>App ID</span><input name="appId" inputmode="numeric" value="' + esc(app.appId || '') + '" placeholder="ex. 2177971149814780"></label>' +
        '<label class="k-field full"><span>App secret</span><input name="appSecret" type="password" autocomplete="new-password" placeholder="' + (app.hasSecret && app.fromPortal ? 'salvat, lasă gol ca să rămână' : 'din App settings → Basic → App secret → Show') + '"></label>' +
        '<label class="k-field full"><span>Configuration ID (Facebook Login for Business)</span><input name="configId" inputmode="numeric" value="' + esc(app.configId || '') + '" placeholder="din Facebook Login for Business → Configurations"></label>' +
        '<button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Salvează aplicația</button></form>' +
      '<div class="st-fb-copies"><p class="k-muted">De pus în Meta:</p>' +
        copy('Valid OAuth Redirect URI', app.redirectUri) +
        copy('Webhooks → Callback URL', app.webhookUrl) +
        copy('Webhooks → Verify token', app.verifyToken) + '</div></details>';
  }
  function bindApp(root, reload) {
    const f = root.querySelector('[data-fb-app]');
    if (!f) return;
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = K.formValues(f);
      try {
        await K.api('/api/fb-connection-status', { action: 'app', appId: v.appId, appSecret: v.appSecret, configId: v.configId });
        K.ui().toast('Aplicația Meta e salvată. Acum apasă „Conectează cu Facebook”.', 'success');
        reload();
      } catch (err) { K.ui().toast(FB_ERR[err.code] || K.errText(err), 'error'); }
    });
    root.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.dataset.copy); K.ui().toast('Copiat.', 'success'); } catch (x) { K.ui().toast('Selectează textul și copiază-l de mână.', 'error'); }
    }));
  }

  async function loadFb(box) {
    let d;
    try { d = await K.api('/api/fb-connection-status'); } catch (e) { box.innerHTML = '<span class="k-muted">Nu am putut verifica starea conexiunii.</span>'; return; }
    const addApp = () => { (box.querySelector('[data-app-slot]') || box).insertAdjacentHTML('beforeend', appHtml(d.app || {}, false)); bindApp(box, () => loadFb(box)); };
    if (d.notConfigured) {
      box.innerHTML = '<p class="k-muted st-fb-intro">Pune aici datele aplicației Meta (developers.facebook.com), apoi apare butonul de logare.</p>' + appHtml(d.app || {}, true);
      bindApp(box, () => loadFb(box));
      return;
    }
    const fail = (err) => K.ui().toast(FB_ERR[err.code] || K.errText(err), 'error');

    // several Pages after the login: pick the clinic's
    if (d.pending && d.pending.pages.length) {
      const p = d.pending;
      // the clinic's Page / ad account picked in advance when the names say so
      const guessPage = (p.pages.find((x) => /centrul|360/i.test(x.name)) || (p.pages.length === 1 ? p.pages[0] : {})).id;
      const guessAd = (p.adAccounts.find((x) => /centru/i.test(x.name)) || (p.adAccounts.length === 1 ? p.adAccounts[0] : {})).id || '';
      box.innerHTML = '<div class="st-fb-pick"><b>Alege Pagina clinicii</b><span class="k-muted">Contul tău administrează ' + K.plural(p.pages.length, 'Pagină', 'Pagini') + '. Leadurile vin doar din cea aleasă.</span>' +
        '<div class="st-fb-pages">' + p.pages.map((x, i) => '<label class="st-fb-page"><input type="radio" name="fbpage" value="' + esc(x.id) + '"' + (x.id === guessPage ? ' checked' : '') + '><span>' + icon('facebook') + esc(x.name) + '</span></label>').join('') + '</div>' +
        '<label class="k-field full"><span>Cont de reclame (pentru publicarea reclamelor, mai târziu)</span><select data-ad>' + adOptions(p.adAccounts, guessAd) + '</select>' + adManual + '</label>' +
        '<div class="st-int-row"><button type="button" class="k-btn is-primary is-sm" data-fb-choose>' + icon('check') + 'Conectează Pagina aleasă</button></div></div>';
      bindAdSelect(box);
      addApp();
      box.querySelector('[data-fb-choose]').addEventListener('click', (e) => K.busy(e.currentTarget, async () => {
        const pageId = (box.querySelector('input[name=fbpage]:checked') || {}).value;
        if (!pageId) { K.ui().toast('Alege Pagina clinicii.', 'error'); return; }
        const manual = box.querySelector('[data-ad]').value === '__manual';
        const ad = adValue(box);
        try {
          let r = await K.api('/api/fb-connection-status', { action: 'choose', pageId, adAccountId: manual ? '' : ad });
          if (manual && ad) r = await K.api('/api/fb-connection-status', { action: 'ad_account', adAccountId: ad });
          K.ui().toast('Conectat la ' + (r.pageName || 'Pagină') + '. Leadurile noi intră singure.', 'success');
          loadFb(box);
        } catch (err) { fail(err); }
      }));
      return;
    }

    if (d.connected) {
      const many = (d.pages || []).length > 1;
      const sub = d.subscription || {}, poll = d.poll || {};
      const live = poll.at && poll.ok !== false;
      // What matters at a glance: the green confirmations (leads, ads), then the last leads. Everything
      // about the connection itself (ad account, Page, the Meta app, technical checks) is folded below.
      box.innerHTML =
        '<div class="st-fb-status ' + (live ? 'is-ok' : 'is-wait') + '">' + icon(live ? 'checkCircle' : 'clock') +
          '<div><b>Conectat la ' + esc(d.pageName || 'Pagină') + '</b><span>' + (live ? 'Leadurile intră automat · verificat ' + esc(K.ago(poll.at))
            : poll.at ? 'Ultima verificare n-a mers, se reîncearcă singur.' : 'Prima verificare se face în cel mult un minut.') + '</span></div></div>' +
        adsStatus(d.ads) + socialStatus(d.social) + commentsBox(d.social && d.social.comments) +
        '<div class="st-fb-log"><div class="st-fb-log-head"><b>Ultimele leaduri</b><button type="button" class="k-btn is-ghost is-sm" data-fb-pollnow>' + icon('refresh') + 'Verifică acum</button></div>' +
          '<div data-fb-leads><div class="k-skel" style="height:58px"></div></div></div>' +
        adsToken(d.ads) +
        '<details class="st-fb-settings"><summary>' + icon('sliders') + 'Setări conexiune</summary>' +
          '<div class="st-fb-ad"><span class="k-muted">Cont de reclame:</span> <b>' + esc(d.adAccountName || 'neales') + '</b> <button type="button" class="k-btn is-ghost is-sm" data-fb-adedit>' + icon('pen') + 'Schimbă</button></div>' +
          '<form class="st-fb-adform" data-fb-adform hidden><select data-ad>' + adOptions(d.adAccounts, d.adAccountId) + '</select>' + adManual + '<button type="submit" class="k-btn is-primary is-sm">Salvează</button></form>' +
          '<div class="st-int-row">' + (many ? '<button type="button" class="k-btn is-outline is-sm" data-fb-repick>' + icon('refresh') + 'Altă Pagină</button>' : '') +
            '<a class="k-btn is-outline is-sm" href="/api/fb-oauth-start">' + icon('facebook') + 'Reconectează</a><button type="button" class="k-btn is-danger is-sm" data-fbx>Deconectează</button></div>' +
          (many ? '<div class="st-fb-pages" data-fb-pages hidden>' + d.pages.map((x) => '<button type="button" class="st-fb-page' + (x.id === d.pageId ? ' is-on' : '') + '" data-page="' + esc(x.id) + '">' + icon('facebook') + esc(x.name) + '</button>').join('') + '</div>' : '') +
          '<div class="st-fb-tech">' +
            '<p class="k-muted">Pagina ' + esc(d.pageName || '') + ' · ID ' + esc(d.pageId || '') + (poll.error ? '<br>Ultima verificare: ' + esc(poll.error) : '') + '</p>' +
            '<p class="k-muted">Webhook (leadurile anunțate pe loc): ' + (sub.ok ? 'activ' : 'inactiv') + '. Fără el, leadurile vin prin verificarea formularelor, la fiecare minut.</p>' +
            '<div class="st-fb-tech-actions">' + (sub.ok ? '' : '<button type="button" class="k-btn is-outline is-sm" data-fb-resub>' + icon('refresh') + 'Abonează Pagina</button>') +
              '<button type="button" class="k-btn is-outline is-sm" data-fb-read>' + icon('search') + 'Verifică citirea leadurilor</button></div><div data-fb-read-out></div>' +
            ((d.deliveries || []).length ? '<div class="st-fb-log is-tech">' + d.deliveries.map((x) => '<div class="st-fb-logrow"><span>' + esc(K.ago(x.at)) + '</span><em>' + esc(x.text) + '</em></div>').join('') + '</div>' : '') +
          '</div>' +
          '<div data-app-slot></div>' +
        '</details>';
      box.querySelectorAll('[data-goto]').forEach((x) => x.addEventListener('click', () => K.go(x.dataset.goto)));
      fillFbLeads(box);
      bindComments(box);
      bindAdSelect(box);
      addApp();
      box.querySelector('[data-fb-adedit]').addEventListener('click', () => { const f = box.querySelector('[data-fb-adform]'); f.hidden = !f.hidden; });
      const at = box.querySelector('[data-adstoken]');
      at.addEventListener('submit', (e) => {
        e.preventDefault();
        const tok = at.t.value.trim(); if (!tok) return;
        K.busy(at.querySelector('button'), async () => {
          try {
            const r = await K.api('/api/fb-connection-status', { action: 'ads_token', token: tok });
            at.t.value = '';
            K.ui().toast(r.ads && r.ads.expiresAt ? 'Salvat. Reclamele merg (tokenul expiră în ' + K.plural(Math.round((r.ads.expiresAt - Date.now()) / 86400e3), 'zi', 'zile') + ').' : 'Salvat. Reclamele merg, tokenul nu expiră.', 'success');
            loadFb(box);
          } catch (err) { fail(err); }
        });
      });
      const pn = box.querySelector('[data-fb-pollnow]');
      pn.addEventListener('click', () => K.busy(pn, async () => {
        try {
          const t = await K.api('/api/fb-connection-status', { action: 'poll_now' });
          const lf = t.poll && t.poll.lastFailure;
          const freshFail = lf && Date.now() - Date.parse(lf.at) < 60e3;
          if (t.read) K.ui().toast(t.read === 1 ? 'A intrat un lead nou. Îl găsești în Pipeline.' : 'Au intrat ' + t.read + ' leaduri noi. Le găsești în Pipeline.', 'success');
          else if (freshFail) K.ui().toast('Un lead n-a putut fi salvat: ' + lf.text, 'error');
          else if (t.poll && t.poll.ok === false) K.ui().toast('Facebook n-a răspuns: ' + (t.poll.error || 'eroare'), 'error');
          else K.ui().toast('Niciun lead nou acum.', 'success');
          loadFb(box);
        } catch (err) { K.ui().toast(K.errText(err), 'error'); }
      }));
      const rd = box.querySelector('[data-fb-read]');
      rd.addEventListener('click', () => K.busy(rd, async () => {
        const out = box.querySelector('[data-fb-read-out]');
        try {
          const t = await K.api('/api/fb-connection-status', { action: 'test_read' });
          out.className = 'st-fb-readout';
          out.textContent = (t.ok ? 'Merge. ' : 'Facebook refuză' + (t.step === 'forms' ? ' lista de formulare: ' : ' leadurile' + (t.form ? ' din „' + t.form + '”' : '') + ': ')) + t.message;
        } catch (err) { out.className = 'st-fb-readout'; out.textContent = K.errText(err); }
      }));
      const rs = box.querySelector('[data-fb-resub]');
      if (rs) rs.addEventListener('click', () => K.busy(rs, async () => {
        try { await K.api('/api/fb-connection-status', { action: 'resubscribe' }); K.ui().toast('Gata, Pagina trimite acum leadurile la portal.', 'success'); loadFb(box); }
        catch (err) { K.ui().toast('Facebook a refuzat abonarea' + (err.data && err.data.message ? ': ' + err.data.message : '') + '. Încearcă „Conectare cu token”.', 'error'); }
      }));
      box.querySelector('[data-fb-adform]').addEventListener('submit', async (e) => {
        e.preventDefault();
        try { await K.api('/api/fb-connection-status', { action: 'ad_account', adAccountId: adValue(box) }); K.ui().toast('Contul de reclame e salvat.', 'success'); loadFb(box); } catch (err) { fail(err); }
      });
      const rp = box.querySelector('[data-fb-repick]');
      if (rp) rp.addEventListener('click', () => { const l = box.querySelector('[data-fb-pages]'); l.hidden = !l.hidden; });
      box.querySelectorAll('[data-page]').forEach((b) => b.addEventListener('click', () => K.busy(b, async () => {
        try { await K.api('/api/fb-connection-status', { action: 'choose', pageId: b.dataset.page, adAccountId: d.adAccountId }); K.ui().toast('Pagina s-a schimbat.', 'success'); loadFb(box); } catch (err) { fail(err); }
      })));
      box.querySelector('[data-fbx]').addEventListener('click', async () => {
        if (!(await K.ui().confirm({ title: 'Deconectezi Facebook?', message: 'Leadurile noi din formulare nu mai intră în Pipeline până reconectezi.', confirmText: 'Deconectează', danger: true }))) return;
        try { await K.api('/api/fb-disconnect', {}); K.ui().toast('Facebook deconectat.', 'success'); loadFb(box); } catch (err) { fail(err); }
      });
      return;
    }

    box.innerHTML = '<div class="st-fb-login"><a class="k-btn is-fb" href="/api/fb-oauth-start">' + icon('facebook') + 'Conectează cu Facebook</a>' +
      '<span class="k-muted">Te loghezi în fereastra Facebook, alegi firma (ex. Hair Revive), Pagina clinicii și contul de reclame, apoi revii aici.</span></div>' +
      '<details class="st-fb-manual"><summary>Nu merge logarea? Conectare cu token</summary><form class="st-manual" data-manual><textarea name="t" rows="3" placeholder="User Access Token din Graph API Explorer"></textarea><button type="submit" class="k-btn is-primary is-sm">Conectează cu acest token</button></form></details>';
    box.querySelector('[data-manual]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const tok = e.target.t.value.trim(); if (!tok) return;
      try {
        const r = await K.api('/api/fb-manual-connect', { userAccessToken: tok });
        K.ui().toast(r.choose ? 'Alege acum Pagina clinicii.' : 'Conectat la ' + (r.pageName || 'Pagină') + '.', 'success');
        // a token from another app can't be made permanent: the leads would stop within the hour
        if (r.shortLived) setTimeout(() => K.ui().toast('Atenție: tokenul nu e de la aplicația salvată aici, așa că expiră într-o oră. În Graph API Explorer alege aceeași aplicație și refă tokenul.', 'error'), 600);
        loadFb(box);
      }
      catch (err) { fail(err); }
    });
    addApp();
  }
  // YouTube and TikTok (Conținut posts there): the owner's own app (Google Cloud OAuth client / TikTok developer app),
  // the address to register there, the login, the channel or account, what's missing (api/yt-oauth.js, api/tt-oauth.js)
  const NETS = {
    yt: { api: '/api/yt-oauth', name: 'YouTube', ic: 'video', who: 'channel', idKey: 'clientId', idLabel: 'Client ID', idPh: 'ex. 1234-abc.apps.googleusercontent.com',
      secretPh: 'din Google Cloud → Credentials → clientul OAuth', app: 'Clientul Google', redir: 'Authorized redirect URI', btn: 'Conectează cu Google',
      steps: 'Google Cloud: YouTube Data API v3 pornit și un OAuth client „Web application” cu adresa de mai jos.' },
    tt: { api: '/api/tt-oauth', name: 'TikTok', ic: 'zap', who: 'name', idKey: 'clientKey', idLabel: 'Client key', idPh: 'din TikTok for Developers → aplicația ta',
      secretPh: 'din TikTok for Developers → Client secret', app: 'Aplicația TikTok', redir: 'Redirect URI', btn: 'Conectează cu TikTok',
      steps: 'TikTok for Developers: Login Kit și Content Posting API, adresa de mai jos și domeniul verificat.' },
    // Google Ads (30.11): the clinic's ads account, through the same kind of Google Cloud client (YouTube's, while none is
    // saved here); the account is picked by the site's tag, or chosen below (api/gads-oauth.js)
    ga: { api: '/api/gads-oauth', name: 'Google Ads', ic: 'search', who: 'account', idKey: 'clientId', idLabel: 'Client ID', idPh: 'ex. 1234-abc.apps.googleusercontent.com',
      secretPh: 'din Google Cloud → Credentials → clientul OAuth', app: 'Clientul Google', redir: 'Authorized redirect URI', btn: 'Conectează cu Google',
      steps: 'Google Cloud, proiectul cu acces la Google Ads API: un OAuth client „Web application” cu adresa de mai jos.' },
  };
  const NET_ERR = { invalid_client_id: 'Client ID se termină cu .apps.googleusercontent.com. Copiază-l din nou.', invalid_client_key: 'Client key nu arată bine. Copiază-l din nou.',
    invalid_client_secret: 'Secretul nu arată bine. Copiază-l din nou.', missing_client_secret: 'Lipsește secretul.' };
  function netTile(k, d) {
    const N = NETS[k];
    if (k === 'ga') {
      const b = d.bridge || {}, fresh = b.seen && Date.now() - Date.parse(b.seen.at) < 2 * 3600e3;
      if (fresh) return setTile(k, 'ok', (b.account && b.account.name) || 'Scriptul rulează', 'Conectat');
      if (d.connected && d.check && d.check.ok) return setTile(k, 'ok', d.account || d.customerId || N.name);
      if (b.seen) return setTile(k, 'warn', 'Scriptul n-a mai rulat de ' + K.ago(b.seen.at).replace(/^acum /, ''));
      return setTile(k, 'off', 'Scriptul nelipit');
    }
    if (!d.configured) return setTile(k, 'off', N.app + ' nesetat' + (k === 'tt' ? 'ă' : ''));
    if (!d.connected) return setTile(k, d.lost ? 'warn' : 'off', d.lost ? 'S-a deconectat' : k === 'yt' ? 'Canalul neconectat' : 'Contul neconectat');
    if ((d.missing || []).length) return setTile(k, 'warn', 'Lipsește ' + d.missing.join(', '));
    if (d.note) return setTile(k, 'warn', d.note, 'Privat');
    setTile(k, 'ok', d[N.who] || N.name);
  }
  // Google Ads through the script (30.11, api/_lib/gads-bridge.js): pasted once in the account, it runs every hour; no
  // Google Cloud. Its last run, the button that copies it, the steps; the script itself to select by hand if copying fails
  function gaScript(d) {
    const b = d.bridge || {};
    if (!b.script) return '<div class="st-fb-status is-wait">' + icon('alert') + '<div><b>Scriptul nu se poate face</b><span>Lipsește cheia portalului.</span></div></div>';
    const fresh = b.seen && Date.now() - Date.parse(b.seen.at) < 2 * 3600e3;
    const who = b.account ? (b.account.name || 'contul') + ' · ' + b.account.id : '';
    const head = b.seen
      ? '<div class="st-fb-status ' + (fresh && !b.old ? 'is-ok' : 'is-wait') + '">' + icon(fresh && !b.old ? 'checkCircle' : 'alert') + '<div><b>' + esc(fresh ? 'Scriptul rulează' : 'Scriptul n-a mai rulat de ' + K.ago(b.seen.at).replace(/^acum /, '')) + '</b><span>' +
        esc((who ? who + ' · ' : '') + 'ultima rulare ' + K.ago(b.seen.at) + (b.old ? ' · lipește scriptul nou de mai jos' : '')) + '</span></div></div>'
      : '<div class="st-fb-status is-wait">' + icon('alert') + '<div><b>Scriptul nu e lipit încă</b><span>Lipit o dată în contul de Google Ads, aduce cifrele aici și face schimbările din oră în oră. Fără Google Cloud.</span></div></div>';
    const steps = ['Deschide Google Ads, în contul clinicii.', 'Instrumente → Acțiuni în bloc → Scripturi → butonul +.', 'Șterge ce e scris acolo și lipește scriptul.',
      'Apasă „Autorizează” și alege contul tău Google, apoi „Rulează”.', 'La „Frecvență” alege „Din oră în oră” și apasă „Salvează”.'];
    return head + '<div class="st-int-row"><button type="button" class="k-btn is-primary is-sm" data-ga-copy>' + icon('copy') + 'Copiază scriptul</button></div>' +
      '<ol class="st-ga-steps">' + steps.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ol>' +
      '<details class="st-fb-app"><summary>' + icon('file') + '<b>Arată scriptul</b><span class="k-muted">dacă butonul nu copiază</span></summary><textarea class="st-ga-code" readonly rows="10" data-ga-code>' + esc(b.script) + '</textarea></details>';
  }
  // Google Ads: the accounts the login reaches (the site's own marked), Google's last answer and a new check
  function gaLines(d) {
    const acc = d.accounts || [];
    const pick = acc.length > 1 || !d.customerId ? '<label class="k-field full"><span>Contul clinicii</span><select data-ga-acc>' +
      (d.customerId ? '' : '<option value="">Alege</option>') + acc.map((a) => '<option value="' + esc(a.id) + '"' + (a.label === d.customerId ? ' selected' : '') + '>' +
      esc(a.name + ' · ' + a.label + (a.site ? ' · tagul site-ului' : '') + (a.test ? ' · test' : '') + (a.error ? ' · fără acces' : '')) + '</option>').join('') + '</select></label>' : '';
    return pick;
  }
  function gaWire(box, d, fail) {
    const cp = box.querySelector('[data-ga-copy]');
    if (cp) cp.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText((d.bridge || {}).script || ''); K.ui().toast('Scriptul e copiat. Lipește-l în Google Ads → Scripturi.', 'success'); }
      catch (x) { const t = box.querySelector('[data-ga-code]'); if (t) { t.closest('details').open = true; t.focus(); t.select(); } K.ui().toast('Selectează scriptul de mai jos și copiază-l de mână.', 'error'); }
    });
    const sel = box.querySelector('[data-ga-acc]');
    if (sel) sel.addEventListener('change', async () => {
      if (!sel.value) return;
      try { await K.api('/api/gads-oauth', { action: 'choose', customerId: sel.value }); K.ui().toast('Contul ales.', 'success'); loadNet(box, 'ga'); } catch (err) { fail(err); }
    });
    const chk = box.querySelector('[data-ga-check]');
    if (chk) chk.addEventListener('click', () => K.busy(chk, async () => {
      try { const r = await K.api('/api/gads-oauth', { action: 'check' }); K.ui().toast(r.check && r.check.ok ? 'Google răspunde. Totul e în regulă.' : (r.check && r.check.hint) || 'Google încă nu dă voie.', r.check && r.check.ok ? 'success' : 'error'); loadNet(box, 'ga'); } catch (err) { fail(err); }
    }));
  }
  async function loadNet(box, k) {
    const N = NETS[k];
    let d;
    try { d = await K.api(N.api); } catch (e) { box.innerHTML = '<span class="k-muted">Nu am putut verifica.</span>'; return; }
    const fail = (err) => K.ui().toast(NET_ERR[err.code] || K.errText(err), 'error');
    const copy = (label, val) => '<div class="st-fb-copy"><span>' + esc(label) + '</span><code>' + esc(val || '-') + '</code>' + (val ? '<button type="button" class="k-btn is-ghost is-sm" data-copy="' + esc(val) + '">' + icon('copy') + 'Copiază</button>' : '') + '</div>';
    const app = (open) => '<details class="st-fb-app"' + (open ? ' open' : '') + '><summary>' + icon('key') + '<b>' + esc(N.app) + '</b><span class="k-muted">' + (d[N.idKey] ? esc(String(d[N.idKey]).slice(0, 18)) + '…' : 'nesetat' + (k === 'tt' ? 'ă' : '')) + '</span></summary>' +
      '<form class="st-fb-appform" data-net-app autocomplete="off">' +
        '<label class="k-field full"><span>' + esc(N.idLabel) + '</span><input name="id" spellcheck="false" value="' + esc(d[N.idKey] || '') + '" placeholder="' + esc(N.idPh) + '"></label>' +
        '<label class="k-field full"><span>Client secret</span><input name="secret" type="password" autocomplete="new-password" placeholder="' + esc(d.hasSecret ? 'salvat, lasă gol ca să rămână' : N.secretPh) + '"></label>' +
        '<button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Salvează</button></form>' +
      '<div class="st-fb-copies">' + copy(N.redir, d.redirectUri) + (k === 'tt' ? copy('Domeniu verificat (URL properties)', d.domain) : '') + '</div></details>';
    const name = d[N.who] || N.name;
    if (!d.configured) box.innerHTML = '<p class="k-muted st-fb-intro">' + esc(N.steps) + '</p>' + app(true);
    else if (d.connected) {
      const miss = (d.missing || []).length;
      if (k === 'ga') d.note = d.check && d.check.ok === false ? d.check.hint || d.check.message || 'Google n-a răspuns bine.' : 'Cont ' + (d.customerId || '-') + (d.check && d.check.at ? ' · verificat ' + K.ago(d.check.at) : '');
      const warn = miss || (k === 'ga' ? d.check && d.check.ok === false : d.note);
      box.innerHTML = '<div class="st-fb-status ' + (warn ? 'is-wait' : 'is-ok') + '">' + icon(warn ? 'alert' : 'checkCircle') +
          '<div><b>Conectat la ' + esc(name) + '</b><span>' + esc(miss ? 'Lipsește permisiunea ' + d.missing.join(', ') + '. Reconectează și bifează tot.' : d.note || 'Postările pleacă din Content.') + '</span></div></div>' +
        (k === 'ga' ? gaLines(d) : '') +
        '<div class="st-int-row">' + (k === 'ga' ? '<button type="button" class="k-btn is-outline is-sm" data-ga-check>' + icon('checkCircle') + 'Verifică din nou</button>' : '') +
          '<a class="k-btn is-outline is-sm" href="' + N.api + '?start=1">' + icon('refresh') + 'Reconectează</a><button type="button" class="k-btn is-danger is-sm" data-net-off>Deconectează</button></div>' + app(false);
    } else {
      box.innerHTML = '<div class="st-fb-login"><a class="k-btn is-primary" href="' + N.api + '?start=1">' + icon(N.ic) + esc(N.btn) + '</a>' +
        '<span class="k-muted">' + esc(d.lost ? 'S-a deconectat: ' + d.lost : k === 'ga' && d.shared ? 'Folosește clientul Google de la YouTube; adresa lui e deja înregistrată.' : N.steps) + '</span></div>' + app(!d.lost && !(k === 'ga' && d.shared));
    }
    if (k === 'ga') {
      // the script is the way in; the Google Cloud connection stays below, folded, for whoever has a project with access
      const apiOk = d.connected && d.check && d.check.ok;
      box.innerHTML = gaScript(d) + '<details class="st-fb-app"' + (apiOk ? ' open' : '') + '><summary>' + icon('key') + '<b>Prin Google Cloud</b><span class="k-muted">' + esc(apiOk ? 'conectat' : 'opțional') + '</span></summary>' + box.innerHTML + '</details>';
      gaWire(box, d, fail);
    }
    const f = box.querySelector('[data-net-app]');
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = K.formValues(f), body = { action: 'app', clientSecret: v.secret };
      body[N.idKey] = v.id;
      K.busy(f.querySelector('button'), async () => {
        try { await K.api(N.api, body); K.ui().toast('Salvat. Acum apasă „' + N.btn + '”.', 'success'); loadNet(box, k); } catch (err) { fail(err); }
      });
    });
    box.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.dataset.copy); K.ui().toast('Copiat.', 'success'); } catch (x) { K.ui().toast('Selectează textul și copiază-l de mână.', 'error'); }
    }));
    const off = box.querySelector('[data-net-off]');
    if (off) off.addEventListener('click', async () => {
      if (!(await K.ui().confirm({ title: 'Deconectezi ' + N.name + '?', message: 'Postările pe ' + N.name + ' nu mai pleacă până reconectezi.', confirmText: 'Deconectează', danger: true }))) return;
      try { await K.api(N.api, { action: 'disconnect' }); K.ui().toast(N.name + ' deconectat.', 'success'); loadNet(box, k); } catch (err) { fail(err); }
    });
  }
  // ElevenLabs (voices) and Kling AI (video): only the API key, pasted once; the server keeps it encrypted and uses it for
  // the tools (api/ai-media.js). The key never comes back: „Conectat”, its last 4 characters, the last test, today's use.
  const AI = {
    eleven: { id: 'elevenlabs', name: 'ElevenLabs', ph: 'sk_...', use: [['tts', 'voci'], ['sts', 'schimbări de voce']],
      help: 'Din elevenlabs.io: Developers → API Keys → Create API Key. Rămâne doar pe server.' },
    kling: { id: 'kling', name: 'Kling AI', ph: 'cheia API din Kling', use: [['kling', 'video']],
      help: 'Din kling.ai/dev/api-key. Se vede o singură dată, copiaz-o imediat. Rămâne doar pe server.' },
  };
  const AI_ERR = { invalid_key: 'Cheia nu arată bine. Copiaz-o din nou.', invalid_access_key: 'Access Key nu arată bine.', invalid_secret_key: 'Secret Key nu arată bine.',
    missing_key: 'Lipește întâi cheia.', no_secret: 'Serverul nu are cheia de criptare. Cheia nu s-a salvat.' };
  const aiFail = (err) => K.ui().toast(AI_ERR[err.code] || K.errText(err), 'error');
  const aiUse = (A, u) => A.use.map((x) => (u && u[x[0]] ? u[x[0]].used + ' din ' + u[x[0]].cap + ' ' + x[1] : '')).filter(Boolean).join(' · ');
  function aiTiles(d) {
    Object.keys(AI).forEach((k) => {
      const x = d[AI[k].id] || {}, t = x.test;
      if (x.unreadable) return setTile(k, 'warn', 'Lipește cheia din nou');
      if (!x.connected) return setTile(k, 'off', x.saved ? 'Lipsește Secret Key' : 'Lipește cheia API');
      if (t && !t.ok) return setTile(k, 'warn', t.msg || 'Testul n-a mers');
      setTile(k, 'ok', (x.last4 ? '••••' + x.last4 : 'Access Key') + ' · azi ' + aiUse(AI[k], d.usage));
    });
  }
  async function loadAi(box, k, given) {
    if (!box) return;
    const A = AI[k];
    let d = given;
    if (!d) { try { d = await K.api('/api/portal-ai-keys'); } catch (e) { box.innerHTML = '<span class="k-muted">Nu am putut verifica.</span>'; return; } }
    const x = d[A.id] || {}, t = x.test;
    const good = x.connected && !(t && !t.ok);
    const head = x.unreadable ? ['is-wait', 'alert', 'Cheia salvată nu se mai poate citi', 'Lipește-o din nou și apasă Salvează.']
      : !x.connected ? ['is-wait', 'pin', 'Neconectat', x.saved ? 'Mai trebuie Secret Key, sau o cheie API.' : 'Lipește cheia API și apasă Salvează.']
      : [good ? 'is-ok' : 'is-wait', good ? 'checkCircle' : 'alert', 'Conectat' + (x.last4 ? ' · ••••' + x.last4 : ' cu Access Key'),
        t ? (t.ok ? '' : 'Ultimul test: ') + t.msg + ' · ' + K.ago(t.at) : 'Salvată ' + K.ago(x.savedAt) + '. Apasă Testează.'];
    const adv = k === 'kling' ? '<details class="st-fb-app"' + (x.advanced && !x.last4 ? ' open' : '') + '><summary>' + icon('key') + '<b>Avansat</b><span class="k-muted">' +
        esc(x.advanced ? 'Access Key ••••' + (x.akLast4 || '') : 'opțional') + '</span></summary>' +
        '<div class="st-manual">' +
        K.field('Access Key', '<input name="accessKey" type="password" autocomplete="new-password" spellcheck="false" placeholder="' + esc(x.akLast4 ? 'salvată, lasă gol ca să rămână' : '') + '">', 'full') +
        K.field('Secret Key', '<input name="secretKey" type="password" autocomplete="new-password" spellcheck="false" placeholder="' + esc(x.hasSecret ? 'salvată, lasă gol ca să rămână' : '') + '">', 'full') +
        '<small class="k-muted">Doar pentru modul vechi (JWT). Cu cheia API nu mai trebuie.</small>' +
        (x.advanced ? '<button type="button" class="k-btn is-ghost is-sm" data-ai-off-adv>Șterge Access Key și Secret Key</button>' : '') + '</div></details>' : '';
    const use = aiUse(A, d.usage);
    box.innerHTML = '<div class="st-fb-status ' + head[0] + '">' + icon(head[1]) + '<div><b>' + esc(head[2]) + '</b><span>' + esc(head[3]) + '</span></div></div>' +
      '<form class="st-manual" data-ai-form autocomplete="off">' +
        K.field('API Key', '<input name="apiKey" type="password" autocomplete="new-password" spellcheck="false" placeholder="' + esc(x.last4 ? 'salvată, lipește alta ca s-o schimbi' : A.ph) + '">', 'full') +
        '<small class="k-muted">' + esc(A.help) + '</small>' +
        adv +
        '<div class="st-int-row"><button type="submit" class="k-btn is-primary is-sm">' + icon('check') + 'Salvează</button>' +
          (x.saved ? '<button type="button" class="k-btn is-outline is-sm" data-ai-test>' + icon('refresh') + 'Testează</button>' +
            '<button type="button" class="k-btn is-danger is-sm" data-ai-off>' + icon('trash') + 'Șterge</button>' : '') + '</div>' +
      '</form>' +
      (use ? '<p class="k-muted">' + esc('Azi: ' + use + '.') + '</p>' : '');
    const f = box.querySelector('[data-ai-form]');
    const done = (r) => {
      const tt = r.test;
      if (tt) K.ui().toast(tt.ok ? A.name + ': ' + tt.msg + '.' : tt.msg, tt.ok ? 'success' : 'error');
      loadAi(box, k, r);
    };
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = K.formValues(f);
      K.busy(f.querySelector('[type="submit"]'), async () => {
        try { done(await K.api('/api/portal-ai-keys', { action: 'save', provider: A.id, apiKey: v.apiKey || '', accessKey: v.accessKey || '', secretKey: v.secretKey || '' })); }
        catch (err) { aiFail(err); }
      });
    });
    const tb = box.querySelector('[data-ai-test]');
    if (tb) tb.addEventListener('click', () => K.busy(tb, async () => {
      try { done(await K.api('/api/portal-ai-keys', { action: 'test', provider: A.id })); } catch (err) { aiFail(err); }
    }));
    const off = async (part) => {
      if (!(await K.ui().confirm({ title: part ? 'Ștergi Access Key și Secret Key?' : 'Ștergi cheia ' + A.name + '?', message: part ? 'Cheia API rămâne.' : 'Uneltele nu mai pot folosi ' + A.name + ' până lipești alta.', confirmText: 'Șterge', danger: true }))) return;
      try { const r = await K.api('/api/portal-ai-keys', { action: 'delete', provider: A.id, part: part || '' }); K.ui().toast('Șters.', 'success'); loadAi(box, k, r); } catch (err) { aiFail(err); }
    };
    const ob = box.querySelector('[data-ai-off]');
    if (ob) ob.addEventListener('click', () => off(''));
    const oa = box.querySelector('[data-ai-off-adv]');
    if (oa) oa.addEventListener('click', () => off('advanced'));
  }
  K.section('integrari', { mount: mountIntegrations, show() { setTab(I.tab); } });

  // Facebook redirects back to /portal?fb=connected|error after OAuth.
  (function fbReturn() {
    const params = new URLSearchParams(location.search);
    const flag = params.get('fb');
    if (!flag) return;
    params.delete('fb');
    const qs = params.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + '#integrari');
    const msg = { connected: ['Facebook conectat. Leadurile noi intră singure.', 'success'], choose: ['Alege acum Pagina clinicii, în Integrări → Facebook.', 'success'], nopages: ['Contul de Facebook nu administrează nicio Pagină.', 'error'], nosub: ['Facebook n-a lăsat portalul să primească leadurile Paginii: lipsește permisiunea pages_manage_metadata. Folosește „Conectare cu token”.', 'error'], expired: ['Fereastra de Facebook a expirat. Apasă din nou „Conectează cu Facebook”.', 'error'], notconfigured: ['Aplicația Meta nu e setată încă (App ID și App secret, în Integrări → Facebook).', 'error'] }[flag] || ['Conectarea la Facebook a eșuat.', 'error'];
    setTimeout(() => K.ui().toast(msg[0], msg[1]), 1200);
  })();
  // YouTube / TikTok send the browser back to /?yt=… or /?tt=… after their login
  (function netReturn() {
    const params = new URLSearchParams(location.search);
    const k = ['yt', 'tt', 'ga'].find((x) => params.get(x));
    if (!k) return;
    const flag = params.get(k), N = NETS[k];
    params.delete(k);
    const qs = params.toString();
    history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + '#integrari');
    const msg = { connected: [N.name + ' conectat.' + (k === 'ga' ? '' : ' Îl pornești din Content → Setări.'), 'success'], denied: ['Ai oprit logarea la ' + N.name + '.', 'error'],
      choose: ['Google Ads conectat. Alege contul clinicii în Integrări → Google Ads.', 'success'], noaccounts: ['Contul Google ales n-are niciun cont Google Ads.', 'error'],
      noaccess: ['Google Ads e conectat, dar Google nu dă încă voie. Vezi ce scrie în Integrări → Google Ads.', 'error'], noscope: ['Bifează accesul la Google Ads când te loghezi.', 'error'],
      expired: ['Fereastra a expirat. Apasă din nou „' + N.btn + '”.', 'error'], norefresh: ['Google n-a dat accesul permanent. Apasă din nou „' + N.btn + '”.', 'error'],
      nochannel: ['Contul Google ales n-are un canal YouTube.', 'error'], notconfigured: ['Pune întâi ' + N.idLabel + ' și secretul (Integrări → ' + N.name + ').', 'error'] }[flag] || ['Conectarea la ' + N.name + ' n-a mers.', 'error'];
    setTimeout(() => K.ui().toast(msg[0], msg[1]), 1200);
  })();
})();
