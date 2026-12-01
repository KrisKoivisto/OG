// The Home Screen manifest, with the key baked into where the app starts.
// iPhones differ on whether an installed app opens at the manifest's start_url or at the page it was added from.
// The install link already carries the key; this makes the start_url carry it too, so both roads open unlocked.
// GET /api/manifest?k=KEY
import { authed } from "../lib/jp.mjs";

export const config = { path: "/api/manifest" };

export default async req => {
  const key = new URL(req.url).searchParams.get("k") || "";
  const m = {
    name: "Job Packets", short_name: "Job Packets", description: "Every role, its match score and its packet.",
    display: "standalone", background_color: "#111312", theme_color: "#111312", scope: "/",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  if (authed(req)) m.start_url = "/?k=" + encodeURIComponent(key);
  return new Response(JSON.stringify(m), { headers: { "content-type": "application/manifest+json", "cache-control": "no-store" } });
};
