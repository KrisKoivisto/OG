/* Job Packets app runtime.
   The page was written to run inside Claude, where it asks window.claude.use("db") for its data.
   Here the same call is answered by the app's own server (/api/data), so the page code stays the same. */
(() => {
  window.JP_APP = true;
  const KEY_LS = "jp_key", CACHE_LS = "jp_cache_v1";
  let key = new URLSearchParams(location.search).get("k") || "";
  try { if (key) localStorage.setItem(KEY_LS, key); else key = localStorage.getItem(KEY_LS) || ""; } catch { /* private mode: the key stays in the link */ }
  window.JP_KEY = key;
  // The key stays in the address (?k=) on purpose: the manifest has no start_url, so Add to Home Screen saves
  // this exact link and the installed app opens already unlocked.
  if (!key) return; // no key: the page shows "open from your install link"
  // Logos and packet files are plain /_blob/ links in the page (images, CSS backgrounds, fetches). A first-party
  // cookie carries the key to them, so the page needs no rewriting.
  try { document.cookie = "jp_k=" + encodeURIComponent(key) + "; Path=/; Max-Age=31536000; SameSite=Strict; Secure"; } catch { /* cookies off: links still carry ?k= */ }

  const err = (code, extra) => Object.assign(new Error(code), { code }, extra || {});
  async function api(path, opts = {}) {
    let r;
    try { r = await fetch(path, { ...opts, headers: { "x-jp-key": key, ...(opts.headers || {}) } }); } catch { throw err("network"); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw err(r.status === 403 ? "forbidden" : "http_" + r.status, { message: d.error || "" });
    return d;
  }

  const docs = new Map(); // "roles/<id>" -> data
  const subs = new Set();
  let rev = 0, fromCache = true, pending = 0, live = false;
  try { const c = JSON.parse(localStorage.getItem(CACHE_LS) || "null"); if (c && Array.isArray(c.docs)) for (const [p, d] of c.docs) docs.set(p, d); } catch { /* no cache */ }
  const saveCache = () => { try { localStorage.setItem(CACHE_LS, JSON.stringify({ docs: [...docs] })); } catch { /* full */ } };
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));

  function snap(s) {
    const metadata = { fromCache, hasPendingWrites: pending > 0 };
    if (s.kind === "col") {
      const pre = s.path + "/";
      const list = [...docs].filter(([p]) => p.startsWith(pre)).map(([p, d]) => ({ id: p.slice(pre.length), exists: true, data: () => clone(d) }));
      return { docs: list, size: list.length, empty: !list.length, metadata };
    }
    const d = docs.get(s.path);
    return { id: s.path.split("/").pop(), exists: d !== undefined, data: () => clone(d), metadata };
  }
  const fire = () => subs.forEach(s => { try { s.cb(snap(s)); } catch (e) { console.error(e); } });

  let failed = false;
  async function pull() {
    try {
      const d = await api("/api/data" + (rev ? "?rev=" + rev : ""));
      failed = false;
      if (d.same) { if (fromCache) { fromCache = false; fire(); } return; }
      if (pending) return; // a save is in flight; the next check catches up
      docs.clear();
      for (const x of d.docs || []) docs.set(x.path, x.data);
      rev = d.rev; fromCache = false; saveCache(); fire();
    } catch (e) {
      if (e.code === "forbidden" && !failed) { failed = true; subs.forEach(s => s.err && s.err(e)); }
    }
  }
  function start() {
    if (live) return; live = true;
    pull();
    setInterval(() => { if (!document.hidden) pull(); }, 30000);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) pull(); });
    addEventListener("online", pull);
  }

  async function update(path, data) {
    const before = docs.get(path);
    if (before === undefined) throw err("not_found");
    docs.set(path, { ...before, ...clone(data) });
    pending++; fire();
    try {
      const r = await api("/api/data", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ op: "update", path, data }) });
      if (r.rev === rev + 1) rev = r.rev;
      saveCache();
    } catch (e) { docs.set(path, before); throw e; }
    finally { pending--; fire(); }
  }

  const sub = (kind, path) => (cb, e) => { const s = { kind, path, cb, err: e }; subs.add(s); start(); queueMicrotask(() => cb(snap(s))); return () => subs.delete(s); };
  const docRef = path => ({ id: path.split("/").pop(), path, update: data => update(path, data), onSnapshot: sub("doc", path) });
  const db = { doc: docRef, collection: name => ({ doc: id => docRef(name + "/" + id), onSnapshot: sub("col", name) }) };

  // Saving a packet: the share sheet on a phone (Save to Files, Mail, AirDrop), a normal download elsewhere.
  const downloads = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data]);
      const name = String(filename || "packet").replace(/[\\/:*?"<>|]+/g, " ");
      if (navigator.canShare && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
        const file = new File([blob], name, { type: blob.type });
        if (navigator.canShare({ files: [file] })) {
          try { await navigator.share({ files: [file] }); return; }
          catch (x) { if (x && x.name === "AbortError") throw err("declined"); }
        }
      }
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    },
  };
  window.claude = { use: async name => { if (name === "db") return db; if (name === "downloads") return downloads; throw err("not_granted"); } };

  // Packet files open in the share sheet on a phone (Save to Files, Mail, AirDrop) instead of trapping the app on a PDF.
  document.addEventListener("click", async e => {
    const a = e.target.closest && e.target.closest('a[href^="/_blob/"]');
    if (!a || a.hasAttribute("data-dl") || !navigator.canShare || !/iPhone|iPad|Android/i.test(navigator.userAgent)) return;
    e.preventDefault();
    try {
      const r = await fetch(a.getAttribute("href"));
      if (!r.ok) throw 0;
      const blob = await r.blob();
      const ext = { "application/pdf": ".pdf", "text/markdown": ".md", "text/plain": ".txt", "application/zip": ".zip" }[blob.type] || "";
      let name = (a.dataset.name || a.textContent || "packet").trim().replace(/[\\/:*?"<>|]+/g, " ");
      if (ext && !name.toLowerCase().endsWith(ext)) name += ext;
      const file = new File([blob], name, { type: blob.type });
      if (!navigator.canShare({ files: [file] })) throw 0;
      await navigator.share({ files: [file] });
    } catch (x) {
      if (!(x && x.name === "AbortError")) location.href = a.getAttribute("href");
    }
  });

  if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js").catch(() => {}));
})();
