---
status: PROPOSED
owner: Human / Shared MA Web Main
module: ASpot photo-first MVP
created: 2026-12-05
updated: 2026-12-05
supersedes: AE Goal 202 comment 7439246757 (ASpot portion)
tickets: .hermes/tasks/ (compile proposed table below after approval, before Worker start)
---

# ASpot — Discover in a swipe, publish in three decisions / Sprint 03

Authority: Human correction [Goal #202](https://github.com/Renpasa/ag-environment-config/issues/202#issuecomment-7439705521); WDev v1.24, AE master playbook blob abbd4f31815708ffb35519047dbc27ab3653470c; [Shared North Star](https://docs.google.com/document/d/1EIwXGV4FgiEvr4bF9lfOYb-veGGrbj0HTInHNfJJQJY/edit). Proposed, not execution/merge authority. C1 #46 exact 363b98ed07198b3a97c5f43623d33917fe1d8821 remains unchanged and Human visual/merge pending. This docs-only branch starts from main b34aba7175f0dde14eab8bac38ec616adcdf5ef1, rebase onto accepted C1 before implementation (no stacked code or duplicate C1).

## 1. User problem and outcome
Anyone can effortlessly discover beautiful places and share their own perspective. Casual browsers are not required to search, plan a trip, register or be photographers. Contributors pick a photo, preview, publish with minimal required input. Regional density and low-friction external sharing are growth hypotheses, not claims. First make a credible photo-first competitor MVP, then validate users and regional growth. Keep C Field Journal identity, desktop map optional/secondary to feed, mobile swipe is first use. Do not make collections or travel planning the primary product.

## 2. Current state
React/Vite + Express/PostgreSQL/Prisma, existing JWT, PhotoSpot requires title/photo_url/lat/lng; best_time/composition_tips optional. C1 actual photo-led feed/map, share deep link, create from URL and map click, responsive, no real file upload; CI passed, real disposable DB persistence reported, Google Maps AuthFailure unresolved. Existing repo Agent.md pnpm-only, no CI YAML changes, desktop split-screen + clustering, preserve. Must accept C1 and recheck current main before new code. No private Stitch asset publication. 

## 3. Proposed architecture delta
Reuse existing frontend/backend and auth; avoid new social platform or new provider. Add actual file upload via bounded HTTP endpoint using existing Express stack, server validates bytes/MIME, JPEG/PNG/WebP only, max 10 MiB, random storage id, image re-encoding/metadata removal before public serving using justified minimal image library only if existing stack insufficient (Parent reports choice before code, no external image processing service). Local disposable media directory outside git, configured test path, no arbitrary file paths; public media reads only published records, owner-only edit/delete; remove or safely orphan-clean files on failed DB write/deletion. No raw original/exif served. Proposed data compatibility: existing PhotoSpot with additive nullable paired lat/lng for no location; generate neutral title if omitted, preserve existing title/photo_url/API links; store media reference/provenance and createdAt as needed by feed; migration on disposable DB only, preserve old rows and maps skip missing coords; confirm exact additive migration/rollback before Worker. No live DB, external storage, cloud provider, public production or paid API. Real phone gallery uses HTML file picker (camera capability when available), no app installation. User chooses location explicitly, optional manual coordinate or omit; EXIF not required or automatically uploaded, no background location collection. Future EXIF suggestion optional after privacy review, not MVP dependency.

## 4. Product screens (wireframes, no finished design)

| Screen | What user sees | Primary action | Alternate/error state |
|---|---|---|---|
| AS-S1 Mobile Discover | Full viewport photo, title/byline/location if available, next/previous by vertical swipe, simple share and publish entry | Swipe to next | Loading/empty/retry, broken image fallback |
| AS-S2 Photo details | Full photo, optional note/place, existing location detail/map only when valid | Share or view place | No location/map failure honest |
| AS-S3 Desktop | Field Journal photo feed left, postcard map right, photo selection | Browse/select/share | No map key still browse; preserve existing selection/URL |
| AS-S4 Publish entry | Camera/gallery picker, auth only for contribution | Choose file | Cancel, auth resumes draft safely in same session |
| AS-S5 Preview | Photo, optional caption/place, visibility note, publish action | Publish | Invalid/too large file, retry, progress; no forced title/coords |
| AS-S6 Success | Actual published photo in feed, share link, edit/delete controls for owner | Share | Retry/duplicate submission handled |
| AS-S7 Shared link | Exact photo visible to logged-out visitor, next/previous discovery | Continue browsing | Deleted/missing photo honest, no login wall |
| AS-S8 Own post | Edit optional metadata or delete with confirm | Save/delete | Other account cannot edit/delete; deletion removes public access |

Mobile main journey: guest opens → first photo → swipe → details/share → friend opens same photo without account → continues browsing.
Contribution: signed-in user selects camera/gallery photo → preview (optional fields) → publish → visible post → share. Login excluded from 3-decision target, measure separately. First mobile discovery no forced signup/permission. Desktop remains split screen per Agent.md. Do not reopen C1 design contest; carry palette/typography and light journal styling, adapt mobile photo hero. No new design provider or paid calls. 

## 5. Scope and non-goals
Mobile vertical scroll/snap (touch + keyboard/scroll accessible), first photo fast on actual data, small batch pagination stable ordering, no heavy recommender. Actual image file upload, optional caption/location, persistence, owner control, deep-link share. 30–50 lawful seed photos target for prototype; if rights unavailable use a smaller authorized/synthetic set, label demo; no scraper or fake users, do not imply synthetic location is real. Seed provenance manifest per photo: source/author/license/permission/attribution/location accuracy; public distribution only verified rights, no competitor/IG/TikTok repost. Curate one region for density demonstration (Human chooses real target later; synthetic/local test region is not market launch). Test guest share and browse loop. Defer collections, trip planner, recommendations, social graph, likes/comments/follower features, analytics/tracking, native app, moderation platform, external cloud and production launch. Basic deletion/invalid content reporting path or documented pre-launch gate; do not call public launch ready.

## 6. Interfaces and data contracts
Existing spot listing/detail/shared URL retained; stable feed order (createdAt/id tie break, existing IDs preserved), page cursor/limit if needed, no duplicate/skip across swipe. New photo upload endpoint authenticated, single bounded supported file, optional caption and paired validated coordinates; public response id/photoUrl/optional location and created time, never credentials, absolute storage paths or original metadata. Author identity via existing auth, not caller-supplied user id. Explicit published record / safe media URL; old URL-based spots remain visible; no external fetch of arbitrary input for upload. File served only through published-record-safe path, no traversal, content type trusted after validation. On errors no false success or visible orphan; retry safely; owner update/delete only, unauthenticated/other user rejected. Deletion invalidates share and media access. Use existing API conventions; choose exact paths after inspection. No production migration. No forced location permission; omitted pair means no marker, not fabricated zero. Do not expose EXIF/GPS unless confirmed; strip EXIF and ancillary metadata in published bytes.

## 7–8. Acceptance and proof matrix (freeze before Worker)
| ID | Observable pass | Proof / falsifier |
|---|---|---|
| AC-B01 | C1 approved/merged then new branch rebased; existing field journal desktop map, selection/deep links/back/forward/auth and mobile baseline intact | Exact accepted main, previous evidence, same-state screenshot; maps limitation explicit; no C1 reimplementation |
| AC-B02 | At 390x844 guest sees first photo and swipes vertically across >=10 distinct test posts without signup/search, duplicate or blank dead end; pagination/loading/error/empty/retry/keyboard usable; desktop 1440x900 existing split-screen and marker association | Actual real browser touch/scroll, DB-backed fixture set, before/after first-photo time/steps; map fixture vs real clearly separate |
| AC-B03 | Signed-in contributor selects a supported local camera/gallery file, preview, publish with no mandatory title/location; optional metadata, progress/retry; no false success; <=3 main decisions and target <=30s under stated test conditions (measure, not guaranteed) | Actual browser file picker with test photo, independent observation; negative unsupported/oversized/malformed upload and retry; record actual steps/time and separate login |
| AC-B04 | Uploaded bytes and metadata genuinely persist after reload and backend/DB restart, guest share opens exact image/record; no private metadata served; other account/guest cannot edit/delete; missing/deleted media unavailable, unsafe path/type rejected; failure leaves no visible orphan | Real disposable PostgreSQL + media directory, two-account/guest tests, restart, MIME/size/path traversal/EXIF tests, failed DB write and deletion; inspect actual returned media and URL |
| AC-B05 | Existing location-based post works, locationless post doesn't create fake marker, optional location confirmation/edit, old share links and C1 behavior preserved; map unavailable does not block browsing or publish | Old seeded records, both location variants, desktop/mobile actual browser; no real map claim if AuthFailure |
| AC-B06 | Authorized seed dataset with provenance, region relevance if real, demo clearly labelled; shared visitor opens without install/auth and continues feed | Manifest audit, actual logged-out browser link, no unlicensed/copy/fake users; actual user acquisition not claimed |
| AC-B07 | Integrated MVP exact-head independent review (upload, authorization, privacy and browser), lint/build/backend tests/CI, existing Portal before/after, short and uncut demos, actual mobile browse/publish/share and friction measures | Reviewer rerun/challenge B03/B04 and rendered flows; Human usability/retention/market fit/public production UNKNOWN unless actually observed |

Parent freezes exact named checks/negative cases or observation oracle in Draft before Workers; no modifying AC/check without approval. Existing frontend pnpm lint/build, backend pnpm test/build; no CI YAML changes. Real phone testing if available via approved route; desktop device emulation labelled emulation. 

## 9. Migration/compatibility
Preserve C1 DESIGN.md and old DB records, old API consumers, legacy URL spot creation. Non-destructive nullable pair/additive media schema only; verify old rows and rollback in disposable DB; if incompatible stop and return architecture decision. Local media not committed, storage root explicit, deletion/restart tested. No production key/DB/host changes. Document local setup and limits only after implementation.

## 10. Risks and Human gates
G0 Human approves full scope, additive schema/local media storage, privacy rules and finite Go route. G-B0 C1 #46 remains separate visual/Ready/Merge Human gate; no B implementation until accepted base and rebase; A can progress independently. Independent review required for upload/auth/privacy and actual evidence; if no admitted different-family route can execute challenge, park REVIEW_PENDING. Actual regional launch/content sourcing, paid or public storage, public network, analytics and external provider separate decisions. Owner chooses real initial region later. Stop for security issue or contract conflict; no automatic paid fallback.

## 11. Proposed ordered ticket form
All PROPOSED until G0 and C1 gate. One C2 integration Draft; Parent compiles .hermes/tasks/<id>.md before execution with specific seams/checks/skills. Reuse wdev-route, implement-spec, test-first, modern web guidance as applicable; no new tool infrastructure.
| Ticket | Owns AC | Depends | Allowed seam | Completion |
|---|---|---|---|---|
| AS-01 C1 base | B01 | G0, G-B0 | base verification/rebase, existing evidence | [ ] accepted base, regression |
| AS-02 Discovery | B02 | AS-01 | frontend feed/pagination/list/detail + minimal read API | [ ] guest swipe/desktop preserved |
| AS-03 Publish UI | B03 | AS-02, AS-04 interface | frontend auth/form/gallery/preview | [ ] actual file → preview → publish |
| AS-04 Media + privacy | B04 | AS-01 | backend routes/auth/storage/Prisma/test-only migration | [ ] persistence, ownership, negative tests |
| AS-05 Location compatibility | B05 | AS-03,AS-04 | shared model/API/maps/detail | [ ] existing & locationless cases |
| AS-06 Seed/share | B06 | AS-02,AS-05 | licensed manifest/demo fixtures/share routes | [ ] verified provenance/guest continuation |
| AS-07 Integrated evidence | B07 | eligible prior tickets | tests/docs/report, existing Portal | [ ] independent review, actual journeys |

AS-02 and AS-04 may overlap only if global cap and write ownership permit; AS-03 after interface frozen, actual integration after backend works. One active writer per tree, worker-first. Allowed existing frontend/backend source/tests, additive disposable migration and bounded local media config, docs; forbidden workflow YAML, secrets, production DB/network/providers, unrelated repos. Every AC exactly one owning ticket. No duplicate code/PR or new infrastructure.

## 12. Closeout
Actual comparable screenshots/videos, guest first photo, swipe continuity, upload decision count/time, auth boundary, share-to-browse, persistence, errors and restrictions; content provenance; no unsupported market/retention claims. Report exact HEAD, independent review, completed/attempted/parked tickets, route/time/usage/stop reason, no PAYG. Existing Shared MA Portal, same versioned artifacts, review_focus and verified media controls or workaround. Human-only Ready/Merge.