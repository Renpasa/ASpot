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

- `GET /health` — liveness check.
- `POST /api/auth/register`, `POST /api/auth/login` — JWT auth.
- `GET /api/spots`, `GET /api/spots/:id` — public spot listing/detail.
- `POST /api/spots`, `PUT /api/spots/:id`, `DELETE /api/spots/:id` — authenticated (Bearer JWT).

## Local development

See the [local operator guide](docs/local-operator.md) for a copy-pasteable, synthetic local flow that uses the real backend (`backend/src/server.ts` via `pnpm dev`) and Vite frontend (`pnpm dev`): it starts a no-volume loopback-only disposable Postgres container (384 MiB / 1 CPU), runs the guarded migration + seed script against the disposable `aspot_journey` database, walks through UI login → feed → photo detail → Like/Comment → reload, and covers cleanup.

Prerequisites: Node.js 20, `pnpm` 10, and Docker for the disposable Postgres container. No Google Maps API key or map service is needed for the feed/photo/social journey; the map is hidden by default and `VITE_API_BASE_URL` defaults to `http://localhost:3000/api`.

Do **not** run `prisma migrate dev`, `prisma db push`, or the guarded reset script against the existing Compose database (`aesthetic_spot` / volume `pgdata`) or any retained database. `backend/prisma/core-journey-db.sh` drops and recreates its `public` schema, so use it only for the explicitly disposable loopback `aspot_journey` database; the guard requires `ASPOT_CORE_JOURNEY_DISPOSABLE=1`, a loopback URL, and that exact database name.

Backend environment variables for the local flow are `DATABASE_URL`, `JWT_SECRET`, and optional `PORT` (default `3000`); the frontend needs no `.env` when the backend runs on `localhost:3000`.

## Checks

```sh
cd backend && pnpm test && pnpm run build
cd frontend && pnpm run lint && pnpm run build
```

## Notes

- No repository license has been chosen. `backend/package.json` contains a `"license": "ISC"` field, but there is no `LICENSE` file; treat licensing as undecided until the maintainer resolves it.
- `Agent.md` records contributor working rules (pnpm-only, branch and CI conventions).
