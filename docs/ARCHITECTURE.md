# ARCHITECTURE.md — ASpot

## Entry points

| Part | Entry point | Role |
| --- | --- | --- |
| Frontend | `frontend/src/main.tsx` -> `frontend/src/App.tsx` | Renders `AuthProvider` wrapping the single page `MapPage` |
| Backend | `backend/src/server.ts` -> `backend/src/app.ts` | Loads env, connects Prisma, serves Express on `PORT` (default 3000) |
| Database | `docker-compose.yml` service `db` | Local PostgreSQL 15; schema in `backend/prisma/schema.prisma` |

There is no frontend router dependency: the app is one page (`frontend/src/pages/MapPage.tsx`), and selection state lives in the `?spot=<id>` query parameter.

## Which part does what

- `frontend/src/pages/MapPage.tsx` — the whole workspace: spot loading, selection/deep-link state, map, create mode, success toast.
- `frontend/src/components/` — `Header`, `SpotList`, `SpotDetailPanel`, `CreateSpotForm`, `AuthModal`, `MarkersWithClustering`.
- `frontend/src/api/client.ts` — Axios client. Attaches the JWT from `localStorage`; on 401/403 it clears the stored token/user and dispatches `auth:unauthorized`.
- `frontend/src/context/AuthContext.tsx` — auth state (`user`, `token`), persisted in `localStorage` keys `token` and `user`.
- `backend/src/app.ts` — Express app: CORS, JSON body parsing, `GET /health`, mounts `/api/auth` and `/api/spots`.
- `backend/src/modules/auth/` — `auth.routes.ts` (register, login), `auth.controller.ts` (bcrypt hashing, JWT sign, 1-day expiry), `user.repository.ts` (the only auth code that calls Prisma), and `auth.middleware.ts` (Bearer JWT verification). A module is used from outside only through its `index.ts`.
- `backend/src/modules/auth/jwt-secret.ts` — the single `JWT_SECRET` check; refuses to load without it.
- `backend/src/modules/spots/` — `spot.routes.ts` (public reads; writes behind `authenticateToken` from the auth module), `spot.controller.ts` (HTTP translation only), `spot.rules.ts` (pure request-body/query checks, no Express or Prisma), `spot.repository.ts` (the only spots code that calls Prisma), and `image-url.ts` (image-URL rule). Deliberately duplicated in `frontend/src/utils/validation.util.ts`; both copies must change together (see [decisions/0004](decisions/0004-image-url-validation-mirrored.md)).
- `backend/src/shared/db.ts` — the shared Prisma client.

## Data flow

```text
Browser (MapPage) --Axios + Bearer JWT--> Express API --Prisma--> PostgreSQL
Browser --------Google Maps JS API-----> Google Maps (key: VITE_GOOGLE_MAPS_API_KEY)
```

1. `MapPage` calls `fetchSpots()` (`GET /api/spots`, public). The backend optionally filters by bounding-box query params `ne_lat`, `sw_lat`, `ne_lng`, `sw_lng`; the frontend currently sends no bounds (README API table).
2. Selecting a spot (card, marker, or `?spot=<id>` deep link) sets `selectedSpot`, pans/zooms the map to it, and highlights its card and marker.
3. Add Spot: a guest is routed to the auth modal first (`pendingAction`); a signed-in user clicks the map to place a point, fills the form, and `createSpot()` posts to `POST /api/spots`.
4. Spot photos are external URLs rendered as `<img>` in the browser. The server stores and validates the URL string; it does not download the image.

## Where state lives

| State | Home |
| --- | --- |
| Users, spots | PostgreSQL via Prisma (`User`, `PhotoSpot` in `backend/prisma/schema.prisma`) |
| Signed-in user + token | Browser `localStorage` (`token`, `user`) |
| Selected spot | `MapPage` state, mirrored to the `?spot=<id>` URL parameter |
| Map camera | Google Maps instance in `MapPage` (default center Taipei, zoom 12; zoom 15 on select) |

## Tests and CI

- Backend: Jest + Supertest in `backend/src/modules/spots/` (`spot.controller.test.ts`, `spot.controller.order.test.ts`); Prisma is mocked, tests never touch a real database (`backend/jest.config.js`, `backend/jest.setup.js`).
- Frontend: no test runner today; checks are ESLint and the Vite build (`frontend/package.json`).
- CI (`.github/workflows/main.yml`, PRs to `main` only): backend install + Prisma generate + test + build; frontend install + lint + build.

## Historical evidence (frozen, read only when needed)

- [docs/restoration/v1/RESTORATION_BASELINE.md](restoration/v1/RESTORATION_BASELINE.md)
- [docs/restoration/v1/DESIGN_DISCOVERY.md](restoration/v1/DESIGN_DISCOVERY.md)
- [docs/restoration/v1/RESTORATION_PLAN.md](restoration/v1/RESTORATION_PLAN.md)
- [docs/restoration/v1/RESTORATION_REPORT.md](restoration/v1/RESTORATION_REPORT.md)
- [docs/restoration/v1/RESTORATION_REVIEW.md](restoration/v1/RESTORATION_REVIEW.md)
- [docs/restoration/v1/CARE_LOOP_LEDGER.md](restoration/v1/CARE_LOOP_LEDGER.md)
- [docs/restoration/v1/CARE_LOOP_PROVING_CLOSEOUT.md](restoration/v1/CARE_LOOP_PROVING_CLOSEOUT.md)
