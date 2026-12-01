// Keeps the app in step with the place the job runs write (the Job Packets page inside Claude).
// POST /api/sync      { roles: [{ id, data }], config? }  -> { rev, roles, added, removed, writeback: [{ id, patch }], missingFiles: [id] }
//   The roles sent replace the board. A change made in the app that hasn't been carried back yet stays on top.
// POST /api/sync/ack  { ids: [...] }                       -> { rev }   those changes have been carried back
import { json, syncAuthed, readState, writeState, files, OK_ID } from "../lib/jp.mjs";

export const config = { path: ["/api/sync", "/api/sync/ack"] };

const blobIds = v => [...JSON.stringify(v || "").matchAll(/\/_blob\/([0-9a-f]{32})/g)].map(m => m[1]);

export default async req => {
  if (!syncAuthed(req)) return json({ error: "Not allowed." }, 403);
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const body = await req.json().catch(() => ({}));
  const state = await readState();

  if (new URL(req.url).pathname.endsWith("/ack")) {
    for (const id of Array.isArray(body.ids) ? body.ids : []) delete state.outbox[String(id)];
    return json({ rev: await writeState(state) });
  }

  const incoming = (Array.isArray(body.roles) ? body.roles : []).filter(r => r && typeof r.id === "string" && r.data && typeof r.data === "object");
  const before = Object.keys(state.roles).length;
  // A half-read export must never wipe the board.
  if (before > 20 && incoming.length < before / 2) return json({ error: `Refused: ${incoming.length} roles sent, the board has ${before}.` }, 409);

  const next = {};
  for (const r of incoming) next[r.id] = state.outbox[r.id] ? { ...r.data, ...state.outbox[r.id].patch } : r.data;
  const added = incoming.filter(r => !state.roles[r.id]).length;
  const removed = Object.keys(state.roles).filter(id => !next[id]).length;
  for (const id of Object.keys(state.outbox)) if (!next[id]) delete state.outbox[id];
  state.roles = next;
  if (body.config && typeof body.config === "object") state.config.app = body.config;
  const rev = await writeState(state);

  const have = new Set((await files().list()).blobs.map(b => b.key));
  const want = new Set([...blobIds(state.roles), ...blobIds(state.config)].filter(id => OK_ID.test(id)));
  return json({
    rev, roles: incoming.length, added, removed,
    writeback: Object.entries(state.outbox).map(([id, o]) => ({ id, patch: o.patch })),
    missingFiles: [...want].filter(id => !have.has(id)),
  });
};
