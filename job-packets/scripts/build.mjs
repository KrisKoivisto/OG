// Builds public/index.html (the Job Packets app) from the page that runs inside Claude.
//   node scripts/build.mjs <path to the Claude page's index.html>
// The Claude page carries Kris's company lists in its code. This repo is public, so the build lifts those
// lists out into seed/config.json (not committed) and the app loads them from its own database instead.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const srcPath = process.argv[2];
if (!srcPath) throw new Error("Pass the path to the Claude page's index.html");
const root = new URL("../", import.meta.url);
let src = readFileSync(srcPath, "utf8");
const runtime = readFileSync(new URL("src/runtime.js", root), "utf8");

const swap = (from, to, label) => {
  const hit = typeof from === "string" ? src.includes(from) : from.test(src);
  if (!hit) throw new Error("Build: couldn't find " + label);
  src = src.replace(from, to);
};
const grab = (re, label) => { const m = src.match(re); if (!m) throw new Error("Build: couldn't find " + label); return m; };

/* ---- lift the private lists out ---- */
const sprite = grab(/const SPRITE = '(\/_blob\/[0-9a-f]{32})';/, "SPRITE")[1];
const keys = JSON.parse(grab(/const KEYS = (\[[^\n]*\]);/, "KEYS")[1]);
const aliasSrc = grab(/const ALIAS = \[(.*)\];\n/, "ALIAS")[1];
const alias = [...aliasSrc.matchAll(/\[\/((?:\\.|[^/\\])+)\/([a-z]*),'([^']+)'\]/g)].map(m => [m[1], m[2], m[3]]);
const paused = grab(/const PAUSED = \/((?:\\.|[^/\\])+)\/([a-z]*);/, "PAUSED");
mkdirSync(new URL("seed/", root), { recursive: true });
writeFileSync(new URL("seed/config.json", root), JSON.stringify({ sprite, keys, alias, paused: paused[1], pausedFlags: paused[2], pausedAs: { aws: "Amazon" } }, null, 1));

swap(/const SPRITE = '[^']*';/, "let SPRITE = '';", "SPRITE");
swap(/const KEYS = \[[^\n]*\];/, "let KEYS = [];", "KEYS");
swap(/const ALIAS = \[.*\];\n/, "let ALIAS = [];\n", "ALIAS");
swap(/const PAUSED = \/(?:\\.|[^/\\])+\/[a-z]*;/, `let PAUSED = /$^/, PAUSED_AS = {};
function applyConfig(c){
  c = c || {};
  KEYS = Array.isArray(c.keys) ? c.keys.map(String) : [];
  ALIAS = (Array.isArray(c.alias) ? c.alias : []).map(a => { try { return [new RegExp(a[0], a[1] || ''), String(a[2])]; } catch { return null; } }).filter(Boolean);
  try { PAUSED = c.paused ? new RegExp(c.paused, c.pausedFlags || '') : /$^/; } catch { PAUSED = /$^/; }
  PAUSED_AS = c.pausedAs && typeof c.pausedAs === 'object' ? c.pausedAs : {};
  SPRITE = safeUrl(c.sprite);
}`, "PAUSED");
swap("return w === 'aws' ? 'Amazon' : w[0].toUpperCase() + w.slice(1);", "return PAUSED_AS[w] || (w[0].toUpperCase() + w.slice(1));", "pausedName");

/* ---- app behavior ---- */
// Packet files and the logo sheet are private: every file link carries the key.
swap("const safeUrl = u => (typeof u === 'string' && (u.startsWith('https://') || u.startsWith('/_blob/'))) ? u : '';",
  "const safeUrl = u => typeof u !== 'string' ? '' : u.startsWith('https://') ? u : /^\\/_blob\\/[0-9a-f]{32}$/.test(u) ? u + '?k=' + encodeURIComponent(window.JP_KEY || '') : '';", "safeUrl");
swap("'Sign in to see your roles.'", "'Open Job Packets from your install link.'", "signed-out message");
swap("  DB = db;\n", "  DB = db;\n  db.doc('config/app').onSnapshot(s => { applyConfig(s.exists ? s.data() : {}); render(); });\n", "DB = db");
swap(`<a class="btn dl" href="\${esc(files[0].url)}" target="_blank" rel="noopener">Download packet</a>`,
  `<a class="btn dl" href="\${esc(safeUrl(files[0].url))}" data-name="\${esc(files[0].name || 'packet')}" target="_blank" rel="noopener">Download packet</a>`, "Download packet link");
swap(`files.map(f => \`<a href="\${esc(f.url)}" target="_blank" rel="noopener">\${esc(f.name)}</a>\`)`,
  `files.map(f => \`<a href="\${esc(safeUrl(f.url))}" data-name="\${esc(f.name)}" target="_blank" rel="noopener">\${esc(f.name)}</a>\`)`, "file list links");

/* ---- app shell: own icon, full screen, safe areas ---- */
const at = src.indexOf("<style>");
if (at < 0) throw new Error("Build: no <style>");
const head = `<!DOCTYPE html>
<html lang="en">
<head>
<!-- Built by scripts/build.mjs from the Job Packets page in Claude. Edit that page or src/runtime.js, not this file. -->
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Job Packets</title>
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Job Packets">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="theme-color" content="#111312">
<meta name="robots" content="noindex,nofollow">
<meta name="referrer" content="no-referrer">
<script>
// The manifest link carries the key when there is one, so the installed app starts unlocked (see netlify/functions/manifest.mjs).
(function(){var k=new URLSearchParams(location.search).get("k")||"";try{k=k||localStorage.getItem("jp_key")||""}catch(e){}
document.write('<link rel="manifest" href="'+(k?"/api/manifest?k="+encodeURIComponent(k):"/app.webmanifest")+'">')})();
<\/script>
<link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png">
<link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=Libre+Franklin:wght@400;500;600;800&display=swap" rel="stylesheet">
`;
const shellCss = `
/* app shell: the status bar sits on a dark band in both themes, and nothing hides under the notch or home bar */
body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top,0px);background:#111312;z-index:20}
.wrap{padding-top:calc(env(safe-area-inset-top,0px) + clamp(18px,4vw,40px));padding-bottom:calc(80px + env(safe-area-inset-bottom,0px));padding-left:max(4vw,14px,env(safe-area-inset-left,0px));padding-right:max(4vw,14px,env(safe-area-inset-right,0px))}
html{-webkit-text-size-adjust:100%}
body{-webkit-tap-highlight-color:transparent;overscroll-behavior-y:none}
`;
let body = src.slice(at);
body = body.replace("</style>", shellCss + "</style>");
const sAt = body.indexOf("<script>");
body = body.slice(0, sAt) + "<script>\n" + runtime + "</script>\n" + body.slice(sAt);
// Locked out (no key on this device)? Offer a box to paste the install link, so it's never a dead end.
const unlock = `<script>
if (!window.JP_KEY) {
  const box = document.createElement('form');
  box.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-top:14px';
  box.innerHTML = '<input id="unlock" class="search" style="flex:1 1 220px" placeholder="Paste your install link" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Install link"><button class="ghostbtn">Unlock</button>';
  box.addEventListener('submit', e => {
    e.preventDefault();
    const v = box.querySelector('input').value.trim();
    let k = v; try { k = new URL(v).searchParams.get('k') || v; } catch {}
    if (k) location.replace('/?k=' + encodeURIComponent(k));
  });
  document.querySelector('#status').after(box);
}
</script>
`;
body = body.replace("</body>", unlock + "</body>");

mkdirSync(new URL("public/", root), { recursive: true });
writeFileSync(new URL("public/index.html", root), head + body);
console.log(`public/index.html written. Lifted out: ${keys.length} logo keys, ${alias.length} aliases, sprite ${sprite}.`);
