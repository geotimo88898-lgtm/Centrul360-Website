/* ============================================================
   Centrul360, the online payment (the owner, 23.11: „foarte fluid, foarte simplu de plătit orice pe site”).
   One screen, open at once: the sum and what she gets for paying online, her name and phone (filled in when this device
   knows them), one solid button. Two myPOS ways, chosen by the server:
     - Payment Requests (the Partners app, now): myPOS's page for this order, in a new tab; the request is made in the
       background while she types, so the tap only opens it; this tab turns to „Plătit” by itself.
     - Embedded Checkout (the online store, when approved): myPOS's card form in the page, Apple Pay above it on an
       iPhone or a Mac (the 1 leu test always; clients once one payment with it has passed, api/_lib/pay.js walletAt).
   The price is always the server's (api/pay.js); what the page shows first (preview) is replaced by the server's answer.

   For any part of the site (the booking slip, the Card de Sărbători):
     C360Pay.ready()                         → Promise<boolean>: the payment may be used on this page
     C360Pay.preload()                       loads what it needs ahead (the slip calls it when the page loads)
     C360Pay.open({ kind, ref, city, page, mount, preview, contact, onPaid, onClinic, onClose, onOrder, onContact, onError })
       kind: 'hold' | 'booking' | 'offer' | 'treatment' | 'card' | 'test' | 'upgrade'; ref: what is paid, or a Promise of it (the
         sheet opens at once, the order is made when the ref is there); upKey: with 'upgrade', the paid order's key (ref = its id)
       preview: { amount, full, title, bonusText } shown at once (the server's numbers replace it)
       mount: an element to draw in (the slip); without it a sheet of its own opens over the page
       contact: false to not ask (the caller has them); { name, phone } to fill them in
       onPaid({ orderId, key, amount, confirmed }) · onClinic({ name, phone }) (button shown only when given) · onClose()
       payText: the pay button's own words instead of „Plătesc <sum>” (v2/shop.js, 4.12: „Rezervă oferta”, the price stays in the
         summary above it); the tranches keep their own words
       onTrouble({ type: 'started' | 'refused', hard }): the payment started (her tap, the card form begun) or did not pass
         (refused by the bank; hard: an error, not a refusal), for a caller's last resort (v2/shop.js, 4.12)
       onOrder({ orderId, key, amount }) · onContact({ name, phone }) · onError(code): the ref's promise failed (the caller
         takes over, e.g. the hour was taken)
       payGift: a short line on the pay button (v2/shop.js, the pay step with two ways, 4.12: „🎁 + masaj facial CADOU”)
       alt: { text, note, busy, onTap({ orderId, key, name, phone }) → Promise<{ ok } | { said }> }: a second way under the pay
         button (v2/shop.js, 4.12: „Rezerv acum, plătesc la clinică”); her name and phone are checked and saved on the order
         first; ok ends this payment (the caller shows what follows), said is shown here
     C360Pay.status()                        → Promise of /api/pay?status=1 (the same answer ready() reads)
     → Promise<{ paid, orderId, amount, confirmed }>
   ============================================================ */
(function () {
  'use strict';
  if (window.C360Pay) return;
  // myPOS's SDK with three Apple Pay fixes (the file's first line says which; 28.11). A new name, since /vendor/ is cached a month
  const SDK = '/vendor/mypos-embedded-sdk-20261129c.js';
  const PREVIEW = /^\/v2\//.test(location.pathname) || /[?&]plata=test\b/.test(location.search);
  const ME = 'c360-book-me'; // { name, phone } this device already gave (the booking slip keeps it too)
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lei = (n) => (Math.round(n * 100) % 100 ? (Math.round(n * 100) / 100).toFixed(2).replace('.', ',') : Math.round(n).toLocaleString('ro-RO')) + ' lei';
  // where she came from this visit (c360-book.js keeps it, window.C360Src; on a page without it, what it kept in this tab)
  const srcNow = () => { try { return window.C360Src ? window.C360Src() : JSON.parse(sessionStorage.getItem('c360-src') || 'null'); } catch (e) { return null; } };
  const post = (body, keep) => fetch('/api/pay', { method: 'POST', keepalive: !!keep, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then((r) => r.json().then((d) => (r.ok ? d : Promise.reject(Object.assign(new Error(d.error || 'failed'), { code: d.error, said: d.message || '', status: d.status || 0, data: d })))), (e) => Promise.reject(Object.assign(e, { code: e.code || 'net' })));
  const store = { get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };
  const digits = (p) => String(p || '').replace(/\D/g, '');
  const phoneOk = (p) => { const d = digits(p); return /^07\d{8}$/.test(d) || /^7\d{8}$/.test(d) || /^40?7\d{8}$/.test(d) || (d.length >= 11 && d.length <= 15 && !/^0/.test(d)); };
  // Google Ads, „Cumpărare online (site)” (the clinic's new account, 2.12): sent when the server says an order is paid (the
  // moment the server tells Meta its Purchase, api/_lib/pay.js), with the sum paid in lei and the order's id; once per order on
  // this device (a reload, a back or another tab never send it again, and Google drops a second one by its transaction_id).
  // Never for a payment that failed or still waits, the 1 leu test, a payment link or a myPOS test account; nothing on a page
  // without the Google tag (the /v2/ preview). This device keeps `done` (the orders sent, or never to be sent: a test) and
  // `sums` (each order's sum, for a page that comes back with ?plata= and knows none)
  const GADS_BUY = 'AW-18608794841/hcOWCPCO08MdENnZrqlF', GADS_KEY = 'c360-gads-buy', gadsDone = {};
  const gadsKept = () => { const x = store.get(GADS_KEY) || {}; return { done: Array.isArray(x.done) ? x.done : [], sums: x.sums && typeof x.sums === 'object' ? x.sums : {} }; };
  const gadsTest = (kind, sandbox) => !!sandbox || kind === 'test' || kind === 'custom';
  function gadsMade(x) {
    if (!x || !x.orderId) return;
    const k = gadsKept(), sums = {};
    if (gadsTest(x.kind, x.sandbox)) k.done = k.done.concat(x.orderId).slice(-30);
    else if (Number(x.amount) > 0) k.sums[x.orderId] = Number(x.amount);
    Object.keys(k.sums).slice(-10).forEach((id) => { sums[id] = k.sums[id]; });
    store.set(GADS_KEY, { done: k.done, sums });
  }
  // Enhanced conversions (3.12): with the paid purchase only, her phone as Google asks it (E.164, +40…), hashed here (SHA-256,
  // hex) and set on the tag right before the conversion; the number itself never leaves this page for Google, nor goes in a URL,
  // a log or the storage. No phone known on this device, or no hashing in this browser: the conversion goes as before. Google
  // uses it only once the terms are accepted in the account (Obiective → Conversii → Setări) and her consent allows ad_user_data
  const e164 = (p) => {
    const d = digits(p);
    const n = /^07\d{8}$/.test(d) ? '4' + d : /^7\d{8}$/.test(d) ? '40' + d : /^407\d{8}$/.test(d) ? d : /^00\d{11,15}$/.test(d) ? d.slice(2) : d.length >= 11 && d.length <= 15 && !/^0/.test(d) ? d : '';
    return n ? '+' + n : '';
  };
  function sha256(s) {
    try {
      if (!(window.crypto && window.crypto.subtle && window.TextEncoder)) return Promise.resolve('');
      return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)).then((b) => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, '0')).join(''), () => '');
    } catch (e) { return Promise.resolve(''); }
  }
  function gadsBuy(orderId, amount, kind, sandbox, phone) {
    if (!orderId || gadsTest(kind, sandbox) || typeof window.gtag !== 'function' || gadsDone[orderId]) return;
    const k = gadsKept(), value = Math.round((Number(amount) || Number(k.sums[orderId]) || 0) * 100) / 100;
    if (!(value > 0) || k.done.indexOf(orderId) >= 0) return;
    gadsDone[orderId] = 1;
    store.set(GADS_KEY, { done: k.done.concat(orderId).slice(-30), sums: k.sums });
    const send = () => { try { window.gtag('event', 'conversion', { send_to: GADS_BUY, value, currency: 'RON', transaction_id: orderId }); } catch (e) { /* no tag */ } };
    const tel = e164(phone || (store.get(ME) || {}).phone);
    if (!tel) { send(); return; }
    // at most a second for the hash, then the conversion goes anyway
    let sent = false;
    const once = (h) => { if (sent) return; sent = true; if (h) { try { window.gtag('set', 'user_data', { sha256_phone_number: h }); } catch (e) { /* no tag */ } } send(); };
    setTimeout(() => once(''), 1000);
    sha256(tel).then(once, () => once(''));
  }

  let statusP = null, lastStatus = null;
  // the online store's card form may come on this page: its script and a warm connection to myPOS, at once (17.12, George: „formularul
  // de plată cu cardul se încarcă foarte greu, în cam 10 secunde”). The form is posted to mypos.com (its pages and files come from
  // there); before, the script was asked only once the order was made, and the connection only on the booking slip
  const embOf = (s) => !!(s && (s.provider === 'embedded' || s.big === 'embedded'));
  function warm() {
    sdk().catch(() => {});
    ['https://mypos.com', 'https://www.mypos.com'].forEach((h) => {
      if (document.querySelector('link[rel="preconnect"][href="' + h + '"]')) return;
      const l = document.createElement('link'); l.rel = 'preconnect'; l.href = h; document.head.appendChild(l);
    });
  }
  function status() {
    if (!statusP) statusP = fetch('/api/pay?status=1', { headers: { Accept: 'application/json' } }).then((r) => (r.ok ? r.json() : { on: false })).catch(() => ({ on: false })).then((s) => { lastStatus = s; if (embOf(s) && (s.live || PREVIEW)) warm(); return s; });
    return statusP;
  }
  // on the site only when it is switched on (after the real 1 leu test); on the preview (/v2) as soon as the keys are saved
  const ready = () => status().then((s) => !!(s && s.on && (s.live || PREVIEW)));
  let sdkP = null;
  function sdk() {
    if (window.MyPOSEmbedded) return Promise.resolve(window.MyPOSEmbedded);
    if (!sdkP) sdkP = new Promise((ok, no) => { const s = document.createElement('script'); s.src = SDK; s.onload = () => (window.MyPOSEmbedded ? ok(window.MyPOSEmbedded) : no(new Error('sdk'))); s.onerror = () => { sdkP = null; no(new Error('sdk')); }; document.head.appendChild(s); });
    return sdkP;
  }
  // the online store's way: its script and a warm connection to myPOS while she looks at the page (the card form then loads sooner)
  function preload() {
    status().then((s) => { if (embOf(s)) warm(); });
    css();
  }
  // what the wallets' session says (Apple Pay switched on for the store): its first field, "wallet-cards-apple-google-…"
  function tokenInfo(t) { try { const p = JSON.parse(atob(t)).info.split('-'); return { apple: p[2] === '1', google: p[3] === '1' }; } catch (e) { return { apple: false, google: false }; } }
  // the bonus line: the server's text (the card's own, an offer's „+ BioLifting cadou…”, „-10% la plata online”)
  const bonusOf = (x) => String((x && (x.bonusText || (x.bonus && x.bonus.line))) || (x && x.bonusPct ? '-' + x.bonusPct + '% la plata online' : '')).trim();
  // (the shop's payment, noTitle: no title under the sum; the order is listed right above it, one name per procedure as in the cart)
  // the two prices side by side (George 10.12: „nu înțelegeam care e prețul pentru online și prețul pentru clinică… clare,
  // dar bune pentru marketing”): the list price crossed, the online price in gold as the best, the clinic's under it
  function sumTwo(x, pr) {
    const on = Number(x.amount), cl = Number(pr.clinic), full = Number(pr.full) || Number(x.full);
    const save = Math.round(cl - on), all = Math.round(full - on);
    return '<div class="cp-pr">' + (full > cl ? '<div class="cp-pr-r cp-pr-full"><span>Preț întreg</span><s>' + lei(full) + '</s></div>' : '') +
      '<div class="cp-pr-r cp-pr-on"><span><b>Online, acum</b><i>cel mai mic preț</i></span><strong>' + lei(on) + '</strong></div>' +
      '<div class="cp-pr-r cp-pr-cl"><span>La clinică</span><em>' + lei(cl) + '</em></div>' +
      (all > 0 ? '<p class="cp-pr-save">Economisești ' + lei(all) + ' plătind online</p>' : '') + '</div>';
  }
  function sumInner(x, noTitle, pr) {
    if (pr && Number(pr.clinic) > Number(x.amount)) return sumTwo(x, pr);
    const line = bonusOf(x), title = noTitle ? '' : String(x.title || '');
    const strike = Number(x.full) > Number(x.amount) ? '<s>' + lei(x.full) + '</s>' + (title ? ' · ' : '') : '';
    return '<b>' + lei(x.amount) + '</b>' + (line ? '<em class="cp-bonus">' + esc(line) + '</em>' : '') + (strike || title ? '<small>' + strike + esc(title) + '</small>' : '');
  }

  // the site's light look (v2/book-light.css). Solid, crisp, no blur and no fading anywhere (the owner, 23.11)
  const CSS = `
  /* the checkout's look (George, 17.12: „exact ca la SummitSkin, arată foarte profesional”): a one page checkout like Shopify's,
     the order's summary, her name and phone, the express buttons, „sau plătește cu cardul”, the card in a box of its own; fine
     light grey borders, 50px fields, one clear button. Solid, crisp, no blur and no fading (the owner, 23.11) */
  .cp{ font-family:'Inter',system-ui,sans-serif; color:#0b0b0d; -webkit-font-smoothing:antialiased; }
  .cp-sum{ margin:0 0 18px; padding:14px 16px; border-radius:12px; background:#f6f7f7; box-shadow:0 0 0 1px #e4e7e7 inset; }
  .cp-sum b{ display:block; font-size:28px; font-weight:800; letter-spacing:-.035em; line-height:1.05; color:#0b0b0d; }
  .cp-bonus{ display:block; margin-top:6px; font-style:normal; font-size:14px; font-weight:600; color:#0b7f74; }
  .cp-sum small{ display:block; margin-top:4px; font-size:13px; line-height:1.4; color:#6b7178; }
  .cp-sum s{ color:#9aa1aa; }
  .cp-sum2{ padding:4px 4px 10px; background:#fff; box-shadow:0 0 0 1px #dedede inset; }
  .cp-pr-r{ display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 12px; font-size:14.5px; color:#6b7178; }
  .cp-pr-r > span{ min-width:0; }
  .cp-pr-full s{ font-size:15px; }
  .cp-pr-on{ padding:12px; border-radius:10px; background:linear-gradient(120deg,#fbf1d6,#fff8e6); box-shadow:0 0 0 1.5px #d9a441 inset; color:#3a2606; }
  .cp-pr-on b{ display:block; font-size:15px; font-weight:800; color:#0b0b0d; line-height:1.2; }
  .cp-pr-on i{ display:block; margin-top:2px; font-style:normal; font-size:12.5px; font-weight:700; color:#8a5a00; }
  .cp-pr-on strong{ flex:none; font-size:28px; font-weight:800; letter-spacing:-.03em; line-height:1; color:#0b0b0d; }
  .cp-pr-cl em{ flex:none; font-style:normal; font-size:16px; font-weight:700; color:#0b0b0d; }
  .cp-pr-save{ margin:4px 12px 0; font-size:13px; font-weight:700; color:#0b7f74; }
  .cp-h{ margin:0 0 10px; font-size:18px; font-weight:700; letter-spacing:-.02em; line-height:1.25; color:#0b0b0d; }
  .cp-h small{ display:block; margin-top:3px; font-size:13px; font-weight:400; letter-spacing:0; line-height:1.4; color:#6b7178; }
  .cp-sec{ margin:20px 0 0; }
  .cp-sec:first-child, .cp-test + .cp-sec{ margin-top:0; }
  .cp-two{ display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr); gap:10px; }
  @media (max-width:340px){ .cp-two{ grid-template-columns:1fr; } }
  /* a field: its name inside, small on top once she types (as on SummitSkin) */
  .cp-f{ position:relative; display:block; min-width:0; }
  .cp-f input{ display:block; width:100%; height:50px; margin:0; padding:18px 12px 4px; border:1px solid #dedede; border-radius:12px; background:#fff; color:#0b0b0d; font:inherit; font-size:16px; line-height:1.2; box-shadow:none; box-sizing:border-box; -webkit-appearance:none; appearance:none; }
  .cp-f span{ position:absolute; left:13px; right:12px; top:15px; margin:0; font-size:15px; font-weight:400; line-height:1.2; letter-spacing:0; text-transform:none; color:#707070; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; pointer-events:none; }
  .cp-f input:focus + span, .cp-f input:not(:placeholder-shown) + span{ top:7px; font-size:11.5px; }
  .cp-f input:focus{ outline:none; border-color:#0f9083; box-shadow:0 0 0 1px #0f9083; }
  .cp-f.err input{ border-color:#c8443f; box-shadow:0 0 0 1px #c8443f; }
  .cp-note{ margin:8px 2px 0; font-size:12.5px; line-height:1.4; color:#6b7178; }
  .cp-msg{ margin:10px 2px 0; font-size:13.5px; font-weight:600; color:#b0362f; overflow-wrap:anywhere; }
  .cp-msg[hidden]{ display:none; }
  .cp-btn{ display:flex; align-items:center; justify-content:center; gap:8px; width:100%; min-height:54px; margin-top:16px; padding:10px 18px; border:0; border-radius:12px; color:#fff; background:#0f9083; box-shadow:none;
    font:inherit; font-size:16.5px; font-weight:700; letter-spacing:-.01em; text-decoration:none; cursor:pointer; -webkit-tap-highlight-color:transparent; box-sizing:border-box; }
  .cp-btn:active{ background:#0b7f74; }
  .cp-btn.busy{ pointer-events:none; opacity:.82; }
  .cp-btn.busy::before{ content:''; flex:none; width:16px; height:16px; border-radius:50%; border:2.2px solid rgba(255,255,255,.35); border-top-color:#fff; animation:cpSp .8s linear infinite; }
  .cp-ghost{ display:block; width:100%; min-height:50px; margin-top:10px; border-radius:12px; border:1px solid #dedede; background:#fff; color:#0b0b0d; box-shadow:none; font:inherit; font-size:14.5px; font-weight:600; cursor:pointer; box-sizing:border-box; }
  .cp-safe{ display:flex; align-items:center; justify-content:center; gap:6px; margin:14px 0 0; font-size:12.5px; line-height:1.45; color:#7a818b; text-align:center; }
  .cp-safe svg{ flex:none; }
  .cp-ret{ margin:12px 2px; font-size:12px; color:#7a818b; } .cp-ret a{ color:inherit; text-decoration:underline; text-underline-offset:2px; }
  /* the pay button with a gift (v2/shop.js, 4.12, George: „chenar auriu, ca o fundă de cadou”): a gold border around it, a soft
     glow, and the gift's tag set into the top of the border, like a legend; its lines wrap, never out of the button */
  .cp-main{ position:relative; margin-top:30px; padding:3px; border-radius:15px; background:linear-gradient(120deg,#d9a441,#f3d27a 50%,#b8862b); box-shadow:0 0 0 1px rgba(184,134,43,.25), 0 8px 26px -6px rgba(217,164,65,.55); }
  .cp-main .cp-btn{ margin-top:0; min-height:62px; padding:14px 18px 8px; }
  .cp-gift{ display:flex; flex-direction:row; justify-content:center; align-items:center; gap:.3em; max-width:100%; padding:5px 14px; border-radius:999px; font-size:12px; font-weight:800; line-height:1.2; letter-spacing:0; text-align:center; white-space:nowrap; overflow:hidden; color:#3a2606; background:linear-gradient(120deg,#d9a441,#f3d27a 50%,#c9963a); box-shadow:0 0 0 3px #fff, 0 6px 14px -8px rgba(120,80,10,.7); }
  .cp-gift > span{ display:block; }
  .cp-main .cp-gift{ position:absolute; z-index:3; top:auto; bottom:calc(100% - 14px); left:50%; transform:translateX(-50%); width:max-content; max-width:calc(100% - 24px); box-sizing:border-box; pointer-events:none; }
  .cp-giftl{ margin:12px 0 0; display:flex; justify-content:center; }
  .cp-alt .cp-or{ margin:18px 0 0; }
  .cp-alt .cp-ghost{ min-height:52px; margin-top:12px; font-size:15.5px; font-weight:700; }
  .cp-ghost.busy{ pointer-events:none; opacity:.7; }
  .cp-altn{ text-align:center; }
  /* the express buttons (Apple Pay where Apple Pay exists, else Google Pay), as tall as the fields, then „sau plătește cu cardul” */
  .cp-xp{ margin:20px 0 0; }
  .cp-xp[hidden]{ display:none; }
  .cp-xp-l{ margin:0 0 10px; font-size:14px; color:#6b7178; text-align:center; }
  .cp-w{ margin:0; }
  .cp-w + .cp-w{ margin-top:10px; }
  .cp-w:empty, .cp-w[hidden]{ display:none; }
  .cp-w iframe{ display:block; width:100% !important; height:52px !important; border:0; border-radius:12px; }
  .cp-box[hidden]{ display:none; }
  .cp-or{ display:flex; align-items:center; gap:12px; margin:16px 0 0; font-size:13.5px; font-weight:400; letter-spacing:0; text-transform:none; color:#6b7178; }
  .cp-or::before, .cp-or::after{ content:''; flex:1; height:1px; background:#e2e2e2; }
  .cp-or[hidden]{ display:none; }
  /* the card: one box, its head (the dot, „Card”, the schemes) and myPOS's secure form under it */
  .cp-pm{ margin-top:10px; border:1px solid #dedede; border-radius:12px; background:#fff; overflow:hidden; }
  .cp-pm-h{ display:flex; align-items:center; gap:10px; min-height:52px; padding:0 14px; border-bottom:1px solid #dedede; background:#fafafa; font-size:15px; font-weight:700; color:#0b0b0d; }
  .cp-pm-h > i{ flex:none; width:18px; height:18px; border-radius:50%; box-sizing:border-box; border:5.5px solid #0b0b0d; background:#fff; }
  .cp-pm-h > span{ flex:1; min-width:0; }
  .cp-pm-h > em{ display:flex; gap:5px; flex:none; font-style:normal; }
  .cp-pm-h svg{ display:block; width:34px; height:22px; }
  /* (myPOS's page draws a thin frame of its own at its edges: a pixel under the box's, so one line shows, not two) */
  .cp-card{ position:relative; min-height:400px; background:#fff; overflow:hidden; }
  .cp-card iframe{ display:block; width:calc(100% + 2px) !important; min-width:280px; margin:-1px -1px -1px; border:0; }
  .cp-box{ position:relative; }
  .cp-tap{ position:absolute; inset:0; z-index:2; border:0; padding:0; background:transparent; cursor:pointer; }
  .cp-tap[hidden]{ display:none; }
  /* while myPOS's form loads: its shape, field by field, and a thin bar running on top (not a spinner in an empty box) */
  .cp-load{ position:absolute; inset:0; z-index:1; padding:18px 16px; background:#fff; overflow:hidden; }
  .cp-load::before{ content:''; position:absolute; left:0; top:0; height:2px; width:35%; background:#0f9083; animation:cpBar 1.1s cubic-bezier(.4,0,.2,1) infinite; }
  .cp-load i{ display:block; height:50px; margin:0 0 12px; border-radius:12px; background:#f1f3f3; }
  .cp-load i.s{ width:38%; height:12px; margin:0 0 8px; border-radius:6px; }
  .cp-load i.b{ height:54px; margin-top:20px; background:#e3eeec; }
  .cp-load .cp-two i{ margin:0; }
  .cp-load .cp-two{ margin:0 0 12px; }
  .cp-load p{ margin:14px 0 0; font-size:13px; color:#6b7178; text-align:center; }
  @keyframes cpBar{ from{ transform:translateX(-100%); } to{ transform:translateX(290%); } }
  .cp-slow{ margin:12px 0 0; padding:14px 16px 4px; border-radius:12px; background:#fff8ec; box-shadow:0 0 0 1px rgba(176,120,20,.18) inset; }
  .cp-slow p{ margin:0 0 4px; font-size:14px; font-weight:600; color:#7a4b00; }
  .cp-slow[hidden]{ display:none; }
  .cp-ico .spin{ display:block; width:22px; height:22px; margin:0 auto 10px; border-radius:50%; border:2.5px solid rgba(20,165,150,.2); border-top-color:#14a596; animation:cpSp .8s linear infinite; }
  @keyframes cpSp{ to{ transform:rotate(360deg); } }
  .cp-state{ text-align:center; padding:14px 4px 4px; }
  .cp-state h3{ margin:0 0 8px; font-size:22px; font-weight:800; letter-spacing:-.03em; color:#0b0b0d; }
  .cp-state p{ margin:0 auto 14px; max-width:330px; font-size:14.5px; line-height:1.55; color:#4d545e; }
  .cp-ico{ width:64px; height:64px; margin:4px auto 14px; border-radius:50%; display:grid; place-items:center; background:#effaf8; box-shadow:0 0 0 1px rgba(20,165,150,.3) inset; }
  .cp-ico.bad{ background:#fdf1f0; box-shadow:0 0 0 1px rgba(200,68,63,.25) inset; }
  .cp-ico .spin{ margin:0; width:24px; height:24px; }
  .cp-root{ position:fixed; inset:0; z-index:230; display:flex; align-items:flex-end; justify-content:center; }
  .cp-bg{ position:absolute; inset:0; background:rgba(11,20,19,.42); }
  .cp-sheet{ position:relative; width:100%; max-width:480px; max-height:94dvh; overflow:auto; overscroll-behavior:contain; padding:14px 20px calc(20px + env(safe-area-inset-bottom)); box-sizing:border-box; border-radius:20px 20px 0 0; color:#0b0b0d;
    background:#fff; box-shadow:0 -10px 40px -20px rgba(11,40,38,.45); animation:cpUp .22s cubic-bezier(.2,.8,.2,1); }
  @keyframes cpUp{ from{ transform:translateY(24px); } to{ transform:none; } }
  @media (min-width:641px){ .cp-root{ align-items:center; padding:20px; } .cp-sheet{ border-radius:20px; padding:18px 28px 26px; } }
  .cp-head{ display:flex; align-items:center; justify-content:space-between; gap:10px; margin:0 0 14px; padding:0 0 12px; border-bottom:1px solid #ececec; }
  .cp-head p{ margin:0; font-size:16px; font-weight:700; letter-spacing:-.01em; color:#0b0b0d; }
  .cp-x{ width:36px; height:36px; border-radius:50%; border:0; background:#f1f3f3; color:#0b0b0d; cursor:pointer; display:grid; place-items:center; padding:0; }
  .cp-test{ margin:0 0 14px; padding:8px 12px; border-radius:10px; font-size:12.5px; background:#fff7e6; color:#8a5a00; }
  @media (prefers-reduced-motion:reduce){ .cp-sheet, .cp-load::before{ animation:none; } }
  .cp-up{ display:grid; gap:12px; margin:4px 0 0; padding:16px; border-radius:22px; text-align:left; min-width:0; box-shadow:inset 0 0 0 1.5px #d99d8c, 0 18px 34px -22px rgba(176,108,92,.6); background:linear-gradient(180deg,#fff8f5,#fff 45%); }
  .cp-state .cp-up p{ margin:0; max-width:none; }
  .cp-up .cp-up-k{ display:inline-flex; justify-self:start; align-items:center; gap:6px; max-width:100%; padding:5px 12px 5px 9px; border-radius:999px; font-size:13.5px; font-weight:700; line-height:1.3; color:#3b1c14; background:linear-gradient(125deg,#e7b3a3,#f8dccf 50%,#d99d8c); }
  .cp-up-k svg{ width:14px; height:14px; flex:none; }
  .cp-up-h{ display:flex; gap:12px; align-items:center; min-width:0; }
  .cp-up-h img{ flex:none; width:60px; height:60px; border-radius:14px; object-fit:cover; background:#f5f5f7; }
  .cp-up-h span{ display:grid; gap:2px; min-width:0; }
  .cp-up-h b{ font-size:18px; font-weight:750; letter-spacing:-.025em; line-height:1.2; color:#0b0b0d; overflow-wrap:anywhere; }
  .cp-up-h small{ font-size:13.5px; line-height:1.35; color:#646b75; overflow-wrap:anywhere; }
  .cp-up ul{ display:grid; gap:6px; margin:0; padding:0; list-style:none; }
  .cp-up li{ display:flex; gap:8px; align-items:flex-start; font-size:14px; line-height:1.35; color:#0b0b0d; min-width:0; overflow-wrap:anywhere; }
  .cp-up li::before{ content:'✓'; flex:none; font-weight:800; color:#a2543f; }
  .cp-up-pr{ display:flex; justify-content:space-between; align-items:baseline; gap:12px; padding-top:12px; border-top:.5px solid rgba(11,11,13,.1); font-size:14.5px; color:#646b75; }
  .cp-up-pr b{ font-size:1.35rem; font-weight:800; letter-spacing:-.04em; color:#0b0b0d; }
  .cp-up-pr s{ margin-left:8px; font-size:13px; color:#9aa1aa; }
  .cp-state .cp-up .cp-up-d{ font-size:15px; line-height:1.45; color:#0b0b0d; }
  .cp-up .cp-btn{ margin-top:0; background:#1d1d1f; box-shadow:0 12px 26px -14px rgba(0,0,0,.6); }
  .cp-up .cp-btn[hidden], .cp-up [data-cp-uppay]:empty{ display:none; }
  .cp-state .cp-up .cp-up-t{ font-size:12.8px; color:#9aa1aa; text-align:center; }
  .cp-up + .cp-btn{ margin-top:16px; }`;
  const ICON = {
    lock: '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
    check: '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#0f9083" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    bad: '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#c8443f" stroke-width="2.2" stroke-linecap="round"><path d="M12 7v6M12 17h.01"/></svg>',
    x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    // the card schemes the store takes (its wallets' session says V and M), on the card box's head
    visa: '<svg viewBox="0 0 34 22" role="img" aria-label="Visa"><rect width="34" height="22" rx="4" fill="#1434cb"/><text x="17" y="15.2" text-anchor="middle" font-family="Arial,Helvetica,sans-serif" font-size="10.5" font-weight="700" font-style="italic" letter-spacing=".3" fill="#fff">VISA</text></svg>',
    mc: '<svg viewBox="0 0 34 22" role="img" aria-label="Mastercard"><rect width="34" height="22" rx="4" fill="#252525"/><circle cx="13.5" cy="11" r="6" fill="#eb001b"/><circle cx="20.5" cy="11" r="6" fill="#f79e1b"/><path fill="#ff5f00" d="M17 6.1a6 6 0 0 1 0 9.8 6 6 0 0 1 0-9.8z"/></svg>',
  };
  function css() { if (!document.getElementById('cp-css')) { const s = document.createElement('style'); s.id = 'cp-css'; s.textContent = CSS; document.head.appendChild(s); } }
  // an app's own browser (Facebook, Instagram, TikTok…): it may open no new tab; the payment goes on in the same one
  const IN_APP = /FBAN|FBAV|FB_IAB|FBIOS|Instagram|musical_ly|TikTok|BytedanceWebview|Snapchat|Pinterest|LinkedInApp|\bLine\//i;
  // the phone and the browser, in one word for the payment's diagnostics (the owner, 27.11: „deep dig pentru erori”): ios-safari,
  // android-fb, mac-chrome… (no other detail of the device)
  const uaWord = () => {
    const u = navigator.userAgent || '';
    const os = /iPhone|iPad|iPod/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'ios' : /Android/.test(u) ? 'android' : /Mac OS X/.test(u) ? 'mac' : /Windows/.test(u) ? 'win' : 'other';
    const br = /Instagram/.test(u) ? 'ig' : /FBAN|FBAV|FB_IAB|FBIOS/.test(u) ? 'fb' : /TikTok|musical_ly|Bytedance/.test(u) ? 'tt' : /Edg\//.test(u) ? 'edge' : /SamsungBrowser/.test(u) ? 'samsung'
      : /CriOS|Chrome\//.test(u) ? 'chrome' : /FxiOS|Firefox\//.test(u) ? 'firefox' : /Safari\//.test(u) ? 'safari' : 'other';
    return os + '-' + br;
  };
  const ERR = {
    off: 'Plata online nu e pornită acum.', already_paid: 'E deja plătită.', cancelled: 'Programarea nu mai e activă.', not_found: 'Nu am găsit ce vrei să plătești.', expired: 'Ora ținută a expirat. Alege din nou ora.',
    not_in_city: 'Asta nu se face în clinica aleasă.', missing_contact: 'Scrie numele și telefonul.', card_not_ready: 'Plata pentru card nu e gata încă.', net: 'Nu avem internet acum. Încearcă din nou.',
    bad_phone: 'Numărul de telefon nu pare corect.', missing_name: 'Scrie numele tău.', has_booking: 'Ai deja o programare în ziua asta. Pentru încă una, scrie-ne pe WhatsApp.', paid_before: 'Ai plătit deja asta și ai programarea. Pentru încă una, scrie-ne pe WhatsApp.', no_url: 'Nu am putut deschide plata. Încearcă din nou.',
    // the package after the payment (api/_lib/shop.js upOffer)
    up_used: 'Ai trecut deja la pachet.', up_expired: 'Oferta pachetului a expirat.', up_none: 'Oferta pachetului nu mai e valabilă.', up_not_paid: 'Plata ta încă se confirmă. Încearcă din nou în câteva secunde.',
  };

  let seq = 0, active = null;
  // one payment at a time (myPOS's form has fixed names in the page)
  function open(o) {
    o = o || {};
    css();
    if (active) active.destroy();
    let host = o.mount, sheet = null;
    if (!host) {
      sheet = document.createElement('div');
      sheet.className = 'cp-root';
      sheet.innerHTML = '<div class="cp-bg" data-cp-x></div><div class="cp-sheet" role="dialog" aria-modal="true" aria-label="Plata"><div class="cp-head"><p>Plata online</p><button type="button" class="cp-x" data-cp-x aria-label="Închide">' + ICON.x + '</button></div><div class="cp-host"></div></div>';
      document.body.appendChild(sheet);
      host = sheet.querySelector('.cp-host');
      document.documentElement.style.overflow = 'hidden';
    }
    let done = false, settle;
    const result = new Promise((r) => { settle = r; });
    const me = { destroy, id: ++seq };
    active = me;
    const finish = (r) => { if (done) return; done = true; polling++; settle(r); };
    // the caller hears that the payment started or did not pass (never breaks the payment)
    const trouble = (type, hard) => { try { if (o.onTrouble && !done) o.onTrouble({ type, hard: !!hard }); } catch (e) { /* the caller's own */ } };
    let polling = 0;
    function destroy() {
      if (active === me) active = null;
      polling++;
      host.querySelectorAll('.cp-card, .cp-w').forEach((x) => { x.innerHTML = ''; });
      ['IPCForm', 'myposCheckoutThreedsModalBackdrop'].forEach((id) => { const x = document.getElementById(id); if (x) x.remove(); });
    }
    function closeSheet() {
      destroy();
      if (!sheet) return;
      document.documentElement.style.overflow = '';
      sheet.remove();
    }
    if (sheet) sheet.addEventListener('click', (e) => { if (e.target.closest('[data-cp-x]')) { closeSheet(); if (!done && o.onClose) o.onClose(); finish({ paid: false }); } });

    // ---- what is known at once: the preview's numbers, the way (from the status asked when the page loaded), her contact
    const ask = o.contact !== false;
    const known = Object.assign({}, store.get(ME) || {}, o.contact && typeof o.contact === 'object' ? o.contact : {});
    const who = { name: String(known.name || ''), phone: String(known.phone || '') };
    let order = null, orderErr = null, way = (lastStatus && lastStatus.provider) || 'requests';
    let contactSaved = '', link = '', linkP = null, n = me.id + '-' + Date.now().toString(36);
    const view = Object.assign({ amount: 0, full: 0, title: '', bonusText: '' }, o.preview || {});

    const $ = (s) => host.querySelector(s);
    const say = (t) => { const x = $('.cp-msg'); if (x) { x.textContent = t || ''; x.hidden = !t; } };
    const flag = (k, bad) => { const x = $('[data-cp-f="' + k + '"]'); if (x) x.classList.toggle('err', !!bad); };
    const fv = (k) => { const x = $('[name="cp-' + k + '"]'); return x ? x.value.trim() : ''; };
    const valid = () => !ask || (fv('name').length >= 2 && phoneOk(fv('phone')));
    function stateHtml(kind, title, text, buttons) {
      return '<div class="cp-state"><div class="cp-ico' + (kind === 'bad' ? ' bad' : '') + '">' + (kind === 'wait' ? '<i class="spin"></i>' : kind === 'bad' ? ICON.bad : ICON.check) + '</div><h3>' + title + '</h3>' + (text ? '<p>' + text + '</p>' : '') + (buttons || '') + '</div>';
    }
    // the gold tag is one line (George, 4.12 evening): its letters shrink a little until the whole line fits the button
    const fitGift = () => { const g = host.querySelector('.cp-main .cp-gift'); if (!g || !g.clientWidth) return; let fs = 12; g.style.fontSize = fs + 'px'; while (g.scrollWidth > g.clientWidth + 1 && fs > 8.5) { fs -= 0.5; g.style.fontSize = fs + 'px'; } };
    let giftRO = null;
    const paint = (h) => { if (active === me || done) { host.innerHTML = '<div class="cp">' + h + '</div>'; fitGift(); if (window.ResizeObserver && host.querySelector('.cp-main .cp-gift')) { if (giftRO) giftRO.disconnect(); giftRO = new ResizeObserver(fitGift); giftRO.observe(host.querySelector('.cp-main')); } } };

    // the one screen, drawn once (typing never redraws it)
    function screen() {
      // (the pay step with two ways, 4.12: the gift on the pay button, the second way under it; only when the caller gives them)
      // (its lines: one per line of the text, the gold tag set in the button's gold border)
      const gift = o.payGift ? '<span class="cp-gift">' + String(o.payGift).split('\n').map((x) => '<span>' + esc(x) + '</span>').join('') + '</span>' : '';
      const alt = o.alt && o.alt.text ? '<div class="cp-alt"><p class="cp-or">sau</p><button type="button" class="cp-ghost cp-altb" data-cp-alt>' + esc(o.alt.text) + '</button>' + (o.alt.note ? '<p class="cp-note cp-altn">' + esc(o.alt.note) + '</p>' : '') + '</div>' : '';
      // (the shape of myPOS's form while it loads: its four fields and its button)
      const skel = '<div class="cp-load" aria-busy="true"><i class="s"></i><i></i><div class="cp-two"><i></i><i></i></div><i></i><i class="b"></i><p>Se încarcă formularul securizat myPOS…</p></div>';
      const tap = '<button type="button" class="cp-tap" data-cp-tap aria-label="Scrie întâi numele și telefonul"' + (ask ? '' : ' hidden') + '></button>';
      paint((order && order.sandbox ? '<p class="cp-test">Cont de test myPOS: plătește doar cu un card de test.</p>' : '') +
        '<div class="cp-sum' + (o.prices ? ' cp-sum2' : '') + '" data-cp-sum>' + sumInner(order || view, o.kind === 'shop', o.prices) + '</div>' +
        // only her name and phone (George, 17.12: „nr de telefon și nume ajunge”)
        (ask ? '<div class="cp-sec"><h3 class="cp-h">Contact</h3><div class="cp-two">' +
          '<label class="cp-f" data-cp-f="name"><input name="cp-name" type="text" autocomplete="name" autocapitalize="words" enterkeyhint="next" placeholder=" " value="' + esc(who.name) + '"><span>Nume</span></label>' +
          '<label class="cp-f" data-cp-f="phone"><input name="cp-phone" type="tel" inputmode="tel" autocomplete="tel" enterkeyhint="go" placeholder=" " value="' + esc(who.phone) + '"><span>Telefon</span></label></div>' +
          '<p class="cp-note">Îți trimitem confirmarea pe WhatsApp.</p></div>' : '') +
        // the law's word before she pays (29.12, OUG 34/2014 art. 6; George: small, grey, before the payment): the 24 hours, the 14 days
        (o.kind === 'test' ? '' : '<p class="cp-note cp-ret">Programarea se modifică sau se anulează cu minimum 24 de ore înainte; ulterior, ședința se consideră efectuată. Drept de retragere: 14 zile de la plată, conform art. 9 din OUG nr. 34/2014. Ulterior, sumele achitate nu se rambursează. <a href="/politica-de-garantie" target="_blank" rel="noopener">Condiții</a></p>') +
        '<p class="cp-msg" hidden></p>' +
        (way === 'embedded'
          ? '<div class="cp-xp" id="cpWB' + n + '" hidden><p class="cp-xp-l">Plată rapidă</p><div class="cp-box"><div class="cp-w" id="cpW' + n + '"></div><div class="cp-w" id="cpG' + n + '" hidden></div>' + tap + '</div><p class="cp-or" id="cpO' + n + '" hidden>sau plătește cu cardul</p></div>' +
            '<div class="cp-sec"><h3 class="cp-h">Plata<small>Toate plățile sunt securizate și criptate.</small></h3>' +
            '<div class="cp-slow" data-cp-slow hidden><p>Formularul de plată se încarcă greu.</p><button type="button" class="cp-btn" data-cp-page>Plătesc pe pagina myPOS</button><button type="button" class="cp-ghost" data-cp-retry>Încearcă din nou aici</button></div>' +
            '<div class="cp-pm"><div class="cp-pm-h"><i></i><span>Card</span><em>' + ICON.visa + ICON.mc + '</em></div><div class="cp-box"><div class="cp-card" id="cpC' + n + '">' + skel + '</div>' + tap + '</div></div></div>' + (gift ? '<p class="cp-giftl">' + gift + '</p>' : '')
          : (gift ? '<div class="cp-main">' + gift + '<button type="button" class="cp-btn" data-cp-pay>' + payLabel() + '</button></div>' : '<button type="button" class="cp-btn" data-cp-pay>' + payLabel() + '</button>') + '<p class="cp-note" data-cp-parts' + (partsLine() ? '>' + partsLine() : ' hidden>') + '</p>') + alt +
        '<p class="cp-safe">' + ICON.lock + (way === 'embedded' ? 'Plată securizată prin myPOS. Datele cardului nu ajung la noi.' : 'Pe pagina securizată myPOS completezi doar cardul. Emailul și telefonul de acolo nu sunt obligatorii.') + '</p>');
    }
    // a sum over 990 lei is paid in parts, one after another (28.11: myPOS takes at most ~1.000 lei in one online payment here)
    const partsOfOrder = () => (order && Array.isArray(order.parts) && order.parts.length > 1 ? order.parts : null);
    const payLabel = () => { const ps = partsOfOrder(); return ps ? 'Plătesc tranșa 1 din ' + ps.length + ' · ' + lei(ps[0]) : o.payText ? String(o.payText) : 'Plătesc ' + lei((order || view).amount); };
    const partsLine = () => { const ps = partsOfOrder(); return ps ? 'Plătești acum ' + lei(order.amount) + ' în ' + ps.length + ' tranșe, una după alta: ' + ps.map(lei).join(' + ') + '. Prețul rămâne același.' : ''; };
    const refreshSum = () => {
      const s = $('[data-cp-sum]'); if (s && order) s.innerHTML = sumInner(order, o.kind === 'shop', o.prices);
      const b = $('[data-cp-pay]'); if (b && order) b.textContent = payLabel();
      const l = $('[data-cp-parts]'); if (l) { l.textContent = partsLine(); l.hidden = !partsLine(); }
    };
    let part = null; // the server's word on the parts: { n, count, amount, paid, paidLei, left }

    // ---- the order, in the background
    async function makeOrder() {
      try {
        const ref = await Promise.resolve(o.ref);
        const st = await status();
        // her name and phone known already (this device): the myPOS page is made in the same call
        const known = ask && valid() ? { name: fv('name'), phone: fv('phone') } : null;
        order = await post(Object.assign({ action: 'create', split: !!o.split, deposit: !!o.deposit, via: o.via === 'page' ? 'page' : '', kind: o.kind, ref, upKey: o.upKey || undefined, city: o.city, name: ask ? fv('name') || who.name : o.name, phone: ask ? fv('phone') || who.phone : o.phone, page: o.page || location.pathname, src: o.src || srcNow(), adc: window.C360_CONSENT === true ? 1 : 0 },
          known ? { link: true, notice: 'whatsapp-confirmation' } : {}));
        if (known && order.url) link = order.url;
        if (known && !order.contactError && known.name === fv('name') && known.phone === fv('phone')) saidContact(known);
        order.kind = o.kind;
        gadsMade(order);
        if (o.onOrder) o.onOrder({ orderId: order.orderId, key: order.key, amount: order.amount });
        // the live view of the carts (site-pulse.js, Admin → Site): only the order's opaque id, never her name or phone
        try { document.dispatchEvent(new CustomEvent('c360:order', { detail: { orderId: order.orderId, kind: o.kind } })); } catch (e) { /* old browser */ }
        post({ action: 'trace', orderId: order.orderId, key: order.key, step: 'ua', code: uaWord() }, true).catch(() => {});
        if ((order.provider || st.provider) !== way) { way = order.provider; screen(); } else refreshSum();
        if (way === 'embedded') embedded();
        if (valid()) saveContact().then(() => { if (way === 'requests') prep(); }, () => {});
        return order;
      } catch (e) {
        orderErr = e;
        throw e;
      }
    }
    let orderP = null;
    const ensureOrder = () => { if (!orderP) orderP = makeOrder(); return orderP; };

    // ---- her name and phone: saved as soon as they are right (a little after she stops typing), once per value
    // (one call at a time per value: the order's making and her typing asked it twice at once before, 23.11; on the Partners
    // way the same call makes the myPOS page too)
    let contactP = null, contactK = '';
    function saidContact(c) {
      contactSaved = c.name + '|' + digits(c.phone);
      store.set(ME, { name: c.name, phone: c.phone });
      if (o.onContact) o.onContact({ name: c.name, phone: c.phone });
      host.querySelectorAll('[data-cp-tap]').forEach((x) => { x.hidden = true; });
    }
    async function saveContact() {
      if (!ask) return true;
      const c = { name: fv('name'), phone: fv('phone') }, key = c.name + '|' + digits(c.phone);
      if (contactSaved === key) return true;
      if (contactP && contactK === key) return contactP;
      contactK = key;
      contactP = (async () => {
        await ensureOrder();
        if (contactSaved === key) return true;
        const r = await post({ action: 'contact', orderId: order.orderId, key: order.key, name: c.name, phone: c.phone, consent: true, notice: 'whatsapp-confirmation', link: way === 'requests' && !link });
        if (r.url) link = r.url;
        saidContact(c);
        return true;
      })();
      contactP.catch(() => {}).then(() => { if (contactK === key) contactP = null; });
      return contactP;
    }
    // the myPOS page of this order, made in the background (the tap then only opens it)
    function getLink() {
      if (link) return Promise.resolve(link);
      if (!linkP) {
        linkP = ensureOrder().then(() => saveContact()).then(() => link || post({ action: 'link', orderId: order.orderId, key: order.key }).then((r) => { link = r.url; return link; }));
        linkP.catch(() => { linkP = null; });
      }
      return linkP;
    }
    // made ahead quietly: a failure here says nothing (the tap's own tab tries again, and says what failed)
    const prep = () => getLink().catch((e) => { note('prep', e && (e.code || e.status)); });
    const note = (step, code) => { if (order) post({ action: 'trace', orderId: order.orderId, key: order.key, step, code: String(code || '') }, true).catch(() => {}); };
    let typing = 0;
    host.addEventListener('input', (e) => {
      if (!e.target.closest('.cp-f')) return;
      const k = (e.target.name || '').replace('cp-', ''); flag(k, false); say('');
      clearTimeout(typing);
      typing = setTimeout(() => { if (valid()) { saveContact().then(() => { if (way === 'requests') prep(); }, (err) => showErr(err)); } }, 450);
    });
    function showErr(e) {
      if (e && e.code === 'bad_phone') flag('phone', true);
      if (e && e.code === 'missing_name') flag('name', true);
      say((e && ERR[e.code]) || (o.kind === 'test' && e && e.said ? 'myPOS ' + (e.status || '') + ': ' + e.said : 'Nu am putut pregăti plata. Încearcă din nou.'));
    }
    function needContact() {
      const bn = fv('name').length < 2, bp = !phoneOk(fv('phone'));
      flag('name', bn); flag('phone', bp);
      say(bn && bp ? 'Scrie numele și telefonul.' : bn ? 'Scrie numele tău.' : 'Scrie un număr de telefon valid.');
      const f = $(bn ? '[name="cp-name"]' : '[name="cp-phone"]'); if (f) f.focus();
    }

    // ---- the tap: only opens the page (a blank tab at once when the link isn't there yet, Safari lets that through)
    host.addEventListener('click', (e) => {
      const b = e.target.closest('button, a'); if (!b || !host.contains(b)) return;
      if (b.hasAttribute('data-cp-tap')) { if (!valid()) needContact(); else saveContact().catch(showErr); return; }
      if (b.hasAttribute('data-cp-retry')) { start(); return; }
      if (b.hasAttribute('data-cp-split')) { o.split = true; note('tap', 'split'); start(); return; }
      if (b.hasAttribute('data-cp-deposit')) { o.deposit = true; note('tap', 'deposit'); start(); return; }
      if (b.hasAttribute('data-cp-page')) { o.via = 'page'; note('tap', 'page'); start(); return; }
      if (b.hasAttribute('data-cp-done')) { closeSheet(); return; }
      // the second way (the caller's: the pay step with two ways, 4.12): her name and phone first, saved on the order, then hers
      if (b.hasAttribute('data-cp-alt')) {
        e.preventDefault();
        if (!o.alt || typeof o.alt.onTap !== 'function' || b.disabled) return;
        if (!valid()) { needContact(); return; }
        const label = b.textContent;
        b.disabled = true; b.classList.add('busy'); b.textContent = o.alt.busy || 'Un moment…'; say('');
        const back = (msg) => { if (!b.isConnected) return; b.disabled = false; b.classList.remove('busy'); b.textContent = label; if (msg) say(msg); };
        ensureOrder().then(() => saveContact()).then(() => o.alt.onTap({ orderId: order.orderId, key: order.key, name: fv('name'), phone: fv('phone') })).then((r) => {
          if (r && r.ok) { destroy(); finish({ paid: false, alt: true }); return; }
          back((r && r.said) || 'Nu a mers. Încearcă din nou într-o clipă.');
        }, (err) => { if (err && err.fromRef) { back(''); return; } if (err && (err.code === 'bad_phone' || err.code === 'missing_name')) { back(''); showErr(err); return; } back((err && ERR[err.code]) || 'Nu a mers. Încearcă din nou într-o clipă.'); });
        return;
      }
      if (b.hasAttribute('data-cp-clinic')) {
        b.disabled = true;
        const leave = () => { destroy(); if (sheet) closeSheet(); if (o.onClinic) o.onClinic({ name: fv('name') || who.name, phone: fv('phone') || who.phone }); finish({ paid: false, clinic: true }); };
        if (order && (order.kind === 'booking' || order.kind === 'hold')) post({ action: 'clinic', orderId: order.orderId, key: order.key }).then(leave, leave); else leave();
        return;
      }
      if (b.hasAttribute('data-cp-next')) { e.preventDefault(); const inApp = IN_APP.test(navigator.userAgent || ''); link = null; linkP = null; note('tap', 'next'); go(inApp ? '_self' : '_blank'); return; }
      if (!b.hasAttribute('data-cp-pay') && !b.hasAttribute('data-cp-again')) return;
      e.preventDefault();
      if (b.hasAttribute('data-cp-pay') && !valid()) { needContact(); return; }
      // the page of myPOS made already: opened in this very tap
      const inApp = IN_APP.test(navigator.userAgent || '');
      if (link) { note('tap', 'link'); trouble('started'); if (inApp) { busy(b); sameTab(link); return; } const w = window.open(link, '_blank'); if (!w) { busy(b); sameTab(link); } else waitPaid(); return; }
      // the order there, its page not yet: a new tab of ours makes it and goes there by itself (iOS stops this page as soon
      // as the tab opens, so nothing is left to do here: 23.11); an app's browser that opens no tabs: the same tab
      if (order) { note('tap', inApp ? 'go-self' : 'go'); trouble('started'); if (inApp) busy(b); go(inApp ? '_self' : '_blank'); return; }
      // the order not made yet (a tap in the first second): it is waited for here, then the same tab (a tab opened now would
      // stop this page before the order is made)
      const label = b.textContent; b.disabled = true; b.classList.add('busy'); b.textContent = 'Se pregătește plata…';
      ensureOrder().then(() => { note('tap', 'late'); trouble('started'); b.textContent = 'Se deschide plata…'; if (link) sameTab(link); else go('_self'); }, (err) => { b.disabled = false; b.classList.remove('busy'); b.textContent = label; showErr(err); });
    });
    // the tap that leaves this page (myPOS's page in the same tab): the button says so until the page goes; back on it (the
    // browser kept it) or nothing left after 12 s, its words again
    function busy(b) {
      if (!b || b.classList.contains('busy')) return;
      const label = b.textContent; b.disabled = true; b.classList.add('busy'); b.textContent = 'Se deschide plata…';
      let t = 0;
      const back = () => { clearTimeout(t); removeEventListener('pageshow', back); if (!b.isConnected) return; b.disabled = false; b.classList.remove('busy'); b.textContent = label; };
      addEventListener('pageshow', back); t = setTimeout(back, 12000);
    }
    // the tap's tab: a form sent to /api/pay-go (her name and phone in the body, never in a URL); that tab saves them, makes
    // the myPOS page and goes there by itself. A new tab that did not open (an app's browser): the same tab after a moment.
    function go(target) {
      const c = ask ? { name: fv('name') || who.name, phone: fv('phone') || who.phone } : null;
      if (c && c.name && c.phone) { who.name = c.name; who.phone = c.phone; store.set(ME, c); if (o.onContact && contactSaved !== c.name + '|' + digits(c.phone)) o.onContact(c); }
      store.set('c360-pay-pending', { orderId: order.orderId, key: order.key, amount: order.amount, title: order.title, kind: order.kind || o.kind, at: Date.now() });
      const f = document.createElement('form');
      f.method = 'POST'; f.action = '/api/pay-go'; f.style.display = 'none';
      const add = (k, v) => { const i = document.createElement('input'); i.type = 'hidden'; i.name = k; i.value = v; f.appendChild(i); };
      add('orderId', order.orderId); add('key', order.key);
      if (c) { add('name', c.name || ''); add('phone', c.phone || ''); add('notice', 'whatsapp-confirmation'); }
      document.body.appendChild(f);
      // a new tab of its own, opened in the tap and named: the form goes into it. None given (an app's browser, a blocker):
      // the same tab. Never guessed from the focus afterwards (two tabs on one payment, 23.11).
      let w = null;
      if (target !== '_self') { const nm = 'c360pay' + String(n).replace(/\W/g, ''); try { w = window.open('', nm); } catch (x) { w = null; } if (w) f.target = nm; }
      if (!w) { note('tab', target === '_self' ? 'self' : 'none'); f.target = '_self'; f.submit(); return; }
      f.submit(); f.remove();
      waitPaid();
    }
    // the browser didn't open a tab (an app's own browser): the same tab, and the site says „Plătit” when she comes back
    function sameTab(url) {
      if (!/^https:\/\//.test(String(url || '')) && !/^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(String(url || ''))) { showErr({ code: 'no_url' }); return; }
      store.set('c360-pay-pending', { orderId: order.orderId, key: order.key, amount: order.amount, title: order.title, kind: order.kind || o.kind, at: Date.now() });
      location.assign(url);
    }
    function fail(msg, hard) {
      destroy(); active = me;
      trouble('refused', hard);
      // a sum above 990 refused on the online store (28.11: its own limit, not known yet): the same sum in tranches
      const split = order && order.provider === 'embedded' && !o.split && lastStatus && lastStatus.bigFrom && Number(order.amount) > Number(lastStatus.bigFrom);
      paint(stateHtml('bad', 'Plata nu a trecut', esc(msg || 'Banca nu a aprobat plata. Banii nu au fost luați.') + (split ? ' Poți plăti aceeași sumă în tranșe de cel mult 990 lei, una după alta.' : ''),
        (split ? '<button type="button" class="cp-btn" data-cp-split>Plătesc în tranșe</button><button type="button" class="cp-ghost" data-cp-retry>Încearcă din nou cu cardul</button>'
          : '<button type="button" class="cp-btn" data-cp-retry>Încearcă din nou</button>') + (o.onClinic ? '<button type="button" class="cp-ghost" data-cp-clinic>Plătesc în clinică</button>' : '')));
    }
    function paidNow(confirmed) {
      store.set('c360-pay-pending', null);
      const out = { paid: true, orderId: order.orderId, key: order.key, amount: order.amount, confirmed: !!confirmed };
      if (confirmed) gadsBuy(order.orderId, order.amount, order.kind || o.kind, order.sandbox, ask ? fv('phone') || who.phone : o.phone || who.phone);
      if (o.onPaid) o.onPaid(out);
      if (!o.mount) paint(stateHtml('ok', 'Plătit', confirmed ? 'Mulțumim! Confirmarea vine și pe WhatsApp.' : 'Plata e în confirmare la bancă. Îți scriem pe WhatsApp imediat ce vine.', '<button type="button" class="cp-btn" data-cp-done>Gata</button>'));
      finish(out);
    }
    // she pays in the myPOS tab; this one asks the server every few seconds (at once when she comes back)
    function waitPaid() {
      store.set('c360-pay-pending', { orderId: order.orderId, key: order.key, amount: order.amount, title: order.title, kind: order.kind || o.kind, at: Date.now() });
      const pw = part && part.count > 1 && part.amount ? part : partsOfOrder() ? { n: 1, count: partsOfOrder().length, amount: partsOfOrder()[0] } : null;
      paint(stateHtml('wait', pw ? 'Plătește tranșa ' + pw.n + ' din ' + pw.count + ' în fila myPOS' : 'Plătește în fila myPOS', 'S-a deschis cu ' + lei(pw ? pw.amount : order.amount) + ' completat. Când ai plătit, revino aici: se actualizează singur.',
        '<button type="button" class="cp-btn" data-cp-again>Deschide din nou plata</button>' + (o.onClinic ? '<button type="button" class="cp-ghost" data-cp-clinic>Plătesc în clinică</button>' : '')));
      const mine = ++polling, t0 = Date.now(), said = {};
      const tick = async () => {
        if (mine !== polling || done) return;
        let r = {};
        try { r = await post({ action: 'check', orderId: order.orderId, key: order.key }); } catch (e) { r = {}; }
        if (mine !== polling || done) return;
        if (r.paid) { paidNow(true); return; }
        // one part paid, more to pay: the next part's button (its own myPOS page, made when she taps)
        if (r.part) {
          const was = part ? part.paid : 0;
          part = r.part;
          if (part.paid > was && part.paid < part.count) {
            link = null; linkP = null; said.refused = false;
            paint(stateHtml('ok', 'Tranșa ' + part.paid + ' din ' + part.count + ' a trecut', 'Au intrat ' + lei(part.paidLei) + '. Mai ai ' + lei(part.left) + ': tranșa ' + part.n + ' din ' + part.count + ', de ' + lei(part.amount) + '.',
              '<button type="button" class="cp-btn" data-cp-next>Plătesc tranșa ' + part.n + ' din ' + part.count + ' · ' + lei(part.amount) + '</button>'));
          }
        }
        // the payment did not pass on myPOS's page (27.11): she hears it here, and what to do; the desk calls her too
        if (r.refused && !said.refused) {
          said.refused = true;
          trouble('refused');
          // a cart above 990 lei refused whole (George 29.11: „lasă așa o plată, dacă nu merge zicem să lase un avans de 990”):
          // the hour reserved with a 990 lei deposit, the rest paid at the clinic (api/_lib/shop.js); a new order, on her tap
          const dep = !!(order && order.canDeposit && !o.deposit), restLei = dep ? Math.round((Number(order.amount) - 990) * 100) / 100 : 0;
          const clinic = o.onClinic ? '<button type="button" class="cp-ghost" data-cp-clinic>Plătesc în clinică</button>' : '';
          paint(dep
            ? stateHtml('bad', 'Plata nu a trecut', 'Banii nu au fost luați. La sume mari, unele bănci au o limită pentru plățile online. Îți poți rezerva ora cu un avans de ' + lei(990) + ', iar restul de ' + lei(restLei) + ' îl plătești la clinică. Sau încerci din nou, cu același card ori cu altul.',
              '<button type="button" class="cp-btn" data-cp-deposit>Rezerv cu avans de ' + lei(990) + '</button><button type="button" class="cp-ghost" data-cp-again>Încearcă din nou cu cardul</button>' + clinic)
            : stateHtml('bad', 'Plata nu a trecut', 'Banii nu au fost luați. Poți încerca din nou, cu același card sau cu altul. La sume mari, unele bănci au o limită pentru plățile online, pe care o poți mări din aplicația băncii.' + ((who.phone || fv('phone')) ? ' Dacă tot nu merge, te sunăm noi.' : ''),
              '<button type="button" class="cp-btn" data-cp-again>Încearcă din nou</button>' + clinic));
        }
        // the money is in the account already, myPOS's word about the order not yet
        if (r.confirming && !said.confirming) { said.confirming = true; paint(stateHtml('wait', 'Plata se confirmă', 'Am văzut plata de ' + lei(order.amount) + '. Confirmarea vine de obicei în câteva minute și pagina se actualizează singură. Nu plăti a doua oară.')); }
        if (r.status === 'failed' || r.status === 'mismatch' || r.status === 'double') { fail(r.status === 'double' ? 'E deja plătită. A doua plată se întoarce singură pe card.' : 'Plata a expirat sau a fost anulată. Banii nu au fost luați.'); return; }
        if (Date.now() - t0 < 45 * 60e3) setTimeout(tick, document.hidden ? 8000 : 2500);
      };
      setTimeout(tick, 2000);
      const vis = () => { if (!document.hidden && mine === polling && !done) { document.removeEventListener('visibilitychange', vis); tick(); } };
      document.addEventListener('visibilitychange', vis);
    }
    // myPOS said yes in the page (the embedded way): its signed answer is asked for at the server
    async function confirm() {
      destroy(); active = me;
      paint(stateHtml('wait', 'Verificăm plata…', 'Durează câteva secunde.'));
      let r = { paid: false };
      for (let i = 0; i < 8 && !r.paid; i++) {
        if (i) await new Promise((w) => setTimeout(w, 1500));
        try { r = await post({ action: 'check', orderId: order.orderId, key: order.key }); } catch (e) { r = { paid: false }; }
        if (r.status === 'failed' || r.status === 'mismatch' || r.status === 'double') break;
      }
      if (r.status === 'failed' || r.status === 'mismatch' || r.status === 'double') { fail(r.status === 'double' ? 'E deja plătită. A doua plată se întoarce singură pe card.' : ''); return; }
      paidNow(!!r.paid);
    }
    // Apple Pay, above the card form (28.11): on an iPhone or a Mac whose browser has it (the apps' own browsers do not), when
    // the store's session says it is on and the server lets it (the 1 leu test always; clients once one payment with it has
    // passed). Its frame renamed at once: myPOS's own SDK names it "IPCIFrame", the very frame the card form is sent into, so on
    // George's iPhone the card form went into the Apple Pay slot and the card box stayed white (28.11); our SDK copy names it
    // "IPCIFrameApplePay", so the card form can start first (17.12)
    // The Apple Pay token, in the forms payment processors take, tried in turn on one tap until myPOS takes one (our SDK copy:
    // appleTokenVariants). George's tests 29.11: the payment step's AppleMerchantID is the store's identifier (the SDK's own
    // default; myPOS's Apple name, merchant.mypos.eu, is refused as a parameter), and the SDK's own form of the token (tk, the
    // whole token as JSON) is answered "Invalid Apple Token". A refused form takes no money; the first one taken pays, once
    const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
    const APPLE_TOKEN = [
      { name: 'pd', make: (p) => JSON.stringify(p.token.paymentData) },
      { name: 'pd64', make: (p) => b64(JSON.stringify(p.token.paymentData)) },
      { name: 'tk64', make: (p) => b64(JSON.stringify(p.token)) },
      { name: 'pay', make: (p) => JSON.stringify(p) },
      { name: 'tk', make: (p) => JSON.stringify(p.token) },
    ];
    // each refused form, on the order's trace: its name and myPOS's word
    const triesNote = (tries) => (tries || []).forEach((t) => { const e = t && t.error; note('apple', 'v-' + t.name + '-' + String((e && (e.StatusMsg || e.message || e.Status)) || 'none').replace(/\s+/g, '')); });
    const canApple = () => { try { return !!(window.ApplePaySession && window.ApplePaySession.canMakePayments()); } catch (e) { return false; } };
    async function applePay(M) {
      if (!order.wallets || !order.sessionToken || !tokenInfo(order.sessionToken).apple || !M.IS_APPLE_PAY_AVAILABLE || !canApple()) return;
      const slot = document.getElementById('cpW' + n), box = document.getElementById('cpWB' + n), or = document.getElementById('cpO' + n);
      if (!slot || !box) return;
      try {
        await M.createApplePayButton('cpW' + n, order.sessionToken, { isSandbox: !!order.sandbox, merchantName: 'Centrul360', appleTokenVariants: APPLE_TOKEN,
          onSuccess: (r) => { triesNote(r && r.tries); note('apple', 'paid-' + ((r && r.variant) || 'x')); confirm(); }, onDecline: (err) => appleNo(err) });
      } catch (e) { slot.innerHTML = ''; note('apple', 'none'); return; }
      const f = slot.querySelector('iframe');
      if (!f) return;
      const nm = 'cpAP' + String(n).replace(/\W/g, '');
      f.id = nm; f.setAttribute('name', nm);
      try { f.contentWindow.name = nm; } catch (e) { /* the renamed attribute is all there is */ }
      // as tall as the fields and the other express button, with their corners
      try { const st = f.contentDocument.createElement('style'); st.textContent = '.apple-pay-button{height:52px;border-radius:12px;}'; f.contentDocument.head.appendChild(st); } catch (e) { /* myPOS's own 40px */ }
      if (active !== me) return;
      box.hidden = false; if (or) or.hidden = false;
      note('apple', 'shown');
    }
    // Google Pay (17.12, George: „dacă nu are iPhone să-i apară doar Google Pay … 1:1 ca la Stripe”): only where there is no
    // Apple Pay (an iPhone or a Mac with it shows Apple Pay alone), when the wallets' session has Google Pay on and myPOS's own
    // check says this browser can pay with it (a saved card in Google Pay). myPOS runs it whole in its frame: the card data
    // never passes through the page; its success is checked at the server like the card form's
    async function googlePay(M) {
      if (!order.wallets || !order.sessionToken || !tokenInfo(order.sessionToken).google || !M.IS_GOOGLE_PAY_AVAILABLE || canApple()) return;
      if (typeof M.isGooglePayPaymentAvailable !== 'function' || typeof M.createGooglePayButton !== 'function') return;
      const slot = document.getElementById('cpG' + n), box = document.getElementById('cpWB' + n), or = document.getElementById('cpO' + n);
      if (!slot || !box) return;
      const sandbox = !!order.sandbox;
      const can = await new Promise((res) => {
        const t = setTimeout(() => res(false), 8000);
        try { M.isGooglePayPaymentAvailable(order.sessionToken, { isSandbox: sandbox, onAvailable: () => { clearTimeout(t); res(true); }, onUnavailable: () => { clearTimeout(t); res(false); } }); }
        catch (e) { clearTimeout(t); res(false); }
      });
      note('google', can ? 'can' : 'cannot');
      if (!can || active !== me) return;
      slot.hidden = false;
      try {
        await M.createGooglePayButton('cpG' + n, order.sessionToken, { isSandbox: sandbox,
          onPaymentStarted: () => { note('google', 'start'); trouble('started'); },
          onSuccess: () => { note('google', 'paid'); confirm(); },
          onDecline: (e) => googleNo(e), onError: (e) => googleNo(e) });
      } catch (e) { slot.innerHTML = ''; slot.hidden = true; note('google', 'none'); return; }
      const f = slot.querySelector('iframe');
      if (f) { const nm = 'cpGP' + String(n).replace(/\W/g, ''); f.id = nm; f.setAttribute('name', nm); try { f.contentWindow.name = nm; } catch (e) { /* the attribute is enough */ } }
      if (active !== me) return;
      box.hidden = false; if (or) or.hidden = false;
      note('google', 'shown');
    }
    function googleNo(e) {
      if (active !== me) return;
      const m = e && e.message ? e.message : e;
      const code = String((m && (m.StatusMsg || m.message || m.Status || m.event)) || '').split('|')[0].trim();
      note('google', 'decline-' + (code || 'none').replace(/\s+/g, ''));
      say('Google Pay nu a mers. Banii nu au fost luați. Plătește cu cardul, mai jos.' + (o.kind === 'test' ? ' [' + JSON.stringify(m || '').slice(0, 300) + ']' : ''));
    }
    // Apple Pay said no (myPOS's merchant check, the bank, or a domain Apple does not know yet): the button goes, the card
    // form stays below. The SDK (our copy) says which step: { phase: 'validate' | 'process', error: myPOS's answer }; the 1 leu
    // test shows the whole answer, the order's trace keeps its code
    function appleNo(err) {
      if (active !== me) return;
      const box = document.getElementById('cpWB' + n), or = document.getElementById('cpO' + n);
      if (box) box.hidden = true;
      if (or) or.hidden = true;
      const phase = err && err.phase ? err.phase : '', e = err && err.phase ? err.error : err;
      // every form of the token refused: each one's name and myPOS's word, on the trace and on the 1 leu test
      if (e && Array.isArray(e.tries)) {
        triesNote(e.tries);
        const all = e.tries.map((t) => t.name + ': ' + String((t.error && (t.error.StatusMsg || t.error.message || t.error.Status)) || '?')).join(' · ');
        say('Apple Pay nu a mers. Banii nu au fost luați. Plătește cu cardul, mai jos.' + (o.kind === 'test' ? ' [plata · ' + all.slice(0, 600) + ']' : ''));
        return;
      }
      // myPOS's answer field by field (its signature left out), so it wraps and reads on a phone
      const said = e instanceof Error ? e.message : e && typeof e === 'object' ? Object.keys(e).filter((k) => k !== 'Signature').map((k) => k + ': ' + (e[k] && typeof e[k] === 'object' ? JSON.stringify(e[k]) : e[k])).join(' · ') : String(e || '');
      const code = String((e && (e.StatusMsg || e.message || e.Status)) || '').split('|')[0].trim();
      note('apple', 'decline-' + (phase || 'x') + '-' + (code || 'none'));
      const why = o.kind === 'test' ? (phase === 'validate' ? 'verificarea myPOS' : phase === 'process' ? 'plata' : 'Apple Pay') + ' · ' + said.slice(0, 400) : '';
      say('Apple Pay nu a mers. Banii nu au fost luați. Plătește cu cardul, mai jos.' + (why ? ' [' + why + ']' : ''));
    }
    // the embedded way: Apple Pay when there is one, then myPOS's card frame, one box each (a transparent cover asks for the
    // name and phone first)
    async function embedded() {
      let M;
      try { M = await sdk(); } catch (e) { fail('Formularul de plată nu s-a încărcat. Încearcă din nou.', true); return; }
      if (active !== me) return;
      const sandbox = !!order.sandbox;
      if (ask && contactSaved) host.querySelectorAll('[data-cp-tap]').forEach((x) => { x.hidden = true; });
      // where myPOS would send the page itself (it never does for a card: 3-D Secure opens over the page; its other ways may):
      // back here, and on „OK” with the order, so this page says „Plătit” (resume)
      const here = location.href.split('#')[0], ok = here + (here.indexOf('?') < 0 ? '?' : '&') + 'plata=' + encodeURIComponent(order.orderId) + '&k=' + encodeURIComponent(order.key);
      const params = Object.assign({}, order.params, { urlOk: ok, urlCancel: here });
      // myPOS's pay button in the colour of this page's own (the shop's sheet makes it black, the site's own sheet teal)
      const btn = btnColor();
      const look = { formBackgroundColor: '#ffffff', labelColor: '#6b7178', labelFontSize: '13px', inputBorderRadius: '12px', payButtonBackgroundColor: btn.bg, payButtonBorderColor: btn.bg,
        payButtonColor: '#ffffff', payButtonBackgroundColorHover: btn.hover, payButtonBorderColorHover: btn.hover, payButtonColorHover: '#ffffff', payButtonFontSize: '16px' };
      // the form not there after 20 s (myPOS slow or refusing, a blocker, a bad network: it would spin for ever): she is told
      // and gets the myPOS page, or another try here (28.11)
      const slow = setTimeout(() => { if (active !== me || !$('.cp-load')) return; note('form', 'slow'); const x = $('[data-cp-slow]'); if (x) { x.hidden = false; try { x.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { /* old browser */ } } }, 20000);
      // what the form says on its way, kept on the order's trace (myPOS's refusals show inside its frame; 28.11: a card refused)
      const said = (d) => String((d && typeof d === 'object' ? d.message || d.code || d.status || d.type || Object.keys(d).join('.') : d) || '').slice(0, 30);
      // the card form first, at once (17.12: it waited for the Apple Pay button before; myPOS's own page takes seconds). Safe beside
      // Apple Pay: our SDK names the Apple Pay frame "IPCIFrameApplePay" and Google Pay's "IPCIFrame_<n>", never "IPCIFrame", the
      // card form's (George's iPhone, 28.11: the card form went into the Apple Pay slot when both were "IPCIFrame"); renamed anyway
      const t0 = Date.now();
      M.createPayment('cpC' + n, params, { isSandbox: sandbox, onSuccess: () => { note('form', 'success'); confirm(); }, onError: (d) => { note('form', 'error-' + said(d)); fail('', true); }, onDecline: (d) => { note('form', 'decline-' + said(d)); fail(); },
        onPaymentStarted: () => { note('form', 'start'); trouble('started'); }, onPaymentStopped: () => { note('form', 'stop'); fail(); }, onMessageReceived: (d) => note('form', 'msg-' + said(d)) }, look)
        .then(() => { clearTimeout(slow); const l = $('.cp-load'); if (l) l.remove(); const x = $('[data-cp-slow]'); if (x) x.hidden = true; note('form', 'ready-' + Math.round((Date.now() - t0) / 100) / 10 + 's'); }).catch(() => { clearTimeout(slow); fail('Formularul de plată nu s-a încărcat. Încearcă din nou.', true); });
      // the express button beside it: Apple Pay where Apple Pay exists, else Google Pay (its check takes seconds: never in front of the
      // card form)
      applePay(M).then(() => { if (active === me && !canApple()) return googlePay(M); }).catch(() => {});
    }
    // the colour of this page's own pay button, for myPOS's (#rrggbb; its hover a little darker)
    function btnColor() {
      const hex = (c) => { const m = String(c || '').match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/); return m && (m[4] === undefined || Number(m[4]) > 0.9) ? m.slice(1, 4).map((x) => Number(x)) : null; };
      let rgb = null;
      try {
        const b = document.createElement('button'); b.className = 'cp-btn'; b.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
        host.appendChild(b); rgb = hex(getComputedStyle(b).backgroundColor); b.remove();
      } catch (e) { rgb = null; }
      if (!rgb) return { bg: '#0f9083', hover: '#0b7f74' };
      const h = (a) => '#' + a.map((x) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')).join('');
      return { bg: h(rgb), hover: h(rgb.map((x) => x * 0.86)) };
    }

    function start() {
      // the card form's script and connection while the order is made (the test's way is the store's before it is on)
      if (way === 'embedded' || o.kind === 'test' || (!o.split && lastStatus && lastStatus.big === 'embedded' && Number(view.amount) > Number(lastStatus.bigFrom || 990))) warm();
      n = me.id + '-' + Date.now().toString(36);
      link = ''; linkP = null; contactSaved = ''; orderErr = null; order = null; orderP = null;
      if (o.preview || lastStatus) screen(); else paint('<div class="cp-state"><div class="cp-ico"><i class="spin"></i></div></div>');
      ensureOrder().then(() => { if (!host.querySelector('[data-cp-sum]')) screen(); }, (e) => {
        if (e && e.fromRef) return; // the caller took over (onError)
        fail(ERR[e && e.code] || (o.kind === 'test' && e && e.said ? 'myPOS: ' + e.said : 'Nu am putut porni plata. Încearcă din nou.'), true);
      });
    }
    // a ref given as a promise that fails (the hour was taken): the caller decides
    if (o.ref && typeof o.ref.then === 'function') o.ref = o.ref.catch((e) => { const err = Object.assign(new Error((e && e.code) || 'ref'), { code: (e && e.code) || 'ref', fromRef: true }); if (o.onError) o.onError(err.code); throw err; });
    start();
    return result;
  }

  // a payment confirmed after she came back to the site: the tab that paid may be gone (a phone closes tabs left behind), so
  // the page's cart hears it too and drops what was paid (v2/shop.js), and the same cart is not paid a second time
  // (29.11: the same cart paid twice from one phone, 8 minutes apart)
  function paidOut(orderId, kind) { try { window.dispatchEvent(new CustomEvent('c360:paid', { detail: { orderId: orderId, kind: kind || '' } })); } catch (e) { /* an old browser: the cart stays */ } }
  // She comes back to the site with a payment on myPOS's page still unconfirmed (the same tab, an in-app browser that
  // opened it in place, or a link /?plata=<order>&k=<key>): a small sheet asks the server and says „Plătit” when it is.
  function resume() {
    let p = null;
    try { p = JSON.parse(localStorage.getItem('c360-pay-pending') || 'null'); } catch (e) { p = null; }
    const q = new URLSearchParams(location.search);
    if (q.get('plata') && q.get('k')) p = { orderId: q.get('plata'), key: q.get('k'), at: Date.now() };
    if (!p || !p.orderId || !p.key || Date.now() - (p.at || 0) > 3 * 3600e3) return;
    css();
    const sheet = document.createElement('div');
    sheet.className = 'cp-root';
    sheet.innerHTML = '<div class="cp-bg" data-cp-x></div><div class="cp-sheet" role="dialog" aria-modal="true" aria-label="Plata"><div class="cp-head"><p>Plata online</p><button type="button" class="cp-x" data-cp-x aria-label="Închide">' + ICON.x + '</button></div><div class="cp"></div></div>';
    const box = sheet.querySelector('.cp');
    const say = (k, t, x) => { box.innerHTML = '<div class="cp-state"><div class="cp-ico' + (k === 'bad' ? ' bad' : '') + '">' + (k === 'wait' ? '<i class="spin"></i>' : k === 'bad' ? ICON.bad : ICON.check) + '</div><h3>' + t + '</h3><p>' + x + '</p><button type="button" class="cp-btn" data-cp-x>Gata</button></div>'; };
    let stop = false;
    const shut = () => { stop = true; sheet.classList.remove('open'); document.documentElement.style.overflow = ''; setTimeout(() => sheet.remove(), 400); };
    sheet.addEventListener('click', (e) => { if (e.target.closest('[data-cp-x]')) shut(); });
    const check = (n) => post({ action: 'check', orderId: p.orderId, key: p.key }).then((r) => {
      if (r.paid) gadsBuy(p.orderId, p.amount, r.kind || p.kind);
      if (stop) return;
      if (r.paid) { try { localStorage.removeItem('c360-pay-pending'); } catch (e) { /* private mode */ } const kd = r.kind || p.kind; paidOut(p.orderId, kd); say('ok', kd === 'upgrade' ? 'Ai trecut la pachet' : 'Plătit', (p.amount ? lei(p.amount) + ' · ' : '') + (kd === 'card' ? 'Plata e confirmată 🎉 Cardul tău de Sărbători vine acum pe WhatsApp.' : kd === 'upgrade' ? 'Programarea ta rămâne; celelalte ședințe le stabilim împreună la clinică.' : 'Programarea e confirmată. Confirmarea vine și pe WhatsApp.')); if (kd === 'shop') upsell(box, p); return; }
      if (r.status && r.status !== 'open') { try { localStorage.removeItem('c360-pay-pending'); } catch (e) { /* private mode */ } if (q.get('plata')) say('bad', 'Plata nu a trecut', 'Banii nu au fost luați. Poți încerca din nou din programare.'); else shut(); return; }
      // a sum paid in parts, one paid and more left (28.11): the next one opens from here, in this tab
      if (r.part && r.part.paid > 0 && r.part.paid < r.part.count) {
        show();
        box.innerHTML = '<div class="cp-state"><div class="cp-ico">' + ICON.check + '</div><h3>Tranșa ' + r.part.paid + ' din ' + r.part.count + ' a trecut</h3><p>Au intrat ' + lei(r.part.paidLei) + '. Mai ai ' + lei(r.part.left) + ': tranșa ' + r.part.n + ' din ' + r.part.count + ', de ' + lei(r.part.amount) + '.</p><button type="button" class="cp-btn" data-cp-goon>Plătesc tranșa ' + r.part.n + ' din ' + r.part.count + ' · ' + lei(r.part.amount) + '</button></div>';
        const b = box.querySelector('[data-cp-goon]');
        if (b) b.addEventListener('click', () => { b.disabled = true; b.textContent = 'Se pregătește plata…'; post({ action: 'link', orderId: p.orderId, key: p.key }).then((x) => { if (x && x.url) { try { localStorage.setItem('c360-pay-pending', JSON.stringify(Object.assign({}, p, { at: Date.now() }))); } catch (e) { /* private mode */ } location.assign(x.url); } else { b.disabled = false; b.textContent = 'Încearcă din nou'; } }, () => { b.disabled = false; b.textContent = 'Încearcă din nou'; }); });
        return;
      }
      if (n < 20) setTimeout(() => check(n + 1), 3000);
    }, () => {});
    // shown only once there is something to say (a payment still waiting on her side shows nothing until it is paid)
    post({ action: 'check', orderId: p.orderId, key: p.key }).then((r) => {
      // (still open: a page's cart hears it, for its last resort, v2/shop.js; p.at is her tap)
      if (!r.paid && (!r.status || r.status === 'open') && p.kind === 'shop') { try { window.dispatchEvent(new CustomEvent('c360:pay-pending', { detail: { orderId: p.orderId, key: p.key, at: p.at, title: p.title || '', amount: p.amount || 0 } })); } catch (e) { /* an old browser */ } }
      if (!r.paid && !q.get('plata') && (!r.status || r.status === 'open') && !(r.part && r.part.paid > 0 && r.part.paid < r.part.count)) { const t = setInterval(() => post({ action: 'check', orderId: p.orderId, key: p.key }).then((x) => { if (x.paid) { clearInterval(t); show(); check(0); } }, () => {}), 5000); setTimeout(() => clearInterval(t), 10 * 60e3); return; }
      show(); say('wait', 'Verificăm plata…', 'Durează câteva secunde.'); check(0);
    }, () => {});
    function show() { if (sheet.isConnected) return; document.body.appendChild(sheet); sheet.offsetWidth; sheet.classList.add('open'); document.documentElement.style.overflow = 'hidden'; }
  }


  // ---- the package after the payment (the owner, 3.12), on the way back from myPOS's page too (?plata=, any tab): a shop order
  // that qualifies (the server decides, /api/shop action 'upgrade': her paid order by its id and key, one treatment, 7 days, the
  // credit once) shows its area's recommended package under „Plătit”, the same card as the shop's done screen (v2/shop.js), and
  // pays the difference in place (kind 'upgrade', ref = the paid order, upKey = its key)
  const upDay = (iso) => { try { return new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', day: 'numeric', month: 'long' }).format(new Date(iso)); } catch (e) { return ''; } };
  function upsell(box, p, n) {
    if (!p || !p.orderId || !p.key) return;
    fetch('/api/shop', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'upgrade', orderId: p.orderId, key: p.key }) })
      .then((r) => r.json(), () => null)
      .then((d) => {
        if (!box.isConnected) return;
        if (d && d.error === 'up_not_paid' && (n || 0) < 15) { setTimeout(() => upsell(box, p, (n || 0) + 1), 4000); return; }
        if (!d || !d.ok || !d.offer) return;
        const f = d.offer, st = box.querySelector('.cp-state'), gata = st && st.querySelector('[data-cp-x]');
        if (!st || box.querySelector('.cp-up')) return;
        const inc = String(f.inc || '').split(' + ').filter(Boolean);
        const card = document.createElement('div');
        card.className = 'cp-up';
        card.innerHTML = '<p class="cp-up-k"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/></svg>Treci la pachet, plătești doar diferența</p>' +
          '<div class="cp-up-h">' + (f.pic ? '<img src="/brand_asset/pachete/' + esc(f.pic) + '.webp" alt="" loading="lazy" decoding="async">' : '') + '<span><b>' + esc(f.name) + '</b><small>' + esc(f.b || '') + (f.ses ? (f.b ? ' · ' : '') + f.ses + ' ședințe' : '') + '</small></span></div>' +
          (inc.length ? '<ul>' + inc.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : '') +
          '<div class="cp-up-pr"><span>Pachetul</span><span><b>' + lei(f.price) + '</b>' + (f.full > f.price ? '<s>' + lei(f.full) + '</s>' : '') + '</span></div>' +
          '<p class="cp-up-d">Ai plătit deja ' + lei(f.credit) + '. Plătești doar diferența: <b>' + lei(f.diff) + '</b>.</p>' +
          '<button type="button" class="cp-btn" data-cp-upgo>Plătesc diferența, ' + lei(f.diff) + '</button><div data-cp-uppay></div>' +
          (upDay(f.until) ? '<p class="cp-up-t">Oferta e valabilă până pe ' + esc(upDay(f.until)) + '.</p>' : '');
        st.insertBefore(card, gata || null);
        const go = card.querySelector('[data-cp-upgo]'), mount = card.querySelector('[data-cp-uppay]');
        go.addEventListener('click', () => {
          go.hidden = true;
          open({ kind: 'upgrade', ref: p.orderId, upKey: p.key, page: location.pathname, mount,
            preview: { amount: f.diff, full: f.diff, title: 'Trecere la pachet: ' + f.line, bonusText: 'Ai plătit deja ' + lei(f.credit) },
            onPaid: (r) => { card.innerHTML = '<p class="cp-up-k">Ai trecut la pachet</p><div class="cp-up-h"><span><b>' + esc(f.name) + '</b></span></div><p class="cp-up-d">' + (r && r.confirmed ? 'Ai plătit încă ' + lei((r && r.amount) || f.diff) + '. ' : 'Banca mai confirmă plata câteva clipe. ') + 'Programarea ta rămâne; celelalte ședințe le stabilim împreună la clinică.</p>'; } });
        });
      }, () => {});
  }

  // the payment on the page stopped by its caller (v2/shop.js: booked to pay at the clinic, 4.12): no more asking the server
  function close() { if (active) active.destroy(); }
  window.C360Pay = { ready, status, preload, open, resume, close, preview: PREVIEW };
})();
