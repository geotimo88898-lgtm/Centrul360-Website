// Centrul360 pe Cloudflare Workers: site-ul (www), portalul (admin / staff), api/ și mașina de creative (/creative),
// într-un singur Worker. Pe Vercel nu se folosește nimic de aici: vercel.json, middleware.js și api/ rămân sursa.
//  - Fișierele statice: dist/ (cf/build.mjs), cu antetele din vercel.json (_headers).
//  - Redirecturile din vercel.json și middleware.js (portalul ca pagină principală pe admin/staff, fișele doar
//    pentru cine e în portal) rulează aici, neschimbate.
//  - api/*.js rulează neschimbate prin adaptor (cf/node-adapter.js); Vercel Blob e R2 (cf/blob-r2.js).
//  - /creative: aplicația Next a mașinii de creative (OpenNext), construită din repo-ul centrul360-creative-machine
//    (privat) la build; comenzile ei în fundal sunt Cloudflare Workflows (cf/creative-jobs.js).
//  - Orele programate din vercel.json (Cron Triggers), oprite cu CRON_ON = "0" până la mutarea domeniului.
// Adresa de test (*.workers.dev) e implicit site-ul; ?c360host=admin o face portal (cookie), ?c360host=www înapoi.
import "./self-fetch.js";
import { AsyncLocalStorage } from "node:async_hooks";
import { env as ENV } from "cloudflare:workers";
import { runNode, matchRoute } from "./node-adapter.js";
import API from "./api.gen.js";
import { creative, sharp } from "./creative.gen.js";
import migrate from "./migrate.js";
import middleware from "../middleware.js";
import vercel from "../vercel.json";
import { makeBlob } from "./blob-r2.js";
import { makeJobs } from "./creative-jobs.js";
import { loadSecrets } from "./secrets.js";
import { svgToPng } from "./card-png.js";
import * as BUILD from "./build-id.gen.js";
const BUILD_ID = BUILD.default;
const FILES = BUILD.FILES || {}; // each portal script / style's own version (cf/build.mjs)
// the version, for the portal (api/portal-pulse.js): a new one makes the open portals drop their cached files
process.env.C360_BUILD = BUILD_ID;
const SHARED = ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "FB_APP_ID", "FB_APP_SECRET", "VERTEX_API_KEY"];

const als = new AsyncLocalStorage();

// ce folosește mașina de creative din build-ul ei Next (module mici care cheamă globalele astea)
globalThis.__C360_CREATIVE_BLOB = makeBlob(() => ENV.CREATIVE_BLOB);
globalThis.__C360_SHARP = sharp || null;
// the Card de Sărbători drawn as a picture for WhatsApp (api/_lib/card-image.js)
globalThis.__C360_SVG2PNG = svgToPng;
globalThis.__C360_JOBS = {
  async start(job, args) {
    if (!job) throw new Error("Comandă necunoscută.");
    if (!ENV.CREATIVE_JOBS) throw new Error("Comenzile în fundal (Workflows) nu sunt legate de Worker.");
    const inst = await ENV.CREATIVE_JOBS.create({ params: { job, args } });
    return { runId: inst.id };
  }
};

// contextul de cerere al Vercel (@vercel/functions): jurnalul de activitate și portal-pulse lucrează după răspuns cu el
globalThis[Symbol.for("@vercel/request-context")] = {
  get() { const s = als.getStore(); return s && s.ctx ? { waitUntil: (p) => s.ctx.waitUntil(p), headers: {} } : {}; }
};

const TEST_COOKIE = "c360_test_host";

// redirecturile din vercel.json (căi fixe, cu condiție pe host)
const REDIRECTS = (vercel.redirects || []).map((r) => ({
  re: new RegExp("^" + r.source.replace(/[.]/g, "\\.").replace(/:path\*$/, "(.*)") + "$"),
  host: ((r.has || []).find((h) => h.type === "host") || {}).value,
  to: r.destination, code: r.permanent ? 308 : 307
}));

async function asClaude(request) {
  const sec = process.env.CREATIVE_SSO_SECRET || "", ps = process.env.PORTAL_SECRET || "";
  const auth = request.headers.get("authorization") || "";
  if (!sec || !ps || auth.length !== sec.length + 7) return request;
  const enc = new TextEncoder();
  if (!crypto.subtle.timingSafeEqual(enc.encode(auth), enc.encode("Bearer " + sec))) return request;
  const payload = btoa("claude.admin." + (Date.now() + 60e3)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const key = await crypto.subtle.importKey("raw", enc.encode(ps), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(payload)));
  const sig = Array.from(mac, (x) => x.toString(16).padStart(2, "0")).join("");
  const h = new Headers(request.headers);
  h.delete("authorization");
  h.set("cookie", "c360_portal_session=" + encodeURIComponent(payload + "." + sig));
  return new Request(request, { headers: h });
}

function cookie(request, name) {
  const c = (request.headers.get("cookie") || "").split(";").map((x) => x.trim()).find((x) => x.startsWith(name + "="));
  return c ? decodeURIComponent(c.slice(name.length + 1)) : "";
}
// hostul după care se aleg paginile: cel real pe domenii; pe adresa de test, cel ales cu ?c360host=
function siteHost(request, url) {
  const h = url.hostname;
  if (/centrul360\.com$/.test(h)) return h;
  return cookie(request, TEST_COOKIE) === "admin" ? "admin.centrul360.com" : "www.centrul360.com";
}

function internalToken() {
  if (!globalThis.__C360_INTERNAL) globalThis.__C360_INTERNAL = crypto.randomUUID() + crypto.randomUUID();
  return globalThis.__C360_INTERNAL;
}

async function route(request, env, ctx) {
  internalToken();
  const url = new URL(request.url);
  const p = url.pathname;
  // adresa fără www trimite pe www, ca pe Vercel
  if (url.hostname === "centrul360.com") return Response.redirect("https://www.centrul360.com" + p + url.search, 308);

  // adresa de test: comută între site și portal
  const sw = url.searchParams.get("c360host");
  if (sw === "admin" || sw === "www") {
    url.searchParams.delete("c360host");
    return new Response(null, { status: 302, headers: { Location: url.pathname + url.search, "Set-Cookie": TEST_COOKIE + "=" + sw + "; Path=/; Secure; SameSite=Lax; Max-Age=2592000" } });
  }
  const host = siteHost(request, url);
  // un antet intern nu vine niciodată din afară
  if (request.headers.has("x-c360-internal") && !ctx.__internal) {
    const h = new Headers(request.headers); h.delete("x-c360-internal");
    request = new Request(request, { headers: h });
  }

  if (p === "/__c360/migrate") return runNode(migrate, request, ctx, { noCache: true });

  for (const r of REDIRECTS) {
    if (r.host && r.host !== host) continue;
    const m = p.match(r.re);
    // (the query goes along, ?oras=, ?utm_*: an ad's link keeps its city and its source, as on Vercel)
    if (m) { const to = r.to.replace(":path*", m[1] || ""), q = url.search.slice(1); return new Response(null, { status: r.code, headers: { Location: q ? to + (to.includes("?") ? "&" : "?") + q : to } }); }
  }

  if (p === "/creative" || p.startsWith("/creative/")) {
    if (!creative) return new Response("Mașina de creative nu e inclusă în acest build (lipsește CREATIVE_REPO_TOKEN la build).", { status: 503, headers: { "content-type": "text/plain; charset=utf-8" } });
    // fișierele statice ale aplicației Next (/creative/_next/…, logo-uri) sunt în dist/, ca la OpenNext
    if ((request.method === "GET" || request.method === "HEAD") && (p.startsWith("/creative/_next/") || /\.[a-z0-9]{2,5}$/i.test(p))) {
      const a = await env.ASSETS.fetch(request);
      if (a.status !== 404) return a;
    }
    // Claude (sesiunea din cloud, fără sesiune de portal) folosește API-ul Creative server la server cu
    // "Authorization: Bearer <CREATIVE_SSO_SECRET>", ca la /api/ads-publish: primește o sesiune de admin de un minut
    // (proprietarul, 15.11: „da dai acces”, ca să urce câștigătoarele în galerie)
    if (p.startsWith("/creative/api/") && !p.startsWith("/creative/api/cron")) request = await asClaude(request);
    return creative.fetch(request, env, ctx);
  }

  if (p.startsWith("/api/")) {
    const fn = API[p.slice(5).replace(/\/$/, "")];
    return fn ? runNode(fn, request, ctx) : new Response("Not found", { status: 404 });
  }

  // middleware.js de la Vercel, neschimbat (portalul pe admin/staff, fișele doar cu sesiune)
  if (p === "/" || p === "/login" || p.startsWith("/fise/") || p.startsWith("/academy-fisa/")) {
    const asHost = new URL(url); asHost.hostname = host; asHost.protocol = "https:"; asHost.port = "";
    const r = await middleware(new Request(asHost, request));
    if (r) {
      const to = r.headers.get("x-middleware-rewrite");
      if (!to) return r;
      const t = new URL(to);
      return adLanding(request, url, host, ctx, stamp(await env.ASSETS.fetch(new Request(new URL(t.pathname + url.search, url), request)), t.pathname));
    }
  }
  if (p.endsWith(".mp4") && (request.method === "GET" || request.method === "HEAD")) return ranged(request, env, url);
  return adLanding(request, url, host, ctx, stamp(await env.ASSETS.fetch(request), p));
}

// A page of the site asked from a Meta ad's link (c360_ad={{ad.id}}, 4.12): the landing counted for that ad on the server,
// after the answer (api/site-pulse.js land → api/_lib/ad-landings.js), so a woman who closes the in-app browser before the
// page's own beacon still counts. Real browsers only: a page (no file), answered 200, asked as the page itself (not a
// prefetch, a preview or a frame), not a bot. Nothing of hers is kept: the counter makes its daily fingerprint, as for a visit.
// The pages ads land on run through the Worker for this (wrangler.jsonc run_worker_first: /tratament-*, /pachet-*, ...).
const LAND_BOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|meta-externalagent|prerender/i;
function adLanding(request, url, host, ctx, res) {
  try {
    // a Meta ad's id, else a Google Ads click (gclid / gbraid / wbraid, or utm google with a paid medium) under its campaign
    // (4.12: 'g:<utm_campaign>', api/_lib/ad-landings.js gKey)
    const sp = url.searchParams;
    let ad = sp.get("c360_ad") || "";
    if (!/^\d{5,25}$/.test(ad) && (sp.get("gclid") || sp.get("gbraid") || sp.get("wbraid") || (/^google$/i.test(sp.get("utm_source") || "") && /^(cpc|ppc|paid|ads?)$/i.test(sp.get("utm_medium") || "")))) {
      ad = "g:" + ((sp.get("utm_campaign") || "").slice(0, 40).toLowerCase().replace(/[^a-z0-9_.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "-");
    }
    if (!(/^\d{5,25}$/.test(ad) || /^g:[a-z0-9_.-]{1,60}$/.test(ad)) || request.method !== "GET" || host !== "www.centrul360.com" || !res || res.status !== 200) return res;
    if (!/text\/html/.test(res.headers.get("content-type") || "") || /\.[a-z0-9]{2,5}$/i.test(url.pathname.replace(/\.html$/, ""))) return res;
    const h = request.headers, ua = h.get("user-agent") || "";
    const purpose = [h.get("sec-purpose"), h.get("purpose"), h.get("x-purpose"), h.get("x-moz"), h.get("x-fb-prefetch")].filter(Boolean).join(" ");
    const dest = h.get("sec-fetch-dest");
    if (!ua || LAND_BOT.test(ua) || /prefetch|preview|prerender/i.test(purpose) || h.has("x-fb-prefetch") || (dest && dest !== "document")) return res;
    const fn = API["site-pulse"];
    if (!fn || !ctx || !ctx.waitUntil) return res;
    const hd = { "content-type": "application/json", "user-agent": ua, "x-c360-internal": internalToken(), origin: "https://www.centrul360.com" };
    const ip = h.get("cf-connecting-ip"); if (ip) hd["cf-connecting-ip"] = ip;
    const rq = new Request("https://www.centrul360.com/api/site-pulse", { method: "POST", headers: hd, body: JSON.stringify({ land: 1, ad, p: url.pathname }) });
    ctx.waitUntil(runNode(fn, rq, { __internal: true, waitUntil: (x) => ctx.waitUntil(x) }).catch((e) => console.error("ad landing:", e.message)));
  } catch (e) { /* the page is answered the same */ }
  return res;
}

// The portal's page names its own scripts and styles with a version (?b=…). The service worker keeps those files
// on the device (portal-sw.js) and served the old copy first: after a publish, an open device showed the previous look until
// a second reload (George saw the old KPI scene, 7.11). A new build now means new addresses, so nothing old is ever served.
// The version is each file's own content (cf/build.mjs FILES), the build's only for a file it doesn't know: a publish
// that leaves a file as it was keeps its address and the device keeps its copy (13.11: every publish, ten a day, made each
// device download the whole portal again). The page also says its own build (meta c360-build, portal-core.js seeBuild).
function stamp(res, path) {
  if (!/^\/(portal(\.html)?)?$/.test(path) || !/text\/html/.test(res.headers.get("content-type") || "") || typeof HTMLRewriter === "undefined") return res;
  const v = encodeURIComponent(BUILD_ID || "");
  if (!v) return res;
  const add = (attr) => ({ element(el) { const u = el.getAttribute(attr) || ""; if (/^\/portal-[\w-]+\.(?:js|css)$/.test(u)) el.setAttribute(attr, u + "?b=" + (FILES[u] ? encodeURIComponent(FILES[u]) : v)); } });
  const out = new HTMLRewriter().on("script[src]", add("src")).on("link[href]", add("href"))
    .on("head", { element(el) { el.prepend('<meta name="c360-build" content="' + v + '">', { html: true }); } }).transform(res);
  const h = new Headers(out.headers); h.set("cache-control", "no-cache"); h.delete("etag");
  return new Response(out.body, { status: out.status, headers: h });
}

// Videos: the static asset store answers a Range request with the whole file (200), and iPhone Safari will not play
// a video without byte ranges (206). So the .mp4 files (wrangler.jsonc run_worker_first) are sliced here, streamed.
async function ranged(request, env, url) {
  const r = await env.ASSETS.fetch(new Request(url, { method: "GET" }));
  const base = { "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "public, max-age=86400" };
  if (!r.ok) return r;
  const head = request.method === "HEAD";
  const m = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get("range") || "").trim());
  if (!m || (m[1] === "" && m[2] === "")) {
    const h = new Headers(r.headers); h.set("accept-ranges", "bytes"); h.set("cache-control", base["cache-control"]);
    if (head) { r.body && r.body.cancel(); return new Response(null, { status: 200, headers: h }); }
    return new Response(r.body, { status: 200, headers: h });
  }
  // the asset store does not always say how long the file is: then read it whole and slice it
  let size = Number(r.headers.get("content-length"));
  if (!size) {
    const all = new Uint8Array(await r.arrayBuffer());
    size = all.length;
    const from = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
    const to = m[1] === "" || m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
    if (from >= size || from > to) return new Response(null, { status: 416, headers: { ...base, "content-range": "bytes */" + size } });
    const hdr = { ...base, "content-range": "bytes " + from + "-" + to + "/" + size, "content-length": String(to - from + 1) };
    return new Response(head ? null : all.slice(from, to + 1), { status: 206, headers: hdr });
  }
  const from = m[1] === "" ? Math.max(0, size - Number(m[2])) : Number(m[1]);
  const to = m[1] === "" || m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (from >= size || from > to) { r.body && r.body.cancel(); return new Response(null, { status: 416, headers: { ...base, "content-range": "bytes */" + size } }); }
  const len = to - from + 1;
  const hdr = { ...base, "content-range": "bytes " + from + "-" + to + "/" + size, "content-length": String(len) };
  if (head) { r.body && r.body.cancel(); return new Response(null, { status: 206, headers: hdr }); }
  const { readable, writable } = new FixedLengthStream(len);
  (async () => {
    const w = writable.getWriter(), rd = r.body.getReader();
    let pos = 0;
    try {
      for (;;) {
        const { done, value } = await rd.read();
        if (done) break;
        const a = Math.max(0, from - pos), b = Math.min(value.length, to + 1 - pos);
        pos += value.length;
        if (b > a) await w.write(value.subarray(a, b));
        if (pos > to) { await rd.cancel(); break; }
      }
      await w.close();
    } catch (e) { try { await w.abort(e); } catch (_) {} }
  })();
  return new Response(readable, { status: 206, headers: hdr });
}

// cererile spre propriile adrese (creative → portal) se rezolvă aici, fără să iasă din Worker
globalThis.__C360_ROUTE = (request) => {
  const store = als.getStore();
  const ctx = { __internal: true, waitUntil: (p) => (store && store.ctx ? store.ctx.waitUntil(p) : p), passThroughOnException() {} };
  return route(request, ENV, ctx);
};

// Android's dark theme (Chrome „Darken websites”, Samsung Internet) repainted the site's pages by itself, light into dark,
// and broke them (the owner, 25.11: „pe un browser cu dark theme, mai ales pe Android, arată rău”). Every page of the site
// says it is light only (the pages with their own dark design keep it: their :root color-scheme wins); the portal keeps
// its own light and dark themes
function lightOnly(request, r) {
  try {
    const u = new URL(request.url), p = u.pathname;
    if (u.hostname === "admin.centrul360.com" || u.hostname === "staff.centrul360.com" || /^\/(creative|api|portal|fise|academy)/.test(p)) return r;
    if (!r || r.status !== 200 || !/text\/html/.test(r.headers.get("content-type") || "") || typeof HTMLRewriter === "undefined") return r;
    return new HTMLRewriter().on("head", { element(el) { el.prepend('<meta name="color-scheme" content="only light">', { html: true }); } }).transform(r);
  } catch (e) { return r; }
}

// security headers (audit 8.11): HTTPS always; the portal (admin/staff) can be framed only by itself (Creative opens
// inside it), never by another site; no MIME sniffing on its files
function secure(request, r) {
  if (!r || r.status === 101 || r.webSocket) return r;
  const host = new URL(request.url).hostname;
  const portal = host === "admin.centrul360.com" || host === "staff.centrul360.com";
  try {
    const out = new Response(r.body, r);
    out.headers.set("Strict-Transport-Security", "max-age=31536000");
    if (portal) {
      if (!out.headers.has("x-frame-options")) out.headers.set("X-Frame-Options", "SAMEORIGIN");
      if (!out.headers.has("content-security-policy")) out.headers.set("Content-Security-Policy", "frame-ancestors 'self'");
      out.headers.set("X-Content-Type-Options", "nosniff");
      if (!out.headers.has("referrer-policy")) out.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    }
    return out;
  } catch (e) { return r; }
}

export default {
  async fetch(request, env, ctx) {
    globalThis.__C360_SELF_HOST = new URL(request.url).host;
    await loadSecrets(env, SHARED);
    const r = await als.run({ ctx }, () => route(request, env, ctx));
    return secure(request, lightOnly(request, r));
  },
  // din oră în oră la :17 UTC (wrangler.jsonc): automatizările de fiecare dată (mesajele la rând, leadurile noi, paza
  // reclamelor, schimbările cerute o dată), la 05 întâi producția automată de creative, la 06 automatizările întregi
  // (cu sincronizarea încasărilor), la 19 și raportul zilei
  async scheduled(event, env, ctx) {
    if (env.CRON_ON !== "1") return console.log("cron oprit (CRON_ON):", event.cron);
    await loadSecrets(env, SHARED);
    const hour = new Date(event.scheduledTime).getUTCHours();
    const paths = [];
    // the minute clock: only the „Transformarea 360” campaign (api/fastcash-tick.js; nothing while it is off)
    // and the stories (api/content-story-tick.js: a sequence in one go, never a network without a live story)
    if (event.cron === "* * * * *") paths.push("/api/fastcash-tick", "/api/content-story-tick");
    // every minute: the Facebook leads left half done taken again, the team told; every 5 minutes the forms read too
    // (api/leads-tick.js), so a lead rings within minutes even when Meta's webhook is cut or never comes
    if (event.cron === "* * * * *") paths.push(new Date(event.scheduledTime).getUTCMinutes() % 5 === 4 ? "/api/leads-tick?full=1" : "/api/leads-tick");
    else if (hour === 5) paths.push("/creative/api/cron/auto");
    // every 5 minutes: the Card de Sărbători's payments not finished, its recovery WhatsApp (api/card-tick.js)
    if (event.cron === "* * * * *" && new Date(event.scheduledTime).getUTCMinutes() % 5 === 0) paths.push("/api/card-tick");
    // every 5 minutes: the site's bookings paid online, paired with their myPOS payments (api/booking-pay-tick.js; nothing while none waits)
    if (event.cron === "* * * * *" && new Date(event.scheduledTime).getUTCMinutes() % 5 === 1) paths.push("/api/booking-pay-tick");
    // the other minutes: the checkout's fresh orders (last 2 hours) asked at myPOS, a payment marked within a minute (api/pay-tick.js)
    else if (event.cron === "* * * * *") paths.push("/api/pay-tick");
    // every 5 minutes: the organic posts that are due (api/content-post-tick.js), so a 19:30 reel leaves at 19:30
    if (event.cron === "* * * * *" && new Date(event.scheduledTime).getUTCMinutes() % 5 === 2) paths.push("/api/content-post-tick");
    // every 5 minutes: the site ads still being made (api/ads-site-tick.js; nothing once they are all made)
    if (event.cron === "* * * * *" && new Date(event.scheduledTime).getUTCMinutes() % 5 === 3) paths.push("/api/ads-site-tick");
    if (event.cron !== "* * * * *") {
      paths.push(hour === 6 ? "/api/automation-tick" : "/api/automation-tick?light=1");
      if (hour === 19) paths.push("/api/daily-report");
    }
    for (const path of paths) {
      if (path.startsWith("/creative") && !creative) { console.log("cron: mașina de creative nu e în build"); continue; }
      // a random key for this run only, known to nothing on the internet (api/_lib/cron-auth.js), so the clock works
      // even without CRON_SECRET and no one can start it from outside by sending a "vercel-cron" user-agent
      if (!globalThis.__C360_CRON_TOKEN) globalThis.__C360_CRON_TOKEN = crypto.randomUUID() + crypto.randomUUID();
      const req = new Request("https://admin.centrul360.com" + path, { headers: { authorization: "Bearer " + (path.startsWith("/creative") ? (env.CRON_SECRET || "") : globalThis.__C360_CRON_TOKEN), "user-agent": "vercel-cron/1.0" } });
      const r = await als.run({ ctx }, () => route(req, env, ctx)).catch((e) => ({ status: "eroare " + e.message }));
      if (path !== "/api/fastcash-tick" && path !== "/api/content-story-tick" && path !== "/api/card-tick" && path !== "/api/content-post-tick" && path !== "/api/booking-pay-tick" && path !== "/api/pay-tick" && path !== "/api/ads-site-tick" && !path.startsWith("/api/leads-tick")) console.log("cron", path, r.status);
    }
  }
};

export const CreativeJobs = makeJobs(() => creative);
