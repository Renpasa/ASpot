# AS-02R — Nearby and Inspiration discovery modes

**Status:** `BLOCKED_HUMAN_DECISION` until AS-01 accepted base and rebase.
**Spec:** `docs/specs/sprint03-photo-first-mvp.md` @ `2917d0e`; AC-B08.
**Allowed seam:** existing feed client, pure ordering/location permission module, tests.

## Frozen contract
- Nearby is default intent, but only requests browser geolocation after clear user action. Viewer coords rounded to 0.01°, held only in ephemeral client memory; never sent/stored/logged. Haversine ascending; stable ties by post id; show approximate distance/farther state.
- No permission/unavailable: immediate labelled Inspiration fallback, no unlabelled Nearby claim; retry/manual known-area selection allowed.
- Inspiration: 0.5° geographic buckets + explicit unknown-location bucket; fresh seed per session/refresh; shuffle buckets and posts; interleave one per nonempty bucket per pass; exhaust without replacement; no silent reshuffle on load/swipe; same seed/frozen IDs reproducible.
- Locationless posts never imply zero distance; no fake region names; no external ranking/provider/AI.
- Share visitor opens exact photo then continues discovery without duplicate.

## Frozen tests `frontend/tests/discovery.test.mjs`
Use Vite SSR to load the pure ordering module. Cases:
1. nearest-first known distances + id tie-break.
2. counterfactual viewer locations change order without mutating inputs.
3. missing coordinates excluded from Nearby and placed in unknown bucket.
4. Inspiration interleaves distinct populated buckets; unknown bucket included.
5. same seed/IDs reproduce exact order; one session has no duplicates/skips.
6. refresh/new seed may change order; no silent reshuffle on page load.
7. location privacy: no coordinates in network/storage/log payloads (inspect browser requests/storage).

## Checks
`cd frontend && node --test tests/discovery.test.mjs && pnpm lint && pnpm build`; real mobile Chromium both modes, deny permission, manual area, sparse area, share continuation.

## 2026-12-09 complete-MVP amendment
Superseding scope is frozen in spec §13 and Goal #202 receipts 7526952824 / 7527011693. One-time isolated Draft stacking of existing #47 on the reviewed C1 candidate is authorized; do not merge #46 or change canonical main. Implement the expanded C2/social scope under the same AC/checks; no new PR, provider, cloud, Ready/Merge/deploy. Parent/Worker must record exact ancestry and revalidate after any C1 change.
