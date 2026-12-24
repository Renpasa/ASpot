# DESIGN.md — ASpot

Quiet Frame: photographs first, controls outside the image. Rules below describe
the code. Why it looks like this, and the full contract for interactions:
[specs/quiet-frame-design.md](specs/quiet-frame-design.md).

## Layout

- The first screen is a feed of complete photos in their own ratio, never cropped or stretched. No map is loaded (`frontend/src/pages/MapPage.tsx`, `frontend/src/components/SpotList.tsx`).
- A tap opens the detail dialog: photo, title, author, place, time, tips, likes, comments, share and `View map` (`frontend/src/components/SpotDetailPanel.tsx`).
- The map loads only from the detail or while a spot is being published (`frontend/src/components/SpotMap.tsx`).
- Phones use the full width; larger screens centre the feed. No horizontal scroll at 390 px.

## Colours

The values are CSS variables in `frontend/src/index.css`. Use the variable, not the hex value.

| Use | Variable | Value |
| --- | --- | --- |
| Page | `--quiet-paper` | `#fbfbfa` |
| Text, primary button | `--quiet-ink` | `#181a1a` |
| Secondary text | `--quiet-muted` | `#5f6363` |
| Lines | `--quiet-line` | `#e7e4df` |
| Hover | `--quiet-hover` | `#f1efec` |
| Empty photo area | `--quiet-fill` | `#edeae5` |

## Type and spacing

- Plus Jakarta Sans when the device has it, else the system font. No font is downloaded.
- Icon buttons are 44 px. Radius: 10 px inputs, 12 to 14 px panels, full for pills.

## Components and motion

- Markers always go through `MarkersWithClustering` (`@googlemaps/markerclusterer`); never render one DOM marker per spot without clustering (`frontend/src/components/MarkersWithClustering.tsx`).
- Selecting a spot pans the map and zooms to 15; hover/focus on a card emphasises its marker (scale + lift), and the selected/hovered marker runs the `map-bounce` keyframe animation, 0.5s alternate (`MapPage.tsx`, `MarkersWithClustering.tsx`).
- Cards are keyboard-operable (`tabIndex=0`, Enter/Space select, focus mirrors hover) (`SpotList.tsx`).
- The auth modal closes on Escape and backdrop click (`AuthModal.tsx`).
- Toasts auto-dismiss: create success 3s, copy feedback 2s (`MapPage.tsx`, `SpotList.tsx`).

## Tone of text

- UI copy is English. The mixed-language Add Spot banner was removed in the restoration (`docs/restoration/v1/RESTORATION_REPORT.md`).
- Seed/demo content may be Chinese (`backend/prisma/seed.ts`); product terms already in Chinese stay Chinese.
