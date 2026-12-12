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
| `npm test` | Unit tests (Access JWT checks, user rules, permissions) |
| `npm run db:migrate:local` | Apply new migrations locally |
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

1. Cloudflare dashboard, Zero Trust, Settings, Authentication: turn on **One-time PIN**.
2. Access, Applications, **Add an application**, Self-hosted. Add two destinations on
   `carsfrancistown.com`: path `admin` and path `api/admin`. A session of 24 hours suits staff.
3. Policy: action **Allow**, include **Everyone**, login method One-time PIN. Anyone who
   proves an email gets past Access, and the Worker sends anyone not in `users` to a
   "you don't have access yet" page (403). The free Zero Trust plan covers 50 people.
4. Copy the application's **Audience (AUD) tag** into `ACCESS_AUD`, and the team domain
   (`<team>.cloudflareaccess.com`) into `ACCESS_TEAM_DOMAIN`.
5. Put the owner's email in `OWNER_EMAIL`. The first time that address signs in, the
   Worker creates it as an Owner. After that, more people are added in Dashboard, Users.

The Worker checks the `Cf-Access-Jwt-Assertion` token on every dashboard request: the
signature against the team's public keys, the AUD tag, the issuer and the expiry. If the two
Access settings are empty, every dashboard request is refused, and so is any request that
reaches the Worker without going through Access (for example on the `workers.dev` address).

Rules the API enforces: only owners manage users, see the audit log and change settings;
there is always at least one active owner; an owner can't remove their own access; people
who have signed in are deactivated, not deleted, so their history stays.

## Deploying

Full steps are written in Phase 9. In short:

1. `wrangler d1 create carsfrancistown`, then put the id in `wrangler.toml`.
2. `wrangler r2 bucket create carsfrancistown-media`
3. `npm run db:migrate:remote`
4. Set up Cloudflare Access (below), and fill in `ACCESS_TEAM_DOMAIN`,
   `ACCESS_AUD` and `OWNER_EMAIL` in `wrangler.toml`.
5. `wrangler secret put AI_API_KEY`
6. `npm run deploy`
