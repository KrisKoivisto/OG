// Packet files (resumes, letters) and the logo sheet. Reading one needs the app key: these are private documents.
// The refresh run's weaker key can add a file but never read one.
// GET  /_blob/:id?k=KEY        -> the file
// POST /api/asset?id=<32 hex>  -> body is the file, content-type set; the id is the one the roles already point at
import { json, authed, syncAuthed, files, OK_ID } from "../lib/jp.mjs";

export const config = { path: ["/_blob/:id", "/api/asset"] };

const TYPES = /^(application\/pdf|application\/zip|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|text\/(plain|markdown)|image\/(png|jpeg|webp|gif|svg\+xml))$/;
const MAX = 8 * 1024 * 1024;

export default async (req, context) => {
  const url = new URL(req.url);
  const s = files();
  if (url.pathname.startsWith("/_blob/")) {
    if (!authed(req)) return json({ error: "Not allowed." }, 403);
    const id = decodeURIComponent(context.params.id || "");
    if (!OK_ID.test(id)) return new Response("Not found", { status: 404 });
    const r = await s.getWithMetadata(id, { type: "arrayBuffer" });
    if (!r) return new Response("Not found", { status: 404 });
    return new Response(r.data, { headers: { "content-type": (r.metadata && r.metadata.type) || "application/octet-stream", "cache-control": "private, max-age=86400", "x-robots-tag": "noindex" } });
  }
  if (!syncAuthed(req)) return json({ error: "Not allowed." }, 403);
  if (req.method !== "POST") return json({ error: "Method not allowed." }, 405);
  const id = url.searchParams.get("id") || "";
  if (!OK_ID.test(id)) return json({ error: "Bad id." }, 400);
  const type = (req.headers.get("content-type") || "").split(";")[0].trim();
  if (!TYPES.test(type)) return json({ error: "That file type isn't allowed." }, 415);
  const buf = await req.arrayBuffer();
  if (!buf.byteLength || buf.byteLength > MAX) return json({ error: "File is empty or over 8 MB." }, 413);
  await s.set(id, buf, { metadata: { type, at: new Date().toISOString() } });
  return json({ id, url: "/_blob/" + id });
};
