# ROADMAP.md — ASpot

The only index of ongoing work. One row per topic: what is true now, the one
open issue, the open PR(s), the next step. GitHub wins if this file disagrees.
The only open issue in this repo is #12, the finished restoration tracker.

## Open

- [ ] Quiet Frame C1 photo-first redesign — a draft PR proposes a full-photo feed with the map on demand; it is not merged and waits for a Human visual decision. Open issue: none. PR: #46. Next: Human accepts or rejects, then merge.
- [ ] C2 social MVP — the PR text says "documentation-only", but its branch holds the code too (66 files: social and media controllers, discovery bar, tests; checked 2026-12-24); it conflicts with `main` and waits for C1. Open issue: none. PR: #47. Next: Human decides on C1 first; never merge #47 as a documents-only change.
- [ ] Validation mirror guard — a draft adds a test that the frontend/backend image-URL rules cannot drift apart, plus the missing frontend env example line. Open issue: none. PR: #41. Next: Human merge decision.
- [ ] Mobile header overflow — a draft fixes the logged-in header clipping Logout at 390px. Open issue: #12. PR: #42. Next: Human merge decision.
- [ ] Broken-photo card fallback — a draft keeps cards intact when external photos fail; its final review verdict is still pending. Open issue: none. PR: #45. Next: finish review, then Human merge decision.
- [ ] Stale test-coverage PR — the PR is open on a non-`main` base and has conflicted since March; its test work looks superseded by the merged backend test PR. Open issue: none. PR: #11. Next: Human closes or replaces it.
- [ ] Documents and clean-up — a small document set, fewer comments and safer types; no behaviour change. Open issue: none. PR: #52. Merged 2026-12-24.
- [ ] Backend by business module — a working example of the new layout; it changes the same files as #47. Open issue: none. PR: #53. Next: Human decides #47 first, then this one.
- [ ] Maintenance watch — no code change happens without a Human trigger; carried watch items (bounding-box wiring, frontend tests, dependency watch) wait in the frozen ledger. Open issue: none. PR: none. Next: wait for a Human trigger.

## Done

- [x] Restoration Campaign v1 merged (map-list interactivity, clustering, responsive layout). PR: #13.
- [x] Care-loop fix cycles 1-4 merged (backend trust, auth resilience, input integrity, selection coherence). PRs: #22, #27, #32, #37.
- [x] Spot deep links, copy-link sharing, and the selected-spot detail panel merged. PRs: #43, #44.
- [x] MIT license added and the README brought to its current form. PRs: #48, #49, #50, #51.
