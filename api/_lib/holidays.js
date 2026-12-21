// Zilele libere legale în România (Codul muncii, art. 139), pentru calendar și concediu (George 21.12: „adaugă în calendar
// zilele legale libere, ca să nu se scadă din zilele de concediu”). Paștele și Rusaliile ortodoxe pe anii lor.
// O zi liberă legală nu se scade din concediul de odihnă; în calendar apare „Sărbătoare legală” (se lucrează plătit dublu).
const LIST = {
  '2026-01-01': 'Anul Nou', '2026-01-02': 'Anul Nou', '2026-01-06': 'Boboteaza', '2026-01-07': 'Sfântul Ion', '2026-01-24': 'Unirea Principatelor',
  '2026-04-10': 'Vinerea Mare', '2026-04-12': 'Paștele', '2026-04-13': 'Paștele', '2026-05-01': 'Ziua Muncii', '2026-05-31': 'Rusaliile',
  '2026-06-01': 'Rusaliile, Ziua Copilului', '2026-08-15': 'Adormirea Maicii Domnului', '2026-11-30': 'Sfântul Andrei', '2026-12-01': 'Ziua Națională',
  '2026-12-25': 'Crăciunul', '2026-12-26': 'Crăciunul',
  '2027-01-01': 'Anul Nou', '2027-01-02': 'Anul Nou', '2027-01-06': 'Boboteaza', '2027-01-07': 'Sfântul Ion', '2027-01-24': 'Unirea Principatelor',
  '2027-04-30': 'Vinerea Mare', '2027-05-01': 'Ziua Muncii', '2027-05-02': 'Paștele', '2027-05-03': 'Paștele', '2027-06-01': 'Ziua Copilului',
  '2027-06-20': 'Rusaliile', '2027-06-21': 'Rusaliile', '2027-08-15': 'Adormirea Maicii Domnului', '2027-11-30': 'Sfântul Andrei',
  '2027-12-01': 'Ziua Națională', '2027-12-25': 'Crăciunul', '2027-12-26': 'Crăciunul',
};
const isHoliday = (d) => Object.prototype.hasOwnProperty.call(LIST, String(d || ''));
const nameOf = (d) => LIST[String(d || '')] || '';
// the holidays between two days, inclusive: { date: name }
function between(from, to) { const out = {}; Object.keys(LIST).forEach((d) => { if (d >= from && d <= to) out[d] = LIST[d]; }); return out; }
module.exports = { LIST, isHoliday, nameOf, between };
