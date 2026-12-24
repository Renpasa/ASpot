# DESIGN.md — ASpot

Rules below describe the UI on `main` today, read from the code. The proposed
photo-first redesign is listed separately at the end; it is PR #46, still a
draft, and not on `main` (#46).

## Layout

- Desktop: split screen. Spot list/creation form in the left third (`md:w-1/3`), full-height map in the right two thirds (`md:w-2/3`) (`frontend/src/pages/MapPage.tsx`).
- Mobile: the panes stack (`flex-col-reverse`): map top half, list bottom half (`frontend/src/pages/MapPage.tsx`). There is no drawer/BottomSheet in the code.
- Header: white bar, `h-16`, sticky, product name left, actions right (`frontend/src/components/Header.tsx`).
- Spot cards: CSS-columns masonry (`columns-[190px]`, `break-inside-avoid`) inside the sidebar (`frontend/src/components/SpotList.tsx`).
- Selected spot: a detail panel above the list (`frontend/src/components/SpotDetailPanel.tsx`).

## Colours

No custom theme: `frontend/tailwind.config.js` extends nothing, so the palette
is Tailwind defaults plus the hex values below (all from the code).

| Use | Value | Source |
| --- | --- | --- |
| Primary action (Login) | blue-600 / hover blue-700 | `Header.tsx`, `AuthModal.tsx` |
| Add Spot (armed) | green-600 / hover green-700 | `Header.tsx` |
| Add/Create banner, selection | blue-600; selected border blue-500, ring blue-200 | `MapPage.tsx`, `SpotList.tsx` |
| Cancel / danger | red-600 / hover red-700 | `Header.tsx` |
| Temp create pin | background `#ef4444`, border `#b91c1c` | `MapPage.tsx` |
| Marker pins | resting white / `#3b82f6` border; hover `#60a5fa`; selected `#3b82f6` with white glyph | `MarkersWithClustering.tsx` |
| Surfaces/text | white cards, `bg-gray-50` sidebar, gray-800 headings, gray-500 secondary text | `SpotList.tsx`, `MapPage.tsx` |
| Success toast | green-500 | `MapPage.tsx` |

## Type and spacing

- No custom font is loaded: no `font-family` rule exists in `frontend/src/index.css` or `frontend/index.html`, so text uses the browser/Tailwind default sans.
- Headings: `text-xl`/`text-2xl` semibold-bold; body and controls: `text-sm` (`Header.tsx`, `SpotList.tsx`, `CreateSpotForm.tsx`).
- Radii: `rounded-md` on buttons, `rounded-lg` on cards, `rounded-full` on the create banner. Shadows: `shadow-sm` header/buttons, `shadow-md` cards, `shadow-lg` on hover/banner/toast (code above).
- Spacing rhythm: `p-4`/`p-6`/`p-8` blocks, `gap-4` masonry columns, `space-x-4` header actions (code above).

## Components and motion

- Markers always go through `MarkersWithClustering` (`@googlemaps/markerclusterer`); never render one DOM marker per spot without clustering (`frontend/src/components/MarkersWithClustering.tsx`).
- Selecting a spot pans the map and zooms to 15; hover/focus on a card emphasises its marker (scale + lift), and the selected/hovered marker runs the `map-bounce` keyframe animation, 0.5s alternate (`MapPage.tsx`, `MarkersWithClustering.tsx`).
- Cards are keyboard-operable (`tabIndex=0`, Enter/Space select, focus mirrors hover) (`SpotList.tsx`).
- The auth modal closes on Escape and backdrop click (`AuthModal.tsx`).
- Toasts auto-dismiss: create success 3s, copy feedback 2s (`MapPage.tsx`, `SpotList.tsx`).

## Tone of text

- UI copy is English. The mixed-language Add Spot banner was removed in the restoration (`docs/restoration/v1/RESTORATION_REPORT.md`).
- Seed/demo content may be Chinese (`backend/prisma/seed.ts`); product terms already in Chinese stay Chinese.

## Proposed, not current (PR #46, Quiet Frame C1)

- First screen becomes a full-photo gallery with no map rendered initially; photos keep natural aspect ratio, uncropped (#46).
- Feed cards shrink to entry number + title; detail moves to a full-photo drawer/sheet with byline, best time, tips, coordinates, share, and a `View map` action; the map mounts only on demand (#46).
- PR #46 is a draft awaiting a Human visual/merge decision. Do not build to it as current truth until it merges (#46).

## Open questions for the Human

Open question for the Human: Does PR #46's photo-first direction replace the map-first DESIGN above, or is it rejected?
