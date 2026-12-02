// Centrul360 portal: one period control and one „Coloane” button, the same in every section (the owner, 2.12: „oriunde
// avem un date selector … să pot să selectez și date exacte … sau poate să vreau să văd all time-ul”, and the numbers
// themselves chosen, „și asta nu e valabil doar la reclame, e valabil în tot sistemul”).
//
// K.range.use(key, { def, min, extra, onChange })   the period of a section, remembered on this device (per section)
//   .html()  the button (calendar, what is chosen, its days); it opens a small sheet from itself: Azi, Ieri, 7 zile,
//            30 de zile, Luna asta, Luna trecută, Tot timpul, and „Alege datele”, a calendar (first day, last day, or
//            one day). Days are Romania's (Europe/Bucharest). Nothing after today; nothing before `min` (the first day
//            a section has data, when it has such a day).
//   .get()   { p, since, until, label, sub, today }: p is the choice (today, yesterday, 7d, 30d, month, lastmonth, max,
//            custom, or a section's own extra: [key, label] is today's days, [key, label, { none: true }] none), since / until
//            its days (since is `min` or '' for Tot timpul)
// K.cols.use(key, { parts: [{ key, title, items, def, min }], seed, onChange })   what a table or a row of tiles shows,
//   remembered for this person on this device. .html() is the „Coloane” button; its sheet is a checklist (tick to show,
//   the arrows to move, „Revino la implicit”); every change shows at once. .get(part) the ids, in order.
// Both sheets are .k-menu, so portal-motion.js opens them out of their button and closes them back into it.
(function () {
  'use strict';
  const K = window.K;
  if (!K) return;
  const { esc, icon } = K;
  const DAY = 864e5;
  const FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' });
  const roDay = (ms) => FMT.format(new Date(ms == null ? Date.now() : ms));
  const addDay = (d, n) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) + n * DAY).toISOString().slice(0, 10);
  const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && addDay(String(s), 0) === s;
  const addMonth = (m, n) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const monthEnd = (m) => addDay(addMonth(m, 1) + '-01', -1);
  const MON = K.MON || ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
  const MON_S = K.MON_S || ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const mem = {
    get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } },
    set(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* this visit only */ } },
  };
  const toast = (m) => { try { K.ui().toast(m, 'error'); } catch (e) { /* no toasts yet */ } };

  // ------------------------------------------------------------------ the days of a choice
  const QUICK = [['today', 'Azi'], ['yesterday', 'Ieri'], ['7d', '7 zile'], ['30d', '30 de zile'], ['month', 'Luna asta'], ['lastmonth', 'Luna trecută'], ['max', 'Tot timpul']];
  // „12 dec”, „12-13 dec”, „28 nov-3 dec”, with the year when it isn't this one
  function dayShort(d, year) { return Number(d.slice(8, 10)) + ' ' + MON_S[Number(d.slice(5, 7)) - 1] + (year ? ' ' + d.slice(0, 4) : ''); }
  function span(a, b, today) {
    if (!a || !b) return '';
    const yr = (today || roDay()).slice(0, 4), other = a.slice(0, 4) !== yr || b.slice(0, 4) !== yr;
    if (a === b) return dayShort(a, other);
    if (a.slice(0, 7) === b.slice(0, 7)) return Number(a.slice(8, 10)) + '-' + dayShort(b, other);
    return dayShort(a, other && a.slice(0, 4) !== b.slice(0, 4)) + '-' + dayShort(b, other);
  }
  const ndays = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / DAY) + 1;
  function resolve(cfg, st) {
    const t = roDay(), min = isDay(cfg.min) ? cfg.min : '';
    let since = t, until = t;
    switch (st.p) {
      case 'yesterday': since = until = addDay(t, -1); break;
      case '7d': since = addDay(t, -6); break;
      case '30d': since = addDay(t, -29); break;
      case 'month': since = t.slice(0, 7) + '-01'; break;
      case 'lastmonth': { const m = addMonth(t.slice(0, 7), -1); since = m + '-01'; until = monthEnd(m); break; }
      case 'max': since = min; break;
      case 'custom': since = st.since; until = st.until > t ? t : st.until; if (since > until) since = until; break;
      default: break; // today, or a section's own choice (Acum)
    }
    const own = (cfg.extra || []).find((x) => x[0] === st.p);
    if (own && own[2] && own[2].none) { since = ''; until = ''; } // a section's „no period” (Oricând): no days
    const q = QUICK.find((x) => x[0] === st.p);
    const label = st.p === 'custom' ? span(since, until, t) : own ? own[1] : q ? q[1] : 'Azi';
    const sub = st.p === 'custom' || own ? '' : st.p === 'max' ? (since ? 'de la ' + dayShort(since, since.slice(0, 4) !== t.slice(0, 4)) : '') : span(since, until, t);
    return { p: st.p, since, until, label, sub, today: t, days: since && until ? ndays(since, until) : null };
  }

  // ------------------------------------------------------------------ the period of a section
  const RANGES = new Map();
  const rkey = (key) => 'c360.range.' + key;
  const choices = (cfg) => (cfg.extra || []).map((x) => x[0]).concat(QUICK.map((x) => x[0]), ['custom']);
  function current(key) {
    const cfg = RANGES.get(key) || {};
    let st = mem.get(rkey(key));
    if (!st || !choices(cfg).includes(st.p) || (st.p === 'custom' && !(isDay(st.since) && isDay(st.until)))) st = { p: cfg.def || 'today' };
    // a remembered interval that starts before the section's first day: from that day
    if (st.p === 'custom' && cfg.min && st.until < cfg.min) st = { p: cfg.def || 'today' };
    if (st.p === 'custom' && cfg.min && st.since < cfg.min) st = { p: 'custom', since: cfg.min, until: st.until };
    return resolve(cfg, st);
  }
  const inner = (r) => icon('calendar') + '<span class="k-range-t"><b>' + esc(r.label) + '</b>' + (r.sub ? '<small>' + esc(r.sub) + '</small>' : '') + '</span>' + icon('down', 'k-range-v');
  const button = (key, cls) => '<button type="button" class="k-range' + (cls ? ' ' + cls : '') + '" data-k-range="' + esc(key) + '" aria-haspopup="dialog" aria-expanded="false" title="Alege perioada">' + inner(current(key)) + '</button>';
  function paintButtons(key) { const r = current(key); document.querySelectorAll('[data-k-range="' + key + '"]').forEach((b) => { b.innerHTML = inner(r); }); }
  function choose(key, st) {
    const cfg = RANGES.get(key) || {};
    mem.set(rkey(key), st.p === 'custom' ? { p: 'custom', since: st.since, until: st.until } : { p: st.p });
    paintButtons(key);
    const r = current(key);
    if (cfg.onChange) { try { cfg.onChange(r); } catch (e) { console.error(e); } }
    return r;
  }
  function useRange(key, cfg) {
    RANGES.set(key, Object.assign({ def: 'today' }, cfg || {}));
    return { key, get: () => current(key), html: (cls) => button(key, cls), set: (st) => choose(key, st), paint: () => paintButtons(key) };
  }

  // ------------------------------------------------------------------ the sheets: one at a time, on <body>, from their button
  let sheet = null; // { el, btn, kind: 'range' | 'cols', key, ... }
  // under its button (or above it); a sheet longer than the room there: the period's whole on the screen (it may cover
  // the button: Aplică must be in reach), the columns' list beside its button and scrolled inside
  function place(o) {
    const el = o.el, vw = window.innerWidth, vh = window.innerHeight;
    const b = o.btn.isConnected ? o.btn.getBoundingClientRect() : o.at;
    o.at = b;
    const phone = vw <= 640;
    const w = Math.min(phone ? vw - 32 : o.width, vw - 16);
    el.style.width = w + 'px';
    const y = el.scrollTop; // where she is in a long list stays (measured whole, then held again)
    el.style.maxHeight = '';
    const full = el.scrollHeight, below = vh - b.bottom - 16, above = b.top - 16;
    let top, maxH = vh - 16;
    if (full <= below) top = b.bottom + 8;
    else if (full <= above) top = b.top - 8 - full;
    else if (o.attach && Math.max(below, above) >= 300) { if (below >= above) { top = b.bottom + 8; maxH = below; } else { maxH = above; top = b.top - 8 - maxH; } }
    else top = Math.max(8, vh - 8 - Math.min(full, maxH));
    el.style.maxHeight = Math.round(maxH) + 'px';
    if (y) el.scrollTop = y;
    // from its left edge (or its right one, when the screen ends first); a phone: across the screen
    let left = b.left;
    if (left + w > vw - 8) left = b.right - w;
    left = phone ? (vw - w) / 2 : Math.min(Math.max(8, left), vw - w - 8);
    el.style.top = Math.round(top) + 'px'; el.style.left = Math.round(left) + 'px';
  }
  function openSheet(o) {
    const el = document.createElement('div');
    el.className = 'k-menu k-sheet ' + o.cls;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', o.aria);
    o.el = el;
    sheet = o;
    o.paint();
    document.body.appendChild(el);
    place(o);
    o.btn.setAttribute('aria-expanded', 'true');
    o.btn.classList.add('is-open');
    document.documentElement.classList.add('k-sheet-open');
    requestAnimationFrame(() => { if (sheet === o) el.classList.add('is-open'); });
    // after each change inside, placed again (the foot grows when a day is picked: Aplică stays on the screen)
    el.addEventListener('click', (e) => { o.click(e); if (sheet === o) place(o); });
    el.addEventListener('change', (e) => { if (o.change) o.change(e); if (sheet === o) place(o); });
    // opened from the keyboard: the first choice takes the focus (a tap leaves it where it is)
    const f = o.keys && (el.querySelector('.is-on') || el.querySelector('button:not([disabled]), input'));
    if (f) setTimeout(() => { try { f.focus({ preventScroll: true }); } catch (e) { /* fine */ } }, 30);
  }
  function closeSheet(fast) {
    const o = sheet;
    if (!o) return;
    sheet = null;
    o.btn.setAttribute('aria-expanded', 'false');
    o.btn.classList.remove('is-open');
    o.el.classList.remove('is-open');
    document.documentElement.classList.remove('k-sheet-open');
    setTimeout(() => o.el.remove(), fast ? 0 : 220);
    if (!fast && o.btn.isConnected && document.activeElement && o.el.contains(document.activeElement)) { try { o.btn.focus({ preventScroll: true }); } catch (e) { /* fine */ } }
  }
  // a tap outside closes it (its own button toggles it, in the click below)
  document.addEventListener('pointerdown', (e) => {
    if (!sheet || sheet.el.contains(e.target)) return;
    const b = e.target.closest && e.target.closest(sheet.kind === 'range' ? '[data-k-range]' : '[data-k-cols]');
    if (b && (b === sheet.btn || (sheet.kind === 'range' ? b.dataset.kRange : b.dataset.kCols) === sheet.key)) return;
    closeSheet();
  }, true);
  document.addEventListener('keydown', (e) => { if (sheet && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeSheet(); } }, true);
  window.addEventListener('resize', () => { if (sheet) place(sheet); });
  document.addEventListener('scroll', (e) => { if (sheet && !(e.target instanceof Node && sheet.el.contains(e.target))) place(sheet); }, true);
  document.addEventListener('click', (e) => {
    const rb = e.target.closest('[data-k-range]');
    if (rb && !rb.closest('.k-sheet')) { e.preventDefault(); return toggle(rb, 'range', e.detail === 0); }
    const cb = e.target.closest('[data-k-cols]');
    if (cb && !cb.closest('.k-sheet')) { e.preventDefault(); return toggle(cb, 'cols', e.detail === 0); }
  });
  function toggle(btn, kind, keys) {
    const key = kind === 'range' ? btn.dataset.kRange : btn.dataset.kCols;
    if (sheet && sheet.kind === kind && sheet.key === key) { closeSheet(); return; }
    if (sheet) closeSheet(true);
    if (kind === 'range') openRange(btn, key, keys); else openCols(btn, key, keys);
  }

  // ------------------------------------------------------------------ the period's sheet
  const DOW = ['L', 'Ma', 'Mi', 'J', 'V', 'S', 'D'];
  function openRange(btn, key, keys) {
    const cfg = RANGES.get(key);
    if (!cfg) return;
    const r = current(key), t = r.today;
    const min = isDay(cfg.min) ? cfg.min : '';
    // the calendar starts on the month of what is chosen (its last day), the chosen days lit
    const o = { kind: 'range', key, btn, keys, cls: 'k-rp', aria: 'Alege perioada', width: 520, cfg, r, a: '', b: '', m: (r.until || t).slice(0, 7) };
    const dayBtn = (d) => {
      const off = d > t || (min && d < min);
      const a = o.a, b = o.b || o.a, pend = !!o.a;
      const lo = pend ? (a < b ? a : b) : r.since, hi = pend ? (a < b ? b : a) : r.until;
      const lit = !!lo && d >= lo && d <= hi && (pend || r.p !== 'max' || !!r.since);
      const cls = [lit ? 'is-in' : '', lit && d === lo ? 'is-a' : '', lit && d === hi ? 'is-b' : '', d === t ? 'is-today' : '', pend ? '' : lit ? 'is-cur' : ''].filter(Boolean).join(' ');
      return '<button type="button" data-rp-d="' + d + '"' + (cls ? ' class="' + cls + '"' : '') + (off ? ' disabled' : '') + ' aria-label="' + Number(d.slice(8, 10)) + ' ' + MON[Number(d.slice(5, 7)) - 1] + ' ' + d.slice(0, 4) + '"' + (lit ? ' aria-pressed="true"' : '') + '>' + Number(d.slice(8, 10)) + '</button>';
    };
    const foot = () => {
      if (!o.a) return '<span class="k-rp-hint">Atinge prima zi, apoi ultima. Pentru o singură zi, atinge-o și apasă Aplică.</span>';
      const a = o.b && o.b < o.a ? o.b : o.a, b = o.b && o.b > o.a ? o.b : o.a;
      return '<span class="k-rp-pick"><b>' + esc(span(a, b, t)) + '</b>' + (o.b ? '<small>' + K.plural(ndays(a, b), 'zi', 'zile') + '</small>' : '<small>atinge și ultima zi, sau Aplică</small>') + '</span>' +
        '<button type="button" class="k-btn is-primary is-sm" data-rp-ok>' + icon('check') + 'Aplică</button>';
    };
    o.paint = () => {
      const m = o.m, first = m + '-01', last = monthEnd(m);
      const lead = (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7;
      let cells = '', n = 0;
      for (let i = 0; i < lead; i++, n++) cells += '<span></span>';
      for (let d = first; d <= last; d = addDay(d, 1), n++) cells += dayBtn(d);
      for (; n < 42; n++) cells += '<span></span>'; // six weeks always: the sheet keeps its size from month to month
      const quick = (cfg.extra || []).concat(QUICK);
      o.el.innerHTML = '<div class="k-rp-in">' +
        '<div class="k-rp-q" role="group" aria-label="Perioade">' + quick.map(([k, l]) => '<button type="button" data-rp-q="' + esc(k) + '"' + (r.p === k && !o.a ? ' class="is-on" aria-pressed="true"' : '') + '>' + esc(l) + '</button>').join('') + '</div>' +
        '<div class="k-rp-cal"><div class="k-rp-ttl">' + icon('calendar') + '<b>Alege datele</b></div>' +
          '<div class="k-rp-mh"><button type="button" class="k-icon-btn" data-rp-m="-1" aria-label="Luna dinainte"' + (min && m <= min.slice(0, 7) ? ' disabled' : '') + '>' + icon('left') + '</button>' +
            '<b aria-live="polite">' + esc(cap(MON[Number(m.slice(5, 7)) - 1])) + ' ' + m.slice(0, 4) + '</b>' +
            '<button type="button" class="k-icon-btn" data-rp-m="1" aria-label="Luna următoare"' + (m >= t.slice(0, 7) ? ' disabled' : '') + '>' + icon('right') + '</button></div>' +
          '<div class="k-rp-dow">' + DOW.map((x) => '<span>' + x + '</span>').join('') + '</div>' +
          '<div class="k-rp-grid">' + cells + '</div>' +
          '<div class="k-rp-foot">' + foot() + '</div>' +
          (min ? '<p class="k-rp-min">' + icon('info') + esc(cfg.minNote || 'Datele încep pe') + ' ' + esc(dayShort(min, true)) + '.</p>' : '') + '</div></div>';
    };
    o.click = (e) => {
      const q = e.target.closest('[data-rp-q]');
      if (q) { closeSheet(); choose(key, { p: q.dataset.rpQ }); return; }
      const mv = e.target.closest('[data-rp-m]');
      if (mv && !mv.disabled) { o.m = addMonth(o.m, Number(mv.dataset.rpM)); o.paint(); return; }
      const d = e.target.closest('[data-rp-d]');
      if (d && !d.disabled) {
        const v = d.dataset.rpD;
        if (!o.a || o.b) { o.a = v; o.b = ''; } else { o.b = v; }
        o.paint(); return;
      }
      if (e.target.closest('[data-rp-ok]') && o.a) {
        const a = o.b && o.b < o.a ? o.b : o.a, b = o.b && o.b > o.a ? o.b : o.a;
        closeSheet(); choose(key, { p: 'custom', since: a, until: b });
      }
    };
    openSheet(o);
  }

  // ------------------------------------------------------------------ the columns of a table, the tiles of a row
  const COLS = new Map();
  const uid = () => (K.data && K.data.me && K.data.me.id) || 'u';
  const ckey = (key) => 'c360.cols.' + uid() + '.' + key;
  // min: how many must stay ticked (1 unless a part says 0: then it may show none)
  function partsOf(cfg) { return (cfg.parts || [{ key: '', title: '', items: cfg.items, def: cfg.def, min: cfg.min }]).map((p) => Object.assign({}, p, { min: p.min == null ? 1 : p.min, list: typeof p.items === 'function' ? p.items() : p.items || [] })); }
  function chosen(key) {
    const cfg = COLS.get(key) || {};
    let saved = mem.get(ckey(key));
    if (!saved && cfg.seed) { try { saved = cfg.seed(); } catch (e) { saved = null; } }
    const out = {};
    partsOf(cfg).forEach((p) => {
      const ids = new Set(p.list.map((x) => x.id));
      const v = saved && Array.isArray(saved[p.key]) ? saved[p.key] : null;
      const pick = (v || p.def || []).filter((id, i, a) => ids.has(id) && a.indexOf(id) === i);
      // nothing left of what was saved (the list changed since): the default; an empty choice stays empty where allowed
      out[p.key] = pick.length || !v || (!v.length && !p.min) ? pick : (p.def || []).filter((id) => ids.has(id));
    });
    return out;
  }
  function saveCols(key, val) {
    const cfg = COLS.get(key) || {};
    mem.set(ckey(key), val);
    if (cfg.onChange) { try { cfg.onChange(chosen(key)); } catch (e) { console.error(e); } }
  }
  // small by default (a bar's button); html('is-md') beside the page's own head buttons
  const colsButton = (key, cls) => '<button type="button" class="k-btn is-outline k-cols-btn ' + (cls || 'is-sm') + '" data-k-cols="' + esc(key) + '" aria-haspopup="dialog" aria-expanded="false" title="Alege ce coloane vezi">' + icon('sliders') + '<span>Coloane</span></button>';
  function useCols(key, cfg) {
    COLS.set(key, cfg || {});
    return { key, get: (part) => { const c = chosen(key); return c[part == null ? '' : part] || []; }, all: () => chosen(key), html: (cls) => colsButton(key, cls) };
  }
  function openCols(btn, key, keys) {
    const cfg = COLS.get(key);
    if (!cfg) return;
    const o = { kind: 'cols', key, btn, keys, cls: 'k-cp', aria: 'Coloane', width: 340, attach: true };
    const row = (p, x, on, i, n) => '<li class="' + (on ? 'is-on' : '') + '"><label><input type="checkbox" data-cp-id="' + esc(x.id) + '" data-cp-part="' + esc(p.key) + '"' + (on ? ' checked' : '') + '>' +
      '<span><b>' + esc(x.label) + '</b>' + (x.hint ? '<small>' + esc(x.hint) + '</small>' : '') + '</span></label>' +
      (on ? '<button type="button" class="k-icon-btn" data-cp-mv="-1" data-cp-id="' + esc(x.id) + '" data-cp-part="' + esc(p.key) + '" aria-label="Mai sus"' + (i === 0 ? ' disabled' : '') + '>' + icon('up') + '</button>' +
        '<button type="button" class="k-icon-btn" data-cp-mv="1" data-cp-id="' + esc(x.id) + '" data-cp-part="' + esc(p.key) + '" aria-label="Mai jos"' + (i === n - 1 ? ' disabled' : '') + '>' + icon('down') + '</button>' : '') + '</li>';
    o.paint = () => {
      const c = chosen(key), parts = partsOf(cfg);
      const y = o.el.scrollTop;
      o.el.innerHTML = '<div class="k-cp-h"><b>' + esc(cfg.title || 'Coloane') + '</b><small>Bifează ce vrei să vezi; săgețile schimbă ordinea.</small></div>' +
        parts.map((p) => {
          const by = new Map(p.list.map((x) => [x.id, x])), on = c[p.key] || [];
          const off = p.list.filter((x) => !on.includes(x.id));
          const groups = [];
          off.forEach((x) => { const g = x.group || ''; let k = groups.find((q) => q[0] === g); if (!k) groups.push(k = [g, []]); k[1].push(x); });
          return '<section class="k-cp-part">' + (parts.length > 1 ? '<h4>' + esc(p.title) + '</h4>' : '') +
            '<ol class="k-cp-l">' + on.map((id, i) => row(p, by.get(id), true, i, on.length)).join('') + '</ol>' +
            (off.length ? groups.map(([g, list]) => (g ? '<h5>' + esc(g) + '</h5>' : '') + '<ul class="k-cp-l">' + list.map((x) => row(p, x, false)).join('') + '</ul>').join('') : '') + '</section>';
        }).join('') +
        '<div class="k-cp-f"><button type="button" class="k-btn is-ghost is-sm" data-cp-reset>' + icon('refresh') + 'Revino la implicit</button></div>';
      o.el.scrollTop = y;
    };
    const edit = (part, fn) => {
      const c = chosen(key), p = partsOf(cfg).find((x) => x.key === part);
      if (!p) return;
      const next = fn((c[part] || []).slice(), p);
      if (!next) return;
      c[part] = next;
      saveCols(key, c);
      o.paint();
    };
    o.change = (e) => {
      const i = e.target.closest('input[data-cp-id]');
      if (!i) return;
      const id = i.dataset.cpId;
      edit(i.dataset.cpPart, (list, p) => {
        if (i.checked) return list.includes(id) ? list : list.concat([id]);
        if (list.length <= p.min) { i.checked = true; toast(p.min === 1 ? 'Lasă măcar una.' : 'Lasă măcar ' + p.min + '.'); return null; }
        return list.filter((x) => x !== id);
      });
    };
    o.click = (e) => {
      const mv = e.target.closest('[data-cp-mv]');
      if (mv && !mv.disabled) {
        const id = mv.dataset.cpId, d = Number(mv.dataset.cpMv);
        edit(mv.dataset.cpPart, (list) => { const i = list.indexOf(id), j = i + d; if (i < 0 || j < 0 || j >= list.length) return null; [list[i], list[j]] = [list[j], list[i]]; return list; });
        const again = o.el.querySelector('[data-cp-mv="' + d + '"][data-cp-id="' + CSS.escape(id) + '"]');
        if (again && !again.disabled) again.focus({ preventScroll: true });
        return;
      }
      if (e.target.closest('[data-cp-reset]')) {
        const def = {};
        partsOf(cfg).forEach((p) => { def[p.key] = (p.def || []).slice(); });
        saveCols(key, def);
        o.paint();
      }
    };
    openSheet(o);
  }

  K.range = { use: useRange, QUICK, span, roDay, addDay, isDay, close: () => closeSheet() };
  K.cols = { use: useCols, close: () => closeSheet() };
})();
