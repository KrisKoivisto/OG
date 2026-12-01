# Job Packets (the app)

Kris's job-hunt board as a real app: its own icon, opens full screen, no Claude bar. Same board as the
[Job Packets page in Claude](https://claude.ai/artifact/NjoEEKX8JRkEkUy27fJioG), running on its own server.

> **Stopgap home.** This folder is parked in the OG repo because a new repo couldn't be created from the
> cloud session. It belongs in its own private `job-packets` repo. Move it there, then delete it here.

## What's where

| Path | What it is |
|---|---|
| `public/index.html` | The app. Built by `scripts/build.mjs`, don't edit by hand. |
| `public/app.webmanifest`, `public/icons/`, `public/sw.js` | What makes it a Home Screen app: name, icon, full screen, opens offline. |
| `src/runtime.js` | Lets the page talk to this server instead of Claude. |
| `netlify/functions/data.mjs` | The roles. `GET/POST /api/data` |
| `netlify/functions/asset.mjs` | Packet files and the logo sheet. `GET /_blob/:id`, `POST /api/asset` |
| `netlify/functions/sync.mjs` | Brings in new roles from the Claude page and hands back anything marked in the app. `POST /api/sync` |
| `public/tools/sync.py` | Small helper the sync run uses. Holds no secrets. |
| `seed/` | Not committed. Company lists the build lifts out of the page so they stay out of this public repo. |

## How it's locked

One key, set on the server as `JP_KEY`. The install link carries it (`/?k=...`). Every data and file request
needs it, packet PDFs included. No key, no roles.

## Build

```
node scripts/build.mjs <saved copy of the Claude page's index.html>
```

## Keeping it fresh

The job runs still write to the Claude page. A sync copies that page's roles into the app and carries
"Mark applied" taps from the app back to the page:

1. Export the page's `roles` to a folder of JSON files.
2. `JP_SITE=... JP_KEY=... python3 public/tools/sync.py push <folder>`
3. For each `writeback` in the answer, update that role on the Claude page, then `sync.py ack <id>`.
4. For each `missingFiles` id, download that file from the page and `sync.py file <id> <path>`.

## Hosting

Netlify. Publish folder `public`, functions in `netlify/functions`, data in Netlify Blobs
(`jp-db`, `jp-files`). One environment variable: `JP_KEY`. Live at job-packets-kk.netlify.app.

Deploy from this folder: `netlify deploy --prod --no-build --site job-packets-kk --dir public --functions netlify/functions`
