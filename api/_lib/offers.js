// Offers, the ONE source of truth for every surface:
//   • public site      (api/offers-public.js → oferte.html / preturi.html)
//   • team portal      (api/portal-offers.js admin CRUD, api/portal-data.js for everyone)
//   • Creative machine (api/offers-feed.js → admin.centrul360.com/creative)
// Stored in data/offers.json. On top of the site fields every offer can carry the marketing
// brief the Creative machine needs (where it's sold, whether it's promoted in ads, the
// mechanism/outcome/objections, and a guarantee, which today exists only for laser hair removal).

const { defaultOffers } = require('./offer-defaults');

const LOCATIONS = ['timisoara', 'arad'];
const SITE_CATEGORIES = ['epilare', 'faciale', 'remodelare'];
const SCHEMA = 4;

// Marketing briefs for the offers that run in ads today (ported 1:1 from the Creative
// machine's old offers.json, which is retired - Creative now reads this feed).
const BRIEFS = {
  'liposonix-2zone': {
    ads: true, locations: ['timisoara', 'arad'], adName: 'LipoSonix · 2 zone la preț de una', mechanic: '1+1: 2 zone tratate la prețul uneia',
    dreamOutcome: 'talie/abdomen/șolduri mai definite, haine care vin mai bine', mechanism: 'ultrasunete focalizate care țintesc grăsimea localizată rezistentă la dietă și sport',
    objections: ['fără efort', 'fără diete stricte', 'fără sală', 'fără ace', 'rezultate din prima ședință'],
    zones: ['abdomen', 'flancuri/talie', 'coapse', 'brațe', 'zona lombară'], notes: 'Cea mai dovedită ofertă.',
  },
  'facial-restart': {
    ads: true, locations: ['timisoara', 'arad'], adName: 'Tratament facial Restart',
    dreamOutcome: 'ten luminos, hidratat, odihnit; machiajul stă mai bine', mechanism: 'protocol facial de revitalizare: curățare, hidratare, luminozitate, textură',
    objections: ['fără timp de recuperare', 'rezultat vizibil imediat', 'potrivit înainte de un eveniment'],
  },
  'epilare-full-body': {
    ads: true, locations: ['timisoara'], adName: 'Epilare laser · Full Body', includes: 'toate zonele de corp, fără față (axile, inghinal total, brațe total, picioare lung)',
    device: 'Elysion Pro U, laser certificat medical', dreamOutcome: 'piele fină permanent, fără ras, fără ceară, fără iritații',
    mechanism: 'laser medical cu diodă care distruge foliculul', objections: ['nedureros', 'certificat medical', 'pentru ea și el'],
    guarantee: 'Garanția banilor înapoi.', notes: 'DOAR Timișoara. Se poate face și pentru bărbați.',
  },
};
// Two active ad offers the site never listed, added once by the schema-3 migration.
const ADDED = [
  {
    id: 'seed-cavitatie-ems', key: 'cavitatie-ems', title: 'Cavitație + EMS', description: 'O ședință de cavitație + o ședință de electrostimulare musculară.\n1× Cavitație\n1× EMS (20.000 de contracții)',
    priceNew: 280, priceOld: 530, category: 'remodelare', featured: false, imageKey: 'concern-tonifiere', active: true, order: 20,
    ads: true, locations: ['timisoara'], adName: 'Cavitație + EMS', mechanic: 'o ședință de cavitație + o ședință de electrostimulare musculară (EMS)',
    dreamOutcome: 'mai puțină grăsime localizată + mușchi tonifiați', mechanism: 'cavitația lucrează pe grăsimea localizată, EMS tonifiază mușchiul',
    objections: ['fără durere', 'fără recuperare', '20.000 de contracții musculare într-o ședință'], notes: 'DOAR Timișoara. EMS NU există la Arad.',
  },
  {
    id: 'seed-cavitatie-1plus1', key: 'cavitatie-1plus1', title: 'Cavitație 1+1', description: '2 ședințe de cavitație la prețul uneia.',
    priceNew: 280, priceOld: 560, category: 'remodelare', featured: false, imageKey: 'concern-grasime', active: true, order: 21,
    ads: true, locations: ['arad'], adName: 'Cavitație 1+1', mechanic: '2 ședințe de cavitație la prețul uneia',
    dreamOutcome: 'mai puțină grăsime localizată, siluetă remodelată', mechanism: 'ultrasunete de joasă frecvență pe grăsimea localizată',
    objections: ['fără durere', 'fără recuperare'], notes: 'DOAR Arad.',
  },
];

// the bonus when paid online by card (23.11, Admin → Oferte): payBonus 'pct' (payPct % off, 10 when empty) or 'gift' (the full
// price, with payGift, e.g. „BioLifting”, as a gift). Nothing set: 10% (api/_lib/pay.js bonusOf).
const MARKETING_DEFAULTS = { payBonus: '', payPct: 0, payGift: '', ads: false, locations: ['timisoara', 'arad'], short: '', forms: {}, adName: '', mechanic: '', includes: '', device: '', dreamOutcome: '', mechanism: '', objections: [], zones: [], guarantee: '', notes: '' };

// Clinic rule: laser hair removal and EMS exist only in Timișoara. Offers that never had their
// locations set default to that, until the owner picks otherwise in Oferte.
function defaultLocations(o) {
  const t = String((o.title || '') + ' ' + (o.description || '')).toLowerCase();
  if (o.category === 'epilare' || /epilare|laser/.test(t) || /\bems\b|electrostimulare/.test(t)) return ['timisoara'];
  return ['timisoara', 'arad'];
}

function withMarketing(o) {
  const out = Object.assign({}, MARKETING_DEFAULTS, o);
  out.locations = (Array.isArray(o.locations) ? o.locations : []).filter((l) => LOCATIONS.includes(l));
  if (!out.locations.length) out.locations = defaultLocations(o);
  out.objections = Array.isArray(out.objections) ? out.objections : [];
  out.forms = out.forms && typeof out.forms === 'object' ? out.forms : {};
  out.zones = Array.isArray(out.zones) ? out.zones : [];
  return out;
}

// Schema 4 (18.10): HIFU gușă, the clinic's best offer, back at 190 lei in both cities and in ads; "fără operație"
// (and the like) never brought a winner, so it leaves the objections; the body offers lead with no effort / no diets.
const HIFU = {
  key: 'hifu-gusa-1sedinta', title: 'HIFU · Gușă', priceNew: 190, priceOld: 290, active: true, ads: true, locations: ['timisoara', 'arad'],
  short: 'HIFU Gușă', adName: 'HIFU gușă', dreamOutcome: 'bărbie și gât mai definite, pielea de sub bărbie mai strânsă',
  mechanism: 'ultrasunete focalizate (HIFU) care strâng pielea de sub bărbie și ajută la reducerea gușei',
  objections: ['fără ace', 'fără pauză, te întorci la treabă', 'o singură ședință'], zones: ['gușă / bărbie dublă', 'linia maxilarului'],
  notes: 'Cea mai bună ofertă a clinicii (omul, 18.10).',
};
const NOT_SOLD = /operați|chirurg|bisturiu|invaziv/i;
function schema4(offers) {
  const out = offers.map((o) => {
    const x = Object.assign({}, o);
    if (Array.isArray(x.objections)) {
      x.objections = x.objections.filter((t) => !NOT_SOLD.test(t));
      if (x.category === 'remodelare' || /lipo|cavita/i.test(x.key || '')) x.objections = ['fără efort', 'fără diete stricte'].concat(x.objections.filter((t) => !/efort|diet/i.test(t)));
    }
    if (x.key === 'liposonix-2zone' && /toate creativele câștigătoare/i.test(x.notes || '')) x.notes = 'Cea mai dovedită ofertă.';
    return x;
  });
  const h = out.find((o) => o.key === HIFU.key);
  if (h) Object.assign(h, HIFU);
  else {
    const seed = defaultOffers().find((o) => o.key === HIFU.key) || { id: 'seed-' + HIFU.key, description: '', category: 'faciale', featured: false, imageKey: 'gusa-ba-premium', order: 3 };
    out.push(Object.assign({}, seed, HIFU));
  }
  return out;
}

// Reads data/offers.json, upgrading older files in place (once) to the current schema.
async function loadOffers(readJSON, writeJSON) {
  const raw = await readJSON('data/offers.json', null);
  let offers = Array.isArray(raw) ? raw : defaultOffers();
  const meta = (await readJSON('data/offers-meta.json', null)) || { schema: 1 };
  if (meta.schema < SCHEMA) {
    if (meta.schema < 3) {
      offers = offers.map((o) => (BRIEFS[o.key] ? Object.assign({}, o, BRIEFS[o.key]) : o));
      ADDED.forEach((a) => { if (!offers.some((o) => o.key === a.key)) offers.push(a); });
    }
    if (meta.schema < 4) offers = schema4(offers);
    offers = offers.map(withMarketing);
    if (writeJSON) {
      await writeJSON('data/offers.json', offers);
      await writeJSON('data/offers-meta.json', { schema: SCHEMA, migratedAt: new Date().toISOString() });
    }
  }
  return offers.map(withMarketing);
}

// The offer's lead form per city: { 'Timișoara': '123…', Arad: '456…' } (Facebook form ids)
const FORM_CITIES = ['Timișoara', 'Arad'];
function cleanForms(v) {
  const out = {};
  if (v && typeof v === 'object') FORM_CITIES.forEach((c) => { const id = String(v[c] || '').trim(); if (/^\d{5,25}$/.test(id)) out[c] = id; });
  return out;
}
// the forms the offers use now (the active offers'): [{ formId, offerId, offerTitle, city }]
function offerForms(offers) {
  const out = [];
  (offers || []).filter((o) => o.active !== false).forEach((o) => FORM_CITIES.forEach((c) => { const id = (o.forms || {})[c]; if (id) out.push({ formId: id, offerId: o.id, offerTitle: o.title, city: c }); }));
  return out;
}

// Cleans the marketing part of an admin edit (site fields are validated by portal-offers.js).
function cleanMarketing(body) {
  const list = (v, n) => (Array.isArray(v) ? v : String(v || '').split('\n')).map((s) => String(s).trim()).filter(Boolean).slice(0, n || 12).map((s) => s.slice(0, 160));
  const str = (v, n) => String(v || '').trim().slice(0, n || 300);
  return {
    ads: !!body.ads,
    locations: list(body.locations, 2).filter((l) => LOCATIONS.includes(l)),
    short: str(body.short, 40), forms: cleanForms(body.forms), adName: str(body.adName, 120), mechanic: str(body.mechanic), includes: str(body.includes), device: str(body.device, 160),
    dreamOutcome: str(body.dreamOutcome), mechanism: str(body.mechanism), objections: list(body.objections), zones: list(body.zones),
    guarantee: str(body.guarantee, 160), notes: str(body.notes, 600),
    payBonus: ['pct', 'gift'].includes(body.payBonus) ? body.payBonus : '',
    payPct: Math.max(0, Math.min(50, Math.round(Number(body.payPct) || 0))),
    payGift: str(body.payGift, 80).replace(/[<>]/g, ''),
  };
}

const discountOf = (o) => (Number(o.priceOld) > 0 ? Math.round(100 - (Number(o.priceNew) / Number(o.priceOld)) * 100) : 0);

// How the notifications name an offer (the owner's words, 17.10): short, with its price, "Lipo 640", "Cav Ems 280".
// The offer's own "Nume scurt" (Oferte) wins; these are the defaults of the offers she had then.
const SHORT = { 'liposonix-2zone': 'Lipo', 'facial-restart': 'Facial', 'cavitatie-ems': 'Cav Ems', 'cavitatie-1plus1': 'Cav Cav', 'epilare-full-body': 'Laser Full Body', 'hifu-gusa-1sedinta': 'HIFU Gușă' };
const fold = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
// the offer a lead's interest / a booking's treatment names: its title, key or ad name; else the one offer whose name it
// contains or that contains it ("Liposonix" → "Liposonix · 2 zone"); two that would fit: none
function offerNamed(offers, text) {
  const t = fold(text);
  if (!t) return null;
  const exact = offers.find((o) => fold(o.title) === t || o.key === text || (o.adName && fold(o.adName) === t) || (o.short && fold(o.short) === t));
  if (exact) return exact;
  const head = (o) => fold(String(o.title).split('·')[0]);
  const fits = offers.filter((o) => head(o).length > 3 && (t.includes(head(o)) || head(o).includes(t)));
  return fits.length === 1 ? fits[0] : null;
}
function shortName(offers, text) {
  const o = offerNamed(offers || [], text);
  if (!o) return String(text || '');
  const name = String(o.short || SHORT[o.key] || String(o.title).split('·')[0]).trim();
  return name + (Number(o.priceNew) > 0 ? ' ' + Math.round(Number(o.priceNew)) : '');
}

module.exports = { loadOffers, cleanMarketing, cleanForms, offerForms, FORM_CITIES, withMarketing, discountOf, offerNamed, shortName, SHORT, LOCATIONS, SITE_CATEGORIES };
