# SECURITY.md — ASpot

## What must never leak or break

- `JWT_SECRET`, `DATABASE_URL`, and any real Google Maps key must never be committed (README; `.gitignore` ignores `.env`).
- Passwords: only bcrypt hashes are stored (`password_hash`); API responses return at most `id`, `username`, `email` (login) or the user id (register), never the hash (`backend/src/controllers/auth.controller.ts`).
- The API must refuse to start without `JWT_SECRET`. There is no fallback secret (`backend/src/middlewares/auth.middleware.ts`; `backend/src/controllers/auth.controller.ts`; decisions/0002).

## Authentication and permissions

- Create/update/delete spots require a Bearer JWT (1-day expiry); missing token is 401, invalid token is 403 (`backend/src/routes/spot.routes.ts`; `auth.middleware.ts`).
- Only the owner may update or delete a spot; other users get 403 (`backend/src/controllers/spot.controller.ts`).
- Spot reads are public by design: `GET /api/spots` and `GET /api/spots/:id` need no token, and include the owner's username only (`backend/src/controllers/spot.controller.ts`).
- The frontend stores the token and user in `localStorage` and clears both on any 401/403 (`frontend/src/api/client.ts`; `frontend/src/context/AuthContext.tsx`). Treat any script running on the page as able to read them.
- CORS is wide open (`app.use(cors())` with no origin restriction) (`backend/src/app.ts`). No security-header middleware exists (`backend/src/app.ts`).
- **Before the site is public:** uploads, registration and login have no rate limit, and there is no storage limit per account, so one account can fill the disk. Only likes and comments are limited, in the memory of one process (`backend/src/utils/rate-limit.util.ts`).

## Map API keys

- `VITE_GOOGLE_MAPS_API_KEY` is a browser key: Vite inlines it into the frontend, so anyone can read it (README; `frontend/src/pages/MapPage.tsx`). It must be restricted in Google Cloud (HTTP referrers / API scope); the repo cannot prove that restriction exists.
- `GOOGLE_MAPS_API_KEY` in `backend/.env.example` is not read by current backend code (README; no reference in `backend/src/`). Do not put a server secret there expecting it to be used.

Open question for the Human: Is the production Maps key restricted by referrer and by API in Google Cloud Console?

## Location data

- Spot latitude/longitude are public: anyone can list all spots and read exact coordinates, and each card links out to Google Maps at those coordinates (`backend/src/controllers/spot.controller.ts`; `frontend/src/components/SpotList.tsx`). Do not add a spot whose precise location must stay private.
- Coordinates are validated on write: finite, latitude -90..90, longitude -180..180 (`backend/src/controllers/spot.controller.ts`).

## Image URLs and uploads

- A signed-in user can upload one JPEG, PNG or WebP of at most 10 MiB per spot (`backend/src/utils/image.util.ts`; decisions/0007). The server judges the type from the file content, not from what the client says.
- Metadata, including the GPS position inside a photo, is removed before the file is written. Never store or serve the original bytes.
- Files get random names in `MEDIA_ROOT` and are served only while their spot exists, with `nosniff` and without caching (`backend/src/routes/media.routes.ts`).
- A spot can also hold a `photo_url` of an external image.
- The URL rule runs on both ends and rejects non-http(s) schemes, non-image extensions, control characters, and multiply-encoded bypasses (`backend/src/utils/validation.util.ts`; `frontend/src/utils/validation.util.ts`; `backend/src/controllers/spot.controller.ts`).
- The server never downloads the URL; the browser loads it as `<img>`. A broken external image must not break the card (fallback handling in `SpotList.tsx`; PR #45 proposes a stronger placeholder).

## Local-only values

- `docker-compose.yml` ships a development database password and the seed creates a known test account (`docker-compose.yml`; `backend/prisma/seed.ts`). Both are for local development only; change them for any shared environment (README).

## How to check

- Before committing: confirm no `.env` file is staged and no `package-lock.json` exists (pnpm only; see [AGENTS.md](../AGENTS.md)).
- Confirm the fallback secret is gone: search `backend/src` for `fallback_secret` — current code has none and both JWT entry points throw without `JWT_SECRET`.
- After auth or validation changes: run the backend test command in [AGENTS.md](../AGENTS.md); tests mock Prisma and need no real database (`backend/jest.config.js`).
