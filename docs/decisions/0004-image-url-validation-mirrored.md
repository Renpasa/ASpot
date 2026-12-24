# 0004 — The image-URL rule is deliberately duplicated in frontend and backend

Status: accepted.

## Context

The same `isValidImageUrl` rule runs in the browser form and on the API. Both
files carry a header comment saying the duplication avoids build/workspace
plumbing (`frontend/src/utils/validation.util.ts`;
`backend/src/utils/validation.util.ts`).

## Decision

Keep two copies, byte-identical in behavior. Any rule change edits both files
in the same PR, with backend tests (`backend/src/__tests__/spot.controller.test.ts`).

## Consequences

- A one-sided change is a defect: the form and the API would disagree.
- Draft PR #41 proposes an automated mirror guard test; until it merges, the
  check is manual review (see [ROADMAP.md](../../ROADMAP.md)).
