// Conținut: the plan. Pure and deterministic: the same items, settings and time give the same plan (unit-tested).
//  - Reels and carousels (the owner, 2.12: „să avem tot timpul reeluri zilnice, FĂRĂ SCUZE … să le reorganizezi tot
//    timpul bine”; „tot timpul să fie o ordine extremă … ca să nu lăsăm platforme fără postări”) follow one continuous
//    plan, plan() below: their slots belong to the calendar, not to their week. What follows about weeks, quotas and
//    the cross-shuffle is the stories' plan (replanWeek), and the weekly status the producer reads (weekInfo).
//  - A week runs Monday 00:00 to Sunday 23:59, Europe/Bucharest; it is named by its Monday ('YYYY-MM-DD'). The
//    producer hands in a week's batch, the owner approves it, the clock posts only what is approved.
//  - Each network has a weekly quota per kind (settings.quotas): a warm-up for the first weeks (from startWeek), then
//    the full one. Reels go at the network's times (the first is the main one, the second only on days with two);
//    a carousel / slideshow at the network's photo time. A network never gets more a day than it has times.
//  - The cross-shuffle (replanWeek): every reel goes once to every network its quotas allow (TikTok, YouTube,
//    Instagram, Facebook), never two networks the same day for the same item, so on any day the networks show
//    different items. Each network's quota is spread evenly over the week (shifted per network, so the lighter days
//    differ), and each item's networks are rotated two days apart where the slots allow (a Latin-square rotation:
//    the reel that is on TikTok on Monday is on YouTube on Wednesday, Instagram on Friday …). When a network takes
//    fewer than all the reels (Instagram 7 of 14), it takes the ones with the fewest networks so far, so Instagram
//    and Facebook show different reels. A carousel goes on Instagram and Facebook and, as a slideshow, on TikTok,
//    each on another day. Fewer items than the quotas: as many as there are, the rest reported as `short`.
//  - What stays where it is on a re-plan: everything the owner has seen (approved, sent back to redo, or replaced
//    after a redo: "the same slots"), whatever was posted, is being posted or tried, and anything in the past. Only
//    the items still waiting for their first look are re-shuffled.
//  - Each network has a mode (settings.modes, the owner, 14.11: „postez eu din aplicație, ca să pun un sunet trending”):
//    'app' (Din aplicație, the default for all four) or 'auto' (Automat, through the network's API). The same slots,
//    quotas and rotation for both. A network in 'app' needs no API: its entries are 'planned' and, once due, 'todo'
//    (De postat: content-app.js), the owner posts them from the phone and marks them posted. A network in 'auto' not
//    enabled yet (settings.nets: TikTok, YouTube until their posting is built) gets its entries as 'waiting_access'.
//  - reflow(): the clock. A story still 'planned' whose time passed more than 75 minutes ago (the switch was off, a
//    permission was missing) moves to the next free slot of its network within its week, or is 'missed'; one never
//    approved is 'missed' when its week ends, and so is a 'todo' one the owner never posted (by its slot's week). The
//    reels and carousels: plan().
//  - Stories (the owner, 21.11: „pune și story-uri”): an item of kind 'story' (one 9:16 picture, or one 9:16 video up to
//    60 s) goes on Instagram and Facebook, at the networks' story times (storyTimes, 3 a day by default), the same story
//    on both networks the same day (a story isn't a feed post: the two audiences see it apart). Their quota is their own
//    (ig.story, fb.story) and never takes a reel's or a carousel's slot; a week missing stories is still complete.
//  - A story sequence (the owner, 21.11: the frame that fills in, story after story): items of kind 'story' with
//    seq { id, i (0, 1 …), n }. Only the first (i 0) takes a slot; the others follow it on each of its networks, at its
//    time plus i seconds (entries marked follow: they take no slot and no quota), and go out right after it, in order,
//    never before the one before them is posted (due()), and only once the whole sequence is approved. A frame taken off
//    a network is passed over there. One that goes out on a later try takes the frames after it along. A story never
//    goes out more than 6 hours after its time, its retries too (reflow() marks it 'missed').
//  - A story's own day (day: 'YYYY-MM-DD', set with move(id, week, day)): the re-plan puts it there when the day has a free
//    story time (else on the nearest day of its week), so a week of sequences goes one a day, in the order chosen.
//  - An evergreen story (evergreen: true) is never planned in a week: it is the reserve the coverage guard posts when a
//    network would be left without a live story (content-story.js).
//  - due() is the automatic poster's ('auto' networks only), appDue() the owner's ('app' networks: the slots due within
//    the next 30 minutes, so the hourly clock at :17 brings each one between 30 minutes early and 30 minutes late).
//  - Laser epilation is not sold any more (the owner, 25.11): an item about it (content-learn.js epilItem()) never goes
//    out again, approved or not: neither due() nor appDue() takes it (only one already being posted is finished);
//    reflow() never moves it and takes a De postat card of it back out, its entries wait with the reason (epilHold(),
//    shown on the page) and are missed when its week ends. A story sequence with one frame of it waits whole, every
//    frame (epilHeld(): a sequence goes only whole, as the story guard's reserve). What was posted stays as it was.
//    It never gets a slot: plan() and replanWeek() leave it out (its old entries stay where they were, with the reason,
//    and take no slot from the others), coverage() and weekInfo() never count it.
//  - The producer's pause (settings.produce, the owner, 2.12: „încă nu face reel-urile, doar infrastructura”): off (the
//    default) the week asks him for no new reels or carousels (weekInfo need and missing 0, paused) and the stock
//    warning asks nothing (content.js stockWatch); the plan still plans and posts whatever is approved.

const TZ = 'Europe/Bucharest';
const NETS = ['tt', 'yt', 'ig', 'fb'];
const PHOTO_NETS = ['tt', 'ig', 'fb'];
const STORY_NETS = ['ig', 'fb'];
const KINDS = ['reel', 'carousel', 'slideshow', 'story'];
// how an item of a kind goes on each network (a carousel is a slideshow on TikTok: the same photos)
const AS = { reel: { tt: 'reel', yt: 'reel', ig: 'reel', fb: 'reel' }, carousel: { ig: 'carousel', fb: 'carousel', tt: 'slideshow' }, slideshow: { tt: 'slideshow' }, story: { ig: 'story', fb: 'story' } };
// the kinds each network has a quota for
const QKINDS = { tt: ['reel', 'slideshow'], yt: ['reel'], ig: ['reel', 'carousel', 'story'], fb: ['reel', 'carousel', 'story'] };
// the most of a kind a week (a reel 4 a day, a story 5 a day, a photo one a day)
const QMAX = { reel: 28, story: 35 };
const LEAD_MS = 30 * 60e3;
const STALE_MS = 75 * 60e3;
// the continuous plan (plan()): an approved entry due this soon stays where it is; the days the daily reel is counted
// for (the stock warning, a network's second time); how far a slot is looked for; a short stock is spread over a week;
// a reel is reposted on a network only 45 days after it went there
const FREEZE_MS = 2 * 3600e3;
const HORIZON = 14;
const FAR = 60;
const WEEK = 7;
const REPOST_MS = 45 * 864e5;
// the sales the organic posts may sell openly (the owner, 21.11), until when (Bucharest): a sale's post never gets a
// slot after its last day
const PROMOS = { 'card-sarbatori': '2026-12-24' };
// a story never goes out more than this after its time, its retries too (a story a day late is the wrong story)
const STORY_LATE_MS = 6 * 3600e3;
// a slot of an 'app' network comes due this long before its time (content-app.js)
const APP_LEAD_MS = 30 * 60e3;
// an item about laser epilation: the reason its entries wait, else '' (content-learn.js required only when asked: it
// needs this file)
const EPIL_HOLD = 'Epilarea laser nu se mai vinde: nu se postează.';
const EPIL_SEQ_HOLD = 'Un cadru al secvenței e despre epilarea laser, care nu se mai vinde: secvența nu se postează.';
const epilHold = (it) => (require('./content-learn').epilItem(it) ? EPIL_HOLD : '');
const MODES = ['app', 'auto'];
const DEFAULTS = {
  on: true,
  // the producer makes new reels and carousels only when switched on (Setări, „Producția de reel-uri”)
  produce: false,
  nets: { tt: false, yt: false, ig: true, fb: true },
  modes: { tt: 'app', yt: 'app', ig: 'app', fb: 'app' },
  startWeek: '2026-11-16',
  warmWeeks: 2,
  quotas: {
    warm: { tt: { reel: 7, slideshow: 1 }, yt: { reel: 7 }, ig: { reel: 5, carousel: 1, story: 21 }, fb: { reel: 5, carousel: 1, story: 21 } },
    // the most a network takes (the owner, 2.12: „să postăm maximum”): TikTok and YouTube 3 reels a day, Instagram and
    // Facebook 2
    full: { tt: { reel: 21, slideshow: 1 }, yt: { reel: 21 }, ig: { reel: 14, carousel: 1, story: 21 }, fb: { reel: 14, carousel: 1, story: 21 } },
  },
  // a network's reel times: the first is its daily one, the others only on days with more (at least 3 hours apart)
  times: { tt: ['20:30', '13:00', '08:30'], yt: ['18:30', '12:30', '08:00'], ig: ['20:00', '13:00'], fb: ['20:00', '13:30'] },
  photoTime: { tt: '16:00', ig: '19:00', fb: '19:30' },
  storyTimes: { ig: ['10:00', '15:00', '21:00'], fb: ['10:00', '15:00', '21:00'] },
};

const dayFmt = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' });
const partsFmt = new Intl.DateTimeFormat('en-US', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
const roDay = (ms) => dayFmt.format(new Date(ms));
// how far Bucharest is ahead of UTC at that moment
function offsetAt(ms) {
  const p = {}; partsFmt.formatToParts(new Date(ms)).forEach((x) => { p[x.type] = Number(x.value); });
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
}
// a Bucharest day and hh:mm as a UTC time (ms)
function atRo(day, hhmm) {
  const [y, m, d] = day.split('-').map(Number), [h, mi] = String(hhmm).split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, mi);
  let t = guess - offsetAt(guess);
  t = guess - offsetAt(t);
  return t;
}
const addDays = (day, n) => { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n, 12)).toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const iso = (ms) => new Date(ms).toISOString();
const isDay = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !Number.isNaN(Date.parse(s + 'T12:00:00Z'));
const dow = (day) => new Date(day + 'T12:00:00Z').getUTCDay();
// the Monday of a Bucharest day, of a moment, the week after
const mondayOf = (day) => addDays(day, -((dow(day) + 6) % 7));
const weekOf = (ms) => mondayOf(roDay(ms));
const weekEnd = (week) => atRo(addDays(week, 7), '00:00');
const weekDays = (week) => [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(week, i));

const okSlot = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(s));
// a network's reel times are at least this many minutes apart (up to 3 a day, never two close together; Setări refuses
// closer ones, the recommended hours keep to it), across midnight too
const GAP_MIN = 180;
const minOf = (hm) => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
const timesClose = (list) => { const t = (list || []).filter(okSlot).map(minOf); return t.some((a, i) => t.some((b, j) => j > i && Math.min(Math.abs(a - b), 1440 - Math.abs(a - b)) < GAP_MIN)); };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function settingsOf(s) {
  s = s || {};
  const nets = {}, modes = {}, quotas = { warm: {}, full: {} }, times = {}, photoTime = {}, storyTimes = {};
  NETS.forEach((n) => { nets[n] = s.nets && typeof s.nets[n] === 'boolean' ? s.nets[n] : DEFAULTS.nets[n]; });
  NETS.forEach((n) => { modes[n] = s.modes && MODES.includes(s.modes[n]) ? s.modes[n] : DEFAULTS.modes[n]; });
  ['warm', 'full'].forEach((w) => NETS.forEach((n) => {
    quotas[w][n] = {};
    QKINDS[n].forEach((k) => {
      const v = s.quotas && s.quotas[w] && s.quotas[w][n] ? Number(s.quotas[w][n][k]) : NaN;
      quotas[w][n][k] = Number.isFinite(v) ? clamp(Math.round(v), 0, QMAX[k] || 7) : DEFAULTS.quotas[w][n][k];
    });
  }));
  NETS.forEach((n) => {
    const t = s.times && Array.isArray(s.times[n]) ? [...new Set(s.times[n].filter(okSlot))].slice(0, 3) : [];
    times[n] = t.length ? t : DEFAULTS.times[n].slice();
  });
  PHOTO_NETS.forEach((n) => { photoTime[n] = s.photoTime && okSlot(s.photoTime[n]) ? s.photoTime[n] : DEFAULTS.photoTime[n]; });
  STORY_NETS.forEach((n) => {
    const t = s.storyTimes && Array.isArray(s.storyTimes[n]) ? [...new Set(s.storyTimes[n].filter(okSlot))].sort().slice(0, 5) : [];
    storyTimes[n] = t.length ? t : DEFAULTS.storyTimes[n].slice();
  });
  const ww = Number(s.warmWeeks);
  // the competitors' names the texts never mention (content.js qa)
  const comp = Array.isArray(s.competitors) ? s.competitors : typeof s.competitors === 'string' ? s.competitors.split(/[,;\n]/) : [];
  const competitors = [...new Set(comp.map((x) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 60)).filter((x) => x.length >= 3))].slice(0, 40);
  // the one-time changes already made to the saved settings (content.js ONCE), by id: when
  const applied = {};
  if (s.applied && typeof s.applied === 'object' && !Array.isArray(s.applied)) Object.keys(s.applied).slice(0, 40).forEach((k) => { if (/^[\w.-]{1,60}$/.test(k) && s.applied[k]) applied[k] = String(s.applied[k]).slice(0, 40); });
  // the story coverage guard (content-story.js) posts nothing unless it is switched on (the owner, 21.11: off by default);
  // the repost of an old reel when a network would have none (plan()) is on unless switched off (Setări)
  // the producer's new reels and carousels: paused unless switched on (Setări)
  return { on: s.on !== false, storyGuard: s.storyGuard === true, storyMode: s.storyMode === 'auto' ? 'auto' : 'app', repost: s.repost !== false, produce: s.produce === true, nets, modes, startWeek: isDay(s.startWeek) ? mondayOf(s.startWeek) : DEFAULTS.startWeek,
    warmWeeks: Number.isFinite(ww) ? clamp(Math.round(ww), 0, 8) : DEFAULTS.warmWeeks, quotas, times, photoTime, storyTimes, competitors, applied };
}
// the owner posts this network himself (Din aplicație); its entries go out without the API
const isApp = (st, net, kind) => (kind === 'story' ? !(st && st.storyMode === 'auto') : !!(st && st.modes && st.modes[net] === 'app'));
// Stories have their own mode (the owner, 21.11: the CTA is a link sticker, which the API can't add): 'app' (the default)
// makes each story sequence one De postat card with its frames and the link to paste; 'auto' posts them by the API.
// a network whose entries can go out: the owner's ('app'), or the API's once it is enabled ('auto')
const live = (st, net, kind) => isApp(st, net, kind) || !!(st && st.nets && st.nets[net]);
// week 1, 2, 3 … from startWeek (a week before it counts as 1), and its quotas
const weekNo = (week, st) => Math.max(1, Math.floor(dayDiff(st.startWeek, week) / 7) + 1);
const quotasFor = (week, st) => (weekNo(week, st) <= st.warmWeeks ? st.quotas.warm : st.quotas.full);
// what a week needs: as many reels as the network that takes most, as many carousels as the network that takes most
const needOf = (q) => ({ reel: Math.max.apply(null, NETS.map((n) => q[n].reel || 0)), carousel: Math.max(q.ig.carousel || 0, q.fb.carousel || 0, q.tt.slideshow || 0),
  story: Math.max(q.ig.story || 0, q.fb.story || 0) });

const netsFor = (kind) => Object.keys(AS[kind] || {});
const kindOn = (it, net) => (AS[it.kind] || {})[net] || it.kind;
const classOf = (kind) => (kind === 'reel' ? 'reel' : kind === 'story' ? 'story' : 'photo');
const timesOf = (st, net, cls) => (cls === 'reel' ? st.times[net] : cls === 'story' ? (st.storyTimes && st.storyTimes[net]) || [] : st.photoTime[net] ? [st.photoTime[net]] : []);
// a slot's time: a reel's by its index, a story's ('s0', 's1' …) by its index, a photo's ('p') the photo time
const slotTime = (st, net, slot) => (slot === 'p' ? st.photoTime[net] : /^s\d+$/.test(String(slot)) ? ((st.storyTimes && st.storyTimes[net]) || [])[Number(String(slot).slice(1))] : st.times[net][slot]);
// an entry that holds its slot (a skipped or missed one gives it back)
const holds = (e) => !!(e && e.at && e.state !== 'skipped' && e.state !== 'missed');
// an entry a re-plan may drop: not started, not tried
const loose = (e) => (e.state === 'planned' || e.state === 'waiting_access') && !(e.tries > 0);
const review = (it) => it.review || 'pending';
// a story sequence: its id, the place in it, how many
const seqOf = (it) => (it && it.kind === 'story' && it.seq && it.seq.id ? it.seq : null);
const follower = (it) => !!(seqOf(it) && Number(seqOf(it).i) > 0);
// the frames a sequence goes out with: the ones not taken out (a frame the producer skipped counts by the one he hands in
// again with its seq), by sequence id
function framesBySeq(items) {
  const m = new Map();
  (items || []).forEach((it) => { const q = seqOf(it); if (!q || it.removed || it.dropped) return; if (!m.has(q.id)) m.set(q.id, []); m.get(q.id).push(it); });
  return m;
}
// a sequence goes out only whole: every place (0 … n-1) has its frame and every frame is ready and approved; else it waits
function wholeSeq(frames) {
  const l = frames || [], n = Math.max(0, ...l.map((x) => Number(x.seq.n) || 0)) || l.length;
  for (let i = 0; i < n; i++) if (!l.some((x) => Number(x.seq.i) === i)) return false;
  return l.length > 0 && l.every((x) => x.state === 'ready' && review(x) === 'approved');
}
const seqReady = (items, id) => wholeSeq(framesBySeq(items).get(id));
// why an item waits for laser epilation (not sold any more, the owner 25.11), else '': its own (epilHold()) or, for a
// story sequence's frame, one of its frames' (the sequence goes only whole, so none of it goes). `seqs`: framesBySeq()
// when already made. → a function of an item
function epilHeld(items, seqs) {
  const m = seqs || framesBySeq(items);
  return (it) => { const own = epilHold(it); if (own) return own; const q = seqOf(it); return q && (m.get(q.id) || []).some((x) => epilHold(x)) ? EPIL_SEQ_HOLD : ''; };
}
// the frame a sequence's frame `i` goes out after on a network: the one before it, past the frames taken off that network
// („Scoate de pe <rețea>”: the story goes there without them), never past its first → { j: its place, e: its entry there }
function prevOn(frames, i, net) {
  const on = (j) => { const m = (frames || []).find((x) => Number(x.seq.i) === j); return m && (m.plan || []).find((e) => e.net === net); };
  let j = Number(i) - 1;
  while (j > 0 && (on(j) || {}).state === 'skipped') j--;
  return { j, e: on(j) };
}
// an item the owner hasn't looked at yet: the re-plan may move it
const movable = (it) => review(it) === 'pending' && !it.reviewedAt;
const byAge = (a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')) || String(a.id).localeCompare(String(b.id));

// who holds what: the times taken per network, the entries per network, class and day, the days of each item
function boardOf(items, skip) {
  const taken = new Set(), load = new Map(), days = new Map(), nets = new Map();
  const add = (m, k, v) => { if (!m.has(k)) m.set(k, new Set()); m.get(k).add(v); };
  (items || []).forEach((it) => (it.plan || []).forEach((e) => {
    if (e === skip || e.follow || e.evergreen) return;
    add(nets, it.id, e.net);
    if (!holds(e)) return;
    const t = Date.parse(e.at), d = roDay(t);
    taken.add(e.net + '|' + t);
    const k = e.net + '|' + classOf(e.kind || kindOn(it, e.net)) + '|' + d;
    load.set(k, (load.get(k) || 0) + 1);
    add(days, it.id, d);
  }));
  return {
    taken, load, days, nets,
    n: (net, cls, d) => load.get(net + '|' + cls + '|' + d) || 0,
    has: (id, d) => !!(days.get(id) && days.get(id).has(d)),
    on: (id, net) => !!(nets.get(id) && nets.get(id).has(net)),
    take(it, e) {
      const t = Date.parse(e.at), d = roDay(t);
      taken.add(e.net + '|' + t); add(nets, it.id, e.net); add(days, it.id, d);
      const k = e.net + '|' + classOf(e.kind) + '|' + d; load.set(k, (load.get(k) || 0) + 1);
    },
    // the free times of a network's class on a day, in the order of the settings (the main time first)
    free(st, net, cls, d, now) {
      const list = timesOf(st, net, cls);
      const room = list.length - (load.get(net + '|' + cls + '|' + d) || 0);
      if (room <= 0) return [];
      return list.map((hm, k) => ({ slot: cls === 'reel' ? k : cls === 'story' ? 's' + k : 'p', t: atRo(d, hm) })).filter((x) => x.t >= now + LEAD_MS && !taken.has(net + '|' + x.t)).slice(0, room);
    },
  };
}

// q spread over 7 days as evenly as it goes (at most cap a day), shifted by `shift` days
function spread(q, cap, shift) {
  const n = Math.min(q, 7 * cap), out = [];
  for (let i = 0; i < 7; i++) { const r = (i + shift) % 7; out.push(Math.floor(((r + 1) * n) / 7) - Math.floor((r * n) / 7)); }
  return out;
}
// the days in the order an item prefers them: its rotation day first, then the nearest ones
const prefOrder = (p) => [0, 1, -1, 2, -2, 3, -3].map((o) => (((p + o) % 7) + 7) % 7);

// Items (left) to days (right, with capacities), the most wanted items first: a maximum matching, each item on the
// day it prefers when the others allow (augmenting paths move an item to its next day to make room).
function assign(cands, prefs, allowed, caps, need) {
  const at = new Map(), on = [[], [], [], [], [], [], []];
  let cap = caps[0];
  const tryIt = (it, seen) => {
    for (const d of prefs(it)) {
      if (seen.has(d) || !allowed(it, d)) continue;
      seen.add(d);
      if (on[d].length < cap[d]) { on[d].push(it); at.set(it, d); return true; }
      for (const o of on[d].slice()) {
        if (tryIt(o, seen)) { on[d].splice(on[d].indexOf(o), 1); on[d].push(it); at.set(it, d); return true; }
      }
    }
    return false;
  };
  for (const c of caps) {
    cap = c;
    for (const it of cands) { if (at.size >= need) break; if (!at.has(it)) tryIt(it, new Set()); }
  }
  return at;
}

// The week's cross-shuffle of the stories (the reels and carousels follow plan()): re-plans the stories of `week` that
// may move, around everything that stays. Changes the items in place; returns { short: { net: { kind: n } } } (what
// the quotas wanted and the items couldn't fill).
function replanWeek(items, week, settings, now) {
  const st = settingsOf(settings), q = quotasFor(week, st);
  const days = weekDays(week);
  // (laser epilation, a sequence with a frame of it: never a slot, its old entries stay where they were and hold none)
  const held = epilHeld(items);
  const all = (items || []).filter((it) => !it.removed && !held(it));
  const mine = all.filter((it) => it.week === week && it.kind === 'story' && it.state === 'ready' && !it.dropped && !it.evergreen && !follower(it)).sort(byAge);
  mine.filter(movable).forEach((it) => { it.plan = (it.plan || []).filter((e) => !loose(e)); });
  const b = boardOf(all);
  const rank = new Map();
  ['reel', 'photo', 'story'].forEach((cls) => mine.filter((it) => classOf(it.kind) === cls).forEach((it, i) => rank.set(it, i)));
  const nStory = mine.filter((it) => it.kind === 'story').length;
  const entries = (it) => (it.plan || []).filter(holds).length;
  const inWeek = (n, kind) => all.reduce((s, it) => s + (it.plan || []).filter((e) => e.net === n && holds(e) && !e.follow && !e.evergreen && (e.kind || kindOn(it, n)) === kind && days.includes(roDay(Date.parse(e.at)))).length, 0);
  // the stories: their own slots, Instagram then Facebook
  const tasks = [];
  STORY_NETS.forEach((n) => tasks.push({ n, kind: 'story' }));
  for (const { n, kind } of tasks) {
    const cls = classOf(kind), j = NETS.indexOf(n);
    const need = (q[n][kind] || 0) - inWeek(n, kind);
    if (need <= 0) continue;
    const cands = mine.filter((it) => kindOn(it, n) === kind && (AS[it.kind] || {})[n] && review(it) !== 'redo' && !b.on(it.id, n))
      .sort((x, y) => entries(x) - entries(y) || (x.kind === kind ? 0 : 1) - (y.kind === kind ? 0 : 1) || rank.get(x) - rank.get(y));
    if (!cands.length) continue;
    const free = days.map((d) => b.free(st, n, cls, d, now).length);
    const ideal = spread(q[n][kind] || 0, timesOf(st, n, cls).length, 2 * j);
    const target = days.map((d, i) => Math.max(0, Math.min(free[i], ideal[i] - b.n(n, cls, d))));
    // the rotation day: reels two days apart per network; a photo on the day its network's spread gives it
    // a story: in the order handed in, spread over the week, the same day on both networks
    // a story with its own day (it.day, set with move: the owner, 23.11, one sequence a day, on the days he wants) prefers it
    const pref = (it) => prefOrder(cls === 'reel' ? (rank.get(it) + 2 * j) % 7 : cls === 'story' ? (days.includes(it.day) ? days.indexOf(it.day) : Math.min(6, Math.floor((rank.get(it) * 7) / Math.max(7, nStory))))
      : (((6 - 2 * j + rank.get(it)) % 7) + 7) % 7);
    const at = assign(cands, pref, (it, i) => free[i] > 0 && (cls === 'story' || !b.has(it.id, days[i])), [target, free], need);
    // the times: per day, the main time first, the items in their order
    const perDay = [[], [], [], [], [], [], []];
    at.forEach((i, it) => perDay[i].push(it));
    perDay.forEach((list, i) => {
      const times = b.free(st, n, cls, days[i], now);
      list.sort((x, y) => rank.get(x) - rank.get(y)).forEach((it, k) => {
        const s = times[k]; if (!s) return;
        const e = { net: n, kind, slot: s.slot, at: iso(s.t), state: live(st, n, kind) ? 'planned' : 'waiting_access' };
        it.plan = (it.plan || []).concat(e);
        b.take(it, e);
      });
    });
  }
  mine.forEach((it) => { it.plan = (it.plan || []).slice().sort((x, y) => String(x.at).localeCompare(String(y.at)) || NETS.indexOf(x.net) - NETS.indexOf(y.net)); });
  syncSeq(all, now);
  const short = {};
  STORY_NETS.forEach((n) => { const left = (q[n].story || 0) - inWeek(n, 'story'); if (left > 0) short[n] = { story: left }; });
  return { short };
}

// The sequences' followers on their first's entries: on each network the first is on, at its time plus i seconds, in
// the same state while neither has started; a network the first left is left by the ones not started. In place.
function syncSeq(items, now) {
  const t = now || Date.now();
  const heads = new Map(), members = new Map();
  (items || []).forEach((it) => {
    const q = seqOf(it); if (!q || it.removed || it.dropped) return;
    if (Number(q.i) === 0) heads.set(q.id, it); else { if (!members.has(q.id)) members.set(q.id, []); members.get(q.id).push(it); }
  });
  let n = 0;
  members.forEach((list, id) => {
    const h = heads.get(id), frames = (h ? [h] : []).concat(list);
    // in order: the frame before is settled first (a frame waits for it, below)
    list.sort((a, b) => Number(a.seq.i) - Number(b.seq.i)).forEach((m) => {
      const i = Number(m.seq.i) || 0;
      const hp = h ? (h.plan || []) : [];
      m.plan = (m.plan || []).filter((fe) => { const keep = !loose(fe) || hp.some((e) => e.net === fe.net); if (!keep) n++; return keep; });
      hp.forEach((e) => {
        let fe = m.plan.find((x) => x.net === e.net);
        const at = iso(Date.parse(e.at) + i * 1000);
        // the first posted or being posted: the follower is due now (it waits for the one before it, due())
        const state = e.state === 'posted' || e.state === 'posting' ? 'planned' : e.state === 'error' ? 'planned' : e.state === 'todo' ? 'planned' : e.state;
        if (!fe) { m.plan.push({ net: e.net, kind: e.kind, slot: e.slot, at, state, follow: true }); n++; return; }
        if (!loose(fe)) return;
        // its first went out long ago and it never followed (it failed, the clock stopped): it doesn't go out alone, late.
        // Late from its time or from when the frame before it went out there (one that went on a later try: the frames
        // after it follow it); while that frame is still on its way (tried again, posting), it waits for it
        if ((e.state === 'posted' || e.state === 'error') && !(fe.tries > 0)) {
          const pe = prevOn(frames, i, e.net).e;
          const from = Math.max(Date.parse(at), pe && pe.state === 'posted' ? Date.parse(pe.postedAt) || 0 : 0);
          if (!(pe && (pe.state === 'planned' || pe.state === 'posting')) && from < t - STALE_MS) { fe.state = 'missed'; fe.missedAt = iso(t); n++; return; }
        }
        if (fe.at !== at || fe.state !== state || !fe.follow) { Object.assign(fe, { at, state, slot: e.slot, follow: true }); n++; }
      });
    });
  });
  return n;
}

// every week from the current one that has stories, re-planned (a change of quotas, times or networks)
function replanFrom(items, settings, now) {
  const from = weekOf(now);
  const weeks = [...new Set((items || []).filter((it) => it.kind === 'story' && it.week && it.week >= from && !it.removed && !it.dropped).map((it) => it.week))].sort();
  weeks.forEach((w) => replanWeek(items, w, settings, now));
  return weeks;
}

// a change of times: the stories not started yet keep their day and move to the new time of their slot (the reels and
// carousels take the new times with plan())
function retime(items, settings, now) {
  const st = settingsOf(settings);
  let n = 0;
  (items || []).forEach((it) => (it.plan || []).forEach((e) => {
    if (classOf(e.kind || kindOn(it, e.net)) !== 'story') return;
    if (e.follow || !loose(e) || !holds(e) || e.slot == null || Date.parse(e.at) < now + LEAD_MS) return;
    const hm = slotTime(st, e.net, e.slot);
    if (!hm) return;
    const t = atRo(roDay(Date.parse(e.at)), hm);
    if (t === Date.parse(e.at) || t < now + LEAD_MS) return;
    const b = boardOf(items, e);
    if (b.taken.has(e.net + '|' + t)) return;
    e.at = iso(t); n++;
  }));
  return n;
}

// Keeps the plans right as time passes and settings change; changes `items` in place, returns how many entries moved.
function reflow(items, settings, now) {
  const st = settingsOf(settings);
  const held = epilHeld(items);
  let n = 0;
  (items || []).forEach((it) => (it.plan || []).forEach((e) => {
    const story = classOf(e.kind || kindOn(it, e.net)) === 'story';
    if (story && e.state === 'waiting_access' && live(st, e.net, e.kind)) { e.state = 'planned'; n++; }
    else if (story && e.state === 'planned' && !live(st, e.net, e.kind)) { e.state = 'waiting_access'; n++; }
    // De postat that the owner never posted: gone with its slot's week (the switch on or off); a reel's goes back to the
    // plan below (its network gets it again on a day to come)
    else if (e.state === 'todo' && now >= weekEnd(weekOf(Date.parse(e.at)))) { e.state = 'missed'; e.missedAt = iso(now); n++; }
    // a De postat card of laser epilation (made before 2.12; a frame of a sequence with one of it): out of De postat, it
    // waits with its reason (epilHeld())
    else if (e.state === 'todo' && held(it)) { e.state = 'planned'; delete e.todoAt; delete e.toldAt; delete e.snoozeUntil; n++; }
    // a reel or carousel of it waits where it was (plan() never moves it, nor counts it on its day): missed when its
    // slot's week ends
    else if (!story && (e.state === 'planned' || e.state === 'waiting_access') && held(it) && e.at && now >= weekEnd(weekOf(Date.parse(e.at)))) { e.state = 'missed'; e.missedAt = iso(now); n++; }
  }));
  // the reels and carousels: the continuous plan, the switch on or off (the calendar stays right while it is off)
  n += plan(items, st, now);
  if (!st.on) return n;
  const stale = [];
  (items || []).forEach((it) => (it.plan || []).forEach((e) => {
    if (classOf(e.kind || kindOn(it, e.net)) !== 'story') return;
    if (e.state === 'planned' && !(e.tries > 0) && Date.parse(e.at) < now - STALE_MS) stale.push({ it, e });
    // a story tried and still not out 6 hours after its time never goes (due()): missed, the frames after it with it
    else if (e.state === 'planned' && e.tries > 0 && classOf(e.kind || kindOn(it, e.net)) === 'story' && Date.parse(e.at) < now - STORY_LATE_MS) { e.state = 'missed'; e.missedAt = iso(now); n++; }
  }));
  stale.sort((x, y) => Date.parse(x.e.at) - Date.parse(y.e.at));
  // a sequence's follower moves with its first (syncSeq below), never on its own
  for (let k = stale.length - 1; k >= 0; k--) if (stale[k].e.follow) stale.splice(k, 1);
  for (const { it, e } of stale) {
    const week = it.week || weekOf(Date.parse(e.at));
    if (review(it) !== 'approved' || it.removed || it.dropped || it.state !== 'ready' || held(it)) {
      if (now >= weekEnd(week)) { e.state = 'missed'; n++; }
      continue;
    }
    const to = nextSlot(items, it, e, st, now, roDay(now));
    if (to) { e.at = iso(to.t); e.slot = to.slot; e.moved = (e.moved || 0) + 1; }
    else e.state = 'missed';
    n++;
  }
  n += syncSeq(items, now);
  return n;
}
// The next free slot of an entry's network within its item's week, from the day `from` (a Bucharest day), never on a
// day the item is already on another network: { slot, t } or null. Changes nothing.
function nextSlot(items, it, e, settings, now, from) {
  const st = settingsOf(settings);
  const week = it.week || weekOf(Date.parse(e.at));
  const b = boardOf(items, e), cls = classOf(e.kind || kindOn(it, e.net));
  for (const d of weekDays(week)) {
    if (d < from || d < roDay(now) || (cls !== 'story' && b.has(it.id, d))) continue;
    const f = b.free(st, e.net, cls, d, now);
    if (f.length) return f[0];
  }
  return null;
}

// ---------------------------------------------------------------- the continuous plan of the reels and carousels (2.12)
// Every approved reel goes once on every network it can still go to, the earliest days first, whatever its week; it is
// re-planned on every change (content.js) and on the clock (reflow). The rules:
//  - Never moved: what is out (posted), on its way (posting), De postat (todo), failed (error), taken off a network
//    (skipped), anything tried, and an approved entry due within the next 2 hours or up to 75 minutes late (the poster
//    still takes it). Everything else is free to move; a past slot that never went out is freed and filled again.
//  - Each reel once per network, never one reel on two networks the same day, one reel a day per network; two or
//    three only at the times the network's weekly quota asks for (the owner, 2.12, „să postăm maximum”: TikTok and
//    YouTube 21, three every day; Instagram and Facebook 14, two every day), and only when the approved reels are more
//    than the 14 days hold: its second time on every day first, then its third (the days stay even). A network's times
//    are taken one by one (a day with its 13:00 post already fixed still gets its 20:30 one), never one time twice.
//  - Laser epilation (epilHeld()) never gets a slot: its items are left out, their old entries stay where they were
//    (with the reason, on the page) and hold no network's day.
//  - A network with a week of approved reels or more gets one every day at its first time. With fewer (N), they are
//    spread over a week, the days ceil(7k/N) apart in some turn (3 reels: days 0, 3, 5 or 0, 2, 4 …), so its gaps are
//    never longer than ceil(7/N) days (from its last post too). Among its first days and those spreads, each network
//    takes the one that (in this order) never needs more reels a day than there are, keeps its gaps that short, leaves
//    the fewest days of the coming week with nothing anywhere, starts no sooner than 7/N days after its last post
//    (a wish: it starts earlier only to fill a day that would be empty), puts the most of its posts in the coming week,
//    and evens out the week (the least sum of the squares of the posts a day: the networks skip different days), then
//    starts the soonest. That spread, a "run" (`run: '<first day>/<how many>'` on its entries), is kept while nothing
//    changes: posts going out as planned move nothing; an approval, a deletion, a skip, a failure, a missed post or one
//    posted now changes a run, and then the whole future is planned again. A day he skipped on a network („Sari
//    peste”) stays empty there, and that item goes out another day.
//  - The reels go to the days by a matching (augmenting paths) per day: a kept run keeps its reels, then a reel that
//    would no longer fit in the days left, then the oldest approved.
//  - Pending reels (waiting for his look) take the free days after the approved ones: tentative, never posted (due and
//    appDue take only approved ones), and they give way to an approved reel at every re-plan.
//  - Carousels: the earliest free photo time, at most the weekly quota (1 a week: 7 days apart), one network a day;
//    up to two days later when that day has no reel on the network (its posts spread over the week).
//  - Repost, the last resort (settings.repost, on by default): a network that has no approved reel left to post and
//    whose next slot within 24 hours would be empty reposts the best approved reel it posted 45 days ago or more; the
//    old post goes to `it.reposts` with its numbers. A repost still planned is undone at every run and made again if
//    still needed (so it gives way to an approved reel at once); one he takes off a network („Sari peste”: its skip
//    stays on the old post, with its reason) is never offered there again.
//  - The producer's pause (settings.produce off) changes nothing here: what is approved is planned and posted.
// Changes `items` in place; returns how many items changed (0: nothing moved, nothing to write).
const FEED = ['reel', 'carousel', 'slideshow'];
const isFeed = (it) => !!it && FEED.includes(it.kind) && !it.evergreen;
const feedable = (it) => isFeed(it) && !it.removed && !it.dropped && it.state === 'ready';
const promoEnd = (it) => (it && it.promo && PROMOS[it.promo]) || '';
const promoOk = (it, d) => !promoEnd(it) || d <= promoEnd(it);
const dayOf = (e) => roDay(Date.parse(e.at));
const stamp = (it, ...k) => k.map((x) => String(it[x] || '')).find(Boolean) || '';
// the order reels go out in: the first approved first; pending ones in the order they were handed in
const byApproval = (a, b) => stamp(a, 'approvedAt', 'reviewedAt', 'readyAt', 'createdAt').localeCompare(stamp(b, 'approvedAt', 'reviewedAt', 'readyAt', 'createdAt')) || byAge(a, b);
const byReady = (a, b) => stamp(a, 'readyAt', 'createdAt').localeCompare(stamp(b, 'readyAt', 'createdAt')) || byAge(a, b);
// a post's weight (content-learn.js): views + 5 saves + 5 shares + 3 comments
const weight = (s) => (s ? (s.views || 0) + 5 * (s.saves || 0) + 5 * (s.shares || 0) + 3 * (s.comments || 0) : 0);
// an entry that stays where it is
function kept(it, e, now) {
  if (['posted', 'posting', 'todo', 'error', 'skipped'].includes(e.state) || e.tries > 0) return true;
  if (e.state !== 'planned') return false;
  const t = Date.parse(e.at);
  return feedable(it) && review(it) === 'approved' && t >= now - STALE_MS && t <= now + FREEZE_MS;
}
// a repost not out yet is undone: the old post comes back with its numbers; one he took off a network („Sari peste”)
// is never offered there again, and its skip (the day, the reason) stays on the old post
function unrepost(it, e) {
  it.plan = it.plan.filter((x) => x !== e);
  const list = it.reposts || [];
  let i = list.length - 1;
  while (i >= 0 && !(list[i].net === e.net && list[i].state === 'posted')) i--;
  if (i < 0) return;
  const r = Object.assign({}, list[i]);
  list.splice(i, 1);
  if (!list.length) delete it.reposts;
  if (r.stats) { it.stats = it.stats || {}; it.stats[e.net] = r.stats; }
  if (r.snaps) { it.snaps = it.snaps || {}; it.snaps[e.net] = r.snaps; }
  delete r.stats; delete r.snaps;
  const skips = e.skips || [];
  if (e.state === 'skipped' || skips.length) r.noRepost = true;
  if (skips.length) r.skips = (r.skips || []).concat(skips).slice(-6);
  it.plan.push(r);
}
// a short stock's spreads over a week: the days ceil(7k/N) apart (3 reels: 0, 3, 5) and the same gaps turned around (0,
// 2, 4 and 0, 2, 5), so the networks can take turns and still start on their first days
function shapes(N) {
  const gaps = [];
  for (let k = 0; k < N; k++) gaps.push(Math.ceil((WEEK * (k + 1)) / N) - Math.ceil((WEEK * k) / N));
  const out = [], seen = new Set();
  for (let r = 0; r < N; r++) {
    const offs = [0];
    for (let k = 0; k < N - 1; k++) offs.push(offs[k] + gaps[(r + k) % N]);
    if (!seen.has(offs.join())) { seen.add(offs.join()); out.push(offs); }
  }
  return out;
}
// how many more reels than one a network may post on a day by its weekly quota (its second times): TikTok 14 a week,
// one more every day; YouTube 10, one more on 3 days
function extra(st, net, d) {
  const k = (st.times[net] || []).length;
  if (k < 2) return 0;
  const x = Math.min(((quotasFor(mondayOf(d), st)[net] || {}).reel || 0) - WEEK, WEEK * (k - 1));
  return x > 0 ? spread(x, k - 1, 2 * NETS.indexOf(net))[(dow(d) + 6) % 7] : 0;
}
const posKey = (p) => p.day + '#' + p.slot;

function plan(items, settings, now) {
  const st = settingsOf(settings), list = items || [], today = roDay(now), q = quotasFor(weekOf(now), st);
  // (laser epilation: left out whole, its entries as they are)
  const held = epilHeld(list);
  const feed = list.filter((it) => isFeed(it) && Array.isArray(it.plan) && !held(it));
  const snap = (it) => JSON.stringify([it.plan, it.reposts || null]);
  const before = new Map(feed.map((it) => [it, snap(it)]));
  // 1. the days he skipped („Sari peste”, today or later), read first (a repost's too, before it is undone); a repost not
  //    out yet goes back (made again below when still needed); the loose entries leave the plan, kept for reuse (an
  //    entry keeps its history: the skips, the holds)
  const pool = new Map(), skipped = [];
  feed.forEach((it) => {
    it.plan.forEach((e) => (e.skips || []).forEach((x) => { const d = roDay(Date.parse(x.at)); if (d >= today) skipped.push({ it, n: e.net, d, reel: classOf(e.kind || kindOn(it, e.net)) === 'reel' }); }));
    it.plan.filter((e) => e.repost && (e.state === 'skipped' || !kept(it, e, now))).forEach((e) => unrepost(it, e));
    const keep = [];
    it.plan.forEach((e) => {
      if (kept(it, e, now)) keep.push(e);
      else if (feedable(it) && ['approved', 'pending'].includes(review(it)) && !pool.has(it.id + '|' + e.net)) pool.set(it.id + '|' + e.net, e);
    });
    it.plan = keep;
  });
  // 2. what stays: who is where, which days and times each network has, the posts per day (the reels)
  const has = new Set(), used = new Set(), load = new Map();
  const taken = { reel: {}, photo: {} }, last = { reel: {}, photo: {} }, keptOn = {}, slots = {}, skipDay = {};
  NETS.forEach((n) => { taken.reel[n] = new Map(); taken.photo[n] = new Map(); keptOn[n] = []; slots[n] = new Set(); skipDay[n] = new Set(); });
  feed.forEach((it) => it.plan.forEach((e) => {
    has.add(it.id + '|' + e.net);
    if (!holds(e) || !taken.reel[e.net]) return;
    const d = dayOf(e), cls = classOf(e.kind || kindOn(it, e.net)) === 'reel' ? 'reel' : 'photo';
    used.add(it.id + '|' + d);
    taken[cls][e.net].set(d, (taken[cls][e.net].get(d) || 0) + 1);
    if (!last[cls][e.net] || d > last[cls][e.net]) last[cls][e.net] = d;
    if (cls !== 'reel') return;
    load.set(d, (load.get(d) || 0) + 1);
    keptOn[e.net].push({ it, e });
    // the time it holds: by its slot, and by the clock (times changed since)
    slots[e.net].add(d + '#' + (e.slot || 0));
    if (d >= today) (st.times[e.net] || []).forEach((hm, s) => { if (atRo(d, hm) === Date.parse(e.at)) slots[e.net].add(d + '#' + s); });
  }));
  // a day he skipped stays so: that item goes nowhere that day, and no other reel takes that network's day
  skipped.forEach(({ it, n, d, reel }) => { used.add(it.id + '|' + d); if (reel && skipDay[n]) skipDay[n].add(d); });
  const timeOf = (n, slot) => (slot === 'p' ? st.photoTime[n] : st.times[n][slot]);
  const ok = (n, slot, d) => !!timeOf(n, slot) && atRo(d, timeOf(n, slot)) >= now + LEAD_MS;
  const nTimes = (n) => (st.times[n] || []).length;
  const loadOf = (n, d) => taken.reel[n].get(d) || 0;
  // the reels a network may post on a day (its quota's times), a day with nothing on it, a time free and ahead
  const capOf = (n, d) => Math.min(nTimes(n), 1 + extra(st, n, d));
  const vacant = (n, d) => !loadOf(n, d) && !skipDay[n].has(d);
  const can = (n, d, s) => !!timeOf(n, s) && !slots[n].has(d + '#' + s) && !skipDay[n].has(d) && ok(n, s, d);
  // the first day a network can still take a reel: room left by its quota and a time free
  const firstDay = (n, from) => {
    for (let i = 0; i < FAR; i++) {
      const d = addDays(from, i);
      if (skipDay[n].has(d) || loadOf(n, d) >= capOf(n, d)) continue;
      for (let s = 0; s < nTimes(n); s++) if (can(n, d, s)) return d;
    }
    return '';
  };
  // an entry put on a day (an old one reused: its day and time follow, the rest of its story stays)
  const place = (it, n, d, slot, run) => {
    const k = it.id + '|' + n, cls = slot === 'p' ? 'photo' : 'reel';
    const at = iso(atRo(d, timeOf(n, slot))), kind = kindOn(it, n);
    let e = pool.get(k);
    pool.delete(k);
    if (!e) e = { net: n, kind, slot, at, state: 'planned' };
    else {
      const set = (x, v) => { if (e[x] !== v) e[x] = v; };
      set('net', n); set('kind', kind); set('slot', slot); set('at', at); set('state', 'planned');
      ['missedAt', 'todoAt', 'toldAt', 'snoozeUntil', 'remindedAt', 'snoozes', 'retryAt', 'lock', 'startedAt', 'repost'].forEach((x) => { if (x in e) delete e[x]; });
    }
    if (run) { if (e.run !== run) e.run = run; } else if ('run' in e) delete e.run;
    it.plan.push(e);
    used.add(it.id + '|' + d);
    taken[cls][n].set(d, (taken[cls][n].get(d) || 0) + 1);
    if (cls === 'reel') slots[n].add(d + '#' + slot);
    return e;
  };
  // the days a run takes. N of 7 or more: a reel every free day from B at the first time; more than the 14 days hold:
  // the other times the quota asks for (a day whose 13:00 post is already fixed gets its 20:30 one too), then the days
  // after. Fewer: B plus the spread's offsets. A day the network has something else on moves the post to the next free
  // day. → { pos: [{ day, slot }], two: the run takes more than one a day }
  const runDays = (n, B, N, block, offs) => {
    const out = [], free = (d) => !block.has(d);
    if (N < WEEK) {
      let prev = '';
      (offs || shapes(N)[0]).forEach((o) => {
        let d = addDays(B, o);
        if (prev && d <= prev) d = addDays(prev, 1);
        for (let g = 0; !free(d) && g < FAR; g++) d = addDays(d, 1);
        out.push({ day: d, slot: 0 });
        prev = d;
      });
      return { pos: out, two: false };
    }
    const at = new Set(), per = new Map();
    const put = (d, s) => { out.push({ day: d, slot: s }); at.add(d + '#' + s); per.set(d, (per.get(d) || 0) + 1); };
    for (let i = 0; i < HORIZON && out.length < N; i++) { const d = addDays(B, i); if (free(d) && can(n, d, 0)) put(d, 0); }
    const two = out.length < N && nTimes(n) > 1;
    // time by time over the days (its first time on the days a fixed post kept it from, then its second time on every
    // day, then its third): the posts a day stay even
    if (two) {
      for (let s = 0; s < nTimes(n) && out.length < N; s++) {
        for (let i = 0; i < HORIZON && out.length < N; i++) {
          const d = addDays(B, i);
          if (loadOf(n, d) + (per.get(d) || 0) < capOf(n, d) && !at.has(d + '#' + s) && can(n, d, s)) put(d, s);
        }
      }
    }
    for (let d = addDays(B, HORIZON), g = 0; out.length < N && g < 4 * FAR; d = addDays(d, 1), g++) if (free(d) && can(n, d, 0)) put(d, 0);
    return { pos: out.sort((a, b) => a.day.localeCompare(b.day) || a.slot - b.slot), two };
  };

  // 3. the reels: per network the approved ones it still needs, and its run
  const reelNets = NETS.filter((n) => live(st, n, 'reel') && ((q[n] || {}).reel || 0) > 0 && nTimes(n));
  const approved = feed.filter((it) => feedable(it) && it.kind === 'reel' && review(it) === 'approved').sort(byApproval);
  const first = {}, stock = {}, runs = {};
  const none = () => ({ tag: '', pos: [], fixed: new Map(), two: false });
  reelNets.forEach((n) => {
    first[n] = firstDay(n, today);
    stock[n] = first[n] ? approved.filter((it) => !has.has(it.id + '|' + n) && promoOk(it, first[n])) : [];
  });
  // a run kept while nothing changed: every approved reel the network still needs is planned in it (with the ones of it
  // out already, as many as it was made for), each still at a free time of a valid day of its own, never more on a day
  // than the run allows (one; its quota's times in a run made for more than one a day)
  const keptRun = (n) => {
    const S = stock[n];
    if (!S.length) return none();
    const mine = S.map((it) => ({ it, e: pool.get(it.id + '|' + n) }));
    if (mine.some((x) => !x.e || x.e.state !== 'planned' || !x.e.run)) return null;
    const tags = new Set(mine.map((x) => x.e.run));
    const m = tags.size === 1 ? /^(\d{4}-\d{2}-\d{2})\/(\d+)$/.exec([...tags][0]) : null;
    if (!m) return null;
    const tag = m[0], mates = keptOn[n].filter(({ e }) => e.run === tag);
    if (mates.length + S.length !== Number(m[2])) return null;
    const pos = [], fixed = new Map(), per = new Map();
    for (const { it, e } of mine) {
      const p = { day: dayOf(e), slot: e.slot || 0 };
      if (fixed.has(posKey(p)) || !can(n, p.day, p.slot) || used.has(it.id + '|' + p.day) || !promoOk(it, p.day)) return null;
      fixed.set(posKey(p), it);
      pos.push(p);
      per.set(p.day, (per.get(p.day) || 0) + 1);
    }
    const two = pos.some((p) => p.slot > 0) || mates.some(({ e }) => (e.slot || 0) > 0);
    for (const [d, c] of per) if (loadOf(n, d) + c > (two ? capOf(n, d) : 1)) return null;
    return { tag, pos: pos.sort((a, b) => a.day.localeCompare(b.day) || a.slot - b.slot), fixed, two };
  };
  // a new run, from the first free day. A short one (fewer than 7) takes, among its first days of the coming week and
  // its spreads, the best by the score in the header: [more reels a day than there are, gaps longer than 7/N, days of
  // the week with nothing anywhere, days sooner than 7/N after its last post, - its posts in the week, the sum of the
  // squares of the posts a day, its first day, its spread]
  const reels = new Set();
  reelNets.forEach((n) => stock[n].forEach((it) => reels.add(it)));
  // the coming week: from the first day a network can still post (tomorrow, once today's times are gone)
  const w0 = reelNets.map((n) => first[n]).filter(Boolean).sort()[0] || today;
  const week = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(w0, i)), inWeek = new Set(week);
  const less = (a, b) => { const k = a.findIndex((v, j) => v !== b[j]); return k >= 0 && a[k] < b[k]; };
  const newRun = (n) => {
    const S = stock[n], N = S.length;
    if (!N) return none();
    const block = new Set([...taken.reel[n].keys(), ...skipDay[n]]), lo = first[n];
    if (N >= WEEK) { const r = runDays(n, lo, N, block); return { tag: lo + '/' + N, pos: r.pos, fixed: new Map(), two: r.two }; }
    const span = Math.ceil(WEEK / N), was = last.reel[n] || '';
    const want = was ? addDays(was, Math.floor(WEEK / N)) : lo, prev = was && was >= addDays(lo, -1) ? was : addDays(lo, -1);
    let best = null;
    for (let i = 0; i < WEEK; i++) {
      const B = addDays(lo, i);
      if (!vacant(n, B) || !can(n, B, 0)) continue;
      const close = Math.max(0, dayDiff(B, want));
      shapes(N).forEach((offs, r) => {
        const pos = runDays(n, B, N, block, offs).pos, mine = new Set(pos.map((p) => p.day));
        const over = pos.reduce((s, p) => s + Math.max(0, (load.get(p.day) || 0) + 1 - reels.size), 0);
        let long = 0, p0 = prev;
        pos.forEach((p) => { long += Math.max(0, dayDiff(p0, p.day) - span); p0 = p.day; });
        const empty = week.filter((d) => !(load.get(d) || mine.has(d))).length;
        const posts = pos.filter((p) => inWeek.has(p.day)).length;
        const sq = week.reduce((s, d) => { const v = (load.get(d) || 0) + (mine.has(d) ? 1 : 0); return s + v * v; }, 0);
        const score = [over, long, empty, close, -posts, sq, i, r];
        if (!best || less(score, best.score)) best = { B, pos, score };
      });
    }
    return best ? { tag: best.B + '/' + N, pos: best.pos, fixed: new Map(), two: false } : none();
  };
  // nothing changed on any network: every run stays; a change anywhere: the whole future is planned again
  const addLoad = (r) => r.pos.forEach((p) => load.set(p.day, (load.get(p.day) || 0) + 1));
  const keep = reelNets.map((n) => keptRun(n));
  if (keep.every(Boolean)) reelNets.forEach((n, i) => { runs[n] = keep[i]; addLoad(runs[n]); });
  else reelNets.forEach((n) => { runs[n] = newRun(n); addLoad(runs[n]); });

  // 4. which reel on which day: a kept run keeps its reels, the open days by a matching per day
  const onNet = new Set(), at = new Map();
  const assign = (n, p, it) => { at.set(n + '|' + posKey(p), it); onNet.add(it.id + '|' + n); used.add(it.id + '|' + p.day); };
  reelNets.forEach((n) => runs[n].pos.forEach((p) => {
    const it = runs[n].fixed.get(posKey(p));
    if (it && !used.has(it.id + '|' + p.day) && !onNet.has(it.id + '|' + n)) assign(n, p, it);
  }));
  const open = [], byDay = new Map();
  reelNets.forEach((n) => runs[n].pos.forEach((p) => {
    if (at.has(n + '|' + posKey(p))) return;
    open.push({ n, p });
    if (!byDay.has(p.day)) byDay.set(p.day, []);
    byDay.get(p.day).push({ n, p });
  }));
  const days = [...byDay.keys()].sort();
  // the days left with open posts from each day on, per set of networks (a bit mask): counted once, not per reel
  const dayIdx = new Map(days.map((d, i) => [d, i])), bit = (n) => 1 << NETS.indexOf(n);
  const onDay = days.map(() => 0);
  open.forEach((x) => { onDay[dayIdx.get(x.p.day)] |= bit(x.n); });
  const leftOf = [];
  for (let m = 0; m < 1 << NETS.length; m++) {
    const a = new Array(days.length + 1).fill(0);
    for (let i = days.length - 1; i >= 0; i--) a[i] = a[i + 1] + (onDay[i] & m ? 1 : 0);
    leftOf.push(a);
  }
  const inStock = {};
  reelNets.forEach((n) => { inStock[n] = new Set(stock[n]); });
  // where each loose entry was (its day and time), read once
  const wasAt = new Map();
  pool.forEach((e, k) => { if (e.state === 'planned' && e.at) wasAt.set(k, dayOf(e) + '#' + (e.slot || 0)); });
  for (const d of days) {
    // (every network's first time of the day before anyone's second: a second or third TikTok / YouTube post never takes the
    // last reel another network could still have that day)
    const P = byDay.get(d).slice().sort((a, b) => a.p.slot - b.p.slot || NETS.indexOf(a.n) - NETS.indexOf(b.n));
    // a reel that would no longer fit: it still needs as many networks as there are days left with open posts on them
    const later = (it) => {
      let m = 0, k = 0;
      reelNets.forEach((n) => { if (inStock[n].has(it) && !onNet.has(it.id + '|' + n)) { m |= bit(n); k++; } });
      return k >= leftOf[m][dayIdx.get(d)];
    };
    const cands = P.map(({ n, p }) => {
      const c = stock[n].filter((it) => !onNet.has(it.id + '|' + n) && !used.has(it.id + '|' + d) && promoOk(it, d));
      const was = (it) => wasAt.get(it.id + '|' + n) === posKey(p);
      const rank = new Map(c.map((it, i) => [it, (was(it) ? 0 : later(it) ? 1 : 2) * 1e4 + i]));
      return c.sort((a, b) => rank.get(a) - rank.get(b));
    });
    // each post its first choice still free, then augmenting paths only for the ones left empty (a choice gives way only
    // when that seats one more)
    const holder = new Map(), pick = new Array(P.length).fill(null);
    const tryIt = (i, seen) => {
      for (const it of cands[i]) {
        if (seen.has(it)) continue;
        seen.add(it);
        const o = holder.get(it);
        if (o == null || tryIt(o, seen)) { holder.set(it, i); pick[i] = it; return true; }
      }
      return false;
    };
    P.forEach((x, i) => { const it = cands[i].find((c) => !holder.has(c)); if (it) { holder.set(it, i); pick[i] = it; } });
    P.forEach((x, i) => { if (!pick[i]) tryIt(i, new Set()); });
    P.forEach(({ n, p }, i) => { if (pick[i]) assign(n, p, pick[i]); });
  }
  // what the matching couldn't seat: the first free day after its run (a free time of it, as many a day as the run
  // allows), never with itself on another network
  reelNets.forEach((n) => {
    const r = runs[n], keys = new Set(r.pos.map(posKey)), per = new Map();
    r.pos.forEach((p) => per.set(p.day, (per.get(p.day) || 0) + 1));
    const times = r.two ? [...Array(nTimes(n)).keys()] : [0];
    stock[n].forEach((it) => {
      if (onNet.has(it.id + '|' + n)) return;
      const from = r.pos.length ? addDays(r.pos[r.pos.length - 1].day, 1) : first[n];
      for (let i = 0; i < FAR; i++) {
        const d = addDays(from, i);
        if (used.has(it.id + '|' + d) || !promoOk(it, d) || loadOf(n, d) + (per.get(d) || 0) >= (r.two ? capOf(n, d) : 1)) continue;
        const s = times.find((x) => !keys.has(d + '#' + x) && can(n, d, x));
        if (s == null) continue;
        const p = { day: d, slot: s };
        r.pos.push(p); keys.add(posKey(p)); per.set(d, (per.get(d) || 0) + 1); assign(n, p, it);
        break;
      }
    });
  });
  reelNets.forEach((n) => runs[n].pos.forEach((p) => { const it = at.get(n + '|' + posKey(p)); if (it) place(it, n, p.day, p.slot, runs[n].tag); }));

  // 5. the last resort: a network with no approved reel left and nothing within 24 hours reposts its best reel posted
  //    there 45 days ago or more (never one he took off there)
  if (st.repost) reelNets.forEach((n) => {
    if (stock[n].length) return;
    [today, addDays(today, 1)].forEach((d) => {
      const t = atRo(d, st.times[n][0]);
      if (t < now + LEAD_MS || t > now + 864e5 || !vacant(n, d)) return;
      const cands = approved.map((it) => ({ it, e: it.plan.find((e) => e.net === n && e.state === 'posted') }))
        .filter(({ it, e }) => e && !e.noRepost && Date.parse(e.postedAt || e.at) <= now - REPOST_MS && !used.has(it.id + '|' + d) && promoOk(it, d))
        .sort((a, b) => weight((b.it.stats || {})[n]) - weight((a.it.stats || {})[n]) || String(a.e.postedAt || a.e.at).localeCompare(String(b.e.postedAt || b.e.at)) || String(a.it.id).localeCompare(String(b.it.id)));
      if (!cands.length) return;
      const { it, e } = cands[0];
      const rec = Object.assign({}, e);
      if (it.stats && it.stats[n]) { rec.stats = it.stats[n]; delete it.stats[n]; }
      if (it.snaps && it.snaps[n]) { rec.snaps = it.snaps[n]; delete it.snaps[n]; }
      it.reposts = (it.reposts || []).concat(rec);
      it.plan = it.plan.filter((x) => x !== e);
      place(it, n, d, 0, '').repost = true;
    });
  });

  // 6. the pending reels: after the approved ones, a day each, in the order they were handed in (as they would follow)
  const after = {};
  reelNets.forEach((n) => {
    const lastDay = [...taken.reel[n].keys(), ...skipDay[n]].sort().pop();
    after[n] = first[n] && lastDay && addDays(lastDay, 1) > first[n] ? addDays(lastDay, 1) : first[n];
  });
  feed.filter((it) => feedable(it) && it.kind === 'reel' && review(it) === 'pending').sort(byReady).forEach((it) => reelNets.forEach((n) => {
    if (has.has(it.id + '|' + n) || !after[n]) return;
    for (let i = 0; i < FAR; i++) {
      const d = addDays(after[n], i);
      if (!vacant(n, d) || used.has(it.id + '|' + d) || !promoOk(it, d) || !ok(n, 0, d)) continue;
      place(it, n, d, 0, '');
      break;
    }
  }));

  // 7. the carousels: approved ones first, then pending, each network at most its weekly quota (days apart), on the
  //    earliest day it can go or, when one of the next two days has no reel on that network, on that day (the posts of
  //    a network spread over the week, not two on one day and none on the next)
  const photoKind = (n) => (n === 'tt' ? 'slideshow' : 'carousel');
  const photoNets = PHOTO_NETS.filter((n) => st.photoTime[n] && live(st, n, photoKind(n)) && ((q[n] || {})[photoKind(n)] || 0) > 0);
  const apart = (n) => { const x = (q[n] || {})[photoKind(n)] || 0; return x >= WEEK ? 1 : Math.ceil(WEEK / x); };
  const photoDays = {};
  photoNets.forEach((n) => { photoDays[n] = [...taken.photo[n].keys()]; });
  const photos = (r, by) => feed.filter((it) => feedable(it) && (it.kind === 'carousel' || it.kind === 'slideshow') && review(it) === r).sort(by);
  photos('approved', byApproval).concat(photos('pending', byReady)).forEach((it) => netsFor(it.kind).forEach((n) => {
    if (!photoNets.includes(n) || has.has(it.id + '|' + n)) return;
    const fits = (d) => ok(n, 'p', d) && !used.has(it.id + '|' + d) && promoOk(it, d) && !photoDays[n].some((x) => Math.abs(dayDiff(x, d)) < apart(n));
    let d = '';
    for (let i = 0; i < FAR && !d; i++) if (fits(addDays(today, i))) d = addDays(today, i);
    if (!d) return;
    for (let i = 0; i <= Math.min(2, apart(n) - 1); i++) { const x = addDays(d, i); if (fits(x) && vacant(n, x)) { d = x; break; } }
    place(it, n, d, 'p', '');
    photoDays[n].push(d);
  }));

  // 8. in time order; what changed
  let changed = 0;
  feed.forEach((it) => {
    it.plan.sort((a, b) => String(a.at).localeCompare(String(b.at)) || NETS.indexOf(a.net) - NETS.indexOf(b.net));
    if (snap(it) !== before.get(it)) changed++;
  });
  return changed;
}

// How far ahead each network that posts reels is covered by approved reels (the stock warning, content.js stockWatch;
// the producer's status). Per network: `n` the approved reels still to go there (planned, De postat, on their way, or
// not placed yet) and `days` the same at one a day (at most 14: the warning's count); from the plan itself, `gap` the
// first day it has no approved reel (planned, De postat, on its way or out; a repost not out yet doesn't count),
// looked for from today while its first time is still ahead, else from tomorrow, and `until` the last day an approved
// reel is planned there. `min` the fewest days, `gap` the earliest such day of all, `until` the last planned day of the
// network with the fewest, `pending` the reels waiting for his look.
function coverage(items, settings, now) {
  const st = settingsOf(settings), list = items || [], today = roDay(now), q = quotasFor(weekOf(now), st);
  const held = epilHeld(list);
  const reels = list.filter((it) => feedable(it) && it.kind === 'reel' && !held(it));
  const approved = reels.filter((it) => review(it) === 'approved');
  const out = { nets: {}, min: null, gap: '', until: '', pending: reels.filter((it) => review(it) === 'pending').length };
  let low = null;
  NETS.filter((n) => live(st, n, 'reel') && ((q[n] || {}).reel || 0) > 0 && (st.times[n] || []).length).forEach((n) => {
    let k = 0, done = false, todays = false, until = '';
    const on = new Set();
    approved.forEach((it) => {
      (it.plan || []).forEach((x) => { if (x.net === n && x.at && ['planned', 'todo', 'posting', 'posted'].includes(x.state) && !(x.repost && x.state !== 'posted')) on.add(dayOf(x)); });
      const e = (it.plan || []).find((x) => x.net === n && x.state !== 'missed' && !(x.repost && x.state !== 'posted'));
      const r = (it.reposts || []).some((x) => x.net === n);
      if (!e && !r) { if (promoOk(it, today)) k++; return; }
      if (!e) return;
      const d = dayOf(e);
      if (e.state === 'posted' && d === today) done = true;
      if (['planned', 'todo', 'posting'].includes(e.state) && d >= today) { k++; if (d === today) todays = true; if (d > until) until = d; }
    });
    const from = todays || (!done && atRo(today, st.times[n][0]) >= now) ? today : addDays(today, 1);
    const start = atRo(today, st.times[n][0]) >= now ? today : addDays(today, 1);
    let gap = start;
    for (let i = 0; i < HORIZON && on.has(gap); i++) gap = addDays(gap, 1);
    const days = Math.min(k, HORIZON);
    out.nets[n] = { n: k, days, from, gap, until };
    if (out.min == null || days < out.min) out.min = days;
    if (!out.gap || gap < out.gap) out.gap = gap;
    if (!low || days < low.days || (days === low.days && until < low.until)) low = { days, until };
  });
  if (low) out.until = low.until;
  return out;
}

// Which entries the poster takes now: on an enabled network in 'auto' mode, of an approved item (never laser
// epilation, nor a frame of a sequence with a frame of it), planned and due (at most 75 minutes late, or a retry; a
// story never more than 6 hours late), and the ones already started (an Instagram container still processing, also
// after a switch to 'app'). Oldest first.
function due(items, settings, now) {
  const st = settingsOf(settings);
  const out = [];
  // a sequence goes only whole: every place filled, every frame approved and ready
  const seqs = framesBySeq(items);
  const seqOk = (it) => { const q = seqOf(it); return !q || wholeSeq(seqs.get(q.id)); };
  const held = epilHeld(items, seqs);
  (items || []).forEach((it) => {
    if (it.removed || it.state !== 'ready') return;
    const ok = review(it) === 'approved' && seqOk(it) && !held(it);
    (it.plan || []).forEach((e) => {
      if (!st.nets[e.net]) return;
      const t = Date.parse(e.at), kind = e.kind || kindOn(it, e.net);
      if (e.state === 'posting') out.push({ it, e });
      // a sequence's later frame: late from when the frame before it goes (below)
      else if (ok && !isApp(st, e.net, kind) && e.state === 'planned' && t <= now && (t >= now - STALE_MS || e.tries > 0 || follower(it)) && !(e.retryAt && Date.parse(e.retryAt) > now)
        && !(classOf(kind) === 'story' && t < now - STORY_LATE_MS)) out.push({ it, e });
    });
  });
  out.sort((x, y) => Date.parse(x.e.at) - Date.parse(y.e.at));
  // a follower only once the one before it is posted, or goes just before it now; the one before it is the frame that
  // goes out in that place (never one the producer skipped: the one he handed in again), past one taken off that network.
  // Late (75 minutes) from its time or from when that one went out: after one that went on a later try, the rest follow
  const kept = new Set();
  return out.filter(({ it, e }) => {
    const q = seqOf(it);
    if (!q) return true;
    const i = Number(q.i) || 0;
    if (i > 0 && e.state !== 'posting') {
      const p = prevOn(seqs.get(q.id), i, e.net), goes = kept.has(q.id + '|' + e.net + '|' + p.j);
      if (!(p.e && (p.e.state === 'posted' || goes))) return false;
      if (!(e.tries > 0) && Date.parse(e.at) < now - STALE_MS && !goes && !(Date.parse(p.e.postedAt) >= now - STALE_MS)) return false;
    }
    kept.add(q.id + '|' + e.net + '|' + i);
    return true;
  });
}
// Which entries become De postat now (content-app.js): on an 'app' network, of an approved item (never laser
// epilation, nor a frame of a sequence with a frame of it), planned, due within APP_LEAD_MS and at most 75 minutes
// late (an older one is moved by reflow() first). Oldest first.
function appDue(items, settings, now) {
  const st = settingsOf(settings);
  const out = [];
  // a story sequence comes due only whole (every place filled, every frame approved), and at its time (the minute clock),
  // not 30 minutes early
  const seqs = framesBySeq(items);
  const whole = (it) => { const q = seqOf(it); return !q || wholeSeq(seqs.get(q.id)); };
  const held = epilHeld(items, seqs);
  (items || []).forEach((it) => {
    if (it.removed || it.dropped || it.state !== 'ready' || review(it) !== 'approved' || !whole(it) || held(it)) return;
    (it.plan || []).forEach((e) => {
      const kind = e.kind || kindOn(it, e.net);
      if (!isApp(st, e.net, kind) || e.state !== 'planned') return;
      const t = Date.parse(e.at);
      if (t <= now + (kind === 'story' ? 60e3 : APP_LEAD_MS) && t >= now - STALE_MS) out.push({ it, e });
    });
  });
  return out.sort((x, y) => Date.parse(x.e.at) - Date.parse(y.e.at));
}

// A week as the producer and the page see it: what it needs, what was handed in, what is missing, the owner's
// review, and per network its quota and what is planned.
function weekInfo(items, settings, week) {
  const st = settingsOf(settings), q = quotasFor(week, st), n = weekNo(week, st);
  // the producer's pause (settings.produce off): no new reels or carousels asked for (only the redos and „Cere content”)
  const need = Object.assign(needOf(q), st.produce ? {} : { reel: 0, carousel: 0 });
  const its = (items || []).filter((it) => !it.removed && !it.dropped && it.week === week);
  const ready = its.filter((it) => it.state === 'ready');
  // what is had: never laser epilation (it never goes out, epilHeld())
  const held = epilHeld(items), good = ready.filter((it) => !held(it));
  const have = { reel: good.filter((it) => it.kind === 'reel').length, carousel: good.filter((it) => it.kind === 'carousel' || it.kind === 'slideshow').length,
    story: good.filter((it) => it.kind === 'story' && !it.evergreen && !follower(it)).length };
  const missing = { reel: Math.max(0, need.reel - have.reel), carousel: Math.max(0, need.carousel - have.carousel), story: Math.max(0, need.story - have.story) };
  const days = new Set(weekDays(week));
  const slots = {};
  NETS.forEach((net) => { slots[net] = {}; QKINDS[net].forEach((k) => { slots[net][k] = { quota: q[net][k] || 0, planned: 0 }; }); });
  (items || []).forEach((it) => (it.plan || []).forEach((e) => {
    if (!holds(e) || e.follow || e.evergreen || !days.has(roDay(Date.parse(e.at)))) return;
    const s = slots[e.net] && slots[e.net][e.kind || kindOn(it, e.net)];
    if (s) s.planned++;
  }));
  const short = {};
  NETS.forEach((net) => QKINDS[net].forEach((k) => { const left = slots[net][k].quota - slots[net][k].planned; if (left > 0) (short[net] = short[net] || {})[k] = left; }));
  return { week, n, warm: n <= st.warmWeeks, paused: !st.produce, need, have, missing, complete: need.reel + need.carousel > 0 && !missing.reel && !missing.carousel,
    drafts: its.filter((it) => it.state === 'draft' && review(it) !== 'redo').length,
    approved: good.filter((it) => review(it) === 'approved').length, pending: ready.filter((it) => review(it) === 'pending').length,
    redo: its.filter((it) => review(it) === 'redo').length, slots, short };
}

// the entries per state (the health page)
function counts(items) {
  const c = { planned: 0, todo: 0, posting: 0, posted: 0, error: 0, waiting_access: 0, skipped: 0, missed: 0 };
  (items || []).forEach((it) => (it.plan || []).forEach((e) => { c[e.state] = (c[e.state] || 0) + 1; }));
  return c;
}

module.exports = { NETS, PHOTO_NETS, STORY_NETS, KINDS, AS, QKINDS, DEFAULTS, MODES, LEAD_MS, STALE_MS, STORY_LATE_MS, APP_LEAD_MS, FREEZE_MS, HORIZON, WEEK, REPOST_MS, PROMOS,
  EPIL_HOLD, EPIL_SEQ_HOLD, GAP_MIN, epilHold, epilHeld, timesClose, settingsOf, netsFor, kindOn, classOf, holds, movable, review, seqOf, follower, seqReady, prevOn, syncSeq,
  isApp, live, weekNo, quotasFor, needOf, weekOf, mondayOf, weekEnd, weekDays, replanWeek, replanFrom, retime, reflow, nextSlot, plan, coverage, due, appDue, weekInfo, counts, roDay, atRo,
  addDays, dayDiff, isDay, dow, spread };
