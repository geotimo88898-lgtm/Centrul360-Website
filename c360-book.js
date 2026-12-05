/* ============================================================
   Centrul360, online booking on every page of the site.
   The client picks the clinic, the treatment, the day and a free hour (the portal's Calendar, api/booking.js)
   and is booked at once: the confirmation and the reminders come on WhatsApp from the clinic's number.
   Every "Programează" / "Rezervă" / "Consultație gratuită" button opens it (also the ones that used to open
   WhatsApp or the call-back form); the forms of the lead magnet (the home page's quiz, the treatment pages'
   "Consultație gratuită" form with the gift) and the plain WhatsApp contacts ("Întreabă", the phone numbers,
   "Preferi WhatsApp?") stay as they are.
   C360Book.open({ service, city, label }) from code, #programare in the address, /programare as a page.
   ============================================================ */
(function () {
  'use strict';
  if (window.C360Book) return;

  const WA = { 'Timișoara': '40750452002', Arad: '40750277394' };
  const ADDR = { 'Timișoara': 'Str. Bucegi 7, Timișoara', Arad: 'Str. Ioan Alexandru 16-18, Arad' };
  const MAPS = { 'Timișoara': 'https://www.google.com/maps/search/?api=1&query=Centrul360%20Strada%20Bucegi%207%20Timisoara', Arad: 'https://www.google.com/maps/search/?api=1&query=Centrul360%20Strada%20Ioan%20Alexandru%2016-18%20Arad' };
  const WD = ['Du', 'Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ'];
  const WDL = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];
  const MO = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
  const PAGE = (location.pathname.split('/').pop() || 'index').replace(/\.html$/, '');
  // Where she came from this visit (the owner, 13.11: „să știm de unde vin”): the outside page that sent her (its host
  // only), the ad's and campaign's tags of the address she landed on, the page she landed on. Kept for this visit only
  // (sessionStorage, gone when the tab closes) and sent with a booking, a payment or a lead; a new arrival from outside in the same tab
  // replaces it. Saved with the booking, never shown to her.
  const SRC = (function () {
    let ref = '';
    try { const h = new URL(document.referrer).hostname; if (!/(^|\.)centrul360\.com$/.test(h)) ref = h; } catch (e) { /* no referrer */ }
    const q = new URLSearchParams(location.search);
    const tag = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content'].forEach((k) => { const v = q.get(k); if (v) tag[k.slice(4)] = v.slice(0, 80); });
    ['fbclid', 'gclid', 'gbraid', 'wbraid', 'ttclid', 'msclkid'].forEach((k) => { if (q.get(k)) tag[k] = 1; });
    // the ad's id, from the website ads' link (c360_ad={{ad.id}}): which ad brought her
    if (/^\d{5,25}$/.test(q.get('c360_ad') || '')) tag.ad = q.get('c360_ad');
    const now = { ref, tag, land: location.pathname.slice(0, 80), at: new Date().toISOString() };
    let kept = null;
    try { kept = JSON.parse(sessionStorage.getItem('c360-src') || 'null'); } catch (e) { /* private mode */ }
    if (!kept || ref || Object.keys(tag).length) { kept = now; try { sessionStorage.setItem('c360-src', JSON.stringify(now)); } catch (e) { /* private mode */ } }
    return kept;
  })();
  // Her last arrival from outside in the past 30 days (George 5.12: „100% clar de unde vine fiecare programare”): a visit
  // that came by an ad or a link is kept, so when she comes back days later by typing the address, the booking still says
  // what brought her. Only with the cookies accepted (the bar's c360_consent); without, the visit's source alone, as before.
  const consented = () => { try { const c = JSON.parse(localStorage.getItem('c360_consent') || 'null'); return !!c && c.v === 'y'; } catch (e) { return false; } };
  const touch = () => {
    if (!consented()) return null;
    let prev = null;
    try { prev = JSON.parse(localStorage.getItem('c360-touch') || 'null'); } catch (e) { /* private mode */ }
    if (prev && !(Date.now() - Date.parse(prev.at) < 30 * 864e5)) prev = null;
    if (SRC.ref || Object.keys(SRC.tag || {}).length) { try { localStorage.setItem('c360-touch', JSON.stringify(SRC)); } catch (e) { /* private mode */ } return null; }
    return prev;
  };
  touch();
  // the same, for every other form of the site (the payment, the lead filter, the gift form): one helper, so a booking, a
  // payment and a lead all say where she came from the same way (api/_lib/booking.js sourceOf on the server)
  const srcNow = () => { const prev = touch(); return prev ? Object.assign({}, SRC, { prev }) : SRC; };
  if (!window.C360Src) window.C360Src = srcNow;
  // Pay online with 10% off (the owner, 22.11): before „Programează-mă” an offer can be paid online now, the whole
  // offer at 10% less (on top of the Black Friday price), or booked and paid at the clinic at the full price, as before.
  // The payment itself (myPOS) is not ready: startOnlinePay() below is where it plugs in. ON only on the /v2/ preview
  // pages for now; live = this one line (or window.C360_PAY_ONLINE = true set before this file runs).
  const PAY_ON = true; // live since 22.11 (the owner: „da, pune-o live”)
  let PAY_OFF = 10; // percent off when paid online (the server's BONUS_PCT, api/_lib/pay.js, comes with /api/pay?status=1)
  const payAmount = (full) => Math.floor((Number(full) || 0) * (100 - PAY_OFF) / 100); // whole lei, never less than 10% off
  // The payment inside the slip (23.11, c360-pay.js: myPOS's embedded form, Apple Pay / Google Pay, no leaving the page). Used
  // when the checkout's keys are saved and it is switched on (on the preview /v2 as soon as the keys are saved); until then the
  // payment links below, as before. Asked once per page.
  let embedP = null;
  function embedOn() {
    if (!embedP) {
      embedP = new Promise((ok) => {
        const go = () => window.C360Pay.ready().then((on) => window.C360Pay.status().then((st) => { if (st && st.bonusPct) PAY_OFF = st.bonusPct; ok(on); }), () => ok(false));
        if (window.C360Pay) { go(); return; }
        const sc = document.createElement('script'); sc.src = '/c360-pay.js'; sc.async = true;
        sc.onload = () => (window.C360Pay ? go() : ok(false)); sc.onerror = () => ok(false);
        document.head.appendChild(sc);
      });
    }
    return embedP;
  }
  window.C360_PAY_ON = PAY_ON;
  // The myPOS payment links (the owner, 22.11): one fixed-amount link per offer, its amount = the offer's price minus 10%.
  // The online option shows only when the offer has a link AND the link's amount is exactly what we would ask (Admin
  // changed a price → the link no longer fits → she books and pays at the clinic, nobody pays a wrong sum).
  const PAY_LINKS = {
    'hifu-gusa-1sedinta': { amount: 171, url: 'https://mypos.com/vmp/btn/BMV54DNVRCU83' },
    'liposonix-2zone': { amount: 576, url: 'https://mypos.com/vmp/btn/BTYITW3AIRN58' },
    'facial-restart': { amount: 171, url: 'https://mypos.com/vmp/btn/BAGHP1O65D760' },
    'cavitatie-ems': { amount: 252, url: 'https://mypos.com/vmp/btn/BUEJR62196862' }, // Timișoara
    'cavitatie-1plus1': { amount: 252, url: 'https://mypos.com/vmp/btn/BF9N98QLHWQ95' }, // Arad
    'full-body-6': { amount: 4471, url: 'https://mypos.com/vmp/btn/BV9WXX4UDFY47' }, // Epilare laser Full Body, 6 ședințe (Timișoara)
  };
  const PAGE_CITY = { timisoara: 'Timișoara', arad: 'Arad', 'epilare-laser': 'Timișoara', 'tonifiere-musculara': 'Timișoara', 'detox-drenaj': 'Timișoara' }[PAGE] || '';

  const CSS = `
  .bk-root{ position:fixed; inset:0; z-index:210; display:flex; align-items:center; justify-content:center; padding:20px; visibility:hidden; font-family:'Inter',system-ui,sans-serif; }
  .bk-root.open{ visibility:visible; }
  .bk-root.bk-inline{ position:static; inset:auto; padding:0; display:block; visibility:visible; z-index:auto; min-width:0; max-width:100%; }
  .bk, .bk-body{ min-width:0; }
  .bk-bg{ position:absolute; inset:0; background:rgba(4,4,6,.74); -webkit-backdrop-filter:blur(6px); backdrop-filter:blur(6px); opacity:0; transition:opacity .35s ease; }
  .bk-root.open .bk-bg{ opacity:1; }
  .bk{ position:relative; width:100%; max-width:468px; max-height:calc(100dvh - 40px); display:flex; flex-direction:column; color:#f5f4f2;
    background:linear-gradient(180deg,#17171c 0%,#111115 100%); border:1px solid rgba(255,255,255,.11); border-radius:28px;
    box-shadow:0 40px 100px -30px rgba(0,0,0,.95), inset 0 1px 0 rgba(255,255,255,.06); transform:translateY(18px) scale(.985); opacity:0;
    transition:transform .45s cubic-bezier(.16,1,.3,1), opacity .3s ease; overflow:hidden; -webkit-font-smoothing:antialiased; }
  .bk-root.open .bk{ transform:none; opacity:1; }
  .bk-inline .bk{ transform:none; opacity:1; max-height:none; box-shadow:0 30px 80px -40px rgba(0,0,0,.9); }
  @media (max-width:640px){
    .bk-root{ align-items:flex-end; padding:0; }
    .bk{ max-width:none; border-radius:26px 26px 0 0; max-height:94dvh; transform:translateY(40px); border-bottom:0; }
    .bk-inline .bk{ border-radius:26px; border-bottom:1px solid rgba(255,255,255,.11); }
    .bk-grab{ display:block !important; }
  }
  .bk-inline .bk-grab{ display:none !important; }
  .bk-grab{ display:none; width:38px; height:4px; border-radius:4px; background:rgba(255,255,255,.18); margin:9px auto 0; flex:none; }
  .bk-head{ display:flex; align-items:center; gap:10px; padding:14px 14px 0 16px; flex:none; }
  .bk-ico{ width:40px; height:40px; flex:none; display:grid; place-items:center; border-radius:50%; border:1px solid rgba(255,255,255,.1); background:rgba(255,255,255,.05); color:#f5f4f2; cursor:pointer; transition:background-color .2s, opacity .2s; padding:0; }
  .bk-ico:hover{ background:rgba(255,255,255,.12); }
  .bk-ico[hidden]{ display:grid !important; visibility:hidden; }
  .bk-prog{ flex:1; display:flex; gap:5px; }
  .bk-prog i{ flex:1; height:3px; border-radius:3px; background:rgba(255,255,255,.09); overflow:hidden; position:relative; }
  .bk-prog i::after{ content:''; position:absolute; inset:0; transform:scaleX(0); transform-origin:left; background:linear-gradient(90deg,#e9cfa3,#f6e6c8); transition:transform .5s cubic-bezier(.16,1,.3,1); }
  .bk-prog i.on::after{ transform:none; }
  .bk-body{ overflow:auto; padding:18px 22px 22px; overscroll-behavior:contain; scrollbar-width:thin; }
  .bk-inline .bk-body{ overflow:visible; }
  .bk-eyebrow{ display:flex; align-items:center; gap:8px; font-size:10.5px; font-weight:600; letter-spacing:.22em; text-transform:uppercase; color:rgba(245,244,242,.55); margin:0 0 10px; }
  .bk-eyebrow::before{ content:''; width:6px; height:6px; border-radius:50%; background:#e9cfa3; box-shadow:0 0 12px rgba(233,207,163,.7); }
  .bk-h{ margin:0 0 18px; font-size:27px; line-height:1.08; font-weight:800; letter-spacing:-.035em; }
  .bk-h em{ font-family:'Fraunces',Georgia,serif; font-style:italic; font-weight:400; letter-spacing:-.01em; }
  .bk-seg{ display:grid; grid-template-columns:1fr 1fr; gap:4px; padding:4px; border-radius:999px; background:rgba(255,255,255,.05); border:1px solid rgba(255,255,255,.08); margin-bottom:16px; }
  .bk-seg button{ height:40px; border:0; border-radius:999px; background:transparent; color:rgba(245,244,242,.6); font:inherit; font-size:14px; font-weight:600; cursor:pointer; transition:background-color .25s, color .25s; }
  .bk-seg button.on{ background:#f5f4f2; color:#0b0b0d; }
  .bk-list{ display:grid; gap:8px; }
  .bk-svc{ display:flex; align-items:center; gap:14px; width:100%; text-align:left; padding:15px 16px; border-radius:18px; border:1px solid rgba(255,255,255,.1); background:rgba(255,255,255,.035); color:#f5f4f2; font:inherit; cursor:pointer; transition:border-color .2s, background-color .2s, transform .2s; }
  .bk-svc:hover{ border-color:rgba(255,255,255,.26); background:rgba(255,255,255,.06); }
  .bk-svc:active{ transform:scale(.99); }
  .bk-svc.on{ border-color:#e9cfa3; background:rgba(233,207,163,.07); }
  .bk-svc b{ display:block; font-size:15px; font-weight:700; letter-spacing:-.01em; }
  .bk-svc small{ display:block; margin-top:3px; font-size:12.5px; color:rgba(245,244,242,.5); }
  .bk-svc .bk-pr{ margin-left:auto; text-align:right; flex:none; }
  .bk-pr strong{ display:block; font-size:15px; font-weight:800; letter-spacing:-.02em; }
  .bk-pr s{ display:block; font-size:12px; color:rgba(245,244,242,.38); }
  .bk-pr .free{ color:#e9cfa3; font-weight:700; font-size:13px; }
  .bk-svc.gift{ border-color:rgba(233,207,163,.35); }
  .bk-city{ padding:16px; }
  .bk-opt{ padding:18px; align-items:flex-start; }
  .bk-opt .bk-pr{ align-self:center; }
  .bk-tag{ display:inline-block; font-style:normal; font-size:10.5px; font-weight:600; letter-spacing:.14em; text-transform:uppercase; color:#e9cfa3; margin-bottom:6px; }
  .bk-opt b{ font-size:16px; }
  .bk-opt small{ line-height:1.45; max-width:30ch; }
  .bk-pin{ width:44px; height:44px; flex:none; border-radius:50%; display:grid; place-items:center; color:#e9cfa3; background:rgba(233,207,163,.08); border:1px solid rgba(233,207,163,.25); }
  .bk-city b{ font-size:16.5px; }
  .bk-go{ margin-left:auto; flex:none; color:rgba(245,244,242,.4); display:grid; place-items:center; transition:transform .25s cubic-bezier(.16,1,.3,1), color .2s; }
  .bk-city:hover .bk-go{ transform:translateX(3px); color:#f5f4f2; }
  .bk-chip{ display:flex; align-items:center; gap:12px; padding:12px 12px 12px 16px; border-radius:16px; background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.08); margin-bottom:14px; }
  .bk-chip div{ min-width:0; }
  .bk-chip b{ display:block; font-size:14.5px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .bk-chip small{ display:block; font-size:12.5px; color:rgba(245,244,242,.5); margin-top:2px; }
  .bk-link{ margin-left:auto; flex:none; border:0; background:rgba(255,255,255,.07); color:#f5f4f2; font:inherit; font-size:12.5px; font-weight:600; padding:8px 12px; border-radius:999px; cursor:pointer; }
  .bk-link:hover{ background:rgba(255,255,255,.13); }
  .bk-cal{ margin:2px 0 4px; }
  .bk-cal-h{ display:flex; align-items:baseline; justify-content:space-between; margin:0 2px 10px; }
  .bk-cal-h b{ font-size:14px; font-weight:700; letter-spacing:-.01em; }
  .bk-cal-h span{ font-size:12px; color:rgba(245,244,242,.42); }
  .bk-cal-wd, .bk-cal-g{ display:grid; grid-template-columns:repeat(7,minmax(0,1fr)); gap:4px; }
  .bk-cal-wd span{ text-align:center; font-size:10.5px; font-weight:600; letter-spacing:.08em; text-transform:uppercase; color:rgba(245,244,242,.36); padding-bottom:6px; }
  .bk-cd{ position:relative; height:44px; display:grid; place-items:center; border:0; border-radius:13px; background:transparent; color:rgba(245,244,242,.2); font:inherit; font-size:15px; font-weight:600; font-variant-numeric:tabular-nums; padding:0; cursor:default; transition:background-color .2s, color .2s, transform .15s; }
  .bk-cd.has{ color:#f5f4f2; background:rgba(255,255,255,.05); cursor:pointer; }
  .bk-cd.has::after{ content:''; position:absolute; bottom:6px; left:50%; width:4px; height:4px; margin-left:-2px; border-radius:50%; background:#e9cfa3; }
  .bk-cd.has:hover{ background:rgba(255,255,255,.11); }
  .bk-cd.has:active{ transform:scale(.95); }
  .bk-cd.on, .bk-cd.on:hover{ background:#f5f4f2; color:#0b0b0d; }
  @media (hover:none){ .bk-cd.has:hover:not(.on){ background:rgba(255,255,255,.05); } }
  .bk-cd.on::after{ background:#0b0b0d; }
  .bk-cd.today:not(.on){ box-shadow:inset 0 0 0 1px rgba(233,207,163,.45); }
  .bk-daylbl{ margin:18px 0 0 !important; font-size:13px !important; color:rgba(245,244,242,.85) !important; font-weight:700 !important; }
  .bk-daylbl + .bk-part{ margin-top:8px; }
  .bk-part{ margin:14px 0 8px; font-size:12px; font-weight:600; color:rgba(245,244,242,.45); letter-spacing:.02em; }
  .bk-times{ display:grid; grid-template-columns:repeat(4,1fr); gap:8px; }
  @media (max-width:380px){ .bk-times{ grid-template-columns:repeat(3,1fr); } }
  .bk-time{ height:46px; border-radius:14px; border:1px solid rgba(255,255,255,.1); background:rgba(255,255,255,.035); color:#f5f4f2; font:inherit; font-size:15px; font-weight:600; letter-spacing:-.01em; cursor:pointer; font-variant-numeric:tabular-nums; transition:border-color .2s, background-color .2s, transform .15s; }
  .bk-time:hover{ border-color:rgba(255,255,255,.3); background:rgba(255,255,255,.07); }
  .bk-time:active{ transform:scale(.97); }
  .bk-time.on{ background:#f5f4f2; color:#0b0b0d; border-color:#f5f4f2; }
  .bk-empty{ padding:22px 16px; border-radius:16px; border:1px dashed rgba(255,255,255,.12); text-align:center; color:rgba(245,244,242,.55); font-size:14px; line-height:1.5; }
  .bk-skel{ height:46px; border-radius:14px; background:linear-gradient(90deg,rgba(255,255,255,.04),rgba(255,255,255,.09),rgba(255,255,255,.04)); background-size:200% 100%; animation:bkSh 1.2s ease-in-out infinite; }
  .bk-skel.cd{ height:44px; border-radius:13px; }
  @keyframes bkSh{ 0%{ background-position:100% 0; } 100%{ background-position:-100% 0; } }
  .bk-sum{ position:relative; padding:16px 18px; border-radius:20px; background:radial-gradient(120% 140% at 100% 0%,rgba(233,207,163,.13),transparent 55%),rgba(255,255,255,.04); border:1px solid rgba(233,207,163,.22); margin-bottom:18px; }
  .bk-sum .when{ font-size:20px; font-weight:800; letter-spacing:-.03em; }
  .bk-sum .when span{ color:#e9cfa3; }
  .bk-sum .what{ margin-top:4px; font-size:13.5px; color:rgba(245,244,242,.6); }
  .bk-f{ margin-bottom:12px; }
  .bk-f label{ display:block; font-size:13px; font-weight:500; color:rgba(245,244,242,.6); margin-bottom:6px; }
  .bk-f input{ width:100%; height:52px; padding:0 16px; border-radius:16px; border:1px solid rgba(255,255,255,.13); background:rgba(0,0,0,.28); color:#f5f4f2; font:inherit; font-size:16px; transition:border-color .2s, box-shadow .2s; box-sizing:border-box; }
  .bk-f input::placeholder{ color:rgba(245,244,242,.28); }
  .bk-f input:focus{ outline:none; border-color:rgba(245,244,242,.85); box-shadow:0 0 0 4px rgba(255,255,255,.06); }
  .bk-f.err input{ border-color:#e79a94; }
  .bk-f .msg{ display:none; color:#e79a94; font-size:13px; margin-top:6px; }
  .bk-f.err .msg{ display:block; }
  .bk-ok{ display:flex; gap:10px; align-items:flex-start; font-size:13px; line-height:1.5; color:rgba(245,244,242,.55); cursor:pointer; margin:6px 0 4px; }
  .bk-ok input{ width:18px; height:18px; margin:1px 0 0; flex:none; accent-color:#e9cfa3; }
  .bk-ok.err{ color:#e79a94; }
  .bk-cta{ position:relative; width:100%; min-height:56px; margin-top:16px; border:0; border-radius:999px; background:#f5f4f2; color:#0b0b0d; font:inherit; font-size:15.5px; font-weight:700; letter-spacing:-.01em; cursor:pointer;
    display:flex; align-items:center; justify-content:center; gap:10px; box-shadow:0 14px 40px -14px rgba(245,244,242,.45); transition:transform .25s cubic-bezier(.16,1,.3,1), opacity .2s; }
  .bk-cta:hover{ transform:translateY(-1px); }
  .bk-cta:active{ transform:scale(.985); }
  .bk-cta:disabled{ opacity:.65; cursor:default; transform:none; }
  .bk-cta .spin{ width:16px; height:16px; border-radius:50%; border:2px solid rgba(11,11,13,.25); border-top-color:#0b0b0d; animation:bkSp .8s linear infinite; }
  @keyframes bkSp{ to{ transform:rotate(360deg); } }
  .bk-note{ margin:12px 0 0; text-align:center; font-size:12.5px; line-height:1.5; color:rgba(245,244,242,.45); }
  .bk-note a{ color:rgba(245,244,242,.8); text-decoration:underline; text-underline-offset:3px; }
  .bk-alert{ padding:12px 14px; border-radius:14px; background:rgba(231,154,148,.1); border:1px solid rgba(231,154,148,.3); color:#f1c3be; font-size:13.5px; line-height:1.5; margin-bottom:14px; }
  .bk-alert a{ color:#fff; text-decoration:underline; text-underline-offset:3px; }
  .bk-done{ text-align:center; padding:8px 0 4px; }
  .bk-check{ width:76px; height:76px; margin:6px auto 18px; border-radius:50%; display:grid; place-items:center; background:radial-gradient(circle,rgba(233,207,163,.22),rgba(233,207,163,.04) 70%); border:1px solid rgba(233,207,163,.45); box-shadow:0 0 60px -10px rgba(233,207,163,.45); }
  .bk-check svg{ width:34px; height:34px; }
  .bk-check path{ stroke-dasharray:30; stroke-dashoffset:30; animation:bkDraw .6s .15s cubic-bezier(.65,0,.35,1) forwards; }
  @keyframes bkDraw{ to{ stroke-dashoffset:0; } }
  .bk-done .bk-h{ margin-bottom:8px; }
  .bk-done p{ margin:0 auto 18px; max-width:330px; font-size:14px; line-height:1.55; color:rgba(245,244,242,.6); }
  .bk-card{ text-align:left; border-radius:20px; border:1px solid rgba(255,255,255,.1); background:rgba(255,255,255,.035); padding:6px 16px; margin-bottom:16px; }
  .bk-row{ display:flex; gap:12px; align-items:flex-start; padding:12px 0; }
  .bk-row + .bk-row{ border-top:1px solid rgba(255,255,255,.07); }
  .bk-row svg{ flex:none; margin-top:2px; opacity:.6; }
  .bk-row b{ display:block; font-size:14.5px; font-weight:700; }
  .bk-row small{ display:block; font-size:12.5px; color:rgba(245,244,242,.5); margin-top:2px; }
  .bk-two{ display:grid; grid-template-columns:1fr 1fr; gap:8px; }
  .bk-ghost{ min-height:50px; border-radius:999px; border:1px solid rgba(255,255,255,.14); background:rgba(255,255,255,.06); color:#f5f4f2; font:inherit; font-size:14px; font-weight:600; cursor:pointer; display:flex; align-items:center; justify-content:center; gap:8px; text-decoration:none; transition:background-color .2s; }
  .bk-ghost:hover{ background:rgba(255,255,255,.12); }
  .bk-pay{ display:grid; gap:12px; }
  .bk-when{ margin:-4px 0 20px; font-size:16px; font-weight:700; letter-spacing:-.01em; line-height:1.4; }
  .bk-when small{ display:block; margin-top:2px; font-size:13.5px; font-weight:500; color:rgba(245,244,242,.55); }
  .bk-pb{ display:flex; align-items:center; gap:12px; width:100%; min-height:68px; padding:12px 14px 12px 24px; border:0; border-radius:999px; font:inherit; text-align:left; cursor:pointer;
    -webkit-tap-highlight-color:transparent; transition:transform .25s cubic-bezier(.16,1,.3,1), box-shadow .25s, filter .2s; }
  .bk-pb:hover{ filter:brightness(1.06); }
  .bk-pb:active{ transform:scale(.98); }
  .bk-pb:focus-visible{ outline:3px solid rgba(95,212,198,.65); outline-offset:3px; }
  .bk-pb-t{ flex:1; min-width:0; }
  .bk-pb b{ display:block; font-size:16.5px; font-weight:800; letter-spacing:-.015em; line-height:1.25; }
  .bk-pb small{ display:block; margin-top:3px; font-size:13px; font-weight:500; line-height:1.3; opacity:.82; }
  .bk-pb small s{ opacity:.85; }
  .bk-pb-go{ flex:none; width:40px; height:40px; border-radius:50%; display:grid; place-items:center; }
  .bk-off{ flex:none; font-style:normal; font-size:13px; font-weight:800; letter-spacing:-.01em; padding:6px 10px; border-radius:999px; }
  /* online: the rose gold of the Black Friday offers' „Rezervă oferta” (v2/kit.css .btn.book.gold, the owner, 22.11) */
  .bk-pb.online{ position:relative; isolation:isolate; overflow:hidden; color:#3b1c14; text-shadow:0 1px 0 rgba(255,255,255,.45);
    background:linear-gradient(125deg,rgba(214,150,135,.92) 0%,rgba(240,196,182,.9) 30%,rgba(250,224,215,.92) 45%,rgba(226,170,155,.9) 62%,rgba(205,140,125,.92) 82%,rgba(238,190,176,.92) 100%);
    background-size:240% 240%; animation:bkRose 10s cubic-bezier(.65,0,.35,1) infinite alternate;
    box-shadow:0 0 0 1px rgba(255,255,255,.7) inset, 0 1px 0 rgba(255,255,255,.95) inset, 0 -6px 14px -6px rgba(150,80,65,.35) inset,
      0 0 0 1px rgba(176,108,92,.28), 0 14px 30px -12px rgba(176,108,92,.55), 0 2px 6px -2px rgba(176,108,92,.3); }
  .bk-pb.online::after{ content:''; position:absolute; z-index:-1; left:3%; right:3%; top:1px; height:56%; border-radius:999px 999px 60% 60% / 999px 999px 40% 40%; pointer-events:none; filter:blur(.6px);
    background:linear-gradient(180deg,rgba(255,255,255,.62) 0%,rgba(255,255,255,.18) 60%,rgba(255,255,255,0) 100%); }
  @keyframes bkRose{ 0%{ background-position:0% 30%; } 100%{ background-position:100% 70%; } }
  .bk-pb.online .bk-pb-go{ background:rgba(59,28,20,.12); }
  .bk-pb.online .bk-off{ background:#0b0b0d; color:#f6d6cb; text-shadow:none; }
  @media (prefers-reduced-motion:reduce){ .bk-pb.online{ animation:none; } }
  .bk-pb.clinic{ color:#0b0b0d; background:#f5f4f2; box-shadow:0 14px 30px -14px rgba(0,0,0,.6); }
  .bk-pb.clinic .bk-pb-go{ background:rgba(11,11,13,.08); }
  .bk-pb.on{ outline:2.5px solid rgba(95,212,198,.8); outline-offset:3px; }
  .bk-paynow{ text-decoration:none; margin:0 0 12px; }
  .bk-paid{ display:flex; align-items:center; gap:12px; padding:12px 12px 12px 16px; border-radius:16px; background:rgba(255,255,255,.04); border:1px solid rgba(255,255,255,.08); margin:-6px 0 16px; }
  .bk-paid div{ min-width:0; }
  .bk-paid b{ display:block; font-size:14.5px; font-weight:700; }
  .bk-paid small{ display:block; font-size:12.5px; color:rgba(245,244,242,.5); margin-top:2px; }
  .bk-paid .bk-link{ display:flex; align-items:center; gap:4px; min-height:40px; padding:0 12px 0 16px; font-size:14px; font-weight:700; color:#e9cfa3; box-shadow:0 0 0 1.5px rgba(233,207,163,.6) inset; }
  .bk-paid .bk-link:active{ transform:scale(.97); }
  .bk-step{ animation:bkIn .45s cubic-bezier(.16,1,.3,1); }
  @keyframes bkIn{ from{ opacity:0; transform:translateX(14px); } to{ opacity:1; transform:none; } }
  .bk-step.back{ animation-name:bkBack; }
  @keyframes bkBack{ from{ opacity:0; transform:translateX(-14px); } to{ opacity:1; transform:none; } }
  .bk [hidden]{ display:none !important; }
  @media (prefers-reduced-motion:reduce){ .bk, .bk-step, .bk-check path, .bk-prog i::after{ animation:none !important; transition:none !important; } .bk-check path{ stroke-dashoffset:0; } }`;

  const ICON = {
    back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
    x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>',
    cal: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>',
    pin: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>',
    spark: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/></svg>',
    wa: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H8l-4 4V5z"/></svg>',
    next: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="#e9cfa3" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'
  };

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const dt = (d) => new Date(d + 'T12:00:00Z');
  const niceDay = (d) => { const x = dt(d); return WDL[x.getUTCDay()] + ', ' + x.getUTCDate() + ' ' + MO[x.getUTCMonth()]; };
  const lei = (n) => Math.round(n).toLocaleString('ro-RO') + ' lei';
  const mins = (m) => (m >= 60 ? (m % 60 ? Math.floor(m / 60) + ' h ' + (m % 60) + ' min' : (m / 60) + (m === 60 ? ' oră' : ' ore')) : m + ' min');
  const store = { get(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } } };

  let root, sheet, body, S, inline = false, pushed = false, lastFocus = null, seq = 0;
  // a city's treatments with the consultation's free hours, asked once and kept a minute: asked for both cities the
  // moment the window opens, so the hours are there when she taps her city
  const early = {};
  function cityData(city) {
    const e = early[city];
    if (e && Date.now() - e.at < 60e3) return e.p;
    const p = fetch('/api/booking?' + new URLSearchParams({ city, service: 'consult' }).toString(), { headers: { Accept: 'application/json' } })
      .then((r) => r.json().then((d) => { if (!r.ok) throw new Error(d.error || 'failed'); return d; }));
    p.catch(() => { delete early[city]; });
    early[city] = { at: Date.now(), p };
    return p;
  }

  function build(mount) {
    if (!document.getElementById('bk-css')) { const st = document.createElement('style'); st.id = 'bk-css'; st.textContent = CSS; document.head.appendChild(st); }
    const el = document.createElement('div');
    el.className = 'bk-root' + (mount ? ' bk-inline open' : '');
    if (!mount) { el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', 'Programare online'); }
    el.innerHTML = (mount ? '' : '<div class="bk-bg" data-bk-close></div>') +
      '<div class="bk"><span class="bk-grab"></span><div class="bk-head">' +
      '<button type="button" class="bk-ico" data-bk-back aria-label="Înapoi">' + ICON.back + '</button>' +
      '<div class="bk-prog" aria-hidden="true"><i></i><i></i><i></i><i></i></div>' +
      (mount ? '<span class="bk-ico" style="visibility:hidden"></span>' : '<button type="button" class="bk-ico" data-bk-close aria-label="Închide">' + ICON.x + '</button>') +
      '</div><div class="bk-body" aria-live="polite"></div></div>';
    if (mount) { mount.innerHTML = ''; mount.appendChild(el); } else document.body.appendChild(el);
    el.addEventListener('click', onClick);
    el.addEventListener('submit', onSubmit);
    if (!mount) {
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') close();
        if (e.key === 'Tab') { // keep the keyboard inside the sheet
          const f = [...el.querySelectorAll('button:not(:disabled), a[href], input:not([type=hidden]):not([tabindex="-1"])')].filter((x) => x.offsetParent);
          if (!f.length) return;
          if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); } else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
        }
      });
    }
    return el;
  }

  // ---------------------------------------------------------------- state & data
  function fresh(o) {
    const me = store.get('c360-book-me') || {};
    return { step: 'svc', city: o.city || PAGE_CITY || store.get('c360-book-city') || '', svc: o.service || '', label: o.label || '', services: null, days: null, date: '', time: '', err: '', name: me.name || '', phone: me.phone || '', busy: false, done: null, dir: '', pay: '', payUrl: '', embed: false, hold: null, paid: null };
  }
  async function load(fresh) {
    const my = ++seq;
    S.days = null;
    paint();
    try {
      const q = new URLSearchParams({ city: S.city || 'Timișoara', service: S.svc || 'consult' });
      if (fresh) q.set('t', Date.now()); // past the edge's few seconds: the hours as they are now
      if (S.svc === 'custom' && S.label) q.set('label', S.label);
      if (S.svc === 'custom' && S.pick && S.pick.treatment) q.set('treatment', S.pick.treatment); // a row of the price list: its price is the server's
      const r = await fetch('/api/booking?' + q.toString(), { headers: { Accept: 'application/json' } });
      const d = await r.json();
      if (my !== seq) return;
      if (!r.ok) throw new Error(d.error || 'failed');
      S.services = d.services || S.services; S.off = d.on === false; S.err = '';
      if (S.off) { paint(); return; }
      S.service = d.service; S.svc = d.service.id;
      // a treatment booked by its name keeps the fixed price its button carries (the Full Body package; the API knows none)
      if (S.svc === 'custom' && !S.service.price && S.proc && S.proc.price) S.service = Object.assign({}, S.service, { price: S.proc.price, old: S.proc.old });
      S.days = d.days || [];
      const has = (x) => x && x.slots.length;
      if (!has(S.days.find((x) => x.date === S.date))) { const f = S.days.find(has); S.date = f ? f.date : ''; S.time = ''; }
      if (S.time && !(S.days.find((x) => x.date === S.date) || { slots: [] }).slots.includes(S.time)) S.time = '';
    } catch (e) {
      if (my !== seq) return;
      S.err = 'net'; S.days = [];
    }
    paint();
  }
  // What can be booked in the city: the procedure the client came from (the button she pressed) and the free
  // consultation, nothing else (the owner, 4.11). mode 'enter': after the city is known; 'switch': the city changed
  // on the hours' step
  async function loadServices(mode) {
    const my = ++seq;
    S.services = null;
    paint();
    try {
      const d = await cityData(S.city || 'Timișoara');
      if (my !== seq) return;
      S.services = d.services || []; S.off = d.on === false; S.err = '';
      S.pre = d.on === false ? null : { city: d.city, service: d.service, days: d.days };
    } catch (e) { if (my === seq) { S.err = 'net'; S.services = []; } }
    if (my !== seq) return;
    S.proc = null; S.note = '';
    const w = S.pick;
    if (w && w.svc && w.svc !== 'consult' && !S.off && S.err !== 'net') {
      const id = pick(w);
      if (id && id !== 'consult') { S.label = w.label || S.label; S.proc = byId(id); }
      else S.note = (w.label || 'Procedura aleasă') + (S.city === 'Arad' ? ' se face doar la Timișoara.' : ' nu se face la ' + S.city + '.') + ' Poți veni la consultația gratuită sau schimbi orașul.';
    }
    if (S.off || S.err === 'net') { paint(); return; }
    if (mode === 'switch') {
      if (S.svc !== 'consult' && !S.proc) { go('svc', 'back'); return; }
      choose(S.svc === 'consult' ? 'consult' : S.proc.id, true);
      return;
    }
    // „Rezervă oferta” books the procedure itself, with its own length (the owner, 21.11): straight to its hours. Only when
    // the procedure isn't done in this clinic is there a choice (the free consultation, or the other clinic).
    if (S.proc) { choose(S.proc.id, S.step === 'when'); return; }
    if (S.note) { if (S.step !== 'svc') go('svc'); else paint(); return; }
    choose('consult', S.step === 'when');
  }
  const consultSvc = () => (S.services || []).find((x) => x.id === 'consult') || { id: 'consult', title: 'Consultație gratuită', minutes: 30, price: 0 };
  function choose(id, stay) {
    S.svc = id; S.service = id === 'consult' ? consultSvc() : S.proc; S.time = ''; S.pay = '';
    // the consultation's hours came with the city's list: no second wait
    if (id === 'consult' && S.pre && S.pre.city === S.city && S.pre.days) { S.days = S.pre.days; S.service = S.pre.service || S.service; pickDay(); }
    else S.days = null;
    if (stay && S.step === 'when') paint(); else go('when');
    if (!S.days) load();
  }
  // the day shown: the one picked if it still has hours, else the first that has
  function pickDay() {
    const has = (x) => x && x.slots.length;
    if (!has(S.days.find((x) => x.date === S.date))) { const f = S.days.find(has); S.date = f ? f.date : ''; S.time = ''; }
  }
  // which service of the city a button meant: the same offer, an offer whose name it carries, else the treatment by its name
  function pick(w) {
    const list = S.services || [];
    if (!w.svc || w.svc === 'consult') return w.svc ? 'consult' : '';
    if (w.svc !== 'custom' && list.some((s) => s.id === w.svc)) return w.svc;
    const t = fold(w.label);
    const words = (s) => fold(s.title).split(/[^a-z0-9+]+/).filter((x) => x.length > 1);
    const hit = t && list.find((s) => s.id !== 'consult' && words(s).length && words(s).every((x) => t.includes(x)));
    if (hit) return hit.id;
    // EMS and laser hair removal are done only in Timișoara
    if (w.svc === 'custom' && w.label && !(S.city === 'Arad' && /\bems\b|epil|laser/.test(t))) return 'custom';
    return '';
  }
  const fullBody = (t) => /full\s*body/.test(fold(t)) && /epil|laser/.test(fold(t)); // a full body laser: 90 minutes (api/_lib/booking.js custom)
  const byId = (id) => (id === 'custom' ? { id: 'custom', title: S.label, minutes: fullBody(S.label) ? 90 : 60, price: (S.pick && S.pick.price) || 0, old: (S.pick && S.pick.old) || 0, treatment: (S.pick && S.pick.treatment) || '' } : (S.services || []).find((s) => s.id === id) || null);

  // ---------------------------------------------------------------- painting
  // the pay step: only for an offer with its price (not the free consultation, not a treatment priced at the clinic; a
  // treatment booked by its name only when its button carries its price, like the Full Body package)
  const linkOf = (s) => {
    if (!s || !(s.price > 0)) return null;
    const l = s.id === 'custom' ? (fullBody(s.title) && /pachet|6\s*[sș]edin/i.test(s.title) ? PAY_LINKS['full-body-6'] : null) : PAY_LINKS[s.id];
    return l && l.amount === payAmount(s.price) ? l : null;
  };
  // with the slip's own checkout every price can be paid online (an offer, a treatment of the price list); with the links only
  // the offers that have one
  const payable = () => PAY_ON && !!S.service && S.service.id !== 'consult' && (S.embed ? S.service.price > 0 && (S.service.id !== 'custom' || !!S.service.treatment || !!(S.pick && S.pick.treatment)) : !!linkOf(S.service));
  function prog(n) {
    const bar = root.querySelector('.bk-prog'), want = payable() ? 5 : 4;
    while (bar.children.length < want) bar.appendChild(document.createElement('i'));
    while (bar.children.length > want) bar.lastElementChild.remove();
    bar.querySelectorAll('i').forEach((i, k) => i.classList.toggle('on', k < n));
  }
  function paint() {
    if (!root) return;
    body = root.querySelector('.bk-body');
    const back = root.querySelector('[data-bk-back]');
    back.hidden = S.step === 'city' || S.step === 'done' || (S.step === 'when' && S.lock && !!S.proc);
    if (S.step === 'checkout' && body.querySelector('[data-bk-checkout]')) return; // the payment form stays as it is
    const html = S.step === 'city' ? cityHtml() : S.step === 'svc' ? svcHtml() : S.step === 'when' ? whenHtml() : S.step === 'pay' ? payHtml() : S.step === 'you' ? youHtml() : S.step === 'checkout' ? checkoutHtml() : doneHtml();
    const last = payable() ? 5 : 4;
    prog({ city: 1, svc: 2, when: 3, pay: 4, you: last, checkout: last, done: last }[S.step] || 1);
    const anim = S.dir;
    body.innerHTML = '<div class="bk-step' + (anim === 'back' ? ' back' : '') + '">' + html + '</div>';
    if (!anim) body.firstChild.style.animation = 'none';
    S.dir = '';
    if (S.step === 'checkout') mountCheckout();
  }
  const segHtml = () => '<div class="bk-seg" role="tablist" aria-label="Clinica">' + ['Timișoara', 'Arad'].map((c) => '<button type="button" role="tab" aria-selected="' + (S.city === c) + '" class="' + (S.city === c ? 'on' : '') + '" data-city="' + c + '">' + c + '</button>').join('') + '</div>';
  function priceHtml(s) {
    if (s.id === 'consult') return '<span class="bk-pr"><span class="free">Gratuit</span></span>';
    if (!s.price) return '';
    return '<span class="bk-pr"><strong>' + lei(s.price) + '</strong>' + (s.old > s.price ? '<s>' + lei(s.old) + '</s>' : '') + '</span>';
  }
  // first: the clinic (when the page or the button didn't say it)
  function cityHtml() {
    return '<p class="bk-eyebrow">Programare online</p><h2 class="bk-h">În ce <em>oraș</em> vii?</h2><div class="bk-list">' +
      ['Timișoara', 'Arad'].map((c) => '<button type="button" class="bk-svc bk-city' + (S.city === c ? ' on' : '') + '" data-city="' + c + '"><span class="bk-pin">' + ICON.pin + '</span>' +
        '<span><b>' + c + '</b><small>' + esc(ADDR[c].split(',')[0]) + '</small></span><span class="bk-go">' + ICON.next + '</span></button>').join('') + '</div>';
  }
  function svcHtml() {
    if (!S.city) return cityHtml();
    let h = '<p class="bk-eyebrow">' + esc(S.city) + '</p><h2 class="bk-h">Ce <em>programezi?</em></h2>' +
      '<div class="bk-chip"><div><b>Centrul360 ' + esc(S.city) + '</b><small>' + esc(ADDR[S.city]) + '</small></div><button type="button" class="bk-link" data-go="city">Schimbă orașul</button></div>';
    if (S.off) return h + offHtml();
    if (S.err === 'net') return h + '<div class="bk-empty">Nu am putut încărca programările.<br><button type="button" class="bk-link" data-retry style="margin-top:12px">Încearcă din nou</button></div>' + waNote();
    if (!S.services) return h + '<div class="bk-list">' + '<div class="bk-skel" style="height:78px;border-radius:18px"></div>'.repeat(2) + '</div>';
    if (S.note) h += '<div class="bk-alert">' + esc(S.note) + '</div>';
    const c = consultSvc(), p = S.proc;
    return h + '<div class="bk-list">' +
      (p ? '<button type="button" class="bk-svc bk-opt' + (S.svc === p.id ? ' on' : '') + '" data-svc="' + esc(p.id) + '"><span><i class="bk-tag">Procedura aleasă</i><b>' + esc(p.title) + '</b><small>' + mins(p.minutes) + (p.price ? '' : ' · prețul ți-l spunem la clinică') + '</small></span>' + priceHtml(p) + '</button>' : '') +
      '<button type="button" class="bk-svc bk-opt gift' + (S.svc === 'consult' ? ' on' : '') + '" data-svc="consult"><span><i class="bk-tag">Nu ești sigură?</i><b>' + esc(c.title) + '</b><small>Evaluăm zona și îți spunem sincer ce ți se potrivește. ' + mins(c.minutes) + ', fără obligații.</small></span>' + priceHtml(c) + '</button>' +
      '</div>';
  }
  function chipHtml() {
    const s = S.service || {};
    return '<div class="bk-chip"><div><b>' + esc(s.title || '') + '</b><small>Centrul360 ' + esc(S.city) + ' · ' + mins(s.minutes || 60) + (s.id === 'consult' ? ' · gratuit' : s.price ? ' · ' + lei(s.price) : '') + '</small></div>' +
      (S.note ? '<button type="button" class="bk-link" data-go="svc">Schimbă</button>' : S.proc && !S.lock ? '<button type="button" class="bk-link" data-go="city">Schimbă orașul</button>' : '') + '</div>';
  }
  const addD = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const WDH = ['Lu', 'Ma', 'Mi', 'Jo', 'Vi', 'Sâ', 'Du'];
  // the bookable days as a small month: weeks from Monday, the days with free hours marked
  function calHtml() {
    const by = new Map(S.days.map((d) => [d.date, d]));
    const first = S.days[0].date, last = S.days[S.days.length - 1].date;
    const mon = (d) => addD(d, -((dt(d).getUTCDay() + 6) % 7));
    const cells = [];
    for (let d = mon(first); d <= addD(mon(last), 6); d = addD(d, 1)) cells.push(d);
    const free = S.days.filter((d) => d.slots.length);
    const m1 = dt(free[0].date).getUTCMonth(), m2 = dt(free[free.length - 1].date).getUTCMonth();
    const title = MO[m1].replace(/^./, (c) => c.toUpperCase()) + (m2 !== m1 ? ' - ' + MO[m2] : '') + ' ' + dt(free[free.length - 1].date).getUTCFullYear();
    return '<div class="bk-cal"><div class="bk-cal-h"><b>' + title + '</b><span>' + free.length + ' zile cu locuri</span></div>' +
      '<div class="bk-cal-wd">' + WDH.map((w) => '<span>' + w + '</span>').join('') + '</div>' +
      '<div class="bk-cal-g" role="listbox" aria-label="Ziua">' + cells.map((d) => {
        const x = by.get(d), n = dt(d).getUTCDate();
        if (!x || !x.slots.length) return '<span class="bk-cd' + (d === first ? ' today' : '') + '" aria-hidden="true">' + n + '</span>';
        return '<button type="button" class="bk-cd has' + (d === S.date ? ' on' : '') + (d === first ? ' today' : '') + '" data-date="' + d + '" aria-label="' + niceDay(d) + '" aria-selected="' + (d === S.date) + '">' + n + '</button>';
      }).join('') + '</div></div>';
  }
  function whenHtml() {
    let h = '<p class="bk-eyebrow">' + esc(S.city) + '</p><h2 class="bk-h">Alege <em>ziua și ora</em></h2>';
    if (S.off) return h + offHtml();
    h += S.service ? chipHtml() : '<div class="bk-skel" style="height:60px;margin-bottom:14px;border-radius:16px"></div>';
    if (S.err === 'net') return h + '<div class="bk-empty">Nu am putut încărca orele libere.<br><button type="button" class="bk-link" data-retry style="margin-top:12px">Încearcă din nou</button></div>' + waNote();
    if (!S.days) return h + '<div class="bk-cal"><div class="bk-cal-g" style="margin-top:28px">' + '<span class="bk-skel cd"></span>'.repeat(21) + '</div></div>';
    if (!S.days.some((d) => d.slots.length)) return h + '<div class="bk-empty">Nu mai sunt ore libere online în următoarele săptămâni.<br>Scrie-ne și îți găsim noi un loc.</div>' + waNote(true);
    h += calHtml();
    const day = S.days.find((d) => d.date === S.date);
    if (!day) return h;
    h += '<p class="bk-part bk-daylbl">' + esc(niceDay(day.date).replace(/^./, (c) => c.toUpperCase())) + '</p>';
    const parts = [['Dimineața', (t) => t < '12:00'], ['După-amiaza', (t) => t >= '12:00' && t < '17:00'], ['Seara', (t) => t >= '17:00']];
    parts.forEach(([name, ok]) => {
      const ts = day.slots.filter(ok);
      if (!ts.length) return;
      h += '<p class="bk-part">' + name + '</p><div class="bk-times">' + ts.map((t) => '<button type="button" class="bk-time' + (t === S.time ? ' on' : '') + '" data-time="' + t + '">' + t + '</button>').join('') + '</div>';
    });
    return h;
  }
  const sumHtml = () => '<div class="bk-sum"><div class="when">' + esc(niceDay(S.date).replace(/^./, (c) => c.toUpperCase())) + ' · <span>' + esc(S.time) + '</span></div>' +
    '<div class="what">' + esc((S.service || {}).title || '') + ' · ' + esc(ADDR[S.city]) + '</div></div>';
  // how she pays: online now, the whole offer at 10% less, or at the clinic at the full price. Two equal buttons, always both.
  // what she gets when she pays online (23.11): the service's own bonus from the server (an offer's percent or its gift, the
  // price list's default), else the old 10% (the payment links' sums)
  const bonusOf = (s) => (S.embed && s && s.bonus ? s.bonus : { type: 'pct', pct: PAY_OFF, amount: payAmount(s && s.price), line: '-' + PAY_OFF + '% la plata online' });
  function payHtml() {
    const full = S.service.price, b = bonusOf(S.service), now = b.amount, go = '<span class="bk-pb-go" aria-hidden="true">' + ICON.next + '</span>';
    // the final sum big, the bonus in one line under it; both buttons full size, always (the owner)
    const small = b.type === 'gift' ? 'Prețul întreg + ' + esc(b.gift) + ' cadou' : '<s>' + lei(full) + '</s> · ' + esc(b.line);
    return '<p class="bk-eyebrow">Plata</p><h2 class="bk-h">Cum vrei să <em>plătești?</em></h2>' +
      // the appointment as plain text, so the only things that look tappable are the two buttons (the owner, 22.11)
      '<p class="bk-when">' + esc(niceDay(S.date).replace(/^./, (c) => c.toUpperCase())) + ', ora ' + esc(S.time) + '<small>' + esc(S.service.title || '') + ' · Centrul360 ' + esc(S.city) + '</small></p>' +
      '<div class="bk-pay" role="group" aria-label="Plata">' +
      '<button type="button" class="bk-pb online' + (S.pay === 'online' ? ' on' : '') + '" data-pay="online"><span class="bk-pb-t"><b>Plătesc online ' + lei(now) + '</b><small>' + small + '</small></span><i class="bk-off">' + (b.type === 'gift' ? 'Cadou' : '-' + b.pct + '%') + '</i>' + go + '</button>' +
      '<button type="button" class="bk-pb clinic' + (S.pay === 'clinic' ? ' on' : '') + '" data-pay="clinic"><span class="bk-pb-t"><b>Rezerv și plătesc în clinică</b><small>' + lei(full) + ', în ziua programării</small></span>' + go + '</button>' +
      '</div>';
  }
  const payOnline = () => S.pay === 'online' && payable();
  function youHtml() {
    const s = S.service || {};
    const paid = payable() && S.pay ? '<div class="bk-paid"><div><b>' + (payOnline() ? 'Plătești online ' + lei(payAmount(s.price)) : 'Plătești în clinică ' + lei(s.price)) + '</b><small>' +
      (payOnline() ? 'Cu ' + PAY_OFF + '% reducere' + (s.id === 'custom' ? '' : ', toată oferta') : 'În ziua programării') + '</small></div><button type="button" class="bk-link" data-go="pay">Schimbă' + ICON.next + '</button></div>' : '';
    return '<p class="bk-eyebrow">Ultimul pas</p><h2 class="bk-h">Unde îți trimitem <em>confirmarea?</em></h2>' + sumHtml() + paid +
      (S.err && S.err !== 'net' ? '<div class="bk-alert">' + S.err + '</div>' : '') +
      '<form novalidate data-bk-form>' +
      '<input type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">' +
      '<div class="bk-f"><label for="bkN">Nume și prenume</label><input id="bkN" name="name" autocomplete="name" placeholder="ex: Maria Popescu" value="' + esc(S.name) + '"><span class="msg">Scrie numele tău.</span></div>' +
      '<div class="bk-f"><label for="bkT">Telefon (WhatsApp)</label><input id="bkT" name="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="07xx xxx xxx" value="' + esc(S.phone) + '"><span class="msg">Scrie un număr de telefon valid.</span></div>' +
      '<label class="bk-ok"><input type="checkbox" name="ok"' + (S.ok ? ' checked' : '') + '><span>Sunt de acord să primesc pe WhatsApp sau telefonic confirmarea și reamintirile programării de la Centrul360.</span></label>' +
      '<button type="submit" class="bk-cta"' + (S.busy ? ' disabled' : '') + '>' + (S.busy ? '<span class="spin"></span>Se programează…' : payOnline() ? 'Programează-mă și plătesc ' + lei(payAmount(s.price)) : 'Programează-mă') + '</button>' +
      '<p class="bk-note">Îți trimitem imediat un mesaj pe WhatsApp. Ca programarea să rămână valabilă, confirm-o răspunzând „Confirm”.</p></form>';
  }
  // „Plătesc online” (the owner, 23.11: no name / phone step before paying): the hour is held for her a few minutes and the
  // payment opens right here; her name and phone are on the payment screen. Paid: the booking is made (by the server, on
  // myPOS's signed word) and confirmed. Not paid: the hold runs out, nothing is booked.
  function checkoutHtml() {
    const b = bonusOf(S.service);
    return '<p class="bk-eyebrow">Plata online</p><h2 class="bk-h">Plătești acum, <em>' + (b.type === 'gift' ? 'cu ' + esc(b.gift) + ' cadou.' : 'cu ' + b.pct + '% mai puțin.') + '</em></h2>' +
      '<p class="bk-when">' + esc(niceDay(S.date).replace(/^./, (c) => c.toUpperCase())) + ', ora ' + esc(S.time) + '<small>' + esc((S.service || {}).title || '') + ' · Centrul360 ' + esc(S.city) + '</small></p>' +
      '<div data-bk-checkout></div>';
  }
  const holdBody = () => ({ hold: true, city: S.city, service: S.svc, label: S.svc === 'custom' ? S.label : '', treatment: S.svc === 'custom' && S.pick ? S.pick.treatment || '' : '', date: S.date, time: S.time, page: PAGE, src: srcNow(), adc: window.C360_CONSENT === true ? 1 : 0 });
  function releaseHold(beacon) {
    const h = S && S.hold;
    if (!h || S.paid) return;
    S.hold = null;
    try { fetch('/api/booking', { method: 'POST', keepalive: !!beacon, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ release: h.id, key: h.key }) }); } catch (e) { /* it runs out by itself */ }
  }
  // the payment opens at once (the owner, 23.11: „fluid”): the sum and the bonus are known here, the hour is held and the order
  // made in the background; a taken hour sends her back to the hours
  function mountCheckout() {
    const el = body.querySelector('[data-bk-checkout]');
    if (!el || !window.C360Pay) return;
    const mine = S, b = bonusOf(S.service);
    const holdP = fetch('/api/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(holdBody()) })
      .then((r) => r.json(), () => ({ error: 'net' }))
      .then((d) => {
        if (S !== mine || S.step !== 'checkout') { if (d && d.hold) fetch('/api/booking', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ release: d.hold.id, key: d.hold.key }) }).catch(() => {}); return Promise.reject({ code: 'gone' }); }
        if (!d || !d.hold) return Promise.reject({ code: (d && d.error) || 'net' });
        S.hold = d.hold;
        return d.hold.id;
      });
    window.C360Pay.open({
      kind: 'hold', ref: holdP, city: S.city, page: PAGE, mount: el,
      preview: { amount: b.amount, full: b.type === 'pct' ? S.service.price : 0, title: (S.service || {}).title || '', bonusText: b.line },
      contact: { name: S.name, phone: S.phone },
      onError: (code) => {
        if (S !== mine || code === 'gone') return;
        if (code === 'taken') { Object.keys(early).forEach((k) => delete early[k]); S.time = ''; go('when', 'back'); load(true); setTimeout(() => { const b2 = root.querySelector('.bk-body .bk-step'); if (b2) b2.insertAdjacentHTML('afterbegin', '<div class="bk-alert">Ora aleasă tocmai a fost ocupată. Alege, te rog, altă oră.</div>'); }, 400); return; }
        if (code === 'pay_off') { S.embed = false; embedP = null; S.pay = ''; go('pay', 'back'); return; }
        el.innerHTML = '<div class="bk-alert">Nu am putut porni plata. Verifică internetul și încearcă din nou, sau <a href="' + waLink() + '" target="_blank" rel="noopener">scrie-ne pe WhatsApp</a>.</div><button type="button" class="bk-ghost" data-go="pay" style="width:100%">Înapoi</button>';
      },
      onContact: (c) => { if (S !== mine) return; S.name = c.name; S.phone = c.phone; S.ok = true; store.set('c360-book-me', { name: c.name, phone: c.phone }); },
      onPaid: (r) => {
        if (S !== mine) return;
        S.paid = r; S.hold = null;
        S.done = { date: S.date, time: S.time, endTime: '', location: S.city, treatment: (S.service || {}).title };
        Object.keys(early).forEach((k) => delete early[k]);
        track('', r && r.orderId);
        go('done');
      },
      // she pays at the clinic after all: the held hour was let go; the usual last step books it, her name and phone filled in
      onClinic: (c) => { if (S !== mine) return; S.hold = null; S.pay = 'clinic'; if (c && c.name) S.name = c.name; if (c && c.phone) S.phone = c.phone; go('you'); },
    });
  }
  function doneHtml() {
    const a = S.done || {};
    if (S.paid) {
      const day = esc(niceDay(a.date).replace(/^./, (c) => c.toUpperCase()));
      return '<div class="bk-done"><div class="bk-check">' + ICON.check + '</div><p class="bk-eyebrow" style="justify-content:center">' + (S.paid.confirmed ? 'Plătit' : 'Plată în confirmare') + '</p>' +
        '<h2 class="bk-h">Plătit. Ne vedem <em>' + esc(niceDay(a.date)) + '.</em></h2><p>' + (S.paid.confirmed ? 'Programarea e confirmată. Îți trimitem și pe WhatsApp.' : 'Banca mai confirmă plata câteva clipe. Îți scriem pe WhatsApp imediat ce vine.') + '</p>' +
        '<div class="bk-card">' +
        '<div class="bk-row">' + ICON.cal + '<div><b>' + day + ', ora ' + esc(a.time) + '</b><small>' + mins((S.service && S.service.minutes) || 60) + '</small></div></div>' +
        '<div class="bk-row">' + ICON.spark + '<div><b>' + esc(a.treatment) + '</b><small>' + lei(S.paid.amount) + ', plătit online' + (bonusOf(S.service).type === 'gift' ? ' · cadou: ' + esc(bonusOf(S.service).gift) : ', cu ' + bonusOf(S.service).pct + '% reducere') + '</small></div></div>' +
        '<div class="bk-row">' + ICON.pin + '<div><b>Centrul360 ' + esc(a.location) + '</b><small>' + esc(ADDR[a.location]) + '</small></div></div></div>' +
        '<div class="bk-two"><button type="button" class="bk-ghost" data-ics>' + ICON.cal + 'În calendar</button><a class="bk-ghost" href="' + MAPS[a.location] + '" target="_blank" rel="noopener">' + ICON.pin + 'Vezi pe hartă</a></div></div>';
    }
    if (payOnline() && S.payUrl && !S.embed) {
      const n = lei(payAmount(S.service.price));
      return '<div class="bk-done"><div class="bk-check">' + ICON.check + '</div><p class="bk-eyebrow" style="justify-content:center">Programare făcută</p>' +
        '<h2 class="bk-h">Programarea e făcută. Mai ai <em>un pas:</em> plata de ' + n + '.</h2><p>După plată îți confirmăm pe WhatsApp.</p>' +
        '<div class="bk-card">' +
        '<div class="bk-row">' + ICON.cal + '<div><b>' + esc(niceDay(a.date).replace(/^./, (c) => c.toUpperCase())) + ', ora ' + esc(a.time) + '</b><small>' + esc(a.treatment) + '</small></div></div>' +
        '<div class="bk-row">' + ICON.pin + '<div><b>Centrul360 ' + esc(a.location) + '</b><small>' + esc(ADDR[a.location]) + '</small></div></div></div>' +
        '<a class="bk-pb online bk-paynow" href="' + esc(S.payUrl) + '"><span class="bk-pb-t"><b>Plătesc acum ' + n + '</b><small>Plata securizată prin myPOS</small></span><span class="bk-pb-go" aria-hidden="true">' + ICON.next + '</span></a>' +
          '<div class="bk-two"><button type="button" class="bk-ghost" data-ics>' + ICON.cal + 'În calendar</button><a class="bk-ghost" href="' + MAPS[a.location] + '" target="_blank" rel="noopener">' + ICON.pin + 'Vezi pe hartă</a></div></div>';
    }
    return '<div class="bk-done"><div class="bk-check">' + ICON.check + '</div><p class="bk-eyebrow" style="justify-content:center">Programare făcută</p>' +
      '<h2 class="bk-h">Mai e <em>un pas.</em></h2><p>Ți-am trimis un mesaj pe WhatsApp. Ca programarea să rămână valabilă, confirm-o răspunzând la el cu „Confirm” (sau apasă butonul din mesaj).</p>' +
      '<div class="bk-card">' +
      '<div class="bk-row">' + ICON.cal + '<div><b>' + esc(niceDay(a.date).replace(/^./, (c) => c.toUpperCase())) + ', ora ' + esc(a.time) + '</b><small>' + mins(minsBetween(a.time, a.endTime)) + '</small></div></div>' +
      '<div class="bk-row">' + ICON.spark + '<div><b>' + esc(a.treatment) + '</b><small>' + (S.service && S.service.id === 'consult' ? 'Gratuit, fără obligații' : payOnline() ? lei(payAmount(S.service.price)) + ', plata online, cu ' + PAY_OFF + '% reducere' : S.service && S.service.price ? lei(S.service.price) + ', plătești la clinică' : 'Prețul ți-l spunem la clinică') + '</small></div></div>' +
      '<div class="bk-row">' + ICON.pin + '<div><b>Centrul360 ' + esc(a.location) + '</b><small>' + esc(ADDR[a.location]) + '</small></div></div></div>' +
      // the one thing left: her answer to the message (the chat with the clinic's number opens)
      '<a class="bk-cta" href="https://wa.me/' + (WA[a.location] || WA['Timișoara']) + '" target="_blank" rel="noopener" style="margin:0 0 10px;text-decoration:none">' + ICON.wa + 'Deschide WhatsApp și confirmă</a>' +
      '<div class="bk-two"><button type="button" class="bk-ghost" data-ics>' + ICON.cal + 'În calendar</button><a class="bk-ghost" href="' + MAPS[a.location] + '" target="_blank" rel="noopener">' + ICON.pin + 'Vezi pe hartă</a></div></div>';
  }
  function offHtml() { return '<div class="bk-empty">Programările online sunt închise momentan.<br>Scrie-ne și îți găsim noi o oră.</div>' + waNote(true); }
  function waLink() { return 'https://wa.me/' + (WA[S.city] || WA['Timișoara']) + '?text=' + encodeURIComponent('Bună ziua! Aș dori o programare' + (S.service && S.service.id !== 'consult' ? ' pentru ' + S.service.title : '') + '.'); }
  function waNote(big) {
    return big ? '<a class="bk-ghost" style="margin-top:12px" href="' + waLink() + '" target="_blank" rel="noopener">' + ICON.wa + 'Scrie-ne pe WhatsApp</a>'
      : '<p class="bk-note">Sau <a href="' + waLink() + '" target="_blank" rel="noopener">scrie-ne pe WhatsApp</a>.</p>';
  }
  const minsBetween = (a, b) => { const m = (t) => { const x = /^(\d+):(\d+)/.exec(t || ''); return x ? +x[1] * 60 + +x[2] : 0; }; return Math.max(15, m(b) - m(a)) || 60; };

  // ---------------------------------------------------------------- actions
  function go(step, dir) { S.step = step; S.dir = dir || 'fwd'; S.err = S.err === 'net' ? S.err : ''; paint(); body.scrollTop = 0; if (root.querySelector('.bk-body')) root.querySelector('.bk-body').scrollTop = 0; }
  function onClick(e) {
    const t = e.target.closest('button, a');
    if (!t || !root.contains(t)) { if (e.target.closest('[data-bk-close]')) close(); return; }
    if (t.hasAttribute('data-bk-close')) { close(); return; }
    if (t.hasAttribute('data-bk-back')) {
      if (S.step === 'checkout') { releaseHold(); go('pay', 'back'); return; }
      if (S.step === 'you') go(payable() ? 'pay' : 'when', 'back');
      else if (S.step === 'pay') go('when', 'back');
      else if (S.step === 'when') go(S.note ? 'svc' : 'city', 'back');
      else if (S.step === 'svc') go('city', 'back');
      return;
    }
    if (t.dataset.city && S.step === 'city') {
      S.city = t.dataset.city; store.set('c360-book-city', S.city);
      S.date = ''; S.time = ''; S.svc = '';
      go('when');
      loadServices('enter');
      return;
    }
    if (t.dataset.city) { // the clinic switched on the hours' step
      if (S.city === t.dataset.city) return;
      S.city = t.dataset.city; store.set('c360-book-city', S.city);
      S.date = ''; S.time = ''; S.days = null;
      loadServices('switch');
      return;
    }
    if (t.dataset.svc) { choose(t.dataset.svc); return; }
    if (t.dataset.go === 'city') { go('city', 'back'); return; }
    if (t.dataset.go === 'svc') { go('svc', 'back'); return; }
    if (t.dataset.go === 'pay') { go('pay', 'back'); return; }
    // online: the payment at once, no fade or slide (the owner, 23.11: „fluid”); at the clinic: the last step as before
    if (t.dataset.pay === 'online' && S.embed) { S.pay = 'online'; S.step = 'checkout'; S.dir = ''; S.err = S.err === 'net' ? S.err : ''; paint(); body.scrollTop = 0; return; }
    if (t.dataset.pay) { S.pay = t.dataset.pay; paint(); setTimeout(() => go('you'), 160); return; }
    if (t.hasAttribute('data-retry')) { if (S.service) load(); else loadServices('enter'); return; }
    if (t.dataset.date) { S.date = t.dataset.date; S.time = ''; paint(); return; }
    if (t.dataset.time) { S.time = t.dataset.time; paint(); setTimeout(() => go(payable() ? 'pay' : 'you'), 160); return; }
    if (t.hasAttribute('data-ics')) { ics(); return; }
  }
  function onSubmit(e) {
    e.preventDefault();
    const f = e.target;
    if (!f.matches('[data-bk-form]') || S.busy) return;
    if (f.website.value) return;
    const fl = (n) => f.querySelector('[name="' + n + '"]');
    S.name = fl('name').value.trim(); S.phone = fl('phone').value.trim(); S.ok = fl('ok').checked;
    let ok = true;
    const flag = (el, bad) => { el.closest('.bk-f, .bk-ok').classList.toggle('err', bad); if (bad) ok = false; };
    flag(fl('name'), S.name.length < 2);
    flag(fl('phone'), S.phone.replace(/\D/g, '').length < 9);
    flag(fl('ok'), !S.ok);
    if (!ok) { const bad = f.querySelector('.err input'); if (bad) bad.focus(); return; }
    S.busy = true; S.err = ''; paint();
    // one id for this booking's Schedule: the portal gets it (Conversions API) and the pixel too, so Meta counts it once
    const eid = 'bk.' + Date.now().toString(36) + '.' + Math.random().toString(36).slice(2, 10);
    const booking = { city: S.city, service: S.svc, label: S.svc === 'custom' ? S.label : '', date: S.date, time: S.time, name: S.name, phone: S.phone, consent: true, page: PAGE, src: srcNow(), event_id: window.C360_CONSENT === true ? eid : '', adc: window.C360_CONSENT === true ? 1 : 0 };
    if (payable() && S.pay === 'clinic') booking.pay = 'clinic';
    if (S.svc === 'custom' && S.pick && S.pick.treatment) booking.treatment = S.pick.treatment;
    (payOnline() && !S.embed ? startOnlinePay({ offer: S.service, amount: payAmount(S.service.price), booking }) : book(booking)).then(({ r, d }) => {
      S.busy = false;
      if (r.ok && d.ok) {
        store.set('c360-book-me', { name: S.name, phone: S.phone });
        Object.keys(early).forEach((k) => delete early[k]);
        S.done = d.appointment || { date: S.date, time: S.time, location: S.city, treatment: (S.service || {}).title };
        track(eid, d.appointment && d.appointment.id);
        go('done');
        return;
      }
      const e2 = d.error;
      if (e2 === 'taken') { Object.keys(early).forEach((k) => delete early[k]); S.err = ''; S.time = ''; go('when', 'back'); load(true); setTimeout(() => { const b = root.querySelector('.bk-body .bk-step'); if (b) b.insertAdjacentHTML('afterbegin', '<div class="bk-alert">Ora aleasă tocmai a fost ocupată. Alege, te rog, altă oră.</div>'); }, 400); return; }
      S.err = e2 === 'has_booking' && d.at ? 'Ai deja o programare ' + esc(d.at.nice) + ', la ora ' + esc(d.at.time) + '. Pentru a o muta, <a href="' + waLink() + '" target="_blank" rel="noopener">scrie-ne pe WhatsApp</a>.'
        : e2 === 'bad_phone' ? 'Numărul de telefon nu pare corect. Verifică-l, te rog.'
        : e2 === 'too_many' || e2 === 'too_many_bookings' ? 'Ai făcut deja mai multe programări. Pentru încă una, <a href="' + waLink() + '" target="_blank" rel="noopener">scrie-ne pe WhatsApp</a>.'
        : 'Nu am putut face programarea. Verifică internetul și încearcă din nou, sau <a href="' + waLink() + '" target="_blank" rel="noopener">scrie-ne pe WhatsApp</a>.';
      paint();
    });
  }
  // the booking itself (api/booking.js): resolves { r, d } with r.ok and the API's answer d ({ ok, appointment } or { error })
  function book(booking) {
    return fetch('/api/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(booking) })
      .then((r) => r.json().then((d) => ({ r, d })), () => ({ r: { ok: false }, d: { error: 'net' } }));
  }
  // THE PAYMENT: she chose „Plătesc online” and pressed „Programează-mă și plătesc …”. offer = the chosen offer
  // ({ id, title, price, old, minutes }), amount = what she pays now in whole lei (price minus 10%), booking = the body for
  // POST /api/booking. The booking is made first, marked pay 'online-pending' with payAmount (api/booking.js saves both, the
  // Calendar shows „Plată online … de verificat în myPOS”); then the offer's myPOS link opens in the same tab after a
  // second, with „Plătesc acum” on the done screen as the fallback. Resolves like book(): { r, d }.
  function startOnlinePay({ offer, amount, booking }) {
    const link = linkOf(offer);
    return book(Object.assign({}, booking, { pay: 'online-pending', payAmount: amount, payFull: offer.price })).then((res) => {
      if (res.r.ok && res.d.ok && link) {
        S.payUrl = link.url;
        setTimeout(() => { if (S.payUrl === link.url && S.step === 'done') location.assign(link.url); }, 1100);
      }
      return res;
    });
  }
  // the ads learn from it (Meta pixel, Google)
  function track(eid, id) {
    const s = S.service || {};
    try { if (window.fbq) window.fbq('track', 'Schedule', { content_name: s.title, value: s.price || 0, currency: 'RON' }, eid ? { eventID: eid } : undefined); } catch (e) { /* no pixel */ }
    try { if (window.gtag) window.gtag('event', 'booking', { item_name: s.title, value: s.price || 0, currency: 'RON', location: S.city }); } catch (e) { /* no gtag */ }
    // Google Ads, „Programare pe site” (the clinic's new account, 2.12): once per booking, with its id (the booking's, or the
    // order's when it was paid here) as transaction_id, so Google never counts the same booking twice
    const book = 'AW-18608794841/gCCGCPOO08MdENnZrqlF';
    try { if (window.gtag) window.gtag('event', 'conversion', id ? { send_to: book, transaction_id: String(id) } : { send_to: book }); } catch (e) { /* no gtag */ }
  }
  function ics() {
    const a = S.done; if (!a) return;
    const p = (d, t) => d.replace(/-/g, '') + 'T' + t.replace(':', '') + '00';
    const txt = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Centrul360//Programare//RO', 'BEGIN:VEVENT', 'UID:' + Date.now() + '@centrul360.com',
      'DTSTAMP:' + new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, ''),
      'DTSTART;TZID=Europe/Bucharest:' + p(a.date, a.time), 'DTEND;TZID=Europe/Bucharest:' + p(a.date, a.endTime || a.time),
      'SUMMARY:Centrul360 · ' + a.treatment, 'LOCATION:' + ADDR[a.location].replace(/,/g, '\\,'),
      'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', 'DESCRIPTION:Programare Centrul360', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const url = URL.createObjectURL(new Blob([txt], { type: 'text/calendar;charset=utf-8' }));
    const l = document.createElement('a'); l.href = url; l.download = 'programare-centrul360.ics'; document.body.appendChild(l); l.click(); l.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  // ---------------------------------------------------------------- open / close
  function start(o) {
    S = fresh(o || {});
    S.pick = S.svc ? { svc: S.svc, label: S.label, price: (o && o.price) || 0, old: (o && o.old) || 0, treatment: (o && o.treatment) || '' } : null; // what the button named
    // the Full Body package booked by its name (it had its own payment link): the same row of the price list
    if (S.pick && S.pick.svc === 'custom' && !S.pick.treatment && fullBody(S.label) && /pachet|6\s*[sș]edin/i.test(S.label)) S.pick.treatment = 'epilare-full-body-pachet-6-sedinte';
    S.svc = '';
    // an offer's button with its clinic (an offer of one city): only that clinic (the owner, 21.11)
    S.lock = !!(o && o.city) && !!(S.pick && S.pick.svc !== 'consult');
    ['Timișoara', 'Arad'].forEach((c) => cityData(c).catch(() => {}));
    const mine = S;
    embedOn().then((on) => { if (S === mine && on !== S.embed && ['city', 'svc', 'when'].includes(S.step)) { S.embed = on; paint(); } else if (S === mine) S.embed = on; });
    if (!S.city) { S.step = 'city'; paint(); return; }
    S.step = 'when';
    paint();
    loadServices('enter');
  }
  function open(o) {
    lastFocus = document.activeElement;
    if (!root || inline) { root = build(); inline = false; }
    start(o);
    // eslint-disable-next-line no-unused-expressions
    root.offsetWidth;
    root.classList.add('open');
    document.documentElement.style.overflow = 'hidden';
    if (!pushed) { try { history.pushState({ bk: 1 }, '', location.href.replace(/#programare$/, '')); pushed = true; } catch (e) { /* no history */ } }
    setTimeout(() => { const f = root.querySelector('.bk-svc, .bk-cd.on, [data-bk-close]'); if (f) f.focus({ preventScroll: true }); }, 60);
  }
  // closed while the payment was open and nothing was paid: the held hour is let go at once (else it runs out by itself)
  function leaveCheckout() { if (S && S.step === 'checkout') releaseHold(true); }
  function close() {
    if (!root || inline) return;
    leaveCheckout();
    root.classList.remove('open'); document.documentElement.style.overflow = '';
    if (pushed) { pushed = false; try { history.back(); } catch (e) { /* nothing */ } }
    if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* gone */ }
  }
  window.addEventListener('popstate', () => { if (pushed) { pushed = false; if (root && !inline) { leaveCheckout(); root.classList.remove('open'); document.documentElement.style.overflow = ''; } } });
  function mount(el, o) { inline = true; root = build(el); start(o || {}); }

  // ---------------------------------------------------------------- the buttons of the site
  // what a button books: from data-book-* first, else from the WhatsApp text it carried (the offer, the city)
  function intentOf(a) {
    // data-book-price / data-book-old: a fixed price the Admin offers don't carry (the Full Body package, booked by its name)
    if (a.hasAttribute('data-book')) return { service: a.dataset.bookService || '', city: a.dataset.bookCity || '', label: a.dataset.bookLabel || '', price: +a.dataset.bookPrice || 0, old: +a.dataset.bookOld || 0, treatment: a.dataset.bookTreatment || '' };
    if (a.hasAttribute('data-sim-consult')) return { service: 'consult', city: '', label: '' }; // the home page's results: the free consultation
    const href = a.getAttribute('href') || '';
    if (!/wa\.me\//.test(href)) return null;
    const label = (a.textContent || '').replace(/\s+/g, ' ').trim();
    if (a.id !== 'fab' && !/programeaz|rezerv|vreau|consulta/i.test(label)) return null; // "Scrie-ne", "Întreabă", the phone numbers: WhatsApp
    if (a.id === 'fab' || (/programeaz[ăa]-te/i.test(label) && a.id !== 'offpop-wa')) return { service: '', city: /40750277394/.test(href) || /arad/i.test(label) ? 'Arad' : /timi/i.test(label) ? 'Timișoara' : '', label: '' }; // the general ones: she picks
    const p = a.closest('p'); if (p && /preferi/i.test(p.textContent || '')) return null;
    let msg = '';
    try { msg = new URL(a.href).searchParams.get('text') || ''; } catch (e) { /* none */ }
    const city = /40750277394/.test(href) || /\barad\b/i.test(msg) ? 'Arad' : '';
    return guessSvc(msg, a, city);
  }
  function guessSvc(msg, a, city) {
    const m = fold(msg);
    if (!m || /consultatie|detalii|intrebare/.test(m)) return { service: 'consult', city, label: '' };
    const card = a && a.closest('article, .ocard, .pkg, .pkgc, .card, [class*="card"]');
    const head = card && card.querySelector('h3, h4, .pkn, [class*="name"], [class*="title"]');
    let name = '';
    const x = /(?:rezerv[ăa]? oferta|pachetul|programul|as dori|aș dori)\s+(.+?)\.?$/i.exec(msg);
    if (x) name = x[1].replace(/\s+la\s+\d+\s*lei$/i, '').replace(/\s*\(\d+\s*lei\)$/i, '').replace(/\s*\((timisoara|arad)\)/i, '');
    const label = ((head ? head.textContent.replace(/\s+/g, ' ').trim() : '') || name).replace(/\s*·\s*(Timișoara|Arad)$/i, '');
    const t = fold(name + ' ' + label);
    const svc = /hifu/.test(t) && /gus/.test(t) && !/pachet|mini|360/.test(t) ? 'hifu-gusa-1sedinta'
      : /liposonix/.test(t) && !/pachet|o zona/.test(t) ? 'liposonix-2zone'
      : /restart/.test(t) ? 'facial-restart'
      : /cavitatie\s*\+\s*ems/.test(t) ? 'cavitatie-ems'
      : /cavitatie\s*1\s*\+\s*1/.test(t) ? 'cavitatie-1plus1'
      : 'custom';
    let nice = /pachetul/i.test(msg) && label && !/^pachet/i.test(label) ? 'Pachetul ' + label : label;
    // Full Body (19.11): off the site's offers, booked by its name (the Admin offer of the same name, while it is on
    // the site, still matches it by its words)
    if (svc === 'custom' && /full body/.test(t) && /epil|laser|pachet/.test(t + m) && !/epil/.test(fold(nice))) nice = /full body/i.test(nice) ? nice.replace(/full body/i, 'Epilare laser Full Body') : 'Epilare laser Full Body';
    return { service: svc, city, label: nice.slice(0, 80) };
  }
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button > 0) return;
    const a = e.target.closest('a[href], button[data-book], [data-book][role="button"], button[data-sim-consult]');
    if (!a || (root && root.contains(a))) return;
    const o = intentOf(a);
    if (!o) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const pop = a.closest('.offpop, #offpop'); // the offer pop-up on Oferte closes first
    if (pop) { pop.classList.remove('open'); pop.setAttribute('aria-hidden', 'true'); document.body.style.overflow = ''; }
    if (o.service === 'custom' && !o.label) o.service = '';
    if (!o.city) o.city = PAGE_CITY;
    open(o);
  }, true);

  // The news above the offers (the owner, 22.11), wherever the Black Friday offers show ([data-offers], filled by kit.js),
  // once per page and only while the pay step is on: „Nou: plătești online și primești încă 10% reducere…”
  function payNews() {
    const first = document.querySelector('[data-offers]');
    if (!PAY_ON || !first || document.querySelector('.bk-news')) return;
    if (!document.getElementById('bk-news-css')) {
      const st = document.createElement('style'); st.id = 'bk-news-css';
      st.textContent = '.bk-news{ display:flex; justify-content:center; align-items:flex-start; margin:0 0 28px; padding:0 4px; }' +
        '.bk-news span{ display:inline-flex; align-items:center; align-self:flex-start; gap:10px; max-width:100%; min-height:40px; padding:5px 16px 5px 6px; border-radius:999px; font-size:14.5px; font-weight:600; letter-spacing:-.01em; line-height:1.3; color:#fff;' +
        ' background:linear-gradient(160deg,#1d1e22,#0b0b0d); box-shadow:0 0 0 1px rgba(233,184,168,.45) inset, 0 12px 28px -14px rgba(214,140,120,.6); }' +
        '.bk-news i{ flex:none; font-style:normal; font-size:12px; font-weight:800; letter-spacing:.06em; text-transform:uppercase; padding:6px 10px; border-radius:999px; color:#3b1c14; background:linear-gradient(125deg,#e7b3a3,#f8dccf 50%,#d99d8c); }' +
        '.bk-news em{ font-style:normal; }' +
        '.bk-news b{ font-weight:700; color:#f6d6cb; }' +
        '.bk-news .bk-news-s{ display:none; }' +
        '@media (max-width:640px){ .bk-news .bk-news-l{ display:none; } .bk-news .bk-news-s{ display:inline; } .bk-news span{ font-size:14px; } }';
      document.head.appendChild(st);
    }
    const p = document.createElement('p');
    p.className = 'bk-news';
    p.innerHTML = '<span><i>Nou</i><em class="bk-news-l">Plătești online și primești <b>încă ' + PAY_OFF + '% reducere</b>, peste prețul de Crăciun.</em>' +
      '<em class="bk-news-s">Plătești online: <b>încă ' + PAY_OFF + '% reducere</b></em></span>';
    (first.closest('.ofr-grp') || first).before(p); // on Oferte: above the groups, under the filters
  }
  payNews();

  window.C360Book = { open, close, mount };
  const auto = () => {
    const m = document.querySelector('[data-book-mount]');
    if (m) { const q = new URLSearchParams(location.search); mount(m, { service: q.get('serviciu') || '', city: /arad/i.test(q.get('oras') || '') ? 'Arad' : /tim/i.test(q.get('oras') || '') ? 'Timișoara' : '', label: q.get('label') || '' }); return; }
    if (location.hash === '#programare') open({});
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', auto); else auto();
  // the payment ready before the tap (c360-pay.js and its status, 23.11: the sheet must open at once)
  // (after the page has loaded: the first screen comes first, speed 25.11)
  const warm = () => embedOn().then((on) => { if (on && window.C360Pay && window.C360Pay.preload) window.C360Pay.preload(); });
  const idle = () => { if ('requestIdleCallback' in window) requestIdleCallback(warm, { timeout: 2500 }); else setTimeout(warm, 1200); };
  if (document.readyState === 'complete') idle(); else window.addEventListener('load', idle, { once: true });
  // back on the site with a payment made on myPOS's page (the Partners way) not yet confirmed, or /?plata=<order>&k=<key>:
  // c360-pay.js says „Plătit” as soon as myPOS does
  try {
    const pend = JSON.parse(localStorage.getItem('c360-pay-pending') || 'null');
    if ((pend && Date.now() - (pend.at || 0) < 3 * 3600e3) || /[?&]plata=/.test(location.search)) {
      const go = () => window.C360Pay && window.C360Pay.resume && window.C360Pay.resume();
      if (window.C360Pay) go(); else { const sc = document.createElement('script'); sc.src = '/c360-pay.js'; sc.async = true; sc.onload = go; document.head.appendChild(sc); }
    }
  } catch (e) { /* private mode */ }
  window.addEventListener('hashchange', () => { if (location.hash === '#programare') open({}); });
})();
