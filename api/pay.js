// /api/pay: the site's online payment, inside the page (c360-pay.js, myPOS's embedded form + Apple Pay / Google Pay).
// Public (our pages only), the price is always the server's (api/_lib/pay.js).
//   GET  ?status=1                                    → { on, live, sandbox, sid, walletNumber, keyIndex, bonusPct }
//   POST { action: 'create', kind, ref, city?, name?, phone?, page?, src? }   src: where she came from (c360-book.js SRC), kept on the order
//        kind: 'booking' (ref = the booking's id, made first by /api/booking with pay 'online-checkout'), 'offer' (ref = the
//        offer's key), 'treatment' (ref = the price list's id), 'card' (ref = the card's order, priced by the card module),
//        'test' (Integrări → myPOS → Test 1 leu)
//        → { ok, orderId, key, amount, full, bonusPct, title, sandbox, sessionToken, params } | { error }
//        'hold' (ref = the hour held by /api/booking { hold: true }: the booking is made once it is paid)
//        'upgrade' (ref = her paid shop order, upKey = its key: the package of its area, paying only the difference, api/_lib/shop.js upOffer)
//   POST { action: 'contact', orderId, key, name, phone, consent, link? }   the payment screen's name and phone, before paying;
//        link: true → also the order's myPOS page → { ok, url } (create takes name, phone, link: true the same way)
//   POST { action: 'link', orderId, key }   the Partners way: the order's myPOS payment request page → { url } (new tab)
//   POST { action: 'trace', orderId, key, step, code }   what the page saw at the tap (diagnostics, no contact data)
//   POST { action: 'check', orderId, key }            myPOS is asked (signed answer) → { paid, status }
//   POST { action: 'heard', orderId, key, answer }    where she heard of us, one tap on her done screen (api/_lib/pay.js HEARD)
//   POST { action: 'clinic', orderId, key }           she pays at the clinic after all (a booking, nothing paid yet)
//        (a shop order: the hour she held booked now, to pay at the clinic, the cart's last resort: api/_lib/pay.js shopToClinic;
//        dry: true, why: what she would be offered, nothing booked, the offer noted on the order's trace; chosen: true, her own
//        choice on the pay step with two ways, api/_lib/pay-two.js)
//   POST { action: 'resume', orderId, key }           her order's own link (her saved checkout), to open it in the phone's
//        browser from an app's browser (Apple Pay / Google Pay) → { ok, url } | { error }
const P = require('./_lib/pay');
const capi = require('./_lib/meta-capi');

const ourOrigin = (o) => !o || /^https:\/\/([\w-]+\.)?centrul360\.com$/.test(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
const tries = new Map(); // ip → [times] (per warm instance)
const KINDS = ['hold', 'shop', 'booking', 'offer', 'treatment', 'card', 'test', 'upgrade'];

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!ourOrigin(String(req.headers.origin || ''))) { res.status(403).json({ error: 'forbidden' }); return; }
  try {
    if (req.method === 'GET') { res.status(200).json(await P.status()); return; }
    if (req.method !== 'POST') { res.status(405).json({ error: 'method_not_allowed' }); return; }
    let b = req.body || {};
    if (typeof b === 'string') { try { b = JSON.parse(b); } catch (e) { b = {}; } }
    // a few tries per address; the page's „is it paid?” every few seconds while she pays has its own, larger allowance
    const poll = b.action === 'check';
    const ip = (poll ? 'c|' : '') + (String(req.headers['x-forwarded-for'] || req.headers['cf-connecting-ip'] || '').split(',')[0].trim() || 'x');
    const now = Date.now();
    const mine = (tries.get(ip) || []).filter((t) => now - t < 10 * 60e3);
    if (mine.length >= (poll ? 400 : 60)) { res.status(429).json({ error: 'too_many' }); return; }
    tries.set(ip, mine.concat(now));

    if (b.action === 'check') { res.status(200).json(await P.check(String(b.orderId || ''), String(b.key || ''))); return; }
    if (b.action === 'link') { const r = await P.link(String(b.orderId || ''), String(b.key || '')); res.status(r.error ? 400 : 200).json(r); return; }
    // contact with link: true → the name and phone, then the order's myPOS page in the same call ({ ok, url } or { ok, linkError })
    if (b.action === 'contact') { const r = b.link ? await P.contactLink(String(b.orderId || ''), String(b.key || ''), b) : await P.contact(String(b.orderId || ''), String(b.key || ''), b); delete r._order; res.status(r.error ? 400 : 200).json(r); return; }
    if (b.action === 'heard') { const r = await P.heard(String(b.orderId || ''), String(b.key || ''), b.answer); res.status(r.error ? 400 : 200).json(r); return; }
    if (b.action === 'trace') { const r = await P.trace(String(b.orderId || ''), String(b.key || ''), b.step, b.code); res.status(r.error ? 400 : 200).json(r); return; }
    if (b.action === 'resume') { const r = await P.resumeLink(String(b.orderId || ''), String(b.key || '')); res.status(r.error ? 400 : 200).json(r); return; }
    if (b.action === 'clinic') { const r = await P.toClinic(String(b.orderId || ''), String(b.key || ''), { dry: b.dry === true, why: b.dry === true ? String(b.why || '') : '', chosen: b.chosen === true }); res.status(r.error ? 400 : 200).json(r); return; }
    if (b.action !== 'create') { res.status(400).json({ error: 'bad_action' }); return; }
    const kind = String(b.kind || '');
    if (!KINDS.includes(kind)) { res.status(400).json({ error: 'bad_kind' }); return; }
    const r = await P.createOrder({
      kind, ref: b.ref, input: { city: b.city, name: b.name, phone: b.phone, page: b.page, notice: b.notice, src: b.src, cookie: req.headers.cookie, ua: req.headers['user-agent'], split: b.split === true, deposit: b.deposit === true, via: b.via === 'page' ? 'page' : '', upKey: kind === 'upgrade' ? String(b.upKey || '').slice(0, 64) : '' },
      host: /^(www|admin)\.centrul360\.com$/.test(String(req.headers.host || '')) ? 'www.centrul360.com' : String(req.headers.host || 'www.centrul360.com'),
      track: kind === 'offer' || kind === 'treatment' ? capi.trackFor(req, b.page, capi.adConsent(b)) : null,
    });
    // with her name and phone already (known on this device) and link: true → the myPOS page in the same call
    if (!r.error && r.provider === 'requests' && b.link && b.name && b.phone) {
      const l = await P.contactLink(r.orderId, r.key, { name: b.name, phone: b.phone, consent: true, notice: b.notice || 'whatsapp-confirmation' });
      if (l.error) r.contactError = l.error; else if (l.url) r.url = l.url; else if (l.linkError) r.linkError = l.linkError;
    }
    res.status(r.error ? (r.error === 'off' ? 409 : 400) : 200).json(r);
  } catch (err) {
    console.error('pay error:', err.message);
    res.status(500).json({ error: 'failed' });
  }
};
