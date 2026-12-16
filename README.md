# carsfrancistown.com

Classified adverts for vehicles and motoring services in Francistown, Botswana.
One Cloudflare Worker serves the React app and the API, with D1 (database),
R2 (photos) and a daily cron for advert expiry. Runs on Cloudflare's free plan.

| Layer | Choice |
|---|---|
| Frontend | React + Vite + TypeScript, React Router (declarative mode), Tailwind CSS v4 |
| API | Cloudflare Worker with Hono (`worker/`) |
| Database | Cloudflare D1, SQL migrations in `migrations/` |
| Photos | Cloudflare R2, served by the Worker at `/img/*` |
| Login | Cloudflare Access (email one-time PIN) + `users` table for roles |

## Local development

Requirements: Node 22+.

```bash
npm install
cp .dev.vars.example .dev.vars   # local-only settings (gitignored)
npm run setup                    # apply migrations + load sample data
npm run dev                      # http://localhost:5173
```

`npm run dev` runs Vite with the Cloudflare plugin: the real Worker runs in
workerd with a local D1 database and R2 bucket (stored in `.wrangler/state`),
and the React app hot-reloads.

### Sample data

`npm run seed` wipes and reloads sample data: 5 dealers, 30 adverts with
placeholder photos (some expired, some expiring soon), and two users:

| Email | Role |
|---|---|
| `owner@example.com` (or `OWNER_EMAIL` in `.dev.vars`) | Owner |
| `staff@example.com` | Staff |

`npm run db:reset:local` deletes all local data and runs setup again.

### Dashboard login in development

Cloudflare Access isn't available locally, so a **dev-only bypass** pretends
`DEV_AUTH_EMAIL` (from `.dev.vars`) is signed in. To test other users, open
`/admin` and use the "Dev: switch user" links, or visit
`/api/dev/login-as?email=staff@example.com`.

The bypass only works when **both** `ENVIRONMENT=development` **and** the
request is to `localhost`/`127.0.0.1`. Production sets `ENVIRONMENT=production`
in `wrangler.toml`, and `.dev.vars` is never deployed.

### Useful scripts

| Script | What it does |
|---|---|
| `npm run dev` | Local dev server (Worker + React) |
| `npm run build` | Typecheck and build |
| `npm run typecheck` | TypeScript only |
| `npm run setup` | Migrate local D1 and seed |
| `npm run seed` | Reload sample data |
| `npm test` | Unit tests (Access, permissions, lifecycle, search, SEO, chat, reports, headers) |
| `npm run db:migrate:local` | Apply new migrations locally |
| `npm run db:migrate:remote` | Apply new migrations to the live database (before deploying them) |
| `npm run backup` | Save a copy of the live database to `backups/` (see Backups) |
| `npm run deploy` | Build and publish to Cloudflare |
| `npm run cf-typegen` | Regenerate `worker/worker-configuration.d.ts` after editing `wrangler.toml` |

### Sample photos

`npm run seed` uses real car photos when `scripts/.seed-images/` exists (it is gitignored). Fetch them once with `node scripts/fetch-seed-photos.mjs`: openly licensed images from Wikimedia Commons (CC0, public domain, CC BY, CC BY-SA). Authors and licences are in `scripts/.seed-images/credits.json`. These are development samples only. Without the folder the seed falls back to drawn placeholders. Live adverts use the dealers' own photos.

## Project layout

```
src/public-site   public pages (small bundle)
src/admin         dashboard (lazy-loaded chunk, never loaded by visitors)
src/shared        types, enums, formatters (price, phone), shared by app + Worker
worker/           Hono app: API, images, SEO, cron
migrations/       D1 SQL migrations
scripts/          seed, local reset, list generator
```

## Decisions

- **Images** are served through the Worker at `/img/<key>` (not a public R2
  bucket): one origin, a simpler CSP and no extra DNS record. Keys contain a
  UUID, so responses are cached for a year as `immutable`.
- **Timestamps** are stored as integer milliseconds (UTC). Dates are shown in
  Africa/Gaborone time.
- **Features** are stored in a `listing_features` join table so the public site
  can filter by feature (e.g. Diff lock).
- **Stock numbers** (`CF-00001`) come from a counter in `app_meta`, so they're
  never reused, even after adverts are purged.
- **React Router declarative mode** is used instead of the data router to save
  ~17 KB of public JavaScript.
- The Cloudflare Vite plugin is pinned to v1, because v2 no longer reads
  `wrangler.toml`.
- `vite build` copies `.dev.vars` into `dist/` for `vite preview`. It is not
  uploaded by `wrangler deploy`, and `dist/` is gitignored.

## Dashboard sign-in (Cloudflare Access)

Access does the sign-in (a one-time code sent by email). The app then decides who
gets in from its own `users` table, so the owner adds and removes staff in the
dashboard and never has to change Access.

1. Cloudflare dashboard, **Zero Trust** (set up a team name the first time; the free plan
   covers 50 people). Settings, Authentication: make sure **One-time PIN** is on.
2. Access, Applications, **Add an application**, **Self-hosted**. Add two public
   hostnames with paths, on the site's address: path `admin` and path `api/admin`.
   - On the preview that's `carsfrancistown.<subdomain>.workers.dev`.
   - At launch it's `carsfrancistown.com` (add these two and remove the preview ones).
   Only the dashboard is behind Access; the public site stays open. A session of 24 hours suits staff.
3. Policy: action **Allow**, include **Everyone**, login method One-time PIN. Anyone who
   proves an email gets past Access, and the Worker sends anyone not in `users` to a
   "you don't have access yet" page (403).
4. Open the application again and copy its **Application Audience (AUD) Tag** into
   `ACCESS_AUD` in `wrangler.toml`. Put the team domain (`<team>.cloudflareaccess.com`,
   shown in Zero Trust, Settings) into `ACCESS_TEAM_DOMAIN`.
5. Put the owner's email in `OWNER_EMAIL`. The first time that address signs in, the
   Worker creates it as an Owner. After that, more people are added in Dashboard, Users.
6. `npm run deploy` so the Worker gets the new values.

The Worker checks the `Cf-Access-Jwt-Assertion` token on every dashboard request: the
signature against the team's public keys, the AUD tag, the issuer and the expiry. If the two
Access settings are empty, every dashboard request is refused, and so is any request that
reaches the Worker without going through Access.

Rules the API enforces: only owners manage users, see the audit log and change settings;
there is always at least one active owner; an owner can't remove their own access; people
who have signed in are deactivated, not deleted, so their history stays.

## Deploying

`npm run deploy` builds the app and publishes it with Wrangler, to whichever Cloudflare
account `npx wrangler login` signed in to. Database changes go first:
`npm run db:migrate:remote`, then `npm run deploy`.

### Where it runs

The site is live on **carsfrancistown.com** (the domain is registered at Namecheap, with
Cloudflare's nameservers, in the same Cloudflare account as the Worker):

- `routes` in `wrangler.toml` attach `carsfrancistown.com` and `www.carsfrancistown.com`
  to the Worker as custom domains. The Worker sends http to https and www to the
  address without www (`wwwRedirect` in lib/security-headers.ts).
- `SITE_URL` is `https://carsfrancistown.com`: canonical links, the sitemap and WhatsApp
  previews use it.
- The `workers.dev` address still works (useful for testing), but only `SITE_URL`'s host
  may ever be indexed, so it never shows up on Google as a copy of the site.
- `SEARCH_INDEXING = "off"` until the demo content is gone (Launch, below): `robots.txt`
  blocks everything and every response sends `X-Robots-Tag: noindex`.
- The live database is in Western Europe (`weur`), the closest D1 region to Botswana.
  Local development keeps its own database (`preview_database_id`), so `npm run dev`
  never touches live data.
- The edge cache (lib/edge-cache.ts) works on the custom domain only.

### Setting up on a new Cloudflare account

This is what was done for the preview, and what to repeat on the owner's account.

1. `npx wrangler login`
2. Turn on R2 in the Cloudflare dashboard (R2 Object Storage). It asks for a payment card
   even on the free plan; 10 GB is free, far more than this site needs.
3. `npx wrangler d1 create carsfrancistown --location weur`, and put the id it prints in
   `database_id` in `wrangler.toml` (leave `preview_database_id` as it is).
4. `npx wrangler r2 bucket create carsfrancistown-media`
5. `npm run db:migrate:remote`
6. Fill in `[vars]` in `wrangler.toml`: `SITE_URL`, `OWNER_EMAIL`, and the two Access values
   (section above).
7. Set `DATA_KEY` (AI chat section below), so the Owner can add the AI key in the dashboard.
8. `npm run deploy`. The first deploy prints the `workers.dev` address.

To move from the preview account to the owner's: do steps 1 to 6 on the owner's account,
copy the data across with `npm run backup` and
`npx wrangler d1 execute DB --remote --file backups/<file>.sql` (into the new, migrated
database: skip the `CREATE TABLE` lines, or restore into an empty database instead of
migrating it), copy the photos (for example with `rclone`, or by re-uploading), then deploy.

### Launch on carsfrancistown.com

Done: the domain is bought and on Cloudflare, attached to the Worker, and `SITE_URL`
points at it. Still to do:

1. In Access, add the `admin` and `api/admin` paths on `carsfrancistown.com` to the
   application (step 2 of the sign-in section). Once signing in there works, remove the
   `workers.dev` ones.
2. Remove the demo content: in the dashboard, delete each demo dealer and choose
   "also delete all their adverts". That deletes their photos too.
3. Set `SEARCH_INDEXING = "on"` in `wrangler.toml` and `npm run deploy`. Then in Google
   Search Console add the site, paste the verification code in Settings, SEO, and submit
   `https://carsfrancistown.com/sitemap.xml`.

## AI chat

The chat sends visitors' questions to an OpenAI-compatible API (Groq by default; the client
pays the provider). The model can only search live adverts and look up dealers through two
tools that read D1, so it can't make adverts up. Links in its answers are added by the
Worker, only for adverts its searches returned. No conversations are stored, only a daily
message count.

The Owner adds the provider key in the dashboard: **Site settings, AI chat, AI service key**.
They choose Groq or OpenAI, paste the key and an optional model; the Worker checks it against
the provider's `/models` endpoint, encrypts it with AES-GCM under the `DATA_KEY` Worker
secret and stores it in D1 (`app_secrets`). The key never goes back to a browser (the
screen shows only its last 4 characters), and database exports hold only ciphertext.
Adding, replacing and removing it are in the audit log, without the key.

`DATA_KEY` is 32 random bytes, base64, set once per deployment:

```sh
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" | npx wrangler secret put DATA_KEY
```

If `DATA_KEY` is lost or changed, saved keys can't be read: the Owner adds the key again.
Developers can still set `AI_API_KEY` (with `AI_BASE_URL` and `AI_MODEL` in
`wrangler.toml`) as a fallback; a key saved in the dashboard takes precedence.

Until a key exists, the chat stays hidden even when switched on, and the settings screen
says so. Groq's `llama-3.1-8b-instant` is the cheapest default; if its answers are poor at
choosing searches, `llama-3.3-70b-versatile` is better and still cheap. OpenAI defaults to
`gpt-4.1-mini`.

Limits: 500 characters a message, 12 messages a chat, 20 messages per visitor per 10
minutes (plus a burst limit at the edge), the owner's daily cap, and 400 tokens a reply.
When a limit is hit the chat says it's busy and offers the site's WhatsApp number.

## Backups

Mistakes in the dashboard are covered by the expired bin and the audit log. For everything
else:

```bash
npm run backup              # live database -> backups/carsfrancistown-YYYY-MM-DD-HHMM.sql (UTC)
npm run backup -- --local   # the local database
```

The file holds every table as SQL. Keep a copy off the computer (for example Google Drive),
weekly and before big changes. `backups/` is gitignored. To restore into an empty database:
`npx wrangler d1 execute DB --remote --file backups/<file>.sql`.

D1 also keeps history on its own (Time Travel, 7 days on the free plan):
`npx wrangler d1 time-travel restore DB --timestamp=<when>` puts the whole database back
to that moment.

Photos are in R2 and aren't in the backup file. They are kept until an advert is deleted
for good. To keep your own copy, sync the bucket with `rclone`.

## Security

- Dashboard: Cloudflare Access plus a check of the Access token and the user's role on every
  dashboard API call; owner-only actions are refused on the server (403), not just hidden.
- Every request body and query is validated with Zod; every SQL value is a bound parameter.
- Uploads: image types only, checked by magic bytes, with size and dimension limits.
- All text from the database is escaped when the Worker puts it into HTML and inline JSON.
- Rate limits on search, advert views and the chat.
- Headers on every response (lib/security-headers.ts): a Content Security Policy (scripts
  only from the site and Cloudflare Web Analytics; no inline scripts), `X-Content-Type-Options`,
  `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`, and HSTS on https.
- The dev login bypass only works with `ENVIRONMENT=development` on localhost.
- `/api/health` reports whether the Worker can reach the database.
