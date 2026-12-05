// The board's data.
// GET  /api/data             -> { rev, docs: [{ path, data }] }   (?rev=N answers { rev, same: true } when nothing changed)
// POST /api/data  { op: "set" | "update" | "delete", path, data }  -> { rev }
// Paths are "roles/<id>" and "config/app". A change the app makes to a role is also kept in an outbox,
// so the sync can carry it back to where the job runs write (see sync.mjs).
import { json, authed, readRev, readState, writeState } from "../lib/jp.mjs";

export const config = { path: "/api/data" };

const OK_ID = /^[A-Za-z0-9_\-.~:@+]{1,200}$/;

function apply(state, w) {
  const [col, id, extra] = String(w.path || "").split("/");
  if (extra !== undefined || !OK_ID.test(id || "") || (col !== "roles" && col !== "config")) throw Object.assign(new Error("Bad path."), { code: 400 });
  const bag = col === "roles" ? state.roles : state.config;
  if (w.op === "delete") { delete bag[id]; delete state.outbox[id]; return; }
  const data = w.data && typeof w.data === "object" && !Array.isArray(w.data) ? w.data : null;
  if (!data) throw Object.assign(new Error("Missing data."), { code: 400 });
  if (w.op === "set") { bag[id] = data; return; }
  if (w.op !== "update") throw Object.assign(new Error("Unknown op."), { code: 400 });
  if (!bag[id]) throw Object.assign(new Error("No such document."), { code: 404 });
  const next = { ...bag[id] };
  for (const [k, v] of Object.entries(data)) { if (v && typeof v === "object" && v.__delete__ === true) delete next[k]; else next[k] = v; }
  bag[id] = next;
  if (col === "roles") state.outbox[id] = { patch: { ...((state.outbox[id] || {}).patch || {}), ...data }, at: new Date().toISOString() };
}

export default async req => {
  if (!authed(req)) return json({ error: "Not allowed." }, 403);
  try {
    if (req.method === "GET") {
      const rev = await readRev();
      const since = Number(new URL(req.url).searchParams.get("rev"));
      if (since && since === rev) return json({ rev, same: true });
      const s = await readState();
      const docs = [
        ...Object.entries(s.roles).map(([id, data]) => ({ path: "roles/" + id, data })),
        ...Object.entries(s.config).map(([id, data]) => ({ path: "config/" + id, data })),
      ];
      return json({ rev, docs });
    }
    if (req.method === "POST") {
      const body = await req.json();
      const state = await readState();
      for (const w of body.op === "batch" ? (Array.isArray(body.writes) ? body.writes.slice(0, 500) : []) : [body]) apply(state, w);
      return json({ rev: await writeState(state) });
    }
    return json({ error: "Method not allowed." }, 405);
  } catch (e) {
    return json({ error: e.message }, e.code || 500);
  }
};
