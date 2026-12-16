# ASpot

Photo-spot sharing app: browse photography spots on a map, add new spots with photos and location tips.

## Stack

- **Frontend**: React + TypeScript (Vite), Tailwind CSS, `@vis.gl/react-google-maps` with marker clustering, Axios. Package manager: `pnpm`.
- **Backend**: Node.js + Express (TypeScript), PostgreSQL via Prisma, JWT auth, bcrypt password hashing. Package manager: `pnpm`.
- **CI**: `.github/workflows/main.yml` runs backend checks (install, Prisma generate, test, build) and frontend checks (install, lint, build) on pull requests to `main`.

## Repository layout

- `frontend/` — React SPA. Entry `src/main.tsx` → `src/App.tsx` → `src/pages/MapPage.tsx`.
- `backend/` — Express API. Entry `src/server.ts`, routes in `src/routes/`, Prisma schema in `backend/prisma/schema.prisma`.
- `docker-compose.yml` — local PostgreSQL (`postgres:15-alpine`).
- `docs/restoration/v1/` — restoration and Care Loop ledger history.

## API

Base URL defaults to `http://localhost:3000/api` (override with `VITE_API_BASE_URL`).

The backend listener binds only to a literal loopback address, defaulting to `127.0.0.1`, and keeps the existing `PORT` behavior (default `3000`). An optional `HOST` override is accepted only as a literal IPv4 loopback in `127.0.0.0/8` or literal IPv6 `::1`; hostnames (`localhost`), wildcard/non-loopback addresses, IPv4-mapped addresses, zone IDs, and malformed values are rejected before listening. Do not expose the API beyond loopback.

- `GET /health` — liveness check.
- `POST /api/auth/register`, `POST /api/auth/login` — JWT auth.
- `GET /api/spots`, `GET /api/spots/:id` — public spot listing/detail.
- `POST /api/spots`, `PUT /api/spots/:id`, `DELETE /api/spots/:id` — authenticated (Bearer JWT).

## Local development

See the [local operator guide](docs/local-operator.md) for a copy-pasteable, synthetic local flow that uses the real backend (`backend/src/server.ts` via `pnpm dev`, bound only to loopback) and Vite frontend (`pnpm dev`): it starts a **fresh, uniquely labeled, no-volume disposable `postgres:16-alpine` container** (`--rm`, `--restart=no`, 384 MiB / 1 CPU, bounded tmpfs data directory, loopback-only port, no volumes/Compose/existing DB), captures its full container ID, exports the owner/container/opt-in/URL variables, runs the guarded migration + seed script against the disposable `aspot_journey` database, walks through UI login → feed → photo detail → Like/Comment → reload, and covers explicit removal and verification.

Prerequisites: Node.js 20, `pnpm` 10, and local Docker for the fresh disposable Postgres container. No Google Maps API key or map service is needed for the feed/photo/social journey; the map is hidden by default and `VITE_API_BASE_URL` defaults to `http://localhost:3000/api`.

Do **not** run `prisma migrate dev`, `prisma db push`, or the guarded reset script against the existing Compose database (`aesthetic_spot` / volume `pgdata`) or any retained database. `backend/prisma/core-journey-db.sh` drops and recreates its `public` schema, so use it only for the explicitly disposable loopback `aspot_journey` database. The guard requires `ASPOT_CORE_JOURNEY_DISPOSABLE=1`, a loopback `DATABASE_URL` targeting exactly `aspot_journey`, nonempty explicit `ASPOT_CORE_JOURNEY_OWNER_ID`, a full 64-hex `ASPOT_CORE_JOURNEY_CONTAINER_ID`, and a positive read-only `docker inspect --type=container <full-id>` attestation of the running official `postgres` image, exact test-only/owner/database labels, `POSTGRES_DB=aspot_journey`, loopback-only `5432/tcp` publish matching the URL port, bounded tmpfs at `/var/lib/postgresql/data`, no bind/persistent mounts or `volumesFrom`, and restart policy `no`. The three core shell scripts and direct `seed-core-journey.ts` invocation all fail closed before pnpm/Prisma/temp-file/connection/destructive actions.

Backend environment variables for the local flow are `DATABASE_URL`, `JWT_SECRET`, optional `PORT` (default `3000`), and optional `HOST` (literal loopback only, default `127.0.0.1`); the frontend needs no `.env` when the backend runs on `localhost:3000`.

## Checks

```sh
cd backend && pnpm test && pnpm run build
cd frontend && pnpm run lint && pnpm run build
```

## Notes

- No repository license has been chosen. `backend/package.json` contains a `"license": "ISC"` field, but there is no `LICENSE` file; treat licensing as undecided until the maintainer resolves it.
- `Agent.md` records contributor working rules (pnpm-only, branch and CI conventions).
