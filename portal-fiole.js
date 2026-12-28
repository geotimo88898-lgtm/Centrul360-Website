// Centrul360 portal, „Caietul de fiole” (the owner, 28.12). One ampoule per treatment; what stays in a 5 ml ampoule or in
// a cocktail goes to the next clients of the same day, and in the evening it is thrown away. Here: what is open now (the
// fridge), one tap for each client it went to, „Terminată” or „Aruncată” when it ends, and the last two weeks below.
// API: api/portal-fiole.js.
(function () {
  'use strict';
  const K = window.K;
  if (!K) return;
  const { esc, icon } = K;
  const S = { d: null, pick: [], city: '', busy: false };
  let panel = null;
  const api = (b) => K.api('/api/portal-fiole', Object.assign({ city: S.city }, b));
  const hm = (iso) => { try { return new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch (e) { return ''; } };
  const dayLabel = (d) => { const t = S.d && S.d.today; if (d === t) return 'Azi'; const [y, m, dd] = d.split('-'); return dd + '.' + m + '.' + y; };
  const dayOf = (iso) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest' }).format(new Date(iso));
  const nameOf = (x) => {
    const T = (S.d && S.d.types) || [];
    const n = (x.parts || []).map((k) => (T.find((t) => t.key === k) || {}).name || k);
    if (x.other) n.push(x.other);
    return (n.length > 1 ? 'Cocktail: ' : '') + n.join(' + ');
  };
  const clients = (n) => (n === 1 ? '1 clientă' : n + ' cliente');

  function mount(p) {
    panel = p;
    panel.classList.add('k-panel', 'fi');
    panel.innerHTML = '<div class="k-head"><div><div class="k-eyebrow">Clinică</div><h2>Caietul de fiole</h2></div><div class="k-head-actions" data-fihead></div></div>' +
      '<div data-fibody><div class="k-skel" style="height:360px"></div></div>';
    panel.addEventListener('click', onClick);
  }
  async function load() {
    try { S.d = await api({ action: 'get' }); paint(); }
    catch (err) { const b = panel && panel.querySelector('[data-fibody]'); if (b) b.innerHTML = K.empty('alert', 'Nu am putut încărca caietul', esc(K.errText(err))); }
  }
  function paint() {
    if (!panel || !S.d) return;
    const d = S.d;
    panel.querySelector('[data-fihead]').innerHTML = d.cities && d.cities.length
      ? '<div class="k-seg">' + ['', ...d.cities].map((c) => '<button type="button" data-ficity="' + esc(c) + '" class="' + (S.city === c ? 'is-on' : '') + '">' + esc(c || 'Ambele') + '</button>').join('') + '</div>' : '';
    const chips = d.types.map((t) => '<button type="button" class="k-chip' + (S.pick.includes(t.key) ? ' is-on' : '') + '" data-fipick="' + t.key + '">' + esc(t.name) + '<span>' + t.ml + ' ml</span></button>').join('');
    const many = S.pick.length > 1;
    const add = '<section class="k-card fi-add"><div class="k-card-head"><h3>' + icon('plus') + 'Am deschis o fiolă</h3></div>' +
      '<p class="k-muted fi-rule"><b>O singură fiolă pe tratament.</b> Ce rămâne se folosește în aceeași zi, la clientele următoare, închis cu picurătorul și ținut la frigider. Seara se aruncă.</p>' +
      '<div class="k-chips">' + chips + '</div>' +
      '<label class="k-field fi-other"><span>Altă fiolă</span><input type="text" maxlength="60" placeholder="doar dacă nu e în listă" data-fiother></label>' +
      '<div class="fi-addfoot"><small class="k-muted">' + (many ? 'Cocktail din ' + S.pick.length + ' fiole. Fiecare clientă primește în total cât o fiolă (2-3 ml).' : 'Se notează și prima clientă, cea de acum.') + '</small>' +
      (d.cities && d.cities.length && !S.city ? '<small class="fi-warn">Alege clinica, sus.</small>' : '') +
      '<button type="button" class="k-btn is-primary" data-fiopen>' + icon('check') + 'Notează</button></div></section>';
    const today = d.today;
    const row = (x) => {
      const old = dayOf(x.at) !== today;
      return '<div class="k-row fi-item' + (old ? ' is-old' : '') + '"><div class="k-row-main"><div class="k-row-title">' + esc(nameOf(x)) + (old ? ' <span class="k-tag is-bad">rămasă de ieri, arunc-o</span>' : '') + '</div>' +
        '<div class="k-row-sub">' + esc([(old ? dayLabel(dayOf(x.at)) + ', ' : '') + 'deschisă la ' + hm(x.at), x.by, (d.cities.length && !S.city) ? x.city : ''].filter(Boolean).join(' · ')) + ' · <b>' + clients(x.uses) + '</b></div></div>' +
        '<div class="k-row-end fi-acts">' + (old ? '' : '<button type="button" class="k-btn is-outline is-sm" data-fiuse="' + x.id + '">' + icon('plus') + 'Încă o clientă</button>') +
        '<button type="button" class="k-btn is-outline is-sm" data-fiend="' + x.id + '" data-how="terminata">Terminată</button>' +
        '<button type="button" class="k-btn is-outline is-sm" data-fiend="' + x.id + '" data-how="aruncata">Aruncată</button></div></div>';
    };
    const open = '<section class="k-card"><div class="k-card-head"><h3>' + icon('clock') + 'Deschise acum, în frigider</h3><span class="k-sub">' + (d.open.length ? d.open.length : 'niciuna') + '</span></div>' +
      (d.open.length ? '<div class="k-list">' + d.open.map(row).join('') + '</div>' : '<p class="k-muted">Nicio fiolă deschisă. Când deschizi una, o notezi mai sus.</p>') + '</section>';
    const END = { terminata: 'terminată', aruncata: 'aruncată' };
    const hist = '<section class="k-card"><div class="k-card-head"><h3>' + icon('book') + 'Ultimele două săptămâni</h3></div>' +
      (d.days.length ? d.days.map((g) => '<div class="fi-day"><div class="fi-dayh">' + esc(dayLabel(g.date)) + '</div><div class="k-list">' + g.items.map((x) =>
        '<div class="k-row"><div class="k-row-main"><div class="k-row-title">' + esc(nameOf(x)) + '</div><div class="k-row-sub">' + esc(['deschisă la ' + hm(x.at), x.by, clients(x.uses), END[x.end] + ' la ' + hm(x.endAt) + (x.endBy ? ' de ' + x.endBy : ''), (d.cities.length && !S.city) ? x.city : ''].filter(Boolean).join(' · ')) + '</div></div>' +
        (d.boss ? '<div class="k-row-end"><button type="button" class="k-btn is-outline is-sm" data-fidel="' + x.id + '" title="Șterge">' + icon('trash') + '</button></div>' : '') + '</div>').join('') + '</div></div>').join('')
        : '<p class="k-muted">Nimic încă.</p>') + '</section>';
    panel.querySelector('[data-fibody]').innerHTML = add + open + hist;
  }
  async function run(b, ok) {
    if (S.busy) return; S.busy = true;
    try { S.d = await api(b); paint(); if (ok) K.ui().toast(ok, 'success'); }
    catch (err) { K.ui().toast(K.errText(err, (err.data && err.data.message) || 'Nu am putut salva.'), 'error'); }
    finally { S.busy = false; }
  }
  async function onClick(e) {
    const c = e.target.closest('[data-ficity]'); if (c) { S.city = c.dataset.ficity; S.pick = []; return load(); }
    const pk = e.target.closest('[data-fipick]');
    if (pk) { const k = pk.dataset.fipick; S.pick = S.pick.includes(k) ? S.pick.filter((x) => x !== k) : S.pick.concat(k).slice(-3); return paint(); }
    if (e.target.closest('[data-fiopen]')) {
      const other = (panel.querySelector('[data-fiother]') || {}).value || '';
      if (!S.pick.length && !other.trim()) { K.ui().toast('Alege fiola.', 'error'); return; }
      const b = { action: 'open', parts: S.pick, other };
      S.pick = [];
      return run(b, 'Notat în caiet.');
    }
    const u = e.target.closest('[data-fiuse]'); if (u) return run({ action: 'use', id: u.dataset.fiuse }, 'Încă o clientă, notat.');
    const en = e.target.closest('[data-fiend]');
    if (en) {
      const how = en.dataset.how;
      if (how === 'aruncata' && !(await K.ui().confirm({ title: 'Ai aruncat-o?', message: 'Rămâne în caiet ca aruncată.', confirmText: 'Da, aruncată' }))) return;
      return run({ action: 'end', id: en.dataset.fiend, how }, how === 'aruncata' ? 'Notat: aruncată.' : 'Notat: terminată.');
    }
    const del = e.target.closest('[data-fidel]');
    if (del && (await K.ui().confirm({ title: 'Ștergi din caiet?', message: 'Doar dacă a fost o greșeală.', confirmText: 'Șterge' }))) return run({ action: 'del', id: del.dataset.fidel }, 'Șters.');
  }
  K.on('remote', () => { if (panel && K.isActive('fiole') && !S.busy) load(); });
  K.section('fiole', { mount, show() { load(); } });
})();
