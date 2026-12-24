# 0001 — pnpm is the only package manager

Status: accepted.

## Context

Both packages carry `pnpm-lock.yaml`, CI installs with pnpm 10, and the
original agent rules forbade `npm` and `package-lock.json` (old `Agent.md`;
`.github/workflows/main.yml`; `backend/package.json` `packageManager`).

## Decision

Use `pnpm` everywhere. Never commit `package-lock.json`. On a dependency
conflict, stop and report to the Human instead of falling back to npm.

## Consequences

- Lockfiles stay consistent across local dev and CI (`--frozen-lockfile`).
- Mixing npm output into a PR is a review blocker.
