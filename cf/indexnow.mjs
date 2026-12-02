// IndexNow (George, 3.12: recommended by ChatGPT too, and ChatGPT's search reads Bing's index): after a deploy, tell Bing and the
// other IndexNow engines which pages changed, so they read them again within hours, not weeks. Run by hand, after the deploy is live
// (https://www.centrul360.com/deploy-mark.txt shows the new mark); never from CI.
//   node cf/indexnow.mjs --since <commit>     the site pages changed since that commit (e.g. the one before the deploy)
//   node cf/indexnow.mjs --all                every page of sitemap.xml
//   node cf/indexnow.mjs /tratament-epilare /timisoara    these pages
//   add --dry to only print what would be sent
// The key is the file <32 hex>.txt at the site root (its content is the key itself; IndexNow fetches it to check the ping is ours).
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), "..");
const HOST = "www.centrul360.com", SITE = "https://" + HOST + "/";
const args = process.argv.slice(2), dry = args.includes("--dry");
const keyFile = fs.readdirSync(ROOT).find((f) => /^[0-9a-f]{32}\.txt$/.test(f));
if (!keyFile) { console.error("no IndexNow key file (<32 hex>.txt) at the site root"); process.exit(1); }
const key = fs.readFileSync(path.join(ROOT, keyFile), "utf8").trim();
const inMap = new Set([...fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
let urls = [];
if (args.includes("--all")) urls = [...inMap];
else if (args.includes("--since")) {
  const rev = args[args.indexOf("--since") + 1];
  const files = execSync("git diff --name-only " + JSON.stringify(rev) + " HEAD", { cwd: ROOT }).toString().split("\n");
  urls = files.filter((f) => /^[a-z0-9-]+\.html$/.test(f)).map((f) => SITE + (f === "index.html" ? "" : f.slice(0, -5))).filter((u) => inMap.has(u));
  if (files.includes("llms.txt")) urls.push(SITE + "llms.txt");
} else urls = args.filter((a) => a.startsWith("/") || a.startsWith("http")).map((a) => (a.startsWith("http") ? a : SITE + a.replace(/^\//, "")));
urls = [...new Set(urls)].filter((u) => u.startsWith(SITE)).slice(0, 10000);
if (!urls.length) { console.log("nothing to send"); process.exit(0); }
const body = { host: HOST, key, keyLocation: SITE + keyFile, urlList: urls };
if (dry) { console.log(JSON.stringify(body, null, 1)); process.exit(0); }
const r = await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "Content-Type": "application/json; charset=utf-8" }, body: JSON.stringify(body) });
console.log("IndexNow:", r.status, r.statusText, "·", urls.length, "pages");
// 200/202: received; 403: the key file is not live yet (deploy first); 422: a URL is not of this host
process.exit(r.status === 200 || r.status === 202 ? 0 : 1);
