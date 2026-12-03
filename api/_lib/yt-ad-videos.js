// The clinic's ad videos on YouTube (Google's video ads play a YouTube video): uploaded UNLISTED, never public, to the channel
// connected in Integrări → YouTube (content-yt.js and its stored OAuth), by /api/ai-media `yt-upload` (the owner's session or
// a tool's ticket; nobody handles a token). Each video has a key (e.g. laser-tm-916); a Google Ads job names it by
// {ytv:<key>} and gets its id when the job is served (gads-bridge.js withMedia), so the job can be in Transit before the
// upload. A video not uploaded yet, or one YouTube keeps private (an unverified Google app: Google Ads can't play a private
// video), makes the job wait; `yt-status` reads the privacy again (after it is set to Nelistat in YouTube Studio).
// data/yt-ad-videos.json { videos: { <key>: { id, title, privacy, sha, bytes, at, by, checkedAt } }, history: [ the replaced ] }
const { readJSON, writeJSON } = require('./store');

const DOC = 'data/yt-ad-videos.json';
const KEY_RE = /^[a-z0-9][a-z0-9-]{0,39}$/;
const ID_RE = /^[\w-]{6,20}$/;
const USABLE = ['unlisted', 'public']; // what Google Ads can play (we only ever ask for unlisted)
const YTV = /\{ytv:([a-z0-9][a-z0-9-]{0,39})\}/g;

async function read() {
  const d = (await readJSON(DOC, {})) || {};
  return { videos: d.videos && typeof d.videos === 'object' ? d.videos : {}, history: Array.isArray(d.history) ? d.history : [] };
}
const write = (d) => writeJSON(DOC, { videos: d.videos, history: d.history.slice(-50) });
const usable = (v) => !!(v && ID_RE.test(String(v.id || '')) && USABLE.includes(v.privacy));
// the keys a text (a job's operations as JSON) names
const keysIn = (s) => [...new Set([...String(s || '').matchAll(YTV)].map((m) => m[1]))];
// a job's operations as JSON with each {ytv:<key>} made the video's id; null while one is missing or not playable
async function fill(s) {
  const keys = keysIn(s);
  if (!keys.length) return s;
  const { videos } = await read();
  if (!keys.every((k) => usable(videos[k]))) return null;
  return String(s).replace(YTV, (m, k) => videos[k].id);
}

module.exports = { DOC, KEY_RE, ID_RE, USABLE, YTV, read, write, usable, keysIn, fill };
