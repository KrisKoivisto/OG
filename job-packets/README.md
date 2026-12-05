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

The Claude page marks its private data (company lists, logo ids, contacts, note drafts, closed postings) with
`/*@private*/ ... /*@/private*/`. The build lifts every marked block into `seed/config.json` (not committed) and
leaves empty stand-ins in `public/index.html`, which is served without the key. The app loads the real values from
its own database (`config/app`, behind the key). The build refuses to finish if any private text would reach the
public file. It stamps the page with `<meta name="jp-build">`, a hash of the page and this folder.

## Keeping it fresh (the 3-hour refresh)

The job runs still write to the Claude page. Every 3 hours the refresh task:

1. Exports the page's `roles` to a folder of JSON files.
2. Reads the page itself and runs the build.
3. `sync.py push <folder> seed/config.json`: roles and private config into the app.
4. Carries each `writeback` (taps made in the app) back to the page, then `sync.py ack <id>`.
5. Copies each `missingFiles` id (packet PDFs, logos) from the page with `sync.py file <id> <path>`.
6. Deploys when the built `jp-build` differs from the live app's.

Logos and packet files are `/_blob/` links. The app sets a `jp_k` cookie so they load with the key.

## Hosting

Netlify. Publish folder `public`, functions in `netlify/functions`, data in Netlify Blobs
(`jp-db`, `jp-files`). One environment variable: `JP_KEY`. Live at job-packets-kk.netlify.app.

Deploy from this folder: `netlify deploy --prod --no-build --site job-packets-kk --dir public --functions netlify/functions`
