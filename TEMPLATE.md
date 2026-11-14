# Umami v3 Privacy-First Web Analytics: composer spec

Listing name: **Umami v3 Privacy-First Web Analytics**
Description (74 chars): Cookie-free Google Analytics alternative with Postgres and a secure login.
Category: Analytics. Icon: `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/umami.svg`
Repository: `baranberkay96/umami-railway` (this folder is the repo root).

## Services

| Service | Source | Public | Volume | Healthcheck |
|---|---|---|---|---|
| Umami | repo `/services/umami` (Dockerfile `FROM ghcr.io/umami-software/umami:3.5.0@sha256:b64f…5dbc` + bcryptjs 3.0.3 + boot helper) | domain → 3000 | none | `/api/heartbeat`, 600 s |
| Postgres | image `ghcr.io/railwayapp-templates/postgres-ssl:18.6@sha256:4fc8…c863` (= `:18`, checked 2026-11-14) | no | `/var/lib/postgresql/data` | — |

Umami v3 supports PostgreSQL only (MySQL support ended with v2), so Postgres is the only option.

## Boot sequence (Umami)

`railway-umami.sh` repeats Umami's `scripts/start-docker.sh` with three additions:

1. `PORT` check (non-numeric or out of range → 3000 + warning).
2. `railway-admin.mjs wait-db`: Umami's Prisma client runs `SELECT 1` every 3 s, up to 10 min.
3. `scripts/check-db.js` (connection, version, `prisma migrate deploy`), retried 5× with 10 s gaps.
4. `scripts/update-tracker.js` (honours `COLLECT_API_ENDPOINT`).
5. `railway-admin.mjs admin` on the seeded user (`41e2b680-…`, `admin`):
   - stored hash is the seeded `umami` hash, or our lock marker, or `UMAMI_ADMIN_PASSWORD_SYNC=true` → set bcrypt(`UMAMI_ADMIN_PASSWORD`, 10) unless it already matches;
   - otherwise the password is managed in Umami and kept;
   - unusable variable (< 8 chars, > 72 bytes, or `umami`): seeded → replaced by a lock marker (`!railway-locked!` + random hex, not a bcrypt hash, so no password matches); locked/real password → kept; warning in the log. The deploy never fails on the value (STANDARD 8.29).
   - database errors: 5 attempts, then exit 1 — the server never starts with the default password (fail closed).
6. `export HOSTNAME=0.0.0.0` (Podman sets HOSTNAME to the container name) and `exec node server.js`.

Because step 5 runs before the server listens, the public domain never serves a login that accepts admin/umami.
Umami 3.5.0's own "change the seeded password" prompt never appears (the hash is no longer the seeded one).

## Improvements over market templates

Market (2026-11, from the caller's scan): Umami ≈165 recent deploys, leader ≈1.7k active, health 96. Typical gaps we guard against (common in community templates, not checked one by one):

- Default admin/umami left active on a public domain → replaced before the server starts, verified by test.
- Unpinned images (`postgresql-latest`, `latest`) → tag + digest.
- `APP_SECRET` missing or hard-coded → generated with `secret()`.
- Crash loops while Postgres initialises → DB wait + retried migrations.
- Podman `HOSTNAME` binding problem handled like upstream's script.
- Telemetry off.

## Resources

Measured on Railway, test project, 2026-11-14 (Umami 3.5.0, Postgres 18.6):

| Service | Idle, no limit | Under a 0.5 GB limit (with login, website setup, pageview) | CPU idle |
|---|---|---|---|
| Umami | 0.11-0.16 GB | 0.17-0.31 GB (includes the redeploy overlap); all checks passed | ~0 vCPU |
| Postgres | 0.06-0.10 GB | — | ~0 vCPU |

Estimated cost for a small site: ~0.25 GB RAM ≈ $2.5/month + a little CPU and volume ≈ **$2-4/month**.
Plans: Free, Trial, Hobby and Pro. Volume size grows with traffic (Free/Trial volumes are small).

Railway prices: RAM $10/GB-month, vCPU $20/vCPU-month, volume $0.15/GB-month.

## Verification checklist

1. Both services SUCCESS; `GET /api/heartbeat` 200; `/script.js` 200.
2. `POST /api/auth/login` admin/umami → 401.
3. admin + `UMAMI_ADMIN_PASSWORD` → 200, `passwordChangeRequired: false`.
4. Add a website through `/api/websites`, send a pageview to `/api/send` with a browser User-Agent, `/api/websites/{id}/stats` shows it.
5. Memory idle and after traffic; boot under a 0.5 GB limit (Free plan).

## Open questions

- `TRACKER_SCRIPT_NAME` is read in `next.config.ts` at build time; with a prebuilt image it may not apply at runtime, so the README does not promise it.
