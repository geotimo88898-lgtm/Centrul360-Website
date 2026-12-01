// Centrul360 portal, work: "Sarcini" (the receptionist's list) and "Oferte" (the team's view of
// the live offers). Sarcini: every message to send with the WhatsApp text already written (from
// the automations) plus the to-dos she adds herself ("Adaugă sarcină"); one tap to send, one tap
// to tick off. Oferte: the same list as the website, read-only, with a copy button for WhatsApp.
(function () {
  'use strict';
  const K = window.K;
  const { esc, icon } = K;

  // =====================================================================================
  // SARCINI
  // =====================================================================================
  const TYPES = {
    reminder_azi: { label: 'Reminder azi', ic: 'bell', tone: 'accent', msg: 'reminder' },
    confirmare_programare: { label: 'Confirmare programare', ic: 'checkCircle', tone: 'good', msg: 'confirm' },
    lead_inactiv: { label: 'Lead inactiv', ic: 'zap', tone: 'warn', msg: '' },
    // From Admin → Automatizări: the message text comes already written by the flow.
    whatsapp: { label: 'WhatsApp', ic: 'chat', tone: 'good', msg: 'flow' },
    sarcina: { label: 'De făcut', ic: 'listCheck', tone: 'accent', msg: '' },
    // a package session done, nothing booked after it (api/_lib/package-next.js)
    pachet: { label: 'Ședința următoare', ic: 'gift', tone: 'accent', msg: '' },
  };
  const T = { tasks: [], done: [], filter: '', calls: [] };
  // her name: her contact card, on her history (2.12, K.person); a task with nobody on it keeps its own title
  const who = (name, id, phone, city, none) => (name && (id || phone) ? K.person({ name, id, phone, city }) : esc(name || none));
  let tpanel;

  function waText(a, kind) {
    const first = String(a.clientName || '').split(' ')[0];
    const day = K.relDay(a.date) === 'Azi' ? 'azi' : K.relDay(a.date) === 'Mâine' ? 'mâine' : 'pe ' + K.dateLong(a.date).toLowerCase();
    if (kind === 'reminder') return 'Bună, ' + first + '! Îți reamintim de programarea de ' + day + ' la ora ' + a.time + ' la Centrul360 ' + a.location + '. Te așteptăm!';
    return 'Bună, ' + first + '! Îți confirmăm programarea la Centrul360 ' + a.location + ' ' + day + ' la ora ' + a.time + (a.treatment ? ', pentru ' + a.treatment : '') + '. Răspunde cu DA pentru confirmare. Mulțumim!';
  }

  function mountTasks(p) {
    tpanel = p;
    tpanel.classList.add('k-panel', 'wk');
    tpanel.innerHTML =
      '<div class="k-head"><div><div class="k-eyebrow">Clinică</div><h2>Sarcini</h2></div>' +
      '<div class="k-head-actions"><button type="button" class="k-btn is-outline" data-act="refresh">' + icon('refresh') + 'Actualizează</button>' +
      '<button type="button" class="k-btn is-accent" data-act="add">' + icon('plus') + 'Adaugă sarcină</button></div></div>' +
      '<div data-body><div class="k-skel" style="height:140px"></div></div>';
    tpanel.addEventListener('click', onTaskClick);
  }
  async function loadTasks() {
    try {
      // one reading of every task (the ones due now, the ones for later, the ones ticked today): two readings at once
      // would run the automations twice
      const [all, lj] = await Promise.all([K.api('/api/portal-automation-tasks?all=1'), K.leads(true).catch(() => null)]);
      const today = K.today();
      const mine = (all.tasks || []);
      T.tasks = mine.filter((t) => t.status === 'pending' && (!t.dueDate || t.dueDate <= today)).sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
      T.later = mine.filter((t) => t.status === 'pending' && t.dueDate && t.dueDate > today).sort((a, b) => String(a.dueDate).localeCompare(String(b.dueDate)));
      // "Revin la ea" set in Pipeline: due today or already late, still open leads
      const end = new Date(); end.setHours(23, 59, 59, 999);
      T.calls = ((lj && lj.leads) || []).filter((l) => l.followUpAt && new Date(l.followUpAt) <= end && l.kind !== 'won' && l.kind !== 'lost')
        .sort((a, b) => (a.followUpAt < b.followUpAt ? -1 : 1));
      T.done = mine.filter((t) => t.status === 'done' && t.doneBy !== 'system' && t.doneAt && K.iso(new Date(t.doneAt)) === today);
      K.badge('automatizari', T.tasks.length); // the tab's number is the tasks due (the leads to call count in Pipeline)
      renderTasks();
    } catch (e) {
      tpanel.querySelector('[data-body]').innerHTML = K.empty('alert', 'Nu am putut încărca sarcinile', 'Verifică conexiunea și reîncearcă.', '<button type="button" class="k-btn is-primary" data-act="refresh">Reîncearcă</button>');
    }
  }
  function renderTasks() {
    const total = T.tasks.length + T.done.length;
    const pct = total ? (T.done.length / total) * 100 : 100;
    const counts = {};
    T.tasks.forEach((t) => { counts[t.type] = (counts[t.type] || 0) + 1; });
    const list = T.tasks.filter((t) => !T.filter || t.type === T.filter);
    // nothing at all today: one calm empty state, not a 0/0 ring above it saying the same thing
    const idle = !total && !T.calls.length;
    tpanel.querySelector('[data-body]').innerHTML = (idle ? '' :
      '<section class="k-card wk-progress">' + K.ring(pct, { size: 86, stroke: 9, inner: '<b class="wk-pct">' + T.done.length + '<small>/' + total + '</small></b>' }) +
        '<div><b>' + (T.tasks.length ? K.plural(T.tasks.length, 'sarcină de făcut', 'sarcini de făcut') + (T.calls.length ? ' · ' + K.plural(T.calls.length, 'lead de sunat', 'leaduri de sunat') : '') : T.calls.length ? K.plural(T.calls.length, 'lead de sunat', 'leaduri de sunat') : 'Totul e făcut pentru azi') + '</b>' +
        '<span>' + (T.done.length ? K.plural(T.done.length, 'sarcină bifată azi', 'sarcini bifate azi') : 'Nicio sarcină bifată încă azi') + '</span></div>' +
        (T.tasks.length > 1 ? '<button type="button" class="k-btn is-outline is-sm" data-act="all">' + icon('check') + 'Bifează toate</button>' : '') + '</section>') +
      (T.tasks.length ? '<div class="k-chips wk-chips"><button type="button" class="k-chip' + (!T.filter ? ' is-on' : '') + '" data-filter="">Toate<span>' + T.tasks.length + '</span></button>' +
        Object.keys(TYPES).filter((k) => counts[k]).map((k) => '<button type="button" class="k-chip' + (T.filter === k ? ' is-on' : '') + '" data-filter="' + k + '">' + icon(TYPES[k].ic) + TYPES[k].label + '<span>' + counts[k] + '</span></button>').join('') + '</div>' : '') +
      callsHtml() +
      (list.length ? '<div class="wk-list">' + list.map(taskHtml).join('') + '</div>'
        : T.calls.length ? '' : K.empty('checkCircle', 'Nimic de făcut azi', 'Adaugă o sarcină cu butonul de sus când ai ceva de ținut minte.')) +
      laterHtml() + doneHtml();
  }
  // the tasks for another day, folded: seen and removable, so one added for the wrong day isn't added twice
  function laterHtml() {
    if (!T.later || !T.later.length) return '';
    return '<details class="wk-later"><summary>' + icon('calendar') + 'Mai târziu<span>' + T.later.length + '</span></summary><div class="wk-list">' + T.later.map((t) =>
      '<article class="wk-task" data-task="' + esc(t.id) + '"><span class="k-icon-chip is-accent">' + icon('clock') + '</span><div class="wk-task-main"><div class="wk-task-top"><b>' + esc(t.clientName || 'Sarcină') + '</b><span class="k-tag">' + icon('calendar') + esc(K.relDay(t.dueDate)) + '</span></div>' +
      '<div class="wk-task-sub">' + esc(t.text || '') + '</div></div><button type="button" class="k-btn is-ghost is-sm" data-done="' + esc(t.id) + '" title="Gata, o scot">' + icon('check') + '</button></article>').join('') + '</div></details>';
  }
  // the tasks ticked today, folded: a wrong tap is undone here
  function doneHtml() {
    if (!T.done.length) return '';
    return '<details class="wk-later"><summary>' + icon('checkCircle') + 'Bifate azi<span>' + T.done.length + '</span></summary><div class="wk-list">' + T.done.map((t) =>
      '<article class="wk-task is-done"><span class="k-icon-chip is-good">' + icon('check') + '</span><div class="wk-task-main"><div class="wk-task-top"><b>' + esc(t.clientName || 'Sarcină') + '</b></div><div class="wk-task-sub">' + esc(t.text || t.message || '') + '</div></div>' +
      '<button type="button" class="k-btn is-ghost is-sm" data-reopen="' + esc(t.id) + '" title="Pune-o înapoi">' + icon('undo') + 'Înapoi</button></article>').join('') + '</div></details>';
  }
  // leads to call back today: they leave the list once the call is logged in Pipeline
  function callsHtml() {
    if (!T.calls.length) return '';
    const now = Date.now();
    return '<div class="wk-group-title">' + icon('phone') + 'De sunat azi<span>' + T.calls.length + '</span></div><div class="wk-list wk-calls">' + T.calls.map((l) => {
      const late = new Date(l.followUpAt).getTime() < now;
      const at = new Date(l.followUpAt);
      return '<article class="wk-task"><span class="k-icon-chip is-' + (late ? 'warn' : 'accent') + '">' + icon('phone') + '</span>' +
        '<div class="wk-task-main"><div class="wk-task-top"><b>' + who(l.name, '', l.phone, l.location, 'Lead') + '</b><span class="k-tag is-' + (late ? 'warn' : 'accent') + '">' + icon('clock') + (late ? 'întârziat, ' : '') + (K.iso(at) !== K.today() ? K.relDay(K.iso(at)).toLowerCase() + ' ' : '') + K.pad(at.getHours()) + ':' + K.pad(at.getMinutes()) + '</span>' +
          (l.location ? '<span class="k-tag">' + icon('pin') + esc(l.location) + '</span>' : '') + '</div>' +
          '<div class="wk-task-sub">' + esc([l.interest, l.nextAction].filter(Boolean).join(' · ') || 'Revin la ea, din Pipeline') + '</div></div>' +
        '<div class="wk-task-actions">' +
          (l.phone && /\d{6}/.test(String(l.phone).replace(/\D/g, '')) ? '<a class="k-icon-btn" href="' + K.tel(l.phone) + '" title="Sună">' + icon('phone') + '</a><a class="k-icon-btn" href="#mesaje" data-chat="' + esc(l.phone) + '" data-chat-name="' + esc(l.name || '') + '" data-chat-city="' + esc(l.location || '') + '" title="Conversația pe WhatsApp">' + icon('chat') + '</a>' : '') +
          '<button type="button" class="k-btn is-sm is-primary" data-lead="' + esc(l.id) + '">' + icon('user') + 'Deschide</button>' +
        '</div></article>';
    }).join('') + '</div>';
  }
  function taskHtml(t) {
    const ty = TYPES[t.type] || { label: t.type, ic: 'bell', tone: '' };
    if (ty.msg === 'flow' || t.type === 'sarcina' || t.type === 'pachet') return flowTaskHtml(t, ty);
    const a = t.appointment;
    const phone = a && a.clientPhone;
    return '<article class="wk-task" data-task="' + esc(t.id) + '"><span class="k-icon-chip is-' + ty.tone + '">' + icon(ty.ic) + '</span>' +
      '<div class="wk-task-main"><div class="wk-task-top"><b>' + (a ? who(a.clientName, a.clientId, a.clientPhone, a.location, ty.label) : esc(ty.label)) + '</b><span class="k-tag is-' + ty.tone + '">' + ty.label + '</span>' + (t.location ? '<span class="k-tag">' + icon('pin') + esc(t.location) + '</span>' : '') +
      (a && !phone ? '<span class="k-tag is-warn" title="Adaugă telefonul în programare ca să poți trimite din aplicație">' + icon('alert') + 'fără telefon</span>' : '') + '</div>' +
      '<div class="wk-task-sub">' + (a ? esc(K.relDay(a.date) + ' · ' + (a.time || 'fără oră') + ' · ' + (a.treatment || '') + (a.cosmeticianName ? ' · cu ' + a.cosmeticianName : '')) : esc(t.text)) + '</div>' +
      (a && ty.msg ? '<div class="wk-msg">' + esc(waText(a, ty.msg)) + '</div>' : '') + '</div>' +
      '<div class="wk-task-actions">' +
        (phone && ty.msg ? '<a class="k-btn is-sm wk-wa" href="#mesaje" data-sent="' + esc(t.id) + '" data-chat="' + esc(phone) + '" data-chat-text="' + esc(waText(a, ty.msg)) + '">' + icon('chat') + 'WhatsApp</a>' : '') +
        (phone ? '<a class="k-icon-btn" href="' + K.tel(phone) + '" title="Sună">' + icon('phone') + '</a>' : '') +
        (a ? '<button type="button" class="k-icon-btn" data-open="' + esc(a.id) + '" data-date="' + esc(a.date) + '" title="Deschide programarea">' + icon('calendar') + '</button>' : '') +
        '<button type="button" class="k-btn is-sm is-primary wk-done" data-done="' + esc(t.id) + '">' + icon('check') + 'Gata</button>' +
      '</div></article>';
  }
  // A task an automation created: its own title (the flow's name), message and phone.
  function flowTaskHtml(t, ty) {
    const a = t.appointment;
    const phone = t.phone || (a && a.clientPhone) || '';
    const msg = t.message || '';
    return '<article class="wk-task" data-task="' + esc(t.id) + '"><span class="k-icon-chip is-' + ty.tone + '">' + icon(ty.ic) + '</span>' +
      '<div class="wk-task-main"><div class="wk-task-top"><b>' + who(t.clientName || (a && a.clientName), a && a.clientId, phone, t.location || (a && a.location), ty.label) + '</b><span class="k-tag is-' + ty.tone + '">' + icon(t.type === 'pachet' ? ty.ic : 'zap') + esc(t.type === 'pachet' ? ty.label : t.title || ty.label) + '</span>' +
        (t.location ? '<span class="k-tag">' + icon('pin') + esc(t.location) + '</span>' : '') +
        (!phone && msg ? '<span class="k-tag is-warn">' + icon('alert') + 'fără telefon</span>' : '') + '</div>' +
      '<div class="wk-task-sub">' + (a ? esc(K.relDay(a.date) + ' · ' + (a.time || 'fără oră') + ' · ' + (a.treatment || '')) : msg ? '' : esc(t.text)) + '</div>' +
      (msg ? '<div class="wk-msg">' + esc(msg) + '</div>' : '') + '</div>' +
      '<div class="wk-task-actions">' +
        (phone && msg ? '<a class="k-btn is-sm wk-wa" href="#mesaje" data-sent="' + esc(t.id) + '" data-chat="' + esc(phone) + '" data-chat-text="' + esc(msg) + '">' + icon('chat') + 'WhatsApp</a>' : '') +
        (phone ? '<a class="k-icon-btn" href="' + K.tel(phone) + '" title="Sună">' + icon('phone') + '</a>' : '') +
        // the next session: the booking form opens with her already filled in
        (t.type === 'pachet' ? '<button type="button" class="k-btn is-sm is-outline" data-book-next="' + esc(t.id) + '">' + icon('calendar') + 'Programează</button>' : '') +
        (t.relatedLeadId ? '<button type="button" class="k-icon-btn" data-lead="' + esc(t.relatedLeadId) + '" title="Deschide leadul">' + icon('user') + '</button>' : '') +
        (a ? '<button type="button" class="k-icon-btn" data-open="' + esc(a.id) + '" data-date="' + esc(a.date) + '" title="Deschide programarea">' + icon('calendar') + '</button>' : '') +
        '<button type="button" class="k-btn is-sm is-primary wk-done" data-done="' + esc(t.id) + '">' + icon('check') + 'Gata</button>' +
      '</div></article>';
  }
  async function complete(id, el) {
    if (el) el.classList.add('is-leaving');
    try {
      await K.api('/api/portal-automation-tasks', { action: 'complete', id });
      const t = T.tasks.find((x) => x.id === id) || (T.later || []).find((x) => x.id === id);
      T.tasks = T.tasks.filter((x) => x.id !== id);
      T.later = (T.later || []).filter((x) => x.id !== id);
      if (t) T.done.push(t);
      K.badge('automatizari', T.tasks.length);
      setTimeout(renderTasks, el ? 280 : 0);
      K.ui().toast('Gata. O bifare greșită se anulează din „Bifate azi”.', 'success');
    } catch (e) { if (el) el.classList.remove('is-leaving'); K.ui().toast(K.errText(e), 'error'); }
  }
  async function onTaskClick(e) {
    const t = e.target;
    if (t.closest('[data-act="refresh"]')) return loadTasks();
    const ro = t.closest('[data-reopen]');
    if (ro) { try { await K.api('/api/portal-automation-tasks', { action: 'reopen', id: ro.dataset.reopen }); K.ui().toast('E din nou pe listă.', 'success'); loadTasks(); } catch (err) { K.ui().toast(K.errText(err), 'error'); } return; }
    if (t.closest('[data-act="add"]')) return addTask();
    if (t.closest('[data-act="all"]')) {
      if (!(await K.ui().confirm({ title: 'Bifezi toate sarcinile?', message: 'Fă asta doar dacă le-ai terminat pe toate.', confirmText: 'Bifează ' + T.tasks.length })) ) return;
      for (const x of T.tasks.slice()) await complete(x.id, null);
      K.ui().toast('Toate sarcinile sunt bifate.', 'success');
      return;
    }
    const f = t.closest('[data-filter]');
    if (f) { T.filter = f.dataset.filter; return renderTasks(); }
    const sent = t.closest('[data-sent]');
    if (sent) { // after opening WhatsApp, offer to tick it off
      const card = sent.closest('.wk-task');
      setTimeout(() => card && card.classList.add('is-sent'), 400);
      return;
    }
    const done = t.closest('[data-done]');
    if (done) return complete(done.dataset.done, done.closest('.wk-task'));
    const nx = t.closest('[data-book-next]');
    if (nx) { const k = T.tasks.find((x) => x.id === nx.dataset.bookNext); if (k) { K.go('programari'); setTimeout(() => K.emit('calendar:new', { clientName: k.clientName, clientPhone: k.phone, location: k.location, package: true }), 250); } return; }
    const lead = t.closest('[data-lead]');
    if (lead) { K.go('pipeline'); setTimeout(() => window.C360Pipeline && window.C360Pipeline.openLead(lead.dataset.lead), 350); return; }
    const open = t.closest('[data-open]');
    if (open) { K.go('programari'); setTimeout(() => K.emit('calendar:open', { id: open.dataset.open, date: open.dataset.date }), 250); }
  }
  // The receptionist's own to-do: what, optionally for which client (call / WhatsApp in one tap), when.
  function addTask() {
    const d = K.drawer({
      title: 'Sarcină nouă', icon: 'listCheck', width: 520,
      body: '<form class="k-form" data-form>' +
        K.field('Ce trebuie făcut', '<textarea name="text" rows="3" maxlength="500" required autofocus placeholder="ex: Sună-o pe Maria pentru programarea de la HIFU"></textarea>', 'full') +
        K.field('Când', K.seg('when', [['today', 'Azi'], ['tomorrow', 'Mâine'], ['date', 'Altă zi']], 'today', 'is-big'), 'full') +
        '<label class="k-field full" data-date hidden><span>Data</span><input name="dueDate" type="date" value="' + K.addDays(K.today(), 2) + '"></label>' +
        K.field('Clientă (opțional)', '<input name="clientName" maxlength="150" placeholder="Caută sau scrie">') +
        K.field('Telefon (opțional)', '<input name="phone" type="tel" maxlength="30">') +
        '</form>',
      footer: '<span class="k-grow"></span><button type="button" class="k-btn" data-cancel>Renunță</button><button type="button" class="k-btn is-accent" data-save>' + icon('check') + 'Adaugă</button>',
      onMount(el) {
        const f = el.querySelector('[data-form]');
        K.clientPicker(f.clientName, f.phone);
        f.addEventListener('change', (e) => { if (e.target.name === 'when') el.querySelector('[data-date]').hidden = e.target.value !== 'date'; });
        el.querySelector('[data-cancel]').addEventListener('click', () => d.close());
        el.querySelector('[data-save]').addEventListener('click', (e) => K.busy(e.currentTarget, async () => {
          const v = K.formValues(f);
          if (!v.text) { K.ui().toast('Scrie ce trebuie făcut.', 'error'); f.text.focus(); return; }
          const due = v.when === 'tomorrow' ? K.addDays(K.today(), 1) : v.when === 'date' ? v.dueDate : K.today();
          try {
            await K.api('/api/portal-automation-tasks', { action: 'create', text: v.text, dueDate: due, clientName: v.clientName, phone: v.phone });
            d.close();
            K.ui().toast(due === K.today() ? 'Sarcină adăugată.' : 'Sarcină adăugată pentru ' + K.relDay(due).toLowerCase() + '.', 'success');
            loadTasks();
          } catch (err) { K.ui().toast(K.errText(err), 'error'); }
        }));
      },
    });
  }

  K.section('automatizari', { mount: mountTasks, show: loadTasks });
  K.on('remote', () => { if (tpanel && K.isActive('automatizari')) loadTasks(); });

  // =====================================================================================
  // OFERTE (team view)
  // =====================================================================================
  let opanel, oq = '';
  function offersHtml() {
    const q = K.norm(oq);
    const loc = { timisoara: 'Timișoara', arad: 'Arad' };
    const offers = ((K.data && K.data.offers) || []).filter((o) => !q || K.norm(o.title + ' ' + o.description + ' ' + (o.locations || []).map((l) => loc[l] || l).join(' ')).includes(q));
    if (!offers.length) return K.empty('tag', q ? 'Nimic pentru „' + oq + '”' : 'Nicio ofertă activă', '');
    return '<div class="rs-offers">' + offers.map((o) => {
      const lines = String(o.description || '').split('\n').filter(Boolean);
      const pitch = o.title + ': ' + o.priceNew + ' lei' + (o.priceOld > o.priceNew ? ' în loc de ' + o.priceOld + ' lei' : '') + (lines[0] ? '. ' + lines[0] : '');
      return '<article class="rs-offer"><header><b>' + esc(o.title) + '</b>' + (o.discountPercent > 0 ? '<span class="k-tag is-accent">-' + o.discountPercent + '%</span>' : '') + '</header>' +
        '<div class="rs-price"><b>' + K.lei(o.priceNew) + '</b>' + (o.priceOld > o.priceNew ? '<s>' + K.lei(o.priceOld) + '</s>' : '') + '</div>' +
        (lines.length ? '<ul>' + lines.map((l) => '<li>' + esc(l) + '</li>').join('') + '</ul>' : '') +
        '<footer>' + (o.locations || []).map((l) => '<span class="k-tag">' + icon('pin') + loc[l] + '</span>').join('') + (o.guarantee ? '<span class="k-tag is-good">' + icon('shield') + esc(o.guarantee) + '</span>' : '') +
        '<button type="button" class="k-icon-btn" data-copy="' + esc(pitch) + '" title="Copiază pentru WhatsApp">' + icon('copy') + '</button></footer></article>';
    }).join('') + '</div>';
  }
  function mountOffers(p) {
    opanel = p;
    opanel.classList.add('k-panel', 'rs');
    opanel.innerHTML = '<div class="k-head"><div><div class="k-eyebrow">Echipă</div><h2>Oferte</h2></div>' +
      '<div class="k-head-actions"><label class="k-search">' + icon('search') + '<input data-q placeholder="Caută o ofertă…"></label></div></div><div data-body></div>';
    opanel.querySelector('[data-q]').addEventListener('input', (e) => { oq = e.target.value.trim(); renderOffers(); });
    opanel.addEventListener('click', (e) => { const cp = e.target.closest('[data-copy]'); if (cp) K.copy(cp.dataset.copy); });
  }
  function renderOffers() { if (opanel) opanel.querySelector('[data-body]').innerHTML = offersHtml(); }
  K.section('ofertele', { mount: mountOffers, show: renderOffers, data() { if (opanel && K.isActive('ofertele')) renderOffers(); } });
})();
