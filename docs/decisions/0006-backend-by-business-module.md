# 0006 — The backend is split by business module, with pure rules apart from database and HTTP

Status: accepted.

## Context

One change could touch several technical folders (`routes/`, `controllers/`,
`middlewares/`, `utils/`, `db.ts`). Controllers mixed HTTP translation, request
checks, and database calls in one file, so the order of checks and the rules
could only be read by untangling all three.

## Decision

Organize `backend/src/` by business module first: `modules/auth/` and
`modules/spots/`, plus `shared/db.ts` for the Prisma client and `app.ts` /
`server.ts` at the root. No behaviour change.

Inside a module:

- `*.rules.ts` and `image-url.ts` are pure: no Express, no Prisma, no I/O.
  They turn an unknown request body or query into checked data, or an error
  message with a status.
- Only `*.repository.ts` uses Prisma. Plain functions with narrow names
  (`findSpotsInBounds`, `findSpot`, ...). No interfaces, classes, or
  dependency-injection containers.
- Controllers only translate HTTP to rules and repository calls and back.
- A module is used from outside only through its `index.ts` (spots uses the
  auth middleware and `AuthRequest` this way; `app.ts` uses the routers).
- `JWT_SECRET` has one home, `modules/auth/jwt-secret.ts`; the process still
  refuses to start without it (see [0002](0002-jwt-fail-fast.md)).

### Rejected

- Interfaces for a single implementation. There is one repository
  implementation, and tests already mock the database module, so an interface
  would add indirection without a second implementation to justify it.
- Restructuring the frontend in the same step. PR #47 is open, so the
  frontend keeps its current layout until that lands.

## Consequences

- A spot change stays inside `modules/spots/`; an auth change stays inside
  `modules/auth/`.
- Rules can be read and tested without Express or a database, and the order
  of checks is visible in the rules and controllers.
- The image-URL copy moved to `modules/spots/image-url.ts`; the duplication
  with the frontend and the rule in [0004](0004-image-url-validation-mirrored.md)
  are unchanged.
- Note: `docs/decisions/0004` names the old path of the image check (`backend/src/utils/validation.util.ts`).
