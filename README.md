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
- `GET /api/spots`, `GET /api/spots/:id` — public spot listing/detail (adds `likeCount`, `commentCount`, `likedByMe`, `isOwner`).
- `POST /api/spots` — authenticated. Either a legacy `{ photo_url, title, lat, lng }` record or a bounded upload `{ photo_base64, photo_mime, caption?, title?, lat?, lng?, hashtags?, ... }` (JPEG/PNG/WebP, ≤10 MiB, metadata stripped server-side).
- `PUT /api/spots/:id`, `DELETE /api/spots/:id` — authenticated owner only.
- `GET /api/spots/:id/comments`, `POST /api/spots/:id/comments`, `DELETE /api/spots/:id/comments/:commentId` — public paginated read; authenticated 1–500 character plain-text create; delete-own.
- `POST /api/spots/:id/like`, `DELETE /api/spots/:id/like` — authenticated and idempotent (unique per user/spot).
- `GET /api/media/:key` — sanitized public media for a published record only.

## Local development

Prerequisites: Node.js 20, `pnpm` 10, PostgreSQL (or Docker).

Backend:

```sh
cd backend
cp .env.example .env   # fill in DATABASE_URL, JWT_SECRET, GOOGLE_MAPS_API_KEY
pnpm install
pnpm exec prisma generate
pnpm exec prisma db push   # additive schema; no baseline migrations in this repo
pnpm seed                  # legacy demo rows + 12 labelled synthetic fixtures
pnpm dev
```

Uploaded and seeded media is written to `backend/media` by default (gitignored) or
`MEDIA_ROOT`. The server validates magic bytes, stores a sanitized derivative with a
random key, and serves it only while the owning spot exists. `backend/prisma/fixtures/provenance.json`
records the synthetic seed provenance.

Frontend:

```sh
cd frontend
cp .env.example .env   # fill in VITE_GOOGLE_MAPS_API_KEY
pnpm install
pnpm dev
```

Or start Postgres via `docker-compose up -d` from the repo root.

## Checks

```sh
cd backend && pnpm test && pnpm run build
# Real disposable PostgreSQL integration suite (skipped without a DB URL):
cd backend && TEST_DATABASE_URL=postgresql://... pnpm test:db
cd frontend && pnpm run lint && pnpm run build
cd frontend && pnpm test:discovery
```

## Notes

- No repository license has been chosen. `backend/package.json` contains a `"license": "ISC"` field, but there is no `LICENSE` file; treat licensing as undecided until the maintainer resolves it.
- `Agent.md` records contributor working rules (pnpm-only, branch and CI conventions).
