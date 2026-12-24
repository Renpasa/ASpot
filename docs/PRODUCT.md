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
- Edit/delete in the frontend UI is not decided either way: the backend routes exist, but whether the UI should have them is a product decision, not a defect (`docs/restoration/v1/CARE_LOOP_LEDGER.md` N6).

## Current focus

- The repo is in maintenance mode: proven fix cycles are merged, and new work needs a Human trigger (`docs/restoration/v1/CARE_LOOP_PROVING_CLOSEOUT.md`).
- The open product question is the photo-first redesign in PR #46 (see [DESIGN.md](DESIGN.md) §Proposed). It is a draft, not merged (#46).

## Open questions for the Human

Open question for the Human: Should the photo-first Quiet Frame redesign (PR #46) replace the current map-first first screen?
Open question for the Human: Is a frontend edit/delete UI for spots intended now (the N6 product decision)?
