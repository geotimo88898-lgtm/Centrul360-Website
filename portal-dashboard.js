// Centrul360 portal - Panou (live dashboard). Everything here is derived from /api/portal-data
// (K.data) plus the pipeline leads (K.leads()); it refreshes itself every minute while visible and
// the clock / "now" line / relative times tick every second.
(function () {
  'use strict';
  const K = window.K;
  const { esc, icon } = K;
  let panel = null, timer = 0, leadsData = null, firstPaint = true, tasksOpen = 0;
  let actData = null, actTimer = 0; // today's changes by the whole team (Activitate), for the owner
  const MGB = { month: '', v: null, at: 0 }; // the manager's own bonus estimate (portal-salariu), for her pay card
  function loadAct() {
    if (!K.data || !K.data.isAdmin) return;
    K.api('/api/portal-activity?days=1').then((j) => {
      actData = j.lines || [];
      const box = panel && panel.querySelector('[data-team]');
      if (box && leadsData) box.innerHTML = teamHtml(leadsData.leads || []);
    }).catch(() => {});
  }
  // a change anywhere: the card follows (the line is written a moment after the change)
  K.on('remote', () => { if (!panel || !K.isActive('panou')) return; loadAct(); clearTimeout(actTimer); actTimer = setTimeout(loadAct, 2500); });
  let customizeCtx = null; // what Personalizează offers this account (set by render)
  K.on('tasks', (list) => { tasksOpen = list.length; });

  const STATUS = {
    programata: { label: 'Programată', tone: 'accent' }, confirmata: { label: 'Confirmată', tone: 'good' },
    finalizata: { label: 'Finalizată', tone: '' }, reprogramata: { label: 'Reprogramată', tone: 'warn' }, anulata: { label: 'Anulată', tone: 'bad' },
  };

  // an average with one decimal (23,9 isn't 24)
  const avg1 = (v) => (Number(v) || 0).toLocaleString('ro-RO', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  function greeting() {
    return K.salut(); // the hour in Romania (portal-kit.js)
  }
  function dayIcon() { const h = K.roHour(); return h < 7 ? 'moon' : h < 11 ? 'sunrise' : h < 19 ? 'sun' : 'moon'; }

  function sumBy(list, from, to) {
    return K.net(list.filter((s) => s.date >= from && s.date <= to)); // net: a refund row has a minus sum (portal-core.js)
  }
  function dailySeries(list, days) {
    const out = [];
    for (let i = days - 1; i >= 0; i--) { const d = K.addDays(K.today(), -i); out.push({ d, v: sumBy(list, d, d) }); }
    return out;
  }
  function delta(cur, prev) {
    if (!prev && !cur) return '<span class="k-delta is-flat">-</span>';
    if (!prev) return '<span class="k-delta is-up">' + icon('arrowUp') + 'nou</span>';
    const p = Math.round(((cur - prev) / prev) * 100);
    return '<span class="k-delta ' + (p > 0 ? 'is-up' : p < 0 ? 'is-down' : 'is-flat') + '">' + icon(p >= 0 ? 'arrowUp' : 'arrowDown') + Math.abs(p) + '%</span>';
  }

  function mount(p) {
    panel = p;
    panel.classList.add('k-panel', 'db');
    panel.innerHTML = '<div class="db-root"></div>';
    panel.addEventListener('click', onClick);
    K.everySecond(tick);
  }

  // the owner's two pages of the Panou: the day (Azi) and every number of the clinic (KPI, portal-kpi.js)
  let view = 'azi';
  try { view = localStorage.getItem('c360.dash.view') === 'kpi' ? 'kpi' : 'azi'; } catch (e) { /* the day */ }
  const viewsHtml = () => '<div class="db-views"><div class="k-seg">' + [['azi', 'sun', 'Azi'], ['kpi', 'trend', 'KPI']].map(([k, ic, l]) =>
    '<button type="button" data-view="' + k + '" class="' + (view === k ? 'is-on' : '') + '">' + icon(ic) + l + '</button>').join('') + '</div></div>';

  function onClick(e) {
    const v = e.target.closest('[data-view]');
    if (v) {
      view = v.dataset.view;
      try { localStorage.setItem('c360.dash.view', view); } catch (err) { /* this visit only */ }
      firstPaint = true;
      render();
      return;
    }
    if (e.target.closest('[data-act="customize"]')) return customizeDash();
    const ci = e.target.closest('[data-clock-in]');
    if (ci) {
      K.busy(ci, async () => {
        try { const r = await K.api('/api/portal-attendance', { action: 'clock_in' }); K.ui().toast('Sosire pontată' + (r && r.entry && r.entry.checkIn ? ' la ' + r.entry.checkIn : '') + '.', 'success'); K.reload(); }
        catch (err) { K.ui().toast(K.errText(err), 'error'); }
      });
      return;
    }
    const umEl = e.target.closest('[data-unmarked]');
    if (umEl) { e.preventDefault(); openUnmarked(umEl); return; }
    const a = e.target.closest('[data-go]');
    if (a) { e.preventDefault(); K.go(a.dataset.go); if (a.dataset.then) setTimeout(() => K.emit(a.dataset.then, a.dataset.arg || null), 250); return; }
    const appt = e.target.closest('[data-appt]');
    if (appt) { K.go('programari'); setTimeout(() => K.emit('calendar:open', { id: appt.dataset.appt, date: K.today() }), 250); return; }
    const lead = e.target.closest('[data-lead]');
    if (lead) { K.go('pipeline'); setTimeout(() => window.C360Pipeline && window.C360Pipeline.openLead(lead.dataset.lead), 400); }
  }

  // ------------------------------------------------------------------ yesterday's visits nobody marked (16.11)
  // A package session she came to counted as a no-show until someone tapped „Finalizată”: the cosmetician (her own) and the
  // desk (its clinics) see them here, one tap each („Finalizată” when there is no money to take, else „Încasează”; „Nu a venit”)
  const UM = { at: 0, list: null, p: null };
  function loadUnmarked(force) {
    if (!K.data || UM.p || (!force && UM.list && Date.now() - UM.at < 120e3)) return;
    UM.p = K.api('/api/portal-appointments', { action: 'unmarked' }).then((j) => {
      const was = UM.list ? UM.list.map((a) => a.id).join() : null;
      UM.list = j.appointments || []; UM.at = Date.now();
      if (was !== UM.list.map((a) => a.id).join() && panel && K.isActive('panou')) render();
    }).catch(() => {}).then(() => { UM.p = null; });
  }
  window.C360Unmarked = { count: () => (UM.list ? UM.list.length : 0) };
  function openUnmarked(from) {
    const list = UM.list || [];
    if (!list.length) return;
    const cos = K.data && K.data.me && K.data.me.role === 'cosmetician';
    const row = (a) => '<div class="k-row tc-row" data-um="' + esc(a.id) + '"><div class="k-row-main"><div class="k-row-title">' + esc(a.clientName || 'Programare') + '</div>' +
      '<div class="k-row-sub">' + esc([a.time ? a.time + (a.endTime ? ' - ' + a.endTime : '') : '', a.treatment, a.package ? (a.pkg && a.pkg.n ? 'Ședința ' + a.pkg.n + ' din ' + a.pkg.of : 'din pachet') : '', cos ? '' : String(a.cosmeticianName || '').split(' ')[0], cos ? '' : a.location].filter(Boolean).join(' · ')) + '</div>' +
      '<div class="tc-moves">' + (a.byHand ? '<button type="button" class="k-btn is-good is-sm" data-um-mark="came">' + icon('check') + 'Finalizată</button>'
        : cos ? '<span>A venit: se finalizează la încasare</span>' : '<button type="button" class="k-btn is-outline is-sm" data-um-pay>' + icon('wallet') + 'Încasează</button>') +
      '<button type="button" class="k-btn is-outline is-sm" data-um-mark="noshow">' + icon('ban') + 'Nu a venit</button></div></div></div>';
    const d = K.drawer({
      title: list.length === 1 ? 'O ședință de ieri nemarcată' : list.length + ' ședințe de ieri nemarcate', icon: 'checkCircle', width: 520, from,
      subtitle: 'Nemarcată, contează ca neprezentare. A venit sau nu?',
      body: '<div class="k-list tc-list">' + list.map(row).join('') + '</div>',
      footer: '<span class="k-grow"></span><button type="button" class="k-btn" data-close>Gata</button>',
      onMount(el) {
        el.querySelector('[data-close]').addEventListener('click', () => d.close());
        el.addEventListener('click', (e) => {
          const r = e.target.closest('[data-um]'); if (!r) return;
          const a = list.find((x) => x.id === r.dataset.um); if (!a) return;
          if (e.target.closest('[data-um-pay]')) { d.close(); K.go('incasari'); setTimeout(() => K.emit('incasari:new', { appointmentId: a.id }), 250); return; }
          const b = e.target.closest('[data-um-mark]'); if (!b) return;
          K.busy(b, async () => {
            await K.api('/api/portal-appointments', { action: 'mark', id: a.id, mark: b.dataset.umMark });
            UM.list = (UM.list || []).filter((x) => x.id !== a.id);
            r.querySelector('.tc-moves').innerHTML = '<span class="k-tag is-' + (b.dataset.umMark === 'came' ? 'good' : 'warn') + '">' + icon(b.dataset.umMark === 'came' ? 'check' : 'ban') + (b.dataset.umMark === 'came' ? 'Finalizată' : 'Nu a venit') + '</span>';
            r.classList.add('is-done');
            render();
          }).catch((err) => K.ui().toast(err.code === 'needs_payment' ? 'Se finalizează la încasare.' : K.errText(err), 'error'));
        });
      },
    });
  }

  // Personalizează: the KPI cards (any number, any order) and the blocks of the page, per account
  function customizeDash() {
    const c = customizeCtx; if (!c) return;
    const catalog = {};
    c.mineKpi.forEach((k) => { catalog[k] = { label: c.KPI[k].label, group: c.KPI[k].group, only: ['kpis'] }; });
    Object.keys(c.BLOCK).filter((b) => c.BLOCK[b].ok).forEach((b) => { catalog['b:' + b] = { label: c.BLOCK[b].label, group: 'Secțiuni', only: ['blocks'] }; });
    const groups = []; c.mineKpi.forEach((k) => { if (!groups.includes(c.KPI[k].group)) groups.push(c.KPI[k].group); });
    K.customize({
      title: 'Personalizează panoul', 
      catalog, groups: groups.concat(['Secțiuni']),
      parts: [
        { key: 'kpis', label: 'Cifrele de sus', hint: 'Oricâte; se așază pe rânduri.', value: c.kpiNow, def: c.DEF },
        { key: 'blocks', label: 'Secțiunile', hint: 'Ce apare sub cifre și în ce ordine.', value: c.blocksNow.map((b) => 'b:' + b), def: c.DEF_BLOCKS.map((b) => 'b:' + b) },
      ],
      async onSave(v) {
        await K.prefs.set('dash.kpis', v.kpis);
        await K.prefs.set('dash.blocks', v.blocks.map((b) => b.slice(2)));
        render();
      },
    });
  }

  // ------------------------------------------------------------------ render
  function render() {
    if (!panel || !K.data) return;
    const D = K.data;
    if ((D.isAdmin || D.isManager) && view === 'kpi' && window.C360Kpi) { // the manager: the same KPI, her clinics, no ads
      loadUnmarked(); // „De făcut” shows them too (portal-kpi.js deskHtml)
      const root = panel.querySelector('.db-root');
      let box = root.querySelector('[data-kpi-root]');
      if (!box) { root.innerHTML = viewsHtml() + '<div data-kpi-root></div>'; box = root.querySelector('[data-kpi-root]'); }
      window.C360Kpi.mount(box);
      return;
    }
    const me = D.me, first = String(me.name || '').split(' ')[0];
    const today = K.today();
    const inc = D.incasari || [];
    const month = K.thisMonth();
    const dayOfMonth = Number(today.slice(8, 10));
    const prevMonth = K.addMonths(month, -1);
    const prevSameDay = prevMonth + '-' + K.pad(Math.min(dayOfMonth, K.daysIn(prevMonth)));
    const todaySum = sumBy(inc, today, today);
    const todayCount = K.pays(inc.filter((s) => s.date === today)).length;
    const yesterday = sumBy(inc, K.addDays(today, -1), K.addDays(today, -1));
    const mtd = sumBy(inc, month + '-01', today);
    const prevMtd = sumBy(inc, prevMonth + '-01', prevSameDay);
    const spark14 = dailySeries(inc, 14).map((x) => x.v);
    const appts = (D.appointmentsToday && D.appointmentsToday.list) || [];
    const live = appts.filter((a) => a.status !== 'anulata');
    const confirmed = appts.filter((a) => a.status === 'confirmata').length;
    const L = leadsData ? leadsData.leads || [] : [];
    const working = L.filter((l) => l.kind === 'open' || l.kind === 'booked');
    // the owner (16.11): only the leads of a clinic with no manager; the rest are the manager's and reception's
    const ownDesk = !D.isAdmin || K.ownerClinics().length > 0;
    const callNow = working.filter((l) => (l.followUpState === 'overdue' || l.neverContacted) && (!D.isAdmin || K.ownerDesk(l.location)));
    const pending = D.isAdmin && D.admin ? D.admin.pendingSales.length : 0;

    // ---- role shaping: reception runs the front desk, a cosmetician sees her own day + earnings
    // the manager runs the desk on both clinics: reception's Panou (her own Manager page has the team's numbers)
    const role = D.isAdmin ? 'admin' : me.role === 'manager' ? 'receptie' : me.role;
    const mineToday = appts.filter((a) => a.cosmeticianId === me.id);
    // her break today (the owner, 16.11), when it holds: in her day, at its hour
    const myBreak = (D.appointmentsToday && D.appointmentsToday.myBreak && D.appointmentsToday.myBreak.on) ? D.appointmentsToday.myBreak : null;
    const unconfirmed = appts.filter((a) => a.status === 'programata');
    const ms = D.mySales || [];
    // from November 2026 her month's commission comes from the money received (api/_lib/commission.js, in D.salary)
    const payNow = ((D.salary && D.salary.months) || []).find((m) => m.month === month);
    // her commission day by day, as Salariu counts it: the lines of each month (4% of each payment, minus the refunds), the
    // whole value only in the months before the rule (October 2026 and before)
    const commDays = (() => {
      const out = [], withLines = new Set();
      ((D.salary && D.salary.months) || []).forEach((m) => { if (!m.commissionLines) return; withLines.add(m.month); m.commissionLines.forEach((l) => { if (l.status === 'approved') out.push({ date: l.date, amount: l.lei }); }); });
      ms.forEach((s) => { if (s.status === 'approved' && s.source !== 'manual' && !withLines.has(K.monthOf(s.date)) && K.monthOf(s.date) < '2026-11') out.push({ date: s.date, amount: Number(s.commission) || 0 }); });
      return out;
    })();
    const commMonth = payNow && payNow.commissionLines ? payNow.commission : commDays.filter((x) => K.monthOf(x.date) === month).reduce((a, x) => a + x.amount, 0);
    const commPrev = commDays.filter((x) => K.monthOf(x.date) === prevMonth && x.date <= prevSameDay).reduce((a, x) => a + x.amount, 0);
    // what she earned today (the owner, 20.11: her Panou leads with the commission): today's lines of Salariu, the packages
    // among them, and what the next package would bring her
    const earnLines = payNow && payNow.commissionLines ? payNow.commissionLines.filter((l) => l.date === today && l.kind === 'pay') : [];
    const plansToday = payNow && payNow.plan ? payNow.plan.plans.filter((x) => x.date === today).length : 0;
    const earnToday = Math.round((earnLines.reduce((a, l) => a + l.lei, 0) + plansToday * ((payNow && payNow.plan && payNow.plan.rate) || 0)) * 100) / 100;
    const packsToday = earnLines.filter((l) => l.pack && !l.topup).length;
    // the money waiting for her: the rest her clients still have to pay on their packages, and what it brings her
    const waitingLei = Math.round(((payNow && payNow.toCome) || []).reduce((a, t) => a + t.lei, 0));
    const waitingN = ((payNow && payNow.toCome) || []).length;
    const pendingMine = ms.filter((s) => s.status === 'pending');
    const pendingEst = payNow && payNow.commissionLines ? payNow.commissionWaiting : pendingMine.reduce((a, s) => a + (s.commission ? Number(s.commission) : K.commissionOf(s.amount)), 0);
    const attributed = inc.filter((s) => s.performedBy === me.id && K.monthOf(s.date) === month).reduce((a, s) => a + Number(s.amount || 0), 0);

    const summary = [];
    // yesterday's visits nobody marked (16.11): hers, or her clinics' for the desk; a tap opens them, one tap each
    loadUnmarked();
    const um = UM.list ? UM.list.length : 0;
    const umLink = um ? '<a href="#programari" data-unmarked>' + K.plural(um, 'ședință de ieri nemarcată', 'ședințe de ieri nemarcate') + '</a>' : '';
    if (umLink) summary.push(umLink);
    if (role === 'cosmetician') {
      summary.push('<a href="#programari" data-go="programari">' + K.plural(mineToday.filter((a) => a.status !== 'anulata').length, 'clientă', 'cliente') + '</a> azi');
      if (myBreak) summary.push('pauza la ' + esc(myBreak.from));
      if (earnToday > 0) summary.push('<a href="#comision" data-go="comision">' + K.lei(earnToday) + ' câștigați azi</a>');
      if (pendingMine.length) summary.push('<a href="#comision" data-go="comision">' + K.plural(pendingMine.length, 'upsell', 'upselluri') + ' în așteptare</a>');
    } else {
      summary.push('<a href="#programari" data-go="programari">' + K.plural(live.length, 'programare', 'programări') + '</a> azi');
      if (role === 'receptie' && unconfirmed.length) summary.push('<a href="#programari" data-go="programari/azi/de-confirmat">' + K.plural(unconfirmed.length, 'programare de confirmat', 'programări de confirmat') + '</a>');
      if (callNow.length) summary.push('<a href="#pipeline" data-go="pipeline" data-then="pipeline:queue">' + K.plural(callNow.length, 'lead de sunat', 'leaduri de sunat') + '</a>');
      if (role === 'receptie' && tasksOpen) summary.push('<a href="#automatizari" data-go="automatizari">' + K.plural(tasksOpen, 'sarcină', 'sarcini') + '</a>');
      if (pending) summary.push('<a href="#aprobari" data-go="aprobari">' + K.plural(pending, 'upsell de aprobat', 'upselluri de aprobat') + '</a>');
    }
    const actions = role === 'cosmetician'
      ? '<button type="button" class="k-btn is-accent" data-go="programari">' + icon('calendar') + 'Calendarul meu</button>' +
        '<button type="button" class="k-btn db-glass" data-go="contacte">' + icon('image') + 'Fișe și poze</button>' +
        '<button type="button" class="k-btn db-glass" data-go="comision">' + icon('wallet') + 'Salariul meu</button>' +
        '<button type="button" class="k-btn db-glass" data-go="traininguri">' + icon('book') + 'Traininguri</button>'
      : '<button type="button" class="k-btn is-accent" data-go="incasari" data-then="incasari:new">' + icon('wallet') + 'Încasare</button>' +
        '<button type="button" class="k-btn db-glass" data-go="programari" data-then="calendar:new">' + icon('calendar') + 'Programare</button>' +
        '<button type="button" class="k-btn db-glass" data-go="pipeline" data-then="pipeline:new">' + icon('userPlus') + 'Lead</button>' +
        (callNow.length ? '<button type="button" class="k-btn db-glass" data-go="pipeline" data-then="pipeline:queue">' + icon('zap') + 'Coada de apeluri · ' + callNow.length + '</button>' : '');
    const custom = '<button type="button" class="k-btn db-glass db-custom" data-act="customize" title="Alege cifrele și secțiunile panoului">' + icon('sliders') + 'Personalizează</button>';
    // not clocked in yet on a day she works (16.11): one tap, first in the row (the same pontaj as Condică)
    const ck = D.myClock;
    const clockIn = ck && ck.works && !ck.checkIn && !D.impersonating ? '<button type="button" class="k-btn is-good db-clock-in" data-clock-in>' + icon('checkCircle') + 'Pontează sosirea</button>' : '';

    // Chart: clinic revenue for admin/reception; the cosmetician's own commission otherwise, by the day it came (Salariu's lines)
    const chartSrc = role === 'cosmetician' ? commDays : inc;
    const series30 = dailySeries(chartSrc, 30);
    const prev30 = (() => { const out = []; for (let i = 59; i >= 30; i--) { const d = K.addDays(today, -i); out.push(sumBy(chartSrc, d, d)); } return out; })();
    const stat = (cls, go, then, ic, label, value, fmt, key, sub, extra) =>
      '<button type="button" class="k-stat ' + cls + '" data-go="' + go + '"' + (then ? ' data-then="' + then + '"' : '') + '><div class="k-stat-top"><span class="k-stat-ic">' + icon(ic) + '</span>' + label + '</div>' +
      '<div class="k-stat-value" data-count="' + value + '"' + (fmt ? ' data-fmt="' + fmt + '"' : '') + ' data-key="' + key + '">0</div><div class="k-stat-sub">' + sub + '</div>' + (extra || '') + '</button>';
    // Pay this month: hers (staff) or the whole team's (owner). See "Salariu" / Echipa > Salarii.
    const lei2 = (v) => K.lei(v, v % 1 ? 2 : 0);
    const myPay = D.salary && D.salary.months && D.salary.months[0];
    const team = (D.admin && D.admin.payroll) || [];
    const tsum = (k) => team.reduce((a, r) => a + (Number(r[k]) || 0), 0);
    const payCard = D.isAdmin
      ? '<section class="k-card db-pay"><div class="k-card-head"><h3>' + icon('wallet') + 'Salarii · ' + esc(K.monthLabel(month)) + '</h3></div>' +
        '<b class="db-pay-total" data-count="' + Math.round(tsum('total')) + '" data-fmt="lei" data-key="db-payt">0 lei</b><span class="db-pay-sub">de plată până azi, toată echipa</span>' +
        '<div class="db-pay-lines"><div><span>Salarii de bază</span><b>' + K.lei(tsum('base')) + '</b></div><div><span>Ore suplimentare</span><b>' + lei2(tsum('overtimeLei')) + '</b></div><div><span>Comision + bonus</span><b>' + lei2(tsum('commission') + tsum('bonus') + tsum('manual')) + '</b></div>' +
          (tsum('managerBonus') ? '<div><span>Bonus 5% din profit</span><b>' + lei2(tsum('managerBonus')) + '</b></div>' : '') + '</div>' +
        '<button type="button" class="k-btn is-sm is-outline" data-go="angajati">' + icon('users') + 'Echipa · Salarii</button></section>'
      : myPay ? '<section class="k-card db-pay"><div class="k-card-head"><h3>' + icon('wallet') + 'Salariul meu · ' + esc(K.monthLabel(month)) + '</h3></div>' +
        '<b class="db-pay-total" data-count="' + myPay.total + '" data-fmt="lei" data-key="db-payme">0 lei</b><span class="db-pay-sub">în mână, până azi</span>' +
        '<div class="db-pay-lines"><div><span>Salariu de bază</span><b>' + (myPay.base ? K.lei(myPay.base) : 'încă nu') + '</b></div><div><span>Ore suplimentare</span><b>' + lei2(myPay.overtimeLei) + '</b></div>' +
        (D.isManager ? '<div data-db-mgbonus><span>Bonus estimat</span><b>se calculează…</b></div>' + (myPay.bonus ? '<div><span>Bonus recepție, până la schimbare</span><b>' + K.lei(myPay.bonus) + '</b></div>' : '')
          : myPay.hasBonus ? '<div><span>Bonus programări</span><b>' + K.lei(myPay.bonus) + '</b></div>' : '<div><span>Comision</span><b>' + lei2(myPay.commission) + '</b></div>') + (myPay.manual ? '<div><span>Comision adăugat</span><b>' + lei2(myPay.manual) + '</b></div>' : '') + '</div>' +
        '<button type="button" class="k-btn is-sm is-outline" data-go="comision">' + icon('wallet') + 'Detalii</button></section>' : '';
    // the manager (16.11): her own pay is the base plus HER bonus (5% of the profit, estimated), the same as in Salariu, not
    // the reception's booking bonus; it is read after the page is drawn and written into the card
    if (D.isManager && myPay) {
      const fill = (v) => {
        const m = v && v.month, est = m && !m.final && m.estimate ? Number(m.estimate.bonus) || 0 : 0, fin = m && m.final ? Number(m.final.lei) || 0 : null;
        const line = document.querySelector('[data-db-mgbonus]'); if (!line) return;
        line.querySelector('span').textContent = fin != null ? 'Bonus' : 'Bonus estimat';
        line.querySelector('b').textContent = fin != null ? K.lei(fin) : m && m.estimate ? K.lei(est) : 'după costurile lunii';
        const tot = line.closest('.db-pay') && line.closest('.db-pay').querySelector('.db-pay-total');
        if (tot && est) { tot.dataset.count = Math.round(myPay.total + est); tot.textContent = K.lei(Math.round(myPay.total + est)); const sub = tot.nextElementSibling; if (sub) sub.textContent = 'în mână, cu bonusul estimat'; }
      };
      const hit = MGB.month === month && Date.now() - MGB.at < 5 * 60e3 ? MGB.v : null;
      if (hit) setTimeout(() => fill(hit), 0);
      else K.api('/api/portal-salariu?view=manager&month=' + encodeURIComponent(month)).then((v) => { MGB.month = month; MGB.v = v; MGB.at = Date.now(); fill(v); })
        .catch(() => { const b = document.querySelector('[data-db-mgbonus] b'); if (b) b.textContent = 'în Salariu'; });
    }
    // Reception: the booking bonus at a glance (average per clocked-in day, the steps)
    const bk = myPay && myPay.booking && !myPay.booking.frozen ? myPay.booking : null; // the manager's frozen one: in Salariu only
    const bonusCard = bk ? '<section class="k-card db-book"><div class="k-card-head"><h3>' + icon('trophy') + 'Bonusul de programări</h3><a class="k-btn is-sm is-outline" href="#comision" data-go="comision">Detalii' + icon('arrow') + '</a></div>' +
      '<div class="db-book-row"><div><b>' + avg1(bk.avg) + '</b><span>programări / zi în medie</span></div><div class="' + (bk.lei ? 'is-on' : '') + '"><b>' + K.lei(bk.lei) + '</b><span>bonus acum</span></div></div>' +
      '<div class="db-book-steps">' + bk.tiers.slice().sort((a, b) => a.min - b.min).map((t) => '<span class="' + (bk.avg >= t.min ? 'is-on' : '') + '">' + t.min + '+ · ' + K.lei(t.lei) + '</span>').join('') + '</div>' +
      (bk.next ? '<p class="db-book-next">' + (bk.days ? 'Încă ' + avg1(Math.max(0.1, Math.ceil((bk.next.min - bk.avg) * 10) / 10)) + ' pe zi pentru ' + K.lei(bk.next.lei) + '.' : 'Pontează sosirea și pornește media de azi.') + '</p>' : '<p class="db-book-next">Treapta cea mai mare. Bravo!</p>') + '</section>' : '';

    // ---- every KPI this account may put on its Panou (its own choice, K.prefs 'dash.kpis')
    const lastMonthSum = sumBy(inc, prevMonth + '-01', K.addDays(month + '-01', -1));
      if (D.isManager && D.manager && D.manager.toFix) summary.push('<a href="#condica" data-go="condica">' + K.plural(D.manager.toFix, 'pontaj de rezolvat', 'pontaje de rezolvat') + '</a>'); // hers only, not the owner's
    const monthAll = inc.filter((s) => K.monthOf(s.date) === month), monthInc = K.pays(monthAll), monthBack = K.refundsOf(monthAll);
    const byCity = (c) => K.net(monthAll.filter((s) => s.location === c));
    const upsMonth = monthInc.filter((s) => Number(s.upsell) > 0);
    const dayOf = (iso) => (iso ? K.iso(new Date(iso)) : '');
    const newToday = L.filter((l) => dayOf(l.createdAt) === today);
    const newMonth = L.filter((l) => dayOf(l.createdAt).slice(0, 7) === month);
    const bookedNow = L.filter((l) => l.kind === 'booked');
    const wonMonth = L.filter((l) => l.kind === 'won' && dayOf(l.stageChangedAt).slice(0, 7) === month);
    const pipeValue = working.reduce((a, l) => a + (Number(l.value) || 0), 0);
    const myUpsMonth = ms.filter((s) => K.monthOf(s.date) === month);
    const mineLive = mineToday.filter((a) => a.status !== 'anulata');
    const ALL = ['admin', 'receptie', 'cosmetician'], DESK = ['admin', 'receptie'], STAFF = ['receptie', 'cosmetician'];
    const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
    const KPI = {
      incToday: { label: 'Încasat azi', group: 'Încasări', roles: DESK, html: () => stat('is-accent', 'incasari', '', 'wallet', 'Încasat azi', todaySum, 'lei', 'db-today', delta(todaySum, yesterday) + K.plural(todayCount, 'încasare', 'încasări'), K.spark(spark14)) },
      incYesterday: { label: 'Încasat ieri', group: 'Încasări', roles: DESK, html: () => stat('is-accent', 'incasari', '', 'wallet', 'Încasat ieri', yesterday, 'lei', 'db-yday', K.dateLong(K.addDays(today, -1))) },
      mtd: { label: 'Încasări luna aceasta', group: 'Încasări', roles: ['admin'], html: () => stat('is-good', 'incasari', '', 'trend', 'Luna aceasta', mtd, 'lei', 'db-mtd', delta(mtd, prevMtd) + 'vs ' + K.MON_S[Number(prevMonth.slice(5)) - 1] + '.') },
      lastMonth: { label: 'Încasări luna trecută', group: 'Încasări', roles: ['admin'], html: () => stat('is-info', 'incasari', '', 'calendar', 'Luna trecută', lastMonthSum, 'lei', 'db-lm', esc(K.monthLabel(prevMonth))) },
      perDay: { label: 'Medie pe zi, luna aceasta', group: 'Încasări', roles: ['admin'], html: () => stat('is-info', 'incasari', '', 'trend', 'Medie pe zi', Math.round(mtd / Math.max(1, dayOfMonth)), 'lei', 'db-perday', 'în ' + dayOfMonth + ' zile din lună') },
      ticket: { label: 'Bon mediu, luna aceasta', group: 'Încasări', roles: ['admin'], html: () => stat('is-info', 'incasari', '', 'wallet', 'Bon mediu', Math.round(mtd / Math.max(1, monthInc.length)), 'lei', 'db-ticket', K.plural(monthInc.length, 'încasare', 'încasări') + ' luna asta') },
      incCountMonth: { label: 'Nr. încasări luna aceasta', group: 'Încasări', roles: ['admin'], html: () => stat('is-info', 'incasari', '', 'wallet', 'Încasări luna asta', monthInc.length, '', 'db-incn', 'plăți înregistrate') },
      incTM: { label: 'Timișoara, luna aceasta', group: 'Încasări', roles: ['admin'], html: () => stat('is-accent', 'incasari', '', 'pin', 'Timișoara', byCity('Timișoara'), 'lei', 'db-tm', 'încasări luna asta') },
      incAR: { label: 'Arad, luna aceasta', group: 'Încasări', roles: ['admin'], html: () => stat('is-accent', 'incasari', '', 'pin', 'Arad', byCity('Arad'), 'lei', 'db-ar', 'încasări luna asta') },
      refundsMonth: { label: 'Rambursări luna aceasta', group: 'Încasări', roles: ['admin'], html: () => stat(monthBack.lei ? 'is-warn' : 'is-info', 'incasari', '', 'undo', 'Rambursări', Math.round(monthBack.lei), 'lei', 'db-rf', monthBack.count ? K.plural(monthBack.count, 'rambursare', 'rambursări') + ' · ' + String(monthBack.pct).replace('.', ',') + '% din încasări' : 'niciuna luna asta') },
      upsellsMonth: { label: 'Upselluri luna aceasta', group: 'Încasări', roles: ['admin'], html: () => stat('is-good', 'incasari', '', 'trophy', 'Upselluri luna asta', upsMonth.length, '', 'db-ups', K.lei(upsMonth.reduce((a, s) => a + Number(s.upsell || 0), 0)) + ' valoare') },
      apptsToday: { label: 'Programări azi', group: 'Programări', roles: DESK, html: () => stat('is-info', 'programari', '', 'calendar', 'Programări azi', live.length, '', 'db-appts', confirmed + ' confirmate · ' + appts.filter((a) => a.status === 'finalizata').length + ' finalizate') },
      unconfirmed: { label: 'De confirmat azi', group: 'Programări', roles: DESK, html: () => stat(unconfirmed.length ? 'is-warn' : 'is-good', 'programari/azi/de-confirmat', '', 'checkCircle', 'De confirmat', unconfirmed.length, '', 'db-unconf', confirmed + ' confirmate din ' + live.length + ' azi') },
      doneToday: { label: 'Finalizate azi', group: 'Programări', roles: DESK, html: () => stat('is-good', 'programari', '', 'checkCircle', 'Finalizate azi', appts.filter((a) => a.status === 'finalizata').length, '', 'db-done', 'din ' + live.length + ' programări') },
      cancelledToday: { label: 'Anulate azi', group: 'Programări', roles: DESK, html: () => stat('is-bad', 'programari', '', 'alert', 'Anulate azi', appts.filter((a) => a.status === 'anulata').length, '', 'db-canc', 'programări anulate') },
      mineToday: { label: 'Clientele mele azi', group: 'Programări', roles: ['cosmetician'], html: () => stat('is-info', 'programari', '', 'calendar', 'Clientele mele azi', mineLive.length, '', 'db-mine', mineToday.filter((a) => a.status === 'confirmata').length + ' confirmate · ' + mineToday.filter((a) => a.status === 'finalizata').length + ' finalizate') },
      callNow: { label: 'De sunat acum', group: 'Leaduri', roles: DESK, html: () => stat(callNow.length ? 'is-bad db-hot' : 'is-good', 'pipeline', 'pipeline:queue', 'zap', 'De sunat acum', callNow.length, '', 'db-call', leadsData ? working.length + ' leaduri active în pipeline' : 'se încarcă…') },
      leadsActive: { label: 'Leaduri active', group: 'Leaduri', roles: DESK, html: () => stat('is-info', 'pipeline', '', 'users', 'Leaduri active', working.length, '', 'db-lact', K.lei(pipeValue) + ' în pipeline') },
      leadsNewToday: { label: 'Leaduri noi azi', group: 'Leaduri', roles: DESK, html: () => stat('is-accent', 'pipeline', '', 'userPlus', 'Leaduri noi azi', newToday.length, '', 'db-lnew', K.plural(newMonth.length, 'lead', 'leaduri') + ' luna asta') },
      leadsNewMonth: { label: 'Leaduri noi luna aceasta', group: 'Leaduri', roles: DESK, html: () => stat('is-accent', 'pipeline', '', 'userPlus', 'Leaduri luna asta', newMonth.length, '', 'db-lmon', newToday.length + ' azi') },
      leadsBooked: { label: 'Leaduri programate', group: 'Leaduri', roles: DESK, html: () => stat('is-info', 'pipeline', '', 'calendar', 'Programați', bookedNow.length, '', 'db-lbook', 'în etapa de programare') },
      leadsWon: { label: 'Câștigați luna aceasta', group: 'Leaduri', roles: DESK, html: () => stat('is-good', 'pipeline', '', 'trophy', 'Câștigați luna asta', wonMonth.length, '', 'db-lwon', pct(newMonth.filter((l) => l.kind === 'won').length, newMonth.length) + '% din leadurile lunii') },
      pendingApprovals: { label: 'Upselluri de aprobat', group: 'Echipa', roles: ['admin'], html: () => stat(pending ? 'is-warn' : 'is-good', 'aprobari', '', 'shield', 'De aprobat', pending, '', 'db-pending', 'upselluri în așteptare') },
      payroll: { label: 'Salarii luna aceasta (echipa)', group: 'Echipa', roles: ['admin'], html: () => stat('is-info', 'angajati', '', 'users', 'Salarii luna asta', Math.round(tsum('total')), 'lei', 'db-payroll', 'de plată până azi') },
      tasksOpen: { label: 'Sarcinile mele', group: 'Echipa', roles: ['receptie'], html: () => stat(tasksOpen ? 'is-warn' : 'is-good', 'automatizari', '', 'checkCircle', 'Sarcini', tasksOpen, '', 'db-tasks', 'de făcut') },
      commToday: { label: 'Câștigat azi', group: 'Salariul meu', roles: ['cosmetician'], html: () => stat('is-good', 'comision', '', 'trophy', 'Câștigat azi', earnToday, 'lei', 'db-earn', packsToday ? K.plural(packsToday, 'pachet', 'pachete') + ' vândute azi' : 'pachet pe program: până la 350 lei') },
      commMonth: { label: 'Comision luna aceasta', group: 'Salariul meu', roles: ['cosmetician'], html: () => stat('is-good', 'comision', '', 'percent', 'Comision luna aceasta', commMonth, 'lei', 'db-comm', delta(commMonth, commPrev) + 'aprobat', K.spark(dailySeries(chartSrc, 14).map((x) => x.v), { color: 'var(--good)' })) },
      commPending: { label: 'Comision în așteptare', group: 'Salariul meu', roles: ['cosmetician'], html: () => stat('is-warn', 'comision', '', 'clock', 'În așteptare', Math.round(pendingEst), 'lei', 'db-pend', K.plural(pendingMine.length, 'upsell', 'upselluri') + ' · estimat') },
      attributed: { label: 'Încasări atribuite mie', group: 'Salariul meu', roles: ['cosmetician'], html: () => stat('is-accent', 'incasari', '', 'wallet', 'Încasări atribuite', attributed, 'lei', 'db-attr', 'tratamente efectuate de tine luna asta') },
      myUpsells: { label: 'Upsellurile mele luna aceasta', group: 'Salariul meu', roles: ['cosmetician'], html: () => stat('is-good', 'comision', '', 'trophy', 'Upselluri luna asta', myUpsMonth.length, '', 'db-myups', K.lei(myUpsMonth.reduce((a, s) => a + Number(s.amount || 0), 0)) + ' valoare') },
      myPay: { label: 'Salariul meu până azi', group: 'Salariul meu', roles: STAFF, html: () => stat('is-good', 'comision', '', 'wallet', 'Salariul meu', myPay ? Math.round(myPay.total) : 0, 'lei', 'db-mypay', 'în mână, până azi') },
      myOvertime: { label: 'Ore suplimentare (lei)', group: 'Salariul meu', roles: STAFF, html: () => stat('is-info', 'comision', '', 'clock', 'Ore suplimentare', myPay ? Math.round(myPay.overtimeLei || 0) : 0, 'lei', 'db-myot', 'luna asta') },
      bookingAvg: { label: 'Programări pe zi (bonus)', group: 'Salariul meu', roles: ['receptie'], html: () => stat('is-accent', 'comision', '', 'trophy', 'Programări / zi', bk ? bk.avg : 0, '', 'db-bkavg', bk ? 'bonus acum ' + K.lei(bk.lei) : 'pontează ca să pornească media') },
    };
    const DEF_KPI = { admin: ['incToday', 'mtd', 'apptsToday', ownDesk ? 'callNow' : 'leadsNewToday'], receptie: ['incToday', 'unconfirmed', 'apptsToday', 'callNow'], cosmetician: ['commToday', 'commMonth', 'mineToday', 'commPending'] };
    const mineKpi = Object.keys(KPI).filter((k) => KPI[k].roles.includes(role));
    const chosenKpi = (K.prefs.get('dash.kpis', null) || DEF_KPI[role] || []).filter((k) => mineKpi.includes(k));
    const kpis = chosenKpi.map((k) => KPI[k].html()).join('');

    // ---- the page's blocks, in her order (K.prefs 'dash.blocks')
    const BLOCK = {
      chart: { label: role === 'cosmetician' ? 'Graficul comisionului' : 'Graficul încasărilor', size: 'wide', ok: true },
      pay: { label: D.isAdmin ? 'Salariile echipei' : 'Salariul meu', size: 'narrow', ok: !!payCard },
      // a cosmetician's own 1.500 lei a day (net of the refunds), the same bar as the manager's condition (portal-money.js)
      target: { label: 'Încasat pe zi lucrată', size: 'narrow', ok: role === 'cosmetician' && !!(D.salary && D.salary.dayTarget && K.dayTargetHtml) },
      today: { label: role === 'cosmetician' ? 'Clientele mele azi' : 'Ziua de azi', size: 'wide', ok: true },
      bonus: { label: 'Bonusul de programări', size: 'narrow', ok: !!bonusCard },
      earn: { label: 'Câștigul meu (bonus și echipă)', size: 'wide', ok: role === 'cosmetician' && !!(payNow && (payNow.pack || payNow.team)) },
      team: { label: 'Echipa în pipeline', size: 'full', ok: !!D.isAdmin },
    };
    const DEF_BLOCKS = ['earn', 'chart', 'pay', 'target', 'today', 'bonus', 'team'];
    const chosenBlocks = (K.prefs.get('dash.blocks', null) || DEF_BLOCKS).filter((b) => BLOCK[b] && BLOCK[b].ok);
    // her target is new (16.11): a saved order from before it gets it after her pay
    if (BLOCK.target.ok && !(K.prefs.get('dash.blocks', null) || DEF_BLOCKS).includes('target')) chosenBlocks.splice(Math.max(0, chosenBlocks.indexOf('pay') + 1), 0, 'target');
    // the earnings card is new (20.11): first, also in an order saved before it
    if (BLOCK.earn.ok && !(K.prefs.get('dash.blocks', null) || DEF_BLOCKS).includes('earn')) chosenBlocks.unshift('earn');
    customizeCtx = { KPI, mineKpi, DEF: DEF_KPI[role] || [], BLOCK, DEF_BLOCKS: DEF_BLOCKS.filter((b) => BLOCK[b].ok), kpiNow: chosenKpi, blocksNow: chosenBlocks };
    const blockHtml = {
      chart: () => '<section class="k-card db-chart-card"><div class="k-card-head"><h3>' + icon('trend') + (role === 'cosmetician' ? 'Comisionul meu' : 'Încasări') + ' · ultimele 30 de zile</h3>' +
        '<div class="k-legend"><span><i style="background:var(--accent)"></i>Ultimele 30 zile · ' + K.lei(series30.reduce((a, x) => a + x.v, 0)) + '</span><span><i style="background:var(--muted-2)"></i>Cele 30 dinainte</span></div></div>' +
        '<div data-chart data-sig="' + series30.map((x) => Math.round(x.v)).join(',') + '|' + prev30.map((v) => Math.round(v)).join(',') + '"></div></section>',
      pay: () => payCard,
      target: () => (BLOCK.target.ok ? K.dayTargetHtml(D.salary.dayTarget, me.name) : ''),
      // the owner's Panou (new look) has no KPI row: what comes next today sits here, once (the appointments, who to call)
      today: () => '<section class="k-card db-today"><div class="k-card-head"><h3>' + icon('clock') + (role === 'cosmetician' ? 'Clientele mele azi' : 'Ziua de azi') + '</h3>' +
        (D.isAdmin && document.documentElement.classList.contains('ui-nou') ? '<div class="db-today-meta"><span><b>' + live.length + '</b> ' + (live.length === 1 ? 'programare' : 'programări') + (confirmed ? ' · ' + confirmed + ' confirmate' : '') + '</span>' +
          (leadsData && ownDesk ? '<button type="button" class="k-btn is-sm ' + (callNow.length ? 'is-accent' : 'is-outline') + '" data-go="pipeline" data-then="pipeline:queue">' + icon('zap') + 'De sunat · ' + callNow.length + '</button>' : '') + '</div>' : '') + '<a class="k-btn is-sm is-outline" href="#programari" data-go="programari">Calendar' + icon('arrow') + '</a></div>' +
        '<div class="db-timeline" data-timeline>' + timelineHtml(role === 'cosmetician' ? mineToday : appts, role === 'cosmetician' ? myBreak : null) + '</div></section>',
      earn: () => {
        const P = payNow && payNow.pack;
        const third = packsToday >= 2;
        return '<section class="k-card db-earn-card"><div class="k-card-head"><h3>' + icon('trophy') + 'Câștigul tău</h3><a class="k-btn is-sm is-outline" href="#comision" data-go="comision">Salariu' + icon('arrow') + '</a></div>' +
          '<div class="db-earn"><div><span>Câștigat azi</span><b>' + K.lei(earnToday) + '</b><small>' + K.plural(packsToday, 'pachet', 'pachete') + ' · ' + K.plural(plansToday, 'program', 'programe') + (earnToday > 0 ? ' · se plătește cu salariul' : '') + '</small></div>' +
          '<div><span>Luna asta</span><b>' + K.lei(commMonth + ((payNow && payNow.plan && payNow.plan.lei) || 0)) + '</b><small>comision și bonusuri</small></div></div>' +
          (waitingLei ? '<p class="db-earn-next">' + icon('wallet') + '<span><b>+' + K.lei(waitingLei) + '</b> te așteaptă de la ' + K.plural(waitingN, 'clientă', 'cliente') + ' care mai au de plătit din pachet.</span></p>' : '') +
          (P && today >= P.from ? '<p class="db-earn-next">' + icon('zap') + '<span>Următorul pachet vândut pe programul recomandat îți aduce <b>100-350 lei</b>' + (third ? ' <b>+50</b>, fiind a ' + (packsToday + 1) + '-a vânzare de azi' : packsToday === 1 ? '. De la a 3-a vânzare din zi, încă +50 la fiecare' : '') + '.</span></p>' : P ? '<p class="db-earn-next">' + icon('zap') + '<span>De la ' + esc(K.dateShort(P.from)) + ': 100-350 lei la fiecare pachet de 1.500+ lei.</span></p>' : '') +
          '</section>' + (K.teamHtml && payNow.team ? K.teamHtml(payNow).replace('class="k-card cb-sec pk-team"', 'class="k-card cb-sec pk-team db-team-prize"') : '');
      },
      bonus: () => bonusCard,
      team: () => '<section class="k-card db-team"><div class="k-card-head"><h3>' + icon('users') + 'Ce face echipa</h3><a class="k-btn is-sm is-outline" href="#activitate" data-go="activitate">Activitate' + icon('arrow') + '</a></div><div data-team>' + teamHtml(L) + '</div></section>',
    };

    const root = panel.querySelector('.db-root');
    const parts = [];
    if ((D.isAdmin || D.isManager) && window.C360Kpi) parts.push({ key: 'views', html: viewsHtml().replace('<div class="db-views">', '<div class="db-views" data-part="views">') });
    parts.push({ key: 'hero', html:
      // ---------------- hero (its moving background stays put between refreshes: the piece is replaced only when its text changes)
      '<section class="db-hero" data-part="hero">' +
        '<div class="db-aurora" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>' +
        '<div class="db-hero-main">' +
          '<div class="db-date">' + icon(dayIcon()) + '<span>' + esc(K.dateLong(today)) + '</span><span class="k-live">în timp real</span></div>' +
          '<h2>' + greeting() + ', ' + esc(first) + '</h2>' +
          '<p class="db-summary">Ai ' + summary.join(', ').replace(/, ([^,]*)$/, ' și $1') + '.</p>' +
          '<div class="db-actions">' + clockIn + actions + custom + '</div>' +
        '</div>' +
        '<div class="db-clock" aria-label="Ora"><div class="db-time" data-time></div>' +'<div class="db-secs"><svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="20" class="db-secs-track"/><circle cx="24" cy="24" r="20" class="db-secs-arc" pathLength="60" data-arc/></svg><b data-sec>--</b></div></div>' +
      '</section>' });

    // ---------------- the day of each clinic (the owner and the manager, 15.11: bookings by state, collected, leads and how
    // fast they were reached, messages waiting, the ads of today, the manager's signals; portal-kpi.js fills it)
    const control = (D.isAdmin || D.isManager) && window.C360Kpi && window.C360Kpi.today;
    if (control) parts.push({ key: 'control', html: '<section class="kq-today" data-part="control" data-kq-today aria-label="Azi pe clinici"></section>' });
    // ---------------- the KPIs and blocks she chose (Personalizează)
    if (kpis) parts.push({ key: 'kpis', html: '<div class="db-kpis" data-part="kpis">' + kpis + '</div>' });
    parts.push({ key: 'blocks', html: '<div class="db-blocks" data-part="blocks"></div>',
      children: chosenBlocks.map((b) => ({ key: 'b:' + b, html: '<div class="db-b is-' + BLOCK[b].size + '" data-part="b:' + b + '">' + blockHtml[b]() + '</div>' })) });
    K.patch(root, parts);
    if (control) window.C360Kpi.today(root.querySelector('[data-kq-today]'), leadsData ? L : null);

    // the chart is drawn into its box when the box is new (its numbers are in its mark, so a change makes a new box)
    const chartBox = root.querySelector('[data-chart]');
    if (chartBox && !chartBox.children.length) K.chart(chartBox, {
      labels: series30.map((x) => K.dateShort(x.d)), height: 230, format: K.lei, axis: (v) => (v >= 1000 ? (Math.round(v / 100) / 10).toLocaleString('ro-RO') + 'k' : Math.round(v)),
      series: [
        // the chart draws from 0 up: a day a refund took more than came in is drawn at 0 (its sum stays in the tip and the legend)
        { name: 'Perioada anterioară', values: prev30.map((v) => Math.max(0, v)), color: 'var(--muted-2)', kind: 'line', dashed: true },
        { name: 'Încasări', values: series30.map((x) => Math.max(0, x.v)), color: 'var(--accent)' },
      ],
      tip: (i) => '<b>' + esc(K.dateLong(series30[i].d)) + '</b><span><i style="background:var(--accent)"></i>' + K.lei(series30[i].v) + '</span><span><i style="background:var(--muted-2)"></i>cu 30 zile înainte: ' + K.lei(prev30[i]) + '</span>',
      onClick: (i) => { K.go('incasari'); setTimeout(() => K.emit('incasari:day', series30[i].d), 250); },
    });
    firstPaint = false;
    K.countAll(root);
    tick(new Date());
  }

  function timelineHtml(appts, brk) {
    const list = appts.slice().sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
    // her break, in its place among her clients (read-only: reception or the manager moves it)
    const brkHtml = brk ? '<li class="db-tl-item is-brk" data-go="programari" data-time="' + esc(brk.from) + '"><span class="db-tl-time">' + esc(brk.from) + '<small>' + esc(brk.to) + '</small></span><span class="db-tl-dot"></span>' +
      '<div class="db-tl-card"><div class="db-tl-top"><b>Pauza ta: ' + esc(brk.from) + '-' + esc(brk.to) + '</b>' + (brk.moved ? '<span class="k-tag is-warn">mutată</span>' : '') + '</div></div></li>' : '';
    if (brk && !list.length) return '<ol class="db-tl">' + brkHtml + '</ol>';
    if (brk) {
      const out = [];
      let put = false;
      list.forEach((a) => { if (!put && (a.time || '99') > brk.from) { out.push(null); put = true; } out.push(a); });
      if (!put) out.push(null);
      return '<ol class="db-tl">' + out.map((a) => (a ? timelineItem(a) : brkHtml)).join('') + '</ol>';
    }
    if (!list.length) return K.empty('calendar', 'Nicio programare azi', 'Când apar programări, le vezi aici în ordinea orei.', K.frontDesk && K.frontDesk() ? '<button type="button" class="k-btn is-sm is-primary" data-go="programari" data-then="calendar:new">' + icon('plus') + 'Adaugă programare</button>' : '');
    return '<ol class="db-tl">' + list.map(timelineItem).join('') + '</ol>';
  }
  function timelineItem(a) {
    const st = STATUS[a.status] || { label: a.status, tone: '' };
    return '<li class="db-tl-item is-' + a.status + '" data-appt="' + esc(a.id) + '" data-time="' + esc(a.time || '') + '">' +
        '<span class="db-tl-time">' + esc(a.time || '-') + (a.endTime && a.endTime > (a.time || '') ? '<small>' + esc(a.endTime) + '</small>' : '') + '</span><span class="db-tl-dot"></span>' +
        '<div class="db-tl-card"><div class="db-tl-top"><b>' + esc(a.clientName || '-') + '</b><span class="k-tag is-' + st.tone + '">' + st.label + '</span></div>' +
        '<div class="db-tl-sub">' + esc(a.treatment || '') + ' · ' + esc(a.location || '') + (a.cosmeticianName ? ' · ' + esc(a.cosmeticianName) : '') + '</div></div></li>';
  }

  // Admin: what the team (reception) did in the pipeline, latest actions + today's counters per person.
  function teamHtml(L) {
    if (!leadsData) return '<div class="k-skel" style="height:120px"></div>';
    const acts = [];
    const ROBOTS = ['Facebook Lead Ads', 'WhatsApp automat', 'Formular site', 'Automatizare', 'Calendar'];
    L.forEach((l) => (l.activities || []).forEach((a) => { if (a.author && a.type !== 'created' && !ROBOTS.includes(a.author)) acts.push({ a, l }); }));
    acts.sort((x, y) => (x.a.at < y.a.at ? 1 : -1));
    const today = K.today();
    const per = {};
    acts.forEach(({ a }) => {
      if (K.iso(new Date(a.at)) !== today) return;
      const p = per[a.author] = per[a.author] || { contact: 0, booking: 0, stage: 0, total: 0 };
      p.total++;
      if (a.type === 'contact') p.contact++;
      if (a.type === 'booking') p.booking++;
      if (a.type === 'stage') p.stage++;
    });
    // everything the team changed today (Activitate), not only the pipeline
    const all = {};
    (actData || []).filter((l) => K.iso(new Date(l.at)) === today).forEach((l) => { all[l.name] = (all[l.name] || 0) + 1; if (!per[l.name]) per[l.name] = { contact: 0, booking: 0, stage: 0, total: 0 }; });
    Object.keys(per).forEach((n) => { per[n].all = all[n] || per[n].total; });
    const people = Object.keys(per).sort((a, b) => per[b].all - per[a].all);
    const verb = (a) => a.type === 'contact' ? (a.channel === 'whatsapp' ? 'a scris pe WhatsApp' : 'a sunat') : a.type === 'booking' ? 'a programat' : a.type === 'stage' ? 'a mutat' : a.type === 'note' ? 'a notat la' : a.type === 'followup' ? 'a setat follow-up la' : 'a actualizat';
    const OUT = { raspuns: 'a răspuns', interesat: 'interesată', programat: 'vrea programare', revine: 'revine', nu_raspunde: 'nu răspunde', refuz: 'nu e interesată', numar_gresit: 'număr greșit' };
    return (people.length ? '<div class="db-team-people">' + people.map((n) =>
      '<div class="db-person">' + K.avatar(n, 34) + '<div><b>' + esc(n) + '</b><span>azi: ' + per[n].all + (per[n].all === 1 ? ' modificare' : ' modificări') + (per[n].contact || per[n].booking ? ' · ' + per[n].contact + ' contactări · ' + per[n].booking + ' programări' : '') + '</span></div></div>').join('') + '</div>'
      : '<p class="k-muted" style="margin:0 0 .8rem">Nimeni n-a lucrat încă azi.</p>') +
      ((actData || []).length ? '<ol class="db-feed">' + actData.slice(0, 7).map((l) =>
        '<li data-go="' + esc(l.go || 'activitate') + '">' + K.avatar(l.name, 26) + '<div><span><b>' + esc(l.name) + '</b> ' + esc(l.verb) + (l.subject ? ' <b>' + esc(l.subject) + '</b>' : '') +
        (l.detail ? ' · ' + esc(l.detail) : '') + '</span><small data-ago="' + esc(l.at) + '">' + K.ago(l.at) + '</small></div></li>').join('') + '</ol>'
      : acts.length ? '<ol class="db-feed">' + acts.slice(0, 7).map(({ a, l }) =>
        '<li data-lead="' + esc(l.id) + '">' + K.avatar(a.author, 26) + '<div><span><b>' + esc(a.author) + '</b> ' + verb(a) + ' <b>' + esc(l.name) + '</b>' +
        (a.type === 'contact' && OUT[a.outcome] ? ' · ' + OUT[a.outcome] : a.type === 'stage' ? ' · ' + esc(a.text) : '') + '</span><small data-ago="' + esc(a.at) + '">' + K.ago(a.at) + '</small></div></li>').join('') + '</ol>'
        : K.empty('users', 'Încă nicio activitate', 'Apelurile, programările și mutările din pipeline apar aici în timp real.'));
  }

  // ------------------------------------------------------------------ live ticking
  function tick(now) {
    if (!panel || !K.isActive('panou')) return;
    setClock(now);
    if (now.getSeconds() % 20 === 0 || !panel.querySelector('.db-now')) placeNow(now);
    if (now.getSeconds() === 0) panel.querySelectorAll('[data-ago]').forEach((x) => { x.textContent = K.ago(x.dataset.ago); });
  }
  // Hero clock: each digit rolls in when it changes, seconds sweep a glowing ring.
  function setClock(now) {
    const box = panel.querySelector('[data-time]');
    if (!box) return;
    const str = K.pad(now.getHours()) + ':' + K.pad(now.getMinutes());
    if (box.children.length !== 5) {
      box.innerHTML = str.split('').map((ch) => (ch === ':' ? '<i class="db-colon">:</i>' : '<span class="db-dig"><span>' + ch + '</span></span>')).join('');
    } else {
      str.split('').forEach((ch, i) => {
        const slot = box.children[i];
        if (ch === ':') return;
        const cur = slot.lastElementChild;
        if (cur && cur.textContent === ch && !cur.classList.contains('out')) return;
        const n = document.createElement('span');
        n.textContent = ch;
        n.className = 'in';
        if (cur) { cur.classList.add('out'); setTimeout(() => cur.remove(), 650); }
        slot.appendChild(n);
      });
    }
    const s = now.getSeconds();
    const secEl = panel.querySelector('[data-sec]');
    if (secEl) secEl.textContent = K.pad(s);
    const arc = panel.querySelector('[data-arc]');
    if (arc) {
      arc.style.transition = s === 0 ? 'none' : '';
      arc.style.strokeDashoffset = String(60 - (s === 0 ? 60 : s));
    }
  }
  function placeNow(now) {
    const tl = panel.querySelector('.db-tl');
    if (!tl) return;
    const hm = K.pad(now.getHours()) + ':' + K.pad(now.getMinutes());
    let line = tl.querySelector('.db-now');
    if (!line) { line = document.createElement('li'); line.className = 'db-now'; line.innerHTML = '<span>' + hm + '</span><i></i>'; }
    line.querySelector('span').textContent = hm;
    const items = Array.from(tl.querySelectorAll('.db-tl-item'));
    let placed = false;
    items.forEach((it) => {
      const t = it.dataset.time;
      const past = t && t < hm;
      it.classList.toggle('is-past', !!past && !it.classList.contains('is-anulata'));
      const [h, m] = (t || '').split(':').map(Number);
      const mins = now.getHours() * 60 + now.getMinutes() - (h * 60 + m);
      it.classList.toggle('is-now', !!t && mins >= 0 && mins < 60 && !it.classList.contains('is-anulata') && !it.classList.contains('is-finalizata'));
      if (!placed && t && t > hm) { tl.insertBefore(line, it); placed = true; }
    });
    if (!placed) tl.appendChild(line);
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function skeleton() {
    return '<div class="k-skel" style="height:190px;border-radius:24px"></div><div class="k-grid c4" style="margin-top:1rem">' +
      '<div class="k-skel" style="height:118px"></div>'.repeat(4) + '</div><div class="k-skel" style="height:300px;margin-top:1rem"></div>';
  }

  K.section('panou', {
    mount,
    show() {
      firstPaint = true; // entering the tab animates; silent refreshes don't
      loadAct();
      if (!K.frontDesk()) leadsData = { leads: [] }; // cosmeticians don't work the pipeline
      if (!leadsData) {
        // Give the leads a moment so the first paint (and its animations) is the complete one.
        panel.querySelector('.db-root').innerHTML = skeleton();
        Promise.race([Promise.all([K.leads().then((j) => { leadsData = j; }).catch(() => { leadsData = { leads: [] }; }), K.prefs.load()]), sleep(900)]).then(render);
      } else K.prefs.load().then(render);
      clearInterval(timer);
      timer = setInterval(() => {
        if (!K.isActive('panou')) { clearInterval(timer); return; }
        if (!document.hidden && !K.drawerOpen && !K.frontDesk()) { K.emit('reload'); return; }
        if (!document.hidden && !K.drawerOpen) { K.leads(true).catch(() => {}).then(() => K.emit('reload')); }
      }, 60000);
    },
    data() { if (panel && K.isActive('panou')) render(); },
  });
  K.on('leads', (j) => { leadsData = j; });
})();
  // #panou/azi, #panou/kpi (Nuki, the guide): that page of the Panou (KPI: the owner and the manager)
  K.on('panou:sub', (t) => {
    if (t !== 'azi' && t !== 'kpi') return;
    if (t === 'kpi' && !(K.data && (K.data.isAdmin || K.data.isManager))) return;
    view = t;
    try { localStorage.setItem('c360.dash.view', view); } catch (err) { /* this visit only */ }
    firstPaint = true;
    if (panel && K.isActive('panou') && leadsData) render(); // (still loading: its first paint uses the view)
    if (K.glow) K.glow('.db-views [data-view="' + t + '"]', { max: 1 });
  });
