# PRODUCT.md — ASpot

## Who uses it

- Visitors browse photo spots without an account (README).
- Signed-in users register and log in with email and password, then add, edit, and share their own locations (README).

## Problem

- Finding a good photo composition idea means knowing where to stand and when (README).
- ASpot puts photos on a map with the best time and composition tips for each spot (README; `backend/prisma/schema.prisma`).

## What "done well" means

- Browse, inspect a spot, and see the map respond: selecting a card pans the map, selecting a marker highlights its card (README; `frontend/src/pages/MapPage.tsx`).
- Add Spot is learnable: guests see that login unlocks it, pick a point on the map, and get confirmation after creating (`frontend/src/pages/MapPage.tsx`; `docs/restoration/v1/RESTORATION_PLAN.md`).
- The same journey works on desktop and on a phone (`docs/restoration/v1/RESTORATION_PLAN.md`).
- A spot can be shared as a link (`?spot=<id>`) (README; `frontend/src/pages/MapPage.tsx`).

## What we will NOT do

- No file upload: a spot stores an external image URL, not an uploaded file (`backend/prisma/schema.prisma`; `docs/decisions/0003-photo-url-not-upload.md`).
- No geocoding or long-click reverse-geocode feature: it was judged out of scope and re-nominated candidates were rejected (`docs/restoration/v1/DESIGN_DISCOVERY.md`; `docs/restoration/v1/CARE_LOOP_LEDGER.md` R1).
- No new stack: the approved stack stays React + Vite, Tailwind, Axios, Google Maps, Node + Express, PostgreSQL (`docs/restoration/v1/DESIGN_DISCOVERY.md` §6).
- Owners edit and delete their own spots in the UI; nobody else can (PR #47).

## Current focus

- The repo is in maintenance mode: proven fix cycles are merged, and new work needs a Human trigger (`docs/restoration/v1/CARE_LOOP_PROVING_CLOSEOUT.md`).
- The first screen shows complete photos; the map opens on demand. Visitors can publish, like and comment ([DESIGN.md](DESIGN.md); approved plan: [specs/sprint03-photo-first-mvp.md](specs/sprint03-photo-first-mvp.md); PR #47).

## Open questions for the Human

None now.
