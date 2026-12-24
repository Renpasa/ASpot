# 0005 — The repository is MIT-licensed

Status: accepted.

## Context

The repo previously had no `LICENSE` file while `backend/package.json`
claimed a different license; the gap was carried as an explicit Human
decision (`docs/restoration/v1/CARE_LOOP_LEDGER.md` M4-T2). License PR #51
then merged the MIT text.

## Decision

The repository is licensed under the MIT License; the full text is in
`LICENSE` at the repo root, and the README links to it.

## Consequences

- The old mismatch (`backend/package.json` license field) is superseded
  by the root `LICENSE` for the repository as a whole.
- Changing the license is a Human decision, recorded as a new decision file.
