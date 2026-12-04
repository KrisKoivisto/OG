// Shared bits for the Job Packets backend.
import { getStore } from "@netlify/blobs";

export const env = k => (process.env[k] || "").trim();
export const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

// One key opens the app. It rides in the install link (?k=), then in a header, or in the jp_k cookie the app sets.
export function authed(req) {
  const cookie = (req.headers.get("cookie") || "").split(/;\s*/).find(c => c.startsWith("jp_k=")) || "";
  let fromCookie = ""; try { fromCookie = decodeURIComponent(cookie.slice(5)); } catch { /* bad cookie */ }
  const key = req.headers.get("x-jp-key") || new URL(req.url).searchParams.get("k") || fromCookie;
  return !!env("JP_KEY") && key === env("JP_KEY");
}

// The refresh run gets a second, weaker key. It can send roles and files in, and nothing else:
// it can't read the board or open a packet.
export function syncAuthed(req) {
  const key = req.headers.get("x-jp-sync") || "";
  return authed(req) || (!!env("JP_SYNC_KEY") && key === env("JP_SYNC_KEY"));
}

// The whole board is small (a few hundred KB), so it lives in one blob. A second tiny blob holds the
// revision number, so the app's "anything new?" check never loads the board.
const store = () => getStore({ name: "jp-db", consistency: "strong" });
export async function readRev() { return ((await store().get("rev", { type: "json" })) || { rev: 0 }).rev || 0; }
export async function readState() {
  const s = (await store().get("state", { type: "json" })) || {};
  return { roles: s.roles || {}, config: s.config || {}, outbox: s.outbox || {} };
}
export async function writeState(state) {
  const s = store();
  const rev = (await readRev()) + 1;
  await s.setJSON("state", state);
  await s.setJSON("rev", { rev, at: new Date().toISOString() });
  return rev;
}
export const files = () => getStore({ name: "jp-files", consistency: "strong" });
export const OK_ID = /^[0-9a-f]{32}$/;
