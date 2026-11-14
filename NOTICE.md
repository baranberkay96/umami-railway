# Notice

## Upstream software

This repository contains Railway configuration and a small boot helper only. Umami is pulled at build time from its official image; it is not stored in this repository.

| Software | License | Source (publisher) |
|---|---|---|
| Umami | MIT, Copyright (c) 2022 Umami Software, Inc. | `ghcr.io/umami-software/umami:3.5.0@sha256:b64f40400d77bcadd39cf5c62a1e368c99524ca442024f96e1133355a19a5dbc` (Umami Software) |
| bcryptjs 3.0.3 | BSD-3-Clause, Copyright (c) 2012 Nevins Bartolomeo, (c) 2012 Shane Girish, (c) 2025 Daniel Wirtz | npm release tarball, downloaded at build time and checked against its sha512 integrity; not stored in this repository |
| Prisma client and PostgreSQL adapter (used by the boot helper from inside the Umami image) | Apache-2.0 | shipped in the Umami image |
| PostgreSQL 18 | PostgreSQL License | `ghcr.io/railwayapp-templates/postgres-ssl:18.6@sha256:4fc833b43d2aaf6ecc9b18615f5533602b723a32d0e2efe2dae8ca0f7217c863` (Railway; MIT-licensed image repository) |

Umami's MIT license: https://github.com/umami-software/umami/blob/v3.5.0/LICENSE. bcryptjs' license: https://github.com/dcodeIO/bcrypt.js/blob/main/LICENSE.

## Verified against

| What | Upstream file | Ref | Checked |
|---|---|---|---|
| Latest release | GitHub release `v3.5.0` (2026-11-12), ghcr.io tags `3.5.0` / `3.5` / `latest` | `v3.5.0` | 2026-11-14 |
| Container start steps (check-db, update-tracker, `HOSTNAME=0.0.0.0`, `node server.js`) | `scripts/start-docker.sh`, `scripts/check-db.js`, `scripts/update-tracker.js`, `Dockerfile` | `v3.5.0` | 2026-11-14 |
| Seeded admin account (id, username `admin`, bcrypt hash of `umami`) | `prisma/migrations/01_init/migration.sql`, `src/lib/password.ts` | `v3.5.0` | 2026-11-14 |
| Password hashing (bcryptjs, 10 rounds), minimum length 8, login check | `src/lib/password.ts`, `src/app/api/me/password/route.ts`, `src/app/api/auth/login/route.ts`, `package.json` (`bcryptjs` ^3.0.2) | `v3.5.0` | 2026-11-14 |
| User table (`password` varchar(60), soft delete) | `prisma/schema.prisma` | `v3.5.0` | 2026-11-14 |
| Health endpoint | `src/app/api/heartbeat/route.ts` | `v3.5.0` | 2026-11-14 |
| Collection endpoint and bot filter used by the deploy test | `src/app/api/send/route.ts` | `v3.5.0` | 2026-11-14 |
| Client IP headers (Railway sends `X-Real-IP`) | `src/lib/ip.ts` | `v3.5.0` | 2026-11-14 |
| Image layout (`/app/scripts`, `/app/generated/prisma/client.js`, bcryptjs bundled into the server build, not in `node_modules`) | amd64 registry layers of `umami:3.5.0` | 3.5.0 | 2026-11-14 |
| bcryptjs release and integrity | npm registry metadata for `bcryptjs` 3.0.3 | 3.0.3 | 2026-11-14 |
| Railway Postgres image (`18.6` = `18`) | ghcr.io tags of `railwayapp-templates/postgres-ssl` | 18.6 | 2026-11-14 |

## Adapted code

| Our file | Source | Changes |
|---|---|---|
| `services/umami/railway-umami.sh` | Steps of Umami's `scripts/start-docker.sh` (MIT) | Postgres wait, retried migrations, PORT fallback, admin password step before the server starts |
| `services/umami/railway-admin.mjs` | Written for this template; uses Umami's Prisma client the way `scripts/check-db.js` does | — |

## Trademarks

"Umami" is a trademark of Umami Software; "Railway" and "PostgreSQL" belong to their respective owners. This is a community template and is not affiliated with or endorsed by them.
