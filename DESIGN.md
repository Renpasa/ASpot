# ASpot — Field Journal (C1) implementation design

**Status:** selected direction, bounded C1 implementation contract — Human photo-first revision 2026-12-06; visual acceptance pending
**Baseline:** `b34aba7175f0dde14eab8bac38ec616adcdf5ef1`
**Selected source:** private Stitch project `3182944893435260897`, direction C — Field Journal
**Round:** Shared MA Goal #202, Lane B; WDev v1.23

This file records the selected C visual source and the implementation contract. It does not publish or copy private Stitch assets. The actual source screens are retained in the existing authorized private evidence:

| Source | Stitch screen ID | Private evidence | SHA-256 |
|---|---|---|---|
| Desktop home | `3d54939c915948ae8277a46ad4914d4d` | `aspot-stitch/evidence/stitch/c-journal/home.png` | `b14f0603f24e309d3476a327ec1d1d35caddf462d52536cd7e19ff45669d3ff0` |
| Mobile journal | `0fc64443044e429eb83e6d2bc505fea8` | `aspot-stitch/evidence/stitch/c-journal/mobile.png` | `2574971316230ca82d111594d74b747edfb3fddbbd07c2a407aa4705b53f1e76` |

Source system export: `aspot-stitch/evidence/stitch/c-journal/theme.json` and `design-system.md`. No new Stitch generation is authorized. No private asset is committed or served by the product.

## 0.1 Human revision — 2026-12-08 (binding for C1 implementation)

Human accepted the **Quiet Frame** mobile direction and requested bounded C1 implementation: [Goal #202 comment 7511043533](https://github.com/Renpasa/ag-environment-config/issues/202#issuecomment-7511043533). The accepted mobile source is Portal edition `20261207-aspot-ig-feed-r7` version `2ea1d235c00a11e7`: private Stitch mobile feed `14ab0e80530c4afabe49e9359146956f` and detail `921e8c2e9da241768984ff10184129c8`. Desktop is an adaptation of the same language, not a separately approved identity.

This revision supersedes the Field Journal palette/typography and card/detail visual requirements in sections 1–3 for the C1 implementation. The functional contract in section 4 (URL/detail hooks, auth/create/map/share/error/keyboard/mobile/desktop) remains binding. The implementation uses only existing `PhotoSpot` data; it does not invent camera angle, capture timestamp, place relation or other metadata.

| Token | Value |
|---|---|
| Canvas | `#fbfbfa` |
| Ink | `#181a1a` |
| Muted | `#5f6363` |
| Rule | `#e7e4df` |
| Fill | `#edeae5` |

Layout: mobile feed is one full-bleed native-ratio photo stream; desktop feed is a centred ~680px column with a ~1120px header. Detail is a full-photo dialog; the first feed image is eager/high priority, later images lazy; the map mounts only on demand. Photo framing is derived from the loaded image's natural dimensions and labelled **Framing**, not camera angle. `best_time` is labelled **Best light / time**; `composition_tips` is labelled **Field note**. No private Stitch asset is committed or served by the product.

## 0. Human correction — 2026-12-06 (binding)
Human: C1 should first present the complete beautiful photo; only when interested, tap photo to reveal remaining detailed information. This supersedes map-first and always-visible metadata layout requirements below. Keep Field Journal palette/typography and existing source/functional compatibility, not a new design contest. C1 is not approved to merge yet. Use existing image URL and existing detail/map/create/share, no new provider, backend, upload or recommendation. The corrected view is a gallery first: show entire image without cropping (aspect-ratio aware, contain/natural sizing, no stretching), image primary and no competing map or lengthy text on initial mobile/desktop view. Minimal chrome and optional tiny title/place if useful, not required. Click/tap/keyboard opens a detail view with original photo, title, author, location, time, tips, map and sharing where known. Map is on demand (detail or explicit map view; create may open map); preserve association, selected pin and existing deep links/back/forward/close/scroll. Map failure remains honest, cannot prevent gallery/details browsing. On desktop map may be secondary only after user explicitly opens details/map; mobile no map above initial gallery. Restore focus/scroll on close. Show portrait, landscape and square cases complete, not clipped. Existing C1 screenshots/video no longer prove revised UI. Require same-state desktop 1440×900 and mobile 390×844 browser before/after plus click-photo→detail→close, deep link, share/create access, failed photo/map, keyboard. No new Stitch, UI framework or C2 work. Main confirms focus; independent recheck at final exact HEAD, Human separate visual/merge gate.

## 1. Visual direction

A warm, gallery-grade travel journal rather than a dashboard. Community photography is the hero; the UI reads as paper, tape, stamps and handwritten-feeling metadata around real place data. The map remains functional but is framed as a postcard/inset inside the journal rather than the dominant pane. This is not a generic "cream + serif" reskin: the photo cards, numbered entries, postcard map relationship, journal header and tactile details must be recognizable together.

Preserve existing map/list logic but initially show the photo gallery. Desktop and mobile: photo first, map only on detail or explicit map action, as specified in §0. Do not replace the existing flow with a new router or a social product.

## 2. Tokens

Use these values from the actual C source, with system fallbacks so the build does not add a network font dependency.

| Token | Value |
|---|---|
| Canvas | `#fcf9f8` |
| Paper / raised | `#faf6f0` |
| Ink | `#1b1c1c` |
| Ink muted | `#57423d` |
| Terracotta primary | `#a23c25` |
| Terracotta action/container | `#c2543b` |
| Pine secondary | `#486459` |
| Pine deep | `#2f4a40` |
| Kraft / tape | `#d8c7b2` |
| Outline | `#8a716c` |
| Outline variant | `#dec0b9` |
| Error | `#ba1a1a` |
| Error container | `#ffdad6` |

Typography:

- Display and entry titles: **Literata**, fallback `Georgia, "Times New Roman", serif`.
- UI and body: **Plus Jakarta Sans**, fallback `system-ui, -apple-system, "Segoe UI", sans-serif`.
- Display large 44/52 `600`; headline large 32/40 `600`; headline medium 24/32 `500`; title large 18/26 `600`; body large 16/26; body medium 14/22; label medium 12/16 `600` with `0.03em`; label small 11/14 `500` with `0.04em`.
- Mobile display large 32/40.

Space: 4, 8, 16, 24, 40px rhythm. Radii: 8px controls, 10px journal cards, 16px large cards, 24px sheets/modals. Shadows are warm, diffuse and low-contrast; no cool dashboard shadows.

## 3. Imagery and card language

- Use the existing `photo_url` contract and the existing image error fallback. No upload, asset pipeline, backend or image-provider change.
- Photo-led card: complete uncropped photo first; optional minimal title/number only. Byline, best-light metadata and composition note appear on selection.
- Tactile details are CSS-only: a subtle paper texture/grain, a short washi-tape accent, stamped date/coordinate labels, a postcard map frame, and a gently rotated selected polaroid. Rotation only on the selected detail, not every feed card, so the feed remains scannable and keyboard-accessible.
- A failed image must show a readable neutral field, not a broken image icon. Keep the existing one-attempt fallback; never loop.
- Entry numbers are derived from the rendered spot order, not the database ID, and map pins use the same order. Do not add a ranking or sorting algorithm.

## 4. Interaction contract

Preserve all of the current behavior and test hooks:

1. Map/list association: when map is opened, card hover ↔ pin highlight; card select pans/zooms the map; selected pin is visible.
2. Selection: card → detail; `?spot=<id>` deep link; browser back/forward reopens/clears; close/deselect clears the URL.
3. Detail: readable journal page/callout with the existing `spot-detail-panel`, `spot-detail-title`, `spot-detail-close`, `spot-detail-tips` and `spot-detail-coordinates` test hooks.
4. Create: auth gate, existing form, map-click coordinate selection, validation, submit and success toast.
5. Share/copy: existing copy-link behavior and `Link copied!` / `Copy failed` states; `share-spot-<id>` and `share-created-spot`.
6. Empty, loading and error: keep current API semantics and list messages; add honest journal-state surfaces. Error must expose a retry path. Loading must be visibly distinct from empty.
7. Map failure: the current restricted key may show AuthFailure. Show a quiet, honest map-unavailable notice while the list remains usable. Do not portray the prior-tree map as current, and do not claim a persisted create when the fixture is used.
8. Keyboard: cards reachable with Tab, Enter/Space select, detail close reachable, visible focus ring; no rotation or decorative layer traps focus.
9. Mobile: no horizontal overflow at 390×844; header actions reachable; gallery first; detail becomes a bottom sheet or equivalent accessible view; scroll remains usable.
10. Desktop: photo-led gallery initially dominates 1440×900; postcard map available on demand; selected detail must not destroy list scroll.

No change to `MapPage` state names, URL contract, API client, backend, auth, Maps key, map provider or data model. Preserve #43/#44 behavior.

## 5. States required for browser evidence

Capture actual browser screenshots at the same state on desktop and mobile where applicable:

- home/feed
- selected detail with `?spot=101`
- copy-link confirmation
- create form (honest map limitation)
- empty response
- delayed/loading response
- API error with retry
- broken/failed photo fallback
- keyboard focus and scroll behavior
- before/after comparison against the actual C source crops; do not publish private assets

Fixture/intercepted states are labeled synthetic. The current-main map limitation remains a real environment limitation, not a product claim. No live API or new key.

## 6. Out of scope

New recommendation/ranking, tracking, social graph, comments, infinite scroll, new data model, backend/schema/auth/Maps-key/Host changes, uploads/moderation, saved trips, new router/state library, new Stitch generation, B+A hybrid work, and any canonical merge. One coherent Draft PR only; merge requires the next Human decision.
