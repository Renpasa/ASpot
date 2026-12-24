# 0007 — Photos are uploaded and stored by the API

Status: accepted when PR #47 merges. Supersedes 0003. (0006 is used by PR #53.)

## Context

The approved photo-first plan needs publishing a photo in a few steps
(`docs/specs/sprint03-photo-first-mvp.md`). An external URL cannot do that.

## Decision

`POST /api/spots` also accepts one image as base64 JSON. The server checks the
real file type, removes metadata such as the GPS position, stores the file under
a random name in `MEDIA_ROOT`, and serves it only while its spot exists. Records
with an external `photo_url` keep working.

## Consequences

- The API now holds user files: `MEDIA_ROOT` needs a backup and disk space.
- Files are on one disk, so more than one API server would need shared storage.
- The rules for uploads are in `docs/SECURITY.md`.
