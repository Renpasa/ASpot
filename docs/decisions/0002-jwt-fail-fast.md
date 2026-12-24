# 0002 — The API refuses to start without JWT_SECRET

Status: accepted.

## Context

Both JWT entry points used to fall back to a published secret value, so a
misconfigured deployment still booted with a known signing key
(`docs/restoration/v1/CARE_LOOP_LEDGER.md` P5).

## Decision

If `JWT_SECRET` is unset, startup throws `FATAL: JWT_SECRET environment
variable is not set. Refusing to start.` There is no fallback secret
(`backend/src/middlewares/auth.middleware.ts`;
`backend/src/controllers/auth.controller.ts`).

## Consequences

- A missing secret is loud at boot instead of silently insecure.
- Tests must set `JWT_SECRET` (`backend/jest.setup.js` sets a test value).
- Removing the guard needs review like a security change.
